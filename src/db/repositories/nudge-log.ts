/**
 * Nudge Log Repository for SpendLy.
 * Tracks fired nudges to prevent duplicate notifications and provide audit history.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import {
  generateId,
  type NewNudgeLog,
  type NudgeLog,
  type RepositoryWriteResult,
} from '../types';

interface RawNudgeLogRow {
  id: string;
  cycle_id: string | null;
  timestamp: number;
  threshold_amount: number;
  budget_remaining: number;
  message: string;
  goals_affected: string;
  channel: string;
  created_at: number;
}

function mapRowToNudgeLog(row: RawNudgeLogRow): NudgeLog {
  let goalsAffected: string[] = [];
  try {
    goalsAffected = JSON.parse(row.goals_affected);
  } catch {
    goalsAffected = [];
  }

  return {
    id: row.id,
    cycleId: row.cycle_id,
    timestamp: row.timestamp,
    thresholdAmount: row.threshold_amount,
    budgetRemaining: row.budget_remaining,
    message: row.message,
    goalsAffected,
    channel: row.channel as 'notification' | 'in_app',
    createdAt: row.created_at,
  };
}

export class NudgeLogRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async getRecent(limit = 50): Promise<NudgeLog[]> {
    const rows = await this.db.getAllAsync<RawNudgeLogRow>(
      'SELECT * FROM nudge_log ORDER BY timestamp DESC LIMIT ?',
      [limit]
    );
    return rows.map(mapRowToNudgeLog);
  }

  async getByCycle(cycleId: string): Promise<NudgeLog[]> {
    const rows = await this.db.getAllAsync<RawNudgeLogRow>(
      'SELECT * FROM nudge_log WHERE cycle_id = ? ORDER BY timestamp DESC',
      [cycleId]
    );
    return rows.map(mapRowToNudgeLog);
  }

  async log(input: NewNudgeLog): Promise<RepositoryWriteResult<NudgeLog>> {
    const id = input.id ?? generateId();
    const createdAt = input.createdAt ?? Date.now();
    const goalsAffectedJson = JSON.stringify(input.goalsAffected);

    await this.db.runAsync(
      `INSERT INTO nudge_log (
        id, cycle_id, timestamp, threshold_amount, budget_remaining, message,
        goals_affected, channel, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.cycleId ?? null,
        input.timestamp,
        input.thresholdAmount,
        input.budgetRemaining,
        input.message,
        goalsAffectedJson,
        input.channel,
        createdAt,
      ]
    );

    const created: NudgeLog = {
      id,
      cycleId: input.cycleId ?? null,
      timestamp: input.timestamp,
      thresholdAmount: input.thresholdAmount,
      budgetRemaining: input.budgetRemaining,
      message: input.message,
      goalsAffected: input.goalsAffected,
      channel: input.channel,
      createdAt,
    };

    return {
      data: created,
      invalidation: {
        entity: 'nudge_log',
        action: 'insert',
        affectedIds: [id],
        cycleId: input.cycleId,
      },
    };
  }
}
