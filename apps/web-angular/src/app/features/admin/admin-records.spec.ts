import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';

import { Page, RecordAudit, RecordRevision } from '../../core/models/api.models';
import { AdminRecordsComponent } from './admin-records.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';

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

describe('AdminRecordsComponent — pestaña de registros (auditoría)', () => {
  let fixture: ComponentFixture<AdminRecordsComponent>;
  let deletedCalls: Array<{ entity: string; page: number; actor: string | undefined; since: string | undefined }>;
  let changeCalls: Array<{ entity: string; since: string | undefined }>;
  let historyCalls: Array<{ entity: string; id: number }>;
  let cardCalls: Array<{ entity: string; id: number }>;
  let recordsFail: boolean;
  let historyFail: boolean;
  let toasts: string[];
  let deletedTotal: number;

  /** Renders the tab, which is what the console does when the administrator enters it. */
  const boot = (): AdminRecordsComponent => {
    fixture = TestBed.createComponent(AdminRecordsComponent);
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
      imports: [AdminRecordsComponent],
      providers: [
        {
          provide: ForumApi,
          useValue: {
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
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push('error: ' + m), info: (m: string) => toasts.push('info: ' + m), success: (m: string) => toasts.push('success: ' + m) } },
      ],
    }).compileComponents();
  });

  it('al mostrarse elige la primera entidad y pide sus borrados página 0', () => {
    const component = boot();

    expect(component.recordEntity()).toBe('THREAD');
    expect(component.recordEntityTitle()).toBe('Hilos');
    expect(deletedCalls).toEqual([{ entity: 'THREAD', page: 0, actor: undefined, since: undefined }]);
    expect(component.recordTotal()).toBe(2);
  });

  it('el filtro de actor se aplica al enviar, no al soltar Enter tras componer', () => {
    const component = boot();
    component.recordActor.set('equipo'); fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('input[name="actor"]') as HTMLInputElement;
    const form = field.closest('form')!;
    const date = form.querySelector('input[name="since"]')!;
    const submitButton = form.querySelector('button[type="submit"]')!;
    expect(date.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(field.compareDocumentPosition(submitButton) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    expect(deletedCalls).toHaveLength(1);
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(deletedCalls).toHaveLength(2);
    expect(deletedCalls[1].actor).toBe('equipo');
  });

  it('Actualizar aplica el actor desde la primera página y cierra una ficha ya desactualizada', () => {
    const component = boot();
    component.openRecord(row(11));
    component.recordPage.set(1);
    component.recordActor.set('  equipo  ');
    fixture.detectChanges();
    // jsdom does not implement the browser's default submit-button action.
    const form = fixture.nativeElement.querySelector('.records-toolbar') as HTMLFormElement;
    expect(form.querySelector('.records-refresh[type="submit"]')).not.toBeNull();
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(deletedCalls.at(-1)).toEqual({ entity: 'THREAD', page: 0, actor: 'equipo', since: undefined });
    expect(component.recordDetail()).toBeNull();
    expect(component.recordPage()).toBe(0);
  });

  it('los filtros de borrados viajan recortados: actor sólo si escrito, fecha a medianoche UTC', () => {
    const component = boot();

    component.recordActor.set('  nube_tinta  ');
    component.recordSince.set('2026-09-10');
    component.filterRecords();

    expect(deletedCalls.at(-1)).toEqual({ entity: 'THREAD', page: 0, actor: 'nube_tinta', since: '2026-09-10T00:00:00Z' });
  });

  it('la ventana de cambios usa su propio endpoint y es de una sola página', () => {
    const component = boot();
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

  it('ignora la página antigua cuando una búsqueda posterior responde primero', () => {
    const component = boot();
    const previous = new Subject<Page<RecordAudit>>();
    const current = new Subject<Page<RecordAudit>>();
    jest.spyOn(TestBed.inject(ForumApi), 'deletedRecords').mockReturnValueOnce(previous).mockReturnValueOnce(current);

    component.recordActor.set('antes');
    component.filterRecords();
    component.recordActor.set('ahora');
    component.filterRecords();
    current.next({ items: [row(22)], page: 0, size: 20, totalElements: 1, totalPages: 1 });
    previous.next({ items: [row(11)], page: 0, size: 20, totalElements: 1, totalPages: 1 });

    expect(component.recordRows().map((entry) => entry.id)).toEqual([22]);
    expect(component.recordLoading()).toBe(false);
    expect(previous.observed).toBe(false);
  });

  it('descarta ficha e historial pendientes al cambiar el filtro', () => {
    const component = boot();
    const card = new Subject<RecordAudit>();
    const history = new Subject<RecordRevision[]>();
    jest.spyOn(TestBed.inject(ForumApi), 'recordCard').mockReturnValueOnce(card);
    jest.spyOn(TestBed.inject(ForumApi), 'recordHistory').mockReturnValueOnce(history);

    component.openRecord(row(11));
    expect(component.recordDetailLoading()).toBe(true);
    component.filterRecords();
    card.next(row(11));
    history.next([{ rev: 1, type: 'BORRADO', at: '2026-01-01T00:00:00Z', memberId: 1, username: 'staff' }]);

    expect(component.recordDetailLoading()).toBe(false);
    expect(component.recordDetail()).toBeNull();
    expect(component.recordHistory()).toEqual([]);
    expect(card.observed).toBe(false);
    expect(history.observed).toBe(false);
  });

  it('no mezcla la ficha y el historial de dos registros abiertos seguidos', () => {
    const component = boot();
    const oldCard = new Subject<RecordAudit>();
    const oldHistory = new Subject<RecordRevision[]>();
    const newCard = new Subject<RecordAudit>();
    const newHistory = new Subject<RecordRevision[]>();
    jest.spyOn(TestBed.inject(ForumApi), 'recordCard').mockReturnValueOnce(oldCard).mockReturnValueOnce(newCard);
    jest.spyOn(TestBed.inject(ForumApi), 'recordHistory').mockReturnValueOnce(oldHistory).mockReturnValueOnce(newHistory);

    component.openRecord(row(11));
    component.openRecord(row(22));
    newCard.next(row(22));
    newHistory.next([{ rev: 2, type: 'CAMBIO', at: '2026-01-01T00:00:00Z', memberId: 1, username: 'staff' }]);
    oldCard.next(row(11));
    oldHistory.error(new Error('respuesta antigua'));

    expect(component.recordDetail()?.id).toBe(22);
    expect(component.recordHistory().map((revision) => revision.rev)).toEqual([2]);
    expect(component.recordDetailLoading()).toBe(false);
    expect(toasts).toEqual([]);
  });

  it('abrir una ficha pide historial y caja; un fallo de historial no tumba la ficha', () => {
    const component = boot();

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
    const before = component.recordRows().length;

    recordsFail = true;
    component.filterRecords();

    expect(component.recordLoading()).toBe(false);
    expect(toasts).toEqual(['error: No se pudo cargar el contenido borrado.']);
    expect(component.recordRows().length).toBe(before);
  });
});
