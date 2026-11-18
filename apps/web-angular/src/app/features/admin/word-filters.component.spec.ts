import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { WordFiltersComponent } from './word-filters.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';
import { WordFilter, WordFilterAction } from '../../core/models/api.models';

const buildFilter = (id: number, over: Partial<WordFilter> = {}): WordFilter => ({
  id,
  pattern: 'pastill[aá]s',
  action: 'QUARANTINE',
  enabled: true,
  hits: 7,
  createdByUsername: 'admin',
  createdAt: '2026-08-01T10:00:00Z',
  ...over,
});

/**
 * Automoderación de la consola de administración: alta, activación y borrado
 * de reglas. Las llamadas se graban y el backend es autoridad de duplicados.
 */
describe('WordFiltersComponent — filtros de palabras', () => {
  let fixture: ComponentFixture<WordFiltersComponent>;
  let filters: WordFilter[];
  let filterLoads: number;
  let loadFails: boolean;
  let createCalls: Array<{ pattern: string; action: WordFilterAction }>;
  let toggleCalls: Array<{ id: number; enabled: boolean }>;
  let deleteCalls: number[];
  let confirmAnswer: boolean;
  let toasts: string[];

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [WordFiltersComponent],
      providers: [
        {
          provide: ForumApi,
          useValue: {
            wordFilters: () => {
              filterLoads += 1;
              return loadFails ? throwError(() => new Error('down')) : of(filters);
            },
            createWordFilter: (pattern: string, action: WordFilterAction) => {
              createCalls.push({ pattern, action });
              return of(buildFilter(99, { pattern, action }));
            },
            setWordFilterEnabled: (id: number, enabled: boolean) => {
              toggleCalls.push({ id, enabled });
              return of(buildFilter(id, { enabled }));
            },
            deleteWordFilter: (id: number) => {
              deleteCalls.push(id);
              return of(undefined);
            },
          },
        },
        {
          provide: FeedbackService,
          useValue: {
            success: (message: string) => toasts.push('ok: ' + message),
            error: (message: string) => toasts.push('error: ' + message),
          },
        },
        { provide: ConfirmService, useValue: { confirm: async () => confirmAnswer } },
      ],
    });
    fixture = TestBed.createComponent(WordFiltersComponent);
    fixture.detectChanges();
    // La carga inicial del panel no cuenta en las aserciones de recarga.
    filterLoads = 0;
    return fixture.componentInstance;
  };

  beforeEach(() => {
    filters = [buildFilter(1), buildFilter(2, { pattern: 'spamgratis', enabled: false })];
    filterLoads = 0;
    loadFails = false;
    createCalls = [];
    toggleCalls = [];
    deleteCalls = [];
    confirmAnswer = true;
    toasts = [];
  });

  it('alta de filtro: recorta el patrón, limpia el campo y recarga la lista', () => {
    const component = setup();
    component.pattern.set('  criptopatín  ');
    component.action.set('BLOCK');
    component.create();

    expect(createCalls).toEqual([{ pattern: 'criptopatín', action: 'BLOCK' }]);
    expect(component.pattern()).toBe('');
    expect(toasts).toContainEqual('ok: Filtro añadido: criptopatín');
    expect(filterLoads).toBe(1);
    expect(component.saving()).toBe(false);
  });

  it('la regla se envía desde el formulario, no al soltar el Enter del IME', () => {
    const component = setup();
    component.pattern.set('ejemplo'); fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('input[name="pattern"]') as HTMLInputElement;
    const form = field.closest('form')!;
    const action = form.querySelector('select[name="action"]')!;
    const submitButton = form.querySelector('button[type="submit"]')!;
    expect(action.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(field.compareDocumentPosition(submitButton) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    expect(createCalls).toEqual([]);
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(createCalls).toEqual([{ pattern: 'ejemplo', action: 'QUARANTINE' }]);
  });

  it('no dispara altas sin patrón o con una en vuelo', () => {
    const component = setup();

    component.pattern.set('   ');
    component.create();

    component.saving.set(true);
    component.pattern.set('spam');
    component.create();

    expect(createCalls).toEqual([]);
  });

  it('activar/desactivar conserva el historial y recarga', () => {
    const component = setup();
    component.toggle(filters[0]);

    expect(toggleCalls).toEqual([{ id: 1, enabled: false }]);
    expect(filterLoads).toBe(1);
    expect(component.busyId()).toBeNull();
  });

  it('eliminar pide confirmación; cancelar no toca el servidor', async () => {
    const component = setup();

    confirmAnswer = false;
    await component.remove(filters[1]);
    expect(deleteCalls).toEqual([]);

    confirmAnswer = true;
    await component.remove(filters[1]);
    expect(deleteCalls).toEqual([2]);
    expect(toasts).toContainEqual('ok: Filtro eliminado.');
    expect(filterLoads).toBe(1);
  });

  it('carga las reglas al abrir el panel', () => {
    const component = setup();
    expect(component.loaded()).toBe(true);
    expect(component.filters().length).toBe(2);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('spamgratis');
  });

  it('las reglas que no llegan no se presentan como «no hay reglas» y ofrecen reintento', () => {
    loadFails = true;
    const component = setup();

    expect(component.failed()).toBe(true);
    expect(component.loaded()).toBe(false);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('No pudimos cargar las reglas');
    expect(text).not.toContain('No hay reglas.');
    expect(toasts).toContainEqual('error: No se pudo cargar la automoderación.');

    loadFails = false;
    component.load();
    fixture.detectChanges();
    expect(component.failed()).toBe(false);
    expect(component.loaded()).toBe(true);
    expect(filterLoads).toBe(1);
  });

  it('explica cada acción en lenguaje de consola', () => {
    const component = setup();
    expect(component.actionLabel('BLOCK')).toBe('Rechazar el mensaje');
    expect(component.actionLabel('QUARANTINE')).toBe('Retener para el equipo');
  });
});
