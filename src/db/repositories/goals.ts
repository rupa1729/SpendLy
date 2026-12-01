/**
 * Goal Repository for SpendLy.
 * Handles savings goals and manual goal contributions.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import {
  generateId,
  type Goal,
  type GoalContribution,
  type NewGoal,
  type NewGoalContribution,
  type RepositoryWriteResult,
  type UpdateGoalInput,
} from '../types';

interface RawGoalRow {
  id: string;
  name: string;
  target_amount: number;
  target_date: number;
  saved_amount: number;
  color: string | null;
  icon: string | null;
  is_completed: number;
  created_at: number;
  updated_at: number;
}

interface RawGoalContributionRow {
  id: string;
  goal_id: string;
  amount: number;
  timestamp: number;
  cycle_id: string | null;
  notes: string | null;
  created_at: number;
}

function mapRowToGoal(row: RawGoalRow): Goal {
  return {
    id: row.id,
    name: row.name,
    targetAmount: row.target_amount,
    targetDate: row.target_date,
    savedAmount: row.saved_amount,
    color: row.color,
    icon: row.icon,
    isCompleted: row.is_completed === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRowToContribution(row: RawGoalContributionRow): GoalContribution {
  return {
    id: row.id,
    goalId: row.goal_id,
    amount: row.amount,
    timestamp: row.timestamp,
    cycleId: row.cycle_id,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

export class GoalRepository {
  constructor(private readonly db: SQLiteDatabase) {}

  async getAll(): Promise<Goal[]> {
    const rows = await this.db.getAllAsync<RawGoalRow>(
      'SELECT * FROM goals ORDER BY is_completed ASC, target_date ASC'
    );
    return rows.map(mapRowToGoal);
  }

  async getActive(): Promise<Goal[]> {
    const rows = await this.db.getAllAsync<RawGoalRow>(
      'SELECT * FROM goals WHERE is_completed = 0 ORDER BY target_date ASC'
    );
    return rows.map(mapRowToGoal);
  }

  async getById(id: string): Promise<Goal | null> {
    const row = await this.db.getFirstAsync<RawGoalRow>(
      'SELECT * FROM goals WHERE id = ?',
      [id]
    );
    return row ? mapRowToGoal(row) : null;
  }

  async create(input: NewGoal): Promise<RepositoryWriteResult<Goal>> {
    const now = Date.now();
    const id = input.id ?? generateId();
    const savedAmount = input.savedAmount ?? 0;
    const isCompleted = input.isCompleted ? 1 : 0;
    const createdAt = input.createdAt ?? now;
    const updatedAt = input.updatedAt ?? now;

    await this.db.runAsync(
      `INSERT INTO goals (
        id, name, target_amount, target_date, saved_amount, color, icon, is_completed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.name,
        input.targetAmount,
        input.targetDate,
        savedAmount,
        input.color ?? null,
        input.icon ?? null,
        isCompleted,
        createdAt,
        updatedAt,
      ]
    );

    const created: Goal = {
      id,
      name: input.name,
      targetAmount: input.targetAmount,
      targetDate: input.targetDate,
      savedAmount,
      color: input.color ?? null,
      icon: input.icon ?? null,
      isCompleted: input.isCompleted ?? false,
      createdAt,
      updatedAt,
    };

    return {
      data: created,
      invalidation: {
        entity: 'goal',
        action: 'insert',
        affectedIds: [id],
        goalId: id,
      },
    };
  }

  async update(id: string, updates: UpdateGoalInput): Promise<RepositoryWriteResult<Goal>> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new Error(`Goal with id "${id}" not found.`);
    }

    const updatedAt = Date.now();
    const name = updates.name ?? existing.name;
    const targetAmount = updates.targetAmount ?? existing.targetAmount;
    const targetDate = updates.targetDate ?? existing.targetDate;
    const savedAmount = updates.savedAmount ?? existing.savedAmount;
    const color = updates.color !== undefined ? updates.color : existing.color;
    const icon = updates.icon !== undefined ? updates.icon : existing.icon;
    const isCompleted =
      updates.isCompleted !== undefined ? updates.isCompleted : existing.isCompleted;

    await this.db.runAsync(
      `UPDATE goals SET
        name = ?, target_amount = ?, target_date = ?, saved_amount = ?,
        color = ?, icon = ?, is_completed = ?, updated_at = ?
       WHERE id = ?`,
      [
        name,
        targetAmount,
        targetDate,
        savedAmount,
        color,
        icon,
        isCompleted ? 1 : 0,
        updatedAt,
        id,
      ]
    );

    const updated: Goal = {
      ...existing,
      name,
      targetAmount,
      targetDate,
      savedAmount,
      color,
      icon,
      isCompleted,
      updatedAt,
    };

    return {
      data: updated,
      invalidation: {
        entity: 'goal',
        action: 'update',
        affectedIds: [id],
        goalId: id,
      },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string }>> {
    await this.db.runAsync('DELETE FROM goals WHERE id = ?', [id]);

    return {
      data: { id },
      invalidation: {
        entity: 'goal',
        action: 'delete',
        affectedIds: [id],
        goalId: id,
      },
    };
  }

  async addContribution(
    contribution: NewGoalContribution
  ): Promise<RepositoryWriteResult<{ contribution: GoalContribution; updatedGoal: Goal }>> {
    const goal = await this.getById(contribution.goalId);
    if (!goal) {
      throw new Error(`Goal with id "${contribution.goalId}" not found.`);
    }

    const contributionId = contribution.id ?? generateId();
    const createdAt = contribution.createdAt ?? Date.now();
    const newSavedAmount = goal.savedAmount + contribution.amount;
    const isCompleted = newSavedAmount >= goal.targetAmount;
    const updatedAt = Date.now();

    let createdContribution: GoalContribution;
    let updatedGoal: Goal;

    await this.db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(
        `INSERT INTO goal_contributions (
          id, goal_id, amount, timestamp, cycle_id, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          contributionId,
          contribution.goalId,
          contribution.amount,
          contribution.timestamp,
          contribution.cycleId ?? null,
          contribution.notes ?? null,
          createdAt,
        ]
      );

      await txn.runAsync(
        'UPDATE goals SET saved_amount = ?, is_completed = ?, updated_at = ? WHERE id = ?',
        [newSavedAmount, isCompleted ? 1 : 0, updatedAt, goal.id]
      );
    });

    createdContribution = {
      id: contributionId,
      goalId: contribution.goalId,
      amount: contribution.amount,
      timestamp: contribution.timestamp,
      cycleId: contribution.cycleId ?? null,
      notes: contribution.notes ?? null,
      createdAt,
    };

    updatedGoal = {
      ...goal,
      savedAmount: newSavedAmount,
      isCompleted,
      updatedAt,
    };

    return {
      data: {
        contribution: createdContribution,
        updatedGoal,
      },
      invalidation: {
        entity: 'goal_contribution',
        action: 'insert',
        affectedIds: [contributionId],
        goalId: goal.id,
        cycleId: contribution.cycleId,
      },
    };
  }

  async getContributions(goalId: string): Promise<GoalContribution[]> {
    const rows = await this.db.getAllAsync<RawGoalContributionRow>(
      'SELECT * FROM goal_contributions WHERE goal_id = ? ORDER BY timestamp DESC',
      [goalId]
    );
    return rows.map(mapRowToContribution);
  }

  async deleteContribution(
    id: string
  ): Promise<RepositoryWriteResult<{ id: string; goalId: string; updatedGoal: Goal }>> {
    const contributionRow = await this.db.getFirstAsync<RawGoalContributionRow>(
      'SELECT * FROM goal_contributions WHERE id = ?',
      [id]
    );
    if (!contributionRow) {
      throw new Error(`Goal contribution with id "${id}" not found.`);
    }

    const goal = await this.getById(contributionRow.goal_id);
    if (!goal) {
      throw new Error(`Goal with id "${contributionRow.goal_id}" not found.`);
    }

    const newSavedAmount = Math.max(0, goal.savedAmount - contributionRow.amount);
    const isCompleted = newSavedAmount >= goal.targetAmount;
    const updatedAt = Date.now();

    await this.db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync('DELETE FROM goal_contributions WHERE id = ?', [id]);
      await txn.runAsync(
        'UPDATE goals SET saved_amount = ?, is_completed = ?, updated_at = ? WHERE id = ?',
        [newSavedAmount, isCompleted ? 1 : 0, updatedAt, goal.id]
      );
    });

    const updatedGoal: Goal = {
      ...goal,
      savedAmount: newSavedAmount,
      isCompleted,
      updatedAt,
    };

    return {
      data: { id, goalId: goal.id, updatedGoal },
      invalidation: {
        entity: 'goal_contribution',
        action: 'delete',
        affectedIds: [id],
        goalId: goal.id,
      },
    };
  }
}
