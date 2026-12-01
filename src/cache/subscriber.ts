/**
 * Pub/sub for cache invalidations.
 *
 * Components subscribe to a set of keys.  When any of those keys is notified
 * (invalidated), every subscriber whose watched set intersects the notification
 * is called.  Batching support: `beginBatch()` / `endBatch()` accumulates
 * notifications and flushes them in a single listener pass at `endBatch()`.
 *
 * Compatible with React `useSyncExternalStore` via `subscribe`.
 */

export type Listener = () => void;

export class CacheSubscriber {
  /**
   * Map of listener -> set of keys it watches.
   * An empty set means "watches all".
   */
  private readonly _listeners: Map<Listener, Set<string>> = new Map();

  /** Pending batch keys, or null when not in batch mode. */
  private _batchPending: Set<string> | null = null;

  /**
   * Register `listener` for a set of keys.  Pass an empty array to listen
   * to every notification.  Returns an unsubscribe function.
   */
  subscribe(listener: Listener, keys: string[]): () => void {
    this._listeners.set(listener, new Set(keys));
    return () => {
      this._listeners.delete(listener);
    };
  }

  /**
   * Notify subscribers that `key` has changed.  In batch mode the notification
   * is queued; otherwise it fires immediately.
   */
  notify(key: string): void {
    if (this._batchPending) {
      this._batchPending.add(key);
      return;
    }
    this._fire(new Set([key]));
  }

  /**
   * Begin accumulating notifications.  Call `endBatch()` to flush them all at
   * once so React only re-renders once per sync operation.
   */
  beginBatch(): void {
    this._batchPending = new Set();
  }

  /**
   * Flush all accumulated notifications and fire listeners once.
   */
  endBatch(): void {
    const pending = this._batchPending;
    this._batchPending = null;
    if (pending && pending.size > 0) {
      this._fire(pending);
    }
  }

  private _fire(changed: Set<string>): void {
    for (const [listener, watched] of this._listeners) {
      if (watched.size === 0) {
        listener();
        continue;
      }
      for (const k of changed) {
        if (watched.has(k)) {
          listener();
          break;
        }
      }
    }
  }

  listenerCount(): number {
    return this._listeners.size;
  }
}
