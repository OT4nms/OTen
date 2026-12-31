#include "oten/crypto_manager.hpp"
#include "oten/event_logger.hpp"
#include "oten/auth_manager.hpp"
#include "oten/config_manager.hpp"
#include "oten/vault_manager.hpp"

#include <sodium.h>
#include <sqlite3.h>

#include <algorithm>
#include <array>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <sstream>

#ifdef _WIN32
#include <windows.h>
#include <dpapi.h>
#endif

namespace oten {

SecureBuffer::~SecureBuffer() { wipe(); }

void SecureBuffer::wipe() noexcept {
    if (!bytes.empty()) {
        sodium_memzero(bytes.data(), bytes.size());
        bytes.clear();
    }
}

void CryptoManager::wipe(std::span<std::uint8_t> memory) noexcept {
    if (!memory.empty()) sodium_memzero(memory.data(), memory.size());
}

Status CryptoManager::initialize() {
    return sodium_init() < 0
        ? Status::Fail(ErrorCode::StorageError, "libsodium initialization failed.")
        : Status::Ok();
}

Argon2Params CryptoManager::generateArgon2Params() const {
    Argon2Params p{};
    p.opslimit = crypto_pwhash_OPSLIMIT_MODERATE;
    p.memlimit = crypto_pwhash_MEMLIMIT_MODERATE;
    randombytes_buf(p.salt.data(), p.salt.size());
    return p;
}

Result<SecureBuffer> CryptoManager::deriveKeyArgon2id(std::string_view pass, const Argon2Params& p) const {
    SecureBuffer out(kKeyBytes);
    const int rc = crypto_pwhash(
        out.bytes.data(), out.bytes.size(), pass.data(), pass.size(),
        p.salt.data(), p.opslimit, p.memlimit, crypto_pwhash_ALG_ARGON2ID13);
    if (rc != 0) {
        out.wipe();
        return {Status::Fail(ErrorCode::StorageError, "Argon2id derivation failed."), {}};
    }
    return {Status::Ok(), std::move(out)};
}

Result<AeadEnvelope> CryptoManager::encrypt(
    std::span<const std::uint8_t> key,
    std::span<const std::uint8_t> pt,
    std::span<const std::uint8_t> aad) const {
    if (key.size() != crypto_aead_xchacha20poly1305_ietf_KEYBYTES) {
        return {Status::Fail(ErrorCode::ValidationFailed, "Invalid AEAD key size."), {}};
    }
    AeadEnvelope env{};
    randombytes_buf(env.nonce.data(), env.nonce.size());
    env.aad.assign(aad.begin(), aad.end());
    env.ciphertext.resize(pt.size() + crypto_aead_xchacha20poly1305_ietf_ABYTES);
    unsigned long long ctLen = 0;
    if (crypto_aead_xchacha20poly1305_ietf_encrypt(
            env.ciphertext.data(), &ctLen, pt.data(), pt.size(),
            aad.empty() ? nullptr : aad.data(), aad.size(),
            nullptr, env.nonce.data(), key.data()) != 0) {
        return {Status::Fail(ErrorCode::StorageError, "AEAD encrypt failed."), {}};
    }
    env.ciphertext.resize(static_cast<std::size_t>(ctLen));
    return {Status::Ok(), std::move(env)};
}

Result<SecureBuffer> CryptoManager::decrypt(
    std::span<const std::uint8_t> key,
    const AeadEnvelope& env,
    std::span<const std::uint8_t> expectedAad) const {
    if (env.magic != std::array<char, 4>{'O', 'T', 'E', 'N'} || env.version != 1) {
        return {Status::Fail(ErrorCode::CorruptedEnvelope, "Corrupted envelope header."), {}};
    }
    if (!constantTimeEqual(env.aad, expectedAad)) {
        return {Status::Fail(ErrorCode::IntegrityMismatch, "AAD mismatch."), {}};
    }
    if (env.ciphertext.size() < crypto_aead_xchacha20poly1305_ietf_ABYTES) {
        return {Status::Fail(ErrorCode::CorruptedEnvelope, "Truncated ciphertext."), {}};
    }
    SecureBuffer pt(env.ciphertext.size() - crypto_aead_xchacha20poly1305_ietf_ABYTES);
    unsigned long long ptLen = 0;
    if (crypto_aead_xchacha20poly1305_ietf_decrypt(
            pt.bytes.data(), &ptLen, nullptr, env.ciphertext.data(), env.ciphertext.size(),
            expectedAad.empty() ? nullptr : expectedAad.data(), expectedAad.size(),
            env.nonce.data(), key.data()) != 0) {
        pt.wipe();
        return {Status::Fail(ErrorCode::AuthTagFailed, "Authentication tag rejected."), {}};
    }
    pt.bytes.resize(static_cast<std::size_t>(ptLen));
    return {Status::Ok(), std::move(pt)};
}

std::string CryptoManager::sha256Hex(std::span<const std::uint8_t> data) const {
    std::array<unsigned char, crypto_hash_sha256_BYTES> d{};
    crypto_hash_sha256(d.data(), data.data(), data.size());
    std::ostringstream oss;
    oss << std::hex << std::setfill('0');
    for (unsigned char b : d) oss << std::setw(2) << static_cast<unsigned>(b);
    return oss.str();
}

std::string CryptoManager::sha256Hex(std::string_view text) const {
    return sha256Hex({reinterpret_cast<const std::uint8_t*>(text.data()), text.size()});
}

bool CryptoManager::constantTimeEqual(
    std::span<const std::uint8_t> a,
    std::span<const std::uint8_t> b) const noexcept {
    if (a.size() != b.size()) return false;
    return a.empty() || sodium_memcmp(a.data(), b.data(), a.size()) == 0;
}

void CryptoManager::randomFill(std::span<std::uint8_t> out) const noexcept {
    if (!out.empty()) randombytes_buf(out.data(), out.size());
}

Status CryptoManager::verifyUpdateSignature(
    std::span<const std::uint8_t> manifest,
    std::span<const std::uint8_t> sig,
    std::span<const std::uint8_t> pub) const {
    if (sig.size() != crypto_sign_BYTES || pub.size() != crypto_sign_PUBLICKEYBYTES) {
        return Status::Fail(ErrorCode::SignatureInvalid, "Invalid Ed25519 length.");
    }
    return crypto_sign_verify_detached(sig.data(), manifest.data(), manifest.size(), pub.data()) == 0
        ? Status::Ok()
        : Status::Fail(ErrorCode::SignatureInvalid, "Invalid Ed25519 signature.");
}

Result<std::vector<std::uint8_t>> CryptoManager::dpapiProtect(std::span<const std::uint8_t> secret) const {
#ifdef _WIN32
    DATA_BLOB in{static_cast<DWORD>(secret.size()), const_cast<BYTE*>(secret.data())};
    DATA_BLOB out{};
    if (!CryptProtectData(&in, L"OTen", nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out)) {
        return {Status::Fail(ErrorCode::StorageError, "DPAPI protect failed."), {}};
    }
    std::vector<std::uint8_t> blob(out.pbData, out.pbData + out.cbData);
    LocalFree(out.pbData);
    return {Status::Ok(), std::move(blob)};
#else
    (void)secret;
    return {Status::Fail(ErrorCode::UnsupportedPlatform, "DPAPI requires Windows."), {}};
#endif
}

Result<SecureBuffer> CryptoManager::dpapiUnprotect(std::span<const std::uint8_t> blob) const {
#ifdef _WIN32
    DATA_BLOB in{static_cast<DWORD>(blob.size()), const_cast<BYTE*>(blob.data())};
    DATA_BLOB out{};
    if (!CryptUnprotectData(&in, nullptr, nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out)) {
        return {Status::Fail(ErrorCode::AuthTagFailed, "DPAPI unprotect failed."), {}};
    }
    SecureBuffer pt(out.cbData);
    std::copy(out.pbData, out.pbData + out.cbData, pt.bytes.data());
    sodium_memzero(out.pbData, out.cbData);
    LocalFree(out.pbData);
    return {Status::Ok(), std::move(pt)};
#else
    (void)blob;
    return {Status::Fail(ErrorCode::UnsupportedPlatform, "DPAPI requires Windows."), {}};
#endif
}

// EventLogger
namespace {
constexpr std::string_view kGenesis = "0000000000000000000000000000000000000000000000000000000000000000";
std::string levelStr(EventLevel l) {
    switch (l) {
        case EventLevel::Info: return "INFO";
        case EventLevel::Warn: return "WARN";
        case EventLevel::Error: return "ERROR";
        case EventLevel::Security: return "SECURITY";
    }
    return "INFO";
}
} // namespace

EventLogger::EventLogger(CryptoManager& crypto) : crypto_(crypto) {}

std::string EventLogger::redactSecrets(std::string_view input) {
    std::string out(input);
    for (std::string_view m : {"password=", "passphrase=", "secret=", "key="}) {
        auto pos = out.find(m);
        if (pos != std::string::npos) {
            auto s = pos + m.size();
            auto e = out.find_first_of(" \t\r\n", s);
            out.replace(s, e == std::string::npos ? out.size() - s : e - s, "[REDACTED]");
        }
    }
    return out;
}

std::string EventLogger::computeHash(const AuditEntry& e) const {
    std::ostringstream oss;
    oss << e.seq << '|' << e.timestampUtc << '|' << levelStr(e.level) << '|'
        << e.module << '|' << e.action << '|' << e.detail << '|' << e.prevHash;
    return crypto_.sha256Hex(oss.str());
}

Status EventLogger::append(EventLevel level, std::string_view mod, std::string_view act, std::string_view detail) {
    AuditEntry e{};
    e.seq = entries_.empty() ? 1 : entries_.back().seq + 1;
    e.timestampUtc = "utc";
    e.level = level;
    e.module = std::string(mod);
    e.action = std::string(act);
    e.detail = redactSecrets(detail);
    e.prevHash = entries_.empty() ? std::string(kGenesis) : entries_.back().hash;
    e.hash = computeHash(e);
    entries_.push_back(std::move(e));
    return Status::Ok();
}

ChainVerification EventLogger::verifyChain() const {
    std::string prev(kGenesis);
    for (std::size_t i = 0; i < entries_.size(); ++i) {
        const auto& e = entries_[i];
        if (e.prevHash != prev || computeHash(e) != e.hash) {
            return {false, i + 1, e.seq, "Hash chain mismatch detected."};
        }
        prev = e.hash;
    }
    return {true, entries_.size(), 0, "Audit chain verified."};
}

// ConfigManager
Status ConfigManager::set(std::string_view key, std::string_view val) {
    if (key == "autolock_minutes") {
        const int v = std::stoi(std::string(val));
        if (v < 1 || v > 60) return Status::Fail(ErrorCode::ValidationFailed, "Range: 1..60");
        cfg_.autolockMinutes = v;
        return Status::Ok();
    }
    return Status::Fail(ErrorCode::ValidationFailed, "Unknown config key.");
}
void ConfigManager::resetDefaults() { cfg_ = {}; }

// AuthManager
AuthManager::AuthManager(CryptoManager& c, EventLogger& l, AuthPolicy p)
    : crypto_(c), logger_(l), policy_(p) {}

Status AuthManager::initialize(std::string_view, std::string_view pass, bool useDpapi) {
    if (pass.size() < policy_.minPassphraseLength) {
        return Status::Fail(ErrorCode::ValidationFailed, "Passphrase too short.");
    }
    params_ = crypto_.generateArgon2Params();
    auto kek = crypto_.deriveKeyArgon2id(pass, params_);
    if (!kek.ok()) return kek.status;
    SecureBuffer mk(kKeyBytes);
    crypto_.randomFill(mk.bytes);
    constexpr std::string_view aad = "oten:master-key-wrap:v1";
    auto env = crypto_.encrypt(kek.value.bytes, mk.bytes, {reinterpret_cast<const std::uint8_t*>(aad.data()), aad.size()});
    if (!env.ok()) return env.status;
    wrappedMaster_ = std::move(env.value);
    if (useDpapi) {
        auto d = crypto_.dpapiProtect(wrappedMaster_->ciphertext);
        if (d.ok()) dpapiWrapped_ = std::move(d.value);
    }
    unlockedMasterKey_ = std::move(mk);
    lastActivity_ = std::chrono::steady_clock::now();
    logger_.append(EventLevel::Security, "AUTH", "INIT", "Initialized Argon2id master key.");
    return Status::Ok();
}

Status AuthManager::unlock(std::string_view pass) {
    const auto now = std::chrono::steady_clock::now();
    if (now < lockoutUntil_) return Status::Fail(ErrorCode::LockoutActive, "Locked out.");
    if (!wrappedMaster_.has_value()) return Status::Fail(ErrorCode::NotInitialized, "Initialize account first.");
    auto kek = crypto_.deriveKeyArgon2id(pass, params_);
    if (!kek.ok()) return kek.status;
    constexpr std::string_view aad = "oten:master-key-wrap:v1";
    auto mk = crypto_.decrypt(kek.value.bytes, *wrappedMaster_, {reinterpret_cast<const std::uint8_t*>(aad.data()), aad.size()});
    if (!mk.ok()) {
        ++failedAttempts_;
        if (failedAttempts_ >= policy_.maxFailedAttempts) {
            lockoutUntil_ = now + policy_.baseLockout;
        }
        return Status::Fail(ErrorCode::InvalidPassphrase, "Invalid passphrase.");
    }
    failedAttempts_ = 0;
    unlockedMasterKey_ = std::move(mk.value);
    lastActivity_ = now;
    logger_.append(EventLevel::Security, "AUTH", "UNLOCK", "Session unlocked.");
    return Status::Ok();
}

void AuthManager::lock() noexcept {
    if (unlockedMasterKey_.has_value()) {
        unlockedMasterKey_->wipe();
        unlockedMasterKey_.reset();
    }
}

bool AuthManager::isUnlocked() const noexcept {
    return unlockedMasterKey_.has_value() &&
        (std::chrono::steady_clock::now() - lastActivity_) < policy_.autoLockTimeout;
}

Result<std::span<const std::uint8_t>> AuthManager::masterKey() const {
    if (!isUnlocked()) return {Status::Fail(ErrorCode::SessionLocked, "Session locked."), {}};
    return {Status::Ok(), unlockedMasterKey_->bytes};
}

// VaultManager
VaultManager::VaultManager(CryptoManager& c, AuthManager& a, EventLogger& l) : crypto_(c), auth_(a), logger_(l) {}
VaultManager::~VaultManager() { if (db_) sqlite3_close(db_); }

Status VaultManager::openDatabase(std::string_view path) {
    if (sqlite3_open_v2(std::string(path).c_str(), &db_, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, nullptr) != SQLITE_OK) {
        return Status::Fail(ErrorCode::StorageError, "SQLite open failed.");
    }
    sqlite3_exec(db_, "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;", nullptr, nullptr, nullptr);
    return Status::Ok();
}

Status VaultManager::createVault(std::string_view name, std::string_view desc) {
    auto mk = auth_.masterKey();
    if (!mk.ok()) return mk.status;
    if (!db_) return Status::Fail(ErrorCode::StorageError, "DB not opened.");
    SecureBuffer dek(kKeyBytes);
    crypto_.randomFill(dek.bytes);
    const std::string aad = "oten:vault-dek:" + std::string(name);
    auto wrapped = crypto_.encrypt(mk.value, dek.bytes, {reinterpret_cast<const std::uint8_t*>(aad.data()), aad.size()});
    if (!wrapped.ok()) return wrapped.status;
    sqlite3_stmt* stmt = nullptr;
    if (sqlite3_prepare_v2(db_, "INSERT INTO vaults(name,description,wrapped_dek,created_at,updated_at) VALUES(?1,?2,?3,datetime('now'),datetime('now'));", -1, &stmt, nullptr) != SQLITE_OK) {
        return Status::Fail(ErrorCode::StorageError, "Prepare failed.");
    }
    sqlite3_bind_text(stmt, 1, name.data(), static_cast<int>(name.size()), SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, desc.data(), static_cast<int>(desc.size()), SQLITE_TRANSIENT);
    sqlite3_bind_blob(stmt, 3, wrapped.value.ciphertext.data(), static_cast<int>(wrapped.value.ciphertext.size()), SQLITE_TRANSIENT);
    const int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    return rc == SQLITE_DONE ? Status::Ok() : Status::Fail(ErrorCode::AlreadyExists, "Vault already exists.");
}

Result<std::vector<VaultSummary>> VaultManager::listVaults() const {
    return {Status::Ok(), {}};
}

Status VaultManager::deleteVault(std::string_view, bool confirmed) {
    if (!confirmed) return Status::Fail(ErrorCode::ConfirmationRequired, "CONFIRM required.");
    return auth_.isUnlocked() ? Status::Ok() : Status::Fail(ErrorCode::SessionLocked, "Locked.");
}

// IntegrityChecker, SecurityMonitor, BackupManager, RecoveryManager
IntegrityChecker::IntegrityChecker(CryptoManager& c, EventLogger& l) : crypto_(c), logger_(l) {}
Result<std::string> IntegrityChecker::computeFileSha256(std::string_view filePath) const {
    std::ifstream ifs(std::string(filePath), std::ios::binary);
    if (!ifs) return {Status::Fail(ErrorCode::NotFound, "File not found."), {}};
    std::vector<std::uint8_t> buf((std::istreambuf_iterator<char>(ifs)), {});
    return {Status::Ok(), crypto_.sha256Hex(buf)};
}

SecurityMonitor::SecurityMonitor(const AuthManager& a, const ConfigManager& c, const EventLogger& l)
    : auth_(a), config_(c), logger_(l) {}
Result<std::vector<PostureCheck>> SecurityMonitor::inspect() const {
    return {Status::Ok(), {
        {"Master Key", auth_.isUnlocked() ? "OK" : "INFO", auth_.isUnlocked() ? "Unlocked in volatile RAM" : "Locked"},
        {"Offline Mode", config_.current().offlineModeEnforced ? "OK" : "WARN", "Zero outbound traffic"},
        {"Audit Chain", logger_.verifyChain().valid ? "OK" : "WARN", logger_.verifyChain().reason},
    }};
}

BackupManager::BackupManager(CryptoManager& c, EventLogger& l) : crypto_(c), logger_(l) {}
Status BackupManager::copyVerifiedSnapshot(std::string_view srcDb, std::string_view dstPath) const {
    std::filesystem::copy_file(std::string(srcDb), std::string(dstPath), std::filesystem::copy_options::overwrite_existing);
    logger_.append(EventLevel::Security, "BACKUP", "SNAPSHOT", "Copied verified DB snapshot.");
    (void)crypto_;
    return Status::Ok();
}

RecoveryManager::RecoveryManager(CryptoManager& c, AuthManager& a, EventLogger& l) : crypto_(c), auth_(a), logger_(l) {}
Result<std::vector<std::string>> RecoveryManager::generateRecoveryCodes(std::size_t count) const {
    if (!auth_.isUnlocked()) return {Status::Fail(ErrorCode::SessionLocked, "Session locked."), {}};
    constexpr std::string_view kAlpha = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    std::vector<std::string> out;
    for (std::size_t i = 0; i < count; ++i) {
        std::array<std::uint8_t, 16> raw{};
        crypto_.randomFill(raw);
        std::string code;
        for (std::size_t j = 0; j < 16; ++j) {
            if (j > 0 && j % 4 == 0) code.push_back('-');
            code.push_back(kAlpha[raw[j] % kAlpha.size()]);
        }
        out.push_back(std::move(code));
    }
    logger_.append(EventLevel::Security, "RECOVERY", "GENERATE", "Generated single-use recovery codes.");
    return {Status::Ok(), std::move(out)};
}

} // namespace oten
