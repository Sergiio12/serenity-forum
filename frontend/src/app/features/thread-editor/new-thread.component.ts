import { ChangeDetectionStrategy, Component, OnInit, inject, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { ToastService } from '../../core/toast.service';
import { Category, NewPoll } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';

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

  readonly board = signal<Category | null>(null);
  readonly title = signal('');
  readonly content = model('');
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);
  readonly pollEnabled = signal(false);
  readonly pollQuestion = signal('');
  readonly pollOptions = signal<string[]>(['', '']);

  togglePoll(): void {
    this.pollEnabled.update((enabled) => !enabled);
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
    this.api.createThread(board.slug, title, content, poll).subscribe({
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