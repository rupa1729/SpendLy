/**
 * Migration runner for SpendLy SQLite database.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { MIGRATIONS } from './schema';

/**
 * Runs pending schema migrations on the provided database instance.
 */
export async function runMigrations(db: SQLiteDatabase): Promise<number> {
  // Ensure foreign keys and WAL mode are enabled
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await db.execAsync('PRAGMA journal_mode = WAL;');

  // Create schema_migrations table if not exists
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  // Get list of already applied versions
  const appliedRows = await db.getAllAsync<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC'
  );
  const appliedVersions = new Set(appliedRows.map((r) => r.version));

  let migratedCount = 0;

  for (const migration of MIGRATIONS) {
    if (!appliedVersions.has(migration.version)) {
      await db.withExclusiveTransactionAsync(async (txn) => {
        await txn.execAsync(migration.up);
        await txn.runAsync(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [migration.version, migration.name, Date.now()]
        );
        await txn.execAsync(`PRAGMA user_version = ${migration.version};`);
      });
      migratedCount++;
    }
  }

  return migratedCount;
}

/**
 * Gets the current database schema version.
 */
export async function getCurrentSchemaVersion(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  return row?.user_version ?? 0;
}
