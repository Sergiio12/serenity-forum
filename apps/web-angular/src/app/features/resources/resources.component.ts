import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { problemStatus } from '../../core/problem-detail';
import { Category, ForumResource, ForumResourcePayload, Page } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { BreadcrumbsComponent, Crumb } from '../../shared/breadcrumbs/breadcrumbs.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { BusyDirective } from '../../shared/busy/busy.directive';

const EMPTY_PAGE: Page<ForumResource> = {
  items: [],
  page: 0,
  size: 20,
  totalElements: 0,
  totalPages: 0,
};

/**
 * Plain-text resource pages attached to one forum. Visitors read them freely;
 * staff maintain them inline so the feature stays a small wiki rather than a
 * second administration suite.
 */
@Component({
  selector: 'app-resources',
  standalone: true,
  imports: [BusyDirective, TPipe, FormsModule, RouterLink, AvatarComponent, BreadcrumbsComponent, AppIconComponent,
    MemberHoverDirective, RelativeTimePipe, IllustrationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './resources.component.html',
  styleUrl: './resources.component.scss',
})
export class ResourcesComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly feedback = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);

  readonly auth = inject(AuthStore);
  readonly board = signal<Category | null>(null);
  readonly page = signal<Page<ForumResource>>(EMPTY_PAGE);
  readonly selected = signal<ForumResource | null>(null);
  readonly resourceRef = signal<string | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly notFound = signal(false);
  readonly formOpen = signal(false);
  readonly editing = signal<ForumResource | null>(null);
  readonly saving = signal(false);
  readonly deleting = signal<string | null>(null);
  private lastSlug = '';

  title = '';
  summary = '';
  body = '';
  externalUrl = '';

  readonly breadcrumbs = computed<Crumb[]>(() => {
    const current = this.board();
    const resource = this.selected();
    if (!current) {
      return [{ label: this.i18n.t('Recursos del foro') }];
    }
    const items: Crumb[] = [
      { label: current.name, link: ['/c', current.slug] },
      { label: this.i18n.t('Recursos') },
    ];
    if (resource) {
      items.push({ label: resource.title });
    }
    return items;
  });

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const slug = params.get('slug');
      if (!slug) {
        this.notFound.set(true);
        this.loading.set(false);
        return;
      }
      this.load(slug, params.get('id'));
    });
  }

  load(slug: string, ref: string | null = this.resourceRef()): void {
    this.lastSlug = slug;
    this.resourceRef.set(ref);
    this.failed.set(false);
    this.notFound.set(false);
    this.loading.set(true);
    this.board.set(null);
    this.selected.set(null);
    if (ref) {
      forkJoin({ category: this.api.category(slug), resource: this.api.forumResource(slug, ref) }).subscribe({
        next: ({ category, resource }) => {
          this.acceptCategory(category);
          this.selected.set(resource);
          this.loading.set(false);
        },
        error: (error) => this.fail(error),
      });
      return;
    }
    forkJoin({ category: this.api.category(slug), resources: this.api.forumResources(slug) }).subscribe({
      next: ({ category, resources }) => {
        this.acceptCategory(category);
        this.page.set(resources);
        this.loading.set(false);
      },
      error: (error) => this.fail(error),
    });
  }

  retry(): void {
    if (this.lastSlug) {
      this.load(this.lastSlug, this.resourceRef());
    }
  }

  goToPage(page: number): void {
    const slug = this.board()?.slug;
    if (!slug || this.resourceRef()) {
      return;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
    this.loading.set(true);
    this.api.forumResources(slug, page).subscribe({
      next: (resources) => {
        this.page.set(resources);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  openCreate(): void {
    this.editing.set(null);
    this.title = '';
    this.summary = '';
    this.body = '';
    this.externalUrl = '';
    this.formOpen.set(true);
  }

  openEdit(resource: ForumResource): void {
    this.editing.set(resource);
    this.title = resource.title;
    this.summary = resource.summary;
    this.body = resource.body;
    this.externalUrl = resource.externalUrl ?? '';
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (!this.saving()) {
      this.formOpen.set(false);
      this.editing.set(null);
    }
  }

  save(): void {
    const slug = this.board()?.slug;
    if (!slug || this.saving()) {
      return;
    }
    if (!this.title.trim() || !this.summary.trim() || !this.body.trim()) {
      this.feedback.warning(this.i18n.t('Completa el título, el resumen y el contenido del recurso.'));
      return;
    }
    const payload: ForumResourcePayload = {
      title: this.title.trim(),
      summary: this.summary.trim(),
      body: this.body.trim(),
      externalUrl: this.externalUrl.trim() || null,
    };
    const current = this.editing();
    this.saving.set(true);
    const request = current
      ? this.api.updateForumResource(slug, current.publicKey, payload)
      : this.api.createForumResource(slug, payload);
    request.subscribe({
      next: (resource) => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.editing.set(null);
        this.feedback.success(current ? this.i18n.t('Recurso actualizado.') : this.i18n.t('Recurso publicado.'));
        if (this.resourceRef()) {
          this.selected.set(resource);
        } else {
          this.load(slug, null);
        }
      },
      error: () => {
        this.saving.set(false);
        this.feedback.error(this.i18n.t('No se pudo guardar el recurso. Comprueba los datos e inténtalo de nuevo.'));
      },
    });
  }

  async remove(resource: ForumResource): Promise<void> {
    const slug = this.board()?.slug;
    if (!slug) {
      return;
    }
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Retirar recurso'),
      message: this.i18n.t('«{title}» dejará de aparecer en este foro. Su historial se conservará.', { title: resource.title }),
      confirmLabel: this.i18n.t('Retirar'),
      danger: true,
    });
    if (!confirmed || this.deleting()) {
      return;
    }
    this.deleting.set(resource.publicKey);
    this.api.deleteForumResource(slug, resource.publicKey).subscribe({
      next: () => {
        this.deleting.set(null);
        this.feedback.success(this.i18n.t('Recurso retirado del foro.'));
        void this.router.navigate(['/c', slug, 'recursos']);
      },
      error: () => {
        this.deleting.set(null);
        this.feedback.error(this.i18n.t('No se pudo retirar el recurso.'));
      },
    });
  }

  private acceptCategory(group: { slug: string; name: string; forums: Category[] }): void {
    const forum = group.forums[0] ?? null;
    if (!forum) {
      this.notFound.set(true);
      return;
    }
    this.board.set({ ...forum, slug: group.slug, name: group.name });
  }

  private fail(error: unknown): void {
    this.loading.set(false);
    if (problemStatus(error) === 404) {
      this.notFound.set(true);
    } else {
      this.failed.set(true);
    }
  }
}
