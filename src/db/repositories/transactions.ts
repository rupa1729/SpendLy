/**
 * Transaction Repository for SpendLy.
 * Handles single/batch inserts, queries by range/cycle, deduplication checks, and aggregations.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import {
  type CycleAggregates,
  generateId,
  type GroupTotal,
  type NewTransaction,
  type RepositoryWriteResult,
  type Transaction,
  type UpdateTransactionInput,
} from '../types';

interface RawTransactionRow {
  id: string;
  amount: number;
  type: string;
  merchant: string;
  group_id: string | null;
  source: string;
  source_ref: string | null;
  bank_id: string | null;
  timestamp: number;
  cycle_id: string | null;
  raw_hash: string;
  balance_after: number | null;
  status: string;
  notes: string | null;
  created_at: number;
  updated_at: number;
}

function mapRowToTransaction(row: RawTransactionRow): Transaction {
  return {
    id: row.id,
    amount: row.amount,
    type: row.type as Transaction['type'],
    merchant: row.merchant,
    groupId: row.group_id,
    source: row.source as Transaction['source'],
    sourceRef: row.source_ref,
    bankId: row.bank_id,
    timestamp: row.timestamp,
    cycleId: row.cycle_id,
    rawHash: row.raw_hash,
    balanceAfter: row.balance_after,
    status: row.status as Transaction['status'],
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class TransactionRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async getById(id: string): Promise<Transaction | null> {
    const row = await this.db.getFirstAsync<RawTransactionRow>(
      'SELECT * FROM transactions WHERE id = ?',
      [id]
    );
    return row ? mapRowToTransaction(row) : null;
  }

  async getByRawHash(rawHash: string): Promise<Transaction | null> {
    const row = await this.db.getFirstAsync<RawTransactionRow>(
      'SELECT * FROM transactions WHERE raw_hash = ?',
      [rawHash]
    );
    return row ? mapRowToTransaction(row) : null;
  }

  async getByCycle(cycleId: string, limit = 500, offset = 0): Promise<Transaction[]> {
    const rows = await this.db.getAllAsync<RawTransactionRow>(
      `SELECT * FROM transactions
       WHERE cycle_id = ?
       ORDER BY timestamp DESC
       LIMIT ? OFFSET ?`,
      [cycleId, limit, offset]
    );
    return rows.map(mapRowToTransaction);
  }

  async getByDateRange(startDate: number, endDate: number): Promise<Transaction[]> {
    const rows = await this.db.getAllAsync<RawTransactionRow>(
      `SELECT * FROM transactions
       WHERE timestamp >= ? AND timestamp <= ?
       ORDER BY timestamp DESC`,
      [startDate, endDate]
    );
    return rows.map(mapRowToTransaction);
  }

  async getUntagged(cycleId?: string): Promise<Transaction[]> {
    if (cycleId) {
      const rows = await this.db.getAllAsync<RawTransactionRow>(
        `SELECT * FROM transactions
         WHERE cycle_id = ? AND (group_id IS NULL OR group_id = '')
         ORDER BY timestamp DESC`,
        [cycleId]
      );
      return rows.map(mapRowToTransaction);
    }
    const rows = await this.db.getAllAsync<RawTransactionRow>(
      `SELECT * FROM transactions
       WHERE group_id IS NULL OR group_id = ''
       ORDER BY timestamp DESC`
    );
    return rows.map(mapRowToTransaction);
  }

  async getNeedsReview(cycleId?: string): Promise<Transaction[]> {
    if (cycleId) {
      const rows = await this.db.getAllAsync<RawTransactionRow>(
        `SELECT * FROM transactions
         WHERE cycle_id = ? AND status = 'needs_review'
         ORDER BY timestamp DESC`,
        [cycleId]
      );
      return rows.map(mapRowToTransaction);
    }
    const rows = await this.db.getAllAsync<RawTransactionRow>(
      `SELECT * FROM transactions
       WHERE status = 'needs_review'
       ORDER BY timestamp DESC`
    );
    return rows.map(mapRowToTransaction);
  }

  async getGroupTotalsByCycle(cycleId: string): Promise<GroupTotal[]> {
    const rows = await this.db.getAllAsync<{
      group_id: string | null;
      group_name: string | null;
      group_color: string | null;
      total_paise: number;
      txn_count: number;
    }>(
      `SELECT
         t.group_id AS group_id,
         g.name AS group_name,
         g.color AS group_color,
         SUM(t.amount) AS total_paise,
         COUNT(t.id) AS txn_count
       FROM transactions t
       LEFT JOIN groups g ON t.group_id = g.id
       WHERE t.cycle_id = ? AND t.type = 'debit'
       GROUP BY t.group_id
       ORDER BY total_paise DESC`,
      [cycleId]
    );

    return rows.map((r) => ({
      groupId: r.group_id,
      groupName: r.group_name ?? 'Untagged',
      groupColor: r.group_color ?? '#94A3B8',
      totalPaise: r.total_paise ?? 0,
      count: r.txn_count ?? 0,
    }));
  }

  async getCycleAggregates(cycleId: string): Promise<CycleAggregates> {
    const row = await this.db.getFirstAsync<{
      income_paise: number | null;
      expense_paise: number | null;
      txn_count: number;
      untagged_count: number;
      needs_review_count: number;
    }>(
      `SELECT
         SUM(CASE WHEN type = 'credit' THEN amount ELSE 0 END) AS income_paise,
         SUM(CASE WHEN type = 'debit' THEN amount ELSE 0 END) AS expense_paise,
         COUNT(id) AS txn_count,
         SUM(CASE WHEN group_id IS NULL OR group_id = '' THEN 1 ELSE 0 END) AS untagged_count,
         SUM(CASE WHEN status = 'needs_review' THEN 1 ELSE 0 END) AS needs_review_count
       FROM transactions
       WHERE cycle_id = ?`,
      [cycleId]
    );

    const income = row?.income_paise ?? 0;
    const expense = row?.expense_paise ?? 0;

    return {
      cycleId,
      incomePaise: income,
      expensePaise: expense,
      savingsPaise: Math.max(0, income - expense),
      transactionCount: row?.txn_count ?? 0,
      untaggedCount: row?.untagged_count ?? 0,
      needsReviewCount: row?.needs_review_count ?? 0,
    };
  }

  async insert(input: NewTransaction): Promise<RepositoryWriteResult<Transaction>> {
    const now = Date.now();
    const id = input.id ?? generateId();
    const createdAt = input.createdAt ?? now;
    const updatedAt = input.updatedAt ?? now;

    await this.db.runAsync(
      `INSERT INTO transactions (
        id, amount, type, merchant, group_id, source, source_ref, bank_id,
        timestamp, cycle_id, raw_hash, balance_after, status, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.amount,
        input.type,
        input.merchant,
        input.groupId,
        input.source,
        input.sourceRef,
        input.bankId,
        input.timestamp,
        input.cycleId,
        input.rawHash,
        input.balanceAfter,
        input.status,
        input.notes ?? null,
        createdAt,
        updatedAt,
      ]
    );

    const created: Transaction = {
      id,
      amount: input.amount,
      type: input.type,
      merchant: input.merchant,
      groupId: input.groupId,
      source: input.source,
      sourceRef: input.sourceRef,
      bankId: input.bankId,
      timestamp: input.timestamp,
      cycleId: input.cycleId,
      rawHash: input.rawHash,
      balanceAfter: input.balanceAfter,
      status: input.status,
      notes: input.notes ?? null,
      createdAt,
      updatedAt,
    };

    return {
      data: created,
      invalidation: {
        entity: 'transaction',
        action: 'insert',
        affectedIds: [id],
        cycleId: input.cycleId,
        groupId: input.groupId,
        timestamp: input.timestamp,
      },
    };
  }

  /**
   * Batch inserts transactions using INSERT OR IGNORE to handle deduplication gracefully.
   * Returns newly inserted transactions.
   */
  async batchInsert(inputs: NewTransaction[]): Promise<RepositoryWriteResult<Transaction[]>> {
    if (inputs.length === 0) {
      return {
        data: [],
        invalidation: {
          entity: 'transaction',
          action: 'bulk_insert',
          affectedIds: [],
        },
      };
    }

    const inserted: Transaction[] = [];
    const now = Date.now();
    let affectedCycleId: string | null = null;

    await this.db.withExclusiveTransactionAsync(async (txn) => {
      for (const input of inputs) {
        const id = input.id ?? generateId();
        const createdAt = input.createdAt ?? now;
        const updatedAt = input.updatedAt ?? now;

        const result = await txn.runAsync(
          `INSERT OR IGNORE INTO transactions (
            id, amount, type, merchant, group_id, source, source_ref, bank_id,
            timestamp, cycle_id, raw_hash, balance_after, status, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            input.amount,
            input.type,
            input.merchant,
            input.groupId,
            input.source,
            input.sourceRef,
            input.bankId,
            input.timestamp,
            input.cycleId,
            input.rawHash,
            input.balanceAfter,
            input.status,
            input.notes ?? null,
            createdAt,
            updatedAt,
          ]
        );

        if (result.changes > 0) {
          inserted.push({
            id,
            amount: input.amount,
            type: input.type,
            merchant: input.merchant,
            groupId: input.groupId,
            source: input.source,
            sourceRef: input.sourceRef,
            bankId: input.bankId,
            timestamp: input.timestamp,
            cycleId: input.cycleId,
            rawHash: input.rawHash,
            balanceAfter: input.balanceAfter,
            status: input.status,
            notes: input.notes ?? null,
            createdAt,
            updatedAt,
          });
          if (input.cycleId) {
            affectedCycleId = input.cycleId;
          }
        }
      }
    });

    return {
      data: inserted,
      invalidation: {
        entity: 'transaction',
        action: 'bulk_insert',
        affectedIds: inserted.map((t) => t.id),
        cycleId: affectedCycleId,
      },
    };
  }

  async update(
    id: string,
    updates: UpdateTransactionInput
  ): Promise<RepositoryWriteResult<Transaction>> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new Error(`Transaction with id "${id}" not found.`);
    }

    const updatedAt = Date.now();
    const amount = updates.amount ?? existing.amount;
    const type = updates.type ?? existing.type;
    const merchant = updates.merchant ?? existing.merchant;
    const groupId = updates.groupId !== undefined ? updates.groupId : existing.groupId;
    const source = updates.source ?? existing.source;
    const sourceRef = updates.sourceRef !== undefined ? updates.sourceRef : existing.sourceRef;
    const bankId = updates.bankId !== undefined ? updates.bankId : existing.bankId;
    const timestamp = updates.timestamp ?? existing.timestamp;
    const cycleId = updates.cycleId !== undefined ? updates.cycleId : existing.cycleId;
    const balanceAfter =
      updates.balanceAfter !== undefined ? updates.balanceAfter : existing.balanceAfter;
    const status = updates.status ?? existing.status;
    const notes = updates.notes !== undefined ? updates.notes : existing.notes;

    await this.db.runAsync(
      `UPDATE transactions SET
        amount = ?, type = ?, merchant = ?, group_id = ?, source = ?, source_ref = ?,
        bank_id = ?, timestamp = ?, cycle_id = ?, balance_after = ?, status = ?,
        notes = ?, updated_at = ?
       WHERE id = ?`,
      [
        amount,
        type,
        merchant,
        groupId,
        source,
        sourceRef,
        bankId,
        timestamp,
        cycleId,
        balanceAfter,
        status,
        notes,
        updatedAt,
        id,
      ]
    );

    const updated: Transaction = {
      ...existing,
      amount,
      type,
      merchant,
      groupId,
      source,
      sourceRef,
      bankId,
      timestamp,
      cycleId,
      balanceAfter,
      status,
      notes,
      updatedAt,
    };

    return {
      data: updated,
      invalidation: {
        entity: 'transaction',
        action: 'update',
        affectedIds: [id],
        cycleId: cycleId ?? existing.cycleId,
        groupId,
        timestamp,
      },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string; cycleId: string | null }>> {
    const existing = await this.getById(id);
    await this.db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);

    return {
      data: { id, cycleId: existing?.cycleId ?? null },
      invalidation: {
        entity: 'transaction',
        action: 'delete',
        affectedIds: [id],
        cycleId: existing?.cycleId ?? null,
      },
    };
  }

  async deleteByCycle(
    cycleId: string
  ): Promise<RepositoryWriteResult<{ deletedCount: number; cycleId: string }>> {
    const result = await this.db.runAsync('DELETE FROM transactions WHERE cycle_id = ?', [cycleId]);

    return {
      data: { deletedCount: result.changes, cycleId },
      invalidation: {
        entity: 'transaction',
        action: 'bulk_delete',
        affectedIds: [],
        cycleId,
      },
    };
  }
}
