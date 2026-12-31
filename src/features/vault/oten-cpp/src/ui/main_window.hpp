#pragma once

#include "oten/auth_manager.hpp"
#include "oten/backup_manager.hpp"
#include "oten/config_manager.hpp"
#include "oten/crypto_manager.hpp"
#include "oten/event_logger.hpp"
#include "oten/integrity_checker.hpp"
#include "oten/recovery_manager.hpp"
#include "oten/security_monitor.hpp"
#include "oten/vault_manager.hpp"

#include <QMainWindow>
#include <QStackedWidget>

namespace oten::ui {

class MainWindow : public QMainWindow {
    Q_OBJECT

public:
    MainWindow(
        AuthManager& auth,
        CryptoManager& crypto,
        VaultManager& vault,
        IntegrityChecker& integrity,
        SecurityMonitor& monitor,
        BackupManager& backup,
        RecoveryManager& recovery,
        ConfigManager& config,
        EventLogger& logger,
        QWidget* parent = nullptr);

private:
    QWidget* buildAuthGateView();
    QWidget* buildShellView();
    bool confirmDestructive(const QString& message);

    AuthManager& auth_;
    CryptoManager& crypto_;
    VaultManager& vault_;
    IntegrityChecker& integrity_;
    SecurityMonitor& monitor_;
    BackupManager& backup_;
    RecoveryManager& recovery_;
    ConfigManager& config_;
    EventLogger& logger_;

    QStackedWidget* rootStack_{nullptr};
    QStackedWidget* pageStack_{nullptr};
};

} // namespace oten::ui
