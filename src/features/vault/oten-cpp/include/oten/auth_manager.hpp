#pragma once

#include "oten/crypto_manager.hpp"
#include "oten/event_logger.hpp"

#include <chrono>
#include <optional>
#include <string_view>

namespace oten {

struct AuthPolicy {
    std::size_t minPassphraseLength{10};
    std::size_t maxFailedAttempts{5};
    std::chrono::seconds baseLockout{15};
    std::chrono::minutes autoLockTimeout{10};
};

class AuthManager {
public:
    AuthManager(CryptoManager& crypto, EventLogger& logger, AuthPolicy policy = {});
    Status initialize(std::string_view accountName, std::string_view masterPassphrase, bool bindWithDpapi);
    Status unlock(std::string_view masterPassphrase);
    void lock() noexcept;
    [[nodiscard]] bool isInitialized() const noexcept { return wrappedMaster_.has_value(); }
    [[nodiscard]] bool isUnlocked() const noexcept;
    [[nodiscard]] Result<std::span<const std::uint8_t>> masterKey() const;

private:
    CryptoManager& crypto_;
    EventLogger& logger_;
    AuthPolicy policy_;
    Argon2Params params_{};
    std::optional<AeadEnvelope> wrappedMaster_;
    std::vector<std::uint8_t> dpapiWrapped_;
    std::optional<SecureBuffer> unlockedMasterKey_;
    std::chrono::steady_clock::time_point lastActivity_{};
    std::size_t failedAttempts_{0};
    std::chrono::steady_clock::time_point lockoutUntil_{};
};

} // namespace oten
