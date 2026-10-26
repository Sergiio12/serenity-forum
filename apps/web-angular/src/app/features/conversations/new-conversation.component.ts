import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { MemberCard } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PostEditorComponent } from '../../shared/post-editor/post-editor.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { MESSAGE_MAX_LENGTH } from './conversation-detail.component';
import { problemMessage } from '../../core/problem-detail';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { ErrorFocusDirective } from '../../shared/error-focus/error-focus.directive';
import { BusyDirective } from '../../shared/busy/busy.directive';

/** Same ceiling as `CreateConversationRequest` on the API. */
export const MAX_RECIPIENTS = 5;

/**
 * "Start a conversation" form: recipients, subject and opening message.
 */
@Component({
  selector: 'app-new-conversation',
  standalone: true,
  imports: [BusyDirective, TPipe, PostEditorComponent, FormsModule, AvatarComponent, BreadcrumbsComponent, AppIconComponent, ErrorFocusDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-conversation.component.html',
  styleUrl: './new-conversation.component.scss',
})
export class NewConversationComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly directory = signal<MemberCard[]>([]);
  readonly maxRecipients = MAX_RECIPIENTS;
  readonly maxLength = MESSAGE_MAX_LENGTH;
  readonly recipients = signal('');
  readonly title = signal('');
  readonly message = signal('');
  readonly error = signal<string | null>(null);
  readonly sending = signal(false);

  ngOnInit(): void {
    // The sender is not a possible recipient: the directory leaves them out.
    const me = this.auth.user()?.username;
    this.api.members(0, 50, 'points').subscribe({
      next: (page) => this.directory.set(page.items.filter((member) => member.username !== me)),
      // The datalist only suggests names; typing one still works without it.
      error: () => this.directory.set([]),
    });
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

  /** Grows with every send attempt so a repeated error message is brought back into view. */
  readonly attempt = signal(0);

  send(): void {
    this.attempt.update((n) => n + 1);
    const recipients = this.recipientList();
    const subject = this.title().trim();
    const body = this.message().trim();

    const problem = this.validate(recipients, subject, body);
    if (problem) {
      this.error.set(problem);
      return;
    }

    this.error.set(null);
    this.sending.set(true);
    this.api.createConversation({ title: subject, recipients, message: body }).subscribe({
      next: (conversation) => {
        void this.router.navigate(['/mensajes', conversation.publicKey || conversation.id]);
      },
      error: (error: unknown) => {
        this.sending.set(false);
        // The API says exactly what is wrong (unknown member, closed inbox,
        // isolation…); that beats a generic guess about the usernames.
        this.error.set(problemMessage(error, this.i18n.t('No se pudo iniciar la conversación. Revisa los nombres de usuario.')));
      },
    });
  }

  /** Client-side mirror of the API rules, so the form explains before asking. */
  private validate(recipients: string[], subject: string, body: string): string | null {
    if (recipients.length === 0) {
      return this.i18n.t('Escribe al menos un destinatario.');
    }
    if (recipients.length > MAX_RECIPIENTS) {
      return this.i18n.t('Una conversación admite como mucho {n} destinatarios.', { n: MAX_RECIPIENTS });
    }
    const seen = new Set<string>();
    for (const recipient of recipients) {
      if (seen.has(recipient.toLowerCase())) {
        return this.i18n.t('«{name}» aparece repetido entre los destinatarios.', { name: recipient });
      }
      seen.add(recipient.toLowerCase());
    }
    if (subject.length < 3) {
      return this.i18n.t('El asunto necesita al menos 3 caracteres.');
    }
    if (body.length === 0) {
      return this.i18n.t('Escribe el primer mensaje de la conversación.');
    }
    if (body.length > MESSAGE_MAX_LENGTH) {
      return this.i18n.t('El mensaje supera los {n} caracteres.', { n: MESSAGE_MAX_LENGTH });
    }
    return null;
  }
}
