#include "ui/main_window.hpp"

#include <QFrame>
#include <QHBoxLayout>
#include <QInputDialog>
#include <QLabel>
#include <QLineEdit>
#include <QMessageBox>
#include <QPushButton>
#include <QVBoxLayout>

namespace oten::ui {

MainWindow::MainWindow(
    AuthManager& auth,
    CryptoManager& crypto,
    VaultManager& vault,
    IntegrityChecker& integrity,
    SecurityMonitor& monitor,
    BackupManager& backup,
    RecoveryManager& recovery,
    ConfigManager& config,
    EventLogger& logger,
    QWidget* parent)
    : QMainWindow(parent),
      auth_(auth),
      crypto_(crypto),
      vault_(vault),
      integrity_(integrity),
      monitor_(monitor),
      backup_(backup),
      recovery_(recovery),
      config_(config),
      logger_(logger) {
    setWindowTitle(QStringLiteral("OTen — Private Security Core"));
    resize(1240, 780);

    rootStack_ = new QStackedWidget(this);
    rootStack_->setObjectName(QStringLiteral("RootCanvas"));
    rootStack_->addWidget(buildAuthGateView());
    rootStack_->addWidget(buildShellView());
    setCentralWidget(rootStack_);
}

QWidget* MainWindow::buildAuthGateView() {
    auto* container = new QWidget(this);
    auto* layout = new QVBoxLayout(container);
    layout->setAlignment(Qt::AlignCenter);

    auto* card = new QFrame(container);
    card->setObjectName(QStringLiteral("Card"));
    card->setFixedWidth(420);
    auto* form = new QVBoxLayout(card);
    form->setContentsMargins(32, 32, 32, 32);
    form->setSpacing(14);

    auto* title = new QLabel(QStringLiteral("OTen"), card);
    title->setStyleSheet(QStringLiteral("font-size: 26px; font-weight: 700; letter-spacing: -0.5px;"));
    auto* sub = new QLabel(QStringLiteral("Offline Private Security Core · Unlock with Master Passphrase"), card);
    sub->setWordWrap(true);
    sub->setStyleSheet(QStringLiteral("color: #A1A1AA; font-size: 12px;"));

    auto* passInput = new QLineEdit(card);
    passInput->setEchoMode(QLineEdit::Password);
    passInput->setPlaceholderText(QStringLiteral("Master passphrase"));

    auto* unlockBtn = new QPushButton(QStringLiteral("Unlock Vault"), card);
    unlockBtn->setObjectName(QStringLiteral("PrimaryButton"));

    connect(unlockBtn, &QPushButton::clicked, this, [this, passInput]() {
        const std::string pass = passInput->text().toStdString();
        passInput->clear();
        const Status st = auth_.unlock(pass);
        if (!st.ok()) {
            QMessageBox::warning(this, QStringLiteral("Unlock Failed"), QString::fromStdString(st.message));
            return;
        }
        rootStack_->setCurrentIndex(1);
    });

    form->addWidget(title);
    form->addWidget(sub);
    form->addSpacing(6);
    form->addWidget(passInput);
    form->addWidget(unlockBtn);
    layout->addWidget(card);
    return container;
}

QWidget* MainWindow::buildShellView() {
    auto* shell = new QWidget(this);
    auto* hbox = new QHBoxLayout(shell);
    hbox->setContentsMargins(0, 0, 0, 0);
    hbox->setSpacing(0);

    auto* sidebar = new QFrame(shell);
    sidebar->setObjectName(QStringLiteral("Sidebar"));
    sidebar->setFixedWidth(240);
    auto* nav = new QVBoxLayout(sidebar);
    nav->setContentsMargins(16, 22, 16, 18);
    nav->setSpacing(6);

    auto* brand = new QLabel(QStringLiteral("OTen"), sidebar);
    brand->setStyleSheet(QStringLiteral("font-size: 18px; font-weight: 700; padding-left: 8px;"));
    nav->addWidget(brand);
    nav->addSpacing(12);

    pageStack_ = new QStackedWidget(shell);
    const QStringList labels = {
        QStringLiteral("Dashboard"),
        QStringLiteral("Projects"),
        QStringLiteral("Encrypted Vault"),
        QStringLiteral("Integrity Checker"),
        QStringLiteral("Security Monitor"),
        QStringLiteral("Backup & Recovery"),
        QStringLiteral("Audit Log"),
        QStringLiteral("Settings"),
    };

    for (int i = 0; i < labels.size(); ++i) {
        auto* btn = new QPushButton(labels[i], sidebar);
        btn->setObjectName(QStringLiteral("NavButton"));
        btn->setProperty("active", i == 0);
        nav->addWidget(btn);

        auto* page = new QWidget(pageStack_);
        auto* pv = new QVBoxLayout(page);
        pv->setContentsMargins(32, 28, 32, 28);
        auto* heading = new QLabel(labels[i], page);
        heading->setStyleSheet(QStringLiteral("font-size: 22px; font-weight: 600;"));
        pv->addWidget(heading);
        pv->addStretch();
        pageStack_->addWidget(page);

        connect(btn, &QPushButton::clicked, this, [this, i]() {
            pageStack_->setCurrentIndex(i);
        });
    }

    nav->addStretch();
    auto* lockBtn = new QPushButton(QStringLiteral("Lock Session"), sidebar);
    lockBtn->setObjectName(QStringLiteral("SecondaryButton"));
    connect(lockBtn, &QPushButton::clicked, this, [this]() {
        auth_.lock();
        rootStack_->setCurrentIndex(0);
    });
    nav->addWidget(lockBtn);

    hbox->addWidget(sidebar);
    hbox->addWidget(pageStack_, 1);
    return shell;
}

bool MainWindow::confirmDestructive(const QString& message) {
    bool ok = false;
    const QString text = QInputDialog::getText(
        this,
        QStringLiteral("Confirm Destructive Action"),
        message + QStringLiteral("\n\nType CONFIRM to proceed:"),
        QLineEdit::Normal,
        QString(),
        &ok);
    return ok && text.trimmed() == QStringLiteral("CONFIRM");
}

} // namespace oten::ui
