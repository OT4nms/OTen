#include "oten/crypto_manager.hpp"
#include "oten/event_logger.hpp"

#include <cassert>
#include <iostream>
#include <string>

int main() {
    oten::CryptoManager crypto;
    assert(crypto.initialize().ok());

    oten::SecureBuffer key(oten::kKeyBytes);
    crypto.randomFill(key.bytes);
    const std::string msg = "OTEN_WINDOWS_VERIFY";
    const std::string aad = "oten:test";

    auto enc = crypto.encrypt(
        key.bytes,
        {reinterpret_cast<const std::uint8_t*>(msg.data()), msg.size()},
        {reinterpret_cast<const std::uint8_t*>(aad.data()), aad.size()});
    assert(enc.ok());

    auto dec = crypto.decrypt(
        key.bytes,
        enc.value,
        {reinterpret_cast<const std::uint8_t*>(aad.data()), aad.size()});
    assert(dec.ok());
    assert(std::string(dec.value.bytes.begin(), dec.value.bytes.end()) == msg);

    enc.value.ciphertext[0] ^= 0xff;
    auto bad = crypto.decrypt(
        key.bytes,
        enc.value,
        {reinterpret_cast<const std::uint8_t*>(aad.data()), aad.size()});
    assert(!bad.ok());

    oten::EventLogger logger(crypto);
    logger.append(oten::EventLevel::Security, "TEST", "BOOT", "password=hidden");
    assert(logger.verifyChain().valid);
    assert(logger.entries()[0].detail.find("hidden") == std::string::npos);

    std::cout << "[OK] OTen C++20 security tests passed.\n";
    return 0;
}
