#pragma once

#include <array>
#include <cstdint>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace oten {

enum class ErrorCode {
    Ok = 0,
    NotInitialized,
    AlreadyInitialized,
    SessionLocked,
    InvalidPassphrase,
    LockoutActive,
    AuthTagFailed,
    IntegrityMismatch,
    CorruptedEnvelope,
    NotFound,
    AlreadyExists,
    ValidationFailed,
    ConfirmationRequired,
    SignatureInvalid,
    StorageError,
    UnsupportedPlatform,
};

struct Status {
    ErrorCode code{ErrorCode::Ok};
    std::string message;

    [[nodiscard]] bool ok() const noexcept { return code == ErrorCode::Ok; }
    static Status Ok() { return {ErrorCode::Ok, {}}; }
    static Status Fail(ErrorCode c, std::string msg) { return {c, std::move(msg)}; }
};

template <typename T>
struct Result {
    Status status;
    T value{};

    [[nodiscard]] bool ok() const noexcept { return status.ok(); }
};

struct SecureBuffer {
    std::vector<std::uint8_t> bytes;

    SecureBuffer() = default;
    explicit SecureBuffer(std::size_t n) : bytes(n) {}
    SecureBuffer(const SecureBuffer&) = delete;
    SecureBuffer& operator=(const SecureBuffer&) = delete;
    SecureBuffer(SecureBuffer&&) noexcept = default;
    SecureBuffer& operator=(SecureBuffer&&) noexcept = default;
    ~SecureBuffer();

    void wipe() noexcept;
};

constexpr std::size_t kKeyBytes = 32;
constexpr std::size_t kXChaChaNonceBytes = 24;
constexpr std::size_t kSaltBytes = 16;

} // namespace oten
