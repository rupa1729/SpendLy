/**
 * Tests for CacheStore: hit, miss, in-flight dedup, invalidate, clear.
 */

import { CacheStore } from '../store';

describe('CacheStore', () => {
  let store: CacheStore;

  beforeEach(() => {
    store = new CacheStore();
  });

  it('returns loaded value on first get (miss)', async () => {
    const loader = jest.fn().mockResolvedValue('hello');
    const result = await store.get('k1', loader);
    expect(result).toBe('hello');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('returns cached value on second get without calling loader (hit)', async () => {
    const loader = jest.fn().mockResolvedValue('world');
    await store.get('k2', loader);
    await store.get('k2', loader);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent in-flight calls', async () => {
    let resolveLoader!: (v: string) => void;
    const loader = jest.fn().mockReturnValue(new Promise<string>((r) => { resolveLoader = r; }));

    const p1 = store.get('k3', loader);
    const p2 = store.get('k3', loader);
    resolveLoader('value');
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1).toBe('value');
    expect(r2).toBe('value');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('invalidates an exact key so the next get calls the loader again', async () => {
    const loader = jest.fn().mockResolvedValue(42);
    await store.get('k4', loader);
    store.invalidate('k4');
    await store.get('k4', loader);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('invalidates by prefix', async () => {
    const loader = jest.fn().mockResolvedValue(1);
    await store.get('prefix:a', loader);
    await store.get('prefix:b', loader);
    await store.get('other:c', loader);
    store.invalidate('prefix:');
    expect(store.has('prefix:a')).toBe(false);
    expect(store.has('prefix:b')).toBe(false);
    expect(store.has('other:c')).toBe(true);
  });

  it('clear drops all entries', async () => {
    const loader = jest.fn().mockResolvedValue(99);
    await store.get('x', loader);
    store.clear();
    expect(store.size).toBe(0);
  });

  it('set stores a value directly (no loader)', () => {
    store.set('direct', 'stored');
    expect(store.peek('direct')).toBe('stored');
  });

  it('peek returns undefined for a missing key without loading', () => {
    expect(store.peek('missing')).toBeUndefined();
  });

  it('propagates loader errors and does not cache them', async () => {
    const loader = jest.fn().mockRejectedValue(new Error('DB error'));
    await expect(store.get('err', loader)).rejects.toThrow('DB error');
    // Second call should try the loader again (not cached)
    loader.mockResolvedValue('recovered');
    const result = await store.get('err', loader);
    expect(result).toBe('recovered');
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
