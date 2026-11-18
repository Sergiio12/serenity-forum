import { DestroyRef, WritableSignal, effect, signal, untracked } from '@angular/core';
import { Observer } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmScope } from '../../core/confirm.service';
import { PendingObserver } from '../../shared/busy/pending-actions';
import { moderationSession } from '../moderation/moderation-session';

export type ProfileAccess = 'warnings' | 'isolation' | 'bans' | 'audit' | 'admin';
const ACCESS: readonly ProfileAccess[] = ['warnings', 'isolation', 'bans', 'audit', 'admin'];
type Grants = Record<ProfileAccess, boolean>;
type Versions = Record<ProfileAccess, number>;
interface Snapshot { session: number; target: string | null; context: number; grants: Grants; versions: Versions }
export interface ProfileToken { key: ProfileAccess; session: number; target: string; context: number; version: number }

/**
 * Private profile data and questions belong to a session, a target and an
 * individual permission. Live checks also hide them before Angular runs its
 * cleanup effect; a verified step-up keeps the same session boundary.
 */
export class ProfileModerationScope {
  private readonly state: WritableSignal<Snapshot>;
  private readonly lifetime = new AbortController();
  private readonly controllers = new Map<ProfileAccess, AbortController>();

  constructor(
    private readonly auth: AuthStore,
    private readonly destroy: DestroyRef,
    private readonly target: () => string | null,
    private readonly context: () => number,
    private readonly reset: (keys: readonly ProfileAccess[], contextChanged: boolean) => void,
  ) {
    this.state = signal(this.snapshot());
    destroy.onDestroy(() => {
      this.lifetime.abort();
      for (const controller of this.controllers.values()) { controller.abort(); }
      this.controllers.clear();
    });
    effect(() => {
      const next = this.snapshot();
      untracked(() => this.reconcile(next));
    });
  }

  canShow(key: ProfileAccess): boolean {
    const state = this.state();
    return !this.destroy.destroyed && state.target !== null && state.target === this.target()
      && state.context === this.context() && state.session === moderationSession(this.auth)
      && state.grants[key] && this.grant(key);
  }

  capture(key: ProfileAccess): ProfileToken | null {
    if (!this.canShow(key)) { return null; }
    const state = this.state();
    return { key, session: state.session, target: state.target!, context: state.context, version: state.versions[key] };
  }

  current(token: ProfileToken): boolean {
    const state = this.state();
    return this.canShow(token.key) && token.session === state.session && token.target === state.target
      && token.context === state.context && token.version === state.versions[token.key];
  }

  confirmation(token: ProfileToken, valid: () => boolean): ConfirmScope {
    return { isCurrent: valid, signals: [this.lifetime.signal, this.controller(token.key).signal] };
  }

  /** Detach callbacks holding the old view, but keep the sent request alive. */
  guard<T>(token: ProfileToken, stale: () => void, observer: Partial<Observer<T>>): PendingObserver<T> {
    const signals = [this.controller(token.key).signal, this.lifetime.signal];
    let handlers: Partial<Observer<T>> | null = observer;
    let isCurrent: (() => boolean) | null = () => this.current(token);
    let finished = false;
    // Drop both the callbacks and the closure that reaches the old component.
    const forget = () => { handlers = null; isCurrent = null; };
    if (!isCurrent() || signals.some((item) => item.aborted)) { forget(); }
    else { signals.forEach((item) => item.addEventListener('abort', forget, { once: true })); }
    const takeHandlers = () => {
      signals.forEach((item) => item.removeEventListener('abort', forget));
      const result = isCurrent?.() ? handlers : null;
      forget();
      return result;
    };
    return {
      next: (value) => {
        finished = true;
        const result = takeHandlers();
        if (result) { result.next?.(value); } else { stale(); }
      },
      error: (error) => {
        finished = true;
        const result = takeHandlers();
        if (result) { result.error?.(error); } else { stale(); }
      },
      complete: () => {
        if (finished) { return; }
        const result = takeHandlers();
        if (result) { result.complete?.(); } else { stale(); }
      },
      dispose: () => { takeHandlers(); },
    };
  }

  private grant(key: ProfileAccess): boolean {
    return key === 'admin' ? this.auth.isAdmin() : this.auth.can(`moderation.${key}`);
  }

  private snapshot(): Snapshot {
    const previous = this.state?.();
    return {
      session: moderationSession(this.auth), target: this.target(), context: this.context(),
      grants: Object.fromEntries(ACCESS.map((key) => [key, this.grant(key)])) as Grants,
      versions: previous?.versions ?? { warnings: 0, isolation: 0, bans: 0, audit: 0, admin: 0 },
    };
  }

  private reconcile(next: Snapshot): void {
    const previous = this.state();
    const contextChanged = next.session !== previous.session || next.target !== previous.target || next.context !== previous.context;
    const keys = ACCESS.filter((key) => contextChanged || next.grants[key] !== previous.grants[key]);
    if (!keys.length) { return; }
    const versions = { ...previous.versions };
    for (const key of keys) {
      versions[key]++;
      this.controllers.get(key)?.abort();
      this.controllers.delete(key);
    }
    this.state.set({ ...next, versions });
    this.reset(keys, contextChanged);
  }

  private controller(key: ProfileAccess): AbortController {
    let controller = this.controllers.get(key);
    if (!controller) { controller = new AbortController(); this.controllers.set(key, controller); }
    return controller;
  }
}
