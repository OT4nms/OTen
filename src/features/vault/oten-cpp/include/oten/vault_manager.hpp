#pragma once

#include "oten/auth_manager.hpp"
#include "oten/config_manager.hpp"
#include "oten/crypto_manager.hpp"
#include "oten/event_logger.hpp"

#include <string>
#include <string_view>
#include <vector>

struct sqlite3;

namespace oten {

struct VaultSummary {
    std::string name;
    std::size_t fileCount{0};
    std::uint64_t totalPlainBytes{0};
    std::string updatedAt;
};

class VaultManager {
public:
    VaultManager(CryptoManager& crypto, AuthManager& auth, EventLogger& logger);
    ~VaultManager();
    VaultManager(const VaultManager&) = delete;
    VaultManager& operator=(const VaultManager&) = delete;

    Status openDatabase(std::string_view dbPath);
    Status createVault(std::string_view vaultName, std::string_view description = {});
    Result<std::vector<VaultSummary>> listVaults() const;
    Status deleteVault(std::string_view vaultName, bool userConfirmed);

private:
    CryptoManager& crypto_;
    AuthManager& auth_;
    EventLogger& logger_;
    sqlite3* db_{nullptr};
};

struct IntegrityReport {
    std::string scope;
    std::vector<std::string> verified;
    std::vector<std::string> modified;
    std::vector<std::string> missing;
};

class IntegrityChecker {
public:
    IntegrityChecker(CryptoManager& crypto, EventLogger& logger);
    Result<std::string> computeFileSha256(std::string_view filePath) const;

private:
    CryptoManager& crypto_;
    EventLogger& logger_;
};

struct PostureCheck {
    std::string name;
    std::string state;
    std::string detail;
};

class SecurityMonitor {
public:
    SecurityMonitor(const AuthManager& auth, const ConfigManager& config, const EventLogger& logger);
    Result<std::vector<PostureCheck>> inspect() const;

private:
    const AuthManager& auth_;
    const ConfigManager& config_;
    const EventLogger& logger_;
};

class BackupManager {
public:
    BackupManager(CryptoManager& crypto, EventLogger& logger);
    Status copyVerifiedSnapshot(std::string_view srcDb, std::string_view dstPath) const;

private:
    CryptoManager& crypto_;
    EventLogger& logger_;
};

class RecoveryManager {
public:
    RecoveryManager(CryptoManager& crypto, AuthManager& auth, EventLogger& logger);
    Result<std::vector<std::string>> generateRecoveryCodes(std::size_t count = 8) const;

private:
    CryptoManager& crypto_;
    AuthManager& auth_;
    EventLogger& logger_;
};

} // namespace oten
