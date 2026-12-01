import type { CycleAggregates, Transaction } from '@/db/types';

/** Key used in `groupTotals` for debits with no group. */
export const UNTAGGED_GROUP_KEY = '';

/** The transaction fields aggregation reads. */
export type AggregatableTransaction = Pick<
  Transaction,
  'amount' | 'type' | 'groupId' | 'status' | 'cycleId' | 'timestamp'
>;

export interface CycleAggregation extends CycleAggregates {
  /** Debit totals in paise by group id. Untagged debits use `UNTAGGED_GROUP_KEY`. */
  groupTotals: Record<string, number>;
}

function isUntagged(txn: Pick<Transaction, 'groupId'>): boolean {
  return txn.groupId === null || txn.groupId === '';
}

/** Savings = income minus expenses, floored at 0 (same rule as the SQL aggregate). */
function savingsOf(incomePaise: number, expensePaise: number): number {
  return Math.max(0, incomePaise - expensePaise);
}

export function emptyAggregation(cycleId: string): CycleAggregation {
  return {
    cycleId,
    incomePaise: 0,
    expensePaise: 0,
    savingsPaise: 0,
    transactionCount: 0,
    untaggedCount: 0,
    needsReviewCount: 0,
    groupTotals: {},
  };
}

/**
 * Full recompute for one cycle. Transactions belonging to other cycles are ignored.
 * Use as the fallback whenever an incremental update is not clearly safe.
 */
export function computeCycleAggregation(
  cycleId: string,
  transactions: readonly AggregatableTransaction[]
): CycleAggregation {
  let agg = emptyAggregation(cycleId);
  for (const txn of transactions) {
    agg = applyTransactionDelta(agg, txn, 1);
  }
  return agg;
}

/**
 * Single-transaction delta: adds (`sign = 1`) or removes (`sign = -1`) one
 * transaction. Returns a new object, or the same object when the transaction is not
 * in this cycle. Group entries that fall to 0 are dropped, matching a full recompute.
 */
export function applyTransactionDelta(
  aggregation: CycleAggregation,
  txn: AggregatableTransaction,
  sign: 1 | -1
): CycleAggregation {
  if (txn.cycleId !== aggregation.cycleId) return aggregation;

  const groupTotals = { ...aggregation.groupTotals };
  let incomePaise = aggregation.incomePaise;
  let expensePaise = aggregation.expensePaise;

  if (txn.type === 'credit') {
    incomePaise += sign * txn.amount;
  } else {
    expensePaise += sign * txn.amount;
    const key = isUntagged(txn) ? UNTAGGED_GROUP_KEY : (txn.groupId as string);
    const next = (groupTotals[key] ?? 0) + sign * txn.amount;
    if (next === 0) delete groupTotals[key];
    else groupTotals[key] = next;
  }

  return {
    cycleId: aggregation.cycleId,
    incomePaise,
    expensePaise,
    savingsPaise: savingsOf(incomePaise, expensePaise),
    transactionCount: aggregation.transactionCount + sign,
    untaggedCount: aggregation.untaggedCount + (isUntagged(txn) ? sign : 0),
    needsReviewCount: aggregation.needsReviewCount + (txn.status === 'needs_review' ? sign : 0),
    groupTotals,
  };
}

/**
 * Delta for an insert (`before = null`), delete (`after = null`) or edit (both set).
 * An edit that moves a transaction between cycles updates both sides correctly,
 * because each side only applies when its `cycleId` matches the aggregation.
 */
export function applyTransactionChange(
  aggregation: CycleAggregation,
  before: AggregatableTransaction | null,
  after: AggregatableTransaction | null
): CycleAggregation {
  let next = aggregation;
  if (before) next = applyTransactionDelta(next, before, -1);
  if (after) next = applyTransactionDelta(next, after, 1);
  return next;
}

// ---------------------------------------------------------------------------
// Period buckets (day / week / month / year) for reports. Local time zone.
// ---------------------------------------------------------------------------

export type BucketGranularity = 'day' | 'week' | 'month' | 'year';

export interface BucketTotals {
  /** Sortable key: `YYYY-MM-DD` (day), Monday's date (week), `YYYY-MM`, or `YYYY`. */
  key: string;
  /** Local start of the bucket, unix millis. Weeks start on Monday. */
  start: number;
  incomePaise: number;
  expensePaise: number;
  /** Income minus expenses. Can be negative, unlike cycle savings. */
  netPaise: number;
  transactionCount: number;
  /** Debit totals by group id (`UNTAGGED_GROUP_KEY` for untagged). */
  groupTotals: Record<string, number>;
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** Local start of the bucket containing `timestamp`. */
export function bucketStart(timestamp: number, granularity: BucketGranularity): number {
  const d = new Date(timestamp);
  switch (granularity) {
    case 'day':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    case 'week': {
      const sinceMonday = (d.getDay() + 6) % 7;
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceMonday).getTime();
    }
    case 'month':
      return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    case 'year':
      return new Date(d.getFullYear(), 0, 1).getTime();
  }
}

export function bucketKey(timestamp: number, granularity: BucketGranularity): string {
  const d = new Date(bucketStart(timestamp, granularity));
  switch (granularity) {
    case 'day':
    case 'week':
      return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    case 'month':
      return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}`;
    case 'year':
      return pad(d.getFullYear(), 4);
  }
}

/** Groups transactions into buckets, sorted oldest first. Empty buckets are not emitted. */
export function aggregateByBucket(
  transactions: readonly AggregatableTransaction[],
  granularity: BucketGranularity
): BucketTotals[] {
  const buckets = new Map<string, BucketTotals>();

  for (const txn of transactions) {
    const key = bucketKey(txn.timestamp, granularity);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        start: bucketStart(txn.timestamp, granularity),
        incomePaise: 0,
        expensePaise: 0,
        netPaise: 0,
        transactionCount: 0,
        groupTotals: {},
      };
      buckets.set(key, bucket);
    }
    bucket.transactionCount += 1;
    if (txn.type === 'credit') {
      bucket.incomePaise += txn.amount;
    } else {
      bucket.expensePaise += txn.amount;
      const groupKey = isUntagged(txn) ? UNTAGGED_GROUP_KEY : (txn.groupId as string);
      bucket.groupTotals[groupKey] = (bucket.groupTotals[groupKey] ?? 0) + txn.amount;
    }
    bucket.netPaise = bucket.incomePaise - bucket.expensePaise;
  }

  return [...buckets.values()].sort((a, b) => a.start - b.start);
}

/** Debit totals by group for any set of transactions, largest first. */
export function totalsByGroup(
  transactions: readonly AggregatableTransaction[]
): { groupId: string; totalPaise: number; count: number }[] {
  const map = new Map<string, { groupId: string; totalPaise: number; count: number }>();
  for (const txn of transactions) {
    if (txn.type !== 'debit') continue;
    const groupId = isUntagged(txn) ? UNTAGGED_GROUP_KEY : (txn.groupId as string);
    const entry = map.get(groupId) ?? { groupId, totalPaise: 0, count: 0 };
    entry.totalPaise += txn.amount;
    entry.count += 1;
    map.set(groupId, entry);
  }
  return [...map.values()].sort((a, b) => b.totalPaise - a.totalPaise);
}
