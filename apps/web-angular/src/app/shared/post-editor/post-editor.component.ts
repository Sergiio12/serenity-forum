import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, model, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { MemberCard } from '../../core/models/api.models';
import { ForumApi } from '../../core/forum-api.service';
import { AppIconComponent } from '../icon/icon.component';
import { renderRichText } from '../rich-text';
import { TPipe } from '../../core/i18n/t.pipe';

// Prefijos únicos por instancia: un hilo puede mostrar varios editores a la vez.
let nextEditorId = 0;

/**
 * Forum message editor in the spirit of XenForo: formatting toolbar,
 * live preview and @mention autocomplete. Two-way bind the value with
 * `[(value)]` and react to `saveShortcut` for Ctrl+Enter.
 */
@Component({
  selector: 'app-post-editor',
  standalone: true,
  imports: [TPipe, FormsModule, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="post-editor">
      <div class="editor-toolbar" role="toolbar" [attr.aria-label]="'Formato del mensaje' | t">
        <button class="tool-btn" type="button" [attr.title]="'Negrita' | t" (click)="wrapSelection('**')" [attr.aria-label]="'Negrita' | t">
          <app-icon name="bold" [size]="14" />
        </button>
        <button class="tool-btn" type="button" [attr.title]="'Cursiva' | t" (click)="wrapSelection('*')" [attr.aria-label]="'Cursiva' | t">
          <app-icon name="italic" [size]="14" />
        </button>
        <button class="tool-btn" type="button" [attr.title]="'Cita' | t" (click)="prefixLines('> ')" [attr.aria-label]="'Cita' | t">
          <app-icon name="quote" [size]="14" />
        </button>
        <button class="tool-btn" type="button" [attr.title]="'Código' | t" (click)="wrapSelection('\`')" [attr.aria-label]="'Código' | t">
          <app-icon name="code" [size]="14" />
        </button>
        <button class="tool-btn" type="button" [attr.title]="'Lista' | t" (click)="prefixLines('- ')" [attr.aria-label]="'Lista' | t">
          <app-icon name="list" [size]="14" />
        </button>
        <button class="tool-btn" type="button" [attr.title]="'Mencionar a alguien' | t" (click)="insertAtCursor('@')" [attr.aria-label]="'Mencionar' | t">
          <app-icon name="at" [size]="14" />
        </button>
        <span class="spacer"></span>
        <button class="tool-btn preview-toggle" type="button" (click)="preview.set(!preview())"
                [class.active]="preview()" [attr.aria-label]="'Vista previa' | t">
          <app-icon name="eye" [size]="14" /> {{ 'Vista previa' | t }}
        </button>
      </div>

      @if (preview()) {
        <div class="editor-preview" [innerHTML]="renderedValue()"></div>
      } @else {
        <textarea #box [id]="inputId() || uid + '-box'" [rows]="rows()" [placeholder]="placeholder()" [(ngModel)]="value"
                  [attr.maxlength]="maxLength()" [attr.aria-label]="label() || null" aria-haspopup="listbox"
                  [attr.aria-expanded]="suggestions().length > 0"
                  [attr.aria-controls]="suggestions().length > 0 ? uid + '-mentions' : null"
                  [attr.aria-activedescendant]="suggestions().length > 0 ? uid + '-mention-' + activeSuggestion() : null"
                  (input)="onInput()" (keydown)="onKeydown($event)"></textarea>
      }

      @if (nearLimit()) {
        <span class="editor-count" [class.over]="value().length > maxLength()!" aria-live="polite">
          {{ value().length }}/{{ maxLength() }}
        </span>
      }

      @if (suggestions().length > 0) {
        <ul class="mention-list" role="listbox" [attr.aria-label]="'Miembros' | t" [id]="uid + '-mentions'">
          @for (option of suggestions(); track option.username; let i = $index) {
            <li role="option" [id]="uid + '-mention-' + i" [attr.aria-selected]="i === activeSuggestion()"
                [class.active]="i === activeSuggestion()" (mousedown)="pickSuggestion(option.username)">
              <strong>{{ option.username }}</strong>
              <span>{{ option.title }}</span>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class PostEditorComponent {
  readonly value = model('');
  readonly rows = input(5);
  readonly placeholder = input('');
  /**
   * `id` of the inner textarea, so a `<label for>` outside the component can
   * point at it. The host element itself is not labelable: an `id` there
   * gives the label nothing to focus.
   */
  readonly inputId = input('');
  /**
   * Accessible name of the textarea when no `<label for>` points at it (a
   * reply box, the wall composer, the signature). A placeholder is not a
   * name: it vanishes as soon as the person types.
   */
  readonly label = input('');
  /**
   * Ceiling the API enforces on this text, when the caller knows it: the
   * textarea stops accepting characters there and a counter appears once the
   * text is close. The toolbar can still paste past it; the server has the
   * last word either way.
   */
  readonly maxLength = input<number | null>(null);
  readonly saveShortcut = output<void>();

  protected readonly uid = 'post-editor-' + nextEditorId++;
  protected readonly preview = signal(false);
  protected readonly suggestions = signal<MemberCard[]>([]);
  protected readonly activeSuggestion = signal(0);
  protected readonly renderedValue = computed(() => renderRichText(this.value()));
  /** Show the counter from 80 % of the ceiling, so it does not nag a short note. */
  protected readonly nearLimit = computed(() => {
    const max = this.maxLength();
    return max !== null && max > 0 && this.value().length >= max * 0.8;
  });

  private readonly api = inject(ForumApi);
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');
  private directory: MemberCard[] | null = null;

  protected onInput(): void {
    this.updateSuggestions();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      this.saveShortcut.emit();
      return;
    }
    if (this.suggestions().length === 0) {
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const next = (this.activeSuggestion() + delta + this.suggestions().length) % this.suggestions().length;
      this.activeSuggestion.set(next);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.pickSuggestion(this.suggestions()[this.activeSuggestion()].username);
    } else if (event.key === 'Escape') {
      this.suggestions.set([]);
    }
  }

  protected pickSuggestion(username: string): void {
    const box = this.box()?.nativeElement;
    if (!box) {
      return;
    }
    const caret = box.selectionStart ?? this.value().length;
    const before = this.value().slice(0, caret).replace(/@([A-Za-z0-9_]*)$/, '@' + username + ' ');
    this.value.set(before + this.value().slice(caret));
    this.suggestions.set([]);
    setTimeout(() => box.focus());
  }

  protected wrapSelection(marker: string): void {
    const box = this.box()?.nativeElement;
    if (!box) {
      return;
    }
    const start = box.selectionStart ?? 0;
    const end = box.selectionEnd ?? 0;
    const selected = this.value().slice(start, end) || 'texto';
    const next = this.value().slice(0, start) + marker + selected + marker + this.value().slice(end);
    this.setValue(next, start + marker.length + selected.length + marker.length);
  }

  protected prefixLines(prefix: string): void {
    const box = this.box()?.nativeElement;
    if (!box) {
      return;
    }
    const start = box.selectionStart ?? 0;
    const end = box.selectionEnd ?? 0;
    const lineStart = this.value().lastIndexOf('\n', start - 1) + 1;
    const block = this.value().slice(lineStart, end);
    const prefixed = block.split('\n').map((line) => (line.startsWith(prefix) ? line : prefix + line)).join('\n');
    const next = this.value().slice(0, lineStart) + prefixed + this.value().slice(end);
    this.setValue(next, lineStart + prefixed.length);
  }

  protected insertAtCursor(text: string): void {
    const box = this.box()?.nativeElement;
    if (!box) {
      return;
    }
    const caret = box.selectionStart ?? this.value().length;
    const next = this.value().slice(0, caret) + text + this.value().slice(caret);
    this.setValue(next, caret + text.length);
    setTimeout(() => this.updateSuggestions());
  }

  private setValue(next: string, caret: number): void {
    this.value.set(next);
    setTimeout(() => {
      const box = this.box()?.nativeElement;
      if (box) {
        box.focus();
        box.setSelectionRange(caret, caret);
      }
    });
  }

  private updateSuggestions(): void {
    const box = this.box()?.nativeElement;
    if (!box) {
      return;
    }
    const caret = box.selectionStart ?? 0;
    const match = this.value().slice(0, caret).match(/@([A-Za-z0-9_]*)$/);
    if (!match) {
      this.suggestions.set([]);
      return;
    }
    const query = match[1].toLowerCase();
    if (this.directory === null) {
      this.api.members(0, 50).subscribe((page) => {
        this.directory = page.items;
        this.applyFilter(query);
      });
      return;
    }
    this.applyFilter(query);
  }

  private applyFilter(query: string): void {
    const options = (this.directory ?? [])
      .filter((member) => member.username.toLowerCase().startsWith(query) && member.username.toLowerCase() !== query)
      .slice(0, 5);
    this.suggestions.set(options);
    this.activeSuggestion.set(0);
  }
}
