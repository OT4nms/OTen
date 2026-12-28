# OTen Database Architecture & Cloud SQL PostgreSQL Migration Plan

## 1. Complete SQLite Database Audit
- **Primary Engine**: Node.js `node:sqlite` (`DatabaseSync`) in `server.ts` (plus local CLI `admin-server.ts` and legacy subset in `backend/app/database.py`).
- **PRAGMA & WAL Settings**:
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA synchronous = NORMAL;`
  - `PRAGMA busy_timeout = 5000;`
  - `checkpointDatabase()` runs `PRAGMA wal_checkpoint(TRUNCATE);` on startup, every 5 minutes, after 6-hour cleanup, and on `SIGINT`/`SIGTERM` shutdown.
- **Transactions**:
  - All multi-step writes now use `runInTransaction()` (`BEGIN IMMEDIATE ... COMMIT / ROLLBACK`) so concurrent write transactions serialize cleanly without SQLITE_BUSY races.
- **Schema Inventory (32 Tables in Topological Dependency Order)**:
  1. `settings` (PK `key`)
  2. `admin_portal_auth` (`CHECK (id = 1)`)
  3. `users` (`AUTOINCREMENT` PK, `UNIQUE(email)`, expression index `idx_users_email_nocase`)
  4. `email_verification_codes`
  5. `sessions` (FK `user_id -> users.id`)
  6. `usage_daily` (Composite PK `(user_id, day)`, FK `users.id`)
  7. `user_settings` (Composite PK `(user_id, key)`, FK `users.id`)
  8. `user_memories`
  9. `admin_console_sessions` (PK `token_hash`, FK `users.id`)
  10. `upgrade_requests` (FK `users.id`, includes `product`)
  11. `support_messages` (FK `users.id ON DELETE SET NULL`)
  12. `payment_transactions` (FK `users.id`, `UNIQUE(provider, external_id)`)
  13. `user_plugin_connections` (FK `users.id`, `UNIQUE(user_id, provider)`)
  14. `conversations`
  15. `messages` (FK `conversation_id -> conversations.id`)
  16. `documents`
  17. `generated_archives`
  18. `workflows` (`UNIQUE(name)`)
  19. `agent_actions`
  20. `audit_logs`
  21. `games`
  22. `otex_projects` (FK `users.id`, includes `is_pinned`, `last_opened_at`, `local_path`, `source_type`)
  23. `otex_project_files` (FK `otex_projects.id`, `users.id`, `UNIQUE(project_id, path)`)
  24. `otex_conversations` (FK `users.id`, `otex_projects.id ON DELETE SET NULL`)
  25. `otex_chat_messages` (FK `users.id`, `otex_projects.id`, `otex_conversations.id`)
  26. `otex_file_snapshots` (FK `otex_projects.id`, `users.id`)
  27. `otex_command_runs` (FK `otex_projects.id`, `users.id`)
  28. `otex_generated_docs` (FK `users.id`, `otex_projects.id ON DELETE SET NULL`)
  29. `otex_skills` (FK `users.id`, `UNIQUE(user_id, slug)`)
  30. `otex_build_runs` (`server/otexIncrementalBuilder.ts`)
  31. `error_events` (`server/errorMonitor.ts`, `UNIQUE(fingerprint)`)
  32. `service_health_history` (`server/systemHealth.ts`)

---

## 2. Why SQLite on GCS FUSE Is Blocked
- Google Cloud Storage FUSE is an object-storage mount, **not** a POSIX block filesystem. It lacks atomic byte-range `fcntl` locking and coherent memory-mapped `-shm` WAL frames required by SQLite WAL.
- Mounting `oten_web.db` on GCS FUSE causes WAL corruption, silent data loss across Cloud Run cold starts, and `SQLITE_BUSY` / `SQLITE_CORRUPT` failures.
- **Implemented Safeguard**: `assertSqliteNotOnGcsFuse()` in `server/dbMigration.ts` checks `/proc/mounts` at server boot and refuses to open SQLite on `gcsfuse` / `fuse.gcsfuse` / object-storage mounts.
- **GCS Separation**: `OTEN_UPLOADS_DIR` and `OTEN_BACKUPS_DIR` are decoupled from `OTEN_DATA_DIR`, keeping Google Cloud Storage strictly for uploaded files and backup archives.

---

## 3. Cloud SQL PostgreSQL Target Architecture
- **Production Database**: Google Cloud SQL for PostgreSQL 16 (Unix domain socket `/cloudsql/<PROJECT_ID>:<REGION>:<INSTANCE_NAME>` via Cloud Run Auth Proxy; structured `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` env vars).
- **Local & Electron Desktop**: Continues to support local POSIX disk SQLite (`.oten_data/oten_web.db`) cleanly when running single-user/local development.
- **Uploaded Files & Backups**: Dedicated versioned GCS buckets mounted at `/mnt/uploads` and `/mnt/backups` (never `.db` files).

---

## 4. Safe Migration & Rollback Procedure

### Step 1: Audit Source SQLite Database
```bash
npx tsx scripts/db-migrate.ts audit
```
Confirms `integrity_ok: true`, zero `foreign_key_violations`, valid mount type, and baseline per-table row counts + SHA-256 digests.

### Step 2: Take Hot Verified Backup (and Archive to GCS Backups Bucket)
```bash
npx tsx scripts/db-migrate.ts backup --label pre-cloudsql
npx tsx scripts/db-migrate.ts verify-backup ./.oten_data/backups/<BACKUP_ID>/backup.manifest.json
```
Uses `PRAGMA wal_checkpoint(TRUNCATE)` + `VACUUM INTO` followed by independent `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, and SHA-256 manifest verification. Upload the verified backup folder to `gs://<YOUR_GCS_BACKUPS_BUCKET>/sqlite-archives/`.

### Step 3: Export Topological PostgreSQL Migration Bundle
```bash
npx tsx scripts/db-migrate.ts export-postgres --out ./.oten_data/postgres_migration_bundle
npx tsx scripts/db-migrate.ts verify-bundle ./.oten_data/postgres_migration_bundle --db ./.oten_data/oten_web.db
```
Produces:
- `schema.postgres.sql` (32 tables + constraints + indexes in strict parent-before-child topological order)
- `tables/01_...ndjson` through `tables/32_...ndjson` (deterministic ordered exports)
- `sequences.postgres.sql` (`setval(pg_get_serial_sequence(...))` to prevent primary key ID collisions)
- `rollback.postgres.sql` (clean reverse-topological teardown if re-running initial load)
- `manifest.json` (per-table row counts, min/max IDs, and SHA-256 row digests)

### Step 4: Load & Verify in Cloud SQL PostgreSQL (Staging First)
1. Provision Cloud SQL for PostgreSQL 16 (Consent Gate + `cloudsql-setup` skill or `gcloud sql instances create`).
2. Wire the Cloud SQL PostgreSQL runtime repository (`pg` + `drizzle-orm` using `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`) into `server.ts`, `server/errorMonitor.ts`, `server/systemHealth.ts`, and `server/otexIncrementalBuilder.ts`.
3. Apply `schema.postgres.sql`, load the NDJSON tables in topological order inside a transaction, then apply `sequences.postgres.sql`.
4. Compare PostgreSQL `COUNT(*)` and `MIN(id)`/`MAX(id)` per table against `manifest.json` before switching traffic.

### Step 5: Rollback Procedure
- **If initial Postgres import fails**: Run `rollback.postgres.sql`, fix data/schema issue, and re-run from the verified SQLite backup.
- **If local/staging SQLite rollback is needed**:
  ```bash
  npx tsx scripts/db-migrate.ts restore ./.oten_data/backups/<BACKUP_ID>/oten_web.backup.db
  ```
  Automatically saves a `.pre-rollback-*.bak` safety copy, cleans stale `-wal`/`-shm` sidecars, restores atomically via rename, and verifies `PRAGMA integrity_check === "ok"`.
- **If live cutover fails**: Keep Cloud Run traffic routed to the prior revision or pause writes; do not delete the archived SQLite backup or pre-cutover Cloud SQL point-in-time snapshot.
