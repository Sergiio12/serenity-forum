import { Directive, ElementRef, HostListener, Input, OnDestroy, inject } from '@angular/core';

import { MemberCardService } from '../../core/member-card.service';
import { MemberCard } from '../../core/models/api.models';

/**
 * Turns any element (usually a username link or an avatar) into a trigger of
 * the XenForo style member hover-card. Accepts the compact {@link MemberCard}
 * when available for an instant render, or just the username.
 *
 * @example
 * <a [routerLink]="..." [appMemberCard]="post.author">{{ post.author.username }}</a>
 */
@Directive({
  selector: '[appMemberCard]',
  standalone: true,
})
export class MemberHoverDirective implements OnDestroy {
  private readonly element = inject(ElementRef);
  private readonly memberCardService = inject(MemberCardService);

  /** The member to show: a full card or only the username. */
  @Input('appMemberCard') member: MemberCard | string | null = null;

  /**
   * A plain click pins the card open (perfect for touch screens, where there
   * is no hover); Ctrl/Cmd/Shift/middle click keep the native navigation to
   * the full profile. The listener runs in the capture phase so it gets the
   * click before `routerLink` on the same anchor —which navigates no matter
   * what and would turn every tap on a name into a page change (U-78)— and
   * stops it there. A pinned card takes focus whether opened by keyboard,
   * mouse or touch, so the next Tab starts inside its dialog.
   */
  private readonly onClick = (event: MouseEvent): void => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    if (this.member === null) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    this.memberCardService.togglePinned(this.member, this.element.nativeElement as HTMLElement, true);
  };

  constructor() {
    (this.element.nativeElement as HTMLElement).addEventListener('click', this.onClick, true);
  }

  ngOnDestroy(): void {
    (this.element.nativeElement as HTMLElement).removeEventListener('click', this.onClick, true);
  }

  @HostListener('mouseenter')
  onEnter(): void {
    if (this.member !== null) {
      this.memberCardService.enter(this.member, this.element.nativeElement as HTMLElement);
    }
  }

  @HostListener('mouseleave')
  onLeave(): void {
    this.memberCardService.leave();
  }
}
