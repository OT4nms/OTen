#pragma once

#include "oten/crypto_manager.hpp"

#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace oten {

enum class EventLevel { Info, Warn, Error, Security };

struct AuditEntry {
    std::uint64_t seq{0};
    std::string timestampUtc;
    EventLevel level{EventLevel::Info};
    std::string module;
    std::string action;
    std::string detail;
    std::string prevHash;
    std::string hash;
};

struct ChainVerification {
    bool valid{true};
    std::size_t checked{0};
    std::uint64_t brokenSeq{0};
    std::string reason;
};

class EventLogger {
public:
    explicit EventLogger(CryptoManager& crypto);
    Status append(EventLevel level, std::string_view module, std::string_view action, std::string_view detail);
    ChainVerification verifyChain() const;
    const std::vector<AuditEntry>& entries() const noexcept { return entries_; }

private:
    static std::string redactSecrets(std::string_view input);
    std::string computeHash(const AuditEntry& entry) const;
    CryptoManager& crypto_;
    std::vector<AuditEntry> entries_;
};

} // namespace oten
