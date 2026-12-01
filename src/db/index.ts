/**
 * SpendLy Database Layer Root.
 * Exposes database connection, migration runner, repositories, and seed functions.
 * SQLite is the single source of truth; only repositories touch SQLite directly.
 */

import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { runMigrations } from './migrations';
import {
  BankRepository,
  CycleRepository,
  CycleSummaryRepository,
  GoalRepository,
  GroupRepository,
  NudgeLogRepository,
  RuleRepository,
  SettingRepository,
  TransactionRepository,
} from './repositories';
import { seedDefaults, seedDemoData } from './seed';

export const DATABASE_NAME = 'spendly.db';

export interface DatabaseRepositories {
  transactions: TransactionRepository;
  groups: GroupRepository;
  rules: RuleRepository;
  banks: BankRepository;
  cycles: CycleRepository;
  cycleSummaries: CycleSummaryRepository;
  goals: GoalRepository;
  settings: SettingRepository;
  nudgeLog: NudgeLogRepository;
}

export interface SpendlyDatabase {
  db: SQLiteDatabase;
  repositories: DatabaseRepositories;
}

let dbInstance: SQLiteDatabase | null = null;
let reposInstance: DatabaseRepositories | null = null;
let initPromise: Promise<SpendlyDatabase> | null = null;

/**
 * Creates repository instances for a given SQLiteDatabase.
 */
export function createRepositories(db: SQLiteDatabase): DatabaseRepositories {
  return {
    transactions: new TransactionRepository(db),
    groups: new GroupRepository(db),
    rules: new RuleRepository(db),
    banks: new BankRepository(db),
    cycles: new CycleRepository(db),
    cycleSummaries: new CycleSummaryRepository(db),
    goals: new GoalRepository(db),
    settings: new SettingRepository(db),
    nudgeLog: new NudgeLogRepository(db),
  };
}

/**
 * Initializes the SpendLy SQLite database:
 * 1. Opens the database file `spendly.db`
 * 2. Runs versioned migrations
 * 3. Seeds default groups, banks, settings, and starter rules
 * 4. Optionally seeds demo data if `withDemoData` is true
 */
export async function initDatabase(options: { withDemoData?: boolean } = {}): Promise<SpendlyDatabase> {
  if (dbInstance && reposInstance) {
    if (options.withDemoData) {
      await seedDemoData(dbInstance);
    }
    return { db: dbInstance, repositories: reposInstance };
  }

  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const db = await openDatabaseAsync(DATABASE_NAME);
    await runMigrations(db);
    await seedDefaults(db);

    if (options.withDemoData) {
      await seedDemoData(db);
    }

    const repositories = createRepositories(db);
    dbInstance = db;
    reposInstance = repositories;

    return { db, repositories };
  })();

  return initPromise;
}

/**
 * Gets the current database and repository instances.
 * Throws if `initDatabase` has not been called.
 */
export function getDatabase(): SpendlyDatabase {
  if (!dbInstance || !reposInstance) {
    throw new Error('Database has not been initialized. Call `initDatabase()` first.');
  }
  return { db: dbInstance, repositories: reposInstance };
}

/**
 * Closes the database connection and resets the singleton instance.
 */
export async function closeDatabase(): Promise<void> {
  if (dbInstance) {
    await dbInstance.closeAsync();
    dbInstance = null;
    reposInstance = null;
    initPromise = null;
  }
}

// Re-export all database types, migrations, schemas, and repositories
export * from './types';
export * from './schema';
export * from './migrations';
export * from './repositories';
export * from './seed';
