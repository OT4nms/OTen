import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  OTEN_POSTGRES_TABLE_SPECS,
  assertSqliteNotOnGcsFuse,
  auditSqliteDatabase,
  createSqliteBackup,
  exportSqliteMigrationBundle,
  generatePostgresRollbackSql,
  generatePostgresSchemaSql,
  generatePostgresSequenceResetSql,
  inspectMountTypeForPath,
  isCloudRunRuntime,
  isCloudSqlEnvConfigured,
  restoreSqliteBackup,
  verifyMigrationBundle,
  verifySqliteBackup,
} from "../server/dbMigration.ts";
import { initErrorMonitoringTable } from "../server/errorMonitor.ts";
import { initOtexBuildRunsTable } from "../server/otexIncrementalBuilder.ts";
import { initSystemHealthTable } from "../server/systemHealth.ts";

function createTestOtenSqlite(dbPath: string): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA busy_timeout = 5000;");

  // Apply the core relational tables + subsystem tables matching server.ts
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS admin_portal_auth (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      is_banned INTEGER NOT NULL DEFAULT 0,
      banned_reason TEXT NOT NULL DEFAULT '',
      banned_at TEXT,
      last_active_at TEXT,
      plan TEXT NOT NULL DEFAULT 'free',
      game_studio_unlocked INTEGER NOT NULL DEFAULT 0,
      otex_code_unlocked INTEGER NOT NULL DEFAULT 0,
      firebase_uid TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'email',
      auth_provider_id TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      user_id INTEGER
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'auto',
      tool_calls_json TEXT NOT NULL DEFAULT '[]',
      attachments_json TEXT NOT NULL DEFAULT '[]',
      timestamp TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS otex_projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      stack TEXT NOT NULL DEFAULT 'web',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      last_opened_at TEXT NOT NULL DEFAULT '',
      local_path TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL DEFAULT 'workspace',
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS otex_project_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      path TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'text',
      content TEXT NOT NULL DEFAULT '',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, path),
      FOREIGN KEY (project_id) REFERENCES otex_projects(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
  initErrorMonitoringTable(db);
  initSystemHealthTable(db);
  initOtexBuildRunsTable(db);
  return db;
}

test("assertSqliteNotOnGcsFuse blocks gcsfuse and object-storage mounts while permitting POSIX local disk", () => {
  const sampleMounts = [
    "/dev/nvme0n1p1 / ext4 rw,relatime 0 0",
    "tmpfs /tmp tmpfs rw,nosuid,nodev 0 0",
    "oten-uploads-bucket /mnt/uploads fuse.gcsfuse rw,nosuid,nodev 0 0",
    "oten-backups-bucket /mnt/backups gcsfuse rw 0 0",
  ].join("\n");

  const safeCheck = inspectMountTypeForPath("/tmp/oten_scratch/oten_web.db", sampleMounts);
  assert.equal(safeCheck.fsType, "tmpfs");
  assert.equal(safeCheck.isDisallowedObjectFuse, false);
  assert.doesNotThrow(() => assertSqliteNotOnGcsFuse("/tmp/oten_scratch/oten_web.db", sampleMounts));

  const uploadsFuse = inspectMountTypeForPath("/mnt/uploads/oten_web.db", sampleMounts);
  assert.equal(uploadsFuse.fsType, "fuse.gcsfuse");
  assert.equal(uploadsFuse.isDisallowedObjectFuse, true);

  assert.throws(
    () => assertSqliteNotOnGcsFuse("/mnt/uploads/oten_web.db", sampleMounts),
    /MUST NOT be mounted on Google Cloud Storage FUSE/i
  );
  assert.throws(
    () => assertSqliteNotOnGcsFuse("/mnt/backups/sub/oten_web.db", sampleMounts),
    /MUST NOT be mounted on Google Cloud Storage FUSE/i
  );
});

test("Cloud SQL and Cloud Run environment helpers detect structured parameters accurately", () => {
  assert.equal(isCloudRunRuntime({ K_SERVICE: "oten-backend" }), true);
  assert.equal(isCloudRunRuntime({}), false);
  assert.equal(
    isCloudSqlEnvConfigured({
      SQL_HOST: "/cloudsql/proj:europe-west1:oten-db",
      SQL_USER: "oten_app",
      SQL_DB_NAME: "oten_production",
    }),
    true
  );
  assert.equal(isCloudSqlEnvConfigured({ SQL_HOST: "/cloudsql/proj:europe-west1:oten-db" }), false);
});

test("PostgreSQL schema, topological parent ordering, sequence reset, and rollback SQL cover all 32 tables", () => {
  assert.equal(OTEN_POSTGRES_TABLE_SPECS.length, 32);

  // Verify every parent table strictly precedes its children
  const orderMap = new Map(OTEN_POSTGRES_TABLE_SPECS.map((s) => [s.name, s.order]));
  for (const spec of OTEN_POSTGRES_TABLE_SPECS) {
    for (const parent of spec.parents) {
      const parentOrder = orderMap.get(parent);
      assert.ok(parentOrder !== undefined, `Missing parent spec: ${parent}`);
      assert.ok(parentOrder < spec.order, `Parent ${parent} (${parentOrder}) must precede ${spec.name} (${spec.order})`);
    }
  }

  const schemaSql = generatePostgresSchemaSql();
  assert.match(schemaSql, /BEGIN;/);
  assert.match(schemaSql, /COMMIT;/);
  assert.match(schemaSql, /BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY/);
  assert.match(schemaSql, /idx_users_email_nocase/);

  const seqSql = generatePostgresSequenceResetSql();
  assert.match(seqSql, /pg_get_serial_sequence\('users', 'id'\)/);
  assert.match(seqSql, /pg_get_serial_sequence\('otex_project_files', 'id'\)/);

  const rollbackSql = generatePostgresRollbackSql();
  assert.match(rollbackSql, /DROP TABLE IF EXISTS service_health_history CASCADE;/);
  assert.match(rollbackSql, /DROP TABLE IF EXISTS users CASCADE;/);
  // Reverse order check: child dropped before parent
  assert.ok(
    rollbackSql.indexOf("DROP TABLE IF EXISTS otex_project_files CASCADE;") <
      rollbackSql.indexOf("DROP TABLE IF EXISTS users CASCADE;")
  );
});

test("SQLite WAL persistence, hot VACUUM INTO backup, corruption rollback, and PostgreSQL bundle parity succeed end-to-end", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oten-db-mig-"));
  const dbPath = path.join(dir, "oten_web.db");
  const backupsDir = path.join(dir, "backups");
  const bundleDir = path.join(dir, "pg_bundle");

  let db = createTestOtenSqlite(dbPath);
  try {
    const now = "2026-12-27 10:00:00 UTC";
    const userRes = db
      .prepare(
        "INSERT INTO users (name, email, password_hash, role, plan, email_verified, created_at) VALUES (?, ?, ?, 'user', 'pro', 1, ?)"
      )
      .run("Alice Builder", "alice@oten.dev", "salt:hash", now);
    const userId = Number(userRes.lastInsertRowid);

    const convRes = db
      .prepare("INSERT INTO conversations (title, created_at, updated_at, user_id) VALUES (?, ?, ?, ?)")
      .run("Launch Planning", now, now, userId);
    const convId = Number(convRes.lastInsertRowid);

    db.prepare("INSERT INTO messages (conversation_id, role, content, timestamp) VALUES (?, 'user', ?, ?)").run(
      convId,
      "Persist this across restarts",
      now
    );

    const projRes = db
      .prepare("INSERT INTO otex_projects (user_id, name, description, stack, created_at, updated_at) VALUES (?, ?, ?, 'web', ?, ?)")
      .run(userId, "Sample Web App", "Test project", now, now);
    const projId = Number(projRes.lastInsertRowid);

    db.prepare(
      "INSERT INTO otex_project_files (project_id, user_id, path, language, content, size_bytes, updated_at) VALUES (?, ?, 'src/main.ts', 'typescript', ?, 24, ?)"
    ).run(projId, userId, "console.log('oten ok');\n", now);

    // Checkpoint WAL, close, and reopen to verify clean restart persistence
    db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    db.close();

    db = new DatabaseSync(dbPath);
    db.exec("PRAGMA foreign_keys = ON;");
    const persistedUser = db.prepare("SELECT email FROM users WHERE id = ?").get(userId) as { email: string } | undefined;
    assert.equal(persistedUser?.email, "alice@oten.dev");

    // 1. Audit
    const audit = auditSqliteDatabase(db, dbPath);
    assert.equal(audit.integrity_ok, true);
    assert.equal(audit.foreign_key_violations.length, 0);
    assert.equal(audit.pragmas.journal_mode.toLowerCase(), "wal");
    assert.equal(audit.pragmas.foreign_keys, 1);
    assert.equal(audit.total_rows, 5);

    // 2. Online Backup & Tamper Detection
    const backup = createSqliteBackup(db, dbPath, backupsDir, "pre-pg-cutover");
    assert.equal(backup.integrity_ok, true);
    assert.equal(backup.total_rows, 5);
    assert.equal(verifySqliteBackup(backup.manifest_path).valid, true);

    // 3. Export & Verify PostgreSQL Migration Bundle against Live SQLite
    const manifest = exportSqliteMigrationBundle(db, dbPath, bundleDir);
    assert.equal(manifest.integrity_ok, true);
    assert.equal(manifest.total_rows, 5);

    const bundleCheck = verifyMigrationBundle(bundleDir, db);
    assert.equal(bundleCheck.valid, true);
    assert.equal(bundleCheck.failures.length, 0);
    assert.equal(bundleCheck.total_rows, 5);

    // Tamper check on exported NDJSON catches checksum mismatch
    const usersFile = path.join(bundleDir, "tables/03_users.ndjson");
    const origUsers = fs.readFileSync(usersFile, "utf-8");
    fs.writeFileSync(usersFile, origUsers.replace("Alice Builder", "Mallory Tamper"), "utf-8");
    const tamperedCheck = verifyMigrationBundle(bundleDir, db);
    assert.equal(tamperedCheck.valid, false);
    assert.ok(tamperedCheck.failures.some((f) => f.includes("Digest mismatch")));

    // 4. Simulate accidental destructive mutation and verify atomic Rollback Restore
    db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    assert.equal((db.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number }).cnt, 0);
    db.close();

    const restored = restoreSqliteBackup(DatabaseSync, backup.backup_db_path, dbPath);
    assert.equal(restored.total_rows, 5);
    assert.ok(restored.pre_restore_safety_copy && fs.existsSync(restored.pre_restore_safety_copy));

    db = new DatabaseSync(dbPath);
    db.exec("PRAGMA foreign_keys = ON;");
    assert.equal((db.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number }).cnt, 1);
    assert.equal((db.prepare("SELECT COUNT(*) AS cnt FROM otex_project_files").get() as { cnt: number }).cnt, 1);
  } finally {
    try {
      db.close();
    } catch {
      // ignore if already closed
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
