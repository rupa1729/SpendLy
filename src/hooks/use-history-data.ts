/**
 * Cache-backed hooks for the History screen (sub-task 7).
 *
 * useHistory()   → CycleSummary[]  (cached, immutable closed summaries)
 */

import { useState, useEffect } from 'react';

import type { CycleSummary } from '@/db/types';
import { KEYS } from '@/cache/keys';
import { getCacheServices } from '@/cache/cache-services';
import { useCacheSubscription } from '@/cache/hooks';

export type HistoryState =
  | { status: 'loading' }
  | { status: 'ready'; summaries: CycleSummary[] }
  | { status: 'error' };

const HISTORY_KEYS = [KEYS.SUMMARIES, '*'];

export function useHistory(): HistoryState {
  const [state, setState] = useState<HistoryState>({ status: 'loading' });
  const tick = useCacheSubscription(HISTORY_KEYS);

  useEffect(() => {
    let cancelled = false;
    getCacheServices()
      .summaries.getSummaries()
      .then((summaries) => { if (!cancelled) setState({ status: 'ready', summaries }); })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [tick]);

  return state;
}
