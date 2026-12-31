#pragma once

#include "oten/types.hpp"

#include <string>
#include <string_view>

namespace oten {

struct SecurityConfig {
    int autolockMinutes{10};
    int maxAuthAttempts{5};
    int lockoutBaseSeconds{15};
    int backupRetention{10};
    bool requireConfirmDestructive{true};
    bool dpapiKeyWrapping{true};
    bool verifyIntegrityOnRead{true};
    bool offlineModeEnforced{true};
    bool updateRequireSignature{true};
};

class ConfigManager {
public:
    Status set(std::string_view key, std::string_view rawValue);
    void resetDefaults();
    [[nodiscard]] const SecurityConfig& current() const noexcept { return cfg_; }

private:
    SecurityConfig cfg_{};
};

} // namespace oten
