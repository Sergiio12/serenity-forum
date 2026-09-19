import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { MemberCard } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';

/**
 * "Start a conversation" form: recipients, subject and opening message.
 */
@Component({
  selector: 'app-new-conversation',
  standalone: true,
  imports: [PostEditorComponent, FormsModule, AvatarComponent, BreadcrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-conversation.component.html',
  styleUrl: './new-conversation.component.scss',
})
export class NewConversationComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);

  readonly directory = signal<MemberCard[]>([]);
  readonly recipients = signal('');
  readonly title = signal('');
  readonly message = signal('');
  readonly error = signal<string | null>(null);
  readonly sending = signal(false);

  ngOnInit(): void {
    this.api.members(0, 50, 'points').subscribe((page) => this.directory.set(page.items));
    const to = this.route.snapshot.queryParamMap.get('to');
    if (to) {
      this.recipients.set(to);
    }
  }

  /** Adds a member chip to the recipient list instead of replacing it. */
  addRecipient(username: string): void {
    const name = username.trim();
    if (name.length > 0 && !this.hasRecipient(name)) {
      this.recipients.set([...this.recipientList(), name].join(', '));
    }
  }

  /** Whether the username is already among the recipients. */
  hasRecipient(username: string): boolean {
    return this.recipientList().includes(username.trim());
  }

  private recipientList(): string[] {
    return this.recipients()
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
  }

  send(): void {
    const recipients = this.recipientList();
    const subject = this.title().trim();
    const body = this.message().trim();

    if (recipients.length === 0) {
      this.error.set('Escribe al menos un destinatario.');
      return;
    }
    if (subject.length < 3) {
      this.error.set('El asunto necesita al menos 3 caracteres.');
      return;
    }
    if (body.length === 0) {
      this.error.set('Escribe el primer mensaje de la conversación.');
      return;
    }

    this.error.set(null);
    this.sending.set(true);
    this.api.createConversation({ title: subject, recipients, message: body }).subscribe({
      next: (conversation) => {
        void this.router.navigate(['/mensajes', conversation.publicKey || conversation.id]);
      },
      error: () => {
        this.sending.set(false);
        this.toast.error('No se pudo iniciar la conversación. Revisa los nombres de usuario.');
      },
    });
  }
}
