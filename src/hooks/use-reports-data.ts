/**
 * Cache-backed hooks for the Reports screen (sub-task 6).
 *
 * useReportBuckets(cycleId, granularity, isClosed)
 *   → BucketTotals[] (from LRU for closed, or recomputed from cached txns for active)
 *
 * useActiveCycleReport(granularity)
 *   → convenience hook that reads the active cycle from cache and returns its buckets
 */

import { useState, useEffect, useMemo } from 'react';

import type { Cycle } from '@/db/types';
import type { BucketGranularity, BucketTotals } from '@/domain/aggregate';
import { KEYS, keyAggregates, keyTxns } from '@/cache/keys';
import { getCacheServices } from '@/cache/cache-services';
import { useCacheSubscription } from '@/cache/hooks';

export type ReportState =
  | { status: 'loading' }
  | { status: 'ready'; buckets: BucketTotals[]; cycle: Cycle | null }
  | { status: 'error' };

const ACTIVE_CYCLE_REPORT_KEYS = [KEYS.CYCLE_ACTIVE, '*'];

/**
 * Returns bucket totals for a given cycle and granularity.
 * Closed cycles are served from the LRU; the active cycle re-reads cached transactions.
 */
export function useReportBuckets(
  cycleId: string | null,
  granularity: BucketGranularity,
  isClosed: boolean
): ReportState {
  const [state, setState] = useState<ReportState>({ status: 'loading' });

  // For the active cycle, re-render when transactions or aggregates change.
  const watchKeys = useMemo(
    () =>
      cycleId && !isClosed
        ? [keyTxns(cycleId), keyAggregates(cycleId)]
        : [KEYS.SUMMARIES, '*'],
    [cycleId, isClosed]
  );
  const tick = useCacheSubscription(watchKeys);

  useEffect(() => {
    if (!cycleId) return;
    let cancelled = false;
    getCacheServices()
      .reports.getBuckets(cycleId, granularity, isClosed)
      .then((buckets) => { if (!cancelled) setState({ status: 'ready', buckets, cycle: null }); })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [cycleId, granularity, isClosed, tick]);

  return state;
}

/**
 * Convenience: returns report buckets for the currently active cycle.
 */
export function useActiveCycleReport(granularity: BucketGranularity): ReportState {
  const [state, setState] = useState<ReportState>({ status: 'loading' });
  const tick = useCacheSubscription(ACTIVE_CYCLE_REPORT_KEYS);

  useEffect(() => {
    let cancelled = false;
    const svc = getCacheServices();
    svc.cycles
      .getActive()
      .then((cycle) => {
        if (cancelled) return;
        if (!cycle) {
          setState({ status: 'ready', buckets: [], cycle: null });
          return;
        }
        svc.reports.getBuckets(cycle.id, granularity, false).then((buckets) => {
          if (!cancelled) setState({ status: 'ready', buckets, cycle });
        });
      })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [granularity, tick]);

  return state;
}
