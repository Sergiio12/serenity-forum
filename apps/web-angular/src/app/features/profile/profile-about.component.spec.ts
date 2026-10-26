import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { MemberProfile } from '../../core/models/api.models';
import { ProfileAboutComponent } from './profile-about.component';

function profileWith(partial: Partial<MemberProfile> = {}): MemberProfile {
  return {
    member: {
      username: 'nube_tinta', role: 'MEMBER', title: 'Miembro nuevo', trophyPoints: 10, postCount: 14,
      likesReceived: 7, staff: false, online: false, createdAt: '2026-09-01T10:00:00Z', banned: false,
      mutedUntil: null, lastSeenAt: '2026-10-25T10:00:00Z',
    },
    bio: 'Aprendiendo a respirar más despacio.', location: 'Cáceres', trophies: [
      { code: 'first-post', title: 'Primer mensaje', points: 5, awardedAt: '2026-09-02T09:00:00Z' },
    ], recentThreads: [], recentPosts: [], followersCount: 3,
    followingCount: 1, viewerFollows: false, viewerIgnores: false, birthdayToday: false, birthDate: null,
    birthday: null, coverStyle: 'AURORA', viewerCanIgnore: true, viewerCanReport: true, warningPoints: null,
    gender: null, age: null, status: null, followsYou: false, lastSection: null,
    signature: 'Un paso cada vez.', threadCount: 4,
    ...partial,
  };
}

describe('ProfileAboutComponent', () => {
  let fixture: ComponentFixture<ProfileAboutComponent>;

  function mount(profile: MemberProfile, ownProfile = false): HTMLElement {
    TestBed.configureTestingModule({ imports: [ProfileAboutComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(ProfileAboutComponent);
    fixture.componentRef.setInput('profile', profile);
    fixture.componentRef.setInput('ownProfile', ownProfile);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('muestra biografía, firma, datos compartidos, cifras y trayectoria a partir del perfil ya cargado', () => {
    const el = mount(profileWith());
    expect(el.querySelector('.about-bio')?.textContent).toContain('Aprendiendo a respirar');
    expect(el.querySelector('.about-signature')?.textContent).toContain('Un paso cada vez.');
    expect(el.querySelector('.facts')?.textContent).toContain('Cáceres');
    const figures = Array.from(el.querySelectorAll('.figures li strong')).map((n) => n.textContent?.trim());
    expect(figures.slice(1, 4)).toEqual(['14', '4', '7']);
    const journey = Array.from(el.querySelectorAll('.journey-step')).map((n) => n.className);
    expect(journey).toEqual(['journey-step is-trophy', 'journey-step is-joined']);
    expect(el.querySelector('.journey')?.textContent).toContain('Primer mensaje');
    // A visitor is never nudged to complete somebody else's profile.
    expect(el.querySelector('.about-hint')).toBeNull();
    expect(el.querySelector('.card-header .btn')).toBeNull();
  });

  it('a quien le faltan datos en su propio perfil le ofrece completarlo, y el botón pide el formulario al padre', () => {
    const el = mount(profileWith({ bio: null, signature: null }), true);
    const edits: number[] = [];
    fixture.componentInstance.edit.subscribe(() => edits.push(1));
    expect(el.querySelector('.about-empty')?.textContent).toContain('Sin biografía');
    expect(el.querySelector('.about-signature')).toBeNull();
    (el.querySelector('.about-hint .btn-link') as HTMLButtonElement).click();
    (el.querySelector('.card-header .btn') as HTMLButtonElement).click();
    expect(edits.length).toBe(2);
  });

  it('calla las cifras que aún no se pueden medir', () => {
    const el = mount(profileWith({
      member: { ...profileWith().member, postCount: 0, likesReceived: 0, createdAt: new Date().toISOString() },
    }));
    const figures = Array.from(el.querySelectorAll('.figures li strong')).map((n) => n.textContent?.trim());
    expect(figures[4]).toBe('—');
    expect(figures[5]).toBe('—');
  });
});
