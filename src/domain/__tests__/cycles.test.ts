import type { Cycle } from '@/db/types';

import { assignTransactionsToCycles, findCycleForTimestamp, planCycleOnSalary } from '../cycles';

const cycles = [
  { id: 'c1', startDate: 1000, endDate: 2000 },
  { id: 'c2', startDate: 2000, endDate: 3000 },
  { id: 'c3', startDate: 3000, endDate: null },
];

describe('findCycleForTimestamp', () => {
  it('treats the start as inclusive and the end as exclusive', () => {
    expect(findCycleForTimestamp(cycles, 1000)?.id).toBe('c1');
    expect(findCycleForTimestamp(cycles, 1999)?.id).toBe('c1');
    expect(findCycleForTimestamp(cycles, 2000)?.id).toBe('c2'); // exact boundary -> new cycle
    expect(findCycleForTimestamp(cycles, 3000)?.id).toBe('c3');
  });

  it('keeps the active cycle open-ended', () => {
    expect(findCycleForTimestamp(cycles, 99_999_999)?.id).toBe('c3');
  });

  it('returns null before the first cycle, with no cycles, and in gaps', () => {
    expect(findCycleForTimestamp(cycles, 999)).toBeNull();
    expect(findCycleForTimestamp([], 5)).toBeNull();
    const gapped = [
      { id: 'a', startDate: 0, endDate: 10 },
      { id: 'b', startDate: 20, endDate: null },
    ];
    expect(findCycleForTimestamp(gapped, 15)).toBeNull();
  });

  it('prefers the latest-starting cycle if data overlaps', () => {
    const overlapping = [
      { id: 'old', startDate: 0, endDate: null },
      { id: 'new', startDate: 50, endDate: null },
    ];
    expect(findCycleForTimestamp(overlapping, 60)?.id).toBe('new');
  });
});

describe('assignTransactionsToCycles', () => {
  it('returns only the assignments that change', () => {
    const result = assignTransactionsToCycles(
      [
        { id: 't1', timestamp: 1500, cycleId: 'c1' }, // already right
        { id: 't2', timestamp: 2500, cycleId: null }, // unassigned
        { id: 't3', timestamp: 2000, cycleId: 'c1' }, // boundary, wrong cycle
        { id: 't4', timestamp: 10, cycleId: 'c1' }, // before all cycles
      ],
      cycles
    );
    expect(result).toEqual([
      { transactionId: 't2', cycleId: 'c2' },
      { transactionId: 't3', cycleId: 'c2' },
      { transactionId: 't4', cycleId: null },
    ]);
  });

  it('handles an empty list', () => {
    expect(assignTransactionsToCycles([], cycles)).toEqual([]);
  });
});

const active: Cycle = {
  id: 'c3',
  startDate: 3000,
  endDate: null,
  salaryAmount: 8_000_000,
  openingBalance: 100_000,
  status: 'active',
  createdAt: 1,
  updatedAt: 1,
};

describe('planCycleOnSalary', () => {
  it('closes the active cycle at the salary time and opens a new one', () => {
    const plan = planCycleOnSalary({
      salary: { timestamp: 5000, amount: 8_200_000, balanceAfter: 9_000_000 },
      activeCycle: active,
      openingBalance: 800_000,
      now: 77,
    });
    expect(plan.kind).toBe('opened');
    if (plan.kind !== 'opened') return;
    expect(plan.closedCycle).toEqual({ ...active, endDate: 5000, status: 'closed', updatedAt: 77 });
    expect(plan.newCycle).toEqual({
      startDate: 5000,
      endDate: null,
      salaryAmount: 8_200_000,
      openingBalance: 800_000,
      status: 'active',
    });
    // The new cycle starts exactly at the salary, so the salary belongs to it.
    expect(findCycleForTimestamp([plan.closedCycle!, { ...plan.newCycle, id: 'n' }], 5000)?.id).toBe('n');
  });

  it('works with no active cycle (first ever cycle)', () => {
    const plan = planCycleOnSalary({
      salary: { timestamp: 5000, amount: 8_000_000, balanceAfter: null },
      activeCycle: null,
    });
    expect(plan.kind).toBe('opened');
    if (plan.kind !== 'opened') return;
    expect(plan.closedCycle).toBeNull();
    expect(plan.newCycle.openingBalance).toBe(0);
  });

  it('derives the opening balance from the salary balance when none is given', () => {
    const plan = planCycleOnSalary({
      salary: { timestamp: 5000, amount: 8_000_000, balanceAfter: 8_250_000 },
      activeCycle: null,
    });
    expect(plan.kind === 'opened' && plan.newCycle.openingBalance).toBe(250_000);
  });

  it('rejects a repeated sync of the salary that opened the active cycle', () => {
    const plan = planCycleOnSalary({
      salary: { timestamp: active.startDate, amount: active.salaryAmount, balanceAfter: null },
      activeCycle: active,
    });
    expect(plan).toEqual({ kind: 'rejected', reason: 'salary_not_after_active_cycle_start' });
  });

  it('rejects a late-arriving salary older than the active cycle start', () => {
    const plan = planCycleOnSalary({
      salary: { timestamp: 2500, amount: 1, balanceAfter: null },
      activeCycle: active,
    });
    expect(plan.kind).toBe('rejected');
  });

  it('accepts back-to-back salary one millisecond later', () => {
    const plan = planCycleOnSalary({
      salary: { timestamp: active.startDate + 1, amount: 8_000_000, balanceAfter: null },
      activeCycle: active,
    });
    expect(plan.kind).toBe('opened');
  });
});
