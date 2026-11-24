import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { I18nService } from '../../core/i18n/i18n.service';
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
  let access = signal(true);
  let session = signal(0);

  beforeEach(() => {
    access = signal(true);
    session = signal(0);
    calls = [];
    failing = false;
    toasts = [];
    answer = () => pageOf([entry(1, 'BAN'), entry(2, 'UNBAN')]);
    TestBed.configureTestingModule({
      imports: [ModerationLogComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { can: (key: string) => key === 'moderation.audit' && access(), sessionEpoch: session } },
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
    expect(component.actions()[0].value).toBe('');
    expect(component.actions().length).toBe(Object.keys(ACTION_LABELS).length + 1);
    expect(component.actionLabel('POST_APPROVED')).toBe('Cuarentena: aprobado');
    expect(component.actionLabel('DESCONOCIDA')).toBe('DESCONOCIDA');
    expect(component.actionTone('BAN')).toBe('danger');
    expect(component.actionTone('UNBAN')).toBe('calm');
    expect(component.actionTone('WARN')).toBe('warn');
    expect(component.actionTone('CREATE_FORUM')).toBe('info');
    expect(component.actionTone('DISMISS_REPORT')).toBe('neutral');
  });

  it('aplica el nombre con un formulario nativo, no con el keyup que termina una composición', () => {
    fixture.detectChanges();
    const field = el().querySelector<HTMLInputElement>('#log-moderator-filter')!;
    const form = field.closest('form')!;
    expect(form.querySelector('button[type="submit"]')).not.toBeNull();
    field.value = 'equipo';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    expect(calls).toHaveLength(1);

    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(calls.at(-1)?.moderator).toBe('equipo');
    expect(calls).toHaveLength(2);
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

  it('conserva los filtros y el foco durante la carga y descarta respuestas antiguas', () => {
    fixture.detectChanges();
    document.body.appendChild(el());
    const component = fixture.componentInstance;
    const older = new Subject<Page<LogEntry>>();
    const newer = new Subject<Page<LogEntry>>();
    jest.spyOn(TestBed.inject(ModerationApi), 'moderationLog').mockReturnValueOnce(older).mockReturnValueOnce(newer);
    const input = el().querySelector<HTMLInputElement>('.log-filters input')!;
    input.focus();

    component.moderator.set('equipo');
    component.apply();
    fixture.detectChanges();
    expect(el().querySelector('.log-filters input')).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(el().querySelector('p[role="status"]')?.textContent).toContain('Cargando');
    component.moderator.set('admin');
    component.apply();
    expect(older.observed).toBe(false);
    older.next(pageOf([entry(7, 'BAN')]));
    older.error({ status: 503 });
    expect(component.loading()).toBe(true);
    expect(toasts).toEqual([]);
    newer.next(pageOf([entry(8, 'WARN')]));
    fixture.detectChanges();
    expect(component.entries()?.items.map((item) => item.id)).toEqual([8]);
    expect(document.activeElement).toBe(input);
    el().remove();
  });

  it('al reintentar conserva los filtros enviados, no el texto nuevo que aún no se aplicó', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const failed = new Subject<Page<LogEntry>>();
    const request = jest.spyOn(TestBed.inject(ModerationApi), 'moderationLog')
      .mockReturnValueOnce(failed).mockReturnValueOnce(of(pageOf([entry(3, 'WARN')])));
    component.moderator.set('equipo');
    component.apply();
    component.moderator.set('texto sin aplicar');
    failed.error({ status: 503 });
    fixture.detectChanges();
    expect(el().querySelector<HTMLInputElement>('.log-filters input')?.value).toBe('texto sin aplicar');
    (el().querySelector('app-load-error button') as HTMLButtonElement).click();
    expect(request).toHaveBeenLastCalledWith(0, 15, undefined, 'equipo');
    expect(component.moderator()).toBe('texto sin aplicar');
    expect(component.applied().moderator).toBe('equipo');
  });

  it('no solicita el registro sin permiso y lo carga al concederlo', () => {
    access.set(false);
    fixture.detectChanges();
    expect(calls).toEqual([]);
    expect(el().querySelector('table')).toBeNull();
    access.set(true);
    fixture.detectChanges();
    expect(calls).toEqual([{ page: 0, action: undefined, moderator: undefined }]);
    expect(el().querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('borra datos y filtros al retirar auditoría, sin mostrar un error de la petición antigua', () => {
    fixture.detectChanges();
    const pending = new Subject<Page<LogEntry>>();
    jest.spyOn(TestBed.inject(ModerationApi), 'moderationLog').mockReturnValueOnce(pending);
    const component = fixture.componentInstance;
    component.moderator.set('nombre privado');
    component.apply();
    access.set(false);
    pending.error({ status: 503 }); // before Angular gets a chance to repaint
    fixture.detectChanges();
    expect(component.entries()).toBeNull();
    expect(component.moderator()).toBe('');
    expect(component.applied().moderator).toBe('');
    expect(el().querySelector('table')).toBeNull();
    expect(el().querySelector('.log-filters')).toBeNull();
    expect(toasts).toEqual([]);
    access.set(true);
    fixture.detectChanges();
    expect(calls.at(-1)).toEqual({ page: 0, action: undefined, moderator: undefined });
    expect(el().querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('al cambiar de sesión descarta respuestas y filtros anteriores aunque el nuevo usuario tenga permiso', () => {
    fixture.detectChanges();
    const pending = new Subject<Page<LogEntry>>();
    jest.spyOn(TestBed.inject(ModerationApi), 'moderationLog').mockReturnValueOnce(pending);
    const component = fixture.componentInstance;
    component.moderator.set('sesión anterior');
    component.apply();
    session.set(1);
    pending.next(pageOf([entry(99, 'WARN')]));
    fixture.detectChanges();
    expect(component.entries()?.items.map((item) => item.id)).toEqual([1, 2]);
    expect(component.moderator()).toBe('');
    expect(component.applied().moderator).toBe('');
    expect(el().textContent).not.toContain('sesión anterior');
    expect(toasts).toEqual([]);
    expect(calls.at(-1)).toEqual({ page: 0, action: undefined, moderator: undefined });
  });

  it('mantiene el botón de reintento enfocado y ocupado hasta que termina, sin pedir dos veces', () => {
    failing = true;
    fixture.detectChanges();
    document.body.appendChild(el());
    const pending = new Subject<Page<LogEntry>>();
    const request = jest.spyOn(TestBed.inject(ModerationApi), 'moderationLog').mockReturnValueOnce(pending);
    const button = el().querySelector('app-load-error button') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();
    expect(button.isConnected).toBe(true);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.disabled).toBe(false);
    button.click();
    expect(request).toHaveBeenCalledTimes(1);
    pending.error({ status: 503 });
    fixture.detectChanges();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-busy')).toBeNull();
    el().remove();
  });

  it('cambiar el tipo no aplica a escondidas el nombre aún sin enviar', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.moderator.set('texto sin aplicar');
    component.action.set('WARN');
    fixture.detectChanges();
    expect(calls.at(-1)).toEqual({ page: 0, action: 'WARN', moderator: undefined });
    expect(component.moderator()).toBe('texto sin aplicar');
    expect(el().querySelector('.log-filter-hint')?.textContent).toContain('sin aplicar');
    component.apply();
    fixture.detectChanges();
    expect(calls.at(-1)).toEqual({ page: 0, action: 'WARN', moderator: 'texto sin aplicar' });
  });

  it('limpia ambos filtros aunque el cambio de tipo aún no se haya repintado', () => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.moderator.set('admin');
    component.apply();
    component.action.set('WARN');
    component.clear();
    fixture.detectChanges();
    expect(calls.at(-1)).toEqual({ page: 0, action: undefined, moderator: undefined });
    expect(component.applied()).toEqual({ action: '', moderator: '' });
  });

  it('traduce el tipo de objetivo y ordena los filtros en el idioma actual', async () => {
    fixture.detectChanges();
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    try {
      fixture.detectChanges();
      expect(el().querySelector('.target-type')?.textContent?.trim()).toBe('user');
      const labels = Array.from(el().querySelectorAll<HTMLOptionElement>('#log-action-filter option'))
        .slice(1).map((option) => option.textContent!.trim());
      expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, 'en-GB')));
    } finally {
      await i18n.set('es');
    }
  });

  it('al quitar filtros conserva el foco aunque la lista quede vacía', () => {
    fixture.detectChanges();
    document.body.appendChild(el());
    const component = fixture.componentInstance;
    component.moderator.set('admin');
    component.apply();
    fixture.detectChanges();
    answer = () => pageOf([]);
    const clear = Array.from(el().querySelectorAll<HTMLButtonElement>('.log-filter-actions button'))
      .find((button) => button.textContent?.includes('Quitar filtros'))!;
    clear.focus();
    clear.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(el().querySelector('#moderation-log-title'));
    expect(el().querySelector('.log-filters')).toBeNull();
    el().remove();
  });

  it('recupera la última página disponible si el registro se acortó mientras se paginaba', () => {
    answer = () => pageOf([entry(1, 'BAN')], 3);
    fixture.detectChanges();
    const api = TestBed.inject(ModerationApi);
    const request = jest.spyOn(api, 'moderationLog')
      .mockReturnValueOnce(of({ items: [], page: 2, size: 15, totalElements: 16, totalPages: 2 }))
      .mockReturnValueOnce(of({ items: [entry(16, 'WARN')], page: 1, size: 15, totalElements: 16, totalPages: 2 }));
    fixture.componentInstance.goToPage(2);
    fixture.detectChanges();
    expect(request.mock.calls.map((call) => call[0])).toEqual([2, 1]);
    expect(fixture.componentInstance.page()).toBe(1);
    expect(fixture.componentInstance.entries()?.items[0].id).toBe(16);
    expect(el().textContent).not.toContain('Aún no hay acciones registradas.');
  });

  it('al quedar sin entradas reinicia el registro en la página cero', () => {
    answer = () => pageOf([entry(1, 'BAN')], 3);
    fixture.detectChanges();
    const request = jest.spyOn(TestBed.inject(ModerationApi), 'moderationLog')
      .mockReturnValueOnce(of({ items: [], page: 2, size: 15, totalElements: 0, totalPages: 0 }))
      .mockReturnValueOnce(of({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 }));
    fixture.componentInstance.goToPage(2); fixture.detectChanges();
    expect(request.mock.calls.map((call) => call[0])).toEqual([2, 0]);
    expect(fixture.componentInstance.page()).toBe(0);
    expect(el().querySelector('.queue-page-status')?.textContent).toContain('Sin resultados');
    expect(el().textContent).toContain('Aún no hay acciones registradas.');
  });

  it('al paginar lleva el foco al encabezado y anuncia la página recibida', () => {
    answer = () => pageOf([entry(1, 'BAN')], 3);
    fixture.detectChanges();
    jest.spyOn(TestBed.inject(ModerationApi), 'moderationLog')
      .mockReturnValueOnce(of({ ...pageOf([entry(2, 'WARN')], 3), page: 1 }));
    document.body.appendChild(el());
    const pageTwo = el().querySelector<HTMLButtonElement>('app-pagination button[aria-label="Página 2"]')!;
    pageTwo.focus();
    pageTwo.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(el().querySelector('#moderation-log-title'));
    expect(el().querySelector('.queue-page-status')?.textContent).toContain('Página 2 de 3');
    el().remove();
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
