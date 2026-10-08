import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AdminComponent } from './admin.component';
import { ForumApi } from '../../core/forum-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';
import { AuthStore } from '../../core/auth-store';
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
describe('AdminComponent — filtros de palabras', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let filters: WordFilter[];
  let filterLoads: number;
  let createCalls: Array<{ pattern: string; action: WordFilterAction }>;
  let toggleCalls: Array<{ id: number; enabled: boolean }>;
  let deleteCalls: number[];
  let confirmAnswer: boolean;
  let toasts: string[];

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { isAdmin: () => true } },
        { provide: SafetyApi, useValue: { terms: () => of([]) } },
        {
          provide: ForumApi,
          useValue: {
            // Constructor del componente: directorio, tablones y config.
            search: () => of({ query: '', threads: {}, posts: {}, members: { items: [] } }),
            members: () => of({ items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }),
            categories: () => of([]),
            site: () => of({}),
            // Automoderación.
            wordFilters: () => {
              filterLoads += 1;
              return of(filters);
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
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    filters = [buildFilter(1), buildFilter(2, { pattern: 'spamgratis', enabled: false })];
    filterLoads = 0;
    createCalls = [];
    toggleCalls = [];
    deleteCalls = [];
    confirmAnswer = true;
    toasts = [];
  });

  it('alta de filtro: recorta el patrón, limpia el campo y recarga la lista', () => {
    const component = setup();
    component.newFilterPattern.set('  criptopatín  ');
    component.newFilterAction.set('BLOCK');
    component.createWordFilter();

    expect(createCalls).toEqual([{ pattern: 'criptopatín', action: 'BLOCK' }]);
    expect(component.newFilterPattern()).toBe('');
    expect(toasts).toContainEqual('ok: Filtro añadido: criptopatín');
    expect(filterLoads).toBe(1);
    expect(component.savingFilter()).toBe(false);
  });

  it('no dispara altas sin patrón o con una en vuelo', () => {
    const component = setup();

    component.newFilterPattern.set('   ');
    component.createWordFilter();

    component.savingFilter.set(true);
    component.newFilterPattern.set('spam');
    component.createWordFilter();

    expect(createCalls).toEqual([]);
  });

  it('activar/desactivar conserva el historial y recarga', () => {
    const component = setup();
    component.toggleWordFilter(filters[0]);

    expect(toggleCalls).toEqual([{ id: 1, enabled: false }]);
    expect(filterLoads).toBe(1);
    expect(component.busyFilterId()).toBeNull();
  });

  it('eliminar pide confirmación; cancelar no toca el servidor', async () => {
    const component = setup();

    confirmAnswer = false;
    await component.removeWordFilter(filters[1]);
    expect(deleteCalls).toEqual([]);

    confirmAnswer = true;
    await component.removeWordFilter(filters[1]);
    expect(deleteCalls).toEqual([2]);
    expect(toasts).toContainEqual('ok: Filtro eliminado.');
    expect(filterLoads).toBe(1);
  });

  it('explica cada acción en lenguaje de consola', () => {
    const component = setup();
    expect(component.filterActionLabel('BLOCK')).toBe('Rechazar el mensaje');
    expect(component.filterActionLabel('QUARANTINE')).toBe('Retener para el equipo');
  });
});
