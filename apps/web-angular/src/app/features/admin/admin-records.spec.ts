import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { RecordAudit } from '../../core/models/api.models';
import { AdminComponent } from './admin.component';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';

function row(id: number, over: Partial<RecordAudit> = {}): RecordAudit {
  return {
    entity: 'THREAD',
    id,
    label: 'No sé qué hacer con el insomnio',
    deleted: true,
    createdAt: '2026-09-01T10:00:00Z',
    createdBy: 'nube_tinta',
    updatedAt: null,
    updatedBy: null,
    deletedAt: '2026-09-14T20:00:00Z',
    deletedBy: 'nube_tinta',
    ...over,
  };
}

describe('AdminComponent — pestaña de registros (auditoría)', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let deletedCalls: Array<{ entity: string; page: number; actor: string | undefined; since: string | undefined }>;
  let changeCalls: Array<{ entity: string; since: string | undefined }>;
  let historyCalls: Array<{ entity: string; id: number }>;
  let cardCalls: Array<{ entity: string; id: number }>;
  let recordsFail: boolean;
  let historyFail: boolean;
  let toasts: string[];
  let deletedTotal: number;

  const boot = (): AdminComponent => {
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    deletedCalls = [];
    changeCalls = [];
    historyCalls = [];
    cardCalls = [];
    recordsFail = false;
    historyFail = false;
    toasts = [];
    deletedTotal = 2;

    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        { provide: SafetyApi, useValue: { terms: () => of([]) } },
        { provide: ModerationApi, useExisting: ForumApi },
        {
          provide: ForumApi,
          useValue: {
            members: () => of({ items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }),
            search: () => of({ members: { items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }, threads: [], posts: [] }),
            categories: () => of([]),
            site: () => of({ siteName: 'Serenity', tagline: '', registrationOpen: true, rulesText: '', accessMode: 'PUBLIC' }),
            recordEntities: () => of([{ entity: 'THREAD', title: 'Hilos' }, { entity: 'POST', title: 'Mensajes' }]),
            deletedRecords: (entity: string, page: number, _size: number, actor?: string, since?: string) => {
              deletedCalls.push({ entity, page, actor, since });
              if (recordsFail) {
                return throwError(() => new Error('500'));
              }
              return of({ items: [row(11), row(12)], page, size: 20, totalElements: deletedTotal, totalPages: 1 });
            },
            recordChanges: (entity: string, since: string | undefined, _size: number) => {
              changeCalls.push({ entity, since });
              return recordsFail ? throwError(() => new Error('500')) : of([row(12, { deleted: false })]);
            },
            recordHistory: (entity: string, id: number) => {
              historyCalls.push({ entity, id });
              if (historyFail) {
                return throwError(() => new Error('500'));
              }
              return of([{ rev: 1, type: 'INS', at: '2026-09-01T10:00:00Z', memberId: 4, username: 'nube_tinta' }]);
            },
            recordCard: (entity: string, id: number) => {
              cardCalls.push({ entity, id });
              return recordsFail ? throwError(() => new Error('500')) : of(row(id));
            },
          },
        },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, isAuthenticated: () => true, user: () => null } },
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push('error: ' + m), info: (m: string) => toasts.push('info: ' + m) } },
        { provide: ConfirmService, useValue: { confirm: () => Promise.resolve(true) } },
      ],
    }).compileComponents();
  });

  it('entrar en la pestaña elige la primera entidad y pide sus borrados página 0', () => {
    const component = boot();
    expect(deletedCalls).toEqual([]); // perezoso: hasta entrar no toca nada

    component.selectTab('records');

    expect(component.recordEntity()).toBe('THREAD');
    expect(component.recordEntityTitle()).toBe('Hilos');
    expect(deletedCalls).toEqual([{ entity: 'THREAD', page: 0, actor: undefined, since: undefined }]);
    expect(component.recordTotal()).toBe(2);
  });

  it('los filtros de borrados viajan recortados: actor sólo si escrito, fecha a medianoche UTC', () => {
    const component = boot();
    component.selectTab('records');

    component.recordActor.set('  nube_tinta  ');
    component.recordSince.set('2026-09-10');
    component.filterRecords();

    expect(deletedCalls.at(-1)).toEqual({ entity: 'THREAD', page: 0, actor: 'nube_tinta', since: '2026-09-10T00:00:00Z' });
  });

  it('la ventana de cambios usa su propio endpoint y es de una sola página', () => {
    const component = boot();
    component.selectTab('records');
    deletedCalls.length = 0;

    component.selectRecordMode('changes');

    expect(changeCalls).toEqual([{ entity: 'THREAD', since: undefined }]);
    expect(deletedCalls).toEqual([]); // los borrados no intervienen
    expect(component.recordPageCount()).toBe(1);

    const before = changeCalls.length;
    component.moveRecordPage(1); // sin paginar
    expect(changeCalls.length).toBe(before);
    expect(component.recordLoading()).toBe(false);
  });

  it('los borrados sí pagan y respetan los límites', () => {
    deletedTotal = 41; // 3 páginas (20 + 20 + 1)
    const component = boot();
    component.selectTab('records');
    expect(component.recordPageCount()).toBe(3);

    component.moveRecordPage(1);
    expect(deletedCalls.at(-1)!.page).toBe(1);
    component.moveRecordPage(1);
    component.moveRecordPage(1); // pasa del total: quieto
    expect(component.recordPage()).toBe(2);
    component.moveRecordPage(-1);
    component.moveRecordPage(-1);
    component.moveRecordPage(-1); // no baja de 0
    expect(component.recordPage()).toBe(0);
  });

  it('cambiar de entidad repide borrados y cambiar de modo repite consulta', () => {
    const component = boot();
    component.selectTab('records');
    deletedCalls.length = 0;
    changeCalls.length = 0;

    component.selectRecordEntity('POST');
    expect(deletedCalls.at(-1)).toEqual({ entity: 'POST', page: 0, actor: undefined, since: undefined });

    component.selectRecordMode('changes');
    expect(changeCalls.at(-1)!.entity).toBe('POST');

    // mismos modos repetidos quedan quietos
    const n = changeCalls.length;
    component.selectRecordMode('changes');
    expect(changeCalls.length).toBe(n);
  });

  it('abrir una ficha pide historial y caja; un fallo de historial no tumba la ficha', () => {
    const component = boot();
    component.selectTab('records');

    historyFail = true;
    component.openRecord(row(11));

    expect(historyCalls).toEqual([{ entity: 'THREAD', id: 11 }]);
    expect(cardCalls).toEqual([{ entity: 'THREAD', id: 11 }]);
    expect(toasts).toContain('error: No se pudo cargar el historial de revisiones.');
    expect(component.recordDetail()!.id).toBe(11); // la caja llegó
    expect(component.recordDetailLoading()).toBe(false);

    component.closeRecordDetail();
    expect(component.recordDetail()).toBeNull();
    expect(component.recordHistory()).toEqual([]);
  });

  it('un fallo de carga de filas suelta el spinner y avisa sin vaciar lo visible', () => {
    const component = boot();
    component.selectTab('records');
    const before = component.recordRows().length;

    recordsFail = true;
    component.filterRecords();

    expect(component.recordLoading()).toBe(false);
    expect(toasts).toEqual(['error: No se pudo cargar el contenido borrado.']);
    expect(component.recordRows().length).toBe(before);
  });
});
