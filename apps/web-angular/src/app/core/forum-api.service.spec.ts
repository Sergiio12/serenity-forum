import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { ForumApi } from './forum-api.service';
import { UsernameAvailability } from './models/api.models';

/** API contract tests for the birthday widget and the profile payload. */
describe('ForumApi birthdays', () => {
  let api: ForumApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    api = TestBed.inject(ForumApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads and manages the community calendar through the typed API', () => {
    let page: unknown;
    api.communityEvents(2030, 5).subscribe((value) => (page = value));
    const list = http.expectOne((request) => request.url === '/api/events'
      && request.params.get('year') === '2030' && request.params.get('month') === '5');
    expect(list.request.method).toBe('GET');
    list.flush({ items: [], page: 0, size: 50, totalElements: 0, totalPages: 0 });
    expect(page).toBeTruthy();

    const payload = {
      title: 'Paseo sereno', description: 'Una vuelta tranquila.', startsAt: '2030-05-14T18:00:00Z',
      endsAt: null, location: null, meetingUrl: null, cancelled: false,
    };
    api.createCommunityEvent(payload).subscribe();
    const create = http.expectOne('/api/events');
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(payload);
    create.flush({ publicKey: 'event-key' });

    api.updateCommunityEvent('event-key', payload).subscribe();
    const update = http.expectOne('/api/events/event-key');
    expect(update.request.method).toBe('PUT');
    update.flush({ publicKey: 'event-key' });

    api.deleteCommunityEvent('event-key').subscribe();
    const remove = http.expectOne('/api/events/event-key');
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null);
  });

  it('reads and manages resources pinned to a forum', () => {
    let page: unknown;
    api.forumResources('guias').subscribe((value) => (page = value));
    const list = http.expectOne('/api/categories/guias/resources?page=0&size=20');
    expect(list.request.method).toBe('GET');
    list.flush({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    expect(page).toBeTruthy();

    const payload = {
      title: 'Respirar', summary: 'Una guía breve.', body: 'Contenido en texto plano.', externalUrl: null,
    };
    api.createForumResource('guias', payload).subscribe();
    const create = http.expectOne('/api/categories/guias/resources');
    expect(create.request.method).toBe('POST');
    expect(create.request.body).toEqual(payload);
    create.flush({ publicKey: 'resource-key' });

    api.forumResource('guias', 'resource-key').subscribe();
    const detail = http.expectOne('/api/categories/guias/resources/resource-key');
    expect(detail.request.method).toBe('GET');
    detail.flush({ publicKey: 'resource-key' });

    api.updateForumResource('guias', 'resource-key', payload).subscribe();
    const update = http.expectOne('/api/categories/guias/resources/resource-key');
    expect(update.request.method).toBe('PUT');
    update.flush({ publicKey: 'resource-key' });

    api.deleteForumResource('guias', 'resource-key').subscribe();
    const remove = http.expectOne('/api/categories/guias/resources/resource-key');
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null);
  });

  it('binds an appeal to the sanction shown while retaining compatibility with an older view', () => {
    api.createAppeal('Solicito revisar esta sanción.', 42).subscribe();
    const current = http.expectOne('/api/appeals');
    expect(current.request.method).toBe('POST');
    expect(current.request.body).toEqual({ message: 'Solicito revisar esta sanción.', banId: 42 });
    current.flush({ id: 9 });

    api.createAppeal('Solicito revisar esta sanción.').subscribe();
    const legacy = http.expectOne('/api/appeals');
    expect(legacy.request.body).toEqual({ message: 'Solicito revisar esta sanción.' });
    legacy.flush({ id: 10 });
  });

  it('requests the upcoming birthdays inside the window', () => {
    const entries = [{
      card: { id: 3, username: 'nube_tinta', displayName: 'nube_tinta', avatarUrl: null, primaryRole: 'MEMBER', online: false, lastSeenAt: 'now' },
      birthDate: '1999-09-06',
      birthdayToday: true,
      daysUntilBirthday: 0,
      turningAge: 27,
    }];
    let result: unknown;
    api.birthdays(7).subscribe((value) => (result = value));

    const req = http.expectOne('/api/members/birthdays?windowDays=7');
    expect(req.request.method).toBe('GET');
    req.flush(entries);
    expect((result as { birthdayToday: boolean }[])[0].birthdayToday).toBe(true);
  });

  it('sends the birth date when updating the profile', () => {
    let result: unknown;
    api.updateProfile('hola', 'Cáceres', 'firma', '1999-09-06').subscribe((value) => (result = value));

    const req = http.expectOne('/api/members/me');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ bio: 'hola', location: 'Cáceres', signature: 'firma', birthDate: '1999-09-06' });
    req.flush({ username: 'yo', birthDate: '1999-09-06' });
    expect(result).toBeTruthy();
  });

  it('reads and updates the site configuration', () => {
    let config: unknown;
    api.site().subscribe((value) => (config = value));

    const req = http.expectOne('/api/site');
    expect(req.request.method).toBe('GET');
    req.flush({ siteName: 'Serenity', tagline: 'Foro', registrationOpen: true, rulesText: '' });
    expect((config as { siteName: string }).siteName).toBe('Serenity');

    let saved: unknown;
    api.updateSite({ siteName: 'Nuevo', tagline: 'Lema', registrationOpen: false, rulesText: 'Normas' })
      .subscribe((value) => (saved = value));

    const put = http.expectOne('/api/admin/site');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ siteName: 'Nuevo', tagline: 'Lema', registrationOpen: false, rulesText: 'Normas' });
    put.flush({ siteName: 'Nuevo', tagline: 'Lema', registrationOpen: false, rulesText: 'Normas' });
    expect((saved as { registrationOpen: boolean }).registrationOpen).toBe(false);
  });

  it('deletes accounts through the admin endpoint', () => {
    let done = false;
    api.deleteAccount('condenado').subscribe(() => (done = true));

    const req = http.expectOne('/api/admin/users/condenado');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    expect(done).toBe(true);
  });

  it('comments on wall posts and likes those comments', () => {
    let post: unknown;
    api.commentOnWallPost(7, 'Buen comentario').subscribe((value) => (post = value));

    const req = http.expectOne('/api/profile-posts/7/comments');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ body: 'Buen comentario' });
    req.flush({ id: 7, comments: [{ id: 3 }] });
    expect((post as { id: number }).id).toBe(7);

    let comment: unknown;
    api.likeWallComment(3).subscribe((value) => (comment = value));

    const like = http.expectOne('/api/profile-posts/comments/3/like');
    expect(like.request.method).toBe('POST');
    like.flush({ id: 3, likeCount: 1, likedByMe: true });
    expect((comment as { likeCount: number }).likeCount).toBe(1);
  });

  it('pings the section the member is viewing', () => {
    let done = false;
    api.ping('la portada del foro').subscribe(() => (done = true));

    const req = http.expectOne('/api/presence/ping');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ section: 'la portada del foro' });
    req.flush(null);
    expect(done).toBe(true);
  });

  it('sends the gender when updating the profile', () => {
    api.updateProfile('bio', null, null, null, 'FEMALE').subscribe();

    const req = http.expectOne('/api/members/me');
    expect(req.request.body.gender).toBe('FEMALE');
    req.flush({ gender: 'FEMALE' });
  });

  it('checks username availability before registration', () => {
    let result: UsernameAvailability | null = null;
    api.usernameAvailable('nube_tinta_88').subscribe((res) => (result = res));

    const req = http.expectOne('/api/auth/username-available?username=nube_tinta_88');
    expect(req.request.method).toBe('GET');
    req.flush({ available: true, reason: 'Nombre de usuario disponible.' });
    expect(result && result.available).toBe(true);

    let taken: UsernameAvailability | null = null;
    api.usernameAvailable('nube_tinta').subscribe((res) => (taken = res));
    http.expectOne('/api/auth/username-available?username=nube_tinta')
        .flush({ available: false, reason: 'Ese nombre de usuario ya está en uso.' });
    expect(taken && taken.available).toBe(false);
  });

  it('clears the birthday with a null birth date', () => {
    api.updateProfile(null, null, null, null).subscribe();

    const req = http.expectOne('/api/members/me');
    expect(req.request.body.birthDate).toBeNull();
    req.flush({ username: 'yo', birthDate: null });
  });
});
