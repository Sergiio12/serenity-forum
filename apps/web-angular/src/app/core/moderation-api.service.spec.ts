import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { ModerationApi } from './moderation-api.service';

/**
 * Contract of the staff console facade: the routes, verbs and parameters it
 * sends are the ones `docs/API.md` lists, and usernames travel encoded.
 */
describe('ModerationApi', () => {
  let api: ModerationApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    api = TestBed.inject(ModerationApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('pages the report queue and only sends the status when it filters', () => {
    api.reports('ALL', 2, 15).subscribe();
    const all = http.expectOne((request) => request.url === '/api/reports');
    expect(all.request.params.get('page')).toBe('2');
    expect(all.request.params.has('status')).toBe(false);
    all.flush({ items: [], page: 2, size: 15, totalElements: 0, totalPages: 0 });

    api.reports('OPEN').subscribe();
    const pending = http.expectOne((request) => request.url === '/api/reports');
    expect(pending.request.params.get('status')).toBe('OPEN');
    pending.flush({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 });

    api.bulkReports([1, 2], 'RESOLVE', 'nota').subscribe();
    const bulk = http.expectOne('/api/reports/bulk');
    expect(bulk.request.method).toBe('POST');
    expect(bulk.request.body).toEqual({ ids: [1, 2], action: 'RESOLVE', note: 'nota' });
    bulk.flush({ processed: 2, skipped: 0 });
  });

  it('encodes usernames in sanction routes and sends the duration as given', () => {
    api.banUser('nube tinta', 'spam', null).subscribe();
    const ban = http.expectOne('/api/moderation/users/nube%20tinta/ban');
    expect(ban.request.body).toEqual({ reason: 'spam', durationSeconds: null });
    ban.flush({});

    api.liftIsolation('a b', 'c/d').subscribe();
    const lift = http.expectOne('/api/moderation/users/a%20b/isolate/c%2Fd');
    expect(lift.request.method).toBe('DELETE');
    lift.flush(null);

    api.changeRole('admin', 'STAFF').subscribe();
    const role = http.expectOne('/api/moderation/users/admin/role');
    expect(role.request.method).toBe('PUT');
    expect(role.request.body).toEqual({ role: 'STAFF' });
    role.flush({});
  });

  it('filters the moderation log by action and moderator only when asked', () => {
    api.moderationLog(0, 15).subscribe();
    const plain = http.expectOne((request) => request.url === '/api/moderation/log');
    expect(plain.request.params.keys().sort()).toEqual(['page', 'size']);
    plain.flush({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 });

    api.moderationLog(1, 15, 'BAN_USER', 'EquipoSerenidad').subscribe();
    const filtered = http.expectOne((request) => request.url === '/api/moderation/log');
    expect(filtered.request.params.get('action')).toBe('BAN_USER');
    expect(filtered.request.params.get('moderator')).toBe('EquipoSerenidad');
    filtered.flush({ items: [], page: 1, size: 15, totalElements: 0, totalPages: 0 });
  });

  it('reads and writes the fine permissions of a member', () => {
    api.permissionCatalog().subscribe();
    http.expectOne('/api/admin/permissions').flush([]);
    api.setUserPermissions('nube_tinta', [{ permission: 'WARN', allowed: true }]).subscribe();
    const put = http.expectOne('/api/admin/users/nube_tinta/permissions');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ grants: [{ permission: 'WARN', allowed: true }] });
    put.flush({});
  });
});
