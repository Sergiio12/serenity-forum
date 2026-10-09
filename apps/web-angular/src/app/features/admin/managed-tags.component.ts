import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';

import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ManagedTag } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';

/**
 * Tag vocabulary of the administration console: synonyms that keep old links
 * alive and merges that unify wording without losing the threads or the
 * watches of a tag. The backend owns the slug rules; this panel only edits.
 */
@Component({
  selector: 'app-managed-tags',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './managed-tags.component.html',
  styleUrl: './managed-tags.component.scss',
})
export class ManagedTagsComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);

  readonly tags = signal<ManagedTag[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  /** The catalogue did not arrive: say so instead of showing a false "no tags". */
  readonly failed = signal(false);
  readonly query = signal('');
  /** Slug of the tag whose synonym form is open, or empty. */
  readonly aliasTarget = signal('');
  readonly newAlias = signal('');
  readonly mergeSource = signal('');
  readonly mergeTarget = signal('');
  /** Operation in flight (`alias:<slug>`, `remove:<alias>`, `merge`), or empty. */
  readonly operation = signal('');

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
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
        this.toast.error('No se pudo cargar el catálogo de etiquetas.');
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
        this.toast.success('Sinónimo añadido: ' + tag.slug + '.');
      },
      error: () => {
        this.operation.set('');
        this.toast.error('No se pudo añadir el sinónimo. Puede que ya esté reservado.');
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
        this.toast.success('Sinónimo retirado.');
      },
      error: () => {
        this.operation.set('');
        this.toast.error('No se pudo retirar el sinónimo.');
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
      title: 'Fusionar etiquetas',
      message: 'Los hilos y vigilancias de «' + source + '» pasarán a «' + target
          + '». El slug de origen quedará como sinónimo para no romper enlaces.',
      confirmLabel: 'Fusionar',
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
        this.toast.success('Etiquetas fusionadas.');
      },
      error: () => {
        this.operation.set('');
        this.toast.error('No se pudieron fusionar las etiquetas.');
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
