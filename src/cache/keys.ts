/**
 * Stable cache-key constants and factory helpers.
 *
 * Key scheme:
 *   groups                     → all groups (list)
 *   rules                      → all rules (list)
 *   banks                      → all banks (list)
 *   goals                      → all goals (list)
 *   summaries                  → all cycle summaries (list)
 *   cycle:active               → active Cycle entity
 *   txns:<cycleId>             → Transaction[] for a cycle
 *   cycle:<cycleId>:aggregates → CycleAggregation for a cycle
 *   report:<cycleId>:<granularity>  → BucketTotals[] (closed-period, LRU-capped)
 *   goal:plans                 → GoalPlan[] derived from cached goals
 *
 * Invalidation prefix rules:
 *   - A transaction write in cycle C: invalidate `txns:<C>` and `cycle:<C>:aggregates`
 *   - group write: invalidate `groups`
 *   - rule write: invalidate `rules`
 *   - bank write: invalidate `banks`
 *   - goal write: invalidate `goals` and `goal:plans`
 *   - cycle_summary write: invalidate `summaries`
 *   - cycle write: invalidate `cycle:active` and `cycle:<id>:aggregates`
 *   - goal_contribution write: invalidate `goals` and `goal:plans`
 *   - reset/restore: clearAll
 */

export const KEYS = {
  /** All groups list. */
  GROUPS: 'groups',
  /** All rules list. */
  RULES: 'rules',
  /** All banks list. */
  BANKS: 'banks',
  /** All goals list. */
  GOALS: 'goals',
  /** All cycle summaries list. */
  SUMMARIES: 'summaries',
  /** The currently active Cycle. */
  CYCLE_ACTIVE: 'cycle:active',
  /** Derived goal plans (depends on GOALS). */
  GOAL_PLANS: 'goal:plans',
} as const;

/** Transactions list for a cycle. */
export const keyTxns = (cycleId: string): string => `txns:${cycleId}`;

/** CycleAggregation memoized for a cycle. */
export const keyAggregates = (cycleId: string): string => `cycle:${cycleId}:aggregates`;

/** Report buckets for a closed period (stored in LRU). */
export const keyReport = (cycleId: string, granularity: string): string =>
  `report:${cycleId}:${granularity}`;

/** Prefix matching all keys for a given cycle. */
export const prefixCycle = (cycleId: string): string => `cycle:${cycleId}:`;

/** Prefix matching all report buckets for a given cycle. */
export const prefixReport = (cycleId: string): string => `report:${cycleId}:`;
