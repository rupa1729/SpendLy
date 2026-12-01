/**
 * Tests for CacheSubscriber (pub/sub) and batched notifications.
 */

import { CacheSubscriber } from '../subscriber';

describe('CacheSubscriber', () => {
  it('calls a listener when a watched key is notified', () => {
    const sub = new CacheSubscriber();
    const listener = jest.fn();
    sub.subscribe(listener, ['groups']);
    sub.notify('groups');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does not call a listener for an unrelated key', () => {
    const sub = new CacheSubscriber();
    const listener = jest.fn();
    sub.subscribe(listener, ['rules']);
    sub.notify('groups');
    expect(listener).not.toHaveBeenCalled();
  });

  it('calls a listener with empty key set on any notification', () => {
    const sub = new CacheSubscriber();
    const listener = jest.fn();
    sub.subscribe(listener, []);
    sub.notify('anything');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes cleanly', () => {
    const sub = new CacheSubscriber();
    const listener = jest.fn();
    const unsub = sub.subscribe(listener, ['goals']);
    unsub();
    sub.notify('goals');
    expect(listener).not.toHaveBeenCalled();
  });

  it('batches multiple notifications into one listener call', () => {
    const sub = new CacheSubscriber();
    const listener = jest.fn();
    sub.subscribe(listener, ['txns:c1', 'cycle:c1:aggregates']);

    sub.beginBatch();
    sub.notify('txns:c1');
    sub.notify('cycle:c1:aggregates');
    sub.notify('txns:c1'); // duplicate
    expect(listener).not.toHaveBeenCalled(); // not fired yet
    sub.endBatch();

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('endBatch with no pending notifications fires nothing', () => {
    const sub = new CacheSubscriber();
    const listener = jest.fn();
    sub.subscribe(listener, ['x']);
    sub.beginBatch();
    sub.endBatch();
    expect(listener).not.toHaveBeenCalled();
  });

  it('wildcard key * triggers listeners watching any key', () => {
    const sub = new CacheSubscriber();
    const listener = jest.fn();
    sub.subscribe(listener, ['groups', '*']);
    sub.notify('*');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
