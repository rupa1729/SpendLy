import {
  calculateDelayImpact,
  cycleBudget,
  monthsLeft,
  planGoal,
  planGoals,
  remainingToSave,
  totalMonthlySetAside,
  type GoalInput,
  type GoalPlan,
} from '../goals';

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day).getTime();

const goal = (over: Partial<GoalInput> = {}): GoalInput => ({
  id: 'g1',
  name: 'Wayanad trip',
  targetAmount: 1_200_000,
  targetDate: d(2026, 5, 15),
  savedAmount: 0,
  isCompleted: false,
  ...over,
});

describe('monthsLeft', () => {
  const now = d(2026, 1, 15);

  it('counts whole months', () => {
    expect(monthsLeft(now, d(2026, 4, 15))).toBe(3);
    expect(monthsLeft(now, d(2027, 1, 15))).toBe(12);
  });

  it('rounds a partial month up', () => {
    expect(monthsLeft(now, d(2026, 4, 16))).toBe(4);
    expect(monthsLeft(now, d(2026, 1, 16))).toBe(1);
    expect(monthsLeft(now, d(2026, 2, 1))).toBe(1);
  });

  it('is 0 for today, the past, and exactly now', () => {
    expect(monthsLeft(now, now)).toBe(0);
    expect(monthsLeft(now, d(2025, 12, 1))).toBe(0);
  });

  it('handles month-end clamping (31 Jan -> 28 Feb)', () => {
    expect(monthsLeft(d(2026, 1, 31), d(2026, 2, 28))).toBe(1);
    expect(monthsLeft(d(2026, 1, 31), d(2026, 3, 1))).toBe(2);
  });

  it('crosses year boundaries', () => {
    expect(monthsLeft(d(2026, 11, 20), d(2027, 2, 20))).toBe(3);
  });
});

describe('planGoal', () => {
  const now = d(2026, 1, 15);

  it('splits the remainder over the months left', () => {
    const plan = planGoal(goal({ targetDate: d(2026, 5, 15), savedAmount: 0 }), now);
    expect(plan).toMatchObject({ monthsLeft: 4, monthlySetAsidePaise: 300_000, status: 'on_track' });
  });

  it('subtracts what is already saved', () => {
    const plan = planGoal(goal({ savedAmount: 600_000 }), now);
    expect(plan.remainingPaise).toBe(600_000);
    expect(plan.monthlySetAsidePaise).toBe(150_000);
  });

  it('rounds up so the goal is never under-funded', () => {
    const plan = planGoal(goal({ targetAmount: 1_000_001, targetDate: d(2026, 4, 15) }), now);
    expect(plan.monthsLeft).toBe(3);
    expect(plan.monthlySetAsidePaise).toBe(333_334);
  });

  it('is completed (no set-aside) when saved >= target, even if over-saved', () => {
    const plan = planGoal(goal({ savedAmount: 2_000_000 }), now);
    expect(plan.status).toBe('completed');
    expect(plan.monthlySetAsidePaise).toBe(0);
    expect(plan.remainingPaise).toBe(0);
  });

  it('respects the isCompleted flag', () => {
    expect(planGoal(goal({ isCompleted: true }), now).monthlySetAsidePaise).toBe(0);
  });

  it('is overdue and asks for the whole remainder when the date has passed', () => {
    const plan = planGoal(goal({ targetDate: d(2026, 1, 1), savedAmount: 200_000 }), now);
    expect(plan).toMatchObject({ status: 'overdue', monthsLeft: 0, monthlySetAsidePaise: 1_000_000 });
  });

  it('handles a zero target', () => {
    expect(planGoal(goal({ targetAmount: 0 }), now).status).toBe('completed');
  });
});

describe('remainingToSave / totals / cycleBudget', () => {
  it('floors remaining at 0', () => {
    expect(remainingToSave({ targetAmount: 100, savedAmount: 250 })).toBe(0);
  });

  it('sums set-asides across goals', () => {
    const now = d(2026, 1, 15);
    const plans = planGoals(
      [goal(), goal({ id: 'g2', targetAmount: 600_000, targetDate: d(2026, 4, 15) })],
      now
    );
    expect(totalMonthlySetAside(plans)).toBe(300_000 + 200_000);
    expect(totalMonthlySetAside([])).toBe(0);
  });

  it('computes budget = income - set-asides - spent', () => {
    expect(cycleBudget({ incomePaise: 8_000_000, setAsidePaise: 500_000, spentPaise: 2_000_000 })).toBe(5_500_000);
  });

  it('goes negative when overspent and works with no goals', () => {
    expect(cycleBudget({ incomePaise: 1000, setAsidePaise: 0, spentPaise: 1500 })).toBe(-500);
    expect(cycleBudget({ incomePaise: 0, setAsidePaise: 0, spentPaise: 0 })).toBe(0);
  });
});

const plan = (goalId: string, monthlySetAsidePaise: number): GoalPlan => ({
  goalId,
  name: goalId,
  remainingPaise: monthlySetAsidePaise * 3,
  monthsLeft: 3,
  monthlySetAsidePaise,
  status: 'on_track',
});

describe('calculateDelayImpact', () => {
  it('has no delay when the spend fits in the free budget', () => {
    const result = calculateDelayImpact(1_000_000, 400_000, [plan('a', 300_000)]);
    expect(result.budgetAfterPaise).toBe(600_000);
    expect(result.eatenFromSetAsidesPaise).toBe(0);
    expect(result.delays).toEqual([]);
  });

  it('has no delay when the spend exactly empties the budget', () => {
    expect(calculateDelayImpact(500_000, 500_000, [plan('a', 300_000)]).delays).toEqual([]);
  });

  it('delays a single goal by the shortfall over its monthly set-aside', () => {
    const result = calculateDelayImpact(0, 300_000, [plan('a', 300_000)]);
    expect(result.delays).toEqual([
      { goalId: 'a', name: 'a', shortfallPaise: 300_000, delayMonths: 1, delayDays: 30 },
    ]);
  });

  it('uses the free budget first, then eats set-asides proportionally', () => {
    // 100k free, spend 150k -> 50k beyond budget, split 300k:100k = 37.5k : 12.5k
    const result = calculateDelayImpact(100_000, 150_000, [plan('big', 300_000), plan('small', 100_000)]);
    expect(result.eatenFromSetAsidesPaise).toBe(50_000);
    expect(result.delays.map((x) => [x.goalId, x.shortfallPaise])).toEqual([
      ['big', 37_500],
      ['small', 12_500],
    ]);
  });

  it('caps the impact at the total set-asides', () => {
    const result = calculateDelayImpact(0, 10_000_000, [plan('a', 300_000), plan('b', 100_000)]);
    expect(result.eatenFromSetAsidesPaise).toBe(400_000);
    expect(result.delays.map((x) => x.delayMonths)).toEqual([1, 1]);
  });

  it('only counts the new spend when the budget is already negative', () => {
    const plans = [plan('a', 300_000)];
    expect(calculateDelayImpact(-100_000, 50_000, plans).eatenFromSetAsidesPaise).toBe(50_000);
    // Set-asides already fully eaten: nothing more to delay.
    const exhausted = calculateDelayImpact(-300_000, 50_000, plans);
    expect(exhausted.eatenFromSetAsidesPaise).toBe(0);
    expect(exhausted.delays).toEqual([]);
  });

  it('splits with largest remainder so shares sum exactly', () => {
    const plans = [plan('a', 1), plan('b', 1), plan('c', 1)];
    const result = calculateDelayImpact(0, 2, plans);
    expect(result.delays.reduce((sum, x) => sum + x.shortfallPaise, 0)).toBe(2);
  });

  it('ignores completed goals and handles no goals or no set-asides', () => {
    expect(calculateDelayImpact(0, 1000, []).delays).toEqual([]);
    expect(calculateDelayImpact(0, 1000, [plan('done', 0)]).delays).toEqual([]);
    const result = calculateDelayImpact(0, 100, [plan('done', 0), plan('a', 100)]);
    expect(result.delays.map((x) => x.goalId)).toEqual(['a']);
  });

  it('treats a negative or zero spend as no spend', () => {
    const result = calculateDelayImpact(100, -50, [plan('a', 100)]);
    expect(result.spendPaise).toBe(0);
    expect(result.delays).toEqual([]);
  });
});
