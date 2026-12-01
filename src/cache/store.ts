/**
 * CacheStore — plain Map-based generic read-through cache.
 *
 * Key design:
 *   - `get(key, loader)`: read-through with in-flight de-duplication (concurrent
 *     callers for the same key share one DB call).
 *   - `set(key, value)`: put a value directly (used by write-through wrappers
 *     after a successful DB write).
 *   - `invalidate(keyOrPrefix)`: remove an exact key OR all keys that start with a
 *     prefix (use a trailing ':' as prefix separator, e.g. `txns:cycle-1:`).
 *   - `clear()`: drop all entries.
 *
 * Subscribe/notify is handled separately in `./subscriber.ts`.
 * No external dependencies.
 */

export class CacheStore {
  private readonly _map: Map<string, unknown> = new Map();
  /** In-flight loaders: key -> Promise so concurrent misses share one DB call. */
  private readonly _inflight: Map<string, Promise<unknown>> = new Map();

  /** Returns the number of entries currently held. */
  get size(): number {
    return this._map.size;
  }

  /** Returns `true` if the key is present (without loading). */
  has(key: string): boolean {
    return this._map.has(key);
  }

  /**
   * Read-through: returns the cached value for `key`, or calls `loader()` on a miss,
   * stores the result, and returns it.  Concurrent calls for the same key while the
   * loader is running share that one Promise (in-flight de-duplication).
   */
  async get<T>(key: string, loader: () => Promise<T>): Promise<T> {
    if (this._map.has(key)) {
      return this._map.get(key) as T;
    }

    const existing = this._inflight.get(key);
    if (existing) {
      return existing as Promise<T>;
    }

    const promise = loader().then(
      (value) => {
        this._map.set(key, value);
        this._inflight.delete(key);
        return value;
      },
      (err: unknown) => {
        this._inflight.delete(key);
        throw err;
      }
    );
    this._inflight.set(key, promise);
    return promise;
  }

  /**
   * Synchronous read: returns the cached value or `undefined` without loading.
   * Useful for derived-data reads that only run after hydrate.
   */
  peek<T>(key: string): T | undefined {
    return this._map.get(key) as T | undefined;
  }

  /** Store a value directly (skips the loader). Overwrites any existing entry. */
  set<T>(key: string, value: T): void {
    this._inflight.delete(key); // cancel any in-flight for this key
    this._map.set(key, value);
  }

  /**
   * Removes an exact key, or all keys whose string representation starts with
   * `prefix`.  To remove everything under `txns:cycle-abc` pass `'txns:cycle-abc:'`.
   */
  invalidate(keyOrPrefix: string): void {
    if (this._map.has(keyOrPrefix)) {
      this._map.delete(keyOrPrefix);
      this._inflight.delete(keyOrPrefix);
      return;
    }
    // Prefix sweep
    for (const k of this._map.keys()) {
      if (k.startsWith(keyOrPrefix)) {
        this._map.delete(k);
      }
    }
    for (const k of this._inflight.keys()) {
      if (k.startsWith(keyOrPrefix)) {
        this._inflight.delete(k);
      }
    }
  }

  /** Drop every entry and cancel all in-flight loaders. */
  clear(): void {
    this._map.clear();
    this._inflight.clear();
  }

  /** All keys currently stored (snapshot). */
  keys(): string[] {
    return [...this._map.keys()];
  }
}
