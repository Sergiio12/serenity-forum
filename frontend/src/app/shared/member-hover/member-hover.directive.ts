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

  @HostListener('click')
  onClick(): void {
    this.memberCardService.hideNow();
  }
}
