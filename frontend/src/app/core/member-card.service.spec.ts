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
    recentThreads: [], recentPosts: [] };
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
    service.enter(cardOf('Ana'), anchor);
    expect(service.popup()).toBeNull();

    jest.advanceTimersByTime(200);
    const popup = service.popup();
    expect(popup?.username).toBe('Ana');
    expect(popup?.card?.title).toBe('Nuevo miembro');
    expect(popup?.loading).toBe(true);

    http.expectOne('/api/members/Ana').flush(profileOf('Ana'));
    expect(service.popup()?.loading).toBe(false);
    expect(service.popup()?.profile?.bio).toBe('Respiro despacio');

    service.leave();
    expect(service.popup()).not.toBeNull();
    jest.advanceTimersByTime(250);
    expect(service.popup()).toBeNull();
  });

  it('keeps the popup open while hovering the card and reuses cached profiles', () => {
    service.enter('Carlos', anchor);
    jest.advanceTimersByTime(200);
    http.expectOne('/api/members/Carlos').flush(profileOf('Carlos'));

    service.leave();
    jest.advanceTimersByTime(100);
    service.keep();
    jest.advanceTimersByTime(500);
    expect(service.popup()?.username).toBe('Carlos');

    service.hideNow();
    service.enter('Carlos', anchor);
    jest.advanceTimersByTime(200);
    expect(service.popup()?.profile?.member.username).toBe('Carlos');
    expect(service.popup()?.loading).toBe(false);
    expect(service.popup()?.profile?.location).toBe('Madrid');
  });

  it('positions the card inside the viewport', () => {
    service.enter(cardOf('Ana'), anchor);
    jest.advanceTimersByTime(200);
    http.expectOne('/api/members/Ana').flush(profileOf('Ana'));
    const popup = service.popup();
    expect(popup?.placement).toBe('below');
    expect(popup!.left).toBeGreaterThanOrEqual(10);
    expect(popup!.top).toBeGreaterThanOrEqual(10);
  });
});
