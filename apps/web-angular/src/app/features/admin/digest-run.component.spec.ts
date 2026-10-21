import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { DigestRunComponent } from './digest-run.component';

describe('DigestRunComponent', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DigestRunComponent, HttpClientTestingModule],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('does nothing until pressed, then shows the report of the run', () => {
    const fixture = TestBed.createComponent(DigestRunComponent);
    fixture.detectChanges();
    http.expectNone('/api/admin/digest/run');

    fixture.componentInstance.run();
    const req = http.expectOne('/api/admin/digest/run');
    expect(req.request.method).toBe('POST');
    req.flush({ candidates: 4, sent: 2, skipped: 1, failed: 1 });
    fixture.detectChanges();

    const text = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
    expect(text).toContain('4 pendientes · 2 enviados · 1 sin novedades · 1 fallidos');
  });

  it('shows the problem when the API refuses', () => {
    const fixture = TestBed.createComponent(DigestRunComponent);
    fixture.detectChanges();
    fixture.componentInstance.run();
    http.expectOne('/api/admin/digest/run').flush(
      { title: 'Forbidden', detail: 'Permiso denegado.' }, { status: 403, statusText: 'Forbidden' },
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Permiso denegado.');
    expect(fixture.componentInstance.running()).toBe(false);
  });
});
