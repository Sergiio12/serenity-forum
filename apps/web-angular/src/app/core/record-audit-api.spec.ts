import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { ForumApi } from './forum-api.service';
import { RecordAudit, RecordEntityOption, RecordRevision } from './models/api.models';

/**
 * Contract tests of the record audit sections (ADR 0006). They pin the URLs and the
 * query parameters: the panel reads rows the board cannot load any more, so a
 * parameter dropped or renamed here would silently turn into an empty table.
 */
describe('ForumApi auditoría de registros', () => {
  let api: ForumApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    api = TestBed.inject(ForumApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks what can be inspected', () => {
    let result: RecordEntityOption[] | undefined;
    api.recordEntities().subscribe((value) => (result = value));

    const req = http.expectOne('/api/admin/records/entities');
    expect(req.request.method).toBe('GET');
    req.flush([{ entity: 'posts', title: 'Mensajes' }]);
    expect(result?.[0].title).toBe('Mensajes');
  });

  it('filters the deleted rows by entity, actor and window', () => {
    api.deletedRecords('forum_threads', 2, 20, 'EquipoSerenidad', '2026-09-01T00:00:00Z').subscribe();

    const req = http.expectOne((request) => request.url === '/api/admin/records/deleted');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('entity')).toBe('forum_threads');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('size')).toBe('20');
    expect(req.request.params.get('actor')).toBe('EquipoSerenidad');
    expect(req.request.params.get('since')).toBe('2026-09-01T00:00:00Z');
    req.flush({ items: [], page: 2, size: 20, totalElements: 0, totalPages: 0 });
  });

  it('leaves the optional filters out when they are empty', () => {
    api.deletedRecords('posts', 0, 20, undefined, undefined).subscribe();

    const req = http.expectOne((request) => request.url === '/api/admin/records/deleted');
    expect(req.request.params.has('actor')).toBe(false);
    expect(req.request.params.has('since')).toBe(false);
    expect(req.request.params.get('entity')).toBe('posts');
    req.flush({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
  });

  it('asks for the changes of a window', () => {
    api.recordChanges('posts', '2026-09-01T00:00:00Z', 50).subscribe();

    const req = http.expectOne((request) => request.url === '/api/admin/records/changes');
    expect(req.request.params.get('entity')).toBe('posts');
    expect(req.request.params.get('since')).toBe('2026-09-01T00:00:00Z');
    expect(req.request.params.get('limit')).toBe('50');
    req.flush([]);
  });

  it('asks for the revisions of one row, newest first', () => {
    let revisions: RecordRevision[] | undefined;
    api.recordHistory('posts', 34, 25).subscribe((value) => (revisions = value));

    const req = http.expectOne('/api/admin/records/posts/34/history?limit=25');
    expect(req.request.method).toBe('GET');
    req.flush([{ rev: 9, type: 'MODIFICADO', at: '2026-09-02T10:00:00Z', memberId: 4, username: 'nube_tinta' }]);
    expect(revisions?.[0].username).toBe('nube_tinta');
    expect(revisions?.[0].type).toBe('MODIFICADO');
  });

  it('opens the card of one row by entity and identifier', () => {
    let card: RecordAudit | undefined;
    api.recordCard('member_notes', 12).subscribe((value) => (card = value));

    const req = http.expectOne('/api/admin/records/member_notes/12');
    expect(req.request.method).toBe('GET');
    req.flush({
      entity: 'member_notes', id: 12, label: 'admin — nota', deleted: true,
      createdAt: '2026-09-01T10:00:00Z', createdBy: 'admin', updatedAt: null, updatedBy: null,
      deletedAt: '2026-09-02T10:00:00Z', deletedBy: 'admin',
    });
    expect(card?.deleted).toBe(true);
    expect(card?.deletedBy).toBe('admin');
  });
});
