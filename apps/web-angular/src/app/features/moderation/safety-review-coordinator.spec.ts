import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, Subject, of } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { SafetySignal } from '../../core/models/api.models';
import { SafetyApi } from '../../core/safety-api.service';
import { SafetyReviewCoordinator } from './safety-review-coordinator';

const reviewed = (key: string): SafetySignal => ({ key, status: 'REVIEWED' }) as SafetySignal;

describe('SafetyReviewCoordinator', () => {
  let session: ReturnType<typeof signal<number>>;
  let allowed: ReturnType<typeof signal<boolean>>;
  let review: jest.Mock;
  let feedback: { success: jest.Mock; error: jest.Mock };
  let coordinator: SafetyReviewCoordinator;

  beforeEach(() => {
    session = signal(0);
    allowed = signal(true);
    review = jest.fn();
    feedback = { success: jest.fn(), error: jest.fn() };
    TestBed.configureTestingModule({ providers: [
      { provide: AuthStore, useValue: { sessionEpoch: session, can: (key: string) => key === 'moderation.safety' && allowed() } },
      { provide: SafetyApi, useValue: { review } },
      { provide: FeedbackService, useValue: feedback },
    ] });
    coordinator = TestBed.inject(SafetyReviewCoordinator);
    TestBed.tick();
  });

  it('keeps a target locked across sessions without blocking a different target', () => {
    const old = new Subject<SafetySignal>();
    const current = new Subject<SafetySignal>();
    review.mockReturnValueOnce(old).mockReturnValueOnce(current);
    expect(coordinator.start('one', { outcome: 'NO_ACTION', note: 'privada' })).toBe(true);
    expect(coordinator.start('one', { outcome: 'ESCALATED', note: '' })).toBe(false);
    session.set(1);
    expect(coordinator.start('one', { outcome: 'ESCALATED', note: '' })).toBe(false);
    expect(coordinator.start('two', { outcome: 'ESCALATED', note: '' })).toBe(true);
    expect(review).toHaveBeenCalledTimes(2);
    expect(old.observed).toBe(true); // El POST ya pudo llegar al servidor.
    old.next(reviewed('one'));
    expect(feedback.success).not.toHaveBeenCalled();
    expect(coordinator.pending('one')).toBe(false);
    current.next(reviewed('two'));
    expect(feedback.success).toHaveBeenCalledTimes(1);
    expect(coordinator.pending('two')).toBe(false);
  });

  it('retains only the current session’s failed draft in memory and clears it on revocation', () => {
    const pending = new Subject<SafetySignal>();
    review.mockReturnValue(pending);
    coordinator.start('one', { outcome: 'ESCALATED', note: '  Nota para el equipo  ' });
    expect(review).toHaveBeenCalledWith('one', 'ESCALATED', 'Nota para el equipo');
    pending.error({ status: 503 });
    expect(coordinator.draft('one')).toEqual({ outcome: 'ESCALATED', note: '  Nota para el equipo  ' });
    expect(feedback.error).toHaveBeenCalledTimes(1);
    allowed.set(false);
    expect(coordinator.draft('one')).toBeNull();
    TestBed.tick();
    allowed.set(true);
    TestBed.tick();
    expect(coordinator.draft('one')).toBeNull();
  });

  it('never revives an in-flight draft or exposes its result after permission is revoked and restored', () => {
    const pending = new Subject<SafetySignal>();
    const received: unknown[] = [];
    coordinator.results.subscribe((event) => received.push(event));
    review.mockReturnValue(pending);
    coordinator.start('one', { outcome: 'NO_ACTION', note: 'nota anterior' });
    allowed.set(false);
    TestBed.tick();
    allowed.set(true);
    TestBed.tick();
    expect(coordinator.pending('one')).toBe(true);
    expect(coordinator.start('one', { outcome: 'NO_ACTION', note: '' })).toBe(false);
    pending.error({ status: 503 });
    expect(received).toEqual([{ key: 'one', reviewed: null, stale: true }]);
    expect(coordinator.draft('one')).toBeNull();
    expect(feedback.error).not.toHaveBeenCalled();
    expect(coordinator.pending('one')).toBe(false);
  });

  it('does not emit even an invalidation while the current session lacks the permission', () => {
    const pending = new Subject<SafetySignal>();
    const events: unknown[] = [];
    coordinator.results.subscribe((event) => events.push(event));
    review.mockReturnValue(pending);
    coordinator.start('one', { outcome: 'NO_ACTION', note: 'nota privada' });
    allowed.set(false);
    pending.next(reviewed('one'));
    expect(events).toEqual([]);
    expect(feedback.success).not.toHaveBeenCalled();
    expect(coordinator.draft('one')).toBeNull();
  });

  it('settles synchronous successes once and treats an empty response as a failure', () => {
    const events: unknown[] = [];
    coordinator.results.subscribe((event) => events.push(event));
    review.mockReturnValueOnce(of(reviewed('one'))).mockReturnValueOnce(EMPTY);
    coordinator.start('one', { outcome: 'NO_ACTION', note: '' });
    coordinator.start('two', { outcome: 'ESCALATED', note: 'retry me' });
    expect(events).toEqual([{ key: 'one', reviewed: reviewed('one') }, { key: 'two', reviewed: null }]);
    expect(feedback.success).toHaveBeenCalledTimes(1);
    expect(feedback.error).toHaveBeenCalledTimes(1);
    expect(coordinator.pending('one')).toBe(false);
    expect(coordinator.pending('two')).toBe(false);
    expect(coordinator.draft('two')?.note).toBe('retry me');
  });

  it('does not start a request after access has gone away', () => {
    allowed.set(false);
    expect(coordinator.start('one', { outcome: 'NO_ACTION', note: '' })).toBe(false);
    expect(review).not.toHaveBeenCalled();
  });
});
