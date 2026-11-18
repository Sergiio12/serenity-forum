import { DestroyRef } from '@angular/core';
import { Observable, Subject, of } from 'rxjs';

import { LatestRequests } from './latest-requests';

describe('LatestRequests', () => {
  let requests: LatestRequests;
  let destroy: () => void;

  beforeEach(() => {
    const ref = {
      onDestroy: (callback: () => void) => { destroy = callback; return () => undefined; },
      destroyed: false,
    } as DestroyRef;
    requests = new LatestRequests(ref);
  });

  it('cancels only the previous read of the same key and ignores its late emissions', () => {
    const old = new Subject<number>();
    const latest = new Subject<number>();
    const other = new Subject<number>();
    const values: string[] = [];
    requests.run('reports', old, { next: (n) => values.push('old:' + n), error: () => values.push('old error') });
    requests.run('appeals', other, { next: (n) => values.push('appeal:' + n) });
    requests.run('reports', latest, { next: (n) => values.push('latest:' + n) });

    expect(old.observed).toBe(false);
    old.next(1);
    old.error(new Error('late'));
    other.next(2);
    latest.next(3);
    expect(values).toEqual(['appeal:2', 'latest:3']);
  });

  it('keeps the newer handle when a synchronous response starts another read', () => {
    const newer = new Subject<number>();
    const last = new Subject<number>();
    const values: number[] = [];
    requests.run('queue', of(1), {
      next: (n) => {
        values.push(n);
        requests.run('queue', newer, { next: (value) => values.push(value) });
      },
    });
    requests.run('queue', last, { next: (n) => values.push(n) });
    expect(newer.observed).toBe(false);
    newer.next(2);
    last.next(3);
    expect(values).toEqual([1, 3]);
  });

  it('cancels on destroy and cannot start new reads afterwards', () => {
    const teardown = jest.fn();
    const source = new Observable<number>(() => teardown);
    const next = jest.fn();
    requests.run('one', source, { next });
    requests.run('two', source, { next });
    destroy();
    expect(teardown).toHaveBeenCalledTimes(2);
    requests.run('three', source, { next });
    expect(teardown).toHaveBeenCalledTimes(2);
    expect(next).not.toHaveBeenCalled();
  });

  it('cancels a specific key without disturbing other reads', () => {
    const first = new Subject<number>();
    const second = new Subject<number>();
    const next = jest.fn();
    requests.run('badge', first, { next });
    requests.run('queue', second, { next });
    requests.cancel('badge');
    first.next(1);
    second.next(2);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(2);
  });
});
