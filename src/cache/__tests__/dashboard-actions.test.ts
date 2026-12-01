import type { Group, NewGroup, NewRule, NewTransaction, Rule, Transaction } from '@/db/types';

import {
  addManualTransaction,
  createTag,
  quickTagTransaction,
  saveTransactionEdit,
  updateTag,
  type DashboardServices,
} from '../dashboard-actions';

function makeTxn(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 't1',
    amount: 10000,
    type: 'debit',
    merchant: 'Kirana Store',
    groupId: null,
    source: 'sms',
    sourceRef: null,
    bankId: null,
    timestamp: 1000,
    cycleId: 'c1',
    rawHash: 'h1',
    balanceAfter: null,
    status: 'needs_review',
    notes: null,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

function makeServices(initial: { txns?: Transaction[]; rules?: Rule[]; groups?: Group[] } = {}) {
  const txns = initial.txns ?? [];
  const rules = initial.rules ?? [];
  const groups = initial.groups ?? [];
  const calls = {
    update: [] as { id: string; updates: Record<string, unknown> }[],
    insert: [] as NewTransaction[],
    ruleCreate: [] as NewRule[],
    ruleUpdate: [] as { id: string; groupId?: string }[],
    groupCreate: [] as NewGroup[],
    groupUpdate: [] as { id: string; updates: Record<string, unknown> }[],
  };
  const svc = {
    transactions: {
      getByCycle: async () => txns,
      insert: async (input: NewTransaction) => {
        calls.insert.push(input);
        return { data: {} as Transaction, invalidation: {} as never };
      },
      update: async (id: string, updates: Record<string, unknown>) => {
        calls.update.push({ id, updates });
        return { data: {} as Transaction, invalidation: {} as never };
      },
    },
    rules: {
      getRules: async () => rules,
      create: async (input: NewRule) => {
        calls.ruleCreate.push(input);
        return { data: {} as Rule, invalidation: {} as never };
      },
      update: async (id: string, updates: { groupId?: string }) => {
        calls.ruleUpdate.push({ id, ...updates });
        return { data: {} as Rule, invalidation: {} as never };
      },
    },
    groups: {
      getAll: async () => groups,
      create: async (input: NewGroup) => {
        calls.groupCreate.push(input);
        return { data: { ...input, id: 'new', createdAt: 0 } as Group, invalidation: {} as never };
      },
      update: async (id: string, updates: Record<string, unknown>) => {
        calls.groupUpdate.push({ id, updates });
        return { data: { id, ...updates } as Group, invalidation: {} as never };
      },
    },
  } as unknown as DashboardServices;
  return { svc, calls };
}

const baseEdit = {
  amountText: '150.50',
  merchant: ' Kirana  Store ',
  groupId: 'g-food',
  notes: ' milk ',
  applyToMerchant: false,
};

describe('saveTransactionEdit', () => {
  it('writes normalised values in paise and clears needs_review', async () => {
    const { svc, calls } = makeServices();
    const r = await saveTransactionEdit(svc, makeTxn(), baseEdit);
    expect(r.ok).toBe(true);
    expect(calls.update).toHaveLength(1);
    expect(calls.update[0].updates).toMatchObject({
      amount: 15050,
      merchant: 'Kirana Store',
      groupId: 'g-food',
      notes: 'milk',
      cycleId: 'c1',
      status: 'parsed',
    });
    expect(calls.ruleCreate).toHaveLength(0);
  });

  it('does not write when the amount is not positive or merchant is empty', async () => {
    const { svc, calls } = makeServices();
    const r = await saveTransactionEdit(svc, makeTxn(), { ...baseEdit, amountText: '0', merchant: ' ' });
    expect(r.ok).toBe(false);
    expect(calls.update).toHaveLength(0);
    expect(calls.ruleCreate).toHaveLength(0);
  });

  it('creates an exact rule and retro-tags only untagged same-merchant rows', async () => {
    const { svc, calls } = makeServices({
      txns: [
        makeTxn({ id: 't1' }),
        makeTxn({ id: 't2', merchant: 'kirana store' }),
        makeTxn({ id: 't3', merchant: 'Kirana Store', groupId: 'g-bills' }),
        makeTxn({ id: 't4', merchant: 'Other' }),
      ],
    });
    const r = await saveTransactionEdit(svc, makeTxn(), { ...baseEdit, applyToMerchant: true });
    expect(r).toEqual({ ok: true, retagged: 1 });
    expect(calls.ruleCreate).toEqual([
      { pattern: 'kirana store', groupId: 'g-food', matchType: 'exact', priority: 20 },
    ]);
    expect(calls.update.map((c) => c.id)).toEqual(['t1', 't2']);
    expect(calls.update[1].updates).toMatchObject({ groupId: 'g-food', cycleId: 'c1' });
  });

  it('re-points an existing exact rule instead of creating a duplicate', async () => {
    const { svc, calls } = makeServices({
      rules: [
        { id: 'r1', pattern: 'kirana store', groupId: 'g-bills', matchType: 'exact', priority: 20, createdAt: 0 },
      ],
    });
    await saveTransactionEdit(svc, makeTxn(), { ...baseEdit, applyToMerchant: true });
    expect(calls.ruleCreate).toHaveLength(0);
    expect(calls.ruleUpdate).toEqual([{ id: 'r1', groupId: 'g-food' }]);
  });

  it('skips the rule when no group is chosen', async () => {
    const { svc, calls } = makeServices();
    await saveTransactionEdit(svc, makeTxn(), { ...baseEdit, groupId: null, applyToMerchant: true });
    expect(calls.ruleCreate).toHaveLength(0);
  });

  it('returns a generic error when the write fails', async () => {
    const { svc } = makeServices();
    svc.transactions.update = async () => {
      throw new Error('SQLITE internals');
    };
    const r = await saveTransactionEdit(svc, makeTxn(), baseEdit);
    expect(r).toEqual({ ok: false, errors: { general: 'Could not save. Please try again.' } });
  });
});

describe('quickTagTransaction', () => {
  it('tags one transaction without a rule by default', async () => {
    const { svc, calls } = makeServices();
    const r = await quickTagTransaction(svc, makeTxn(), 'g-food', false);
    expect(r.ok).toBe(true);
    expect(calls.update).toHaveLength(1);
    expect(calls.ruleCreate).toHaveLength(0);
  });
  it('creates a rule when asked', async () => {
    const { svc, calls } = makeServices();
    await quickTagTransaction(svc, makeTxn(), 'g-food', true);
    expect(calls.ruleCreate).toHaveLength(1);
  });
  it('rejects a missing group', async () => {
    const { svc, calls } = makeServices();
    const r = await quickTagTransaction(svc, makeTxn(), '', false);
    expect(r.ok).toBe(false);
    expect(calls.update).toHaveLength(0);
  });
});

describe('addManualTransaction', () => {
  const input = {
    type: 'debit' as const,
    amountText: '99',
    merchant: ' Chai ',
    groupId: null,
    notes: '',
    cycleId: 'c1',
    timestamp: 5000,
  };
  it('inserts a manual transaction in paise', async () => {
    const { svc, calls } = makeServices();
    const r = await addManualTransaction(svc, input);
    expect(r.ok).toBe(true);
    expect(calls.insert[0]).toMatchObject({
      amount: 9900,
      type: 'debit',
      merchant: 'Chai',
      source: 'manual',
      cycleId: 'c1',
      timestamp: 5000,
      status: 'parsed',
      notes: null,
    });
    expect(calls.insert[0].rawHash).toMatch(/^manual-/);
  });
  it('does not insert invalid input', async () => {
    const { svc, calls } = makeServices();
    expect((await addManualTransaction(svc, { ...input, amountText: '-1' })).ok).toBe(false);
    expect((await addManualTransaction(svc, { ...input, merchant: '' })).ok).toBe(false);
    expect(calls.insert).toHaveLength(0);
  });
});

describe('tags', () => {
  const groups: Group[] = [
    { id: 'g1', name: 'Food', color: '#F97316', icon: null, isDefault: true, createdAt: 0 },
  ];
  it('creates a tag', async () => {
    const { svc, calls } = makeServices({ groups });
    const r = await createTag(svc, ' Pets ', '#14B8A6');
    expect(r.ok).toBe(true);
    expect(calls.groupCreate[0]).toMatchObject({ name: 'Pets', color: '#14B8A6', isDefault: false });
  });
  it('rejects duplicate names and bad colors without writing', async () => {
    const { svc, calls } = makeServices({ groups });
    expect((await createTag(svc, 'food', '#14B8A6')).ok).toBe(false);
    expect((await createTag(svc, 'Pets', 'teal')).ok).toBe(false);
    expect(calls.groupCreate).toHaveLength(0);
  });
  it('renames and recolors a tag, allowing its own name', async () => {
    const { svc, calls } = makeServices({ groups });
    const r = await updateTag(svc, 'g1', 'Food', '#EC4899');
    expect(r.ok).toBe(true);
    expect(calls.groupUpdate[0]).toEqual({ id: 'g1', updates: { name: 'Food', color: '#EC4899' } });
  });
});
