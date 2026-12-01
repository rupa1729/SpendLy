/**
 * Public surface of the cache layer.
 *
 * Adding a new cached read/write (quick-reference):
 *   1. Add a key constant or factory in `./keys.ts`.
 *   2. Add read-through in the appropriate `Cached*Service` using `cache.store.get(key, loader)`.
 *   3. In every write path: DB write first; on success call `cache.store.invalidate(key)` or
 *      `cache.store.set(key, newValue)`, then `cache.subscriber.notify(key)`.
 *   4. Add a `useMy*Data` hook in `src/hooks/` using `useCacheSubscription` from `./hooks.ts`.
 *   5. Update `hydrate()` in `./cache-services.ts` if the data is needed on first screen.
 *   6. Update the invalidation dependency map comment in `./keys.ts`.
 *   7. Add a test in `src/cache/__tests__/`.
 */

export { getCache, SpendlyCache, REPORT_LRU_SIZE } from './cache';
export { getCacheServices, hydrate, clearAll, _setCacheServices } from './cache-services';
export { KEYS, keyTxns, keyAggregates, keyReport, prefixCycle, prefixReport } from './keys';
export { CacheStore } from './store';
export { LRUCache } from './lru';
export { CacheSubscriber } from './subscriber';
export { CachedTransactionService } from './cached-transaction-service';
export { CachedGroupService, CachedRuleService } from './cached-group-service';
export { CachedGoalService } from './cached-goal-service';
export { CachedCycleService, CachedCycleSummaryService } from './cached-cycle-service';
export { CachedReportService } from './cached-report-service';
export { useCacheSubscription } from './hooks';
