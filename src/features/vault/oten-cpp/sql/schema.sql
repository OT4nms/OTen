-- OTen SQLite 3 Schema (WAL, Foreign Keys, secure_delete)
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA secure_delete = ON;

CREATE TABLE IF NOT EXISTS auth_state (
    id                 INTEGER PRIMARY KEY CHECK (id = 1),
    account_name       TEXT    NOT NULL,
    kdf_alg            TEXT    NOT NULL,
    salt_blob          BLOB    NOT NULL,
    verifier_blob      BLOB    NOT NULL,
    wrapped_master_key BLOB    NOT NULL,
    dpapi_wrapped      INTEGER NOT NULL DEFAULT 1,
    failed_attempts    INTEGER NOT NULL DEFAULT 0,
    lockout_until      INTEGER NOT NULL DEFAULT 0,
    updated_at         TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS vaults (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL UNIQUE,
    description TEXT    NOT NULL DEFAULT '',
    wrapped_dek BLOB    NOT NULL,
    created_at  TEXT    NOT NULL,
    updated_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS vault_items (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    vault_id        INTEGER NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
    item_name       TEXT    NOT NULL,
    plain_bytes     INTEGER NOT NULL,
    sha256_plain    TEXT    NOT NULL,
    sha256_cipher   TEXT    NOT NULL,
    aead_nonce      BLOB    NOT NULL,
    aead_aad        BLOB    NOT NULL,
    aead_ciphertext BLOB    NOT NULL,
    created_at      TEXT    NOT NULL,
    updated_at      TEXT    NOT NULL,
    UNIQUE(vault_id, item_name)
);

CREATE TABLE IF NOT EXISTS recovery_slots (
    slot_id            INTEGER PRIMARY KEY,
    salt_blob          BLOB    NOT NULL,
    code_hash_hex      TEXT    NOT NULL,
    wrapped_master_key BLOB    NOT NULL,
    used               INTEGER NOT NULL DEFAULT 0,
    used_at            TEXT
);

CREATE TABLE IF NOT EXISTS integrity_baselines (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    scope         TEXT    NOT NULL,
    item_path     TEXT    NOT NULL,
    sha256_cipher TEXT    NOT NULL,
    recorded_at   TEXT    NOT NULL,
    UNIQUE(scope, item_path)
);

CREATE TABLE IF NOT EXISTS audit_events (
    seq           INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp_utc TEXT    NOT NULL,
    level         TEXT    NOT NULL,
    module        TEXT    NOT NULL,
    action        TEXT    NOT NULL,
    detail        TEXT    NOT NULL,
    prev_hash     TEXT    NOT NULL,
    entry_hash    TEXT    NOT NULL
);
