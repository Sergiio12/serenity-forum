import { DestroyRef } from '@angular/core';
import { EMPTY, Subject, of, throwError } from 'rxjs';

import { PendingActions } from './pending-actions';

describe('PendingActions', () => {
  let ref: { destroyed: boolean; onDestroy: (callback: () => void) => () => void };
  let destroy: () => void;
  let actions: PendingActions;

  beforeEach(() => {
    ref = { destroyed: false, onDestroy: (callback) => { destroy = callback; return () => undefined; } };
    actions = new PendingActions(ref as DestroyRef);
  });

  it('blocks duplicates and conflicting actions on the same target, not other targets', () => {
    const first = new Subject<number>();
    const second = new Subject<number>();
    const sent = jest.fn(() => first);
    const next = jest.fn();
    expect(actions.run('report:1', 'approve', sent, { next })).toBe(true);
    expect(actions.busy('report:1', 'approve')).toBe(true);
    expect(actions.run('report:1', 'reject', sent, { next })).toBe(false);
    expect(actions.run('report:2', 'reject', () => second, { next })).toBe(true);
    expect(sent).toHaveBeenCalledTimes(1);
    first.next(1);
    expect(actions.busy('report:1')).toBe(false);
    expect(actions.busy('report:2')).toBe(true);
    second.next(2);
    expect(next.mock.calls).toEqual([[1], [2]]);
  });

  it('reserves every target of a batch atomically, including duplicates, until it finishes', () => {
    const response = new Subject<number>();
    const sent = jest.fn(() => response);
    expect(actions.runMany(['board:1', 'thread:1', 'thread:2', 'thread:1'], 'batch', sent, {})).toBe(true);
    expect(['board:1', 'thread:1', 'thread:2'].every((key) => actions.busy(key, 'batch'))).toBe(true);
    expect(actions.run('thread:2', 'rename', () => of(1), {})).toBe(false);
    expect(actions.runMany(['thread:3', 'thread:1'], 'batch', () => of(1), {})).toBe(false);
    expect(actions.busy('thread:3')).toBe(false);
    expect(actions.run('thread:4', 'rename', () => of(1), {})).toBe(true);
    response.next(1);
    expect(['board:1', 'thread:1', 'thread:2'].some((key) => actions.busy(key))).toBe(false);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('reserves all batch targets while confirming and releases them if the view changes', async () => {
    let answer!: (value: boolean) => void;
    let valid = true;
    const sent = jest.fn(() => of(1));
    const pending = actions.confirmMany(['board:1', 'thread:1', 'thread:2'], 'delete',
      () => new Promise<boolean>((resolve) => { answer = resolve; }), () => valid, sent, {});
    expect(actions.run('thread:1', 'rename', sent, {})).toBe(false);
    expect(actions.run('thread:2', 'move', sent, {})).toBe(false);
    valid = false;
    answer(true);
    await expect(pending).resolves.toBe(false);
    expect(sent).not.toHaveBeenCalled();
    expect(actions.run('thread:1', 'rename', sent, {})).toBe(true);
    expect(actions.run('thread:2', 'move', sent, {})).toBe(true);
  });

  it('does not run an empty batch and disposes its observer', async () => {
    const dispose = jest.fn();
    const source = jest.fn(() => of(1));
    expect(actions.runMany([], 'batch', source, { dispose })).toBe(false);
    await expect(actions.confirmMany([], 'batch', async () => true, () => true, source, { dispose })).resolves.toBe(false);
    expect(source).not.toHaveBeenCalled();
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it('clears busy on error, an empty completion and synchronous responses', () => {
    const error = jest.fn();
    actions.run('one', 'save', () => throwError(() => new Error('down')), { error });
    expect(error).toHaveBeenCalledTimes(1);
    expect(actions.busy('one')).toBe(false);
    actions.run('one', 'save', () => EMPTY, {});
    expect(actions.busy('one')).toBe(false);
    actions.run('one', 'save', () => of(3), {});
    expect(actions.busy('one')).toBe(false);
  });

  it('releases the target if constructing a source throws', () => {
    expect(() => actions.run('one', 'save', () => { throw new Error('factory'); }, {})).toThrow('factory');
    expect(actions.busy('one')).toBe(false);
    expect(actions.run('one', 'save', () => of(1), {})).toBe(true);
  });

  it('locks while confirming and rechecks the view before sending', async () => {
    let answer!: (value: boolean) => void;
    let valid = true;
    const ask = jest.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    const source = jest.fn(() => of(undefined));
    const pending = actions.confirm('row:1', 'reject', ask, () => valid, source, {});
    expect(actions.run('row:1', 'approve', source, {})).toBe(false);
    await expect(actions.confirm('row:1', 'reject', ask, () => valid, source, {})).resolves.toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
    valid = false;
    answer(true);
    await expect(pending).resolves.toBe(false);
    expect(source).not.toHaveBeenCalled();
    expect(actions.run('row:1', 'approve', source, {})).toBe(true);
  });

  it('handles destruction inside a synchronous response without leaving a lock', () => {
    actions.run('row:1', 'save', () => of(1), { next: () => { ref.destroyed = true; destroy(); } });
    expect(actions.busy('row:1')).toBe(false);
  });

  it('does not send a confirmation resolved after destruction', async () => {
    let answer!: (value: boolean) => void;
    const source = jest.fn(() => of(1));
    const pending = actions.confirm('row:1', 'save', () => new Promise((resolve) => { answer = resolve; }), () => true, source, {});
    ref.destroyed = true;
    destroy();
    answer(true);
    await expect(pending).resolves.toBe(false);
    expect(source).not.toHaveBeenCalled();
  });

  it('does not announce a mutation after its view has been destroyed', () => {
    const response = new Subject<number>();
    const next = jest.fn();
    actions.run('row:1', 'save', () => response, { next });
    ref.destroyed = true;
    destroy();
    expect(response.observed).toBe(false);
    response.next(1);
    expect(next).not.toHaveBeenCalled();
    expect(actions.busy('row:1')).toBe(false);
    expect(actions.run('row:2', 'save', () => of(2), { next })).toBe(false);
  });
  it('releases scoped observers when a duplicate or a confirmation is declined', async () => {
    const pending = new Subject<number>();
    actions.run('row:1', 'save', () => pending, {});
    const duplicate = jest.fn();
    expect(actions.run('row:1', 'save', () => of(1), { dispose: duplicate })).toBe(false);
    expect(duplicate).toHaveBeenCalledTimes(1);
    const declined = jest.fn();
    await expect(actions.confirm('row:2', 'save', async () => false, () => true, () => of(1), { dispose: declined })).resolves.toBe(false);
    expect(declined).toHaveBeenCalledTimes(1);
    pending.next(1);
  });

});
