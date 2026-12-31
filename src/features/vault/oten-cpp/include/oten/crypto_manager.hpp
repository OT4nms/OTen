#pragma once

#include "oten/types.hpp"

#include <array>
#include <cstdint>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace oten {

struct AeadEnvelope {
    std::array<char, 4> magic{'O', 'T', 'E', 'N'};
    std::uint8_t version{1};
    std::array<std::uint8_t, kXChaChaNonceBytes> nonce{};
    std::vector<std::uint8_t> aad;
    std::vector<std::uint8_t> ciphertext;
};

struct Argon2Params {
    std::uint64_t opslimit{0};
    std::size_t memlimit{0};
    std::array<std::uint8_t, kSaltBytes> salt{};
};

class CryptoManager {
public:
    Status initialize();
    Argon2Params generateArgon2Params() const;
    Result<SecureBuffer> deriveKeyArgon2id(std::string_view passphrase, const Argon2Params& params) const;
    Result<AeadEnvelope> encrypt(
        std::span<const std::uint8_t> key,
        std::span<const std::uint8_t> plaintext,
        std::span<const std::uint8_t> aad) const;
    Result<SecureBuffer> decrypt(
        std::span<const std::uint8_t> key,
        const AeadEnvelope& envelope,
        std::span<const std::uint8_t> expectedAad) const;
    std::string sha256Hex(std::span<const std::uint8_t> data) const;
    std::string sha256Hex(std::string_view text) const;
    bool constantTimeEqual(std::span<const std::uint8_t> a, std::span<const std::uint8_t> b) const noexcept;
    void randomFill(std::span<std::uint8_t> out) const noexcept;
    Status verifyUpdateSignature(
        std::span<const std::uint8_t> manifestBytes,
        std::span<const std::uint8_t> signatureBytes,
        std::span<const std::uint8_t> pinnedPublicKey) const;
    Result<std::vector<std::uint8_t>> dpapiProtect(std::span<const std::uint8_t> secret) const;
    Result<SecureBuffer> dpapiUnprotect(std::span<const std::uint8_t> blob) const;
    static void wipe(std::span<std::uint8_t> memory) noexcept;
};

} // namespace oten
