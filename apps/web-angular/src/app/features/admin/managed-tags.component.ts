import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';

import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ManagedTag, Tag } from '../../core/models/api.models';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { ReturnFocusDirective } from '../../shared/focus-on-show/return-focus.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { isImeKey } from '../../shared/keyboard/ime';
import { problemMessage } from '../../core/problem-detail';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { StableImeSubmitDirective } from '../../shared/keyboard/stable-ime-submit.directive';

/** Same floor as `RenameTagRequest` in the API (2–60 characters). */
export const TAG_TITLE_MIN = 2;
export const TAG_TITLE_MAX = 60;

/**
 * Tag vocabulary of the administration console: titles that can be reworded
 * without touching the slug, synonyms that keep old links alive and merges
 * that unify wording without losing the threads or the watches of a tag. The
 * backend owns the slug rules; this panel only edits.
 */
@Component({
  selector: 'app-managed-tags',
  standalone: true,
  imports: [BusyDirective, StableImeSubmitDirective, AppIconComponent, FocusOnShowDirective, ReturnFocusDirective, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './managed-tags.component.html',
  styleUrl: './managed-tags.component.scss',
})
export class ManagedTagsComponent implements OnInit {
  private readonly i18n = inject(I18nService);
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);

  readonly titleMin = TAG_TITLE_MIN;
  readonly titleMax = TAG_TITLE_MAX;
  readonly tags = signal<ManagedTag[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  /** The catalogue did not arrive: say so instead of showing a false "no tags". */
  readonly failed = signal(false);
  readonly query = signal('');
  /** Slug of the tag whose synonym form is open, or empty. */
  readonly aliasTarget = signal('');
  readonly newAlias = signal('');
  /** Slug of the tag whose title is being edited, or empty. */
  readonly renameTarget = signal('');
  readonly renameDraft = signal('');
  readonly mergeSource = signal('');
  readonly mergeTarget = signal('');
  /** Operation in flight (`alias:<slug>`, `remove:<alias>`, `rename:<slug>`, `merge`), or empty. */
  readonly operation = signal('');

  /* Which control spins: only the one whose operation is in flight (the rest wait disabled). */
  renaming(): boolean {
    return this.operation().startsWith('rename:');
  }

  addingAlias(): boolean {
    return this.operation().startsWith('alias:');
  }

  removingAlias(alias: string): boolean {
    return this.operation() === 'remove:' + alias;
  }

  merging(): boolean {
    return this.operation() === 'merge';
  }

  ngOnInit(): void {
    this.load();
  }

  /** Loads the canonical tag catalogue used by the merge console. */
  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.managedTags(this.query()).subscribe({
      next: (tags) => {
        this.tags.set(tags);
        this.loading.set(false);
        this.loaded.set(true);
      },
      error: (error) => {
        this.loading.set(false);
        this.failed.set(true);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cargar el catálogo de etiquetas.')));
      },
    });
  }

  /** Adds a synonym to the selected canonical tag. */
  addAlias(): void {
    const target = this.aliasTarget();
    const alias = this.newAlias().trim();
    if (!target || !alias || this.operation()) {
      return;
    }
    this.operation.set('alias:' + target);
    this.api.addTagAlias(target, alias).subscribe({
      next: (tag) => {
        this.operation.set('');
        this.newAlias.set('');
        this.replaceTag(tag);
        this.toast.success(this.i18n.t('Sinónimo añadido: {tag}.', { tag: tag.slug }));
      },
      error: (error) => {
        this.operation.set('');
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo añadir el sinónimo. Puede que ya esté reservado.')));
      },
    });
  }

  /** Opens the title editor of one tag with its current wording. */
  startRename(tag: ManagedTag): void {
    this.renameTarget.set(tag.slug);
    this.renameDraft.set(tag.title);
  }

  cancelRename(): void {
    this.renameTarget.set('');
    this.renameDraft.set('');
  }

  cancelAlias(): void {
    this.aliasTarget.set('');
    this.newAlias.set('');
  }

  /** Escape cancels an editor only after the IME has finished using the key. */
  onEditEscape(event: Event, editor: 'title' | 'alias'): void {
    if (isImeKey(event as KeyboardEvent)) {
      event.stopPropagation();
      return;
    }
    if (editor === 'title') { this.cancelRename(); } else { this.cancelAlias(); }
  }

  /** Saves the new title; the slug —and every link that carries it— stays. */
  rename(): void {
    const slug = this.renameTarget();
    const title = this.renameDraft().trim();
    const current = this.tags().find((tag) => tag.slug === slug);
    if (!slug || !current || title.length < TAG_TITLE_MIN || this.operation()) {
      return;
    }
    if (title === current.title) {
      this.cancelRename();
      return;
    }
    this.operation.set('rename:' + slug);
    this.api.renameTag(slug, title).subscribe({
      next: (renamed: Tag) => {
        this.operation.set('');
        this.replaceTag({ ...current, ...renamed });
        this.cancelRename();
        this.toast.success(this.i18n.t('Etiqueta renombrada: {title}.', { title: renamed.title }));
      },
      error: (error) => {
        this.operation.set('');
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo renombrar la etiqueta.')));
      },
    });
  }

  /** Removes a synonym after an explicit click on its small remove control. */
  removeAlias(tag: ManagedTag, alias: string): void {
    if (this.operation()) {
      return;
    }
    this.operation.set('remove:' + alias);
    this.api.removeTagAlias(tag.slug, alias).subscribe({
      next: (updated) => {
        this.operation.set('');
        this.replaceTag(updated);
        this.toast.success(this.i18n.t('Sinónimo retirado.'));
      },
      error: (error) => {
        this.operation.set('');
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo retirar el sinónimo.')));
      },
    });
  }

  /** Merges the selected source into the selected destination. */
  async merge(): Promise<void> {
    const source = this.mergeSource();
    const target = this.mergeTarget();
    if (!source || !target || source === target || this.operation()) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Fusionar etiquetas'),
      message: this.i18n.t(
        'Los hilos y vigilancias de «{source}» pasarán a «{target}». El slug de origen quedará como sinónimo para no romper enlaces.',
        { source, target }),
      confirmLabel: this.i18n.t('Fusionar'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.operation.set('merge');
    this.api.mergeTags(source, target).subscribe({
      next: (merged) => {
        this.operation.set('');
        this.mergeSource.set('');
        this.mergeTarget.set('');
        this.tags.update((tags) => tags.filter((tag) => tag.slug !== source)
          .map((tag) => tag.slug === merged.slug ? merged : tag));
        this.aliasTarget.set(merged.slug);
        this.toast.success(this.i18n.t('Etiquetas fusionadas.'));
      },
      error: (error) => {
        this.operation.set('');
        this.toast.error(problemMessage(error, this.i18n.t('No se pudieron fusionar las etiquetas.')));
      },
    });
  }

  private replaceTag(updated: ManagedTag): void {
    this.tags.update((tags) => {
      const index = tags.findIndex((tag) => tag.slug === updated.slug);
      return index < 0 ? [updated, ...tags] : tags.map((tag) => tag.slug === updated.slug ? updated : tag);
    });
  }
}
