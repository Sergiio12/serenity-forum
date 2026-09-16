import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { SystemLog, SystemLogStats } from '../../core/models/api.models';
import { AdminComponent } from './admin.component';
import { ForumApi } from '../../core/forum-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';

function log(id: number, over: Partial<SystemLog> = {}): SystemLog {
  return {
    id,
    level: 'ERROR',
    source: 'api',
    message: 'Consulta lenta en /api/threads',
    detail: 'EL: 850ms',
    username: null,
    path: '/api/threads/7',
    httpMethod: 'GET',
    httpStatus: 500,
    resolved: false,
    resolvedBy: null,
    createdAt: '2026-09-16T08:00:00Z',
    ...over,
  };
}

function stats(open: number): SystemLogStats {
  return { errors24h: open, warnings24h: 1, total24h: open + 1, open, sources: ['api'] };
}

describe('AdminComponent — registro del sistema', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let logCalls: Array<{ page: number; level: string | undefined; source: string | undefined; openOnly: boolean }>;
  let resolveCalls: number[];
  let resolveAllCalls: number;
  let logsFail: boolean;
  let confirmAnswer: boolean;
  let toasts: string[];
  let openCount: number;
  let totalLogs: number;

  const boot = (): AdminComponent => {
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    logCalls = [];
    resolveCalls = [];
    resolveAllCalls = 0;
    logsFail = false;
    confirmAnswer = true;
    toasts = [];
    openCount = 2;
    totalLogs = 2;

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
            systemLogStats: () => of(stats(openCount)),
            systemLogs: (page: number, _size: number, level?: string, source?: string, openOnly?: boolean) => {
              logCalls.push({ page, level, source, openOnly: openOnly === true });
              if (logsFail) {
                return throwError(() => new Error('500'));
              }
              return of({ items: [log(11), log(12)], page, size: 20, totalElements: totalLogs, totalPages: 1 });
            },
            resolveSystemLog: (id: number) => {
              resolveCalls.push(id);
              return logsFail ? throwError(() => new Error('500')) : of({});
            },
            resolveAllSystemLogs: () => {
              resolveAllCalls += 1;
              return of({});
            },
          },
        },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, isAuthenticated: () => true, user: () => null } },
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push('error: ' + m), info: (m: string) => toasts.push('info: ' + m) } },
        { provide: ConfirmService, useValue: { confirm: () => Promise.resolve(confirmAnswer) } },
      ],
    }).compileComponents();
  });

  it('entrar en la pestaña carga resumen y primera página sin filtros', () => {
    const component = boot();
    expect(logCalls).toEqual([]); // aún no: la pestaña no se abrió

    component.selectTab('logs');

    expect(logCalls).toEqual([{ page: 0, level: undefined, source: undefined, openOnly: false }]);
    expect(component.systemLogTotal()).toBe(2);
    expect(component.systemLogs().length).toBe(2);

    // volver a tocar la pestaña no dispara recargas si ya tiene resumen
    component.selectTab('logs');
    expect(logCalls.length).toBe(1);
  });

  it('los filtros reinician a la página 0 y el checkbox va con cada llamada', () => {
    const component = boot();
    component.selectTab('logs');

    component.systemLogLevel.set('ERROR');
    component.systemLogSource.set('api');
    component.filterSystemLogs();
    expect(logCalls.at(-1)).toEqual({ page: 0, level: 'ERROR', source: 'api', openOnly: false });

    component.toggleSystemLogOpenOnly();
    expect(component.systemLogOpenOnly()).toBe(true);
    expect(logCalls.at(-1)).toEqual({ page: 0, level: 'ERROR', source: 'api', openOnly: true });
  });

  it('moverse por las páginas respeta los límites', () => {
    totalLogs = 45; // 3 páginas de 20
    const component = boot();
    component.selectTab('logs');
    expect(component.systemLogPageCount()).toBe(3);

    component.moveSystemLogPage(1);
    expect(logCalls.at(-1)!.page).toBe(1);
    expect(component.systemLogPage()).toBe(1);

    component.moveSystemLogPage(-1);
    component.moveSystemLogPage(-1); // no baja de 0
    expect(component.systemLogPage()).toBe(0);
  });

  it('cerrar un incidente recarga la página visible y libera el candado', () => {
    const component = boot();
    component.selectTab('logs');
    logCalls.length = 0;

    component.resolveSystemLog(11);

    expect(resolveCalls).toEqual([11]);
    expect(logCalls.length).toBe(1);
    expect(component.systemLogBusy()).toBe(false);
  });

  it('si el cierre falla avisa y no recarga', () => {
    const component = boot();
    component.selectTab('logs');
    logCalls.length = 0;
    logsFail = true;

    component.resolveSystemLog(11);

    expect(component.systemLogBusy()).toBe(false);
    expect(logCalls.length).toBe(0);
    expect(toasts).toEqual(['error: No se pudo cerrar el incidente.']);
  });

  it('«cerrar todos» sin incidentes abiertos ni enseña confirmación', async () => {
    openCount = 0;
    const component = boot();
    component.selectTab('logs');

    await component.resolveAllSystemLogs();

    expect(resolveAllCalls).toBe(0);

    // con incidentes: cancelar tampoco toca el servidor
    openCount = 3;
    component.systemLogStats.set(stats(3));
    confirmAnswer = false;
    await component.resolveAllSystemLogs();
    expect(resolveAllCalls).toBe(0);
  });

  it('«cerrar todos» confirmado cierra, vuelve a la primera página y libera', async () => {
    const component = boot();
    component.selectTab('logs');
    component.moveSystemLogPage(0); // estado base
    logCalls.length = 0;

    await component.resolveAllSystemLogs();

    expect(resolveAllCalls).toBe(1);
    expect(logCalls.at(-1)!.page).toBe(0);
    expect(component.systemLogBusy()).toBe(false);
    expect(toasts).toEqual([]);
  });
});
