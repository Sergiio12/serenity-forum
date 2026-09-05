import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { ToastService } from '../../core/toast.service';
import { Category } from '../../core/models/api.models';

/**
 * New thread editor for a board.
 */
@Component({
  selector: 'app-new-thread',
  standalone: true,
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-thread.component.html',
  styleUrl: './new-thread.component.scss',
})
export class NewThreadComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly board = signal<Category | null>(null);
  readonly title = signal('');
  readonly content = signal('');
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const slug = this.route.snapshot.paramMap.get('slug') ?? '';
    this.api.category(slug).subscribe({
      next: (group) => {
        const single = group.forums[0] ?? null;
        this.board.set(single ? { ...single, slug: group.slug, name: group.name } : null);
      },
    });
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
    this.sending.set(true);
    this.error.set(null);
    this.api.createThread(board.slug, title, content).subscribe({
      next: (thread) => {
        this.sending.set(false);
        this.toast.info('Hilo publicado. ¡Gracias por compartir! 💚');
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
