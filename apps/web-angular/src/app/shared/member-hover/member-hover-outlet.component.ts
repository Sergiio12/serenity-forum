import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, effect, inject, viewChild } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';

import { MemberCardService } from '../../core/member-card.service';
import { MemberHoverCardComponent } from './member-hover-card.component';

/**
 * Single floating layer that renders the member hover-card wherever it was
 * triggered. Closes on navigation, Escape key and any scroll outside the card
 * (capture phase, so scrollable containers behind it count too; the card's own
 * scroll keeps it open).
 */
@Component({
  selector: 'app-member-hover-outlet',
  standalone: true,
  imports: [MemberHoverCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'closeIfOutside($event.target)',
  },
  template: `
    @if (service.popup(); as state) {
      <div #layer class="hover-layer" [class.above]="state.placement === 'above'" [class.pinned]="state.pinned"
           [style.top.px]="state.top" [style.bottom.px]="state.bottom"
           [style.left.px]="state.left" [style.max-height.px]="state.maxHeight"
           tabindex="-1" [attr.role]="state.pinned ? 'dialog' : null"
           [attr.aria-label]="state.pinned ? state.username : null"
           (mouseenter)="service.keep()" (mouseleave)="service.leave()">
        <app-member-hover-card [state]="state" (goProfile)="dismiss()" (goMessage)="dismiss()"
                               (closed)="service.closeFromKeyboard()" />
      </div>
    }
  `,
  styles: `
    .hover-layer {
      position: fixed;
      z-index: 1200;
      width: 340px;
      max-width: calc(100vw - 20px);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: 0 18px 44px rgba(10, 30, 50, 0.22);
      /* Nunca se recorta: la altura máxima la pone el servicio según el hueco real entre el
         ancla y el borde de la ventana, y si el perfil es más alto, se desplaza dentro (U-51). */
      overflow: hidden auto;
      overscroll-behavior: contain;
      animation: pop-in 0.14s ease-out;
    }

    .hover-layer app-member-hover-card { display: block; }

    .hover-layer:focus { outline: none; }
    .hover-layer:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

    @keyframes pop-in {
      from { opacity: 0; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }
  `,
})
export class MemberHoverOutletComponent implements OnInit, OnDestroy {
  readonly service = inject(MemberCardService);

  /** Clicks outside a pinned card close it (trigger clicks stop propagation). */
  closeIfOutside(target: EventTarget | null): void {
    this.service.closeIfOutside(target);
  }
  private readonly router = inject(Router);
  private readonly navigationSubscription: Subscription;

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  /* Any scroll of the page (or of a container behind the card) closes it; the card's own
     scroll must not: on a short phone the member scrolls inside it to reach the buttons (U-51). */
  private readonly onScroll = (event: Event) => {
    if (event.target instanceof Node && this.element.nativeElement.contains(event.target)) {
      return;
    }
    this.service.hideNow();
  };
  private readonly onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      this.service.closeFromKeyboard();
    }
  };

  private readonly layer = viewChild<ElementRef<HTMLElement>>('layer');
  private focusHandled = 0;

  constructor() {
    this.navigationSubscription = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => this.service.hideNow());
    // A card pinned from the keyboard (Enter on a name) takes the focus, so the next Tab
    // walks its buttons instead of the page behind; Escape hands it back (U-78). Keyed on
    // the rendered layer, so it also works when the card appears a tick after the request.
    effect(() => {
      const layer = this.layer();
      if (layer && this.service.focusRequest() > this.focusHandled && this.service.popup()?.pinned) {
        this.focusHandled = this.service.focusRequest();
        layer.nativeElement.focus({ preventScroll: true });
      }
    });
  }

  ngOnInit(): void {
    document.addEventListener('scroll', this.onScroll, true);
    document.addEventListener('keydown', this.onKeydown);
  }

  ngOnDestroy(): void {
    this.navigationSubscription.unsubscribe();
    document.removeEventListener('scroll', this.onScroll, true);
    document.removeEventListener('keydown', this.onKeydown);
  }

  dismiss(): void {
    this.service.hideNow();
  }
}
