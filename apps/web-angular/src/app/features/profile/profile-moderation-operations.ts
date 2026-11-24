import { DestroyRef, Injectable, inject } from '@angular/core';
import { Observable, Observer, Subject } from 'rxjs';

import { ConfirmOptions, ConfirmService } from '../../core/confirm.service';
import { PendingActions } from '../../shared/busy/pending-actions';
import { ProfileAccess, ProfileModerationScope } from './profile-moderation-scope';

export type ProfileChange = { target: string; kind: 'warnings' | 'isolation' | 'account' };
const normalized = (name: string) => name.trim().toLowerCase();
export const profileAccountKey = (name: string) => JSON.stringify(['profile-account', normalized(name)]);
export const profileWarningKey = (name: string) => JSON.stringify(['profile-warning', normalized(name)]);
export const profileMuteAction = (hours: number) => `mute:${hours}`;
export const profileIsolationKey = (name: string, other: string) =>
  JSON.stringify(['profile-isolation', normalized(name), normalized(other)]);

/** Survives navigation: a sent mutation stays locked until its real response. */
@Injectable({ providedIn: 'root' })
export class ProfileModerationOperations {
  readonly pending = new PendingActions(inject(DestroyRef));
  private readonly changesSource = new Subject<ProfileChange>();
  readonly changes = this.changesSource.asObservable();

  invalidate(target: string, kind: ProfileChange['kind']): void {
    this.changesSource.next({ target: normalized(target), kind });
  }
}

/** Connects an operation to its view without retaining that view after invalidation. */
export class ProfileModerationExecutor {
  constructor(private readonly scope: ProfileModerationScope, private readonly operations: ProfileModerationOperations,
    private readonly confirm: ConfirmService) {}

  async run<T>(access: ProfileAccess, key: string, action: string, kind: ProfileChange['kind'], options: ConfirmOptions,
    validTarget: () => boolean, send: () => Observable<T>, observer: Partial<Observer<T>>): Promise<void> {
    const token = this.scope.capture(access);
    if (!token || !validTarget()) { return; }
    const valid = () => this.scope.current(token) && validTarget();
    const operations = this.operations;
    const stale = () => operations.invalidate(token.target, kind);
    const guarded = this.scope.guard(token, stale, observer);
    await operations.pending.confirm(key, action,
      () => this.confirm.confirm(options, this.scope.confirmation(token, valid)), valid, send, guarded);
  }
}
