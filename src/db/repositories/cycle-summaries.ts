/**
 * Cycle Summary Repository for SpendLy.
 * Handles archived, immutable summaries of closed cycles.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import {
  generateId,
  type CycleSummary,
  type NewCycleSummary,
  type RepositoryWriteResult,
} from '../types';

interface RawCycleSummaryRow {
  id: string;
  cycle_id: string;
  start_date: number;
  end_date: number;
  salary_amount: number;
  opening_balance: number;
  income: number;
  expenses: number;
  savings: number;
  closing_balance: number;
  group_totals: string;
  transaction_count: number;
  created_at: number;
}

function mapRowToCycleSummary(row: RawCycleSummaryRow): CycleSummary {
  let groupTotals: Record<string, number> = {};
  try {
    groupTotals = JSON.parse(row.group_totals);
  } catch {
    groupTotals = {};
  }

  return {
    id: row.id,
    cycleId: row.cycle_id,
    startDate: row.start_date,
    endDate: row.end_date,
    salaryAmount: row.salary_amount,
    openingBalance: row.opening_balance,
    income: row.income,
    expenses: row.expenses,
    savings: row.savings,
    closingBalance: row.closing_balance,
    groupTotals,
    transactionCount: row.transaction_count,
    createdAt: row.created_at,
  };
}

export class CycleSummaryRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async getAll(limit = 120): Promise<CycleSummary[]> {
    const rows = await this.db.getAllAsync<RawCycleSummaryRow>(
      'SELECT * FROM cycle_summaries ORDER BY start_date DESC LIMIT ?',
      [limit]
    );
    return rows.map(mapRowToCycleSummary);
  }

  async getById(id: string): Promise<CycleSummary | null> {
    const row = await this.db.getFirstAsync<RawCycleSummaryRow>(
      'SELECT * FROM cycle_summaries WHERE id = ?',
      [id]
    );
    return row ? mapRowToCycleSummary(row) : null;
  }

  async getByCycleId(cycleId: string): Promise<CycleSummary | null> {
    const row = await this.db.getFirstAsync<RawCycleSummaryRow>(
      'SELECT * FROM cycle_summaries WHERE cycle_id = ?',
      [cycleId]
    );
    return row ? mapRowToCycleSummary(row) : null;
  }

  async getByRange(startDate: number, endDate: number): Promise<CycleSummary[]> {
    const rows = await this.db.getAllAsync<RawCycleSummaryRow>(
      `SELECT * FROM cycle_summaries
       WHERE (start_date <= ? AND end_date >= ?)
       ORDER BY start_date DESC`,
      [endDate, startDate]
    );
    return rows.map(mapRowToCycleSummary);
  }

  async create(input: NewCycleSummary): Promise<RepositoryWriteResult<CycleSummary>> {
    const id = input.id ?? generateId();
    const createdAt = input.createdAt ?? Date.now();
    const groupTotalsJson = JSON.stringify(input.groupTotals);

    await this.db.runAsync(
      `INSERT INTO cycle_summaries (
        id, cycle_id, start_date, end_date, salary_amount, opening_balance,
        income, expenses, savings, closing_balance, group_totals, transaction_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.cycleId,
        input.startDate,
        input.endDate,
        input.salaryAmount,
        input.openingBalance,
        input.income,
        input.expenses,
        input.savings,
        input.closingBalance,
        groupTotalsJson,
        input.transactionCount,
        createdAt,
      ]
    );

    const created: CycleSummary = {
      id,
      cycleId: input.cycleId,
      startDate: input.startDate,
      endDate: input.endDate,
      salaryAmount: input.salaryAmount,
      openingBalance: input.openingBalance,
      income: input.income,
      expenses: input.expenses,
      savings: input.savings,
      closingBalance: input.closingBalance,
      groupTotals: input.groupTotals,
      transactionCount: input.transactionCount,
      createdAt,
    };

    return {
      data: created,
      invalidation: {
        entity: 'cycle_summary',
        action: 'insert',
        affectedIds: [id],
        cycleId: input.cycleId,
      },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string; cycleId: string }>> {
    const existing = await this.getById(id);
    await this.db.runAsync('DELETE FROM cycle_summaries WHERE id = ?', [id]);

    return {
      data: { id, cycleId: existing?.cycleId ?? '' },
      invalidation: {
        entity: 'cycle_summary',
        action: 'delete',
        affectedIds: [id],
        cycleId: existing?.cycleId ?? null,
      },
    };
  }
}
