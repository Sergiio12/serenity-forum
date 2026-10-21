import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { FeedbackService } from '../../core/feedback.service';
import { EmailDigestState } from '../../core/models/api.models';
import { EmailDigestComponent } from './email-digest.component';

const OFF: EmailDigestState = { available: true, status: 'off', email: null, lastSentAt: null };
const PENDING: EmailDigestState = { available: true, status: 'pending', email: 'n***@test.local', lastSentAt: null };
const ACTIVE: EmailDigestState = {
  available: true, status: 'active', email: 'n***@test.local', lastSentAt: '2026-10-05T09:00:00Z',
};

describe('EmailDigestComponent', () => {
  let http: HttpTestingController;
  let toasts: string[];

  beforeEach(async () => {
    toasts = [];
    await TestBed.configureTestingModule({
      imports: [EmailDigestComponent, HttpClientTestingModule],
      providers: [
        {
          provide: FeedbackService,
          useValue: {
            success: (message: string) => toasts.push(`success:${message}`),
            info: (message: string) => toasts.push(`info:${message}`),
          },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function render(state: EmailDigestState) {
    const fixture = TestBed.createComponent(EmailDigestComponent);
    fixture.detectChanges();
    http.expectOne('/api/digest').flush(state);
    fixture.detectChanges();
    return fixture;
  }

  it('renders nothing when the installation has no mail', () => {
    const fixture = render({ ...OFF, available: false });
    expect((fixture.nativeElement.textContent as string).trim()).toBe('');
  });

  it('also stays hidden when the state cannot be read', () => {
    const fixture = TestBed.createComponent(EmailDigestComponent);
    fixture.detectChanges();
    http.expectOne('/api/digest').flush({ title: 'caído' }, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect((fixture.nativeElement.textContent as string).trim()).toBe('');
  });

  it('asking posts and moves to the pending copy with the masked address', () => {
    const fixture = render(OFF);
    expect(fixture.nativeElement.textContent).toContain('Quiero recibirlo');

    fixture.componentInstance.request();
    const req = http.expectOne('/api/digest');
    expect(req.request.method).toBe('POST');
    req.flush(PENDING);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('n***@test.local');
    expect(text).toContain('Volver a enviar el enlace');
    expect(toasts).toEqual(['success:Te hemos enviado un enlace de confirmación. Revisa tu correo.']);
  });

  it('shows the API problem when the relay refuses and keeps the state', () => {
    const fixture = render(OFF);
    fixture.componentInstance.request();
    http.expectOne('/api/digest').flush(
      { title: 'Service Unavailable', detail: 'No hemos podido enviar el correo de confirmación.' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No hemos podido enviar el correo de confirmación.');
    expect(fixture.componentInstance.state()?.status).toBe('off');
    expect(fixture.componentInstance.busy()).toBe(false);
  });

  it('active shows the last send and cancelling deletes and returns to off', () => {
    const fixture = render(ACTIVE);
    expect(fixture.nativeElement.textContent).toContain('Último envío');
    expect(fixture.nativeElement.textContent).toContain('Dejar de recibirlo');

    fixture.componentInstance.cancel();
    const req = http.expectOne('/api/digest');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(fixture.componentInstance.state()?.status).toBe('off');
    expect(fixture.nativeElement.textContent).toContain('Quiero recibirlo');
    expect(toasts).toEqual(['info:No recibirás más resúmenes por correo.']);
  });
});
