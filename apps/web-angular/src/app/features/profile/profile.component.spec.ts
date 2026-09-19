import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { MemberCard, MemberProfile, ProfilePost } from '../../core/models/api.models';
import { ProfileComponent } from './profile.component';

function card(username: string, extra: Partial<MemberCard> = {}): MemberCard {
  return {
    username,
    role: 'MEMBER',
    title: '',
    trophyPoints: 0,
    postCount: 0,
    likesReceived: 0,
    staff: false,
    online: false,
    createdAt: '2026-01-01T00:00:00Z',
    banned: false,
    mutedUntil: null,
    lastSeenAt: null,
    ...extra,
  };
}

const SELF = card('nube_tinta', {
  title: 'Voz amable',
  postCount: 34,
  createdAt: '2020-06-08T00:00:00Z',
});

function profile(): MemberProfile {
  return {
    member: SELF,
    bio: 'Escribo para ordenarme.',
    location: null,
    trophies: [],
    recentThreads: [],
    recentPosts: [],
    followersCount: 2,
    followingCount: 1,
    viewerFollows: false,
    viewerIgnores: false,
    birthdayToday: false,
    birthDate: null,
    coverStyle: 'AURORA',
    viewerCanIgnore: false,
    viewerCanReport: true,
    gender: null,
    age: null,
    status: null,
    followsYou: false,
    lastSection: null,
  };
}

function wallPost(id: number, body: string): ProfilePost {
  return {
    id,
    author: card('apuntes_y_cafe'),
    body,
    likeCount: 0,
    likedByMe: false,
    likesUsernames: [],
    comments: [],
    createdAt: '2026-09-10T10:00:00Z',
  };
}

describe('ProfileComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ProfileComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfileComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {
          paramMap: of(convertToParamMap({ username: 'nube_tinta' })),
          snapshot: { queryParamMap: convertToParamMap({}) },
        } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const create = (): ProfileComponent => {
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    http.expectOne('/api/members/nube_tinta').flush(profile());
    http.expectOne('/api/members/nube_tinta/followers').flush([card('apuntes_y_cafe'), card('admin', { role: 'ADMIN', staff: true })]);
    http.expectOne('/api/members/nube_tinta/wall?page=0&size=10').flush({
      items: [wallPost(1, '¡Qué bonito escribes!')],
      page: 0, size: 10, totalElements: 1, totalPages: 1,
    });
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('renders the member headline and the wall posts', () => {
    create();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('nube_tinta');
    expect(page.textContent).toContain('Voz amable');
    expect(page.textContent).toContain('¡Qué bonito escribes!');
  });

  it('shows the not-found state when the member does not exist', () => {
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    http.expectOne('/api/members/nube_tinta').flush('no existe', { status: 404, statusText: 'Not Found' });
    http.expectOne('/api/members/nube_tinta/followers').flush([]);
    http.expectOne('/api/members/nube_tinta/wall?page=0&size=10')
      .flush({ items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 });
    fixture.detectChanges();

    const component = fixture.componentInstance;
    expect(component.notFound()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Miembro no encontrado');
  });

  it('keeps the followers preview to a maximum of nine avatars', () => {
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    const many = Array.from({ length: 12 }, (_, i) => card('miembro_' + i));
    http.expectOne('/api/members/nube_tinta').flush(profile());
    http.expectOne('/api/members/nube_tinta/followers').flush(many);
    http.expectOne('/api/members/nube_tinta/wall?page=0&size=10')
      .flush({ items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 });

    expect(fixture.componentInstance.followersPreview().length).toBe(9);
  });

  it('"load more" appends the next wall page and marks the wall complete', () => {
    const component = create();
    component.loadWall(false);
    http.expectOne('/api/members/nube_tinta/wall?page=1&size=10').flush({
      items: [wallPost(2, '¡Y esta firma nueva!')],
      page: 1, size: 10, totalElements: 2, totalPages: 2,
    });

    expect(component.wallPosts().map((entry) => entry.id)).toEqual([1, 2]);
    expect(component.wallComplete()).toBe(true);
  });

  it('formats the joined date in the forum tone', () => {
    const component = create();
    expect(component.shortDate('2020-06-08T00:00:00Z')).toBe('8 jun 2020');
  });

  it('the social dialog drops stale entries and shows retry on failure', () => {
    const component = create();
    component.socialMembers.set([card('rancio')]); // contenido de un diálogo anterior
    component.openSocial('followers');

    expect(component.socialMembers()).toEqual([]); // nada rancio mientras carga
    expect(component.socialLoading()).toBe(true);

    http.expectOne('/api/members/nube_tinta/followers')
      .flush('boom', { status: 500, statusText: 'Server Error' });
    expect(component.socialLoading()).toBe(false);
    expect(component.socialFailed()).toBe(true);

    component.loadSocialList('followers', 'nube_tinta'); // Reintentar
    http.expectOne('/api/members/nube_tinta/followers').flush([card('apuntes_y_cafe')]);
    expect(component.socialFailed()).toBe(false);
    expect(component.socialMembers().map((member) => member.username)).toEqual(['apuntes_y_cafe']);
  });
});
