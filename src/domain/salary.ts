import type { Transaction } from '@/db/types';

import { calendarDaysBetween, lastWorkingDayOfMonth } from './working-day';

/** Fields of a transaction the salary scorer looks at. Amounts are integer paise. */
export type SalaryCandidate = Pick<Transaction, 'amount' | 'type' | 'timestamp' | 'merchant'> & {
  notes?: string | null;
};

export interface SalaryDetectionContext {
  /** Confirmed previous salary amounts (paise). Strongest amount signal. */
  previousSalaryAmounts?: number[];
  /** Amounts (paise) of recent credits, used when no confirmed salary exists yet. */
  creditHistory?: number[];
  /** Words that suggest salary. Matched on word boundaries, case-insensitive. */
  keywords?: string[];
  /** Employer / payer names the user has seen before (substring, case-insensitive). */
  knownSenders?: string[];
  /** Credits below this (paise) never score on amount. Default ₹10,000. */
  minAmountPaise?: number;
  /** Days around the last working day that still count as "expected". Default 3. */
  windowDays?: number;
  /** Score at or above which the credit is flagged probable. Default 50. */
  probableThreshold?: number;
}

export type SalaryReason =
  | 'amount_matches_previous_salary'
  | 'amount_close_to_previous_salary'
  | 'amount_large_vs_history'
  | 'amount_above_minimum'
  | 'keyword_match'
  | 'known_sender'
  | 'date_near_last_working_day'
  | 'date_within_window';

export interface SalaryDetection {
  /** 0-100. */
  score: number;
  /** True when score >= threshold. Still only a suggestion. */
  probable: boolean;
  /** Always true: a detected salary must be confirmed by the user before a cycle opens. */
  requiresConfirmation: true;
  reasons: SalaryReason[];
}

export const DEFAULT_SALARY_KEYWORDS = ['salary', 'payroll', 'sal', 'wages', 'stipend'];
export const DEFAULT_MIN_SALARY_PAISE = 1_000_000; // ₹10,000
export const DEFAULT_SALARY_WINDOW_DAYS = 3;
export const DEFAULT_PROBABLE_THRESHOLD = 50;

export const SALARY_SCORE_WEIGHTS = {
  amount: 30,
  keyword: 30,
  sender: 20,
  date: 20,
} as const;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => {
    const trimmed = keyword.trim();
    if (!trimmed) return false;
    return new RegExp(`(^|[^a-z0-9])${escapeRegExp(trimmed.toLowerCase())}($|[^a-z0-9])`).test(text);
  });
}

/** Smallest distance (calendar days) to the last working day of the previous, same or next month. */
function distanceToExpectedDate(timestamp: number): number {
  const date = new Date(timestamp);
  let best = Number.POSITIVE_INFINITY;
  for (const offset of [-1, 0, 1]) {
    const expected = lastWorkingDayOfMonth(date.getFullYear(), date.getMonth() + offset);
    best = Math.min(best, Math.abs(calendarDaysBetween(expected, date)));
  }
  return best;
}

/**
 * Scores how likely a credit is the monthly salary. Heuristic only: the result is
 * a "probable" flag and the caller must ask the user to confirm before opening a cycle.
 *
 * Weights: amount 30, keyword 30, known sender 20, date 20 (max 100).
 */
export function scoreSalaryCredit(
  candidate: SalaryCandidate,
  context: SalaryDetectionContext = {}
): SalaryDetection {
  const threshold = context.probableThreshold ?? DEFAULT_PROBABLE_THRESHOLD;
  const reasons: SalaryReason[] = [];
  let score = 0;

  if (candidate.type !== 'credit' || candidate.amount <= 0) {
    return { score: 0, probable: false, requiresConfirmation: true, reasons };
  }

  const minAmount = context.minAmountPaise ?? DEFAULT_MIN_SALARY_PAISE;
  const previous = median(context.previousSalaryAmounts ?? []);
  const history = median(context.creditHistory ?? []);

  // Amount
  if (candidate.amount >= minAmount) {
    if (previous !== null) {
      const deviation = Math.abs(candidate.amount - previous) / previous;
      if (deviation <= 0.2) {
        score += SALARY_SCORE_WEIGHTS.amount;
        reasons.push('amount_matches_previous_salary');
      } else if (deviation <= 0.4) {
        score += SALARY_SCORE_WEIGHTS.amount / 2;
        reasons.push('amount_close_to_previous_salary');
      }
    } else if (history !== null && candidate.amount >= history * 2) {
      score += SALARY_SCORE_WEIGHTS.amount;
      reasons.push('amount_large_vs_history');
    } else {
      score += SALARY_SCORE_WEIGHTS.amount * (2 / 3);
      reasons.push('amount_above_minimum');
    }
  }

  // Keywords in the counterparty text / notes
  const text = `${candidate.merchant} ${candidate.notes ?? ''}`.toLowerCase();
  if (matchesKeyword(text, context.keywords ?? DEFAULT_SALARY_KEYWORDS)) {
    score += SALARY_SCORE_WEIGHTS.keyword;
    reasons.push('keyword_match');
  }

  // Known payer
  const merchant = candidate.merchant.toLowerCase();
  const senders = (context.knownSenders ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (senders.some((sender) => merchant.includes(sender))) {
    score += SALARY_SCORE_WEIGHTS.sender;
    reasons.push('known_sender');
  }

  // Date proximity to the last working day
  const windowDays = context.windowDays ?? DEFAULT_SALARY_WINDOW_DAYS;
  const distance = distanceToExpectedDate(candidate.timestamp);
  if (distance <= 1) {
    score += SALARY_SCORE_WEIGHTS.date;
    reasons.push('date_near_last_working_day');
  } else if (distance <= windowDays) {
    score += SALARY_SCORE_WEIGHTS.date / 2;
    reasons.push('date_within_window');
  }

  score = Math.round(score);
  return { score, probable: score >= threshold, requiresConfirmation: true, reasons };
}
