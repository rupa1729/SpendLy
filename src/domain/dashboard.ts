/**
 * Pure helpers for the Dashboard: list filters, cycle progress, input validation
 * and merchant-rule matching. No React, SQLite or native imports. Amounts are integer paise.
 */

import type { Group, Transaction } from '@/db/types';

import { calendarDaysBetween, lastWorkingDayOfMonth } from './working-day';

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

export type TransactionFilter = 'all' | 'credit' | 'debit' | 'untagged' | 'needs_review';

export const TRANSACTION_FILTERS: readonly { key: TransactionFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'credit', label: 'Credit' },
  { key: 'debit', label: 'Debit' },
  { key: 'untagged', label: 'Untagged' },
  { key: 'needs_review', label: 'Needs review' },
];

export function isUntaggedTransaction(txn: Pick<Transaction, 'groupId'>): boolean {
  return txn.groupId === null || txn.groupId === '';
}

function matchesFilter(txn: Transaction, filter: TransactionFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'credit':
      return txn.type === 'credit';
    case 'debit':
      return txn.type === 'debit';
    case 'untagged':
      return isUntaggedTransaction(txn);
    case 'needs_review':
      return txn.status === 'needs_review';
  }
}

/** Newest first. Returns a new array. */
export function sortNewestFirst(txns: readonly Transaction[]): Transaction[] {
  return [...txns].sort((a, b) => b.timestamp - a.timestamp);
}

/** Filters and sorts newest first. */
export function filterTransactions(
  txns: readonly Transaction[],
  filter: TransactionFilter
): Transaction[] {
  return sortNewestFirst(txns.filter((t) => matchesFilter(t, filter)));
}

export function countByFilter(txns: readonly Transaction[]): Record<TransactionFilter, number> {
  const counts: Record<TransactionFilter, number> = {
    all: txns.length,
    credit: 0,
    debit: 0,
    untagged: 0,
    needs_review: 0,
  };
  for (const t of txns) {
    if (t.type === 'credit') counts.credit += 1;
    else counts.debit += 1;
    if (isUntaggedTransaction(t)) counts.untagged += 1;
    if (t.status === 'needs_review') counts.needs_review += 1;
  }
  return counts;
}

// ---------------------------------------------------------------------------
// Cycle progress
// ---------------------------------------------------------------------------

export interface CycleProgress {
  /** Expected next salary date (last working day of the month), unix millis. */
  expectedEnd: number;
  totalDays: number;
  /** Whole calendar days since the cycle started, capped at `totalDays`. */
  elapsedDays: number;
  daysLeft: number;
  /** 0 to 1. */
  fraction: number;
}

/**
 * Progress through a salary cycle. A cycle ends at the next salary credit, which is
 * expected on the last working day of the month. If the cycle started on or after this
 * month's last working day, the expected end is next month's.
 */
export function cycleProgress(startDate: number, now: number): CycleProgress {
  const start = new Date(startDate);
  let end = lastWorkingDayOfMonth(start.getFullYear(), start.getMonth());
  if (calendarDaysBetween(start, end) <= 0) {
    end = lastWorkingDayOfMonth(start.getFullYear(), start.getMonth() + 1);
  }
  const totalDays = Math.max(1, calendarDaysBetween(start, end));
  const elapsedDays = Math.min(totalDays, Math.max(0, calendarDaysBetween(start, new Date(now))));
  return {
    expectedEnd: end.getTime(),
    totalDays,
    elapsedDays,
    daysLeft: totalDays - elapsedDays,
    fraction: elapsedDays / totalDays,
  };
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

/**
 * Parses a rupee string such as "1,250.50" or "₹90" into integer paise.
 * Returns null for anything that is not a positive amount with at most two decimals.
 */
export function parseRupeesToPaise(text: string): number | null {
  const cleaned = text.replace(/[₹,\s]/g, '');
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return paise > 0 ? paise : null;
}

/** Integer paise to an editable rupee string: 25000 -> "250", 25050 -> "250.50". */
export function paiseToInputText(paise: number): string {
  const whole = Math.floor(paise / 100);
  const frac = paise % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}

/** Trims and collapses internal whitespace. */
export function normalizeMerchant(merchant: string): string {
  return merchant.trim().replace(/\s+/g, ' ');
}

export const MAX_MERCHANT_LENGTH = 80;
export const MAX_NOTES_LENGTH = 300;
export const MAX_TAG_NAME_LENGTH = 24;

export type DraftErrors = { amount?: string; merchant?: string };

export type DraftValidation =
  | { ok: true; amountPaise: number; merchant: string }
  | { ok: false; errors: DraftErrors };

/** Validates the amount (> 0) and merchant (non-empty) of a transaction form. */
export function validateTransactionDraft(input: {
  amountText: string;
  merchant: string;
}): DraftValidation {
  const errors: DraftErrors = {};
  const amountPaise = parseRupeesToPaise(input.amountText);
  if (amountPaise === null) errors.amount = 'Enter an amount greater than 0 (up to 2 decimals).';
  const merchant = normalizeMerchant(input.merchant);
  if (merchant.length === 0) errors.merchant = 'Merchant is required.';
  else if (merchant.length > MAX_MERCHANT_LENGTH) {
    errors.merchant = `Merchant must be ${MAX_MERCHANT_LENGTH} characters or fewer.`;
  }
  if (amountPaise === null || errors.merchant) return { ok: false, errors };
  return { ok: true, amountPaise, merchant };
}

/** Returns an error message, or null when the tag name is valid and unique (case-insensitive). */
export function validateTagName(
  name: string,
  groups: readonly Pick<Group, 'id' | 'name'>[],
  editingId?: string
): string | null {
  const clean = normalizeMerchant(name);
  if (clean.length === 0) return 'Tag name is required.';
  if (clean.length > MAX_TAG_NAME_LENGTH) {
    return `Tag name must be ${MAX_TAG_NAME_LENGTH} characters or fewer.`;
  }
  const taken = groups.some((g) => g.id !== editingId && g.name.toLowerCase() === clean.toLowerCase());
  return taken ? 'A tag with this name already exists.' : null;
}

export function isHexColor(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value);
}

// ---------------------------------------------------------------------------
// Merchant rules
// ---------------------------------------------------------------------------

/** Case-insensitive, whitespace-normalised key used for exact merchant rules. */
export function merchantKey(merchant: string): string {
  return normalizeMerchant(merchant).toLowerCase();
}

/**
 * Untagged transactions from the same merchant, which an "apply to all from this
 * merchant" rule should retro-tag. The transaction being edited is excluded.
 */
export function findRetroTagTargets(
  txns: readonly Transaction[],
  merchant: string,
  excludeId: string
): Transaction[] {
  const key = merchantKey(merchant);
  return txns.filter(
    (t) => t.id !== excludeId && isUntaggedTransaction(t) && merchantKey(t.merchant) === key
  );
}
