import type { Cycle, NewCycle, Transaction } from '@/db/types';

export type CycleBounds = Pick<Cycle, 'id' | 'startDate' | 'endDate'>;

/**
 * Finds the cycle containing `timestamp`. A cycle covers `[startDate, endDate)`:
 * the start is inclusive (the salary credit that opens a cycle belongs to it) and
 * the end is exclusive (it is the start of the next cycle). An active cycle
 * (`endDate === null`) is open-ended. Returns null for timestamps before the
 * earliest cycle or in a gap between cycles.
 */
export function findCycleForTimestamp<T extends CycleBounds>(
  cycles: readonly T[],
  timestamp: number
): T | null {
  let match: T | null = null;
  for (const cycle of cycles) {
    if (timestamp < cycle.startDate) continue;
    if (cycle.endDate !== null && timestamp >= cycle.endDate) continue;
    // If bad data makes cycles overlap, prefer the one that started latest.
    if (match === null || cycle.startDate > match.startDate) match = cycle;
  }
  return match;
}

export interface CycleAssignment {
  transactionId: string;
  /** Cycle the transaction should belong to, or null if none contains it. */
  cycleId: string | null;
}

/**
 * Computes the cycle for each transaction. Returns only the assignments that
 * differ from the transaction's current `cycleId`, so callers can write the minimum.
 */
export function assignTransactionsToCycles(
  transactions: readonly Pick<Transaction, 'id' | 'timestamp' | 'cycleId'>[],
  cycles: readonly CycleBounds[]
): CycleAssignment[] {
  const changes: CycleAssignment[] = [];
  for (const txn of transactions) {
    const cycleId = findCycleForTimestamp(cycles, txn.timestamp)?.id ?? null;
    if (cycleId !== txn.cycleId) changes.push({ transactionId: txn.id, cycleId });
  }
  return changes;
}

export type OpenCycleResult =
  | {
      kind: 'opened';
      /** The previous active cycle, now closed at the salary timestamp. Null if there was none. */
      closedCycle: Cycle | null;
      newCycle: NewCycle;
    }
  | {
      kind: 'rejected';
      reason: 'salary_not_after_active_cycle_start';
    };

export interface OpenCycleInput {
  /** The confirmed salary credit. Becomes the first transaction of the new cycle. */
  salary: Pick<Transaction, 'timestamp' | 'amount' | 'balanceAfter'>;
  /** The currently active cycle, if any. */
  activeCycle: Cycle | null;
  /**
   * Opening balance (paise) for the new cycle. Normally the previous cycle's closing
   * balance. If omitted it is derived from the salary credit's `balanceAfter - amount`,
   * otherwise 0.
   */
  openingBalance?: number;
  /** Clock used for `status`-independent bookkeeping fields. Defaults to Date.now(). */
  now?: number;
}

/**
 * Plans the cycle change when a salary credit is confirmed. Pure: it returns the
 * closed previous cycle and the new cycle to persist, and writes nothing.
 *
 * Rejects a salary that is not strictly after the active cycle's start. That makes a
 * repeated or late sync of the same credit a no-op instead of closing a cycle twice
 * or creating a zero-length one (back-to-back salary).
 */
export function planCycleOnSalary(input: OpenCycleInput): OpenCycleResult {
  const { salary, activeCycle } = input;
  const now = input.now ?? Date.now();

  if (activeCycle !== null && salary.timestamp <= activeCycle.startDate) {
    return { kind: 'rejected', reason: 'salary_not_after_active_cycle_start' };
  }

  const openingBalance =
    input.openingBalance ??
    (salary.balanceAfter !== null ? salary.balanceAfter - salary.amount : 0);

  const closedCycle: Cycle | null =
    activeCycle === null
      ? null
      : { ...activeCycle, endDate: salary.timestamp, status: 'closed', updatedAt: now };

  const newCycle: NewCycle = {
    startDate: salary.timestamp,
    endDate: null,
    salaryAmount: salary.amount,
    openingBalance,
    status: 'active',
  };

  return { kind: 'opened', closedCycle, newCycle };
}
