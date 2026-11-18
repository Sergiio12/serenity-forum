import {
  ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, HostListener, OnChanges,
  computed, effect, inject, input, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Observer, tap } from 'rxjs';

import { ProfilePost, ProfilePostComment } from '../../core/models/api.models';
import { AuthStore } from '../../core/auth-store';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { SupportNudgeService } from '../../core/support-nudge.service';
import { problemMessage } from '../../core/problem-detail';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { ReturnFocusDirective } from '../../shared/focus-on-show/return-focus.directive';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { DeferredReportFeedback } from '../../shared/report-dialog/deferred-report-feedback';
import { ReportDialogComponent, ReportSubmission } from '../../shared/report-dialog/report-dialog.component';
import { renderRichText } from '../../shared/rich-text';
import { likeSummary, xenDate } from './profile-format';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { guardPendingResult } from '../../shared/busy/guard-pending-result';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { StableImeSubmitDirective } from '../../shared/keyboard/stable-ime-submit.directive';
import { moderationSession } from '../moderation/moderation-session';
import {
  ProfileWallOperations, wallActor, wallCommentLikeAction, wallPostKey, wallPublishKey, wallReportKey, wallTarget,
} from './profile-wall-operations';

interface WallScope { username: string; session: number; actor: string | null; signal: AbortSignal }

/** Public wall: reads and drafts belong to a profile and signed-in session. */
@Component({
  selector: 'app-profile-wall',
  standalone: true,
  imports: [BusyDirective, StableImeSubmitDirective, TPipe, AppIconComponent, RouterLink, FormsModule, AvatarComponent, RankBadgeComponent, MemberHoverDirective,
    PostEditorComponent, ReportDialogComponent, FocusOnShowDirective, ReturnFocusDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-wall.component.html',
  styleUrl: './profile-wall.component.scss',
})
export class ProfileWallComponent implements OnChanges {
  private static readonly COMMENT_PREVIEW = 3;

  private readonly api = inject(ForumApi);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);
  private readonly deferredReports = new DeferredReportFeedback(this.toast);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroy = inject(DestroyRef);
  private readonly rowFocus = new RowFocus('#profile-wall', this.document);
  private readonly supportNudge = inject(SupportNudgeService);
  private readonly confirm = inject(ConfirmService);
  private readonly requests = new LatestRequests(this.destroy);
  private readonly operations = inject(ProfileWallOperations);
  readonly auth = inject(AuthStore);

  readonly username = input.required<string>();
  private readonly scope = signal<WallScope | null>(null);
  private controller = new AbortController();
  private moderatorController = new AbortController();
  private moderator = false;
  private readonly items = signal<ProfilePost[]>([]);
  private readonly editTarget = signal<number | null>(null);
  private readonly commentTarget = signal<number | null>(null);
  private readonly reportTarget = signal<number | null>(null);
  private editGeneration = 0;
  private commentGeneration = 0;
  private reportGeneration = 0;
  private failedReset = true;

  readonly posts = computed(() => this.canShow() ? this.items() : []);
  readonly total = signal(0);
  readonly page = signal(0);
  readonly loaded = signal(false);
  readonly loading = signal(false);
  readonly failed = signal(false);
  private readonly exhausted = signal(false);
  readonly complete = computed(() => this.loaded() && (this.posts().length >= this.total() || this.exhausted()));
  readonly composer = signal('');
  readonly publishError = signal<string | null>(null);
  readonly sending = computed(() => this.operations.pending.busy(wallPublishKey(this.username())));
  readonly draftFailed = computed(() => this.canShow() && this.operations.draftFailed(this.username()));

  readonly commentingOn = computed(() => this.canShow() ? this.commentTarget() : null);
  readonly commentDraft = signal('');
  readonly editingPostId = computed(() => {
    const post = this.findPost(this.editTarget());
    return post && this.canEdit(post) ? post.id : null;
  });
  readonly editDraft = signal('');
  readonly reportingPostId = computed(() => {
    const post = this.findPost(this.reportTarget());
    return post && this.canReport(post) ? post.id : null;
  });
  readonly reportSending = computed(() => {
    const id = this.reportingPostId();
    return id !== null && this.operations.pending.busy(wallReportKey(id));
  });
  readonly reportError = signal<string | null>(null);
  readonly expandedPosts = signal<Set<number>>(new Set());

  protected readonly renderRichText = renderRichText;
  protected readonly xenDate = (iso: string) => xenDate(iso, this.i18n.t.bind(this.i18n), this.i18n.locale());
  protected readonly likeSummary = (names: string[], total: number) => likeSummary(names, total, this.i18n.t.bind(this.i18n));

  constructor() {
    this.operations.changed.pipe(takeUntilDestroyed(this.destroy)).subscribe((target) => {
      const scope = this.scope();
      if (!this.current(scope) || target !== wallTarget(scope!.username)) { return; }
      this.composer.set(this.operations.draft(scope!.username));
      this.load(true, true);
    });
    effect(() => {
      const username = this.username();
      const session = moderationSession(this.auth);
      const actor = wallActor(this.auth);
      const moderator = this.auth.canModerateContent();
      untracked(() => this.reconcile(username, session, actor, moderator));
    });
    this.destroy.onDestroy(() => {
      const scope = this.scope();
      if (scope && this.sameSession(scope)) { this.operations.saveDraft(scope.username, this.composer()); }
      this.controller.abort(); this.moderatorController.abort(); this.rowFocus.cancel();
      this.deferredReports.discard(); this.scope.set(null);
    });
  }

  /** Keep the profile and selected tab when a guest signs in to write. */
  protected returnToWall(): string {
    return this.router.url.startsWith('/miembros/') ? this.router.url : `/miembros/${encodeURIComponent(this.username())}`;
  }

  ngOnChanges(): void {
    this.reconcile(this.username(), moderationSession(this.auth), wallActor(this.auth), this.auth.canModerateContent());
  }

  /** Hide the previous viewer's representation even before Angular runs its cleanup effect. */
  canShow(): boolean { return this.current(this.scope()); }

  private sameSession(scope: WallScope): boolean {
    return scope.session === moderationSession(this.auth) && scope.actor === wallActor(this.auth);
  }

  private current(scope: WallScope | null): boolean {
    return !!scope && !this.destroy.destroyed && scope === this.scope()
      && scope.username === this.username() && this.sameSession(scope);
  }

  private reconcile(username: string, session: number, actor: string | null, moderator: boolean): void {
    const previous = this.scope();
    if (previous && previous.username === username && previous.session === session && previous.actor === actor) {
      if (this.moderator && !moderator) {
        this.moderatorController.abort(); this.moderatorController = new AbortController();
      }
      this.moderator = moderator;
      const edited = this.items().find((post) => post.id === this.editTarget());
      if (edited && !this.canEdit(edited)) { this.cancelPostEdit(); }
      const reported = this.items().find((post) => post.id === this.reportTarget());
      if (reported && !this.canReport(reported)) { this.cancelReport(); }
      return;
    }
    if (previous && this.sameSession(previous)) { this.operations.saveDraft(previous.username, this.composer()); }
    this.controller.abort(); this.controller = new AbortController();
    this.moderatorController.abort(); this.moderatorController = new AbortController();
    this.requests.cancel('wall'); this.rowFocus.cancel();
    this.items.set([]); this.total.set(0); this.page.set(0);
    this.loaded.set(false); this.loading.set(false); this.failed.set(false); this.exhausted.set(false); this.failedReset = true;
    this.cancelComment(); this.cancelPostEdit(); this.cancelReport(); this.expandedPosts.set(new Set());
    this.composer.set(this.operations.draft(username)); this.publishError.set(null);
    this.moderator = moderator;
    this.scope.set({ username, session, actor, signal: this.controller.signal });
    this.load(true);
  }

  /** Escape must not also dismiss this dialog when it originated in a nested confirmation. */
  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event?: Event): void {
    const fromConfirmation = event?.composedPath().some((node) => node instanceof Element && node.matches('.confirm-dialog'));
    if (fromConfirmation || this.confirm.current() || this.document.querySelector('.confirm-dialog')) { return; }
    if (this.reportingPostId() !== null) { this.cancelReport(); }
  }

  /** A retry remains visible and focusable until its response arrives. */
  load(reset: boolean, force = false): void {
    const scope = this.scope();
    if (!this.current(scope) || (this.loading() && !force)) { return; }
    const page = reset ? 0 : this.page();
    this.failedReset = reset;
    this.loading.set(true);
    this.requests.run('wall', this.api.profileWall(scope!.username, page), {
      next: (result) => {
        if (!this.current(scope)) { return; }
        const retry = this.host.nativeElement.querySelector('.wall-retry');
        const restore = !!retry && this.document.activeElement === retry;
        if (restore) { this.rowFocus.rememberFallback(); }
        this.page.set(page + 1); this.total.set(result.totalElements);
        this.exhausted.set(page + 1 >= result.totalPages || result.items.length === 0);
        this.items.update((existing) => reset ? result.items : this.mergePosts(existing, result.items));
        this.loaded.set(true); this.loading.set(false); this.failed.set(false);
        if (restore) { this.rowFocus.settle(); }
      },
      error: () => {
        if (!this.current(scope)) { return; }
        this.loading.set(false); this.failed.set(true);
      },
    });
  }

  retry(): void { this.load(this.failedReset); }

  writeComposer(text: string): void {
    if (!this.canShow() || !this.auth.isAuthenticated()) { return; }
    this.composer.set(text); this.publishError.set(null);
    this.operations.saveDraft(this.username(), text);
  }

  publish(): void {
    if (!this.requireSession()) { return; }
    const scope = this.scope();
    const text = this.composer();
    const key = wallPublishKey(this.username());
    if (!this.current(scope) || !text.trim() || this.operations.pending.busy(key)) { return; }
    const attempt = this.operations.beginDraft(scope!.username, text);
    if (!attempt) { return; }
    this.publishError.set(null);
    const active = this.document.activeElement;
    const focused = !!active && !!this.host.nativeElement.querySelector('.wall-composer')?.contains(active);
    const operations = this.operations;
    operations.pending.run(key, 'publish', () => this.api.writeOnWall(scope!.username, text.trim()).pipe(tap({
      next: () => operations.finishDraft(attempt, true), error: () => operations.finishDraft(attempt, false),
    })), this.guard(scope!, () => true, {
      next: (post) => {
        const restore = focused && this.composer() === text && this.focusIsIn('.wall-composer');
        if (restore) { this.rowFocus.remember(['wall-post-' + post.id], 'wall-post-' + post.id); }
        this.items.update((posts) => [post, ...posts.filter((item) => item.id !== post.id)]);
        this.total.update((total) => total + 1);
        if (this.composer() === text) { this.composer.set(operations.draft(scope!.username)); }
        this.toast.success(this.i18n.t('Publicado en el muro.'));
        if (restore) { this.rowFocus.settle(); }
        if (post.supportOffered) { this.supportNudge.offer(); }
        this.refreshInFlight();
      },
      error: (error) => {
        const message = problemMessage(error, this.i18n.t('No se pudo publicar en el muro.'));
        if (this.composer() === text) { this.publishError.set(message); }
        else { this.toast.error(message); }
      },
    }));
  }

  like(post: ProfilePost): void {
    if (!this.requireSession()) { return; }
    const scope = this.scope();
    const latest = this.findPost(post.id);
    if (!this.current(scope) || !latest) { return; }
    this.operations.pending.run(wallPostKey(post.id), 'like', () => this.api.likeProfilePost(latest.publicKey || latest.id),
      this.guard(scope!, () => !!this.findPost(post.id), {
        next: (fresh) => { this.replacePost(fresh); this.refreshInFlight(); },
        error: () => this.toast.error(this.i18n.t('No se pudo registrar el «me gusta».')),
      }));
  }

  async remove(post: ProfilePost): Promise<void> {
    if (!this.requireSession()) { return; }
    const scope = this.scope();
    const latest = this.findPost(post.id);
    if (!this.current(scope) || !latest || !this.canDelete(latest)) { return; }
    const viewer = this.auth.user()!.username;
    const moderatorOnly = latest.author.username !== viewer && scope!.username !== viewer;
    const someoneElses = latest.author.username !== viewer && scope!.username === viewer;
    const valid = () => this.current(scope) && !!this.findPost(post.id) && this.canDelete(this.findPost(post.id)!);
    const signals = this.signals(scope!, moderatorOnly);
    const active = this.document.activeElement;
    const row = this.document.getElementById('wall-post-' + post.id);
    const focused = !active || active === this.document.body || !!row?.contains(active);
    const observer = this.guard(scope!, valid, {
      next: () => {
        const restore = focused && this.focusIsIn('#wall-post-' + post.id);
        // Offset pagination shifts after a deletion; reread an incomplete wall
        // rather than silently skipping the first post of the following page.
        const reread = this.loading() || !this.complete();
        if (restore) { this.rowFocus.remember(this.posts().map((item) => 'wall-post-' + item.id), 'wall-post-' + post.id); }
        this.items.update((posts) => posts.filter((candidate) => candidate.id !== post.id));
        this.total.update((total) => Math.max(0, total - 1));
        this.toast.success(this.i18n.t('Publicación eliminada.'));
        if (restore) { this.rowFocus.settle(); }
        if (reread) { this.load(true, true); }
      },
      error: () => this.toast.error(this.i18n.t('No se pudo eliminar la publicación.')),
    }, moderatorOnly);
    await this.operations.pending.confirm(wallPostKey(post.id), 'delete', () => this.confirm.confirm({
      title: this.i18n.t('Eliminar publicación del muro'),
      message: someoneElses
        ? this.i18n.t('La escribió {name} en tu muro. Desaparecerá de tu perfil y no se puede recuperar.', { name: latest.author.username })
        : this.i18n.t('La publicación desaparecerá del perfil y no se puede recuperar.'),
      confirmLabel: this.i18n.t('Eliminar'), danger: true,
    }, { isCurrent: valid, signals }), valid, () => this.api.deleteProfilePost(latest.publicKey || latest.id), observer);
  }

  /** The author, wall owner or a content moderator may remove a post. */
  canDelete(post: ProfilePost): boolean {
    const viewer = this.auth.user()?.username;
    return this.auth.isAuthenticated() && !!viewer
      && (this.auth.canModerateContent() || post.author.username === viewer || this.username() === viewer);
  }

  /** A wall owner may remove, but never rewrite, another author's words. */
  canEdit(post: ProfilePost): boolean {
    const viewer = this.auth.user()?.username;
    return this.auth.isAuthenticated() && !!viewer && (this.auth.canModerateContent() || post.author.username === viewer);
  }

  /** Guests can see the action; attempting it leads straight to sign-in. */
  canReport(post: ProfilePost): boolean {
    if (post.author.staff) { return false; }
    const viewer = this.auth.user()?.username;
    return !this.auth.isAuthenticated() || (!!viewer && post.author.username !== viewer);
  }

  postBusy(post: ProfilePost, action?: string): boolean { return this.operations.pending.busy(wallPostKey(post.id), action); }
  postBlocked(post: ProfilePost, action: string): boolean { return this.operations.pending.blocked(wallPostKey(post.id), action); }
  reportBusy(post: ProfilePost): boolean { return this.operations.pending.busy(wallReportKey(post.id)); }
  commentLikeAction(comment: ProfilePostComment): string { return wallCommentLikeAction(comment.id); }

  startPostEdit(post: ProfilePost): void {
    if (!this.requireSession()) { return; }
    const latest = this.findPost(post.id);
    if (!this.canShow() || !latest || !this.canEdit(latest) || this.postBusy(latest)) { return; }
    this.editGeneration++; this.editTarget.set(latest.id); this.editDraft.set(latest.body);
  }

  cancelPostEdit(): void { this.editGeneration++; this.editTarget.set(null); this.editDraft.set(''); }

  savePostEdit(post: ProfilePost): void {
    if (!this.requireSession()) { return; }
    const scope = this.scope();
    const latest = this.findPost(post.id);
    const text = this.editDraft();
    if (!this.current(scope) || !latest || !this.canEdit(latest) || this.editingPostId() !== post.id || !text.trim()) { return; }
    const generation = this.editGeneration;
    const moderatorOnly = latest.author.username !== this.auth.user()!.username;
    this.operations.pending.run(wallPostKey(post.id), 'edit', () => this.api.editProfilePost(latest.publicKey || latest.id, text.trim()),
      this.guard(scope!, () => !!this.findPost(post.id) && this.canEdit(this.findPost(post.id)!), {
        next: (fresh) => {
          this.replacePost(fresh);
          if (this.editGeneration === generation && this.editDraft() === text) { this.cancelPostEdit(); }
          this.refreshInFlight();
        },
        error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo guardar la edición.'))),
      }, moderatorOnly));
  }

  openReport(post: ProfilePost): void {
    if (!this.requireSession()) { return; }
    const latest = this.findPost(post.id);
    if (!this.canShow() || !latest || !this.canReport(latest) || this.reportBusy(latest)) { return; }
    this.reportGeneration++; this.reportError.set(null); this.reportTarget.set(latest.id);
  }

  cancelReport(): void {
    this.reportGeneration++; this.reportTarget.set(null); this.reportError.set(null);
    if (this.current(this.scope())) { this.deferredReports.flush(); } else { this.deferredReports.discard(); }
  }

  sendReport(report: ReportSubmission): void {
    if (!this.requireSession()) { return; }
    const scope = this.scope();
    const target = this.reportingPostId();
    const latest = this.findPost(target);
    if (!this.current(scope) || target === null || !latest || !this.canReport(latest) || this.reportBusy(latest)) { return; }
    const generation = this.reportGeneration;
    this.reportError.set(null);
    this.operations.pending.run(wallReportKey(target), 'report', () => this.api.createWallReport(target, report.reason, report.category),
      this.guard(scope!, () => !!this.findPost(target) && this.canReport(this.findPost(target)!), {
        next: () => {
          const sameDialog = this.reportGeneration === generation;
          if (sameDialog) { this.cancelReport(); }
          if (sameDialog || this.reportingPostId() === null) {
            this.toast.info(this.i18n.t('Denuncia enviada. El equipo la revisará pronto.'));
          } else {
            this.deferredReports.defer('info', this.i18n.t('Una denuncia anterior se envió. El equipo la revisará pronto.'));
          }
        },
        error: (error) => {
          const message = problemMessage(error, this.i18n.t('No se pudo enviar la denuncia.'));
          if (this.reportGeneration === generation && this.reportingPostId() === target) {
            this.reportError.set(message);
          } else if (this.reportingPostId() === null) {
            this.toast.error(message);
          } else {
            this.deferredReports.defer('error', this.i18n.t('Una denuncia anterior no se pudo enviar: {message}', { message }));
          }
        },
      }, false, false));
  }

  visibleComments(post: ProfilePost): ProfilePost['comments'] {
    return this.expandedPosts().has(post.id) ? post.comments : post.comments.slice(-ProfileWallComponent.COMMENT_PREVIEW);
  }

  hiddenComments(post: ProfilePost): number {
    return Math.max(0, post.comments.length - ProfileWallComponent.COMMENT_PREVIEW);
  }

  toggleComments(post: ProfilePost): void {
    this.expandedPosts.update((current) => {
      const next = new Set(current);
      if (next.has(post.id)) { next.delete(post.id); } else { next.add(post.id); }
      return next;
    });
  }

  openComment(post: ProfilePost): void {
    if (!this.requireSession()) { return; }
    if (!this.canShow() || !this.findPost(post.id)) { return; }
    if (this.commentingOn() === post.id) { this.cancelComment(); }
    else { this.commentGeneration++; this.commentTarget.set(post.id); this.commentDraft.set(''); }
  }

  cancelComment(): void { this.commentGeneration++; this.commentTarget.set(null); this.commentDraft.set(''); }

  submitComment(post: ProfilePost): void {
    if (!this.requireSession()) { return; }
    const scope = this.scope();
    const latest = this.findPost(post.id);
    const text = this.commentDraft();
    if (!this.current(scope) || !latest || this.commentingOn() !== post.id || !text.trim()) { return; }
    const generation = this.commentGeneration;
    this.operations.pending.run(wallPostKey(post.id), 'comment', () => this.api.commentOnWallPost(latest.publicKey || latest.id, text.trim()),
      this.guard(scope!, () => !!this.findPost(post.id), {
        next: (fresh) => {
          this.replacePost(fresh);
          if (this.commentGeneration === generation && this.commentDraft() === text) { this.cancelComment(); }
          if (fresh.supportOffered) { this.supportNudge.offer(); }
          this.refreshInFlight();
        },
        error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo publicar el comentario.'))),
      }));
  }

  likeComment(post: ProfilePost, comment: ProfilePostComment): void {
    if (!this.requireSession()) { return; }
    const scope = this.scope();
    const latest = this.findPost(post.id);
    const item = latest?.comments.find((candidate) => candidate.id === comment.id);
    if (!this.current(scope) || !latest || !item) { return; }
    this.operations.pending.run(wallPostKey(post.id), wallCommentLikeAction(comment.id),
      () => this.api.likeWallComment(item.publicKey || item.id), this.guard(scope!, () => !!this.findPost(post.id), {
        next: (fresh) => {
          this.items.update((posts) => posts.map((candidate) => candidate.id === post.id
            ? { ...candidate, comments: candidate.comments.map((entry) => entry.id === fresh.id ? fresh : entry) }
            : candidate));
          this.refreshInFlight();
        },
        error: () => this.toast.error(this.i18n.t('No se pudo registrar el «me gusta».')),
      }));
  }

  private requireSession(): boolean {
    if (this.auth.isAuthenticated()) { return true; }
    this.auth.redirectGuestToLogin();
    return false;
  }

  private findPost(id: number | null): ProfilePost | undefined {
    return id === null ? undefined : this.posts().find((post) => post.id === id);
  }

  private replacePost(fresh: ProfilePost): void {
    this.items.update((posts) => posts.map((candidate) => candidate.id === fresh.id ? fresh : candidate));
  }

  private mergePosts(existing: ProfilePost[], incoming: ProfilePost[]): ProfilePost[] {
    const seen = new Set(existing.map((post) => post.id));
    const result = [...existing];
    for (const post of incoming) {
      if (!seen.has(post.id)) { result.push(post); seen.add(post.id); }
    }
    return result;
  }

  private refreshInFlight(): void { if (this.loading()) { this.load(true, true); } }

  private focusIsIn(selector: string): boolean {
    const active = this.document.activeElement;
    return !active || active === this.document.body || !!this.host.nativeElement.querySelector(selector)?.contains(active);
  }

  private signals(scope: WallScope, moderatorOnly: boolean): AbortSignal[] {
    return moderatorOnly ? [scope.signal, this.moderatorController.signal] : [scope.signal];
  }

  private guard<T>(scope: WallScope, valid: () => boolean, observer: Partial<Observer<T>>,
    moderatorOnly = false, refresh = true) {
    const operations = this.operations;
    const target = scope.username;
    return guardPendingResult(this.signals(scope, moderatorOnly), () => this.current(scope) && valid(),
      refresh ? () => operations.invalidate(target) : () => undefined, observer);
  }
}
