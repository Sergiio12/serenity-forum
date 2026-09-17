import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { JournalEvent } from '../../core/models/api.models';
import { AdminComponent } from './admin.component';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';

function event(id: number, over: Partial<JournalEvent> = {}): JournalEvent {
  return {
    id,
    createdAt: '2026-09-16T10:00:00Z',
    level: 'INFO',
    channel: 'audit',
    actor: 'anónimo',
    ip: '203.0.113.7',
    correlationId: 'corr-' + id + '-abc123def4567890',
    action: 'request_unauthenticated',
    detail: 'ip=203.0.113.7 · POST /api/auth/2fa/setup',
    ...over,
  };
}

describe('AdminComponent — diario de eventos', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let calls: Array<{ page: number; filters: Record<string, string | undefined> }>;
  let fail: boolean;
  let toasts: string[];

  const boot = (): AdminComponent => {
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    calls = [];
    fail = false;
    toasts = [];

    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            members: () => of({ items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }),
            search: () => of({ members: { items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }, threads: [], posts: [] }),
            categories: () => of([]),
            site: () => of({ siteName: 'Serenity', tagline: '', registrationOpen: true, rulesText: '', accessMode: 'PUBLIC' }),
            journalEvents: (page: number, _size: number, filters: Record<string, string | undefined>) => {
              calls.push({ page, filters });
              return fail
                ? throwError(() => new Error('500'))
                : of({ items: [event(31), event(30)], page, size: 20, totalElements: 2, totalPages: 1 });
            },
          },
        },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, isAuthenticated: () => true, user: () => null } },
        {
          provide: FeedbackService,
          useValue: {
            success: (m: string) => toasts.push(m),
            info: (m: string) => toasts.push(m),
            error: (m: string) => toasts.push('error: ' + m),
            warning: (m: string) => toasts.push(m),
          },
        },
        { provide: ConfirmService, useValue: { confirm: async () => true } },
      ],
    });
  });

  it('abrir la pestaña carga la primera página una sola vez', () => {
    const component = boot();
    component.selectTab('events');
    component.selectTab('events');
    expect(calls).toHaveLength(1);
    expect(calls[0].page).toBe(0);
    expect(component.journalEvents()!.items).toHaveLength(2);
  });

  it('los filtros vuelven a la página 0 y viajan al servidor', () => {
    const component = boot();
    component.selectTab('events');
    component.evLevel.set('ERROR');
    component.evActor.set('anónimo');
    component.evIp.set('203.0.113.7');
    component.evTerm.set('setup');

    component.applyJournalFilters();

    const last = calls[calls.length - 1];
    expect(last.page).toBe(0);
    expect(last.filters).toMatchObject({ level: 'ERROR', actor: 'anónimo', ip: '203.0.113.7', term: 'setup' });
  });

  it('«Ver cadena» filtra por la correlación de la petición', () => {
    const component = boot();
    component.selectTab('events');
    const chain = event(31);

    component.followChain(chain);

    expect(component.evCorrelation()).toBe(chain.correlationId);
    const last = calls[calls.length - 1];
    expect(last.filters).toMatchObject({ correlation: chain.correlationId });
    expect(component.evExpanded()).toBeNull();
  });

  it('expande y colapsa el detalle de un evento', () => {
    const component = boot();
    component.selectTab('events');
    const target = event(30);

    component.toggleEvent(target);
    expect(component.evExpanded()).toBe(30);
    component.toggleEvent(target);
    expect(component.evExpanded()).toBeNull();
  });

  it('un fallo del servidor marca el error y avisa', () => {
    const component = boot();
    fail = true;
    component.loadJournal(0);

    expect(component.eventsFailed()).toBe(true);
    expect(component.journalEvents()).toBeNull();
    expect(toasts.join(' ')).toContain('No se pudo cargar el diario de eventos.');
  });

  it('quitar filtros limpia los siete criterios y recarga', () => {
    const component = boot();
    component.selectTab('events');
    component.evLevel.set('WARN');
    component.evChannel.set('system');
    component.evCorrelation.set('corr-1-xyz');
    component.clearJournalFilters();

    expect(component.evLevel()).toBe('');
    expect(component.evChannel()).toBe('');
    expect(component.evCorrelation()).toBe('');
    const last = calls[calls.length - 1];
    expect(last.filters).toMatchObject({ level: '', channel: '', correlation: '' });
  });
});
