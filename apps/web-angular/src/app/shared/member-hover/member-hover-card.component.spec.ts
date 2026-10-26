import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { MemberCardPopup } from '../../core/member-card.service';
import { MemberCard, MemberProfile } from '../../core/models/api.models';
import { MemberHoverCardComponent } from './member-hover-card.component';

const CARD: MemberCard = {
  username: 'nube_tinta', role: 'MEMBER', title: 'Miembro activo', trophyPoints: 30, postCount: 34,
  likesReceived: 5, staff: false, online: true, createdAt: '2020-06-08T00:00:00Z', banned: false,
  mutedUntil: null, lastSeenAt: null,
};

function popup(partial: Partial<MemberCardPopup> = {}): MemberCardPopup {
  return {
    username: 'nube_tinta', card: CARD, profile: null, loading: false, pinned: false,
    placement: 'below', top: 10, bottom: null, left: 10, maxHeight: 400, ...partial,
  };
}

@Component({
  standalone: true,
  imports: [MemberHoverCardComponent],
  template: `<app-member-hover-card [state]="state()" (closed)="closed = closed + 1" />`,
})
class HostComponent {
  readonly state = signal(popup());
  closed = 0;
}

describe('MemberHoverCardComponent', () => {
  function mount() {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, root, render: () => fixture.detectChanges() };
  }

  it('shows five stats (days in the community included), the rank plate, the cover tint and the stretch to the next rank', () => {
    const { root } = mount();
    const stats = root.querySelectorAll('.pop-stat');
    expect(stats).toHaveLength(5);
    const days = Math.floor((Date.now() - Date.parse('2020-06-08T00:00:00Z')) / 86_400_000);
    expect(stats[4].querySelector('strong')!.textContent).toBe(String(days));
    expect(stats[4].textContent).toContain('Días');
    expect(root.querySelector('.member-pop')!.classList.contains('tint-rank--active')).toBe(true);
    expect(root.querySelector('app-rank-badge .rank')!.textContent).toContain('Miembro activo');
    expect(root.querySelector('.pop-ladder-text')!.textContent).toContain('15 pts para Miembro conocido');
    expect(root.querySelector('.pop-ladder-bar span')!.getAttribute('style')).toContain('width: 50%');
    // The peers link opens the directory narrowed to this very step.
    expect(root.querySelector<HTMLAnchorElement>('.pop-ladder-peers')!.getAttribute('href')).toBe('/miembros?rango=active');
    expect(root.querySelector('.pop-close')).toBeNull();
    expect(root.querySelector('.pop-meta.presence')!.textContent).toContain('En línea ahora');
  });

  it('a pinned card has a close button; the profile adds location, status and the "follows you" chip', () => {
    const { host, root, render } = mount();
    const profile = {
      member: CARD, bio: 'Escribo para ordenarme.', location: 'Cáceres', followersCount: 2, followingCount: 1,
      viewerFollows: false, followsYou: true, status: { message: 'Hoy mejor', createdAt: '2026-10-01T00:00:00Z' },
    } as unknown as MemberProfile;
    host.state.set(popup({ pinned: true, profile }));
    render();
    expect(root.querySelector('.pop-bio')!.textContent).toContain('Escribo para ordenarme.');
    expect(root.textContent).toContain('Cáceres');
    expect(root.querySelector('.pop-status')!.textContent).toContain('Hoy mejor');
    expect(root.querySelector('.chip-soft')!.textContent).toContain('Te sigue');
    (root.querySelector('.pop-close') as HTMLButtonElement).click();
    expect(host.closed).toBe(1);
  });

  it('shows the newest publication, whichever of the latest thread or reply is more recent', () => {
    const { host, root, render } = mount();
    const thread = { id: 7, publicKey: 'h7', title: 'Mi primera semana sin café', categorySlug: 's', categoryName: 'Sueño',
      replyCount: 2, createdAt: '2026-10-20T10:00:00Z' };
    const post = { id: 9, threadId: 3, threadKey: 'h3', threadTitle: 'Técnica 4-7-8', excerpt: 'La he usado…',
      createdAt: '2026-10-25T10:00:00Z' };
    host.state.set(popup({ profile: { member: CARD, recentThreads: [thread], recentPosts: [post] } as unknown as MemberProfile }));
    render();
    const latest = root.querySelector('.pop-latest')!;
    expect(latest.querySelector('.pop-latest-verb')!.textContent).toContain('Última respuesta');
    expect(latest.querySelector<HTMLAnchorElement>('.pop-latest-title')!.getAttribute('href')).toBe('/t/h3');
    expect(latest.querySelector('.pop-latest-title')!.textContent).toContain('Técnica 4-7-8');

    host.state.set(popup({ profile: { member: CARD, recentThreads: [thread], recentPosts: [] } as unknown as MemberProfile }));
    render();
    expect(root.querySelector('.pop-latest-verb')!.textContent).toContain('Último hilo');
    expect(root.querySelector<HTMLAnchorElement>('.pop-latest-title')!.getAttribute('href')).toBe('/t/h7');

    // The opening message of one's own thread is the thread, even if stamped a moment later.
    const opening = { ...post, threadId: 7, threadKey: 'h7', createdAt: '2026-10-20T10:00:01Z' };
    host.state.set(popup({ profile: { member: CARD, recentThreads: [thread], recentPosts: [opening] } as unknown as MemberProfile }));
    render();
    expect(root.querySelector('.pop-latest-verb')!.textContent).toContain('Último hilo');

    // A member who has not written yet, or a profile still loading, shows no line at all.
    host.state.set(popup({ profile: { member: CARD, recentThreads: [], recentPosts: [] } as unknown as MemberProfile }));
    render();
    expect(root.querySelector('.pop-latest')).toBeNull();
  });

  it('the header that overlaps the cover is positioned, otherwise the cover paints over the username (U-80)', () => {
    // jsdom does not paint: the stacking rule is checked on the stylesheet itself. A positioned
    // cover (`.pop-cover`, for the close button) paints above every static sibling that overlaps
    // it, so `.pop-head` must be positioned too or the name disappears behind the tint.
    const sheet = readFileSync(join(__dirname, 'member-hover-card.component.scss'), 'utf8');
    const head = /\.pop-head\s*\{([^}]*)\}/.exec(sheet)![1];
    const cover = /\.pop-cover\s*\{([^}]*)\}/.exec(sheet)![1];

    expect(cover).toContain('position: relative');
    expect(head).toContain('position: relative');
    expect(head).toContain('margin-top: -');
  });

  it('the team and the administration tint the cover with their own colours', () => {
    const { host, root, render } = mount();
    host.state.set(popup({ card: { ...CARD, staff: true, role: 'STAFF' } }));
    render();
    expect(root.querySelector('.member-pop')!.classList.contains('tint-team')).toBe(true);
    // For the team the peers are the team, not the step its points would say.
    expect(root.querySelector<HTMLAnchorElement>('.pop-ladder-peers')!.getAttribute('href')).toBe('/miembros?rango=team');
    host.state.set(popup({ card: { ...CARD, staff: true, role: 'ADMIN' } }));
    render();
    expect(root.querySelector('.member-pop')!.classList.contains('tint-admin')).toBe(true);
    host.state.set(popup({ card: null, loading: true }));
    render();
    expect(root.querySelector('.member-pop')!.classList.contains('tint-plain')).toBe(true);
    expect(root.querySelectorAll('.pop-stat')).toHaveLength(0);
  });
});
