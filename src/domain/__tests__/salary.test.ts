import { scoreSalaryCredit, type SalaryCandidate } from '../salary';

const rs = (rupees: number) => rupees * 100;
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10, 0).getTime();

const credit = (over: Partial<SalaryCandidate> = {}): SalaryCandidate => ({
  amount: rs(80000),
  type: 'credit',
  merchant: 'ACME TECH SALARY',
  timestamp: at(2026, 1, 30), // Friday, last working day of Jan 2026
  ...over,
});

describe('scoreSalaryCredit', () => {
  it('flags a matching amount + keyword + date as probable, and always needs confirmation', () => {
    const result = scoreSalaryCredit(credit(), { previousSalaryAmounts: [rs(80000), rs(78000)] });
    expect(result.score).toBe(80);
    expect(result.probable).toBe(true);
    expect(result.requiresConfirmation).toBe(true);
    expect(result.reasons).toEqual([
      'amount_matches_previous_salary',
      'keyword_match',
      'date_near_last_working_day',
    ]);
  });

  it('gives a perfect score with a known sender as well', () => {
    const result = scoreSalaryCredit(credit(), {
      previousSalaryAmounts: [rs(80000)],
      knownSenders: ['acme tech'],
    });
    expect(result.score).toBe(100);
  });

  it('scores nothing for debits and zero amounts', () => {
    expect(scoreSalaryCredit(credit({ type: 'debit' })).score).toBe(0);
    expect(scoreSalaryCredit(credit({ amount: 0 })).score).toBe(0);
    expect(scoreSalaryCredit(credit({ type: 'debit' })).probable).toBe(false);
  });

  it('does not flag a small mid-month credit from a friend', () => {
    const result = scoreSalaryCredit(
      credit({ amount: rs(500), merchant: 'RAHUL UPI', timestamp: at(2026, 1, 15) })
    );
    expect(result.score).toBe(0);
    expect(result.probable).toBe(false);
  });

  it('does not flag a large mid-month credit with no other signal', () => {
    const result = scoreSalaryCredit(
      credit({ merchant: 'SOMEONE', timestamp: at(2026, 1, 12) })
    );
    expect(result.reasons).toEqual(['amount_above_minimum']);
    expect(result.probable).toBe(false);
  });

  it('matches keywords on word boundaries only', () => {
    expect(scoreSalaryCredit(credit({ merchant: 'NEFT-ACME-SAL' })).reasons).toContain('keyword_match');
    expect(scoreSalaryCredit(credit({ merchant: 'SALAD BAR' })).reasons).not.toContain('keyword_match');
    expect(scoreSalaryCredit(credit({ merchant: 'X', notes: 'Payroll Jan' })).reasons).toContain('keyword_match');
  });

  it('treats a weekend month end as expected on Friday, and the next days as in-window', () => {
    // Jan 31 2026 is a Saturday, expected date is Fri 30 Jan.
    expect(scoreSalaryCredit(credit({ timestamp: at(2026, 1, 31) })).reasons).toContain('date_near_last_working_day');
    expect(scoreSalaryCredit(credit({ timestamp: at(2026, 2, 2) })).reasons).toContain('date_within_window');
    expect(scoreSalaryCredit(credit({ timestamp: at(2026, 2, 5) })).reasons).not.toContain('date_within_window');
  });

  it('uses the nearest month end across a year boundary', () => {
    // 31 Dec 2027 is a Friday; a credit on 2 Jan 2028 is two days after.
    const result = scoreSalaryCredit(credit({ timestamp: at(2028, 1, 2) }));
    expect(result.reasons).toContain('date_within_window');
  });

  it('gives partial credit when the amount is somewhat off the previous salary', () => {
    const result = scoreSalaryCredit(credit({ amount: rs(100000) }), {
      previousSalaryAmounts: [rs(80000)],
    });
    expect(result.reasons).toContain('amount_close_to_previous_salary');
    expect(result.reasons).not.toContain('amount_matches_previous_salary');
  });

  it('ignores the amount signal for a different amount, below the minimum, or far from previous', () => {
    const far = scoreSalaryCredit(credit({ amount: rs(300000) }), { previousSalaryAmounts: [rs(80000)] });
    expect(far.reasons).not.toContain('amount_matches_previous_salary');
    expect(far.reasons).not.toContain('amount_close_to_previous_salary');
    const small = scoreSalaryCredit(credit({ amount: rs(5000) }), { minAmountPaise: rs(10000) });
    expect(small.reasons).not.toContain('amount_above_minimum');
  });

  it('uses credit history when there is no confirmed salary yet', () => {
    const result = scoreSalaryCredit(credit(), { creditHistory: [rs(500), rs(1200), rs(2000)] });
    expect(result.reasons).toContain('amount_large_vs_history');
  });

  it('respects a custom probable threshold', () => {
    const base = credit({ merchant: 'SOMEONE', timestamp: at(2026, 1, 30) });
    expect(scoreSalaryCredit(base).probable).toBe(false); // 20 + 20 = 40
    expect(scoreSalaryCredit(base, { probableThreshold: 40 }).probable).toBe(true);
  });
});
