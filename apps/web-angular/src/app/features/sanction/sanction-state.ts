import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { SanctionView } from '../../core/models/api.models';
import { sessionIdentity } from '../../core/session-identity';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { SanctionAppealOperations } from './sanction-appeal-operations';

/** The account gate and its private appeal must never survive their session. */
@Injectable()
export class SanctionState {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(ForumApi);
  private readonly destroy = inject(DestroyRef);
  private readonly operations = inject(SanctionAppealOperations);
  private readonly requests = new LatestRequests(this.destroy);
  private owner = sessionIdentity(this.auth);
  private readonly snapshot = signal<{ owner: string; view: SanctionView } | null>(null);
  private readonly activity = signal<{ owner: string; state: 'checking' | 'failed' } | null>(null);

  /** Hide a previous account synchronously, even before the cleanup effect runs. */
  readonly value = computed(() => {
    const snapshot = this.snapshot();
    return snapshot && snapshot.owner === sessionIdentity(this.auth) ? snapshot.view : null;
  });
  readonly checking = computed(() => this.activity()?.owner === sessionIdentity(this.auth)
    && this.activity()?.state === 'checking');
  readonly failed = computed(() => this.activity()?.owner === sessionIdentity(this.auth)
    && this.activity()?.state === 'failed');

  constructor() {
    const changes = this.operations.changes.subscribe((userId) => {
      if (this.auth.isAuthenticated() && this.auth.user()?.id === userId) { this.refresh(); }
    });
    this.destroy.onDestroy(() => changes.unsubscribe());
    effect(() => {
      const owner = sessionIdentity(this.auth);
      if (owner === this.owner) { return; }
      this.owner = owner;
      untracked(() => {
        this.clear();
        this.refresh();
      });
    });
  }

  /** Latest read wins; a transient error keeps the last known same-session gate. */
  refresh(): void {
    if (!this.auth.isAuthenticated()) {
      this.clear();
      return;
    }
    const owner = sessionIdentity(this.auth);
    this.activity.set({ owner, state: 'checking' });
    this.requests.run('sanction', this.api.mySanction(), {
      next: (view) => {
        if (owner !== sessionIdentity(this.auth)) { return; }
        // HttpClient emits null for a 204; a malformed response is not a clear account.
        if (!view || typeof view.banned !== 'boolean') {
          this.activity.set({ owner, state: 'failed' });
          return;
        }
        this.snapshot.set(view.banned ? { owner, view } : null);
        this.activity.set(null);
      },
      error: () => {
        // Keep the last confirmed state; the expired gate can offer a retry.
        if (owner === sessionIdentity(this.auth)) { this.activity.set({ owner, state: 'failed' }); }
      },
      complete: () => {
        if (owner === sessionIdentity(this.auth) && this.activity()?.state === 'checking') {
          // A completion without a view cannot establish that the account is clear.
          this.activity.set({ owner, state: 'failed' });
        }
      },
    });
  }

  clear(): void {
    this.requests.cancel('sanction');
    this.snapshot.set(null);
    this.activity.set(null);
  }
}
