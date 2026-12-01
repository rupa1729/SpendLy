import type { Goal } from '@/db/types';

export type GoalInput = Pick<
  Goal,
  'id' | 'name' | 'targetAmount' | 'targetDate' | 'savedAmount' | 'isCompleted'
>;

/** Adds calendar months, clamping the day (31 Jan + 1 month = 28/29 Feb). */
function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const daysInMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, daysInMonth));
  return result;
}

/**
 * Months left until `targetDate`, rounded UP to whole months: a partial month counts
 * as a month because one more salary cycle will still arrive. Returns 0 when the
 * target is now or in the past.
 */
export function monthsLeft(now: number, targetDate: number): number {
  if (targetDate <= now) return 0;
  const from = new Date(now);
  const to = new Date(targetDate);
  const diff = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  let months = Math.max(0, diff - 1);
  while (addMonths(from, months).getTime() < targetDate) months += 1;
  return months;
}

/** Amount still to save (paise), never negative. */
export function remainingToSave(goal: Pick<GoalInput, 'targetAmount' | 'savedAmount'>): number {
  return Math.max(0, goal.targetAmount - goal.savedAmount);
}

export type GoalStatus = 'completed' | 'on_track' | 'overdue';

export interface GoalPlan {
  goalId: string;
  name: string;
  remainingPaise: number;
  monthsLeft: number;
  /** Paise to set aside each remaining month, rounded up. 0 for a completed goal. */
  monthlySetAsidePaise: number;
  status: GoalStatus;
}

/**
 * `monthlySetAside = (target - saved) / monthsLeft`, rounded up to a whole paisa so the
 * goal is never under-funded. A goal past its date with money still missing is
 * `overdue` and asks for the whole remainder now.
 */
export function planGoal(goal: GoalInput, now: number): GoalPlan {
  const remainingPaise = remainingToSave(goal);
  const months = monthsLeft(now, goal.targetDate);

  if (goal.isCompleted || remainingPaise === 0) {
    return {
      goalId: goal.id,
      name: goal.name,
      remainingPaise,
      monthsLeft: months,
      monthlySetAsidePaise: 0,
      status: 'completed',
    };
  }

  if (months === 0) {
    return {
      goalId: goal.id,
      name: goal.name,
      remainingPaise,
      monthsLeft: 0,
      monthlySetAsidePaise: remainingPaise,
      status: 'overdue',
    };
  }

  return {
    goalId: goal.id,
    name: goal.name,
    remainingPaise,
    monthsLeft: months,
    monthlySetAsidePaise: Math.ceil(remainingPaise / months),
    status: 'on_track',
  };
}

export function planGoals(goals: readonly GoalInput[], now: number): GoalPlan[] {
  return goals.map((goal) => planGoal(goal, now));
}

export function totalMonthlySetAside(plans: readonly GoalPlan[]): number {
  return plans.reduce((sum, plan) => sum + plan.monthlySetAsidePaise, 0);
}

export interface CycleBudgetInput {
  /** Income received this cycle (paise), e.g. `CycleAggregates.incomePaise`. */
  incomePaise: number;
  /** Combined monthly set-aside across all goals (paise). */
  setAsidePaise: number;
  /** Spent this cycle (paise), e.g. `CycleAggregates.expensePaise`. */
  spentPaise: number;
}

/** Cycle budget remaining = income - set-asides - spent. Negative means overspent. */
export function cycleBudget({ incomePaise, setAsidePaise, spentPaise }: CycleBudgetInput): number {
  return incomePaise - setAsidePaise - spentPaise;
}

export interface GoalDelay {
  goalId: string;
  name: string;
  /** Part of the spend that comes out of this goal's set-aside (paise). */
  shortfallPaise: number;
  /** Shortfall as a fraction of this goal's monthly set-aside, to 2 decimals. */
  delayMonths: number;
  /** `delayMonths` in days, assuming 30-day months. */
  delayDays: number;
}

export interface DelayImpact {
  spendPaise: number;
  budgetBeforePaise: number;
  budgetAfterPaise: number;
  /** Part of the spend that eats into set-asides rather than free budget (paise). */
  eatenFromSetAsidesPaise: number;
  /** Goals that are pushed back, largest delay first. Empty when the spend fits. */
  delays: GoalDelay[];
}

/**
 * How much a spend pushes each goal back.
 *
 * The free budget (above zero) absorbs the spend first. Anything beyond that comes out
 * of the set-asides, capped at their total, and is shared across goals in proportion to
 * each goal's monthly set-aside (largest remainder, so shares sum exactly). A goal's
 * delay is its shortfall divided by its monthly set-aside, so it is measured in cycles.
 *
 * `budgetBeforePaise` is the budget before this spend, so the spend must not already be
 * included in it.
 */
export function calculateDelayImpact(
  budgetBeforePaise: number,
  spendPaise: number,
  plans: readonly GoalPlan[]
): DelayImpact {
  const spend = Math.max(0, spendPaise);
  const budgetAfterPaise = budgetBeforePaise - spend;
  const deficitBefore = Math.max(0, -budgetBeforePaise);
  const deficitAfter = Math.max(0, -budgetAfterPaise);

  const funded = plans.filter((p) => p.monthlySetAsidePaise > 0);
  const totalSetAside = totalMonthlySetAside(funded);
  // Set-asides already eaten by an existing deficit cannot be eaten twice.
  const eaten = Math.min(deficitAfter, totalSetAside) - Math.min(deficitBefore, totalSetAside);

  const result: DelayImpact = {
    spendPaise: spend,
    budgetBeforePaise,
    budgetAfterPaise,
    eatenFromSetAsidesPaise: Math.max(0, eaten),
    delays: [],
  };
  if (result.eatenFromSetAsidesPaise === 0 || totalSetAside === 0) return result;

  // Proportional shares with largest-remainder rounding.
  const shares = funded.map((plan) => {
    const exact = (result.eatenFromSetAsidesPaise * plan.monthlySetAsidePaise) / totalSetAside;
    return { plan, floor: Math.floor(exact), fraction: exact - Math.floor(exact) };
  });
  let leftover = result.eatenFromSetAsidesPaise - shares.reduce((sum, s) => sum + s.floor, 0);
  [...shares]
    .sort((a, b) => b.fraction - a.fraction)
    .forEach((share) => {
      if (leftover > 0) {
        share.floor += 1;
        leftover -= 1;
      }
    });

  result.delays = shares
    .filter((s) => s.floor > 0)
    .map(({ plan, floor }) => {
      const delayMonths = Math.round((floor / plan.monthlySetAsidePaise) * 100) / 100;
      return {
        goalId: plan.goalId,
        name: plan.name,
        shortfallPaise: floor,
        delayMonths,
        delayDays: Math.round(delayMonths * 30),
      };
    })
    .sort((a, b) => b.shortfallPaise - a.shortfallPaise);

  return result;
}
