import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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
  imports: [BusyDirective, TPipe, PostEditorComponent, FormsModule, AvatarComponent, BreadcrumbsComponent,
    AppIconComponent, ErrorFocusDirective, RouterLink],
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
  private readonly destroyRef = inject(DestroyRef);
  private viewEpoch = this.auth.sessionEpoch();
  private viewToken = this.auth.token();

  readonly directory = signal<MemberCard[]>([]);
  readonly maxRecipients = MAX_RECIPIENTS;
  readonly maxLength = MESSAGE_MAX_LENGTH;
  readonly recipients = signal('');
  readonly title = signal('');
  readonly message = signal('');
  readonly error = signal<string | null>(null);
  readonly sending = signal(false);
  readonly sentRef = signal<string | number | null>(null);
  readonly sentWithChanges = signal(false);

  constructor() {
    effect(() => {
      const epoch = this.auth.sessionEpoch();
      const token = this.auth.token();
      if (epoch === this.viewEpoch && token === this.viewToken) { return; }
      this.viewEpoch = epoch;
      this.viewToken = token;
      this.recipients.set('');
      this.title.set('');
      this.message.set('');
      this.directory.set([]);
      this.error.set(null);
      this.sentRef.set(null);
      this.sentWithChanges.set(false);
      this.sending.set(false);
    });
  }

  ngOnInit(): void {
    // The sender is not a possible recipient: the directory leaves them out.
    const me = this.auth.user()?.username;
    const epoch = this.viewEpoch;
    const token = this.viewToken;
    this.api.members(0, 50, 'points').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (page) => {
        if (this.isSession(epoch, token)) { this.directory.set(page.items.filter((member) => member.username !== me)); }
      },
      // The datalist only suggests names; typing one still works without it.
      error: () => { if (this.isSession(epoch, token)) { this.directory.set([]); } },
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
    const name = username.trim().toLowerCase();
    return this.recipientList().some((recipient) => recipient.toLowerCase() === name);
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
    const epoch = this.viewEpoch;
    const token = this.viewToken;
    if (!this.isSession(epoch, token)) {
      if (!this.auth.token()) { this.auth.redirectGuestToLogin(); }
      return;
    }
    if (this.sending() || this.sentRef() !== null) { return; }
    this.attempt.update((n) => n + 1);
    const recipientsText = this.recipients();
    const titleText = this.title();
    const messageText = this.message();
    const recipients = this.recipientList();
    const subject = titleText.trim();
    const body = messageText.trim();

    const problem = this.validate(recipients, subject, body);
    if (problem) {
      this.error.set(problem);
      return;
    }

    this.error.set(null);
    this.sentRef.set(null);
    this.sentWithChanges.set(false);
    this.sending.set(true);
    // Leaving the view stops listening and prevents a late redirect; it does
    // not undo a request that may already have reached the server.
    this.api.createConversation({ title: subject, recipients, message: body })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (conversation) => {
          if (!this.isSession(epoch, token)) { return; }
          const ref = conversation.publicKey || conversation.id;
          if (this.recipients() === recipientsText && this.title() === titleText && this.message() === messageText) {
            void this.router.navigate(['/mensajes', ref]).then((navigated) => {
              if (!navigated && this.isSession(epoch, token)) {
                this.sending.set(false);
                this.sentRef.set(ref);
              }
            }, () => {
              if (this.isSession(epoch, token)) {
                this.sending.set(false);
                this.sentRef.set(ref);
              }
            });
          } else {
            // The opening message was sent, but edits made meanwhile are not
            // part of it. Keep them visible instead of navigating them away.
            this.sending.set(false);
            this.sentWithChanges.set(true);
            this.sentRef.set(ref);
          }
        },
        error: (error: unknown) => {
          if (!this.isSession(epoch, token)) { return; }
          this.sending.set(false);
          // The API says exactly what is wrong (unknown member, closed inbox,
          // isolation…); that beats a generic guess about the usernames.
          this.error.set(problemMessage(error, this.i18n.t('No se pudo iniciar la conversación. Revisa los nombres de usuario.')));
        },
      });
  }

  /** Explicitly prepare another conversation without losing the edited text. */
  prepareAnother(): void {
    this.sentRef.set(null);
    this.sentWithChanges.set(false);
  }

  private isSession(epoch: number, token: string | null): boolean {
    return !this.destroyRef.destroyed && token !== null
      && this.auth.sessionEpoch() === epoch && this.auth.token() === token;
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
