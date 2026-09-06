import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';

import { MemberCardService } from '../../core/member-card.service';
import { MemberHoverCardComponent } from './member-hover-card.component';

/**
 * Single floating layer that renders the member hover-card wherever it was
 * triggered. Closes on navigation, Escape key and any scroll (capture phase,
 * so inner scrollable containers count too).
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
      <div class="hover-layer" [class.above]="state.placement === 'above'"
           [style.top.px]="state.top" [style.left.px]="state.left"
           (mouseenter)="service.keep()" (mouseleave)="service.leave()">
        <app-member-hover-card [state]="state" (goProfile)="dismiss()" (goMessage)="dismiss()" />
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
      overflow: hidden;
      animation: pop-in 0.14s ease-out;
    }

    .hover-layer.above {
      transform: translateY(-100%);
    }

    @keyframes pop-in {
      from { opacity: 0; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .hover-layer.above {
      animation: pop-in-above 0.14s ease-out;
    }

    @keyframes pop-in-above {
      from { opacity: 0; transform: translateY(calc(-100% + 6px)); }
      to { opacity: 1; transform: translateY(-100%); }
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

  private readonly onScroll = () => this.service.hideNow();
  private readonly onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      this.service.hideNow();
    }
  };

  constructor() {
    this.navigationSubscription = this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => this.service.hideNow());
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
