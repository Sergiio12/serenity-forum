import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { problemMessage, problemStatus } from '../../core/problem-detail';
import { FeedbackService } from '../../core/feedback.service';
import { SupportNudgeService } from '../../core/support-nudge.service';
import { TagService } from '../../core/tag.service';
import { Category, NewPoll, Tag, ThreadListItem, ThreadPrefix } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { BreadcrumbsComponent, Crumb } from '../../shared/breadcrumbs/breadcrumbs.component';
import { DraftStore } from '../../core/draft-store';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService, tk } from '../../core/i18n/i18n.service';
import { ErrorFocusDirective } from '../../shared/error-focus/error-focus.directive';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * New thread editor for a board.
 */
@Component({
  selector: 'app-new-thread',
  standalone: true,
  imports: [BusyDirective, TPipe, AppIconComponent, FormsModule, RouterLink, PostEditorComponent, BreadcrumbsComponent, ErrorFocusDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-thread.component.html',
  styleUrl: './new-thread.component.scss',
})
export class NewThreadComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);
  private readonly supportNudge = inject(SupportNudgeService);
  private readonly tagService = inject(TagService);

  readonly board = signal<Category | null>(null);
  /** The slug names no board: the editor has nowhere to publish. */
  readonly notFound = signal(false);

  /** Breadcrumb trail: home » board » Nuevo hilo (board fills in when loaded). */
  crumbs(): Crumb[] {
    const board = this.board();
    return board
      ? [{ label: board.name, link: ['/c', board.slug] }, { label: this.i18n.t('Nuevo hilo') }]
      : [{ label: this.i18n.t('Nuevo hilo') }];
  }
  readonly title = signal('');
  /**
   * A plain signal on purpose: the application routes with
   * `withComponentInputBinding()`, which assigns every input of a routed
   * component from the URL parameters —`undefined` when there is none—, and a
   * `model()` is an input. The editor below is bound with `[value]` and
   * `(valueChange)`, which needs no model here.
   */
  readonly content = signal('');
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);
  readonly pollEnabled = signal(false);
  readonly sensitive = signal(false);
  readonly pollQuestion = signal('');
  readonly pollOptions = signal<string[]>(['', '']);
  readonly similar = signal<ThreadListItem[]>([]);
  readonly prefixList = signal<ThreadPrefix[]>([]);
  readonly prefix = signal('');
  readonly tagBox = signal('');
  readonly tagSuggestions = signal<Tag[]>([]);
  private readonly drafts = inject(DraftStore);
  private similarToken = 0;

  /** Guided starts for the wellbeing boards (XenForo thread prompts). */
  readonly templates = [
    {
      id: 'semana',
      label: tk('Mi semana'),
      hint: tk('Repasa los últimos siete días con calma'),
      body: tk('**Lo mejor de la semana:**\n\n**Lo más difícil:**\n\n**Cómo me he cuidado:**\n\n**Qué quiero para la próxima:**\n'),
    },
    {
      id: 'aprendido',
      label: tk('Lo que aprendí'),
      hint: tk('Comparte algo que te haya ayudado'),
      body: tk('Hoy aprendí que…\n\n**Lo que me funcionó:**\n\n**Lo que quiero recordar la próxima vez:**\n'),
    },
    {
      id: 'desahogo',
      label: tk('Necesito desahogarme'),
      hint: tk('Una guía para soltar lo que pesa'),
      body: tk('**Lo que me pesa:**\n\n**Desde cuándo:**\n\n**Lo que me gustaría que cambiara:**\n'),
    },
  ];
  readonly templateUsed = signal<string | null>(null);

  /** Whether the guided starts make sense in this board. */
  get templatesVisible(): boolean {
    const slug = this.board()?.slug ?? '';
    return ['desahogo', 'animo', 'autoestima', 'ansiedad', 'habitos'].includes(slug);
  }

  /** Fills (or appends to) the message with a guided start. */
  applyTemplate(id: string): void {
    const template = this.templates.find((t) => t.id === id);
    if (!template) {
      return;
    }
    const current = (this.content() ?? '').trim();
    this.content.set(current ? `${current}\n\n${template.body}` : template.body);
    this.templateUsed.set(id);
  }

  togglePoll(): void {
    this.pollEnabled.update((enabled) => !enabled);
  }

  /** Live suggestions while typing a tag. */
  onTagInput(value: string): void {
    this.tagBox.set(value);
    const term = value.split(',').pop()?.trim() ?? '';
    this.tagService.suggest(term).subscribe((tags) => {
      const chosen = this.tagService.parse(value).map((tag) => tag.toLowerCase());
      this.tagSuggestions.set(tags.filter((tag) => !chosen.includes(tag.slug)));
    });
  }

  /** Appends a suggestion to the comma-separated tag input. */
  chooseSuggestion(tag: Tag): void {
    const parts = this.tagBox().split(',').map((part) => part.trim()).filter((part) => part.length > 0);
    if (parts.length >= this.tagService.maxTagsPerThread) {
      return;
    }
    if (parts.length > 0 && !this.tagBox().trimEnd().endsWith(',')) {
      parts.pop();
    }
    parts.push(tag.title);
    this.onTagInput(parts.join(', ') + ', ');
  }

  /** Distinct tags typed so far (the parser already trims, dedupes and caps). */
  get tagCount(): number {
    return this.tagService.parse(this.tagBox()).length;
  }

  /** True when the input names more tags than a thread admits: the extra ones are dropped. */
  get tooManyTags(): boolean {
    return this.tagBox().split(',').filter((piece) => piece.trim().length > 0).length > this.tagService.maxTagsPerThread;
  }

  writePollOption(index: number, value: string): void {
    this.pollOptions.update((options) => options.map((option, position) => (position === index ? value : option)));
  }

  addPollOption(): void {
    this.pollOptions.update((options) => (options.length >= 10 ? options : [...options, '']));
  }

  removePollOption(index: number): void {
    this.pollOptions.update((options) => (options.length <= 2 ? options : options.filter((_, position) => position !== index)));
  }

  ngOnInit(): void {
    const slug = this.route.snapshot.paramMap.get('slug') ?? '';
    this.api.prefixes().subscribe((prefixes) => this.prefixList.set(prefixes));
    this.api.category(slug).subscribe({
      next: (group) => {
        const single = group.forums[0] ?? null;
        this.board.set(single ? { ...single, slug: group.slug, name: group.name } : null);
        const draftTitle = this.drafts.load('new.' + slug + '.title');
        const draftBody = this.drafts.load('new.' + slug + '.body');
        if (draftTitle || draftBody) {
          this.title.set(draftTitle);
          this.content.set(draftBody);
          this.toast.info(this.i18n.t('Hemos recuperado el borrador de tu hilo.'));
        }
      },
      error: (error) => {
        if (problemStatus(error) === 404) {
          this.notFound.set(true);
        } else {
          this.error.set(this.i18n.t('No pudimos cargar el foro. Comprueba tu conexión y recarga la página.'));
        }
      },
    });
  }

  /** Guarda el título y busca hilos similares mientras se escribe. */
  onTitleInput(value: string): void {
    this.title.set(value);
    this.drafts.save('new.' + (this.route.snapshot.paramMap.get('slug') ?? '') + '.title', value);
    const query = value.trim();
    this.similar.set([]);
    if (query.length < 4) {
      return;
    }
    const token = ++this.similarToken;
    setTimeout(() => {
      if (token !== this.similarToken) {
        return;
      }
      this.api.search(query).subscribe((results) => {
        if (token === this.similarToken) {
          this.similar.set(results.threads.items.slice(0, 4));
        }
      });
    }, 380);
  }

  onContentInput(value: string): void {
    // El editor puede emitir undefined al inicializar su ngModel: se normaliza
    // aquí, el único punto de escritura del modelo.
    this.content.set(value ?? '');
    this.drafts.save('new.' + (this.route.snapshot.paramMap.get('slug') ?? '') + '.body', value ?? '');
  }

  /** Grows with every submit so the error message is brought back even when its text repeats. */
  readonly attempt = signal(0);

  submit(): void {
    this.attempt.update((n) => n + 1);
    const board = this.board();
    const title = this.title().trim();
    const content = (this.content() ?? '').trim();
    if (!board || this.sending()) {
      return;
    }
    if (title.length < 5 || content.length < 10) {
      this.error.set(this.i18n.t('El título necesita al menos 5 caracteres y el mensaje al menos 10.'));
      return;
    }
    let poll: NewPoll | undefined;
    if (this.pollEnabled()) {
      const options = this.pollOptions().map((option) => option.trim()).filter((option) => option.length > 0);
      const question = this.pollQuestion().trim();
      if (question.length < 3 || options.length < 2) {
        this.error.set(this.i18n.t('La encuesta necesita una pregunta (3+ caracteres) y al menos 2 opciones.'));
        return;
      }
      poll = { question, options };
    }
    this.sending.set(true);
    this.error.set(null);
    const tags = this.tagService.parse(this.tagBox());
    this.api.createThread(board.slug, title, content, this.sensitive(), poll, this.prefix() || null, tags).subscribe({
      next: (thread) => {
        this.drafts.save('new.' + board.slug + '.title', '');
        this.drafts.save('new.' + board.slug + '.body', '');
        this.sending.set(false);
        if (thread.posts?.items?.[0]?.supportOffered) {
          this.supportNudge.offer();
        }
        void this.router.navigate(['/t', thread.publicKey || thread.id]);
      },
      error: (err) => {
        this.sending.set(false);
        // Validation answers list what is wrong per field; the helper surfaces
        // that line instead of the generic «campos inválidos».
        this.error.set(problemMessage(err, this.i18n.t('No se pudo publicar el hilo.')));
      },
    });
  }
}