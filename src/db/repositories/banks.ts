/**
 * Bank Repository for SpendLy.
 * Handles enabled bank profiles (SBI, Axis, etc.) and sender IDs.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import type { Bank, RepositoryWriteResult } from '../types';

interface RawBankRow {
  id: string;
  name: string;
  enabled: number;
  sender_ids: string;
  app_packages: string;
  updated_at: number;
}

function mapRowToBank(row: RawBankRow): Bank {
  let senderIds: string[] = [];
  try {
    senderIds = JSON.parse(row.sender_ids);
  } catch {
    senderIds = [];
  }

  let appPackages: string[] = [];
  try {
    appPackages = JSON.parse(row.app_packages);
  } catch {
    appPackages = [];
  }

  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled === 1,
    senderIds,
    appPackages,
    updatedAt: row.updated_at,
  };
}

export class BankRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async getAll(): Promise<Bank[]> {
    const rows = await this.db.getAllAsync<RawBankRow>(
      'SELECT * FROM banks ORDER BY name ASC'
    );
    return rows.map(mapRowToBank);
  }

  async getEnabled(): Promise<Bank[]> {
    const rows = await this.db.getAllAsync<RawBankRow>(
      'SELECT * FROM banks WHERE enabled = 1 ORDER BY name ASC'
    );
    return rows.map(mapRowToBank);
  }

  async getById(id: string): Promise<Bank | null> {
    const row = await this.db.getFirstAsync<RawBankRow>(
      'SELECT * FROM banks WHERE id = ?',
      [id]
    );
    return row ? mapRowToBank(row) : null;
  }

  async setEnabled(id: string, enabled: boolean): Promise<RepositoryWriteResult<Bank>> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new Error(`Bank with id "${id}" not found.`);
    }

    const updatedAt = Date.now();
    await this.db.runAsync(
      'UPDATE banks SET enabled = ?, updated_at = ? WHERE id = ?',
      [enabled ? 1 : 0, updatedAt, id]
    );

    const updated: Bank = {
      ...existing,
      enabled,
      updatedAt,
    };

    return {
      data: updated,
      invalidation: {
        entity: 'bank',
        action: 'update',
        affectedIds: [id],
      },
    };
  }

  async upsert(bank: Bank): Promise<RepositoryWriteResult<Bank>> {
    const updatedAt = bank.updatedAt || Date.now();
    const senderIdsJson = JSON.stringify(bank.senderIds);
    const appPackagesJson = JSON.stringify(bank.appPackages);

    await this.db.runAsync(
      `INSERT INTO banks (id, name, enabled, sender_ids, app_packages, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         enabled = excluded.enabled,
         sender_ids = excluded.sender_ids,
         app_packages = excluded.app_packages,
         updated_at = excluded.updated_at`,
      [bank.id, bank.name, bank.enabled ? 1 : 0, senderIdsJson, appPackagesJson, updatedAt]
    );

    const result: Bank = {
      ...bank,
      updatedAt,
    };

    return {
      data: result,
      invalidation: {
        entity: 'bank',
        action: 'update',
        affectedIds: [bank.id],
      },
    };
  }
}
