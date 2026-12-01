/**
 * Web-compatible persistent database adapter for SpendLy.
 *
 * On native Android/iOS (`src/db/index.ts`), SpendLy uses `expo-sqlite` directly.
 * On Web (`src/db/index.web.ts`), Metro automatically resolves this module, avoiding
 * WASM/COOP-COEP SharedArrayBuffer failures while preserving the exact same
 * `DatabaseRepositories` contract and persisting all mutations in `localStorage`.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { GroupColors } from '@/constants/theme';

import {
  generateId,
  rupeesToPaise,
  type Bank,
  type Cycle,
  type CycleAggregates,
  type CycleSummary,
  type Goal,
  type GoalContribution,
  type Group,
  type GroupTotal,
  type NewCycle,
  type NewCycleSummary,
  type NewGoal,
  type NewGoalContribution,
  type NewGroup,
  type NewNudgeLog,
  type NewRule,
  type NewTransaction,
  type NudgeLog,
  type RepositoryWriteResult,
  type Rule,
  type Transaction,
  type UpdateGoalInput,
  type UpdateTransactionInput,
} from './types';

export const DATABASE_NAME = 'spendly.db';
const STORAGE_KEY = 'spendly:web_db_v2';

export interface DatabaseRepositories {
  transactions: WebTransactionRepository;
  groups: WebGroupRepository;
  rules: WebRuleRepository;
  banks: WebBankRepository;
  cycles: WebCycleRepository;
  cycleSummaries: WebCycleSummaryRepository;
  goals: WebGoalRepository;
  settings: WebSettingRepository;
  nudgeLog: WebNudgeLogRepository;
}

export interface SpendlyDatabase {
  db: SQLiteDatabase;
  repositories: DatabaseRepositories;
}

interface WebStoreState {
  transactions: Transaction[];
  groups: Group[];
  rules: Rule[];
  banks: Bank[];
  cycles: Cycle[];
  cycleSummaries: CycleSummary[];
  goals: Goal[];
  goalContributions: GoalContribution[];
  settings: Record<string, string>;
  nudgeLogs: NudgeLog[];
}

function emptyState(): WebStoreState {
  return {
    transactions: [],
    groups: [],
    rules: [],
    banks: [],
    cycles: [],
    cycleSummaries: [],
    goals: [],
    goalContributions: [],
    settings: {},
    nudgeLogs: [],
  };
}

class PersistentWebStore {
  state: WebStoreState;

  constructor() {
    this.state = this.load();
  }

  private load(): WebStoreState {
    if (typeof window === 'undefined') return emptyState();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyState();
      const parsed = JSON.parse(raw) as Partial<WebStoreState>;
      return {
        transactions: parsed.transactions ?? [],
        groups: parsed.groups ?? [],
        rules: parsed.rules ?? [],
        banks: parsed.banks ?? [],
        cycles: parsed.cycles ?? [],
        cycleSummaries: parsed.cycleSummaries ?? [],
        goals: parsed.goals ?? [],
        goalContributions: parsed.goalContributions ?? [],
        settings: parsed.settings ?? {},
        nudgeLogs: parsed.nudgeLogs ?? [],
      };
    } catch {
      return emptyState();
    }
  }

  save(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore quota errors in restricted browser environments.
    }
  }

  reset(): void {
    this.state = emptyState();
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
    }
  }
}

class WebTransactionRepository {
  constructor(private readonly store: PersistentWebStore) {}

  async getById(id: string): Promise<Transaction | null> {
    return this.store.state.transactions.find((t) => t.id === id) ?? null;
  }

  async getByRawHash(rawHash: string): Promise<Transaction | null> {
    return this.store.state.transactions.find((t) => t.rawHash === rawHash) ?? null;
  }

  async getByCycle(cycleId: string, limit = 500, offset = 0): Promise<Transaction[]> {
    return this.store.state.transactions
      .filter((t) => t.cycleId === cycleId)
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(offset, offset + limit);
  }

  async getByDateRange(startDate: number, endDate: number): Promise<Transaction[]> {
    return this.store.state.transactions
      .filter((t) => t.timestamp >= startDate && t.timestamp <= endDate)
      .sort((a, b) => b.timestamp - a.timestamp);
  }

  async getUntagged(cycleId?: string): Promise<Transaction[]> {
    return this.store.state.transactions
      .filter((t) => (!cycleId || t.cycleId === cycleId) && (!t.groupId || t.groupId === ''))
      .sort((a, b) => b.timestamp - a.timestamp);
  }

  async getNeedsReview(cycleId?: string): Promise<Transaction[]> {
    return this.store.state.transactions
      .filter((t) => (!cycleId || t.cycleId === cycleId) && t.status === 'needs_review')
      .sort((a, b) => b.timestamp - a.timestamp);
  }

  async getGroupTotalsByCycle(cycleId: string): Promise<GroupTotal[]> {
    const groupsById = new Map(this.store.state.groups.map((g) => [g.id, g]));
    const acc = new Map<string | null, { totalPaise: number; count: number }>();
    for (const t of this.store.state.transactions) {
      if (t.cycleId !== cycleId || t.type !== 'debit') continue;
      const key = t.groupId || null;
      const prev = acc.get(key) ?? { totalPaise: 0, count: 0 };
      prev.totalPaise += t.amount;
      prev.count += 1;
      acc.set(key, prev);
    }
    return Array.from(acc.entries())
      .map(([groupId, v]) => {
        const g = groupId ? groupsById.get(groupId) : undefined;
        return {
          groupId,
          groupName: g?.name ?? 'Untagged',
          groupColor: g?.color ?? '#64748B',
          totalPaise: v.totalPaise,
          count: v.count,
        };
      })
      .sort((a, b) => b.totalPaise - a.totalPaise);
  }

  async getCycleAggregates(cycleId: string): Promise<CycleAggregates> {
    let incomePaise = 0;
    let expensePaise = 0;
    let transactionCount = 0;
    let untaggedCount = 0;
    let needsReviewCount = 0;
    for (const t of this.store.state.transactions) {
      if (t.cycleId !== cycleId) continue;
      transactionCount += 1;
      if (t.type === 'credit') incomePaise += t.amount;
      else expensePaise += t.amount;
      if (!t.groupId) untaggedCount += 1;
      if (t.status === 'needs_review') needsReviewCount += 1;
    }
    return {
      cycleId,
      incomePaise,
      expensePaise,
      savingsPaise: Math.max(0, incomePaise - expensePaise),
      transactionCount,
      untaggedCount,
      needsReviewCount,
    };
  }

  async insert(input: NewTransaction): Promise<RepositoryWriteResult<Transaction>> {
    if (this.store.state.transactions.some((t) => t.rawHash === input.rawHash)) {
      throw new Error('Duplicate transaction rawHash');
    }
    const now = Date.now();
    const created: Transaction = {
      id: input.id ?? generateId(),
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
      createdAt: input.createdAt ?? now,
      updatedAt: input.updatedAt ?? now,
    };
    this.store.state.transactions.push(created);
    this.store.save();
    return {
      data: created,
      invalidation: {
        entity: 'transaction',
        action: 'insert',
        affectedIds: [created.id],
        cycleId: created.cycleId,
        groupId: created.groupId,
        timestamp: created.timestamp,
      },
    };
  }

  async batchInsert(inputs: NewTransaction[]): Promise<RepositoryWriteResult<Transaction[]>> {
    const hashes = new Set(this.store.state.transactions.map((t) => t.rawHash));
    const inserted: Transaction[] = [];
    const now = Date.now();
    let affectedCycleId: string | null = null;
    for (const input of inputs) {
      if (hashes.has(input.rawHash)) continue;
      hashes.add(input.rawHash);
      const created: Transaction = {
        id: input.id ?? generateId(),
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
        createdAt: input.createdAt ?? now,
        updatedAt: input.updatedAt ?? now,
      };
      this.store.state.transactions.push(created);
      inserted.push(created);
      if (created.cycleId) affectedCycleId = created.cycleId;
    }
    if (inserted.length > 0) this.store.save();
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
    const idx = this.store.state.transactions.findIndex((t) => t.id === id);
    if (idx < 0) throw new Error(`Transaction with id "${id}" not found.`);
    const existing = this.store.state.transactions[idx];
    const updated: Transaction = {
      ...existing,
      ...updates,
      updatedAt: Date.now(),
    };
    this.store.state.transactions[idx] = updated;
    this.store.save();
    return {
      data: updated,
      invalidation: {
        entity: 'transaction',
        action: 'update',
        affectedIds: [id],
        cycleId: updated.cycleId ?? existing.cycleId,
        groupId: updated.groupId,
        timestamp: updated.timestamp,
      },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string; cycleId: string | null }>> {
    const existing = this.store.state.transactions.find((t) => t.id === id) ?? null;
    this.store.state.transactions = this.store.state.transactions.filter((t) => t.id !== id);
    this.store.save();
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
    const before = this.store.state.transactions.length;
    this.store.state.transactions = this.store.state.transactions.filter(
      (t) => t.cycleId !== cycleId
    );
    const deletedCount = before - this.store.state.transactions.length;
    this.store.save();
    return {
      data: { deletedCount, cycleId },
      invalidation: {
        entity: 'transaction',
        action: 'bulk_delete',
        affectedIds: [],
        cycleId,
      },
    };
  }
}

class WebGroupRepository {
  constructor(private readonly store: PersistentWebStore) {}

  async getAll(): Promise<Group[]> {
    return [...this.store.state.groups].sort(
      (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)
    );
  }

  async getById(id: string): Promise<Group | null> {
    return this.store.state.groups.find((g) => g.id === id) ?? null;
  }

  async getByName(name: string): Promise<Group | null> {
    const lower = name.toLowerCase();
    return this.store.state.groups.find((g) => g.name.toLowerCase() === lower) ?? null;
  }

  async create(input: NewGroup): Promise<RepositoryWriteResult<Group>> {
    const created: Group = {
      id: input.id ?? generateId(),
      name: input.name,
      color: input.color,
      icon: input.icon ?? null,
      isDefault: input.isDefault,
      createdAt: input.createdAt ?? Date.now(),
    };
    this.store.state.groups.push(created);
    this.store.save();
    return {
      data: created,
      invalidation: { entity: 'group', action: 'insert', affectedIds: [created.id], groupId: created.id },
    };
  }

  async update(
    id: string,
    updates: Partial<Pick<Group, 'name' | 'color' | 'icon'>>
  ): Promise<RepositoryWriteResult<Group>> {
    const idx = this.store.state.groups.findIndex((g) => g.id === id);
    if (idx < 0) throw new Error(`Group with id "${id}" not found.`);
    const updated = { ...this.store.state.groups[idx], ...updates };
    this.store.state.groups[idx] = updated;
    this.store.save();
    return {
      data: updated,
      invalidation: { entity: 'group', action: 'update', affectedIds: [id], groupId: id },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string }>> {
    this.store.state.groups = this.store.state.groups.filter((g) => g.id !== id);
    this.store.save();
    return {
      data: { id },
      invalidation: { entity: 'group', action: 'delete', affectedIds: [id], groupId: id },
    };
  }
}

class WebRuleRepository {
  constructor(private readonly store: PersistentWebStore) {}

  async getAll(): Promise<Rule[]> {
    return [...this.store.state.rules].sort(
      (a, b) => b.priority - a.priority || b.createdAt - a.createdAt
    );
  }

  async getById(id: string): Promise<Rule | null> {
    return this.store.state.rules.find((r) => r.id === id) ?? null;
  }

  async getByGroupId(groupId: string): Promise<Rule[]> {
    return this.store.state.rules
      .filter((r) => r.groupId === groupId)
      .sort((a, b) => b.priority - a.priority);
  }

  async create(input: NewRule): Promise<RepositoryWriteResult<Rule>> {
    const created: Rule = {
      id: input.id ?? generateId(),
      pattern: input.pattern,
      groupId: input.groupId,
      matchType: input.matchType,
      priority: input.priority ?? 0,
      createdAt: input.createdAt ?? Date.now(),
    };
    this.store.state.rules.push(created);
    this.store.save();
    return {
      data: created,
      invalidation: { entity: 'rule', action: 'insert', affectedIds: [created.id], groupId: created.groupId },
    };
  }

  async update(
    id: string,
    updates: Partial<Pick<Rule, 'pattern' | 'groupId' | 'matchType' | 'priority'>>
  ): Promise<RepositoryWriteResult<Rule>> {
    const idx = this.store.state.rules.findIndex((r) => r.id === id);
    if (idx < 0) throw new Error(`Rule with id "${id}" not found.`);
    const updated = { ...this.store.state.rules[idx], ...updates };
    this.store.state.rules[idx] = updated;
    this.store.save();
    return {
      data: updated,
      invalidation: { entity: 'rule', action: 'update', affectedIds: [id], groupId: updated.groupId },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string; groupId: string }>> {
    const existing = this.store.state.rules.find((r) => r.id === id);
    this.store.state.rules = this.store.state.rules.filter((r) => r.id !== id);
    this.store.save();
    return {
      data: { id, groupId: existing?.groupId ?? '' },
      invalidation: { entity: 'rule', action: 'delete', affectedIds: [id], groupId: existing?.groupId ?? null },
    };
  }
}

class WebBankRepository {
  constructor(private readonly store: PersistentWebStore) {}

  async getAll(): Promise<Bank[]> {
    return [...this.store.state.banks].sort((a, b) => a.name.localeCompare(b.name));
  }

  async getEnabled(): Promise<Bank[]> {
    return this.store.state.banks
      .filter((b) => b.enabled)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getById(id: string): Promise<Bank | null> {
    return this.store.state.banks.find((b) => b.id === id) ?? null;
  }

  async setEnabled(id: string, enabled: boolean): Promise<RepositoryWriteResult<Bank>> {
    const idx = this.store.state.banks.findIndex((b) => b.id === id);
    if (idx < 0) throw new Error(`Bank with id "${id}" not found.`);
    const updated: Bank = { ...this.store.state.banks[idx], enabled, updatedAt: Date.now() };
    this.store.state.banks[idx] = updated;
    this.store.save();
    return {
      data: updated,
      invalidation: { entity: 'bank', action: 'update', affectedIds: [id] },
    };
  }

  async upsert(bank: Bank): Promise<RepositoryWriteResult<Bank>> {
    const idx = this.store.state.banks.findIndex((b) => b.id === bank.id);
    const updated: Bank = { ...bank, updatedAt: bank.updatedAt || Date.now() };
    if (idx >= 0) this.store.state.banks[idx] = updated;
    else this.store.state.banks.push(updated);
    this.store.save();
    return {
      data: updated,
      invalidation: { entity: 'bank', action: 'update', affectedIds: [bank.id] },
    };
  }
}

class WebCycleRepository {
  constructor(private readonly store: PersistentWebStore) {}

  async getActive(): Promise<Cycle | null> {
    const active = this.store.state.cycles
      .filter((c) => c.status === 'active')
      .sort((a, b) => b.startDate - a.startDate);
    return active[0] ?? null;
  }

  async getById(id: string): Promise<Cycle | null> {
    return this.store.state.cycles.find((c) => c.id === id) ?? null;
  }

  async getAll(limit = 100): Promise<Cycle[]> {
    return [...this.store.state.cycles]
      .sort((a, b) => b.startDate - a.startDate)
      .slice(0, limit);
  }

  async create(input: NewCycle): Promise<RepositoryWriteResult<Cycle>> {
    const now = Date.now();
    const created: Cycle = {
      id: input.id ?? generateId(),
      startDate: input.startDate,
      endDate: input.endDate,
      salaryAmount: input.salaryAmount,
      openingBalance: input.openingBalance,
      status: input.status,
      createdAt: input.createdAt ?? now,
      updatedAt: input.updatedAt ?? now,
    };
    this.store.state.cycles.push(created);
    this.store.save();
    return {
      data: created,
      invalidation: { entity: 'cycle', action: 'insert', affectedIds: [created.id], cycleId: created.id },
    };
  }

  async closeCycle(id: string, endDate: number): Promise<RepositoryWriteResult<Cycle>> {
    const idx = this.store.state.cycles.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error(`Cycle with id "${id}" not found.`);
    const updated: Cycle = {
      ...this.store.state.cycles[idx],
      status: 'closed',
      endDate,
      updatedAt: Date.now(),
    };
    this.store.state.cycles[idx] = updated;
    this.store.save();
    return {
      data: updated,
      invalidation: { entity: 'cycle', action: 'update', affectedIds: [id], cycleId: id },
    };
  }

  async updateSalary(id: string, salaryAmount: number): Promise<RepositoryWriteResult<Cycle>> {
    const idx = this.store.state.cycles.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error(`Cycle with id "${id}" not found.`);
    const updated: Cycle = {
      ...this.store.state.cycles[idx],
      salaryAmount,
      updatedAt: Date.now(),
    };
    this.store.state.cycles[idx] = updated;
    this.store.save();
    return {
      data: updated,
      invalidation: { entity: 'cycle', action: 'update', affectedIds: [id], cycleId: id },
    };
  }
}

class WebCycleSummaryRepository {
  constructor(private readonly store: PersistentWebStore) {}

  async getAll(limit = 120): Promise<CycleSummary[]> {
    return [...this.store.state.cycleSummaries]
      .sort((a, b) => b.startDate - a.startDate)
      .slice(0, limit);
  }

  async getById(id: string): Promise<CycleSummary | null> {
    return this.store.state.cycleSummaries.find((s) => s.id === id) ?? null;
  }

  async getByCycleId(cycleId: string): Promise<CycleSummary | null> {
    return this.store.state.cycleSummaries.find((s) => s.cycleId === cycleId) ?? null;
  }

  async getByRange(startDate: number, endDate: number): Promise<CycleSummary[]> {
    return this.store.state.cycleSummaries
      .filter((s) => s.startDate <= endDate && s.endDate >= startDate)
      .sort((a, b) => b.startDate - a.startDate);
  }

  async create(input: NewCycleSummary): Promise<RepositoryWriteResult<CycleSummary>> {
    const created: CycleSummary = {
      id: input.id ?? generateId(),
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
      createdAt: input.createdAt ?? Date.now(),
    };
    this.store.state.cycleSummaries.push(created);
    this.store.save();
    return {
      data: created,
      invalidation: {
        entity: 'cycle_summary',
        action: 'insert',
        affectedIds: [created.id],
        cycleId: created.cycleId,
      },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string; cycleId: string }>> {
    const existing = this.store.state.cycleSummaries.find((s) => s.id === id);
    this.store.state.cycleSummaries = this.store.state.cycleSummaries.filter((s) => s.id !== id);
    this.store.save();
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

class WebGoalRepository {
  constructor(private readonly store: PersistentWebStore) {}

  async getAll(): Promise<Goal[]> {
    return [...this.store.state.goals].sort(
      (a, b) => Number(a.isCompleted) - Number(b.isCompleted) || a.targetDate - b.targetDate
    );
  }

  async getActive(): Promise<Goal[]> {
    return this.store.state.goals
      .filter((g) => !g.isCompleted)
      .sort((a, b) => a.targetDate - b.targetDate);
  }

  async getById(id: string): Promise<Goal | null> {
    return this.store.state.goals.find((g) => g.id === id) ?? null;
  }

  async create(input: NewGoal): Promise<RepositoryWriteResult<Goal>> {
    const now = Date.now();
    const savedAmount = input.savedAmount ?? 0;
    const isCompleted = input.isCompleted ?? savedAmount >= input.targetAmount;
    const created: Goal = {
      id: input.id ?? generateId(),
      name: input.name,
      targetAmount: input.targetAmount,
      targetDate: input.targetDate,
      savedAmount,
      color: input.color ?? null,
      icon: input.icon ?? null,
      isCompleted,
      createdAt: input.createdAt ?? now,
      updatedAt: input.updatedAt ?? now,
    };
    this.store.state.goals.push(created);
    this.store.save();
    return {
      data: created,
      invalidation: { entity: 'goal', action: 'insert', affectedIds: [created.id], goalId: created.id },
    };
  }

  async update(id: string, updates: UpdateGoalInput): Promise<RepositoryWriteResult<Goal>> {
    const idx = this.store.state.goals.findIndex((g) => g.id === id);
    if (idx < 0) throw new Error(`Goal with id "${id}" not found.`);
    const existing = this.store.state.goals[idx];
    const nextSaved = updates.savedAmount ?? existing.savedAmount;
    const nextTarget = updates.targetAmount ?? existing.targetAmount;
    const updated: Goal = {
      ...existing,
      ...updates,
      isCompleted: updates.isCompleted !== undefined ? updates.isCompleted : nextSaved >= nextTarget,
      updatedAt: Date.now(),
    };
    this.store.state.goals[idx] = updated;
    this.store.save();
    return {
      data: updated,
      invalidation: { entity: 'goal', action: 'update', affectedIds: [id], goalId: id },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string }>> {
    this.store.state.goals = this.store.state.goals.filter((g) => g.id !== id);
    this.store.state.goalContributions = this.store.state.goalContributions.filter(
      (c) => c.goalId !== id
    );
    this.store.save();
    return {
      data: { id },
      invalidation: { entity: 'goal', action: 'delete', affectedIds: [id], goalId: id },
    };
  }

  async addContribution(
    contribution: NewGoalContribution
  ): Promise<RepositoryWriteResult<{ contribution: GoalContribution; updatedGoal: Goal }>> {
    const idx = this.store.state.goals.findIndex((g) => g.id === contribution.goalId);
    if (idx < 0) throw new Error(`Goal with id "${contribution.goalId}" not found.`);
    const goal = this.store.state.goals[idx];
    const now = Date.now();
    const createdContribution: GoalContribution = {
      id: contribution.id ?? generateId(),
      goalId: contribution.goalId,
      amount: contribution.amount,
      timestamp: contribution.timestamp,
      cycleId: contribution.cycleId ?? null,
      notes: contribution.notes ?? null,
      createdAt: contribution.createdAt ?? now,
    };
    const nextSaved = goal.savedAmount + contribution.amount;
    const updatedGoal: Goal = {
      ...goal,
      savedAmount: nextSaved,
      isCompleted: nextSaved >= goal.targetAmount,
      updatedAt: now,
    };
    this.store.state.goalContributions.push(createdContribution);
    this.store.state.goals[idx] = updatedGoal;
    this.store.save();
    return {
      data: { contribution: createdContribution, updatedGoal },
      invalidation: {
        entity: 'goal_contribution',
        action: 'insert',
        affectedIds: [createdContribution.id],
        goalId: goal.id,
        cycleId: contribution.cycleId,
      },
    };
  }

  async getContributions(goalId: string): Promise<GoalContribution[]> {
    return this.store.state.goalContributions
      .filter((c) => c.goalId === goalId)
      .sort((a, b) => b.timestamp - a.timestamp);
  }

  async deleteContribution(
    id: string
  ): Promise<RepositoryWriteResult<{ id: string; goalId: string; updatedGoal: Goal }>> {
    const existing = this.store.state.goalContributions.find((c) => c.id === id);
    if (!existing) throw new Error(`Goal contribution with id "${id}" not found.`);
    const idx = this.store.state.goals.findIndex((g) => g.id === existing.goalId);
    if (idx < 0) throw new Error(`Goal with id "${existing.goalId}" not found.`);
    const goal = this.store.state.goals[idx];
    const nextSaved = Math.max(0, goal.savedAmount - existing.amount);
    const updatedGoal: Goal = {
      ...goal,
      savedAmount: nextSaved,
      isCompleted: nextSaved >= goal.targetAmount,
      updatedAt: Date.now(),
    };
    this.store.state.goalContributions = this.store.state.goalContributions.filter(
      (c) => c.id !== id
    );
    this.store.state.goals[idx] = updatedGoal;
    this.store.save();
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

class WebSettingRepository {
  constructor(private readonly store: PersistentWebStore) {}

  async get<T = string>(key: string, defaultValue?: T): Promise<T | null> {
    const raw = this.store.state.settings[key];
    if (raw === undefined) return defaultValue ?? null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return raw as unknown as T;
    }
  }

  async set(
    key: string,
    value: unknown
  ): Promise<RepositoryWriteResult<{ key: string; value: string }>> {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    this.store.state.settings[key] = serialized;
    this.store.save();
    return {
      data: { key, value: serialized },
      invalidation: { entity: 'setting', action: 'update', affectedIds: [key] },
    };
  }

  async getAll(): Promise<Record<string, string>> {
    return { ...this.store.state.settings };
  }

  async delete(key: string): Promise<RepositoryWriteResult<{ key: string }>> {
    delete this.store.state.settings[key];
    this.store.save();
    return {
      data: { key },
      invalidation: { entity: 'setting', action: 'delete', affectedIds: [key] },
    };
  }
}

class WebNudgeLogRepository {
  constructor(private readonly store: PersistentWebStore) {}

  async getRecent(limit = 50): Promise<NudgeLog[]> {
    return [...this.store.state.nudgeLogs]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, limit);
  }

  async getByCycle(cycleId: string): Promise<NudgeLog[]> {
    return this.store.state.nudgeLogs
      .filter((n) => n.cycleId === cycleId)
      .sort((a, b) => b.timestamp - a.timestamp);
  }

  async log(input: NewNudgeLog): Promise<RepositoryWriteResult<NudgeLog>> {
    const created: NudgeLog = {
      id: input.id ?? generateId(),
      cycleId: input.cycleId ?? null,
      timestamp: input.timestamp,
      thresholdAmount: input.thresholdAmount,
      budgetRemaining: input.budgetRemaining,
      message: input.message,
      goalsAffected: input.goalsAffected,
      channel: input.channel,
      createdAt: input.createdAt ?? Date.now(),
    };
    this.store.state.nudgeLogs.push(created);
    this.store.save();
    return {
      data: created,
      invalidation: {
        entity: 'nudge_log',
        action: 'insert',
        affectedIds: [created.id],
        cycleId: created.cycleId,
      },
    };
  }
}

const DEFAULT_GROUPS = [
  { name: 'Food', color: GroupColors.Food, icon: 'utensils' },
  { name: 'Travel', color: GroupColors.Travel, icon: 'car' },
  { name: 'Bills', color: GroupColors.Bills, icon: 'file-text' },
  { name: 'Shopping', color: GroupColors.Shopping, icon: 'shopping-bag' },
  { name: 'Health', color: GroupColors.Health, icon: 'heart' },
  { name: 'Entertainment', color: GroupColors.Entertainment, icon: 'film' },
  { name: 'Rent', color: GroupColors.Rent, icon: 'home' },
  { name: 'Salary', color: GroupColors.Salary, icon: 'briefcase' },
  { name: 'Other', color: GroupColors.Other, icon: 'tag' },
] as const;

const DEFAULT_BANKS = [
  {
    id: 'sbi',
    name: 'State Bank of India',
    enabled: true,
    senderIds: ['SBIINB', 'SBIPSG', 'ATMSBI', 'SBISMS', 'CBSSBI', 'SBIPAY'],
    appPackages: ['com.sbi.upi', 'com.sbi.lotusintouch'],
  },
  {
    id: 'axis',
    name: 'Axis Bank',
    enabled: false,
    senderIds: ['AXISBK', 'AxisBk', 'AXISBNK', 'AXIS', 'AxisPG'],
    appPackages: ['com.axis.mobile'],
  },
] as const;

const STARTER_RULES = [
  { pattern: 'swiggy', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'zomato', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'starbucks', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'blinkit', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'zepto', groupName: 'Food', matchType: 'contains' as const, priority: 10 },
  { pattern: 'uber', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'ola', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'rapido', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'irctc', groupName: 'Travel', matchType: 'contains' as const, priority: 10 },
  { pattern: 'bescom', groupName: 'Bills', matchType: 'contains' as const, priority: 10 },
  { pattern: 'airtel', groupName: 'Bills', matchType: 'contains' as const, priority: 10 },
  { pattern: 'amazon', groupName: 'Shopping', matchType: 'contains' as const, priority: 10 },
  { pattern: 'flipkart', groupName: 'Shopping', matchType: 'contains' as const, priority: 10 },
  { pattern: 'apollo', groupName: 'Health', matchType: 'contains' as const, priority: 10 },
  { pattern: 'netflix', groupName: 'Entertainment', matchType: 'contains' as const, priority: 10 },
  { pattern: 'bookmyshow', groupName: 'Entertainment', matchType: 'contains' as const, priority: 10 },
  { pattern: 'nobroker', groupName: 'Rent', matchType: 'contains' as const, priority: 10 },
  { pattern: 'salary', groupName: 'Salary', matchType: 'contains' as const, priority: 10 },
] as const;

async function seedWebDefaults(repos: DatabaseRepositories): Promise<void> {
  const existingGroups = await repos.groups.getAll();
  const groupMap = new Map(existingGroups.map((g) => [g.name.toLowerCase(), g.id]));
  for (const item of DEFAULT_GROUPS) {
    if (!groupMap.has(item.name.toLowerCase())) {
      const res = await repos.groups.create({
        name: item.name,
        color: item.color,
        icon: item.icon,
        isDefault: true,
      });
      groupMap.set(item.name.toLowerCase(), res.data.id);
    }
  }

  for (const bank of DEFAULT_BANKS) {
    if (!(await repos.banks.getById(bank.id))) {
      await repos.banks.upsert({
        id: bank.id,
        name: bank.name,
        enabled: bank.enabled,
        senderIds: [...bank.senderIds],
        appPackages: [...bank.appPackages],
        updatedAt: Date.now(),
      });
    }
  }

  const existingRules = await repos.rules.getAll();
  const patterns = new Set(existingRules.map((r) => r.pattern.toLowerCase()));
  for (const rule of STARTER_RULES) {
    if (!patterns.has(rule.pattern)) {
      const groupId = groupMap.get(rule.groupName.toLowerCase());
      if (groupId) {
        await repos.rules.create({
          pattern: rule.pattern,
          groupId,
          matchType: rule.matchType,
          priority: rule.priority,
        });
      }
    }
  }

  const settings = await repos.settings.getAll();
  if (!settings.nudge_threshold) await repos.settings.set('nudge_threshold', rupeesToPaise(5000));
  if (!settings.nudges_enabled) await repos.settings.set('nudges_enabled', true);
  if (!settings.sync_interval_hours) await repos.settings.set('sync_interval_hours', 6);
}

async function seedWebDemoData(repos: DatabaseRepositories): Promise<void> {
  await seedWebDefaults(repos);

  const groups = await repos.groups.getAll();
  const groupByName = new Map(groups.map((g) => [g.name, g.id]));
  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;
  const currentCycleStart = now - 14 * oneDay;

  let activeCycle = await repos.cycles.getActive();
  if (!activeCycle) {
    const res = await repos.cycles.create({
      id: 'demo-cycle-current',
      startDate: currentCycleStart,
      endDate: null,
      salaryAmount: rupeesToPaise(125000),
      openingBalance: rupeesToPaise(42500),
      status: 'active',
    });
    activeCycle = res.data;
  }

  const foodId = groupByName.get('Food') ?? 'food';
  const travelId = groupByName.get('Travel') ?? 'travel';
  const rentId = groupByName.get('Rent') ?? 'rent';
  const billsId = groupByName.get('Bills') ?? 'bills';
  const shoppingId = groupByName.get('Shopping') ?? 'shopping';
  const healthId = groupByName.get('Health') ?? 'health';
  const entertainmentId = groupByName.get('Entertainment') ?? 'entertainment';

  const historicalCycles = [
    {
      id: 'demo-cycle-prev',
      summaryId: 'demo-summary-prev',
      startDate: now - 44 * oneDay,
      endDate: currentCycleStart - 1000,
      salary: 125000,
      opening: 28000,
      income: 125000,
      expenses: 78500,
      savings: 46500,
      closing: 74500,
      count: 42,
      totals: {
        [rentId]: rupeesToPaise(28000),
        [foodId]: rupeesToPaise(18500),
        [shoppingId]: rupeesToPaise(12000),
        [billsId]: rupeesToPaise(8500),
        [travelId]: rupeesToPaise(5500),
        [entertainmentId]: rupeesToPaise(4000),
        [healthId]: rupeesToPaise(2000),
      },
    },
    {
      id: 'demo-cycle-prev-2',
      summaryId: 'demo-summary-prev-2',
      startDate: now - 74 * oneDay,
      endDate: now - 44 * oneDay - 1000,
      salary: 125000,
      opening: 19500,
      income: 125000,
      expenses: 84200,
      savings: 40800,
      closing: 60300,
      count: 47,
      totals: {
        [rentId]: rupeesToPaise(28000),
        [foodId]: rupeesToPaise(21400),
        [shoppingId]: rupeesToPaise(14800),
        [billsId]: rupeesToPaise(7900),
        [travelId]: rupeesToPaise(6200),
        [entertainmentId]: rupeesToPaise(3800),
        [healthId]: rupeesToPaise(2100),
      },
    },
    {
      id: 'demo-cycle-prev-3',
      summaryId: 'demo-summary-prev-3',
      startDate: now - 105 * oneDay,
      endDate: now - 74 * oneDay - 1000,
      salary: 120000,
      opening: 14000,
      income: 120000,
      expenses: 71800,
      savings: 48200,
      closing: 62200,
      count: 38,
      totals: {
        [rentId]: rupeesToPaise(28000),
        [foodId]: rupeesToPaise(16200),
        [shoppingId]: rupeesToPaise(9500),
        [billsId]: rupeesToPaise(7600),
        [travelId]: rupeesToPaise(4800),
        [entertainmentId]: rupeesToPaise(3200),
        [healthId]: rupeesToPaise(2500),
      },
    },
  ];

  for (const h of historicalCycles) {
    if (!(await repos.cycleSummaries.getByCycleId(h.id))) {
      if (!(await repos.cycles.getById(h.id))) {
        await repos.cycles.create({
          id: h.id,
          startDate: h.startDate,
          endDate: h.endDate,
          salaryAmount: rupeesToPaise(h.salary),
          openingBalance: rupeesToPaise(h.opening),
          status: 'closed',
        });
      }
      await repos.cycleSummaries.create({
        id: h.summaryId,
        cycleId: h.id,
        startDate: h.startDate,
        endDate: h.endDate,
        salaryAmount: rupeesToPaise(h.salary),
        openingBalance: rupeesToPaise(h.opening),
        income: rupeesToPaise(h.income),
        expenses: rupeesToPaise(h.expenses),
        savings: rupeesToPaise(h.savings),
        closingBalance: rupeesToPaise(h.closing),
        groupTotals: h.totals,
        transactionCount: h.count,
      });
    }
  }

  const goals = await repos.goals.getAll();
  if (goals.length === 0) {
    const g1 = await repos.goals.create({
      name: 'Wayanad Monsoon Trip',
      targetAmount: rupeesToPaise(35000),
      targetDate: now + 60 * oneDay,
      savedAmount: rupeesToPaise(18000),
      color: '#0891B2',
      icon: 'map-pin',
    });
    await repos.goals.addContribution({
      goalId: g1.data.id,
      amount: rupeesToPaise(4000),
      timestamp: now - 10 * oneDay,
      cycleId: activeCycle.id,
      notes: 'Monthly set-aside transfer',
    });

    await repos.goals.create({
      name: 'Emergency Fund',
      targetAmount: rupeesToPaise(300000),
      targetDate: now + 300 * oneDay,
      savedAmount: rupeesToPaise(120000),
      color: '#059669',
      icon: 'shield',
    });

    await repos.goals.create({
      name: 'MacBook Pro Upgrade',
      targetAmount: rupeesToPaise(165000),
      targetDate: now + 180 * oneDay,
      savedAmount: rupeesToPaise(55000),
      color: '#5B3DF5',
      icon: 'laptop',
    });
  }

  const existingTxns = await repos.transactions.getByCycle(activeCycle.id, 10);
  if (existingTxns.length === 0) {
    await repos.transactions.batchInsert([
      {
        amount: rupeesToPaise(125000),
        type: 'credit',
        merchant: 'INFOSYS PAYROLL / SALARY',
        groupId: groupByName.get('Salary') ?? null,
        source: 'sms',
        sourceRef: 'SBI-SAL-001',
        bankId: 'sbi',
        timestamp: currentCycleStart,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-salary-1',
        balanceAfter: rupeesToPaise(167500),
        status: 'parsed',
        notes: 'Monthly Salary Credit',
      },
      {
        amount: rupeesToPaise(28000),
        type: 'debit',
        merchant: 'NOBROKER RENT PAY / RAJESH',
        groupId: groupByName.get('Rent') ?? null,
        source: 'sms',
        sourceRef: 'SBI-TXN-002',
        bankId: 'sbi',
        timestamp: currentCycleStart + 1 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-rent-1',
        balanceAfter: rupeesToPaise(139500),
        status: 'parsed',
        notes: 'Apartment rent',
      },
      {
        amount: rupeesToPaise(3450),
        type: 'debit',
        merchant: 'BESCOM ELECTRICITY BILL',
        groupId: groupByName.get('Bills') ?? null,
        source: 'sms',
        sourceRef: 'SBI-TXN-003',
        bankId: 'sbi',
        timestamp: currentCycleStart + 2 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-bescom-1',
        balanceAfter: rupeesToPaise(136050),
        status: 'parsed',
        notes: null,
      },
      {
        amount: rupeesToPaise(1199),
        type: 'debit',
        merchant: 'AIRTEL FIBER BROADBAND',
        groupId: groupByName.get('Bills') ?? null,
        source: 'sms',
        sourceRef: 'SBI-TXN-004',
        bankId: 'sbi',
        timestamp: currentCycleStart + 3 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-airtel-1',
        balanceAfter: rupeesToPaise(134851),
        status: 'parsed',
        notes: null,
      },
      {
        amount: rupeesToPaise(840),
        type: 'debit',
        merchant: 'SWIGGY *MEGHANA FOODS',
        groupId: groupByName.get('Food') ?? null,
        source: 'sms',
        sourceRef: 'SBI-TXN-005',
        bankId: 'sbi',
        timestamp: currentCycleStart + 4 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-swiggy-1',
        balanceAfter: rupeesToPaise(134011),
        status: 'parsed',
        notes: 'Biryani with friends',
      },
      {
        amount: rupeesToPaise(520),
        type: 'debit',
        merchant: 'UBER TRIP BANGALORE',
        groupId: groupByName.get('Travel') ?? null,
        source: 'sms',
        sourceRef: 'SBI-TXN-006',
        bankId: 'sbi',
        timestamp: currentCycleStart + 5 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-uber-1',
        balanceAfter: rupeesToPaise(133491),
        status: 'parsed',
        notes: null,
      },
      {
        amount: rupeesToPaise(4299),
        type: 'debit',
        merchant: 'AMAZON SELLER SERVICES',
        groupId: groupByName.get('Shopping') ?? null,
        source: 'sms',
        sourceRef: 'SBI-TXN-007',
        bankId: 'sbi',
        timestamp: currentCycleStart + 6 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-amazon-1',
        balanceAfter: rupeesToPaise(129192),
        status: 'parsed',
        notes: 'Noise Cancelling Headphones',
      },
      {
        amount: rupeesToPaise(1250),
        type: 'debit',
        merchant: 'APOLLO PHARMACY INDIRANAGAR',
        groupId: groupByName.get('Health') ?? null,
        source: 'sms',
        sourceRef: 'SBI-TXN-008',
        bankId: 'sbi',
        timestamp: currentCycleStart + 8 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-apollo-1',
        balanceAfter: rupeesToPaise(127942),
        status: 'parsed',
        notes: null,
      },
      {
        amount: rupeesToPaise(950),
        type: 'debit',
        merchant: 'BOOKMYSHOW *PVR FORUM',
        groupId: groupByName.get('Entertainment') ?? null,
        source: 'sms',
        sourceRef: 'SBI-TXN-009',
        bankId: 'sbi',
        timestamp: currentCycleStart + 10 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-bms-1',
        balanceAfter: rupeesToPaise(126992),
        status: 'parsed',
        notes: 'Movie tickets',
      },
      {
        amount: rupeesToPaise(320),
        type: 'debit',
        merchant: 'CHAI POINT KORAMANGALA',
        groupId: groupByName.get('Food') ?? null,
        source: 'sms',
        sourceRef: 'SBI-TXN-010',
        bankId: 'sbi',
        timestamp: currentCycleStart + 12 * oneDay,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-chaipoint-1',
        balanceAfter: rupeesToPaise(126672),
        status: 'parsed',
        notes: null,
      },
      {
        amount: rupeesToPaise(1850),
        type: 'debit',
        merchant: 'LOCAL KIRANA STORE UPI',
        groupId: null,
        source: 'sms',
        sourceRef: 'SBI-TXN-011',
        bankId: 'sbi',
        timestamp: now - 4 * 60 * 60 * 1000,
        cycleId: activeCycle.id,
        rawHash: 'demo-hash-kirana-1',
        balanceAfter: rupeesToPaise(124822),
        status: 'parsed',
        notes: null,
      },
    ]);
  }
}

let storeInstance: PersistentWebStore | null = null;
let reposInstance: DatabaseRepositories | null = null;
let initPromise: Promise<SpendlyDatabase> | null = null;

function createWebRepositories(store: PersistentWebStore): DatabaseRepositories {
  return {
    transactions: new WebTransactionRepository(store),
    groups: new WebGroupRepository(store),
    rules: new WebRuleRepository(store),
    banks: new WebBankRepository(store),
    cycles: new WebCycleRepository(store),
    cycleSummaries: new WebCycleSummaryRepository(store),
    goals: new WebGoalRepository(store),
    settings: new WebSettingRepository(store),
    nudgeLog: new WebNudgeLogRepository(store),
  };
}

export async function initDatabase(
  options: { withDemoData?: boolean } = {}
): Promise<SpendlyDatabase> {
  if (storeInstance && reposInstance) {
    if (options.withDemoData) {
      await seedWebDemoData(reposInstance);
    }
    return { db: {} as SQLiteDatabase, repositories: reposInstance };
  }

  if (initPromise) return initPromise;

  initPromise = (async () => {
    const store = new PersistentWebStore();
    const repositories = createWebRepositories(store);
    await seedWebDefaults(repositories);
    if (options.withDemoData) {
      await seedWebDemoData(repositories);
    }
    storeInstance = store;
    reposInstance = repositories;
    return { db: {} as SQLiteDatabase, repositories };
  })();

  return initPromise;
}

export function getDatabase(): SpendlyDatabase {
  if (!storeInstance || !reposInstance) {
    throw new Error('Database has not been initialized. Call `initDatabase()` first.');
  }
  return { db: {} as SQLiteDatabase, repositories: reposInstance };
}

export async function closeDatabase(): Promise<void> {
  storeInstance = null;
  reposInstance = null;
  initPromise = null;
}

export async function resetWebDemoDatabase(): Promise<void> {
  if (storeInstance) {
    storeInstance.reset();
  }
  storeInstance = null;
  reposInstance = null;
  initPromise = null;
  await initDatabase({ withDemoData: true });
}

export * from './types';
