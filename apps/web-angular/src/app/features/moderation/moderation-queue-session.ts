import { DestroyRef, WritableSignal, signal } from '@angular/core';
import { Observer } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmScope } from '../../core/confirm.service';
import { Appeal, Ban, Isolation, Page, QuarantinedPost, Report, Warning } from '../../core/models/api.models';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { PendingObserver } from '../../shared/busy/pending-actions';
import { moderationSession } from './moderation-session';
import { NewBanDraft } from './new-ban-dialog.component';
import { QueueFilter } from './report-queue';

/** Warnings are embedded in sanctions but have their own permission. */
export type QueueKey = 'reports' | 'quarantine' | 'bans' | 'appeals' | 'isolations';
type ScopeKey = QueueKey | 'warnings' | 'posts';
const KEYS: readonly ScopeKey[] = ['reports', 'quarantine', 'bans', 'appeals', 'isolations', 'warnings', 'posts'];
const PERMISSIONS: Record<ScopeKey, string> = {
  reports: 'moderation.reports', quarantine: 'moderation.reports',
  bans: 'moderation.bans', appeals: 'moderation.bans', isolations: 'moderation.isolation',
  warnings: 'moderation.warnings', posts: 'moderation.posts',
};

type Grants = Record<ScopeKey, boolean>;
type Revisions = Record<ScopeKey, number>;
interface Snapshot { epoch: number | undefined; grants: Grants; revisions: Revisions }
export interface QueueToken { epoch: number | undefined; revision: number }

/** Authorization-sensitive state, deliberately separate from locks for POSTs already in flight. */
export class ModerationQueueSession {
  static forAuth(requests: LatestRequests, destroy: DestroyRef, auth: AuthStore): ModerationQueueSession {
    return new ModerationQueueSession(requests, destroy, () => moderationSession(auth),
      (permission) => permission === 'moderation.posts' ? auth.canModerateContent() : auth.can(permission));
  }

  readonly failed = signal<Readonly<Record<string, boolean>>>({});
  readonly loading = signal<Readonly<Record<string, boolean>>>({});
  readonly versions: Partial<Record<QueueKey, number>> = {};
  readonly quarantine = signal<QuarantinedPost[]>([]);
  readonly reports = signal<Page<Report> | null>(null);
  readonly filter = signal<QueueFilter>('OPEN');
  readonly reportPage = signal(0);
  readonly notes = signal<Record<number, string>>({});
  readonly selected = signal<ReadonlySet<number>>(new Set());
  readonly bulkNote = signal('');
  readonly revealedReports = signal<ReadonlySet<number>>(new Set());
  readonly revealedQuarantine = signal<ReadonlySet<number>>(new Set());
  readonly bans = signal<Page<Ban> | null>(null);
  readonly banFilter = signal<'active' | 'history'>('active');
  readonly banPage = signal(0);
  readonly banDetail = signal<Ban | null>(null);
  readonly banDialogOpen = signal(false);
  readonly banTarget = signal('');
  readonly banDraft = signal<NewBanDraft | null>(null);
  readonly appeals = signal<Page<Appeal> | null>(null);
  readonly appealFilter = signal<'PENDING' | 'ACCEPTED' | 'REJECTED' | 'ALL'>('PENDING');
  readonly appealPage = signal(0);
  readonly appealNotes = signal<Record<number, string>>({});
  readonly assignees = signal<Record<number, string>>({});
  readonly isolations = signal<Isolation[] | null>(null);
  readonly isolationUser = signal('');
  readonly isolationTarget = signal('');
  readonly isolationReason = signal('');
  readonly warnings = signal<Warning[]>([]);
  readonly warningLoading = signal(false);
  readonly warningFailed = signal(false);

  private readonly snapshot: WritableSignal<Snapshot>;
  private destroyed = false;
  private readonly controllers = Object.fromEntries(KEYS.map((key) => [key, new AbortController()])) as Record<ScopeKey, AbortController>;

  constructor(private readonly requests: LatestRequests, destroy: DestroyRef,
    private readonly epoch: () => number | undefined, private readonly can: (permission: string) => boolean) {
    this.snapshot = signal({
      epoch: this.epoch(), grants: this.readGrants(),
      revisions: Object.fromEntries(KEYS.map((key) => [key, 0])) as Revisions,
    });
    destroy.onDestroy(() => {
      this.destroyed = true;
      for (const key of KEYS) {
        this.controllers[key].abort();
        if (key !== 'posts') { this.reset(key); }
      }
    });
  }

  /** Live checks also prevent a stale render or response before Angular runs the reconciliation effect. */
  sameSession(): boolean { return !this.destroyed && this.snapshot().epoch === this.epoch(); }

  canShow(key: ScopeKey): boolean {
    const current = this.snapshot();
    return this.sameSession() && current.grants[key] && this.can(PERMISSIONS[key]);
  }

  capture(key: ScopeKey): QueueToken | null {
    if (!this.canShow(key)) { return null; }
    const current = this.snapshot();
    return { epoch: current.epoch, revision: current.revisions[key] };
  }

  current(key: ScopeKey, token: QueueToken | null): boolean {
    const current = this.snapshot();
    return !!token && this.canShow(key) && current.epoch === token.epoch && current.revisions[key] === token.revision;
  }

  /** A dialog can depend on more than one permission, e.g. deleting a reported post. */
  confirmation(...keys: ScopeKey[]): ConfirmScope {
    const tokens = keys.map((key) => this.capture(key));
    return {
      isCurrent: () => keys.every((key, index) => this.current(key, tokens[index])),
      signals: keys.map((key) => this.controllers[key].signal),
    };
  }

  /** Keep the POST alive, but detach private callbacks as soon as their view or permission ends. */
  guard<T>(keys: ScopeKey | readonly ScopeKey[], stale: () => void, observer: Partial<Observer<T>>): PendingObserver<T> {
    const scope = this.confirmation(...(typeof keys === 'string' ? [keys] : keys));
    let handlers: Partial<Observer<T>> | null = observer;
    const forget = () => { handlers = null; };
    if (!scope.isCurrent() || scope.signals?.some((item) => item.aborted)) { forget(); }
    else { scope.signals?.forEach((item) => item.addEventListener('abort', forget, { once: true })); }
    const takeHandlers = () => {
      scope.signals?.forEach((item) => item.removeEventListener('abort', forget));
      const current = scope.isCurrent() ? handlers : null;
      handlers = null;
      return current;
    };
    return {
      next: (value) => { const current = takeHandlers(); if (current) { current.next?.(value); } else { stale(); } },
      error: (error) => { const current = takeHandlers(); if (current) { current.error?.(error); } else { stale(); } },
      dispose: () => { takeHandlers(); },
    };
  }

  /** Cancel reads and clear confidential data; leave mutation locks untouched. */
  reconcile(): readonly ScopeKey[] {
    const previous = this.snapshot();
    const epoch = this.epoch();
    const grants = this.readGrants();
    const changed = KEYS.filter((key) => epoch !== previous.epoch || grants[key] !== previous.grants[key]);
    if (!changed.length) { return changed; }
    const revisions = { ...previous.revisions };
    for (const key of changed) {
      revisions[key] += 1;
      this.controllers[key].abort();
      this.controllers[key] = new AbortController();
      if (key !== 'posts') {
        this.requests.cancel(key === 'warnings' ? 'warnings' : 'queue:' + key);
        this.reset(key);
      }
    }
    this.snapshot.set({ epoch, grants, revisions });
    return changed;
  }

  private readGrants(): Grants {
    return Object.fromEntries(KEYS.map((key) => [key, this.can(PERMISSIONS[key])])) as Grants;
  }

  private reset(key: Exclude<ScopeKey, 'posts'>): void {
    if (key !== 'warnings') {
      this.versions[key] = (this.versions[key] ?? 0) + 1;
      this.loading.update((value) => ({ ...value, [key]: false }));
      this.failed.update((value) => ({ ...value, [key]: false }));
    }
    switch (key) {
      case 'reports':
        this.reports.set(null); this.filter.set('OPEN'); this.reportPage.set(0); this.notes.set({});
        this.selected.set(new Set()); this.bulkNote.set(''); this.revealedReports.set(new Set()); break;
      case 'quarantine': this.quarantine.set([]); this.revealedQuarantine.set(new Set()); break;
      case 'bans':
        this.bans.set(null); this.banFilter.set('active'); this.banPage.set(0); this.banDetail.set(null);
        this.banDialogOpen.set(false); this.banTarget.set(''); this.banDraft.set(null); break;
      case 'appeals':
        this.appeals.set(null); this.appealFilter.set('PENDING'); this.appealPage.set(0);
        this.appealNotes.set({}); this.assignees.set({}); break;
      case 'isolations':
        this.isolations.set(null); this.isolationUser.set(''); this.isolationTarget.set(''); this.isolationReason.set(''); break;
      case 'warnings': this.warnings.set([]); this.warningLoading.set(false); this.warningFailed.set(false); break;
    }
  }
}

/** Adapter shared by queue-specific mutation helpers. */
export class QueueActionAccess {
  constructor(private readonly session: ModerationQueueSession, private readonly key: QueueKey,
    private readonly stale: () => void) {}

  confirmation(): ConfirmScope { return this.session.confirmation(this.key); }
  guard<T>(observer: Partial<Observer<T>>): PendingObserver<T> { return this.session.guard(this.key, this.stale, observer); }
}
