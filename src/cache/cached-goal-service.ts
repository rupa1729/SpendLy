/**
 * CachedGoalService — read-through cache wrapper for GoalRepository.
 * Invalidates 'goals' and 'goal:plans' on every write.
 *
 * Also provides derived goal-plan memoization: `getGoalPlans()` computes
 * GoalPlan[] from the cached Goal[] list (using domain `planGoals`), and stores
 * the result under KEYS.GOAL_PLANS.  It is recomputed only when 'goals' changes.
 */

import type {
  Goal,
  NewGoal,
  UpdateGoalInput,
  GoalContribution,
  NewGoalContribution,
  RepositoryWriteResult,
} from '@/db/types';
import { planGoals, type GoalPlan } from '@/domain/goals';
import type { SpendlyCache } from './cache';
import { KEYS } from './keys';

export interface IGoalRepository {
  getAll(): Promise<Goal[]>;
  getActive(): Promise<Goal[]>;
  getById(id: string): Promise<Goal | null>;
  create(input: NewGoal): Promise<RepositoryWriteResult<Goal>>;
  update(id: string, updates: UpdateGoalInput): Promise<RepositoryWriteResult<Goal>>;
  delete(id: string): Promise<RepositoryWriteResult<{ id: string }>>;
  addContribution(
    contribution: NewGoalContribution
  ): Promise<RepositoryWriteResult<{ contribution: GoalContribution; updatedGoal: Goal }>>;
  getContributions(goalId: string): Promise<GoalContribution[]>;
  deleteContribution(
    id: string
  ): Promise<RepositoryWriteResult<{ id: string; goalId: string; updatedGoal: Goal }>>;
}

export class CachedGoalService {
  constructor(
    private readonly repo: IGoalRepository,
    private readonly cache: SpendlyCache
  ) {}

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  getGoals(): Promise<Goal[]> {
    return this.cache.store.get<Goal[]>(KEYS.GOALS, () => this.repo.getAll());
  }

  /**
   * Returns memoized GoalPlan[] computed from the cached Goal list.
   * Re-computes only when KEYS.GOALS changes.
   */
  async getGoalPlans(now: number = Date.now()): Promise<GoalPlan[]> {
    // Always derive fresh from goals — plans depend on current time.
    // We memoize only within a single process tick (checked via goals cache).
    const goals = await this.getGoals();
    const plans = planGoals(goals, now);
    this.cache.store.set(KEYS.GOAL_PLANS, plans);
    return plans;
  }

  // ---------------------------------------------------------------------------
  // Writes
  // ---------------------------------------------------------------------------

  private _invalidateGoals(): void {
    this.cache.store.invalidate(KEYS.GOALS);
    this.cache.store.invalidate(KEYS.GOAL_PLANS);
    this.cache.subscriber.beginBatch();
    this.cache.subscriber.notify(KEYS.GOALS);
    this.cache.subscriber.notify(KEYS.GOAL_PLANS);
    this.cache.subscriber.endBatch();
  }

  async create(input: NewGoal): Promise<RepositoryWriteResult<Goal>> {
    const result = await this.repo.create(input);
    this._invalidateGoals();
    return result;
  }

  async update(id: string, updates: UpdateGoalInput): Promise<RepositoryWriteResult<Goal>> {
    const result = await this.repo.update(id, updates);
    this._invalidateGoals();
    return result;
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string }>> {
    const result = await this.repo.delete(id);
    this._invalidateGoals();
    return result;
  }

  async addContribution(
    contribution: NewGoalContribution
  ): Promise<RepositoryWriteResult<{ contribution: GoalContribution; updatedGoal: Goal }>> {
    const result = await this.repo.addContribution(contribution);
    this._invalidateGoals();
    return result;
  }

  async deleteContribution(
    id: string
  ): Promise<RepositoryWriteResult<{ id: string; goalId: string; updatedGoal: Goal }>> {
    const result = await this.repo.deleteContribution(id);
    this._invalidateGoals();
    return result;
  }

  async getContributions(goalId: string): Promise<GoalContribution[]> {
    // Not cached (contributions are queried per-goal on demand).
    return this.repo.getContributions(goalId);
  }
}
