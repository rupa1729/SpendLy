/**
 * Tests for LRUCache: hit, miss, eviction, prefix invalidation, clear.
 */

import { LRUCache } from '../lru';

describe('LRUCache', () => {
  it('stores and retrieves values', () => {
    const lru = new LRUCache<number>(3);
    lru.set('a', 1);
    expect(lru.get('a')).toBe(1);
  });

  it('returns undefined for missing keys', () => {
    const lru = new LRUCache<number>(3);
    expect(lru.get('missing')).toBeUndefined();
  });

  it('evicts the least recently used entry when full', () => {
    const lru = new LRUCache<number>(3);
    lru.set('a', 1);
    lru.set('b', 2);
    lru.set('c', 3);
    // Access 'a' so it becomes recently used
    lru.get('a');
    // Adding 'd' should evict 'b' (oldest un-accessed)
    lru.set('d', 4);
    expect(lru.has('b')).toBe(false);
    expect(lru.has('a')).toBe(true);
    expect(lru.has('c')).toBe(true);
    expect(lru.has('d')).toBe(true);
  });

  it('evicts the first inserted entry when nothing accessed (FIFO among equal)', () => {
    const lru = new LRUCache<number>(2);
    lru.set('x', 10);
    lru.set('y', 20);
    lru.set('z', 30); // should evict 'x'
    expect(lru.has('x')).toBe(false);
    expect(lru.has('y')).toBe(true);
    expect(lru.has('z')).toBe(true);
  });

  it('invalidateByPrefix removes matching keys only', () => {
    const lru = new LRUCache<string>(10);
    lru.set('report:c1:month', 'v1');
    lru.set('report:c1:week', 'v2');
    lru.set('report:c2:month', 'v3');
    lru.invalidateByPrefix('report:c1:');
    expect(lru.has('report:c1:month')).toBe(false);
    expect(lru.has('report:c1:week')).toBe(false);
    expect(lru.has('report:c2:month')).toBe(true);
  });

  it('clear drops all entries', () => {
    const lru = new LRUCache<number>(5);
    lru.set('a', 1);
    lru.set('b', 2);
    lru.clear();
    expect(lru.size).toBe(0);
  });

  it('throws for maxSize < 1', () => {
    expect(() => new LRUCache(0)).toThrow();
  });

  it('overwrites existing key without evicting', () => {
    const lru = new LRUCache<number>(2);
    lru.set('a', 1);
    lru.set('b', 2);
    lru.set('a', 99); // overwrite, not new
    expect(lru.size).toBe(2);
    expect(lru.get('a')).toBe(99);
  });
});
