/**
 * SpendlyCache — the singleton cache that sits between the UI and repositories.
 *
 * Combines:
 *   - CacheStore for hot mutable data (unbounded; small by design)
 *   - LRUCache for closed-period report buckets (capped at REPORT_LRU_SIZE)
 *   - CacheSubscriber for pub/sub
 *
 * Repository wrappers (`./cache-repositories.ts`) are the only code that
 * calls DB repositories.  UI hooks read exclusively through this cache.
 *
 * Data-flow: UI hooks → SpendlyCache → DB repositories → SQLite
 */

import { CacheStore } from './store';
import { LRUCache } from './lru';
import { CacheSubscriber } from './subscriber';

/** Max number of closed-period report-bucket results kept in the LRU. */
export const REPORT_LRU_SIZE = 24;

export class SpendlyCache {
  readonly store: CacheStore;
  readonly reportLRU: LRUCache<unknown>;
  readonly subscriber: CacheSubscriber;

  constructor(reportLruSize: number = REPORT_LRU_SIZE) {
    this.store = new CacheStore();
    this.reportLRU = new LRUCache(reportLruSize);
    this.subscriber = new CacheSubscriber();
  }

  /**
   * Drop every cached entry (hot store + report LRU).
   * Called by backup restore, SMS rebuild, and rollup.
   */
  clearAll(): void {
    this.store.clear();
    this.reportLRU.clear();
    // Notify all subscribers with a wildcard sentinel so every hook re-fetches.
    this.subscriber.notify('*');
  }

  /**
   * Invalidate one exact key (or a prefix) in the hot store, then notify
   * subscribers watching that key.
   */
  invalidate(keyOrPrefix: string): void {
    this.store.invalidate(keyOrPrefix);
    this.subscriber.notify(keyOrPrefix);
  }

  /**
   * Invalidate a key in the report LRU (by exact key or prefix).
   */
  invalidateReport(keyOrPrefix: string): void {
    if (keyOrPrefix.endsWith(':') || !this.reportLRU.has(keyOrPrefix)) {
      this.reportLRU.invalidateByPrefix(keyOrPrefix);
    } else {
      this.reportLRU.delete(keyOrPrefix);
    }
    this.subscriber.notify(keyOrPrefix);
  }
}

/** Process-global singleton. Initialised lazily on first import. */
let _instance: SpendlyCache | null = null;

export function getCache(): SpendlyCache {
  if (!_instance) {
    _instance = new SpendlyCache();
  }
  return _instance;
}

/** Replace the singleton — used only in tests. */
export function _setCache(cache: SpendlyCache): void {
  _instance = cache;
}
