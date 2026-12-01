/**
 * CachedReportService — computes and caches period-bucket aggregations.
 *
 * Hot policy: current cycle report buckets are invalidated whenever the cycle's
 * transactions change (via CachedTransactionService).
 *
 * Immutable policy: closed-cycle report buckets are stored in the LRU (capped
 * at REPORT_LRU_SIZE).  They are never invalidated except on clearAll or restore.
 *
 * Consumers do NOT call repositories; they read transactions from
 * CachedTransactionService, which is already cache-backed.
 */

import {
  aggregateByBucket,
  type BucketGranularity,
  type BucketTotals,
} from '@/domain/aggregate';
import type { SpendlyCache } from './cache';
import { keyReport } from './keys';
import type { CachedTransactionService } from './cached-transaction-service';

export class CachedReportService {
  constructor(
    private readonly txnService: CachedTransactionService,
    private readonly cache: SpendlyCache
  ) {}

  /**
   * Returns bucket totals for `cycleId` at `granularity`.
   *
   * - For a *closed* cycle the result is stored in the LRU and returned on
   *   subsequent calls without hitting the transaction list.
   * - For the *active* cycle the result is always recomputed from the cached
   *   transactions (the transaction cache handles its own invalidation).
   */
  async getBuckets(
    cycleId: string,
    granularity: BucketGranularity,
    isClosed: boolean
  ): Promise<BucketTotals[]> {
    const key = keyReport(cycleId, granularity);

    if (isClosed) {
      const cached = this.cache.reportLRU.get(key) as BucketTotals[] | undefined;
      if (cached !== undefined) return cached;
    }

    const txns = await this.txnService.getByCycle(cycleId);
    const buckets = aggregateByBucket(txns, granularity);

    if (isClosed) {
      this.cache.reportLRU.set(key, buckets);
    }

    return buckets;
  }

  /** Invalidate all cached report buckets for a cycle (called by rollup/restore). */
  invalidateCycle(cycleId: string): void {
    this.cache.reportLRU.invalidateByPrefix(`report:${cycleId}:`);
  }
}
