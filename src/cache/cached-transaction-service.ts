/**
 * CachedTransactionService
 *
 * Wraps TransactionRepository with:
 *   - read-through cache for `getByCycle`
 *   - write-through: DB write first, then update/invalidate cache
 *   - failed write leaves cache untouched
 *   - incremental derived-data update via `applyTransactionChange` delta
 *
 * All monetary amounts remain in integer paise throughout.
 */

import type {
  NewTransaction,
  Transaction,
  UpdateTransactionInput,
  RepositoryWriteResult,
  CycleAggregates,
  GroupTotal,
} from '@/db/types';
import {
  applyTransactionChange,
  computeCycleAggregation,
  type CycleAggregation,
} from '@/domain/aggregate';
import type { SpendlyCache } from './cache';
import { KEYS, keyAggregates, keyTxns, prefixReport } from './keys';

export interface ITransactionRepository {
  getByCycle(cycleId: string, limit?: number, offset?: number): Promise<Transaction[]>;
  getCycleAggregates(cycleId: string): Promise<CycleAggregates>;
  getGroupTotalsByCycle(cycleId: string): Promise<GroupTotal[]>;
  insert(input: NewTransaction): Promise<RepositoryWriteResult<Transaction>>;
  batchInsert(inputs: NewTransaction[]): Promise<RepositoryWriteResult<Transaction[]>>;
  update(id: string, updates: UpdateTransactionInput): Promise<RepositoryWriteResult<Transaction>>;
  delete(id: string): Promise<RepositoryWriteResult<{ id: string; cycleId: string | null }>>;
  deleteByCycle(cycleId: string): Promise<RepositoryWriteResult<{ deletedCount: number; cycleId: string }>>;
}

export class CachedTransactionService {
  constructor(
    private readonly repo: ITransactionRepository,
    private readonly cache: SpendlyCache
  ) {}

  // ---------------------------------------------------------------------------
  // Reads (through cache)
  // ---------------------------------------------------------------------------

  getByCycle(cycleId: string): Promise<Transaction[]> {
    return this.cache.store.get<Transaction[]>(
      keyTxns(cycleId),
      () => this.repo.getByCycle(cycleId)
    );
  }

  async getAggregation(cycleId: string): Promise<CycleAggregation> {
    return this.cache.store.get<CycleAggregation>(
      keyAggregates(cycleId),
      async () => {
        const txns = await this.getByCycle(cycleId);
        return computeCycleAggregation(cycleId, txns);
      }
    );
  }

  // ---------------------------------------------------------------------------
  // Writes (DB first, cache second; failed writes leave cache untouched)
  // ---------------------------------------------------------------------------

  async insert(input: NewTransaction): Promise<RepositoryWriteResult<Transaction>> {
    const result = await this.repo.insert(input); // throws on DB error
    const { data: txn, invalidation } = result;
    const cycleId = invalidation.cycleId ?? null;

    this.cache.subscriber.beginBatch();
    try {
      if (cycleId) {
        this._appendTxnToCache(cycleId, txn);
        this._applyDelta(cycleId, null, txn);
        this._invalidateReports(cycleId);
      }
      this.cache.subscriber.notify(KEYS.CYCLE_ACTIVE);
    } finally {
      this.cache.subscriber.endBatch();
    }

    return result;
  }

  async batchInsert(inputs: NewTransaction[]): Promise<RepositoryWriteResult<Transaction[]>> {
    const result = await this.repo.batchInsert(inputs); // throws on DB error
    const inserted = result.data;

    if (inserted.length === 0) return result;

    this.cache.subscriber.beginBatch();
    try {
      // Group by cycleId for efficient cache updates
      const byCycle = new Map<string, Transaction[]>();
      for (const txn of inserted) {
        const cid = txn.cycleId ?? '';
        if (!cid) continue;
        if (!byCycle.has(cid)) byCycle.set(cid, []);
        byCycle.get(cid)!.push(txn);
      }

      for (const [cycleId, txns] of byCycle) {
        const existing = this.cache.store.peek<Transaction[]>(keyTxns(cycleId));
        if (existing !== undefined) {
          this.cache.store.set(keyTxns(cycleId), [...existing, ...txns]);
        } else {
          // Invalidate so the next read re-loads from DB (simpler for batch)
          this.cache.store.invalidate(keyTxns(cycleId));
        }
        // Invalidate aggregates — batch makes incremental update complex
        this.cache.store.invalidate(keyAggregates(cycleId));
        this._invalidateReports(cycleId);
        this.cache.subscriber.notify(keyTxns(cycleId));
        this.cache.subscriber.notify(keyAggregates(cycleId));
      }
      this.cache.subscriber.notify(KEYS.CYCLE_ACTIVE);
    } finally {
      this.cache.subscriber.endBatch();
    }

    return result;
  }

  async update(
    id: string,
    updates: UpdateTransactionInput
  ): Promise<RepositoryWriteResult<Transaction>> {
    // Read the BEFORE state from cache (or DB) so the delta is accurate
    const cycleId = updates.cycleId;
    let before: Transaction | null = null;
    if (cycleId) {
      const cached = this.cache.store.peek<Transaction[]>(keyTxns(cycleId));
      before = cached?.find((t) => t.id === id) ?? null;
    }

    const result = await this.repo.update(id, updates); // throws on DB error
    const { data: after } = result;

    this.cache.subscriber.beginBatch();
    try {
      const affectedCycles = new Set<string>();
      if (before?.cycleId) affectedCycles.add(before.cycleId);
      if (after.cycleId) affectedCycles.add(after.cycleId);

      for (const cid of affectedCycles) {
        // Replace the row in the cached list
        const cached = this.cache.store.peek<Transaction[]>(keyTxns(cid));
        if (cached !== undefined) {
          const updated = cached.map((t) => (t.id === id ? after : t));
          // If this txn moved from another cycle, remove it
          if (cid !== after.cycleId) {
            this.cache.store.set(keyTxns(cid), updated.filter((t) => t.id !== id));
          } else {
            this.cache.store.set(keyTxns(cid), updated);
          }
        }
        // Incremental aggregate update
        this._applyDelta(cid, before?.cycleId === cid ? before : null, after.cycleId === cid ? after : null);
        this._invalidateReports(cid);
        this.cache.subscriber.notify(keyTxns(cid));
        this.cache.subscriber.notify(keyAggregates(cid));
      }
      this.cache.subscriber.notify(KEYS.CYCLE_ACTIVE);
    } finally {
      this.cache.subscriber.endBatch();
    }

    return result;
  }

  async delete(
    id: string
  ): Promise<RepositoryWriteResult<{ id: string; cycleId: string | null }>> {
    // Grab before state from cache
    const cycleId = this._findCycleForTxn(id);
    let before: Transaction | null = null;
    if (cycleId) {
      const cached = this.cache.store.peek<Transaction[]>(keyTxns(cycleId));
      before = cached?.find((t) => t.id === id) ?? null;
    }

    const result = await this.repo.delete(id); // throws on DB error

    this.cache.subscriber.beginBatch();
    try {
      const cid = result.data.cycleId ?? cycleId;
      if (cid) {
        const cached = this.cache.store.peek<Transaction[]>(keyTxns(cid));
        if (cached !== undefined) {
          this.cache.store.set(keyTxns(cid), cached.filter((t) => t.id !== id));
        }
        this._applyDelta(cid, before, null);
        this._invalidateReports(cid);
        this.cache.subscriber.notify(keyTxns(cid));
        this.cache.subscriber.notify(keyAggregates(cid));
      }
      this.cache.subscriber.notify(KEYS.CYCLE_ACTIVE);
    } finally {
      this.cache.subscriber.endBatch();
    }

    return result;
  }

  async deleteByCycle(
    cycleId: string
  ): Promise<RepositoryWriteResult<{ deletedCount: number; cycleId: string }>> {
    const result = await this.repo.deleteByCycle(cycleId); // throws on DB error

    this.cache.subscriber.beginBatch();
    try {
      this.cache.store.invalidate(keyTxns(cycleId));
      this.cache.store.invalidate(keyAggregates(cycleId));
      this._invalidateReports(cycleId);
      this.cache.subscriber.notify(keyTxns(cycleId));
      this.cache.subscriber.notify(keyAggregates(cycleId));
    } finally {
      this.cache.subscriber.endBatch();
    }

    return result;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private _appendTxnToCache(cycleId: string, txn: Transaction): void {
    const key = keyTxns(cycleId);
    const cached = this.cache.store.peek<Transaction[]>(key);
    if (cached !== undefined) {
      this.cache.store.set(key, [txn, ...cached]);
    }
    this.cache.subscriber.notify(key);
  }

  /**
   * Apply an incremental delta to a cached CycleAggregation.
   * Falls back to full recompute from cached transactions when needed.
   */
  private _applyDelta(
    cycleId: string,
    before: Transaction | null,
    after: Transaction | null
  ): void {
    const aggKey = keyAggregates(cycleId);
    const existing = this.cache.store.peek<CycleAggregation>(aggKey);
    if (existing === undefined) return; // not cached yet, skip

    const updated = applyTransactionChange(existing, before, after);
    this.cache.store.set(aggKey, updated);
    this.cache.subscriber.notify(aggKey);
  }

  private _invalidateReports(cycleId: string): void {
    this.cache.reportLRU.invalidateByPrefix(prefixReport(cycleId));
  }

  /** Scan cached transaction lists to find which cycle a txn belongs to. */
  private _findCycleForTxn(txnId: string): string | null {
    for (const key of this.cache.store.keys()) {
      if (!key.startsWith('txns:')) continue;
      const txns = this.cache.store.peek<Transaction[]>(key);
      if (txns?.find((t) => t.id === txnId)) {
        return key.slice('txns:'.length);
      }
    }
    return null;
  }

  /**
   * Invalidate the aggregates key and also invalidate the cycle active key
   * when the whole cycle's data needs refreshing (e.g. rollup).
   */
  invalidateCycle(cycleId: string): void {
    this.cache.subscriber.beginBatch();
    this.cache.store.invalidate(keyTxns(cycleId));
    this.cache.store.invalidate(keyAggregates(cycleId));
    this._invalidateReports(cycleId);
    this.cache.subscriber.notify(keyTxns(cycleId));
    this.cache.subscriber.notify(keyAggregates(cycleId));
    this.cache.subscriber.endBatch();
  }

  /**
   * Recompute and cache the CycleAggregation from the currently cached
   * transactions (full recompute, used after a batch sync).
   */
  async recomputeAggregation(cycleId: string): Promise<CycleAggregation> {
    const txns = await this.getByCycle(cycleId);
    const agg = computeCycleAggregation(cycleId, txns);
    this.cache.store.set(keyAggregates(cycleId), agg);
    this.cache.subscriber.notify(keyAggregates(cycleId));
    return agg;
  }

  /**
   * Cache a list of transactions for a cycle (used by hydrate).
   * Also computes and caches the aggregation.
   */
  seedCycle(cycleId: string, txns: Transaction[]): CycleAggregation {
    this.cache.store.set(keyTxns(cycleId), txns);
    const agg = computeCycleAggregation(cycleId, txns);
    this.cache.store.set(keyAggregates(cycleId), agg);
    return agg;
  }
}
