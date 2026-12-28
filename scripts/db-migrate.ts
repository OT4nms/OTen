import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  assertSqliteNotOnGcsFuse,
  auditSqliteDatabase,
  createSqliteBackup,
  exportSqliteMigrationBundle,
  restoreSqliteBackup,
  verifyMigrationBundle,
  verifySqliteBackup,
} from "../server/dbMigration.ts";

function parseFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1]) return args[idx + 1];
  return undefined;
}

function resolveDefaultDbPath(args: string[]): string {
  const explicit = parseFlag(args, "--db");
  if (explicit) return path.resolve(explicit);
  const dataDir = path.resolve(process.cwd(), process.env.OTEN_DATA_DIR || ".oten_data");
  return path.resolve(dataDir, "oten_web.db");
}

function main() {
  const [, , cmd, ...args] = process.argv;
  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log(
      [
        "OTen Database Audit, Backup & Cloud SQL Migration CLI",
        "",
        "Commands:",
        "  npx tsx scripts/db-migrate.ts audit [--db <path>]",
        "  npx tsx scripts/db-migrate.ts backup [--db <path>] [--out <dir>] [--label <name>]",
        "  npx tsx scripts/db-migrate.ts verify-backup <manifest-or-db-path>",
        "  npx tsx scripts/db-migrate.ts restore <backup-db-path> [--db <target-path>]",
        "  npx tsx scripts/db-migrate.ts export-postgres [--db <path>] [--out <bundle-dir>]",
        "  npx tsx scripts/db-migrate.ts verify-bundle <bundle-dir> [--db <source-db-path>]",
      ].join("\n")
    );
    return;
  }

  const dbPath = resolveDefaultDbPath(args);

  if (cmd === "verify-backup") {
    const target = args[0];
    if (!target) throw new Error("Missing <manifest-or-db-path>.");
    const res = verifySqliteBackup(target);
    console.log(JSON.stringify(res, null, 2));
    if (!res.valid) process.exit(1);
    return;
  }

  if (cmd === "restore") {
    const backupDb = args[0];
    if (!backupDb) throw new Error("Missing <backup-db-path>.");
    assertSqliteNotOnGcsFuse(dbPath);
    const res = restoreSqliteBackup(DatabaseSync, backupDb, dbPath);
    console.log(JSON.stringify({ ok: true, ...res }, null, 2));
    return;
  }

  if (cmd === "verify-bundle") {
    const bundleDir = args[0];
    if (!bundleDir) throw new Error("Missing <bundle-dir>.");
    let sourceSqlite: DatabaseSync | undefined;
    const explicitDb = parseFlag(args, "--db");
    if (explicitDb && fs.existsSync(explicitDb)) {
      assertSqliteNotOnGcsFuse(explicitDb);
      sourceSqlite = new DatabaseSync(explicitDb);
      sourceSqlite.exec("PRAGMA foreign_keys = ON;");
    }
    try {
      const res = verifyMigrationBundle(bundleDir, sourceSqlite);
      console.log(JSON.stringify(res, null, 2));
      if (!res.valid) process.exit(1);
    } finally {
      sourceSqlite?.close();
    }
    return;
  }

  if (!fs.existsSync(dbPath)) {
    throw new Error(`SQLite database not found at: ${dbPath}`);
  }
  assertSqliteNotOnGcsFuse(dbPath);
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec("PRAGMA busy_timeout = 5000;");

  try {
    if (cmd === "audit") {
      const report = auditSqliteDatabase(sqlite, dbPath);
      console.log(JSON.stringify(report, null, 2));
      if (!report.integrity_ok || report.foreign_key_violations.length > 0 || report.mount_check.isDisallowedObjectFuse) {
        process.exit(1);
      }
      return;
    }

    if (cmd === "backup") {
      const outDir = path.resolve(
        parseFlag(args, "--out") || path.join(path.dirname(dbPath), "backups")
      );
      const label = parseFlag(args, "--label") || "manual";
      const res = createSqliteBackup(sqlite, dbPath, outDir, label);
      console.log(JSON.stringify({ ok: true, ...res }, null, 2));
      return;
    }

    if (cmd === "export-postgres") {
      const outDir = path.resolve(
        parseFlag(args, "--out") || path.join(path.dirname(dbPath), "postgres_migration_bundle")
      );
      const manifest = exportSqliteMigrationBundle(sqlite, dbPath, outDir);
      console.log(JSON.stringify({ ok: true, bundle_dir: outDir, ...manifest }, null, 2));
      return;
    }

    throw new Error(`Unknown command: ${cmd}`);
  } finally {
    sqlite.close();
  }
}

main();
