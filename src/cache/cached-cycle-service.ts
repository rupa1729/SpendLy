/**
 * CachedCycleService — read-through cache wrapper for CycleRepository.
 * Invalidates 'cycle:active' and cycle-specific keys on writes.
 *
 * CachedCycleSummaryService — read-through cache wrapper for CycleSummaryRepository.
 * Closed summaries are immutable; they are invalidated only on reset/restore.
 */

import type { Cycle, NewCycle, CycleSummary, NewCycleSummary, RepositoryWriteResult } from '@/db/types';
import type { SpendlyCache } from './cache';
import { KEYS, keyAggregates, keyTxns } from './keys';

// ---------------------------------------------------------------------------
// Cycle
// ---------------------------------------------------------------------------

export interface ICycleRepository {
  getActive(): Promise<Cycle | null>;
  getById(id: string): Promise<Cycle | null>;
  getAll(limit?: number): Promise<Cycle[]>;
  create(input: NewCycle): Promise<RepositoryWriteResult<Cycle>>;
  closeCycle(id: string, endDate: number): Promise<RepositoryWriteResult<Cycle>>;
  updateSalary(id: string, salaryAmount: number): Promise<RepositoryWriteResult<Cycle>>;
}

export class CachedCycleService {
  constructor(
    private readonly repo: ICycleRepository,
    private readonly cache: SpendlyCache
  ) {}

  getActive(): Promise<Cycle | null> {
    return this.cache.store.get<Cycle | null>(KEYS.CYCLE_ACTIVE, () => this.repo.getActive());
  }

  async create(input: NewCycle): Promise<RepositoryWriteResult<Cycle>> {
    const result = await this.repo.create(input);
    this.cache.invalidate(KEYS.CYCLE_ACTIVE);
    return result;
  }

  async closeCycle(id: string, endDate: number): Promise<RepositoryWriteResult<Cycle>> {
    const result = await this.repo.closeCycle(id, endDate);
    this.cache.subscriber.beginBatch();
    this.cache.store.invalidate(KEYS.CYCLE_ACTIVE);
    this.cache.store.invalidate(keyAggregates(id));
    this.cache.store.invalidate(keyTxns(id));
    this.cache.subscriber.notify(KEYS.CYCLE_ACTIVE);
    this.cache.subscriber.notify(keyAggregates(id));
    this.cache.subscriber.notify(keyTxns(id));
    this.cache.subscriber.endBatch();
    return result;
  }

  async updateSalary(
    id: string,
    salaryAmount: number
  ): Promise<RepositoryWriteResult<Cycle>> {
    const result = await this.repo.updateSalary(id, salaryAmount);
    this.cache.invalidate(KEYS.CYCLE_ACTIVE);
    return result;
  }

  /**
   * Seed the active cycle directly into cache (used by hydrate).
   */
  seedActive(cycle: Cycle | null): void {
    this.cache.store.set(KEYS.CYCLE_ACTIVE, cycle);
  }
}

// ---------------------------------------------------------------------------
// Cycle Summary
// ---------------------------------------------------------------------------

export interface ICycleSummaryRepository {
  getAll(limit?: number): Promise<CycleSummary[]>;
  getById(id: string): Promise<CycleSummary | null>;
  getByCycleId(cycleId: string): Promise<CycleSummary | null>;
  getByRange(startDate: number, endDate: number): Promise<CycleSummary[]>;
  create(input: NewCycleSummary): Promise<RepositoryWriteResult<CycleSummary>>;
  delete(id: string): Promise<RepositoryWriteResult<{ id: string; cycleId: string }>>;
}

export class CachedCycleSummaryService {
  constructor(
    private readonly repo: ICycleSummaryRepository,
    private readonly cache: SpendlyCache
  ) {}

  getSummaries(): Promise<CycleSummary[]> {
    return this.cache.store.get<CycleSummary[]>(KEYS.SUMMARIES, () => this.repo.getAll());
  }

  async create(input: NewCycleSummary): Promise<RepositoryWriteResult<CycleSummary>> {
    const result = await this.repo.create(input);
    this.cache.invalidate(KEYS.SUMMARIES);
    return result;
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string; cycleId: string }>> {
    const result = await this.repo.delete(id);
    this.cache.invalidate(KEYS.SUMMARIES);
    return result;
  }
}
