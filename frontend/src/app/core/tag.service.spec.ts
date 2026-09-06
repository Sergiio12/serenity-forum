import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { TagService } from './tag.service';

describe('TagService', () => {
  let service: TagService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(TagService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('parses the raw tag input: trims, dedupes and caps at five', () => {
    expect(service.parse(' ansiedad , respiro ,ansiedad, Ansiedad ')).toEqual(['ansiedad', 'respiro']);
    expect(service.parse('')).toEqual([]);
    expect(service.parse('a, b, c, d, e, f')).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('formats tags back into the input text', () => {
    expect(service.format(['ansiedad', 'respiro'])).toBe('ansiedad, respiro');
  });

  it('suggests tags querying the API when the term is long enough', () => {
    const suggestions: Array<{ slug: string; title: string; useCount: number }> = [];
    service.suggest('rela').subscribe((tags) => suggestions.push(...tags));

    const request = http.expectOne((req) => req.url === '/api/tags/search' && req.params.get('q') === 'rela');
    request.flush([{ slug: 'relajación', title: 'relajación', useCount: 2 }]);

    expect(suggestions).toEqual([{ slug: 'relajación', title: 'relajación', useCount: 2 }]);
  });

  it('asks the default suggestions for short terms', () => {
    let called = 0;
    service.suggest('r').subscribe(() => called++);
    http.expectOne((req) => req.url === '/api/tags/search' && req.params.get('q') === '').flush([]);
    expect(called).toBe(1);
  });
});
