/**
 * Pure report logic for the Reports screen: calendar and cycle ranges, per-range
 * aggregation (raw transactions of the active cycle plus closed `cycle_summaries`),
 * tag rows with percentages and colors, drill-down selection and cycle budget status.
 *
 * No React, SQLite or native imports. Amounts are integer paise, dates are unix millis in
 * the device's local time zone.
 *
 * Data reality this module encodes:
 *   - Raw transactions only exist for the ACTIVE cycle. Closed cycles are evicted at
 *     rollup and only survive as `cycle_summaries` (totals and per-tag totals).
 *   - A calendar range can span cycles. A closed cycle is included only when it lies fully
 *     inside the range, because a summary cannot be split by date. Overlapping cycles that
 *     are not fully inside are reported in `skippedCycles`, never guessed.
 */

import type { Cycle, CycleSummary, Group, Transaction } from '@/db/types';

import { UNTAGGED_GROUP_KEY, bucketStart } from './aggregate';
import { allocatePercentages, assignChartColors } from './chart-math';
import { cycleBudget } from './goals';

// ---------------------------------------------------------------------------
// Ranges
// ---------------------------------------------------------------------------

export type PeriodGranularity = 'day' | 'week' | 'month' | 'year';

export const PERIODS: readonly { key: PeriodGranularity; label: string }[] = [
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
  { key: 'year', label: 'Yearly' },
];

export type ReportRange =
  | { scope: 'calendar'; granularity: PeriodGranularity; start: number }
  | { scope: 'cycle'; cycleId: string };

/** Stable key for a range. Used as the report cache key suffix. */
export function rangeKey(range: ReportRange): string {
  return range.scope === 'calendar'
    ? `cal:${range.granularity}:${range.start}`
    : `cycle:${range.cycleId}`;
}

/** Start of the calendar period containing `timestamp` (weeks start on Monday). */
export function periodStart(timestamp: number, granularity: PeriodGranularity): number {
  return bucketStart(timestamp, granularity);
}

/** Start of the period `delta` periods away from `start` (negative = earlier). */
export function shiftPeriod(start: number, granularity: PeriodGranularity, delta: number): number {
  const d = new Date(start);
  const y = d.getFullYear();
  const m = d.getMonth();
  const day = d.getDate();
  switch (granularity) {
    case 'day':
      return new Date(y, m, day + delta).getTime();
    case 'week':
      return new Date(y, m, day + 7 * delta).getTime();
    case 'month':
      return new Date(y, m + delta, 1).getTime();
    case 'year':
      return new Date(y + delta, 0, 1).getTime();
  }
}

/** Exclusive end of the period that starts at `start`. */
export function periodEnd(start: number, granularity: PeriodGranularity): number {
  return shiftPeriod(start, granularity, 1);
}

/** The next period can be opened only when it has already started. */
export function canGoNext(start: number, granularity: PeriodGranularity, now: number): boolean {
  return shiftPeriod(start, granularity, 1) <= now;
}

const fmtFull = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const fmtDayMonth = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const fmtDayMonthYear = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const fmtMonthYear = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });
const fmtWeekday = new Intl.DateTimeFormat('en-IN', { weekday: 'short' });
const fmtMonthShort = new Intl.DateTimeFormat('en-IN', { month: 'short' });

export function formatPeriodLabel(start: number, granularity: PeriodGranularity): string {
  switch (granularity) {
    case 'day':
      return fmtFull.format(start);
    case 'week':
      return `${fmtDayMonth.format(start)} – ${fmtDayMonthYear.format(periodEnd(start, 'week') - 1)}`;
    case 'month':
      return fmtMonthYear.format(start);
    case 'year':
      return String(new Date(start).getFullYear());
  }
}

export interface ResolvedRange {
  scope: 'calendar' | 'cycle';
  granularity: PeriodGranularity | 'cycle';
  /** Inclusive start, unix millis. */
  start: number;
  /** Exclusive end. For the active cycle this is `now`. */
  end: number;
  label: string;
  cycleId?: string;
  /** True for the active cycle viewed in cycle scope. */
  isActiveCycle: boolean;
}

export interface RangeContext {
  activeCycle: Cycle | null;
  summaries: readonly CycleSummary[];
  now: number;
}

function formatCycleLabel(start: number, endExclusive: number, active: boolean): string {
  const last = Math.max(start, endExclusive - 1);
  const label = `${fmtDayMonth.format(start)} – ${fmtDayMonthYear.format(last)}`;
  return active ? `${label} (current)` : label;
}

/** Turns a range request into concrete bounds, or null when a cycle no longer exists. */
export function resolveRange(range: ReportRange, ctx: RangeContext): ResolvedRange | null {
  if (range.scope === 'calendar') {
    const end = periodEnd(range.start, range.granularity);
    return {
      scope: 'calendar',
      granularity: range.granularity,
      start: range.start,
      end,
      label: formatPeriodLabel(range.start, range.granularity),
      isActiveCycle: false,
    };
  }

  const { activeCycle, summaries, now } = ctx;
  if (activeCycle && activeCycle.id === range.cycleId) {
    const end = Math.max(now, activeCycle.startDate + 1);
    return {
      scope: 'cycle',
      granularity: 'cycle',
      start: activeCycle.startDate,
      end,
      label: formatCycleLabel(activeCycle.startDate, end, true),
      cycleId: activeCycle.id,
      isActiveCycle: true,
    };
  }
  const summary = summaries.find((s) => s.cycleId === range.cycleId);
  if (!summary) return null;
  return {
    scope: 'cycle',
    granularity: 'cycle',
    start: summary.startDate,
    end: summary.endDate,
    label: formatCycleLabel(summary.startDate, summary.endDate, false),
    cycleId: summary.cycleId,
    isActiveCycle: false,
  };
}

/**
 * A range is "open" when its data can still change: it reaches into the active cycle,
 * whose raw transactions are editable. Everything before the active cycle's start is
 * backed only by immutable summaries.
 */
export function isOpenRange(range: Pick<ResolvedRange, 'end'>, activeCycle: Cycle | null): boolean {
  return activeCycle !== null && range.end > activeCycle.startDate;
}

export interface ReportCycleChoice {
  cycleId: string;
  startDate: number;
  endDate: number | null;
  isActive: boolean;
}

/** Cycles that can be opened in cycle scope, newest first: the active cycle, then summaries. */
export function listReportCycles(
  activeCycle: Cycle | null,
  summaries: readonly CycleSummary[]
): ReportCycleChoice[] {
  const closed = [...summaries]
    .filter((s) => s.cycleId !== activeCycle?.id)
    .sort((a, b) => b.startDate - a.startDate)
    .map((s) => ({
      cycleId: s.cycleId,
      startDate: s.startDate,
      endDate: s.endDate,
      isActive: false,
    }));
  return activeCycle
    ? [{ cycleId: activeCycle.id, startDate: activeCycle.startDate, endDate: null, isActive: true }, ...closed]
    : closed;
}

// ---------------------------------------------------------------------------
// Report building
// ---------------------------------------------------------------------------

export interface ReportBucket {
  key: string;
  start: number;
  /** Exclusive. */
  end: number;
  /** Short axis label such as "Mon", "12", "6p" or "Nov". */
  label: string;
  /** Spoken label such as "Monday 3 Nov". */
  longLabel: string;
  expensePaise: number;
  incomePaise: number;
  groupTotals: Record<string, number>;
  transactionCount: number;
  /** True when closed-cycle summary totals contribute to this bucket. */
  fromSummary: boolean;
}

export interface ReportCycleRef {
  cycleId: string;
  startDate: number;
  endDate: number;
}

export interface PeriodReport {
  rangeKey: string;
  range: ResolvedRange;
  /** Whether the data can still change (see `isOpenRange`). */
  isOpen: boolean;
  incomePaise: number;
  expensePaise: number;
  transactionCount: number;
  /** Debit totals by group id; `UNTAGGED_GROUP_KEY` for untagged. */
  groupTotals: Record<string, number>;
  buckets: ReportBucket[];
  /** Raw transactions inside the range (active cycle only), newest first. */
  transactions: Transaction[];
  /** Closed cycles whose summary totals are included. */
  summaryCycles: ReportCycleRef[];
  /** Closed cycles that overlap the range but are not fully inside, so are left out. */
  skippedCycles: ReportCycleRef[];
}

type BucketUnit = 'hour' | 'day' | 'month';

function unitStart(timestamp: number, unit: BucketUnit): number {
  const d = new Date(timestamp);
  switch (unit) {
    case 'hour':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()).getTime();
    case 'day':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    case 'month':
      return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  }
}

function nextUnit(start: number, unit: BucketUnit): number {
  const d = new Date(start);
  switch (unit) {
    case 'hour':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
    case 'day':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    case 'month':
      return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  }
}

function hourLabel(hour: number): string {
  if (hour === 0) return '12a';
  if (hour < 12) return `${hour}a`;
  if (hour === 12) return '12p';
  return `${hour - 12}p`;
}

function emptyBucket(start: number, end: number, label: string, longLabel: string): ReportBucket {
  return {
    key: String(start),
    start,
    end,
    label,
    longLabel,
    expensePaise: 0,
    incomePaise: 0,
    groupTotals: {},
    transactionCount: 0,
    fromSummary: false,
  };
}

const MAX_BUCKETS = 3700;

function unitBuckets(start: number, end: number, unit: BucketUnit, calendarGranularity?: PeriodGranularity) {
  const buckets: ReportBucket[] = [];
  let cursor = start;
  while (cursor < end && buckets.length < MAX_BUCKETS) {
    const next = nextUnit(cursor, unit);
    const d = new Date(cursor);
    let label: string;
    let longLabel: string;
    if (unit === 'hour') {
      label = hourLabel(d.getHours());
      longLabel = `${hourLabel(d.getHours())} to ${hourLabel((d.getHours() + 1) % 24)}`;
    } else if (unit === 'month') {
      label = fmtMonthShort.format(cursor);
      longLabel = fmtMonthYear.format(cursor);
    } else {
      // Weekly view shows weekday names; longer ranges show the day of the month.
      label = calendarGranularity === 'week' ? fmtWeekday.format(cursor) : String(d.getDate());
      longLabel = fmtFull.format(cursor);
    }
    buckets.push(emptyBucket(cursor, next, label, longLabel));
    cursor = next;
  }
  return buckets;
}

function bucketUnitFor(range: ResolvedRange): BucketUnit {
  if (range.granularity === 'day') return 'hour';
  if (range.granularity === 'year') return 'month';
  return 'day';
}

function addDebit(target: Record<string, number>, key: string, amount: number): void {
  target[key] = (target[key] ?? 0) + amount;
}

function groupKeyOf(txn: Pick<Transaction, 'groupId'>): string {
  return txn.groupId === null || txn.groupId === '' ? UNTAGGED_GROUP_KEY : txn.groupId;
}

export interface BuildReportInput {
  range: ResolvedRange;
  /** Raw transactions of the ACTIVE cycle (all of them; filtering happens here). */
  transactions: readonly Transaction[];
  activeCycle: Cycle | null;
  summaries: readonly CycleSummary[];
}

export function buildPeriodReport(input: BuildReportInput): PeriodReport {
  const { range, activeCycle, summaries } = input;
  const key = range.scope === 'cycle' ? `cycle:${range.cycleId}` : `cal:${range.granularity}:${range.start}`;

  // 1. Raw transactions that belong to this range.
  let raw: Transaction[] = [];
  if (activeCycle) {
    if (range.scope === 'cycle') {
      raw = range.isActiveCycle ? input.transactions.filter((t) => t.cycleId === activeCycle.id) : [];
    } else {
      raw = input.transactions.filter(
        (t) => t.cycleId === activeCycle.id && t.timestamp >= range.start && t.timestamp < range.end
      );
    }
  }
  raw = [...raw].sort((a, b) => b.timestamp - a.timestamp);

  // 2. Closed cycles: included only when exact, otherwise skipped and reported.
  const included: CycleSummary[] = [];
  const skipped: ReportCycleRef[] = [];
  if (range.scope === 'cycle') {
    if (!range.isActiveCycle) {
      const own = summaries.find((s) => s.cycleId === range.cycleId);
      if (own) included.push(own);
    }
  } else {
    for (const s of summaries) {
      if (s.cycleId === activeCycle?.id) continue;
      const overlaps = s.startDate < range.end && s.endDate > range.start;
      if (!overlaps) continue;
      if (s.startDate >= range.start && s.endDate <= range.end) included.push(s);
      else skipped.push({ cycleId: s.cycleId, startDate: s.startDate, endDate: s.endDate });
    }
  }

  // 3. Buckets.
  let buckets: ReportBucket[];
  if (range.scope === 'cycle' && !range.isActiveCycle) {
    buckets = [
      emptyBucket(
        range.start,
        range.end,
        fmtDayMonth.format(range.start),
        `Cycle ${range.label}`
      ),
    ];
  } else if (range.scope === 'cycle') {
    const lastTxn = raw.length > 0 ? raw[0].timestamp : range.start;
    buckets = unitBuckets(unitStart(range.start, 'day'), Math.max(range.end, lastTxn + 1), 'day');
  } else {
    buckets = unitBuckets(range.start, range.end, bucketUnitFor(range), range.granularity as PeriodGranularity);
  }
  const unit: BucketUnit = bucketUnitFor(range);
  const byStart = new Map(buckets.map((b) => [b.start, b]));
  const findBucket = (timestamp: number): ReportBucket | undefined => {
    if (range.scope === 'cycle') {
      return range.isActiveCycle ? byStart.get(unitStart(timestamp, 'day')) : buckets[0];
    }
    return byStart.get(unitStart(timestamp, unit));
  };

  // 4. Fill.
  const groupTotals: Record<string, number> = {};
  let incomePaise = 0;
  let expensePaise = 0;
  let transactionCount = 0;

  for (const txn of raw) {
    transactionCount += 1;
    const bucket = findBucket(txn.timestamp);
    if (bucket) bucket.transactionCount += 1;
    if (txn.type === 'credit') {
      incomePaise += txn.amount;
      if (bucket) bucket.incomePaise += txn.amount;
    } else {
      const k = groupKeyOf(txn);
      expensePaise += txn.amount;
      addDebit(groupTotals, k, txn.amount);
      if (bucket) {
        bucket.expensePaise += txn.amount;
        addDebit(bucket.groupTotals, k, txn.amount);
      }
    }
  }

  for (const s of included) {
    const midpoint = Math.floor((s.startDate + s.endDate) / 2);
    const bucket = findBucket(midpoint);
    const totals = { ...s.groupTotals };
    const tagged = Object.values(totals).reduce((sum, v) => sum + v, 0);
    // Anything the per-tag totals do not account for is untagged spend.
    if (s.expenses > tagged) addDebit(totals, UNTAGGED_GROUP_KEY, s.expenses - tagged);

    transactionCount += s.transactionCount;
    incomePaise += s.income;
    expensePaise += s.expenses;
    for (const [k, v] of Object.entries(totals)) addDebit(groupTotals, k, v);
    if (bucket) {
      bucket.fromSummary = true;
      bucket.transactionCount += s.transactionCount;
      bucket.incomePaise += s.income;
      bucket.expensePaise += s.expenses;
      for (const [k, v] of Object.entries(totals)) addDebit(bucket.groupTotals, k, v);
    }
  }

  return {
    rangeKey: key,
    range,
    isOpen: isOpenRange(range, activeCycle),
    incomePaise,
    expensePaise,
    transactionCount,
    groupTotals,
    buckets,
    transactions: raw,
    summaryCycles: included.map((s) => ({
      cycleId: s.cycleId,
      startDate: s.startDate,
      endDate: s.endDate,
    })),
    skippedCycles: skipped,
  };
}

// ---------------------------------------------------------------------------
// Tag rows (spent by tag)
// ---------------------------------------------------------------------------

export interface TagRow {
  /** Group id, or `UNTAGGED_GROUP_KEY`. */
  id: string;
  name: string;
  color: string;
  totalPaise: number;
  /** Whole percent of total spend; rows add up to exactly 100. */
  percent: number;
}

/**
 * Sorted (largest first) tag rows with names, distinct colors and percentages that add up
 * to 100. A tag keeps its own color unless an earlier tag already uses it.
 */
export function buildTagRows(
  groupTotals: Readonly<Record<string, number>>,
  groups: readonly Pick<Group, 'id' | 'name' | 'color'>[],
  options: { untaggedColor: string; palette: readonly string[] }
): TagRow[] {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const entries = Object.entries(groupTotals)
    .filter(([, total]) => total > 0)
    .map(([id, totalPaise]) => {
      const group = byId.get(id);
      const untagged = id === UNTAGGED_GROUP_KEY;
      return {
        id,
        name: untagged ? 'Untagged' : (group?.name ?? 'Unknown tag'),
        preferred: untagged ? options.untaggedColor : group?.color,
        totalPaise,
      };
    })
    .sort((a, b) => b.totalPaise - a.totalPaise || a.name.localeCompare(b.name));

  const percents = allocatePercentages(entries.map((e) => e.totalPaise));
  const colors = assignChartColors(entries, options.palette);
  return entries.map((e, i) => ({
    id: e.id,
    name: e.name,
    color: colors[e.id],
    totalPaise: e.totalPaise,
    percent: percents[i],
  }));
}

// ---------------------------------------------------------------------------
// Drill-down
// ---------------------------------------------------------------------------

export type ReportSelection =
  | { kind: 'tag'; id: string }
  | { kind: 'bucket'; key: string };

export interface DrillDown {
  /** Total spend of the selection (paise), including closed-cycle totals. */
  totalPaise: number;
  /** Raw debit transactions behind the selection, newest first. */
  transactions: Transaction[];
  /** Part of `totalPaise` that comes from closed-cycle summaries (not listable). */
  summaryPaise: number;
}

/** Debit transactions behind a tapped slice, tag row or bar. */
export function buildDrillDown(report: PeriodReport, selection: ReportSelection): DrillDown {
  let transactions: Transaction[];
  let totalPaise: number;

  if (selection.kind === 'tag') {
    transactions = report.transactions.filter(
      (t) => t.type === 'debit' && groupKeyOf(t) === selection.id
    );
    totalPaise = report.groupTotals[selection.id] ?? 0;
  } else {
    const bucket = report.buckets.find((b) => b.key === selection.key);
    transactions = bucket
      ? report.transactions.filter(
          (t) => t.type === 'debit' && t.timestamp >= bucket.start && t.timestamp < bucket.end
        )
      : [];
    totalPaise = bucket?.expensePaise ?? 0;
    if (bucket && report.range.scope === 'cycle' && report.range.isActiveCycle) {
      // Active-cycle day buckets are exact: nothing comes from summaries.
      totalPaise = bucket.expensePaise;
    }
  }

  const listed = transactions.reduce((sum, t) => sum + t.amount, 0);
  return { totalPaise, transactions, summaryPaise: Math.max(0, totalPaise - listed) };
}

// ---------------------------------------------------------------------------
// Cycle spend status
// ---------------------------------------------------------------------------

export interface CycleSpendStatus {
  incomePaise: number;
  setAsidePaise: number;
  spentPaise: number;
  /** Money available to spend: income minus goal set-asides, never below 0. */
  budgetPaise: number;
  /** `income - setAside - spent`. Negative means overspent. */
  remainingPaise: number;
  overBudget: boolean;
  /** Spent as a share of the budget, 0 to 1 (capped) for a progress bar. */
  usedFraction: number;
  /** Whole percent of the budget used. Not capped, so 130 means 30% over. */
  usedPercent: number;
}

export function cycleSpendStatus(input: {
  incomePaise: number;
  setAsidePaise: number;
  spentPaise: number;
}): CycleSpendStatus {
  const { incomePaise, setAsidePaise, spentPaise } = input;
  const budgetPaise = Math.max(0, incomePaise - setAsidePaise);
  const remainingPaise = cycleBudget({ incomePaise, setAsidePaise, spentPaise });
  const ratio = budgetPaise > 0 ? spentPaise / budgetPaise : spentPaise > 0 ? 1 : 0;
  return {
    incomePaise,
    setAsidePaise,
    spentPaise,
    budgetPaise,
    remainingPaise,
    overBudget: remainingPaise < 0,
    usedFraction: Math.min(1, ratio),
    usedPercent: Math.round(ratio * 100),
  };
}
