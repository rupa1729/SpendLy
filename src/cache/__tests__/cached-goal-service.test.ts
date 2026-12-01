/**
 * Tests for CachedGoalService: hit, miss, invalidation, failed write.
 */

import type { Goal, NewGoal, UpdateGoalInput, GoalContribution, NewGoalContribution, RepositoryWriteResult } from '@/db/types';
import { SpendlyCache } from '../cache';
import { CachedGoalService, type IGoalRepository } from '../cached-goal-service';
import { KEYS } from '../keys';

function makeGoal(overrides: Partial<Goal> = {}): Goal {
  const now = Date.now();
  return {
    id: 'g1',
    name: 'Trip to Wayanad',
    targetAmount: 5000000,
    targetDate: now + 86400000 * 90,
    savedAmount: 500000,
    color: null,
    icon: null,
    isCompleted: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

class FakeGoalRepo implements IGoalRepository {
  calls = { getAll: 0, create: 0, update: 0, delete: 0, addContribution: 0 };
  goals: Goal[] = [];
  shouldFail = false;

  async getAll(): Promise<Goal[]> {
    this.calls.getAll++;
    if (this.shouldFail) throw new Error('DB fail');
    return [...this.goals];
  }

  async getActive(): Promise<Goal[]> {
    return this.goals.filter((g) => !g.isCompleted);
  }

  async getById(id: string): Promise<Goal | null> {
    return this.goals.find((g) => g.id === id) ?? null;
  }

  async create(input: NewGoal): Promise<RepositoryWriteResult<Goal>> {
    this.calls.create++;
    if (this.shouldFail) throw new Error('DB fail');
    const g = makeGoal({ ...input });
    this.goals.push(g);
    return { data: g, invalidation: { entity: 'goal', action: 'insert', affectedIds: [g.id] } };
  }

  async update(id: string, updates: UpdateGoalInput): Promise<RepositoryWriteResult<Goal>> {
    this.calls.update++;
    if (this.shouldFail) throw new Error('DB fail');
    const idx = this.goals.findIndex((g) => g.id === id);
    if (idx === -1) throw new Error('not found');
    this.goals[idx] = { ...this.goals[idx], ...updates };
    return { data: this.goals[idx], invalidation: { entity: 'goal', action: 'update', affectedIds: [id] } };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string }>> {
    this.calls.delete++;
    if (this.shouldFail) throw new Error('DB fail');
    this.goals = this.goals.filter((g) => g.id !== id);
    return { data: { id }, invalidation: { entity: 'goal', action: 'delete', affectedIds: [id] } };
  }

  async addContribution(c: NewGoalContribution): Promise<RepositoryWriteResult<{ contribution: GoalContribution; updatedGoal: Goal }>> {
    this.calls.addContribution++;
    if (this.shouldFail) throw new Error('DB fail');
    const goal = this.goals.find((g) => g.id === c.goalId)!;
    const contribution: GoalContribution = { id: 'c1', goalId: c.goalId, amount: c.amount, timestamp: c.timestamp, cycleId: null, notes: null, createdAt: Date.now() };
    const updatedGoal = { ...goal, savedAmount: goal.savedAmount + c.amount };
    return { data: { contribution, updatedGoal }, invalidation: { entity: 'goal_contribution', action: 'insert', affectedIds: ['c1'] } };
  }

  async getContributions(_goalId: string): Promise<GoalContribution[]> { return []; }

  async deleteContribution(id: string): Promise<RepositoryWriteResult<{ id: string; goalId: string; updatedGoal: Goal }>> {
    const goal = this.goals[0];
    return { data: { id, goalId: goal.id, updatedGoal: goal }, invalidation: { entity: 'goal_contribution', action: 'delete', affectedIds: [id] } };
  }
}

describe('CachedGoalService', () => {
  let cache: SpendlyCache;
  let repo: FakeGoalRepo;
  let svc: CachedGoalService;

  beforeEach(() => {
    cache = new SpendlyCache();
    repo = new FakeGoalRepo();
    svc = new CachedGoalService(repo, cache);
  });

  it('caches goals on first read, hits cache on second', async () => {
    repo.goals = [makeGoal()];
    await svc.getGoals();
    await svc.getGoals();
    expect(repo.calls.getAll).toBe(1);
  });

  it('invalidates goals cache after create', async () => {
    repo.goals = [makeGoal()];
    await svc.getGoals(); // prime
    const newGoal: NewGoal = { name: 'New', targetAmount: 100000, targetDate: Date.now() + 86400000 * 30, color: null, icon: null };
    await svc.create(newGoal);
    expect(cache.store.has(KEYS.GOALS)).toBe(false);
  });

  it('failed create leaves goals cache unchanged', async () => {
    repo.goals = [makeGoal()];
    await svc.getGoals(); // prime

    repo.shouldFail = true;
    const newGoal: NewGoal = { name: 'Fail', targetAmount: 1000, targetDate: Date.now() + 1000, color: null, icon: null };
    await expect(svc.create(newGoal)).rejects.toThrow('DB fail');

    // Cache should still be primed
    expect(cache.store.has(KEYS.GOALS)).toBe(true);
  });

  it('computes goal plans from cached goals', async () => {
    const goal = makeGoal({ id: 'g2', targetAmount: 1000000, savedAmount: 0, targetDate: Date.now() + 86400000 * 60 });
    repo.goals = [goal];
    const plans = await svc.getGoalPlans(Date.now());
    expect(plans).toHaveLength(1);
    expect(plans[0].goalId).toBe('g2');
    expect(plans[0].monthlySetAsidePaise).toBeGreaterThan(0);
  });
});
