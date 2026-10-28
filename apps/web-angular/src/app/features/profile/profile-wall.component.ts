import {
  ChangeDetectionStrategy, Component, DOCUMENT, HostListener, OnChanges, computed, inject, input, signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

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
import { revealAndFocus } from '../../shared/focus-on-show/reveal-focus';
import { ReturnFocusDirective } from '../../shared/focus-on-show/return-focus.directive';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { ReportDialogComponent, ReportSubmission } from '../../shared/report-dialog/report-dialog.component';
import { renderRichText } from '../../shared/rich-text';
import { likeSummary, xenDate } from './profile-format';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * Public wall of a member profile (XenForo profile posts): the composer, the
 * posts with likes, inline edition, deletion and report, and the comments
 * under each post with their «view previous» fold. It loads itself from the
 * username it is given and reloads when that username changes; the profile
 * page only decides when the tab is visible.
 */
@Component({
  selector: 'app-profile-wall',
  standalone: true,
  imports: [BusyDirective, TPipe, AppIconComponent, RouterLink, FormsModule, AvatarComponent, RankBadgeComponent, MemberHoverDirective,
    PostEditorComponent, ReportDialogComponent, FocusOnShowDirective, ReturnFocusDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-wall.component.html',
  styleUrl: './profile-wall.component.scss',
})
export class ProfileWallComponent implements OnChanges {

  /** Comments shown per wall post before expanding ("view previous…"). */
  private static readonly COMMENT_PREVIEW = 3;

  private readonly api = inject(ForumApi);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(FeedbackService);
  /** Tras eliminar un mensaje del muro el foco pasa al vecino, o al propio muro si no queda ninguno. */
  private readonly rowFocus = new RowFocus('#profile-wall', inject(DOCUMENT));
  private readonly supportNudge = inject(SupportNudgeService);
  private readonly confirm = inject(ConfirmService);
  readonly auth = inject(AuthStore);

  /** Owner of the wall. */
  readonly username = input.required<string>();

  readonly posts = signal<ProfilePost[]>([]);
  readonly total = signal(0);
  readonly page = signal(0);
  readonly complete = computed(() => this.posts().length >= this.total());
  readonly composer = signal('');
  readonly sending = signal(false);

  readonly commentingOn = signal<number | null>(null);
  readonly commentDraft = signal('');

  /** Inline edit state of a wall post (author or staff). */
  readonly editingPostId = signal<number | null>(null);
  readonly editDraft = signal('');

  /** Report dialog state for a wall post. */
  readonly reportingPostId = signal<number | null>(null);
  /** A report is on its way: the dialog button waits and a second Enter does nothing. */
  readonly reportSending = signal(false);

  /** Wall posts whose comment list the reader expanded. */
  readonly expandedPosts = signal<Set<number>>(new Set());

  protected readonly renderRichText = renderRichText;
  protected readonly xenDate = (iso: string) => xenDate(iso, this.i18n.t.bind(this.i18n), this.i18n.locale());
  protected readonly likeSummary = (names: string[], total: number) => likeSummary(names, total, this.i18n.t.bind(this.i18n));

  /** Keep the profile and any selected tab when the guest signs in to write. */
  protected returnToWall(): string {
    return this.router.url.startsWith('/miembros/') ? this.router.url : `/miembros/${encodeURIComponent(this.username())}`;
  }

  ngOnChanges(): void {
    this.posts.set([]);
    this.page.set(0);
    this.commentingOn.set(null);
    this.editingPostId.set(null);
    this.load(true);
  }

  /** Escape closes the report dialog, like every other overlay of the page. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.reportingPostId() !== null) {
      this.cancelReport();
    }
  }

  load(reset: boolean): void {
    const page = reset ? 0 : this.page();
    this.api.profileWall(this.username(), page).subscribe({
      next: (result) => {
        this.page.set(page + 1);
        this.total.set(result.totalElements);
        this.posts.update((posts) => reset ? result.items : [...posts, ...result.items]);
      },
      error: () => this.toast.error(this.i18n.t('No se pudo cargar el muro.')),
    });
  }

  publish(): void {
    const body = this.composer().trim();
    if (body.length === 0 || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.api.writeOnWall(this.username(), body).subscribe({
      next: (post) => {
        this.posts.update((posts) => [post, ...posts]);
        this.total.update((total) => total + 1);
        this.composer.set('');
        this.sending.set(false);
        this.toast.success(this.i18n.t('Publicado en el muro.'));
        // The publish button is disabled again (empty box): the focus moves to the new message instead of <body>.
        setTimeout(() => revealAndFocus('wall-post-' + post.id), 60);
        if (post.supportOffered) {
          this.supportNudge.offer();
        }
      },
      error: (error) => {
        this.sending.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo publicar en el muro.')));
      },
    });
  }

  like(post: ProfilePost): void {
    if (!this.auth.isAuthenticated()) {
      this.auth.redirectGuestToLogin();
      return;
    }
    this.api.likeProfilePost(post.publicKey || post.id).subscribe({
      next: (fresh) => this.replacePost(fresh),
      error: () => this.toast.error(this.i18n.t('No se pudo registrar el «me gusta».')),
    });
  }

  async remove(post: ProfilePost): Promise<void> {
    const viewer = this.auth.user()?.username;
    // The owner taking down somebody else's words (S-95) is told whose they are.
    const someoneElses = post.author.username !== viewer && this.username() === viewer;
    const ok = await this.confirm.confirm({
      title: this.i18n.t('Eliminar publicación del muro'),
      message: someoneElses
        ? this.i18n.t('La escribió {name} en tu muro. Desaparecerá de tu perfil y no se puede recuperar.', { name: post.author.username })
        : this.i18n.t('La publicación desaparecerá del perfil y no se puede recuperar.'),
      confirmLabel: this.i18n.t('Eliminar'),
      danger: true,
    });
    if (!ok) {
      return;
    }
    this.api.deleteProfilePost(post.publicKey || post.id).subscribe({
      next: () => {
        this.rowFocus.remember(this.posts().map((item) => 'wall-post-' + item.id), 'wall-post-' + post.id);
        this.posts.update((posts) => posts.filter((candidate) => candidate.id !== post.id));
        this.total.update((total) => Math.max(0, total - 1));
        this.toast.success(this.i18n.t('Publicación eliminada.'));
        this.rowFocus.settle();
      },
      error: () => this.toast.error(this.i18n.t('No se pudo eliminar la publicación.')),
    });
  }

  /** True when the reader can delete the wall post: its author, the wall owner (S-95) or the staff. */
  canDelete(post: ProfilePost): boolean {
    const viewer = this.auth.user()?.username;
    return this.auth.isStaff() || post.author.username === viewer || this.username() === viewer;
  }

  /** Editing stays with the author or the staff: the owner removes, never rewrites, other people's words. */
  canEdit(post: ProfilePost): boolean {
    return this.auth.isStaff() || post.author.username === this.auth.user()?.username;
  }

  /** The team cannot be reported and nobody reports their own content. */
  canReport(post: ProfilePost): boolean {
    const viewer = this.auth.user()?.username;
    return !!viewer && !post.author.staff && post.author.username !== viewer;
  }

  // ---- Edición en línea de la publicación del muro ----

  startPostEdit(post: ProfilePost): void {
    this.editingPostId.set(post.id);
    this.editDraft.set(post.body);
  }

  cancelPostEdit(): void {
    this.editingPostId.set(null);
    this.editDraft.set('');
  }

  savePostEdit(post: ProfilePost): void {
    const body = this.editDraft().trim();
    if (body.length === 0) {
      return;
    }
    this.api.editProfilePost(post.publicKey || post.id, body).subscribe({
      next: (fresh) => {
        this.editingPostId.set(null);
        this.replacePost(fresh);
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo guardar la edición.'))),
    });
  }

  // ---- Denuncia de una publicación del muro ----

  openReport(post: ProfilePost): void {
    this.reportingPostId.set(post.id);
  }

  cancelReport(): void {
    this.reportingPostId.set(null);
  }

  /** The dialog has validated the report; the wall only knows which publication it is about. */
  sendReport(report: ReportSubmission): void {
    const target = this.reportingPostId();
    if (target === null) {
      return;
    }
    if (this.reportSending()) {
      return;
    }
    this.reportSending.set(true);
    this.api.createWallReport(target, report.reason, report.category).subscribe({
      next: () => {
        this.reportSending.set(false);
        this.reportingPostId.set(null);
        this.toast.info(this.i18n.t('Denuncia enviada. El equipo la revisará pronto.'));
      },
      error: () => {
        this.reportSending.set(false);
        this.toast.error(this.i18n.t('No se pudo enviar la denuncia.'));
      },
    });
  }

  // ---- Comentarios (XF: mostrar los últimos, expandir) ----

  /** Comments the reader sees: the last few until they ask for the rest. */
  visibleComments(post: ProfilePost): ProfilePost['comments'] {
    if (this.expandedPosts().has(post.id)) {
      return post.comments;
    }
    return post.comments.slice(-ProfileWallComponent.COMMENT_PREVIEW);
  }

  /** How many older comments are folded when the list is collapsed. */
  hiddenComments(post: ProfilePost): number {
    return Math.max(0, post.comments.length - ProfileWallComponent.COMMENT_PREVIEW);
  }

  toggleComments(post: ProfilePost): void {
    this.expandedPosts.update((current) => {
      const next = new Set(current);
      if (next.has(post.id)) {
        next.delete(post.id);
      } else {
        next.add(post.id);
      }
      return next;
    });
  }

  /** Opens (or closes) the inline comment composer of a wall post. */
  openComment(post: ProfilePost): void {
    if (!this.auth.isAuthenticated()) {
      this.auth.redirectGuestToLogin();
      return;
    }
    if (this.commentingOn() === post.id) {
      this.commentingOn.set(null);
    } else {
      this.commentingOn.set(post.id);
      this.commentDraft.set('');
    }
  }

  /** Posts the draft comment and refreshes the post thread. */
  submitComment(post: ProfilePost): void {
    const body = this.commentDraft().trim();
    if (body.length === 0) {
      return;
    }
    this.api.commentOnWallPost(post.publicKey || post.id, body).subscribe({
      next: (fresh) => {
        this.replacePost(fresh);
        this.commentingOn.set(null);
        this.commentDraft.set('');
        if (fresh.supportOffered) {
          this.supportNudge.offer();
        }
      },
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo publicar el comentario.'))),
    });
  }

  /** Toggles the viewer's like on a comment and updates the post thread. */
  likeComment(post: ProfilePost, comment: ProfilePostComment): void {
    if (!this.auth.isAuthenticated()) {
      this.auth.redirectGuestToLogin();
      return;
    }
    this.api.likeWallComment(comment.publicKey || comment.id).subscribe({
      next: (freshComment) => {
        this.posts.update((posts) => posts.map((candidate) => candidate.id === post.id
          ? { ...candidate, comments: candidate.comments.map((c) => c.id === freshComment.id ? freshComment : c) }
          : candidate));
      },
      error: () => this.toast.error(this.i18n.t('No se pudo registrar el «me gusta».')),
    });
  }

  private replacePost(fresh: ProfilePost): void {
    this.posts.update((posts) => posts.map((candidate) => candidate.id === fresh.id ? fresh : candidate));
  }
}
