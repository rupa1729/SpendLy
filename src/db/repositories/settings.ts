/**
 * Settings Repository for SpendLy.
 * Handles key-value configuration like last_sync_ts, nudge_threshold, backup_uri, etc.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import type { RepositoryWriteResult } from '../types';

export class SettingRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async get<T = string>(key: string, defaultValue?: T): Promise<T | null> {
    const row = await this.db.getFirstAsync<{ value: string }>(
      'SELECT value FROM settings WHERE key = ?',
      [key]
    );

    if (!row) {
      return defaultValue ?? null;
    }

    try {
      return JSON.parse(row.value) as T;
    } catch {
      return row.value as unknown as T;
    }
  }

  async set(
    key: string,
    value: unknown
  ): Promise<RepositoryWriteResult<{ key: string; value: string }>> {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    const updatedAt = Date.now();

    await this.db.runAsync(
      `INSERT INTO settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
      [key, serialized, updatedAt]
    );

    return {
      data: { key, value: serialized },
      invalidation: {
        entity: 'setting',
        action: 'update',
        affectedIds: [key],
      },
    };
  }

  async getAll(): Promise<Record<string, string>> {
    const rows = await this.db.getAllAsync<{ key: string; value: string }>(
      'SELECT key, value FROM settings'
    );

    const result: Record<string, string> = {};
    for (const r of rows) {
      result[r.key] = r.value;
    }
    return result;
  }

  async delete(key: string): Promise<RepositoryWriteResult<{ key: string }>> {
    await this.db.runAsync('DELETE FROM settings WHERE key = ?', [key]);

    return {
      data: { key },
      invalidation: {
        entity: 'setting',
        action: 'delete',
        affectedIds: [key],
      },
    };
  }
}
