import { Directive, ElementRef, Input, inject } from '@angular/core';
import { HostListener } from '@angular/core';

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
export class MemberHoverDirective {
  private readonly element = inject(ElementRef);
  private readonly memberCardService = inject(MemberCardService);

  /** The member to show: a full card or only the username. */
  @Input('appMemberCard') member: MemberCard | string | null = null;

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

  /**
   * A plain click pins the card open (perfect for touch screens, where
   * there is no hover); Ctrl/Cmd/Shift/middle click keep the native
   * navigation to the full profile.
   */
  @HostListener('click', ['$event'])
  onClick(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    if (this.member === null) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.memberCardService.togglePinned(this.member, this.element.nativeElement as HTMLElement);
  }
}
