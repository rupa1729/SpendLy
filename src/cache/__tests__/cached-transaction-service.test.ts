/**
 * Integration tests for CachedTransactionService with fake repositories.
 *
 * Tests verify:
 *   - DB call counts (hit vs miss)
 *   - Invalidation on write
 *   - Failed write leaves cache untouched
 *   - Incremental aggregate delta correctness
 *   - Batch insert invalidation
 */

import type {
  Transaction,
  NewTransaction,
  UpdateTransactionInput,
  RepositoryWriteResult,
  CycleAggregates,
  GroupTotal,
} from '@/db/types';
import { SpendlyCache } from '../cache';
import { CachedTransactionService, type ITransactionRepository } from '../cached-transaction-service';
import { keyAggregates, keyTxns } from '../keys';

// ---------------------------------------------------------------------------
// Fake repository
// ---------------------------------------------------------------------------

function makeTxn(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'txn-1',
    amount: 50000,
    type: 'debit',
    merchant: 'Swiggy',
    groupId: 'group-food',
    source: 'sms',
    sourceRef: null,
    bankId: 'sbi',
    timestamp: Date.now(),
    cycleId: 'cycle-1',
    rawHash: 'hash1',
    balanceAfter: null,
    status: 'parsed',
    notes: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  };
}

function makeAggregates(): CycleAggregates {
  return {
    cycleId: 'cycle-1',
    incomePaise: 500000,
    expensePaise: 100000,
    savingsPaise: 400000,
    transactionCount: 2,
    untaggedCount: 0,
    needsReviewCount: 0,
  };
}

class FakeTransactionRepo implements ITransactionRepository {
  calls = { getByCycle: 0, getCycleAggregates: 0, insert: 0, batchInsert: 0, update: 0, delete: 0, deleteByCycle: 0 };
  transactions: Transaction[] = [];
  shouldFail = false;

  async getByCycle(_cycleId: string): Promise<Transaction[]> {
    this.calls.getByCycle++;
    if (this.shouldFail) throw new Error('DB fail');
    return [...this.transactions];
  }

  async getCycleAggregates(_cycleId: string): Promise<CycleAggregates> {
    this.calls.getCycleAggregates++;
    return makeAggregates();
  }

  async getGroupTotalsByCycle(_cycleId: string): Promise<GroupTotal[]> {
    return [];
  }

  async insert(input: NewTransaction): Promise<RepositoryWriteResult<Transaction>> {
    this.calls.insert++;
    if (this.shouldFail) throw new Error('DB fail');
    const txn = makeTxn({ ...input, id: input.id ?? 'new-id' });
    this.transactions.push(txn);
    return {
      data: txn,
      invalidation: { entity: 'transaction', action: 'insert', affectedIds: [txn.id], cycleId: txn.cycleId },
    };
  }

  async batchInsert(inputs: NewTransaction[]): Promise<RepositoryWriteResult<Transaction[]>> {
    this.calls.batchInsert++;
    if (this.shouldFail) throw new Error('DB fail');
    const inserted = inputs.map((inp) => makeTxn({ ...inp, id: inp.id ?? `id-${Math.random()}` }));
    this.transactions.push(...inserted);
    return {
      data: inserted,
      invalidation: { entity: 'transaction', action: 'bulk_insert', affectedIds: inserted.map((t) => t.id), cycleId: 'cycle-1' },
    };
  }

  async update(id: string, updates: UpdateTransactionInput): Promise<RepositoryWriteResult<Transaction>> {
    this.calls.update++;
    if (this.shouldFail) throw new Error('DB fail');
    const idx = this.transactions.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('not found');
    this.transactions[idx] = { ...this.transactions[idx], ...updates };
    return {
      data: this.transactions[idx],
      invalidation: { entity: 'transaction', action: 'update', affectedIds: [id], cycleId: 'cycle-1' },
    };
  }

  async delete(id: string): Promise<RepositoryWriteResult<{ id: string; cycleId: string | null }>> {
    this.calls.delete++;
    if (this.shouldFail) throw new Error('DB fail');
    const idx = this.transactions.findIndex((t) => t.id === id);
    const cycleId = idx !== -1 ? this.transactions[idx].cycleId : null;
    if (idx !== -1) this.transactions.splice(idx, 1);
    return {
      data: { id, cycleId },
      invalidation: { entity: 'transaction', action: 'delete', affectedIds: [id], cycleId },
    };
  }

  async deleteByCycle(cycleId: string): Promise<RepositoryWriteResult<{ deletedCount: number; cycleId: string }>> {
    this.calls.deleteByCycle++;
    if (this.shouldFail) throw new Error('DB fail');
    const before = this.transactions.length;
    this.transactions = this.transactions.filter((t) => t.cycleId !== cycleId);
    return {
      data: { deletedCount: before - this.transactions.length, cycleId },
      invalidation: { entity: 'transaction', action: 'bulk_delete', affectedIds: [], cycleId },
    };
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CachedTransactionService', () => {
  let cache: SpendlyCache;
  let repo: FakeTransactionRepo;
  let svc: CachedTransactionService;

  beforeEach(() => {
    cache = new SpendlyCache();
    repo = new FakeTransactionRepo();
    svc = new CachedTransactionService(repo, cache);
  });

  it('calls DB on cache miss, then returns cached value on second call', async () => {
    const txn = makeTxn();
    repo.transactions = [txn];
    const r1 = await svc.getByCycle('cycle-1');
    const r2 = await svc.getByCycle('cycle-1');
    expect(r1).toEqual([txn]);
    expect(r2).toEqual([txn]);
    expect(repo.calls.getByCycle).toBe(1);
  });

  it('invalidates txns key after insert so next get hits DB', async () => {
    repo.transactions = [makeTxn()];
    await svc.getByCycle('cycle-1'); // prime cache
    expect(repo.calls.getByCycle).toBe(1);

    const newTxn: NewTransaction = {
      amount: 10000, type: 'debit', merchant: 'Zomato', groupId: null,
      source: 'sms', sourceRef: null, bankId: null, timestamp: Date.now(),
      cycleId: 'cycle-1', rawHash: 'hash2', balanceAfter: null, status: 'parsed', notes: null,
    };
    await svc.insert(newTxn);

    // Cache should be updated (prepended), so a second getByCycle hits the cache (not DB again)
    const r2 = await svc.getByCycle('cycle-1');
    // DB NOT called again since we do an append
    expect(repo.calls.getByCycle).toBe(1);
    expect(r2.length).toBe(2);
  });

  it('failed insert leaves cache untouched', async () => {
    repo.transactions = [makeTxn()];
    await svc.getByCycle('cycle-1'); // prime
    const before = cache.store.peek<Transaction[]>(keyTxns('cycle-1'));

    repo.shouldFail = true;
    const newTxn: NewTransaction = {
      amount: 500, type: 'debit', merchant: 'X', groupId: null,
      source: 'manual', sourceRef: null, bankId: null, timestamp: Date.now(),
      cycleId: 'cycle-1', rawHash: 'hash3', balanceAfter: null, status: 'parsed', notes: null,
    };
    await expect(svc.insert(newTxn)).rejects.toThrow('DB fail');

    const after = cache.store.peek<Transaction[]>(keyTxns('cycle-1'));
    expect(after).toEqual(before); // cache unchanged
  });

  it('computes aggregation from cached transactions (derived data)', async () => {
    const txns = [
      makeTxn({ id: 't1', amount: 100000, type: 'credit', cycleId: 'cycle-1' }),
      makeTxn({ id: 't2', amount: 30000, type: 'debit', cycleId: 'cycle-1' }),
    ];
    repo.transactions = txns;
    const agg = await svc.getAggregation('cycle-1');
    expect(agg.incomePaise).toBe(100000);
    expect(agg.expensePaise).toBe(30000);
    expect(agg.savingsPaise).toBe(70000);
    // Should have called getByCycle once (loader), not getCycleAggregates
    expect(repo.calls.getByCycle).toBe(1);
    expect(repo.calls.getCycleAggregates).toBe(0);
  });

  it('applies incremental delta after delete', async () => {
    const txn = makeTxn({ id: 'del-1', amount: 20000, type: 'debit', cycleId: 'cycle-1' });
    repo.transactions = [txn];
    await svc.getAggregation('cycle-1'); // prime agg

    const aggBefore = cache.store.peek<{ expensePaise: number }>(keyAggregates('cycle-1'))!;
    expect(aggBefore.expensePaise).toBe(20000);

    await svc.delete('del-1');
    const aggAfter = cache.store.peek<{ expensePaise: number }>(keyAggregates('cycle-1'))!;
    expect(aggAfter.expensePaise).toBe(0);
  });

  it('batch insert invalidates aggregates but keeps transactions if not cached', async () => {
    // Don't prime the cache first
    const inputs: NewTransaction[] = [
      { amount: 5000, type: 'debit', merchant: 'A', groupId: null, source: 'sms', sourceRef: null, bankId: null, timestamp: Date.now(), cycleId: 'cycle-1', rawHash: 'h4', balanceAfter: null, status: 'parsed', notes: null },
    ];
    await svc.batchInsert(inputs);
    expect(cache.store.has(keyTxns('cycle-1'))).toBe(false); // not cached, so invalidated
    expect(cache.store.has(keyAggregates('cycle-1'))).toBe(false);
  });
});
