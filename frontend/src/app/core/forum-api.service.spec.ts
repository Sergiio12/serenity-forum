import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { ForumApi } from './forum-api.service';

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

  it('requests the upcoming birthdays inside the window', () => {
    const entries = [{
      card: { id: 3, username: 'Ana', displayName: 'Ana', avatarUrl: null, primaryRole: 'MEMBER', online: false, lastSeenAt: 'now' },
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

  it('clears the birthday with a null birth date', () => {
    api.updateProfile(null, null, null, null).subscribe();

    const req = http.expectOne('/api/members/me');
    expect(req.request.body.birthDate).toBeNull();
    req.flush({ username: 'yo', birthDate: null });
  });
});
