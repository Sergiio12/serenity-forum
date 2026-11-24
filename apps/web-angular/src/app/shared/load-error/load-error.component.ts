import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, inject, input, output } from '@angular/core';

import { AppIconComponent } from '../icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../busy/busy.directive';

/** Where the focus lands once the retry succeeds: the heading of what arrived, else its first control. */
const LANDING = 'h1, h2, h3, [role="heading"]';
/** How long the landing waits for the content the retry is fetching. */
const LANDING_WAIT_MS = 8000;
const CONTROL = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Lo que ve quien llega a una página o pestaña cuya carga falló por la red o
 * por el servidor (no un 404, que tiene su propio estado): qué no llegó, una
 * pista y «Reintentar» que repite la carga sin recargar la página. El título
 * es `h1` cuando el estado es toda la página (hilo, perfil) y `h2` cuando
 * cuelga del título de la pantalla (una pestaña de consola).
 *
 * Cuando el reintento funciona este bloque desaparece con el botón que tenía
 * el foco; para que quien usa teclado o lector no caiga a `<body>`, el foco
 * pasa al primer título de lo que acaba de llegar (o a su primer control) (U-77).
 */
@Component({
  selector: 'app-load-error',
  standalone: true,
  imports: [BusyDirective, AppIconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty-state load-error">
      <app-icon name="warn" [size]="26" aria-hidden="true" />
      @if (level() === 1) {
        <h1>{{ title() }}</h1>
      } @else {
        <h2>{{ title() }}</h2>
      }
      <p>{{ hint() ?? ('Comprueba tu conexión y vuelve a intentarlo.' | t) }}</p>
      <button class="btn btn-ghost" type="button" [appBusy]="busy()" (click)="retry.emit()"
              (focus)="onRetryFocus()" (blur)="onRetryBlur($event)">
        <app-icon name="restore" [size]="14" /> {{ 'Reintentar' | t }}
      </button>
    </div>
  `,
})
export class LoadErrorComponent {
  /** What did not arrive, already translated («No pudimos cargar el hilo»). */
  readonly title = input.required<string>();
  /** Second line; the default blames the connection. */
  readonly hint = input<string | null>(null);
  /** 1 when the panel is the whole page, 2 under the page title. */
  readonly level = input<1 | 2>(2);
  /** Disables «Reintentar» while the retry is in flight. */
  readonly busy = input(false);
  readonly retry = output<void>();

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly document = inject(DOCUMENT);
  /** True while «Reintentar» holds the focus. */
  protected retryFocused = false;
  /** The container this block sits in, noted while the button has the focus: the content lands there. */
  private anchor: HTMLElement | null = null;
  /** What surrounds the block in that container: the content lands between them, the rest was already there. */
  private before: Element | null = null;
  private after: Element | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.handOverFocus());
  }

  protected onRetryFocus(): void {
    this.retryFocused = true;
    this.anchor = this.host.nativeElement.parentElement;
    this.before = this.host.nativeElement.previousElementSibling;
    this.after = this.host.nativeElement.nextElementSibling;
  }

  /**
   * Browsers differ when a focused node is removed: Firefox fires nothing,
   * Chromium fires a blur with no `relatedTarget` (while the node is still
   * attached), same as a click on blank space. Only a blur that leaves the
   * block in the document once the task ends really left it.
   */
  protected onRetryBlur(event: FocusEvent): void {
    if (event.relatedTarget !== null) {
      this.retryFocused = false;
      return;
    }
    setTimeout(() => {
      if (this.host.nativeElement.isConnected) {
        this.retryFocused = false;
      }
    });
  }

  /**
   * The block is leaving while the button had the focus: the loaded content
   * takes it. Most parents replace the block with a loading state first and
   * render the content when the response arrives, so the landing waits for
   * it (up to {@link LANDING_WAIT_MS}) as long as nothing else took the focus.
   */
  private handOverFocus(): void {
    const anchor = this.anchor;
    if (!this.retryFocused || !anchor) {
      return;
    }
    const host: HTMLElement = this.host.nativeElement;
    const { before, after } = this;
    const follows = (edge: Element | null, node: Element): boolean =>
      !edge?.isConnected || (edge.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const precedes = (edge: Element | null, node: Element): boolean =>
      !edge?.isConnected || (edge.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
    /** First match that sits where the block was: after what preceded it, before what followed it. */
    const arrived = (selector: string): HTMLElement | undefined =>
      Array.from(anchor.querySelectorAll<HTMLElement>(selector)).find((node) =>
        follows(before, node) && precedes(after, node));
    /** True once settled: landed, or someone else holds the focus. */
    const attempt = (fallback: boolean): boolean => {
      if (!anchor.isConnected || !this.focusIsLoose(host)) {
        return true;
      }
      const landing = arrived(LANDING) ?? arrived(CONTROL) ?? (fallback ? anchor : undefined);
      if (!landing) {
        return false;
      }
      if (!landing.hasAttribute('tabindex') && !landing.matches(CONTROL)) {
        landing.setAttribute('tabindex', '-1');
      }
      landing.focus();
      return true;
    };
    setTimeout(() => {
      if (attempt(false)) {
        return;
      }
      const observer = new MutationObserver(() => {
        if (attempt(false)) {
          observer.disconnect();
          clearTimeout(deadline);
        }
      });
      const deadline = setTimeout(() => {
        observer.disconnect();
        attempt(true);
      }, LANDING_WAIT_MS);
      observer.observe(anchor, { childList: true, subtree: true });
    });
  }

  /** Nothing else took the focus meanwhile (a component may move it on purpose). */
  private focusIsLoose(host: HTMLElement): boolean {
    const active = this.document.activeElement;
    return active === null || active === this.document.body || host.contains(active);
  }
}
