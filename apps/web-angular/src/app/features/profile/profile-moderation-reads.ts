import { DestroyRef, WritableSignal, computed, signal } from '@angular/core';
import { Observable } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { Isolation, LogEntry, RelatedAccount, Warning } from '../../core/models/api.models';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { ProfileAccess, ProfileModerationScope } from './profile-moderation-scope';

/** Lazy, independently authorized reads; switching account, target or grant clears only the affected data. */
export class ProfileModerationReads {
  readonly scope: ProfileModerationScope;
  private readonly requests: LatestRequests;
  private readonly historyData = signal<LogEntry[]>([]);
  private readonly warningData = signal<Warning[]>([]);
  private readonly isolationData = signal<Isolation[]>([]);
  private readonly relatedData = signal<RelatedAccount[] | null>(null);
  private readonly loading = signal<Record<string, boolean>>({});
  private readonly failed = signal<Record<string, boolean>>({});

  readonly history = computed(() => this.scope.canShow('audit') ? this.historyData() : []);
  readonly warnings = computed(() => this.scope.canShow('warnings') ? this.warningData() : []);
  readonly isolations = computed(() => this.scope.canShow('isolation') ? this.isolationData() : []);
  readonly related = computed(() => this.scope.canShow('admin') ? this.relatedData() : null);
  readonly historyLoading = computed(() => this.isLoading('audit'));
  readonly warningsLoading = computed(() => this.isLoading('warnings'));
  readonly isolationsLoading = computed(() => this.isLoading('isolation'));
  readonly relatedLoading = computed(() => this.isLoading('admin'));
  readonly historyFailed = computed(() => this.isFailed('audit'));
  readonly warningsFailed = computed(() => this.isFailed('warnings'));
  readonly isolationsFailed = computed(() => this.isFailed('isolation'));
  readonly relatedFailed = computed(() => this.isFailed('admin'));

  constructor(
    private readonly api: ForumApi,
    private readonly moderation: ModerationApi,
    auth: AuthStore,
    destroy: DestroyRef,
    target: () => string | null,
    context: () => number,
    onReset: (keys: readonly ProfileAccess[], contextChanged: boolean) => void,
    private readonly onSuccess: (key: ProfileAccess) => void,
    private readonly onFailure: (key: ProfileAccess) => void,
  ) {
    this.requests = new LatestRequests(destroy);
    this.scope = new ProfileModerationScope(auth, destroy, target, context, (keys, contextChanged) => {
      for (const key of keys) { this.reset(key); }
      onReset(keys, contextChanged);
    });
  }

  loadHistory(force = false): void {
    this.load('audit', (name) => this.api.moderationHistory(name), this.historyData, force);
  }
  loadWarnings(force = false): void {
    this.load('warnings', (name) => this.moderation.userWarnings(name), this.warningData, force);
  }
  loadIsolations(force = false): void {
    this.load('isolation', (name) => this.moderation.userIsolations(name), this.isolationData, force);
  }
  loadRelated(force = false): void {
    this.load('admin', (name) => this.moderation.relatedAccounts(name), this.relatedData, force);
  }

  private isLoading(key: ProfileAccess): boolean { return this.scope.canShow(key) && !!this.loading()[key]; }
  private isFailed(key: ProfileAccess): boolean { return this.scope.canShow(key) && !!this.failed()[key]; }

  private load<T>(key: ProfileAccess, source: (name: string) => Observable<T>, data: WritableSignal<T>, force: boolean): void {
    const token = this.scope.capture(key);
    if (!token || (!force && this.loading()[key])) { return; }
    this.loading.update((state) => ({ ...state, [key]: true }));
    this.requests.run(key, source(token.target), {
      next: (value) => {
        if (!this.scope.current(token)) { return; }
        data.set(value);
        this.loading.update((state) => ({ ...state, [key]: false }));
        this.failed.update((state) => ({ ...state, [key]: false }));
        this.onSuccess(key);
      },
      error: () => {
        if (!this.scope.current(token)) { return; }
        this.loading.update((state) => ({ ...state, [key]: false }));
        this.failed.update((state) => ({ ...state, [key]: true }));
        this.onFailure(key);
      },
    });
  }

  private reset(key: ProfileAccess): void {
    this.requests.cancel(key);
    this.loading.update((state) => ({ ...state, [key]: false }));
    this.failed.update((state) => ({ ...state, [key]: false }));
    switch (key) {
      case 'warnings': this.warningData.set([]); break;
      case 'isolation': this.isolationData.set([]); break;
      case 'audit': this.historyData.set([]); break;
      case 'admin': this.relatedData.set(null); break;
    }
  }
}
