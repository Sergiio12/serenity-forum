import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

import {
  CategoryGroup,
  Post,
  ReportCategory,
  Tag,
  ThreadDetail,
  ThreadPrefix,
  ReactionKind,
  ThreadListItem,} from '../../core/models/api.models';
import { ConfirmService } from '../../core/confirm.service';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { ToastService } from '../../core/toast.service';
import { TagService } from '../../core/tag.service';
import { MultiQuoteService } from '../../core/multi-quote.service';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { RankBadgeComponent } from '../../shared/rank-badge/rank-badge.component';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { PresenceDotComponent } from '../../shared/presence-dot/presence-dot.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { ThreadIconsComponent } from '../../shared/thread-icons/thread-icons.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { DraftStore } from '../../core/draft-store';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { renderRichText } from '../../shared/rich-text';
import { PollBoxComponent } from './poll-box.component';
import { PrefixBadgeComponent } from '../../shared/prefix-badge/prefix-badge.component';
import { TagChipComponent } from '../../shared/tag-chip/tag-chip.component';
import { EditHistoryDialogComponent } from '../../shared/edit-history-dialog/edit-history-dialog.component';

/**
 * Thread page: chronological messages with author cards, likes, replies,
 * watching and staff moderation — the heart of the XenForo experience.
 */
const REACTION_META: Record<ReactionKind, { icon: string; label: string }> = {
  LIKE: { icon: 'thumb-up', label: 'Me gusta' },
  LOVE: { icon: 'heart', label: 'Me encanta' },
  HAHA: { icon: 'laugh', label: 'Jaja' },
  WOW: { icon: 'wow', label: 'Guau' },
  SAD: { icon: 'sad', label: 'Triste' },
  ANGRY: { icon: 'angry', label: 'Enfadado' },
};

const REACTION_KINDS: ReactionKind[] = ['LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY'];

/** Reason chips of the report dialog, mirroring XenForo's report reasons. */
const REPORT_CATEGORIES: ReadonlyArray<{
  value: ReportCategory;
  label: string;
  hint: string;
}> = [
  { value: 'RULE_BREAK', label: 'Rompe las normas', hint: 'Faltas de respeto, contenido inadecuado…' },
  { value: 'SPAM', label: 'Spam o publicidad', hint: 'Promoción, bots, enlaces engañosos…' },
] as const;

@Component({
  selector: 'app-thread',
  standalone: true,
  imports: [RouterLink, FormsModule, AvatarComponent, PaginationComponent, RankBadgeComponent, RelativeTimePipe,
    PresenceDotComponent, MemberHoverDirective,
    ThreadIconsComponent, PollBoxComponent, AppIconComponent, PostEditorComponent, PrefixBadgeComponent,
    TagChipComponent, EditHistoryDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thread.component.html',
  styleUrl: './thread.component.scss',
})
export class ThreadComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  readonly auth = inject(AuthStore);
  private readonly drafts = inject(DraftStore);
  private readonly tagService = inject(TagService);
  readonly multiQuote = inject(MultiQuoteService);

  readonly reactionKinds = REACTION_KINDS;
  readonly similar = signal<ThreadListItem[]>([]);
  readonly reactionPickerFor = signal<number | null>(null);
  readonly prefixOptions = signal<ThreadPrefix[]>([]);
  readonly decorateOpen = signal(false);
  readonly prefixChoice = signal('');
  readonly tagBox = signal('');
  readonly tagSuggestions = signal<Tag[]>([]);
  readonly revealedIgnored = signal<ReadonlySet<number>>(new Set());
  readonly historyPostId = signal<number | null>(null);

  readonly thread = signal<ThreadDetail | null>(null);
  readonly currentPage = signal(0);
  readonly loading = signal(true);
  readonly replyBox = signal('');
  readonly editingPostId = signal<number | null>(null);
  readonly editBox = signal('');
  readonly editReasonBox = signal('');
  readonly sending = signal(false);
  readonly staffPanelOpen = signal(false);
  readonly renameBox = signal('');
  readonly boards = signal<CategoryGroup[]>([]);
  readonly moveTarget = signal('');
  readonly reportingPostId = signal<number | null>(null);
  readonly reportReason = signal('');
  readonly reportCategory = signal<ReportCategory>('RULE_BREAK');
  readonly reportCategories = REPORT_CATEGORIES;
  protected readonly renderRichText = renderRichText;

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const id = Number(params.get('id'));
      if (Number.isFinite(id) && id > 0) {
        this.load(id, 0);
        this.api.similarThreads(id, 5)
            .subscribe((list) => this.similar.set(list), () => this.similar.set([]));
      }
    });
    if (this.auth.isStaff()) {
      this.api.categories().subscribe((tree) => this.boards.set(tree));
    }
    this.api.prefixes().subscribe((prefixes) => this.prefixOptions.set(prefixes));
  }

  // ---- Prefijo y etiquetas del hilo (autor o equipo) ----

  /** Whether the viewer may change the prefix and the tags of the thread. */
  canDecorate(): boolean {
    const current = this.thread();
    return !!current && (this.auth.isStaff() || this.auth.user()?.username === current.author.username);
  }

  /** Opens the decoration editor with the current values. */
  openDecorate(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    this.prefixChoice.set(current.prefix?.key ?? '');
    this.tagBox.set(this.tagService.format(current.tags.map((tag) => tag.title)));
    this.decorateOpen.set(true);
  }

  /** Live suggestions for the tag input of the editor. */
  onDecorateTagInput(value: string): void {
    this.tagBox.set(value);
    const term = value.split(',').pop()?.trim() ?? '';
    this.tagService.suggest(term).subscribe((tags) => {
      const chosen = this.tagService.parse(value).map((tag) => tag.toLowerCase());
      this.tagSuggestions.set(tags.filter((tag) => !chosen.includes(tag.slug)));
    });
  }

  /** Saves prefix and tags and refreshes the thread header. */
  saveDecorate(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const prefix = this.prefixChoice() || null;
    const tags = this.tagService.parse(this.tagBox());
    this.api.setThreadPrefix(current.id, prefix).subscribe({
      next: () => {
        this.api.setThreadTags(current.id, tags).subscribe({
          next: () => {
            this.decorateOpen.set(false);
            this.toast.info('Apariencia del hilo actualizada.');
            this.load(current.id, this.currentPage());
          },
          error: (error) => this.toast.error(this.messageOf(error, 'No se pudieron guardar las etiquetas.')),
        });
      },
      error: (error) => this.toast.error(this.messageOf(error, 'No se pudo guardar el prefijo.')),
    });
  }

  /** True when the decoration editor holds more tags than allowed. */
  get decorateTooManyTags(): boolean {
    return this.tagService.parse(this.tagBox()).length >= this.tagService.maxTagsPerThread;
  }

  // ---- Multi-cita (respuesta múltiple) ----

  /** Toggles a message inside the multi-quote selection. */
  toggleQuoted(post: Post): void {
    this.multiQuote.toggle(post);
  }

  /** Pours every selected message into the composer as quotes. */
  insertQuotes(): void {
    const quotes = this.multiQuote.renderQuotes();
    if (!quotes) {
      return;
    }
    const existing = this.replyBox();
    this.replyBox.set(existing.trim().length > 0 ? existing + '\n' + quotes : quotes);
    this.multiQuote.clear();
    document.getElementById('reply-textarea')?.focus();
  }

  // ---- Miembros ignorados ----

  /** Whether a collapsed (ignored) message is temporarily revealed. */
  isRevealed(post: Post): boolean {
    return this.revealedIgnored().has(post.id);
  }

  /** Shows an ignored message after its placeholder. */
  revealIgnored(post: Post): void {
    this.revealedIgnored.update((current) => new Set(current).add(post.id));
  }

  // ---- Historial de ediciones ----

  /** Opens the edit history dialog of a message. */
  openHistory(post: Post): void {
    this.historyPostId.set(post.id);
  }

  /** Applies a restored revision to the visible page. */
  onRevisionRestored(updated: Post): void {
    this.replacePost(updated);
    this.historyPostId.set(null);
  }

  /** Staff: pins/unpins the message; pinned posts lead the thread. */
  async togglePin(post: Post): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: post.pinned ? 'Desanclar mensaje' : 'Anclar mensaje',
      message: post.pinned
        ? 'El mensaje volverá a su posición cronológica.'
        : 'El mensaje quedará fijado al principio del hilo para todos.',
      confirmLabel: post.pinned ? 'Desanclar' : 'Anclar',
    });
    if (!confirmed) {
      return;
    }
    this.api.togglePinPost(post.id).subscribe({
      next: (result) => {
        post.pinned = result.pinned;
        this.toast.info(result.pinned ? 'Mensaje fijado en el hilo.' : 'Mensaje desfijado.');
      },
      error: () => this.toast.error('No se pudo cambiar el fijado del mensaje.'),
    });
  }

  /** Staff: quick action that sends the message to the queue as spam. */
  async flagSpam(post: Post): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Marcar como spam',
      message: 'Se abrirá una denuncia automática y el mensaje quedará señalado para el equipo.',
      confirmLabel: 'Marcar spam',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.flagPostAsSpam(post.id).subscribe({
      next: () => this.toast.info('Mensaje marcado como spam y enviado a la cola de revisión.'),
      error: () => this.toast.error('No se pudo marcar como spam.'),
    });
  }

  react(post: Post, type: ReactionKind): void {
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login']);
      return;
    }
    this.api.react(post.id, type).subscribe({
      next: (result) => {
        post.reactionScore = result.reactionScore;
        post.myReaction = result.myReaction;
        post.reactions = result.reactions;
        this.reactionPickerFor.set(null);
      },
      error: () => this.toast.error('No se pudo registrar la reacción.'),
    });
  }

  /** Icon shown for a reaction kind. */
  iconOf(type: string): string {
    return REACTION_META[type as ReactionKind]?.icon ?? 'thumb-up';
  }

  /** Visible label of a reaction kind. */
  labelOf(type: string): string {
    return REACTION_META[type as ReactionKind]?.label ?? type;
  }

  /** Count of one reaction kind inside a post (0 when absent). */
  countOf(post: Post, type: ReactionKind): number {
    return post.reactions.find((entry) => entry.type === type)?.count ?? 0;
  }

  togglePicker(post: Post): void {
    this.reactionPickerFor.update((current) => current === post.id ? null : post.id);
  }

  /** Fills the composer quoting the given message. */
  quotePost(post: Post): void {
    const quoted = post.content.split('\n').map((line) => '> ' + line).join('\n');
    this.replyBox.set('> @' + post.author.username + ' escribió:\n' + quoted + '\n\n');
    document.getElementById('reply-textarea')?.focus();
  }

  sendReply(): void {
    const content = this.replyBox().trim();
    const current = this.thread();
    if (!content || !current) {
      return;
    }
    this.sending.set(true);
    this.api.reply(current.id, content).subscribe({
      next: () => {
        this.drafts.save('reply.' + current.id, '');
        this.replyBox.set('');
        this.sending.set(false);
        this.toast.info('Mensaje publicado.');
        this.load(current.id, this.lastPage());
      },
      error: (error) => {
        this.sending.set(false);
        this.toast.error(this.messageOf(error, 'No se pudo publicar la respuesta.'));
      },
    });
  }

  toggleWatch(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    this.api.toggleWatch(current.id).subscribe({
      next: (result) => {
        current.watching = result.watching;
        this.toast.info(result.watching ? 'Hilo vigilado. Te avisaremos en "Vigilados".' : 'Vigilancia retirada.');
      },
      error: () => this.toast.error('No se pudo cambiar la vigilancia.'),
    });
  }

  toggleBookmark(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    this.api.toggleBookmark(current.id).subscribe({
      next: (result) => {
        current.bookmarked = result.bookmarked;
        this.toast.info(result.bookmarked
          ? 'Hilo guardado en "Marcadores".'
          : 'Marcador retirado.');
      },
      error: () => this.toast.error('No se pudo guardar el marcador.'),
    });
  }

  async moderate(sticky: boolean, locked: boolean): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: sticky ? 'Fijar hilo' : 'Dejar de fijar',
      message: locked
        ? 'Además, el hilo quedará cerrado y no admitirá más respuestas.'
        : 'El hilo se mostrará al principio de su foro.',
      confirmLabel: 'Aplicar',
    });
    if (!confirmed) {
      return;
    }
    const current = this.thread();
    if (!current) {
      return;
    }
    this.api.moderate(current.id, sticky, locked).subscribe({
      next: () => this.load(current.id, this.currentPage()),
      error: () => this.toast.error('Acción de moderación rechazada.'),
    });
  }

  toggleStaffPanel(): void {
    const current = this.thread();
    this.staffPanelOpen.update((open) => !open);
    this.renameBox.set(current?.title ?? '');
    this.moveTarget.set(current?.categorySlug ?? '');
  }

  applyRename(): void {
    const current = this.thread();
    const title = this.renameBox().trim();
    if (!current || title.length < 5) {
      this.toast.error('El título necesita al menos 5 caracteres.');
      return;
    }
    this.api.renameThread(current.id, title).subscribe({
      next: (updated) => {
        this.staffPanelOpen.set(false);
        this.toast.info('Hilo renombrado.');
        this.thread.set(updated);
      },
      error: () => this.toast.error('No se pudo renombrar el hilo.'),
    });
  }

  applyMove(): void {
    const current = this.thread();
    const target = this.moveTarget();
    if (!current || !target || target === current.categorySlug) {
      return;
    }
    this.api.moveThread(current.id, target).subscribe({
      next: () => {
        this.staffPanelOpen.set(false);
        this.toast.info('Hilo movido de foro.');
        this.load(current.id, this.currentPage());
      },
      error: () => this.toast.error('No se pudo mover el hilo.'),
    });
  }

  async removeThread(): Promise<void> {
    const current = this.thread();
    if (!current) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: 'Eliminar hilo',
      message: 'El hilo desaparecerá para los miembros, pero podrás restaurarlo desde aquí.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.deleteThread(current.id, 'Eliminado desde el hilo').subscribe({
      next: () => {
        this.toast.info('Hilo eliminado. Puedes restaurarlo.');
        this.load(current.id, this.currentPage());
      },
      error: () => this.toast.error('No se pudo eliminar el hilo.'),
    });
  }

  async restoreThread(): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: 'Restaurar hilo',
      message: 'El hilo volverá a ser visible para todos los miembros.',
      confirmLabel: 'Restaurar',
    });
    if (!confirmed) {
      return;
    }
    const current = this.thread();
    if (!current) {
      return;
    }
    this.api.restoreThread(current.id).subscribe({
      next: () => {
        this.toast.info('Hilo restaurado.');
        this.load(current.id, this.currentPage());
      },
      error: () => this.toast.error('No se pudo restaurar el hilo.'),
    });
  }

  askReport(post: Post): void {
    if (!this.auth.isAuthenticated()) {
      void this.router.navigate(['/login']);
      return;
    }
    this.reportingPostId.set(post.id);
    this.reportReason.set('');
    this.reportCategory.set('RULE_BREAK');
  }

  cancelReport(): void {
    this.reportingPostId.set(null);
  }

  sendReport(): void {
    const postId = this.reportingPostId();
    const reason = this.reportReason().trim();
    if (postId === null || reason.length < 5) {
      this.toast.error('Explica el motivo con al menos 5 caracteres.');
      return;
    }
    this.api.createReport(postId, reason, this.reportCategory()).subscribe({
      next: () => {
        this.reportingPostId.set(null);
        this.toast.info('Denuncia enviada. El equipo la revisará pronto.');
      },
      error: () => this.toast.error('No se pudo enviar la denuncia.'),
    });
  }

  // ---- Mejor respuesta (hilo resuelto) ----
  canSolve(post: Post): boolean {
    const current = this.thread();
    if (!current || current.bestAnswerPostId === post.id || current.posts.items[0]?.id === post.id) {
      return false;
    }
    return this.auth.isStaff() || this.auth.user()?.username === current.author.username;
  }

  markSolution(post: Post): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    this.api.setBestAnswer(current.id, post.id).subscribe({
      next: () => {
        this.toast.info('Respuesta marcada como solución.');
        this.load(current.id, this.currentPage());
      },
      error: () => this.toast.error('No se pudo marcar la solución.'),
    });
  }

  clearSolution(): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    this.api.clearBestAnswer(current.id).subscribe({
      next: () => {
        this.toast.info('Solución retirada.');
        this.load(current.id, this.currentPage());
      },
      error: () => this.toast.error('No se pudo retirar la solución.'),
    });
  }

  // ---- Enlace permanente al mensaje ----
  sharePost(post: Post): void {
    const url = window.location.origin + window.location.pathname + '#post-' + post.id;
    void navigator.clipboard?.writeText(url);
    this.toast.info('Enlace del mensaje copiado.');
  }

  // ---- Borrador de respuesta ----
  onReplyInput(text: string): void {
    this.replyBox.set(text);
    const current = this.thread();
    if (current) {
      this.drafts.save('reply.' + current.id, text);
    }
  }

  startEdit(post: Post): void {
    this.editingPostId.set(post.id);
    this.editBox.set(post.content);
    this.editReasonBox.set('');
  }

  saveEdit(): void {
    const id = this.editingPostId();
    const content = this.editBox().trim();
    if (id === null || !content) {
      return;
    }
    this.api.editPost(id, content, this.editReasonBox().trim() || undefined).subscribe({
      next: (updated) => {
        this.editingPostId.set(null);
        this.toast.info('Mensaje editado.');
        this.replacePost(updated);
      },
      error: () => this.toast.error('No se pudo editar el mensaje.'),
    });
  }

  cancelEdit(): void {
    this.editingPostId.set(null);
  }

  async removePost(post: Post): Promise<void> {
    const current = this.thread();
    if (!current) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: 'Eliminar mensaje',
      message: 'Si es el único mensaje del hilo, se eliminará el hilo completo.',
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.api.deletePost(post.id).subscribe({
      next: () => {
        this.toast.info('Mensaje eliminado.');
        void this.router.navigate(['/c', current.categorySlug]);
      },
      error: () => this.toast.error('No se pudo eliminar el mensaje.'),
    });
  }

  canManage(post: Post): boolean {
    const user = this.auth.user();
    return this.auth.isStaff() || user?.username === post.author.username;
  }

  goToPage(page: number): void {
    const current = this.thread();
    if (current) {
      this.load(current.id, page);
    }
  }

  private replacePost(updated: Post): void {
    const current = this.thread();
    if (!current) {
      return;
    }
    const items = current.posts.items.map((post) => (post.id === updated.id ? updated : post));
    current.posts = { ...current.posts, items };
    this.thread.set({ ...current });
  }

  private lastPage(): number {
    const current = this.thread();
    if (!current) {
      return 0;
    }
    return Math.max(0, current.posts.totalPages - 1);
  }

  private load(id: number, page: number): void {
    this.loading.set(true);
    this.currentPage.set(page);
    this.api.thread(id, page).subscribe({
      next: (thread) => {
        this.thread.set(thread);
        this.loading.set(false);
        const draft = this.drafts.load('reply.' + id);
        if (draft && !this.replyBox().trim()) {
          this.replyBox.set(draft);
          this.toast.info('Hemos recuperado el borrador que dejaste a medio escribir.');
        }
        this.scrollToHash();
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Hilo no encontrado.');
      },
    });
  }

  private scrollToHash(): void {
    const hash = window.location.hash;
    if (!hash.startsWith('#post-')) {
      return;
    }
    setTimeout(() => {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('post-highlight');
        setTimeout(() => target.classList.remove('post-highlight'), 2400);
      }
    }, 120);
  }

  private messageOf(error: unknown, fallback: string): string {
    const detail = (error as { error?: { detail?: string } }).error?.detail;
    return detail ?? fallback;
  }
}
