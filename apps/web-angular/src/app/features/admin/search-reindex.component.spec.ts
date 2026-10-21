import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { SearchReindexComponent } from './search-reindex.component';

describe('SearchReindexComponent', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SearchReindexComponent, HttpClientTestingModule],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('does nothing until pressed, then shows the report of the rebuild', () => {
    const fixture = TestBed.createComponent(SearchReindexComponent);
    fixture.detectChanges();
    http.expectNone('/api/admin/search/reindex');

    fixture.componentInstance.run();
    const req = http.expectOne('/api/admin/search/reindex');
    expect(req.request.method).toBe('POST');
    req.flush({ threads: 120, posts: 980, analyzerVersion: 1, durationMillis: 342, rebuiltAt: '2026-10-10T10:00:00Z' });
    fixture.detectChanges();

    const text = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    expect(text).toContain('120 hilos · 980 mensajes · 342 ms · analizador v1');
  });

  it('shows the problem when another rebuild is already running', () => {
    const fixture = TestBed.createComponent(SearchReindexComponent);
    fixture.detectChanges();
    fixture.componentInstance.run();
    http.expectOne('/api/admin/search/reindex').flush(
      { title: 'Conflict', detail: 'Ya hay una reconstrucción del índice en marcha.' },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Ya hay una reconstrucción del índice en marcha.');
    expect(fixture.componentInstance.running()).toBe(false);
  });
});
