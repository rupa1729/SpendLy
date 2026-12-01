import type { Transaction } from '@/db/types';

import {
  countByFilter,
  cycleProgress,
  filterTransactions,
  findRetroTagTargets,
  paiseToInputText,
  parseRupeesToPaise,
  validateTagName,
  validateTransactionDraft,
} from '../dashboard';

function txn(overrides: Partial<Transaction>): Transaction {
  return {
    id: 't1',
    amount: 10000,
    type: 'debit',
    merchant: 'Swiggy',
    groupId: 'g-food',
    source: 'sms',
    sourceRef: null,
    bankId: null,
    timestamp: 1000,
    cycleId: 'c1',
    rawHash: 'h',
    balanceAfter: null,
    status: 'parsed',
    notes: null,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

const sample: Transaction[] = [
  txn({ id: 'a', timestamp: 1, type: 'credit', groupId: 'g-salary' }),
  txn({ id: 'b', timestamp: 3, groupId: null }),
  txn({ id: 'c', timestamp: 2, groupId: '', status: 'needs_review' }),
  txn({ id: 'd', timestamp: 4 }),
];

describe('filterTransactions', () => {
  it('returns all newest first', () => {
    expect(filterTransactions(sample, 'all').map((t) => t.id)).toEqual(['d', 'b', 'c', 'a']);
  });
  it('filters credit and debit', () => {
    expect(filterTransactions(sample, 'credit').map((t) => t.id)).toEqual(['a']);
    expect(filterTransactions(sample, 'debit')).toHaveLength(3);
  });
  it('treats null and empty group as untagged', () => {
    expect(filterTransactions(sample, 'untagged').map((t) => t.id)).toEqual(['b', 'c']);
  });
  it('filters needs review', () => {
    expect(filterTransactions(sample, 'needs_review').map((t) => t.id)).toEqual(['c']);
  });
  it('does not mutate its input', () => {
    const copy = [...sample];
    filterTransactions(sample, 'all');
    expect(sample).toEqual(copy);
  });
});

describe('countByFilter', () => {
  it('counts each filter', () => {
    expect(countByFilter(sample)).toEqual({
      all: 4,
      credit: 1,
      debit: 3,
      untagged: 2,
      needs_review: 1,
    });
  });
});

describe('parseRupeesToPaise', () => {
  it('parses whole and decimal amounts', () => {
    expect(parseRupeesToPaise('250')).toBe(25000);
    expect(parseRupeesToPaise('250.5')).toBe(25050);
    expect(parseRupeesToPaise('₹1,250.05')).toBe(125005);
  });
  it('avoids float error', () => {
    expect(parseRupeesToPaise('0.29')).toBe(29);
    expect(parseRupeesToPaise('1.15')).toBe(115);
  });
  it('rejects zero, negatives, junk and 3 decimals', () => {
    for (const bad of ['', '0', '0.00', '-5', 'abc', '1.234', '1e3', '12.', '.5']) {
      expect(parseRupeesToPaise(bad)).toBeNull();
    }
  });
});

describe('paiseToInputText', () => {
  it('round-trips with parseRupeesToPaise', () => {
    for (const p of [100, 25000, 25050, 5, 99]) {
      expect(parseRupeesToPaise(paiseToInputText(p))).toBe(p);
    }
    expect(paiseToInputText(25000)).toBe('250');
    expect(paiseToInputText(25050)).toBe('250.50');
  });
});

describe('validateTransactionDraft', () => {
  it('accepts valid input and normalises the merchant', () => {
    expect(validateTransactionDraft({ amountText: '99.5', merchant: '  Chai   Point ' })).toEqual({
      ok: true,
      amountPaise: 9950,
      merchant: 'Chai Point',
    });
  });
  it('reports both errors', () => {
    const r = validateTransactionDraft({ amountText: '0', merchant: '   ' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['amount', 'merchant']);
  });
  it('rejects an over-long merchant', () => {
    const r = validateTransactionDraft({ amountText: '5', merchant: 'x'.repeat(81) });
    expect(r.ok).toBe(false);
  });
});

describe('validateTagName', () => {
  const groups = [
    { id: '1', name: 'Food' },
    { id: '2', name: 'Travel' },
  ];
  it('requires a non-empty name', () => {
    expect(validateTagName('  ', groups)).not.toBeNull();
  });
  it('rejects case-insensitive duplicates', () => {
    expect(validateTagName('food', groups)).not.toBeNull();
  });
  it('allows keeping the same name when editing that tag', () => {
    expect(validateTagName('Food', groups, '1')).toBeNull();
    expect(validateTagName('Travel', groups, '1')).not.toBeNull();
  });
  it('accepts a new name', () => {
    expect(validateTagName('Pets', groups)).toBeNull();
  });
});

describe('findRetroTagTargets', () => {
  it('returns untagged same-merchant transactions, excluding the edited one', () => {
    const list = [
      txn({ id: 'x', merchant: 'Kirana  Store', groupId: null }),
      txn({ id: 'y', merchant: 'kirana store', groupId: '' }),
      txn({ id: 'z', merchant: 'Kirana Store', groupId: 'g-food' }),
      txn({ id: 'w', merchant: 'Other', groupId: null }),
    ];
    expect(findRetroTagTargets(list, 'KIRANA STORE', 'x').map((t) => t.id)).toEqual(['y']);
  });
});

describe('cycleProgress', () => {
  it('ends on the last working day of the start month', () => {
    // Start Mon 2 Nov 2026; Nov 30 2026 is a Monday.
    const start = new Date(2026, 10, 2).getTime();
    const now = new Date(2026, 10, 16).getTime();
    const p = cycleProgress(start, now);
    expect(new Date(p.expectedEnd).getDate()).toBe(30);
    expect(p.totalDays).toBe(28);
    expect(p.elapsedDays).toBe(14);
    expect(p.daysLeft).toBe(14);
    expect(p.fraction).toBeCloseTo(0.5);
  });
  it('rolls to next month when the cycle starts on the last working day', () => {
    // Start Mon 30 Nov 2026 (last working day). Next: Dec 31 2026 (Thursday).
    const start = new Date(2026, 10, 30).getTime();
    const p = cycleProgress(start, start);
    expect(new Date(p.expectedEnd).getMonth()).toBe(11);
    expect(new Date(p.expectedEnd).getDate()).toBe(31);
    expect(p.elapsedDays).toBe(0);
  });
  it('uses Friday when month end is a weekend', () => {
    // Oct 31 2026 is a Saturday, so the last working day is Fri 30 Oct.
    const start = new Date(2026, 9, 5).getTime();
    expect(new Date(cycleProgress(start, start).expectedEnd).getDate()).toBe(30);
  });
  it('caps progress at 100 percent and never goes negative', () => {
    const start = new Date(2026, 10, 2).getTime();
    expect(cycleProgress(start, new Date(2027, 2, 1).getTime())).toMatchObject({
      fraction: 1,
      daysLeft: 0,
    });
    expect(cycleProgress(start, start - 86_400_000).elapsedDays).toBe(0);
  });
});
