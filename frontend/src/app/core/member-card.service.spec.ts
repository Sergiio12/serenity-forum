import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { MemberCardService } from './member-card.service';
import { MemberCard, MemberProfile } from './models/api.models';

function cardOf(username: string): MemberCard {
  return {
    username,
    role: 'MEMBER',
    title: 'Nuevo miembro',
    trophyPoints: 5,
    postCount: 2,
    likesReceived: 0,
    staff: false,
    online: true,
    createdAt: '2026-01-01T00:00:00Z',
    banned: false,
    mutedUntil: null,
    lastSeenAt: '2026-01-01T00:00:00Z',
  };
}

function profileOf(username: string): MemberProfile {
  return { member: cardOf(username), bio: 'Respiro despacio', location: 'Madrid', trophies: [],
    recentThreads: [], recentPosts: [], followersCount: 3, followingCount: 1, viewerFollows: false,
    coverStyle: 'AURORA' };
}

describe('MemberCardService', () => {
  let service: MemberCardService;
  let http: HttpTestingController;
  let anchor: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(MemberCardService);
    http = TestBed.inject(HttpTestingController);
    anchor = document.createElement('div');
    jest.useFakeTimers();
  });

  afterEach(() => {
    service.hideNow();
    jest.useRealTimers();
    http.verify();
  });

  it('opens after the hover delay, enriches with the profile and closes on leave', () => {
    service.enter(cardOf('nube_tinta'), anchor);
    expect(service.popup()).toBeNull();

    jest.advanceTimersByTime(200);
    const popup = service.popup();
    expect(popup?.username).toBe('nube_tinta');
    expect(popup?.card?.title).toBe('Nuevo miembro');
    expect(popup?.loading).toBe(true);

    http.expectOne('/api/members/nube_tinta').flush(profileOf('nube_tinta'));
    expect(service.popup()?.loading).toBe(false);
    expect(service.popup()?.profile?.bio).toBe('Respiro despacio');

    service.leave();
    expect(service.popup()).not.toBeNull();
    jest.advanceTimersByTime(250);
    expect(service.popup()).toBeNull();
  });

  it('keeps the popup open while hovering the card and reuses cached profiles', () => {
    service.enter('apuntes_y_cafe', anchor);
    jest.advanceTimersByTime(200);
    http.expectOne('/api/members/apuntes_y_cafe').flush(profileOf('apuntes_y_cafe'));

    service.leave();
    jest.advanceTimersByTime(100);
    service.keep();
    jest.advanceTimersByTime(500);
    expect(service.popup()?.username).toBe('apuntes_y_cafe');

    service.hideNow();
    service.enter('apuntes_y_cafe', anchor);
    jest.advanceTimersByTime(200);
    expect(service.popup()?.profile?.member.username).toBe('apuntes_y_cafe');
    expect(service.popup()?.loading).toBe(false);
    expect(service.popup()?.profile?.location).toBe('Madrid');
  });

  it('positions the card inside the viewport', () => {
    service.enter(cardOf('nube_tinta'), anchor);
    jest.advanceTimersByTime(200);
    http.expectOne('/api/members/nube_tinta').flush(profileOf('nube_tinta'));
    const popup = service.popup();
    expect(popup?.placement).toBe('below');
    expect(popup!.left).toBeGreaterThanOrEqual(10);
    expect(popup!.top).toBeGreaterThanOrEqual(10);
  });

  it('pins the card open on click and keeps it open on hover-out', () => {
    service.openPinned('nube_tinta', anchor);
    const popup = service.popup();
    expect(popup?.pinned).toBe(true);
    expect(popup?.username).toBe('nube_tinta');
    http.expectOne('/api/members/nube_tinta').flush(profileOf('nube_tinta'));

    jest.advanceTimersByTime(500);
    expect(service.popup()?.username).toBe('nube_tinta');

    service.leave();
    jest.advanceTimersByTime(500);
    expect(service.popup()?.username).toBe('nube_tinta');
  });

  it('toggles the pinned card off when clicking the same member again', () => {
    service.togglePinned('nube_tinta', anchor);
    expect(service.popup()?.pinned).toBe(true);
    http.expectOne('/api/members/nube_tinta').flush(profileOf('nube_tinta'));

    service.togglePinned('nube_tinta', anchor);
    expect(service.popup()).toBeNull();
  });

  it('closes a pinned card on outside clicks but not on card clicks', () => {
    service.openPinned('nube_tinta', anchor);
    http.expectOne('/api/members/nube_tinta').flush(profileOf('nube_tinta'));

    const inside = document.createElement('button');
    document.body.appendChild(inside);
    const layer = document.createElement('div');
    layer.className = 'hover-layer';
    layer.appendChild(inside);
    document.body.appendChild(layer);
    service.closeIfOutside(inside);
    expect(service.popup()?.username).toBe('nube_tinta');

    service.closeIfOutside(document.body);
    expect(service.popup()).toBeNull();
    layer.remove();
  });

  it('follows and unfollows from the card keeping the cache in sync', () => {
    service.openPinned('nube_tinta', anchor);
    http.expectOne('/api/members/nube_tinta').flush(profileOf('nube_tinta'));

    service.toggleFollow();
    const follow = http.expectOne('/api/members/nube_tinta/follow');
    expect(follow.request.method).toBe('POST');
    follow.flush(null);
    expect(service.popup()?.profile?.viewerFollows).toBe(true);
    expect(service.popup()?.profile?.followersCount).toBe(4);

    service.toggleFollow();
    const unfollow = http.expectOne('/api/members/nube_tinta/follow');
    expect(unfollow.request.method).toBe('DELETE');
    unfollow.flush(null);
    expect(service.popup()?.profile?.viewerFollows).toBe(false);
    expect(service.popup()?.profile?.followersCount).toBe(3);
  });
});
