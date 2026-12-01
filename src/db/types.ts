/**
 * SpendLy Database Entity Types, Invalidation Payloads, and Currency Helpers.
 *
 * Money Storage Decision:
 * All monetary amounts are stored in SQLite as INTEGER representing PAISE (1 INR = 100 paise).
 * This eliminates floating-point rounding inaccuracies in SQL sums, aggregates, and diffs.
 * Conversions to/from whole or fractional rupees happen at the UI / Money component boundary
 * using `paiseToRupees` and `rupeesToPaise`.
 */

export type TransactionType = 'credit' | 'debit';
export type TransactionSource = 'sms' | 'notification' | 'manual' | 'pasted';
export type TransactionStatus = 'parsed' | 'needs_review';

export interface Transaction {
  id: string;
  amount: number; // in paise (integer)
  type: TransactionType;
  merchant: string;
  groupId: string | null;
  source: TransactionSource;
  sourceRef: string | null;
  bankId: string | null;
  timestamp: number; // unix epoch millis
  cycleId: string | null;
  rawHash: string; // unique dedupe key
  balanceAfter: number | null; // in paise (integer)
  status: TransactionStatus;
  notes: string | null;
  createdAt: number;
  updatedAt: number;
}

export type NewTransaction = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
  createdAt?: number;
  updatedAt?: number;
};

export type UpdateTransactionInput = Partial<
  Omit<Transaction, 'id' | 'rawHash' | 'createdAt' | 'updatedAt'>
>;

export interface Group {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  isDefault: boolean;
  createdAt: number;
}

export type NewGroup = Omit<Group, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: number;
};

export type RuleMatchType = 'exact' | 'contains' | 'regex';

export interface Rule {
  id: string;
  pattern: string;
  groupId: string;
  matchType: RuleMatchType;
  priority: number;
  createdAt: number;
}

export type NewRule = Omit<Rule, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: number;
};

export interface Bank {
  id: string; // e.g. 'sbi' | 'axis'
  name: string;
  enabled: boolean;
  senderIds: string[]; // JSON parsed array
  appPackages: string[]; // JSON parsed array
  updatedAt: number;
}

export type CycleStatus = 'active' | 'closed';

export interface Cycle {
  id: string;
  startDate: number; // unix epoch millis
  endDate: number | null; // unix epoch millis (null if active)
  salaryAmount: number; // in paise
  openingBalance: number; // in paise
  status: CycleStatus;
  createdAt: number;
  updatedAt: number;
}

export type NewCycle = Omit<Cycle, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
  createdAt?: number;
  updatedAt?: number;
};

export interface CycleSummary {
  id: string;
  cycleId: string;
  startDate: number;
  endDate: number;
  salaryAmount: number; // in paise
  openingBalance: number; // in paise
  income: number; // in paise
  expenses: number; // in paise
  savings: number; // in paise
  closingBalance: number; // in paise
  groupTotals: Record<string, number>; // groupId -> amount in paise
  transactionCount: number;
  createdAt: number;
}

export type NewCycleSummary = Omit<CycleSummary, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: number;
};

export interface Goal {
  id: string;
  name: string;
  targetAmount: number; // in paise
  targetDate: number; // unix epoch millis
  savedAmount: number; // in paise
  color: string | null;
  icon: string | null;
  isCompleted: boolean;
  createdAt: number;
  updatedAt: number;
}

export type NewGoal = Omit<Goal, 'id' | 'savedAmount' | 'isCompleted' | 'createdAt' | 'updatedAt'> & {
  id?: string;
  savedAmount?: number;
  isCompleted?: boolean;
  createdAt?: number;
  updatedAt?: number;
};

export type UpdateGoalInput = Partial<
  Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>
>;

export interface GoalContribution {
  id: string;
  goalId: string;
  amount: number; // in paise
  timestamp: number;
  cycleId: string | null;
  notes: string | null;
  createdAt: number;
}

export type NewGoalContribution = Omit<GoalContribution, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: number;
};

export interface Setting {
  key: string;
  value: string;
  updatedAt: number;
}

export interface NudgeLog {
  id: string;
  cycleId: string | null;
  timestamp: number;
  thresholdAmount: number; // in paise
  budgetRemaining: number; // in paise
  message: string;
  goalsAffected: string[]; // goal IDs
  channel: 'notification' | 'in_app';
  createdAt: number;
}

export type NewNudgeLog = Omit<NudgeLog, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: number;
};

/**
 * Invalidation payload emitted on every repository mutation.
 * Sub-task 3 cache consumes this to invalidate exact cache keys without over-purging.
 */
export type InvalidationEntity =
  | 'transaction'
  | 'group'
  | 'rule'
  | 'bank'
  | 'cycle'
  | 'cycle_summary'
  | 'goal'
  | 'goal_contribution'
  | 'setting'
  | 'nudge_log';

export type InvalidationAction =
  | 'insert'
  | 'update'
  | 'delete'
  | 'bulk_insert'
  | 'bulk_delete'
  | 'rollup'
  | 'reset';

export interface InvalidationInfo {
  entity: InvalidationEntity;
  action: InvalidationAction;
  affectedIds: string[];
  cycleId?: string | null;
  groupId?: string | null;
  goalId?: string | null;
  timestamp?: number;
}

export interface RepositoryWriteResult<T> {
  data: T;
  invalidation: InvalidationInfo;
}

export interface GroupTotal {
  groupId: string | null;
  groupName: string | null;
  groupColor: string | null;
  totalPaise: number;
  count: number;
}

export interface CycleAggregates {
  cycleId: string;
  incomePaise: number;
  expensePaise: number;
  savingsPaise: number;
  transactionCount: number;
  untaggedCount: number;
  needsReviewCount: number;
}

// ---------------------------------------------------------------------------
// Currency Conversion Helpers (Paise <-> Rupees)
// ---------------------------------------------------------------------------

/** Converts integer paise to rupees (e.g. 125050 paise -> 1250.50 rupees). */
export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/** Converts rupees to integer paise (e.g. 1250.50 rupees -> 125050 paise). */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

/** Helper to generate random unique string IDs without external dependencies. */
export function generateId(): string {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).substring(2, 9);
  return `${ts}-${rnd}`;
}
