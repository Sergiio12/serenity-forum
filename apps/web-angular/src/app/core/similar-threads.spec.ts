import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { ForumApi } from './forum-api.service';
import { ThreadListItem } from './models/api.models';

describe('ForumApi similar threads', () => {
  let http: HttpTestingController;
  let api: ForumApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ForumApi);
  });

  afterEach(() => http.verify());

  it('fetches the similar threads block of a thread', () => {
    const similar: Partial<ThreadListItem>[] = [
      { id: 9, title: 'Respiración consciente en cinco pasos' },
    ];
    let result: ThreadListItem[] | null = null;
    api.similarThreads(5, 5).subscribe((list) => (result = list));

    const req = http.expectOne('/api/threads/5/similar?limit=5');
    expect(req.request.method).toBe('GET');
    req.flush(similar);
    expect(result?.[0]?.title).toBe('Respiración consciente en cinco pasos');
  });
});
