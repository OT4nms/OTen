# OTen — Native Windows Desktop Suite (C++20 + Qt 6)

Proprietary, offline-first cybersecurity desktop application compiled into **`OTen.exe`**.

## 1. Fast Build on Windows 10 / 11 (~2 min)

Keep `vcpkg` fast (builds only `libsodium` and `sqlite3`) by installing prebuilt Qt 6 once:

```powershell
pip install aqtinstall
aqt install-qt windows desktop 6.8.2 win64_msvc2022_64 -O C:\Qt
```

Then run the build & launcher setup from a plain ASCII path (e.g. `C:\oten-cpp`):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup_oten_windows.ps1
```

## 2. Enable Terminal Launcher (`oten`)

Run once after building (user-scope `PATH`, no admin elevation required):

```powershell
.\scripts\register_oten_path.ps1 -InstallDir ".\build\Release"
```

Afterwards, typing **`oten`** in Windows Terminal or CMD opens the standalone **`OTen.exe`** graphical window directly with no console interaction required.

## 3. Security Architecture

- **Encryption**: `libsodium` `XChaCha20-Poly1305-IETF` AEAD + AAD binding
- **Key Derivation**: `Argon2id` + optional Windows DPAPI local user wrap
- **Integrity**: SHA-256 baseline verification + read-time ciphertext authentication
- **Database**: SQLite 3 (`WAL`, `foreign_keys = ON`, `secure_delete = ON`), prepared statements only
- **Update Trust**: Detached `Ed25519` signatures via `libsodium`
- **Memory Hygiene**: RAII `SecureBuffer` wiped with `sodium_memzero` on lock and exit
