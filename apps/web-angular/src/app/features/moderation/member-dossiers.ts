import { DestroyRef, signal } from '@angular/core';

import { ModerationApi } from '../../core/moderation-api.service';
import { MemberContext, RelatedAccount } from '../../core/models/api.models';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';

// Usernames are dictionary keys, not object properties: names such as
// "constructor" or "__proto__" must behave exactly like any other member.
function empty<T>(): Record<string, T> { return Object.create(null) as Record<string, T>; }
function put<T>(current: Record<string, T>, key: string, value: T): Record<string, T> {
  const next = Object.assign(empty<T>(), current);
  next[key] = value;
  return next;
}
function remove<T>(current: Record<string, T>, key: string): Record<string, T> {
  const next = Object.assign(empty<T>(), current);
  delete next[key];
  return next;
}

/**
 * On-demand, in-memory reads for the inspector and queue dossiers. A member
 * has at most one context request and one related-account request in flight;
 * different members are independent. Closing a dossier does not discard a
 * useful read, but changing session, losing permission or destroying the
 * console clears sensitive caches and cancels outstanding subscriptions.
 */
export class MemberDossiers {
  readonly contexts = signal<Record<string, MemberContext>>(empty());
  readonly openContext = signal<string | null>(null);
  readonly contextLoading = signal<Record<string, boolean>>(empty());
  readonly contextFailed = signal<Record<string, boolean>>(empty());

  readonly inspectorQuery = signal('');
  readonly inspector = signal<string | null>(null);
  readonly inspectorRequested = signal('');
  readonly inspectorLoading = signal(false);
  readonly inspectorFailed = signal(false);
  readonly inspectorNotFound = signal(false);

  readonly related = signal<Record<string, RelatedAccount[]>>(empty());
  readonly relatedLoading = signal<Record<string, boolean>>(empty());
  readonly relatedFailed = signal<Record<string, boolean>>(empty());

  private readonly requests: LatestRequests;
  private scope: number | undefined;

  constructor(
    private readonly api: Pick<ModerationApi, 'memberContext' | 'relatedAccounts'>,
    destroyRef: DestroyRef,
    private readonly canAudit: () => boolean,
    private readonly isAdmin: () => boolean,
    private readonly session: () => number | undefined,
  ) {
    this.scope = session();
    this.requests = new LatestRequests(destroyRef);
    destroyRef.onDestroy(() => this.clearAll());
  }

  /** Also called by the component's reactive permission/session effect. */
  reconcileAccess(): void {
    const session = this.session();
    if (session !== this.scope || !this.canAudit()) {
      this.clearAll();
      this.scope = session;
    } else if (!this.isAdmin()) {
      this.clearRelated();
    }
  }

  inspect(): void {
    this.reconcileAccess();
    const username = this.inspectorQuery().trim();
    if (!this.canAudit() || !username || this.inspectorLoading()) { return; }
    this.inspectorRequested.set(username);
    this.inspector.set(null);
    this.inspectorLoading.set(true);
    this.inspectorFailed.set(false);
    this.inspectorNotFound.set(false);
    // An explicit inspection refreshes a cached dossier, but shares a request
    // already in flight for this member with any open queue card.
    this.readContext(username, true);
  }

  toggle(username: string, location: string): void {
    this.reconcileAccess();
    if (!this.canAudit()) { return; }
    if (this.openContext() === location) {
      this.openContext.set(null);
      return;
    }
    this.openContext.set(location);
    this.readContext(username);
  }

  retryContext(username: string, beforeSuccess?: () => void): void {
    this.reconcileAccess();
    if (this.canAudit()) { this.readContext(username, true, beforeSuccess); }
  }

  private readContext(username: string, refresh = false, beforeSuccess?: () => void): void {
    if (this.contextLoading()[username] || (!refresh && this.contexts()[username])) { return; }
    const scope = this.scope;
    this.contextLoading.update((current) => put(current, username, true));
    this.requests.run('context:' + username, this.api.memberContext(username), {
      next: (context) => {
        if (!this.contextAllowed(scope)) { return; }
        beforeSuccess?.();
        this.contexts.update((current) => put(current, username, context));
        this.contextLoading.update((current) => remove(current, username));
        this.contextFailed.update((current) => remove(current, username));
        if (this.inspectorLoading() && this.inspectorRequested() === username) {
          this.inspector.set(username);
          this.inspectorLoading.set(false);
        }
      },
      error: (error: unknown) => {
        if (!this.contextAllowed(scope)) { return; }
        this.contextLoading.update((current) => remove(current, username));
        this.contextFailed.update((current) => put(current, username, true));
        if (this.inspectorLoading() && this.inspectorRequested() === username) {
          this.inspector.set(null);
          this.inspectorLoading.set(false);
          this.inspectorNotFound.set(typeof error === 'object' && error !== null && 'status' in error && error.status === 404);
          this.inspectorFailed.set(true);
        }
      },
    });
  }

  loadRelated(username: string, beforeSuccess?: () => void): void {
    this.reconcileAccess();
    if (!this.canAudit() || !this.isAdmin() || this.related()[username] || this.relatedLoading()[username]) { return; }
    const scope = this.scope;
    this.relatedLoading.update((current) => put(current, username, true));
    this.relatedFailed.update((current) => remove(current, username));
    this.requests.run('related:' + username, this.api.relatedAccounts(username), {
      next: (accounts) => {
        if (!this.contextAllowed(scope) || !this.isAdmin()) { this.reconcileAccess(); return; }
        beforeSuccess?.();
        this.related.update((current) => put(current, username, accounts));
        this.relatedLoading.update((current) => remove(current, username));
      },
      error: () => {
        if (!this.contextAllowed(scope) || !this.isAdmin()) { this.reconcileAccess(); return; }
        this.relatedLoading.update((current) => remove(current, username));
        this.relatedFailed.update((current) => put(current, username, true));
      },
    });
  }

  private contextAllowed(scope: number | undefined): boolean {
    if (scope === this.scope && scope === this.session() && this.canAudit()) { return true; }
    this.reconcileAccess();
    return false;
  }

  clearRelated(): void {
    for (const username of Object.keys(this.relatedLoading())) { this.requests.cancel('related:' + username); }
    this.related.set(empty());
    this.relatedLoading.set(empty());
    this.relatedFailed.set(empty());
  }

  clearAll(): void {
    for (const username of Object.keys(this.contextLoading())) { this.requests.cancel('context:' + username); }
    this.contexts.set(empty());
    this.contextLoading.set(empty());
    this.contextFailed.set(empty());
    this.openContext.set(null);
    this.inspectorQuery.set('');
    this.inspector.set(null);
    this.inspectorRequested.set('');
    this.inspectorLoading.set(false);
    this.inspectorFailed.set(false);
    this.inspectorNotFound.set(false);
    this.clearRelated();
  }
}
