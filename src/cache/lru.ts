/**
 * LRU (Least Recently Used) wrapper for closed-period report buckets.
 *
 * Closed cycles are immutable, so their report results never expire naturally.
 * The LRU cap ensures memory stays bounded when many historical periods are
 * viewed.  Current-cycle hot data lives in the unbounded `CacheStore` instead.
 *
 * Implementation: a plain Map with insertion-order iteration.  On every get we
 * delete and re-insert the key to move it to the front of the eviction queue.
 */

export class LRUCache<V> {
  private readonly _map: Map<string, V> = new Map();

  constructor(private readonly _maxSize: number) {
    if (_maxSize < 1) throw new Error('LRU maxSize must be >= 1');
  }

  get size(): number {
    return this._map.size;
  }

  has(key: string): boolean {
    return this._map.has(key);
  }

  get(key: string): V | undefined {
    if (!this._map.has(key)) return undefined;
    // Move to most-recently-used position
    const value = this._map.get(key) as V;
    this._map.delete(key);
    this._map.set(key, value);
    return value;
  }

  set(key: string, value: V): void {
    if (this._map.has(key)) {
      this._map.delete(key);
    } else if (this._map.size >= this._maxSize) {
      // Evict oldest (first entry in Map iteration order)
      const oldest = this._map.keys().next().value;
      if (oldest !== undefined) {
        this._map.delete(oldest);
      }
    }
    this._map.set(key, value);
  }

  delete(key: string): void {
    this._map.delete(key);
  }

  /** Remove all entries whose key starts with `prefix`. */
  invalidateByPrefix(prefix: string): void {
    for (const k of [...this._map.keys()]) {
      if (k.startsWith(prefix)) this._map.delete(k);
    }
  }

  clear(): void {
    this._map.clear();
  }

  keys(): string[] {
    return [...this._map.keys()];
  }
}
