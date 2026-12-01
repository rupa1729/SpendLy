/**
 * Cycle Repository for SpendLy.
 * Handles active and closed salary cycles.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import {
  type Cycle,
  type CycleStatus,
  generateId,
  type NewCycle,
  type RepositoryWriteResult,
} from '../types';

interface RawCycleRow {
  id: string;
  start_date: number;
  end_date: number | null;
  salary_amount: number;
  opening_balance: number;
  status: string;
  created_at: number;
  updated_at: number;
}

function mapRowToCycle(row: RawCycleRow): Cycle {
  return {
    id: row.id,
    startDate: row.start_date,
    endDate: row.end_date,
    salaryAmount: row.salary_amount,
    openingBalance: row.opening_balance,
    status: row.status as CycleStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class CycleRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async getActive(): Promise<Cycle | null> {
    const row = await this.db.getFirstAsync<RawCycleRow>(
      "SELECT * FROM cycles WHERE status = 'active' ORDER BY start_date DESC LIMIT 1"
    );
    return row ? mapRowToCycle(row) : null;
  }

  async getById(id: string): Promise<Cycle | null> {
    const row = await this.db.getFirstAsync<RawCycleRow>(
      'SELECT * FROM cycles WHERE id = ?',
      [id]
    );
    return row ? mapRowToCycle(row) : null;
  }

  async getAll(limit = 100): Promise<Cycle[]> {
    const rows = await this.db.getAllAsync<RawCycleRow>(
      'SELECT * FROM cycles ORDER BY start_date DESC LIMIT ?',
      [limit]
    );
    return rows.map(mapRowToCycle);
  }

  async create(input: NewCycle): Promise<RepositoryWriteResult<Cycle>> {
    const now = Date.now();
    const id = input.id ?? generateId();
    const createdAt = input.createdAt ?? now;
    const updatedAt = input.updatedAt ?? now;

    // If creating an active cycle, ensure any existing active cycle is handled or this is the current active
    await this.db.runAsync(
      `INSERT INTO cycles (
        id, start_date, end_date, salary_amount, opening_balance, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.startDate,
        input.endDate,
        input.salaryAmount,
        input.openingBalance,
        input.status,
        createdAt,
        updatedAt,
      ]
    );

    const created: Cycle = {
      id,
      startDate: input.startDate,
      endDate: input.endDate,
      salaryAmount: input.salaryAmount,
      openingBalance: input.openingBalance,
      status: input.status,
      createdAt,
      updatedAt,
    };

    return {
      data: created,
      invalidation: {
        entity: 'cycle',
        action: 'insert',
        affectedIds: [id],
        cycleId: id,
      },
    };
  }

  async closeCycle(id: string, endDate: number): Promise<RepositoryWriteResult<Cycle>> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new Error(`Cycle with id "${id}" not found.`);
    }

    const updatedAt = Date.now();
    await this.db.runAsync(
      "UPDATE cycles SET status = 'closed', end_date = ?, updated_at = ? WHERE id = ?",
      [endDate, updatedAt, id]
    );

    const updated: Cycle = {
      ...existing,
      status: 'closed',
      endDate,
      updatedAt,
    };

    return {
      data: updated,
      invalidation: {
        entity: 'cycle',
        action: 'update',
        affectedIds: [id],
        cycleId: id,
      },
    };
  }

  async updateSalary(
    id: string,
    salaryAmount: number
  ): Promise<RepositoryWriteResult<Cycle>> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new Error(`Cycle with id "${id}" not found.`);
    }

    const updatedAt = Date.now();
    await this.db.runAsync(
      'UPDATE cycles SET salary_amount = ?, updated_at = ? WHERE id = ?',
      [salaryAmount, updatedAt, id]
    );

    const updated: Cycle = {
      ...existing,
      salaryAmount,
      updatedAt,
    };

    return {
      data: updated,
      invalidation: {
        entity: 'cycle',
        action: 'update',
        affectedIds: [id],
        cycleId: id,
      },
    };
  }
}
