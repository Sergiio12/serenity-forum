import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';

import { ActionLayoutService } from './action-layout.service';

/** Keep keyboard focus in an action group when it changes between menu and inline layout. */
@Directive({ selector: '[appResponsiveActions]', standalone: true })
export class ResponsiveActionsDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly layout = inject(ActionLayoutService);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    const stop = this.layout.onBeforeChange((expanded) => {
      const active = this.document.activeElement as HTMLElement | null;
      if (!active || !this.host.contains(active)) { return; }
      const action = active.getAttribute('data-action');
      // Angular replaces the compact/expanded view during this change detection.
      setTimeout(() => {
        if (this.destroyRef.destroyed) { return; }
        const current = this.document.activeElement;
        if (active.isConnected && current === active) { return; }
        // Don't pull focus back if the person chose a different control meanwhile.
        if (current && current !== active && current !== this.document.body) { return; }
        const matching = expanded && action
          ? Array.from(this.host.querySelectorAll<HTMLElement>('.actions-direct [data-action]'))
            .find((element) => element.dataset['action'] === action)
          : null;
        const target = matching ?? this.host.querySelector<HTMLElement>(expanded
          ? '.actions-direct button, .actions-direct input, .actions-direct a'
          : '.actions-trigger');
        target?.focus();
      });
    });
    this.destroyRef.onDestroy(stop);
  }
}
