import {
  UNTAGGED_GROUP_KEY,
  aggregateByBucket,
  applyTransactionChange,
  applyTransactionDelta,
  bucketKey,
  bucketStart,
  computeCycleAggregation,
  emptyAggregation,
  totalsByGroup,
  type AggregatableTransaction,
} from '../aggregate';

const txn = (over: Partial<AggregatableTransaction> = {}): AggregatableTransaction => ({
  amount: 10000,
  type: 'debit',
  groupId: 'food',
  status: 'parsed',
  cycleId: 'c1',
  timestamp: new Date(2026, 0, 10, 12).getTime(),
  ...over,
});

const sample: AggregatableTransaction[] = [
  txn({ type: 'credit', amount: 8_000_000, groupId: 'salary' }),
  txn({ amount: 25_000, groupId: 'food' }),
  txn({ amount: 15_000, groupId: 'food' }),
  txn({ amount: 500_000, groupId: 'rent' }),
  txn({ amount: 7_000, groupId: null }),
  txn({ amount: 3_000, groupId: '', status: 'needs_review' }),
  txn({ amount: 99, groupId: 'food', cycleId: 'other' }), // different cycle, ignored
];

describe('computeCycleAggregation', () => {
  it('computes totals, savings, counts and group totals', () => {
    const agg = computeCycleAggregation('c1', sample);
    expect(agg).toEqual({
      cycleId: 'c1',
      incomePaise: 8_000_000,
      expensePaise: 550_000,
      savingsPaise: 7_450_000,
      transactionCount: 6,
      untaggedCount: 2,
      needsReviewCount: 1,
      groupTotals: { food: 40_000, rent: 500_000, [UNTAGGED_GROUP_KEY]: 10_000 },
    });
  });

  it('returns zeros for no transactions', () => {
    expect(computeCycleAggregation('c1', [])).toEqual(emptyAggregation('c1'));
  });

  it('floors savings at 0 when spending exceeds income', () => {
    const agg = computeCycleAggregation('c1', [
      txn({ type: 'credit', amount: 100 }),
      txn({ amount: 500 }),
    ]);
    expect(agg.savingsPaise).toBe(0);
    expect(agg.expensePaise).toBe(500);
  });

  it('keeps credits out of group totals', () => {
    const agg = computeCycleAggregation('c1', [txn({ type: 'credit', groupId: 'salary' })]);
    expect(agg.groupTotals).toEqual({});
  });
});

describe('applyTransactionDelta / applyTransactionChange', () => {
  it('adding one transaction at a time matches a full recompute', () => {
    let agg = emptyAggregation('c1');
    for (const t of sample) agg = applyTransactionDelta(agg, t, 1);
    expect(agg).toEqual(computeCycleAggregation('c1', sample));
  });

  it('removing a transaction matches recomputing without it, dropping empty groups', () => {
    const full = computeCycleAggregation('c1', sample);
    const rent = sample[3];
    const without = sample.filter((t) => t !== rent);
    const removed = applyTransactionDelta(full, rent, -1);
    expect(removed).toEqual(computeCycleAggregation('c1', without));
    expect(removed.groupTotals).not.toHaveProperty('rent');
  });

  it('ignores transactions from another cycle and returns the same object', () => {
    const agg = computeCycleAggregation('c1', sample);
    expect(applyTransactionDelta(agg, txn({ cycleId: 'other' }), 1)).toBe(agg);
  });

  it('does not mutate the input aggregation', () => {
    const agg = computeCycleAggregation('c1', sample);
    const snapshot = JSON.parse(JSON.stringify(agg));
    applyTransactionDelta(agg, txn(), 1);
    expect(agg).toEqual(snapshot);
  });

  it('handles a retag edit (untagged -> food)', () => {
    const before = txn({ amount: 7_000, groupId: null });
    const after = { ...before, groupId: 'food' };
    const agg = computeCycleAggregation('c1', [before]);
    const edited = applyTransactionChange(agg, before, after);
    expect(edited).toEqual(computeCycleAggregation('c1', [after]));
    expect(edited.untaggedCount).toBe(0);
  });

  it('handles an amount and type edit', () => {
    const before = txn({ amount: 1000, type: 'debit' });
    const after = { ...before, amount: 4000, type: 'credit' as const };
    const edited = applyTransactionChange(computeCycleAggregation('c1', [before]), before, after);
    expect(edited).toEqual(computeCycleAggregation('c1', [after]));
  });

  it('handles moving a transaction between cycles on both sides', () => {
    const before = txn({ cycleId: 'c1', amount: 1000 });
    const after = { ...before, cycleId: 'c2' };
    const c1 = applyTransactionChange(computeCycleAggregation('c1', [before]), before, after);
    const c2 = applyTransactionChange(emptyAggregation('c2'), before, after);
    expect(c1).toEqual(emptyAggregation('c1'));
    expect(c2).toEqual(computeCycleAggregation('c2', [after]));
  });

  it('handles insert (before null) and delete (after null)', () => {
    const t = txn();
    const inserted = applyTransactionChange(emptyAggregation('c1'), null, t);
    expect(inserted).toEqual(computeCycleAggregation('c1', [t]));
    expect(applyTransactionChange(inserted, t, null)).toEqual(emptyAggregation('c1'));
  });

  it('tracks needs_review count through a status change', () => {
    const before = txn({ status: 'needs_review' });
    const after = { ...before, status: 'parsed' as const };
    const edited = applyTransactionChange(computeCycleAggregation('c1', [before]), before, after);
    expect(edited.needsReviewCount).toBe(0);
  });
});

describe('buckets', () => {
  it('computes local bucket starts and keys', () => {
    const t = new Date(2026, 0, 14, 15, 30).getTime(); // Wednesday
    expect(new Date(bucketStart(t, 'day')).getDate()).toBe(14);
    expect(bucketKey(t, 'day')).toBe('2026-01-14');
    expect(bucketKey(t, 'week')).toBe('2026-01-12'); // Monday
    expect(bucketKey(t, 'month')).toBe('2026-01');
    expect(bucketKey(t, 'year')).toBe('2026');
  });

  it('starts weeks on Monday, putting Sunday at the end of the previous week', () => {
    const sunday = new Date(2026, 0, 4, 9).getTime();
    expect(bucketKey(sunday, 'week')).toBe('2025-12-29');
    const monday = new Date(2026, 0, 5, 0, 0).getTime();
    expect(bucketKey(monday, 'week')).toBe('2026-01-05');
  });

  it('puts the last millisecond of a day/month/year in the right bucket', () => {
    const endOfYear = new Date(2026, 11, 31, 23, 59, 59, 999).getTime();
    expect(bucketKey(endOfYear, 'day')).toBe('2026-12-31');
    expect(bucketKey(endOfYear, 'month')).toBe('2026-12');
    expect(bucketKey(endOfYear + 1, 'month')).toBe('2027-01');
    expect(bucketKey(endOfYear + 1, 'year')).toBe('2027');
  });

  it('aggregates by month, sorted oldest first, skipping empty months', () => {
    const buckets = aggregateByBucket(
      [
        txn({ timestamp: new Date(2026, 2, 5).getTime(), amount: 300 }),
        txn({ timestamp: new Date(2026, 0, 5).getTime(), amount: 100 }),
        txn({ timestamp: new Date(2026, 0, 20).getTime(), amount: 200, groupId: null }),
        txn({ timestamp: new Date(2026, 0, 25).getTime(), type: 'credit', amount: 1000 }),
      ],
      'month'
    );
    expect(buckets.map((b) => b.key)).toEqual(['2026-01', '2026-03']);
    expect(buckets[0]).toMatchObject({
      incomePaise: 1000,
      expensePaise: 300,
      netPaise: 700,
      transactionCount: 3,
      groupTotals: { food: 100, [UNTAGGED_GROUP_KEY]: 200 },
    });
  });

  it('lets net go negative and handles no transactions', () => {
    const [bucket] = aggregateByBucket([txn({ amount: 50 })], 'year');
    expect(bucket.netPaise).toBe(-50);
    expect(aggregateByBucket([], 'day')).toEqual([]);
  });

  it('splits daily buckets across midnight', () => {
    const buckets = aggregateByBucket(
      [
        txn({ timestamp: new Date(2026, 0, 1, 23, 59, 59).getTime() }),
        txn({ timestamp: new Date(2026, 0, 2, 0, 0, 0).getTime() }),
      ],
      'day'
    );
    expect(buckets.map((b) => b.key)).toEqual(['2026-01-01', '2026-01-02']);
  });
});

describe('totalsByGroup', () => {
  it('sums debits per group, largest first, ignoring credits', () => {
    expect(totalsByGroup(sample.slice(0, 6))).toEqual([
      { groupId: 'rent', totalPaise: 500_000, count: 1 },
      { groupId: 'food', totalPaise: 40_000, count: 2 },
      { groupId: UNTAGGED_GROUP_KEY, totalPaise: 10_000, count: 2 },
    ]);
  });
});
