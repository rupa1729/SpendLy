/**
 * React hook helpers for the cache pub/sub.
 *
 * `useCacheSubscription(keys)` returns a counter that increments on any cache
 * notification for the watched keys.  Use this as a `useEffect` dependency to
 * trigger a reload when the cache changes.
 *
 * The implementation uses `useSyncExternalStore` with a per-call tick counter
 * that increments on notification, so it is safe with concurrent React.
 */

import { useSyncExternalStore, useRef, useMemo } from 'react';

import { getCache } from './cache';

/**
 * Subscribe to `keys` in the cache.  Returns a snapshot integer that
 * increments whenever any of the given keys is notified.  Use as a
 * `useEffect` dependency to trigger data re-loads.
 *
 * Pass a stable array reference (defined outside the component, as a constant,
 * or memoized with `useMemo`) to avoid re-subscribing on every render.
 */
export function useCacheSubscription(keys: readonly string[]): number {
  const tickRef = useRef(0);

  // Build a stable subscribe function that only changes when the keys change.
  const keyString = useMemo(() => keys.join(','), [keys]);

  return useSyncExternalStore(
    useMemo(
      () => (onChange: () => void) => {
        const cache = getCache();
        return cache.subscriber.subscribe(() => {
          tickRef.current += 1;
          onChange();
        }, keys as string[]);
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [keyString]
    ),
    () => tickRef.current,
    () => tickRef.current
  );
}
