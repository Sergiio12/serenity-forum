import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { Tag, ThreadDetail, ThreadPrefix } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { TagService } from '../../core/tag.service';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../../shared/busy/busy.directive';

/** What the dialog saved, for the thread header to show at once. */
export interface ThreadDecoration {
  prefix: ThreadPrefix | null;
  tags: Tag[];
}

/**
 * «Prefijo y etiquetas»: how a thread reads in the listings, edited by its
 * author or by the staff. The dialog loads the prefix catalogue only when it
 * opens —a reader who cannot decorate never asks for it— and saves prefix
 * then tags, handing the fresh values back to the page.
 */
@Component({
  selector: 'app-thread-decorate-dialog',
  standalone: true,
  imports: [BusyDirective, TPipe, AppIconComponent, FocusOnShowDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './thread-decorate-dialog.component.html',
  styleUrl: './thread-decorate-dialog.component.scss',
})
export class ThreadDecorateDialogComponent {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly tagService = inject(TagService);
  private readonly toast = inject(FeedbackService);

  /** Thread being decorated; its current prefix and tags seed the form. */
  readonly thread = input.required<ThreadDetail>();
  /** Prefix and tags as the server stored them. */
  readonly saved = output<ThreadDecoration>();
  /** The member closed the dialog without saving. */
  readonly closed = output<void>();

  readonly prefixOptions = signal<ThreadPrefix[]>([]);
  readonly prefixChoice = signal('');
  readonly tagBox = signal('');
  readonly tagSuggestions = signal<Tag[]>([]);
  readonly saving = signal(false);
  readonly maxTags = this.tagService.maxTagsPerThread;

  constructor() {
    this.api.prefixes().subscribe({
      next: (prefixes) => this.prefixOptions.set(prefixes),
      error: () => this.prefixOptions.set([]),
    });
    effect(() => {
      const current = this.thread();
      untracked(() => {
        this.prefixChoice.set(current.prefix?.key ?? '');
        this.tagBox.set(this.tagService.format(current.tags.map((tag) => tag.title)));
      });
    });
  }

  /** True when the box holds as many tags as a thread may carry. */
  get tooManyTags(): boolean {
    return this.tagService.parse(this.tagBox()).length >= this.maxTags;
  }

  /** Live suggestions for the last tag being typed, minus the ones already chosen. */
  onTagInput(value: string): void {
    this.tagBox.set(value);
    const term = value.split(',').pop()?.trim() ?? '';
    this.tagService.suggest(term).subscribe((tags) => {
      const chosen = this.tagService.parse(value).map((tag) => tag.toLowerCase());
      this.tagSuggestions.set(tags.filter((tag) => !chosen.includes(tag.slug)));
    });
  }

  save(): void {
    if (this.saving()) {
      return;
    }
    const threadId = this.thread().id;
    const prefix = this.prefixChoice() || null;
    const tags = this.tagService.parse(this.tagBox());
    this.saving.set(true);
    this.api.setThreadPrefix(threadId, prefix).subscribe({
      next: (savedPrefix) => {
        this.api.setThreadTags(threadId, tags).subscribe({
          next: (savedTags) => {
            this.saving.set(false);
            this.saved.emit({ prefix: savedPrefix, tags: savedTags });
          },
          error: (error) => {
            this.saving.set(false);
            this.toast.error(problemMessage(error, this.i18n.t('No se pudieron guardar las etiquetas.')));
          },
        });
      },
      error: (error) => {
        this.saving.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo guardar el prefijo.')));
      },
    });
  }

  /**
   * A click on the shade around the dialog closes it; a click inside the
   * card bubbles up to the same element and is ignored, so nothing inside
   * needs to swallow events. Escape closes it too, from wherever the focus is.
   */
  dismiss(event: Event): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }

  close(): void {
    this.closed.emit();
  }
}
