import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { FeedbackService } from '../../core/feedback.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { LogEntry, Page } from '../../core/models/api.models';
import { ACTION_LABELS } from '../../shared/moderation-actions';
import { ModerationLogComponent } from './moderation-log.component';

const entry = (id: number, action: string): LogEntry => ({
  id, action, targetType: 'USUARIO', targetLabel: 'nube_tinta', detail: 'motivo', moderatorUsername: 'admin',
  createdAt: '2026-10-01T10:00:00Z',
});

const pageOf = (items: LogEntry[], totalPages = 1): Page<LogEntry> =>
  ({ items, page: 0, size: 15, totalElements: items.length, totalPages });

/**
 * La pestaña «Registro» por sí sola: carga, filtros (que no desaparecen cuando
 * no hay coincidencias), el preajuste del padre y el fallo con «Reintentar».
 */
describe('ModerationLogComponent', () => {
  let fixture: ComponentFixture<ModerationLogComponent>;
  let calls: Array<{ page: number; action?: string; moderator?: string }>;
  let answer: () => Page<LogEntry>;
  let failing: boolean;
  let toasts: string[];

  beforeEach(() => {
    calls = [];
    failing = false;
    toasts = [];
    answer = () => pageOf([entry(1, 'BAN'), entry(2, 'UNBAN')]);
    TestBed.configureTestingModule({
      imports: [ModerationLogComponent],
      providers: [
        provideRouter([]),
        { provide: ModerationApi, useValue: { moderationLog: (page: number, _size: number, action?: string, moderator?: string) => {
          calls.push({ page, action, moderator });
          return failing ? throwError(() => ({ status: 503 })) : of(answer());
        } } },
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push(m), success: () => undefined, info: () => undefined } },
      ],
    });
    fixture = TestBed.createComponent(ModerationLogComponent);
  });

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it('carga al abrirse, ofrece todas las etiquetas y el tono distingue sanción de restitución', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(calls).toEqual([{ page: 0, action: undefined, moderator: undefined }]);
    expect(el().querySelectorAll('tbody tr').length).toBe(2);
    expect(component.actions[0].value).toBe('');
    expect(component.actions.length).toBe(Object.keys(ACTION_LABELS).length + 1);
    expect(component.actionLabel('POST_APPROVED')).toBe('Cuarentena: aprobado');
    expect(component.actionLabel('DESCONOCIDA')).toBe('DESCONOCIDA');
    expect(component.actionTone('BAN')).toBe('danger');
    expect(component.actionTone('UNBAN')).toBe('calm');
    expect(component.actionTone('WARN')).toBe('warn');
    expect(component.actionTone('CREATE_FORUM')).toBe('info');
    expect(component.actionTone('DISMISS_REPORT')).toBe('neutral');
  });

  it('mantiene las cabeceras y las etiquetas de columna para la vista móvil', () => {
    fixture.detectChanges();
    const table = el().querySelector('table.mobile-cards')!;
    expect(table.getAttribute('role')).toBe('table');
    expect(table.querySelectorAll('thead [scope="col"]').length).toBe(5);
    expect(Array.from(table.querySelectorAll('tbody tr:first-child td')).map((cell) => cell.getAttribute('data-label')))
      .toEqual([null, 'Objetivo', 'Detalle', 'Moderador', 'Cuándo']);
  });

  it('los filtros siguen a la vista cuando no coinciden con nada, y «Quitar filtros» los limpia (U-74)', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    answer = () => pageOf([]);
    component.moderator.set('nadie');
    component.apply();
    fixture.detectChanges();
    expect(calls.at(-1)).toEqual({ page: 0, action: undefined, moderator: 'nadie' });
    expect(el().querySelector('.log-filters')).not.toBeNull();
    expect(el().textContent).toContain('Ninguna acción coincide con los filtros.');
    const clear = [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Quitar filtros'));
    expect(clear).toBeDefined();

    answer = () => pageOf([entry(1, 'BAN')]);
    clear!.click();
    fixture.detectChanges();
    expect(component.moderator()).toBe('');
    expect(calls.at(-1)).toEqual({ page: 0, action: undefined, moderator: undefined });
    expect(el().querySelector('.log-filters button:last-child')?.textContent).not.toContain('Quitar filtros');
  });

  it('sin acciones y sin filtros no hay filtros que mostrar, solo el estado vacío', () => {
    answer = () => pageOf([]);
    fixture.detectChanges();
    expect(el().querySelector('.log-filters')).toBeNull();
    expect(el().textContent).toContain('Aún no hay acciones registradas.');
  });

  it('la acción preajustada desde fuera recarga desde la primera página; cambiar el selector también', () => {
    fixture.componentRef.setInput('action', 'MUTE');
    fixture.detectChanges();
    expect(calls).toEqual([{ page: 0, action: 'MUTE', moderator: undefined }]);
    expect((el().querySelector('.log-filters select') as HTMLSelectElement).value).toBe('MUTE');
    const component = fixture.componentInstance;
    component.goToPage(2);
    expect(calls.at(-1)?.page).toBe(2);
    component.action.set('WARN');
    fixture.detectChanges();
    expect(calls.at(-1)).toEqual({ page: 0, action: 'WARN', moderator: undefined });
  });

  it('un fallo muestra el panel con «Reintentar», que vuelve a pedir el registro', () => {
    failing = true;
    fixture.detectChanges();
    expect(fixture.componentInstance.failed()).toBe(true);
    expect(toasts).toEqual(['No se pudo cargar el registro de auditoría.']);
    expect(el().querySelector('app-load-error')).not.toBeNull();
    failing = false;
    (el().querySelector('app-load-error button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(calls.length).toBe(2);
    expect(el().querySelectorAll('tbody tr').length).toBe(2);
  });
});
