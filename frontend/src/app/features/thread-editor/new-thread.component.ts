import { ChangeDetectionStrategy, Component, OnInit, inject, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { ToastService } from '../../core/toast.service';
import { TagService } from '../../core/tag.service';
import { Category, NewPoll, Tag, ThreadListItem, ThreadPrefix } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { DraftStore } from '../../core/draft-store';

/**
 * New thread editor for a board.
 */
@Component({
  selector: 'app-new-thread',
  standalone: true,
  imports: [AppIconComponent, FormsModule, RouterLink, PostEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-thread.component.html',
  styleUrl: './new-thread.component.scss',
})
export class NewThreadComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly tagService = inject(TagService);

  readonly board = signal<Category | null>(null);
  readonly title = signal('');
  readonly content = model('');
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);
  readonly pollEnabled = signal(false);
  readonly pollQuestion = signal('');
  readonly pollOptions = signal<string[]>(['', '']);
  readonly similar = signal<ThreadListItem[]>([]);
  readonly prefixList = signal<ThreadPrefix[]>([]);
  readonly prefix = signal('');
  readonly tagBox = signal('');
  readonly tagSuggestions = signal<Tag[]>([]);
  private readonly drafts = inject(DraftStore);
  private similarToken = 0;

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

  /** True when the typed tags exceed the per-thread limit. */
  get tooManyTags(): boolean {
    return this.tagService.parse(this.tagBox()).length >= this.tagService.maxTagsPerThread;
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
          this.toast.info('Hemos recuperado el borrador de tu hilo.');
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
    this.content.set(value);
    this.drafts.save('new.' + (this.route.snapshot.paramMap.get('slug') ?? '') + '.body', value);
  }

  submit(): void {
    const board = this.board();
    const title = this.title().trim();
    const content = this.content().trim();
    if (!board || this.sending()) {
      return;
    }
    if (title.length < 5 || content.length < 10) {
      this.error.set('El título necesita al menos 5 caracteres y el mensaje al menos 10.');
      return;
    }
    let poll: NewPoll | undefined;
    if (this.pollEnabled()) {
      const options = this.pollOptions().map((option) => option.trim()).filter((option) => option.length > 0);
      const question = this.pollQuestion().trim();
      if (question.length < 3 || options.length < 2) {
        this.error.set('La encuesta necesita una pregunta (3+ caracteres) y al menos 2 opciones.');
        return;
      }
      poll = { question, options };
    }
    this.sending.set(true);
    this.error.set(null);
    const tags = this.tagService.parse(this.tagBox());
    this.api.createThread(board.slug, title, content, poll, this.prefix() || null, tags).subscribe({
      next: (thread) => {
        this.drafts.save('new.' + board.slug + '.title', '');
        this.drafts.save('new.' + board.slug + '.body', '');
        this.sending.set(false);
        this.toast.info('Hilo publicado. ¡Gracias por compartir!');
        void this.router.navigate(['/t', thread.id]);
      },
      error: (err) => {
        this.sending.set(false);
        const detail = (err as { error?: { detail?: string } }).error?.detail;
        this.error.set(detail ?? 'No se pudo publicar el hilo.');
      },
    });
  }
}