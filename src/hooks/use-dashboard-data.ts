/**
 * Cache-backed hooks for the Dashboard screen.
 *
 * Replaces the temporary src/hooks/use-dashboard-data.ts stopgap.
 * All reads go through the cache; the DB is only hit on a cache miss
 * (typically the first load after startup, then served from memory).
 *
 * Key hooks:
 *   useActiveCycle()       → Cycle | null
 *   useCycleAggregation()  → CycleAggregation
 *   useGroups()            → Group[]
 *   useDashboardData()     → DashboardState  (all-in-one convenience)
 */

import { useCallback, useState, useEffect, useMemo } from 'react';

import type { Cycle, Group, Transaction } from '@/db/types';
import type { CycleAggregation } from '@/domain/aggregate';

import { KEYS, keyTxns, keyAggregates } from '@/cache/keys';
import { getCacheServices } from '@/cache/cache-services';
import { useCacheSubscription } from '@/cache/hooks';

// ---------------------------------------------------------------------------
// Primitive load-state type (mirrors the old stopgap shape)
// ---------------------------------------------------------------------------

export interface DashboardData {
  cycle: Cycle;
  aggregation: CycleAggregation;
  /** Opening balance + income - expenses, in paise. */
  balancePaise: number;
  groups: Group[];
  transactions: Transaction[];
}

export type DashboardState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error' }
  | { status: 'ready'; data: DashboardData };

// ---------------------------------------------------------------------------
// Key sets (defined outside components so they are stable references)
// ---------------------------------------------------------------------------

const ACTIVE_CYCLE_KEYS = [KEYS.CYCLE_ACTIVE];
const GROUPS_KEYS = [KEYS.GROUPS];
const DASHBOARD_KEYS = [KEYS.CYCLE_ACTIVE, KEYS.GROUPS, '*'];

// ---------------------------------------------------------------------------
// useActiveCycle
// ---------------------------------------------------------------------------

export function useActiveCycle():
  | { status: 'loading' }
  | { status: 'ready'; cycle: Cycle | null }
  | { status: 'error' } {
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'ready'; cycle: Cycle | null } | { status: 'error' }
  >({ status: 'loading' });
  const tick = useCacheSubscription(ACTIVE_CYCLE_KEYS);

  useEffect(() => {
    let cancelled = false;
    getCacheServices()
      .cycles.getActive()
      .then((cycle) => { if (!cancelled) setState({ status: 'ready', cycle }); })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [tick]);

  return state;
}

// ---------------------------------------------------------------------------
// useCycleAggregation
// ---------------------------------------------------------------------------

export function useCycleAggregation(
  cycleId: string | null
):
  | { status: 'loading' }
  | { status: 'ready'; aggregation: CycleAggregation }
  | { status: 'error' } {
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'ready'; aggregation: CycleAggregation }
    | { status: 'error' }
  >({ status: 'loading' });

  const keys = useMemo(
    () => (cycleId ? [keyAggregates(cycleId), keyTxns(cycleId)] : []),
    [cycleId]
  );
  const tick = useCacheSubscription(keys);

  useEffect(() => {
    if (!cycleId) return;
    let cancelled = false;
    getCacheServices()
      .transactions.getAggregation(cycleId)
      .then((aggregation) => { if (!cancelled) setState({ status: 'ready', aggregation }); })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [cycleId, tick]);

  return state;
}

// ---------------------------------------------------------------------------
// useGroups
// ---------------------------------------------------------------------------

export function useGroups():
  | { status: 'loading' }
  | { status: 'ready'; groups: Group[] }
  | { status: 'error' } {
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'ready'; groups: Group[] }
    | { status: 'error' }
  >({ status: 'loading' });

  const tick = useCacheSubscription(GROUPS_KEYS);

  useEffect(() => {
    let cancelled = false;
    getCacheServices()
      .groups.getAll()
      .then((groups) => { if (!cancelled) setState({ status: 'ready', groups }); })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [tick]);

  return state;
}

// ---------------------------------------------------------------------------
// useDashboardData — convenience hook that composes the above
// ---------------------------------------------------------------------------

export function useDashboardData(): DashboardState {
  const [state, setState] = useState<DashboardState>({ status: 'loading' });
  const tick = useCacheSubscription(DASHBOARD_KEYS);

  const load = useCallback(() => {
    let cancelled = false;
    const svc = getCacheServices();
    svc.cycles
      .getActive()
      .then((cycle) => {
        if (cancelled) return Promise.resolve();
        if (!cycle) {
          setState({ status: 'empty' });
          return Promise.resolve();
        }
        return Promise.all([
          svc.transactions.getAggregation(cycle.id),
          svc.groups.getAll(),
          svc.transactions.getByCycle(cycle.id),
        ]).then(([aggregation, groups, transactions]) => {
          if (cancelled) return;
          const balancePaise =
            cycle.openingBalance + aggregation.incomePaise - aggregation.expensePaise;
          setState({ status: 'ready', data: { cycle, aggregation, balancePaise, groups, transactions } });
        });
      })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    return load();
  }, [load, tick]);

  return state;
}
