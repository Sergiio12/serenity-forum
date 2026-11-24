import { signal } from '@angular/core';

import { ModerationOverview } from '../../core/models/api.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { NotificationStore } from '../../core/notification-store';
import { SafetyApi } from '../../core/safety-api.service';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';

/** Sensitive dashboard reads belong to one session and to their respective permissions. */
export class ModerationOverviewReads {
  readonly overview = signal<ModerationOverview | null>(null);
  readonly failed = signal(false);
  readonly at = signal<string | null>(null);
  readonly loading = signal(false);
  readonly safetyOpen = signal(0);

  private scope: number | undefined;
  private hadAudit: boolean;
  private hadSafety: boolean;

  constructor(
    private readonly api: ModerationApi,
    private readonly safetyApi: SafetyApi,
    private readonly notifications: NotificationStore,
    private readonly requests: LatestRequests,
    private readonly canAudit: () => boolean,
    private readonly canSafety: () => boolean,
    private readonly session: () => number | undefined,
    private readonly refreshFailed: () => void,
  ) {
    this.scope = session();
    this.hadAudit = canAudit();
    this.hadSafety = canSafety();
  }

  /** Hide even before the reactive cleanup has run after a session change. */
  canShow(): boolean { return this.current(this.scope, this.canAudit); }
  canShowSafety(): boolean { return this.current(this.scope, this.canSafety); }

  /** Called reactively when the session or either independent permission changes. */
  reconcile(): void {
    const scope = this.session();
    const audit = this.canAudit();
    const safety = this.canSafety();
    const changed = scope !== this.scope;
    const needAudit = audit && (changed || !this.hadAudit);
    const needSafety = safety && (changed || !this.hadSafety);
    this.scope = scope;
    this.hadAudit = audit;
    this.hadSafety = safety;

    if (changed || !audit) {
      this.requests.cancel('overview');
      this.overview.set(null);
      this.failed.set(false);
      this.at.set(null);
      this.loading.set(false);
    }
    if (changed || !safety) {
      this.requests.cancel('safety-overview');
      this.safetyOpen.set(0);
    }
    if (needAudit) { this.load(); }
    else if (needSafety) { this.loadSafety(); }
  }

  load(onSuccess?: () => void): void {
    if (!this.canAudit()) { return; }
    const scope = this.session();
    const request = this.notifications.beginModerationRead();
    this.loading.set(true);
    if (this.canSafety()) { this.loadSafety(); }
    this.requests.run('overview', this.api.moderationOverview(), {
      next: (snapshot) => {
        if (!this.current(scope, this.canAudit)) { this.reconcile(); return; }
        onSuccess?.();
        this.overview.set(snapshot);
        this.failed.set(false);
        this.at.set(new Date().toISOString());
        this.loading.set(false);
        if (snapshot) { this.notifications.applyModerationOverview(snapshot, request); }
      },
      error: () => {
        if (!this.current(scope, this.canAudit)) { this.reconcile(); return; }
        this.loading.set(false);
        if (this.overview() === null) { this.failed.set(true); }
        else { this.refreshFailed(); }
      },
    });
  }

  loadSafety(): void {
    if (!this.canSafety()) { return; }
    const scope = this.session();
    this.requests.run('safety-overview', this.safetyApi.overview(), {
      next: (counters) => {
        if (this.current(scope, this.canSafety)) { this.safetyOpen.set(counters.open); }
        else { this.reconcile(); }
      },
      error: () => undefined,
    });
  }

  /** A safety-queue snapshot supersedes an older independent badge request. */
  updateSafety(open: number): void {
    this.requests.cancel('safety-overview');
    if (this.current(this.scope, this.canSafety)) { this.safetyOpen.set(open); }
    else { this.reconcile(); }
  }

  private current(scope: number | undefined, allowed: () => boolean): boolean {
    return scope === this.session() && allowed();
  }
}
