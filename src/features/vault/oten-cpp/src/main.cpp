#include "oten/auth_manager.hpp"
#include "oten/backup_manager.hpp"
#include "oten/config_manager.hpp"
#include "oten/crypto_manager.hpp"
#include "oten/event_logger.hpp"
#include "oten/integrity_checker.hpp"
#include "oten/recovery_manager.hpp"
#include "oten/security_monitor.hpp"
#include "oten/vault_manager.hpp"
#include "ui/main_window.hpp"

#include <QApplication>
#include <QFile>
#include <QLockFile>
#include <QStandardPaths>
#include <QDir>

int main(int argc, char* argv[]) {
    QApplication app(argc, argv);
    app.setApplicationName(QStringLiteral("OTen"));
    app.setOrganizationName(QStringLiteral("OTen"));
    app.setApplicationVersion(QStringLiteral("1.0.0"));

    // Single-instance guard so repeated `oten` launches do not corrupt local SQLite metadata.
    const QString dataDir = QStandardPaths::writableLocation(QStandardPaths::AppLocalDataLocation);
    QDir().mkpath(dataDir);
    QLockFile lockFile(dataDir + QStringLiteral("/oten.instance.lock"));
    if (!lockFile.tryLock(100)) {
        return 0;
    }

    // Apply Clean Noir & White Qt stylesheet.
    QFile qssFile(QStringLiteral(":/theme.qss"));
    if (qssFile.open(QIODevice::ReadOnly | QIODevice::Text)) {
        app.setStyleSheet(QString::fromUtf8(qssFile.readAll()));
    }

    oten::CryptoManager crypto;
    if (!crypto.initialize().ok()) {
        return 1;
    }

    oten::EventLogger logger(crypto);
    oten::ConfigManager config;
    oten::AuthManager auth(crypto, logger);
    oten::VaultManager vault(crypto, auth, logger);
    oten::IntegrityChecker integrity(crypto, logger);
    oten::SecurityMonitor monitor(auth, config, logger);
    oten::BackupManager backup(crypto, logger);
    oten::RecoveryManager recovery(crypto, auth, logger);

    vault.openDatabase((dataDir + QStringLiteral("/oten_vault.db")).toStdString());
    logger.append(oten::EventLevel::Info, "CORE", "BOOT", "OTen desktop window started offline.");

    oten::ui::MainWindow window(auth, crypto, vault, integrity, monitor, backup, recovery, config, logger);
    window.show();

    const int exitCode = app.exec();
    auth.lock(); // Zeroize in-memory master key before exit.
    return exitCode;
}
