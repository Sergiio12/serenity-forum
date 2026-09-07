import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { ForumApi } from './forum-api.service';
import { SearchResults } from './models/api.models';

describe('ForumApi member content search', () => {
  let http: HttpTestingController;
  let api: ForumApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ForumApi);
  });

  afterEach(() => http.verify());

  it('requests the "find all content" view of a member', () => {
    const results: Partial<SearchResults> = { query: 'nube_tinta' };
    let payload: SearchResults | null = null;
    api.searchByAuthor('nube_tinta').subscribe((r) => (payload = r));

    const req = http.expectOne('/api/search?author=nube_tinta');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('q')).toBeNull();
    req.flush(results);
    expect(payload?.query).toBe('nube_tinta');
  });
});
