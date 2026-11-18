import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { Page, Report } from '../../core/models/api.models';
import { NotificationStore } from '../../core/notification-store';
import { SafetyApi } from '../../core/safety-api.service';
import { ModerationComponent } from './moderation.component';
import { moderationNotificationMock } from './moderation-notification.mock';

const report = (id: number, status: Report['status'] = 'OPEN'): Report => ({
  id, postId: id + 100, threadId: 4, threadTitle: `Caso ${id}`, reporterUsername: 'lectora',
  reason: `Motivo ${id}`, category: 'RULE_BREAK', status, resolutionNote: null,
  handledByUsername: null, createdAt: '2026-01-01T00:00:00Z', handledAt: null, content: null,
});
const page = (items: Report[], index = 0, totalPages = 1): Page<Report> => ({
  items, page: index, size: 15, totalElements: items.length, totalPages,
});
const reports = [report(1), report(2), report(3), report(4, 'RESOLVED')];
const result = { requested: 1, processed: 1, skipped: 0 };

describe('Cola de denuncias: selección y decisiones por lote', () => {
  let fixture: ComponentFixture<ModerationComponent>;
  let component: ModerationComponent;
  let api: Record<string, jest.Mock>;
  let feedback: { success: jest.Mock; error: jest.Mock; info: jest.Mock };
  let confirm: jest.Mock;
  let permissions: ReturnType<typeof signal<string[]>>;

  beforeEach(() => {
    permissions = signal(['moderation.reports', 'moderation.posts', 'moderation.bans']);
    feedback = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
    confirm = jest.fn(async () => true);
    api = {
      reports: jest.fn(() => of(page(reports))),
      appeals: jest.fn(() => of(page([]))),
      resolveReport: jest.fn(() => of(report(1, 'RESOLVED'))),
      dismissReport: jest.fn(() => of(report(1, 'DISMISSED'))),
      bulkReports: jest.fn(() => of(result)),
      deletePost: jest.fn(() => of(undefined)),
    };
    const params = convertToParamMap({ pestana: 'denuncias' });
    TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: params }, queryParamMap: of(params) } },
        { provide: AuthStore, useValue: {
          isAdmin: () => false, isStaff: () => true, sessionEpoch: () => 0,
          can: (key: string) => permissions().includes(key), canModerateContent: () => permissions().includes('moderation.posts'),
        } },
        { provide: ForumApi, useValue: api },
        { provide: ModerationApi, useValue: api },
        { provide: SafetyApi, useValue: {} },
        { provide: ConfirmService, useValue: { confirm: (...args: unknown[]) => confirm(...args), current: () => null } },
        { provide: FeedbackService, useValue: feedback },
        { provide: NotificationStore, useValue: moderationNotificationMock() },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    fixture.destroy();
    jest.restoreAllMocks();
  });

  it('explica el alcance de la página y anuncia la selección parcial en la casilla general', () => {
    const root = fixture.nativeElement as HTMLElement;
    const all = root.querySelector<HTMLInputElement>('.select-all input')!;
    expect(root.querySelector('.select-all')?.textContent).toContain('esta página');
    expect(all.indeterminate).toBe(false);
    root.querySelector<HTMLInputElement>('#report-2 .pick')!.click();
    fixture.detectChanges();
    expect(all.checked).toBe(false);
    expect(all.indeterminate).toBe(true);
    expect(root.querySelector('.report-selection-status')?.textContent).toContain('1 denuncia seleccionada');
    all.click(); fixture.detectChanges();
    expect(all.checked).toBe(true);
    expect(all.indeterminate).toBe(false);
    expect([...component.selected()].sort()).toEqual([1, 2, 3]);
    expect(root.querySelector('.report-selection-status')?.textContent).toContain('3 denuncias seleccionadas');
  });

  it('descarta la nota común cuando se desmarca la última denuncia o toda la página', () => {
    component.toggleSelect(1, true);
    component.bulkNote.set('no aplicar a otro lote');
    component.toggleSelect(1, false);
    expect(component.bulkNote()).toBe('');
    component.toggleSelectAll(true);
    component.bulkNote.set('otra nota');
    component.toggleSelectAll(false);
    expect(component.bulkNote()).toBe('');
  });

  it('al decidir la última seleccionada también descarta la nota del lote, pero no la de las restantes', async () => {
    component.toggleSelect(1, true);
    component.toggleSelect(2, true);
    component.bulkNote.set('nota compartida');
    await component.resolve(reports[0]);
    expect([...component.selected()]).toEqual([2]);
    expect(component.bulkNote()).toBe('nota compartida');
    api['resolveReport'].mockReturnValueOnce(of(report(2, 'RESOLVED')));
    await component.resolve(reports[1]);
    expect(component.selected().size).toBe(0);
    expect(component.bulkNote()).toBe('');
  });

  it('al quitar la selección desde la barra devuelve el foco a la casilla elegida', () => {
    const root = fixture.nativeElement as HTMLElement;
    const picked = root.querySelector<HTMLInputElement>('#report-2 .pick')!;
    picked.click(); fixture.detectChanges();
    component.bulkNote.set('borrador'); fixture.detectChanges();
    const clear = root.querySelector<HTMLButtonElement>('.bulk-clear')!;
    clear.focus(); clear.click(); fixture.detectChanges();
    expect(component.selected().size).toBe(0);
    expect(component.bulkNote()).toBe('');
    expect(document.activeElement).toBe(picked);
  });

  it('Escape respeta los diálogos y solo devuelve el foco si estaba en la barra', () => {
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLInputElement>('#report-1 .pick')!.click(); fixture.detectChanges();
    const dialog = document.createElement('div'); dialog.setAttribute('role', 'dialog'); document.body.append(dialog);
    component.onReportEscape(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.selected().size).toBe(1);
    dialog.remove();
    const filter = root.querySelector<HTMLButtonElement>('.filter-row .chip')!;
    filter.focus();
    component.onReportEscape(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    fixture.detectChanges();
    expect(component.selected().size).toBe(0);
    expect(document.activeElement).toBe(filter);
  });

  it('no borra la selección ni anuncia una decisión de una cola que se cambió mientras llegaba', async () => {
    const pending = new Subject<Report>();
    api['resolveReport'].mockReturnValueOnce(pending);
    await component.resolve(reports[0]);
    component.setFilter('ALL');
    component.toggleSelect(2, true);
    component.bulkNote.set('nota de la cola nueva');
    const refresh = new Subject<Page<Report>>();
    api['reports'].mockReturnValueOnce(refresh);
    pending.next(report(1, 'RESOLVED')); pending.complete(); fixture.detectChanges();
    expect(component.selected().has(2)).toBe(true);
    expect(component.bulkNote()).toBe('nota de la cola nueva');
    expect(component.loading()).toBe(true);
    expect((fixture.nativeElement.querySelector('.bulk-bar .btn-primary') as HTMLButtonElement).disabled).toBe(true);
    expect(feedback.success).not.toHaveBeenCalled();
    refresh.next(page([report(1, 'RESOLVED'), reports[1], reports[2]])); refresh.complete(); fixture.detectChanges();
    expect(component.selected().has(2)).toBe(true);
    expect(component.bulkNote()).toBe('nota de la cola nueva');
  });

  it('una decisión fallida de otra cola no muestra un error obsoleto ni borra el lote actual', async () => {
    const pending = new Subject<Report>();
    api['resolveReport'].mockReturnValueOnce(pending);
    await component.resolve(reports[0]);
    component.setFilter('ALL');
    component.toggleSelect(3, true); component.bulkNote.set('borrador nuevo');
    pending.error({ status: 503 }); fixture.detectChanges();
    expect(component.selected().has(3)).toBe(true);
    expect(component.bulkNote()).toBe('borrador nuevo');
    expect(feedback.error).not.toHaveBeenCalled();
  });

  it('la actualización tras eliminar un mensaje conserva otras denuncias seleccionadas y su nota', async () => {
    const pending = new Subject<void>();
    api['deletePost'].mockReturnValueOnce(pending);
    await component.deleteReported(reports[0]);
    component.toggleSelect(2, true); component.bulkNote.set('solo para la segunda');
    const refresh = new Subject<Page<Report>>();
    api['reports'].mockReturnValueOnce(refresh);
    pending.next(); pending.complete(); fixture.detectChanges();
    expect(component.selected().has(2)).toBe(true);
    expect(component.bulkNote()).toBe('solo para la segunda');
    expect((fixture.nativeElement.querySelector('.bulk-bar .btn-primary') as HTMLButtonElement).disabled).toBe(true);
    refresh.next(page(reports)); refresh.complete(); fixture.detectChanges();
    expect(component.selected().has(2)).toBe(true);
    expect(component.bulkNote()).toBe('solo para la segunda');
    expect(feedback.success).toHaveBeenCalledWith('Mensaje eliminado.');
  });

  it('bloquea el lote si se está eliminando una de las denuncias seleccionadas', async () => {
    const pending = new Subject<void>();
    api['deletePost'].mockReturnValueOnce(pending);
    await component.deleteReported(reports[0]);
    component.toggleSelect(1, true); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('.bulk-bar .btn-primary') as HTMLButtonElement).disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('.bulk-wait')?.textContent).toContain('Espera');
    pending.complete();
  });

  it('la respuesta de un lote anterior revalida sin borrar una selección posterior ni anunciarla', async () => {
    const pending = new Subject<typeof result>();
    api['bulkReports'].mockReturnValueOnce(pending);
    component.toggleSelect(1, true); component.bulkNote.set('nota anterior');
    await component.bulkClose('RESOLVE');
    component.setFilter('ALL');
    component.toggleSelect(2, true); component.bulkNote.set('nota posterior');
    const refresh = new Subject<Page<Report>>();
    api['reports'].mockReturnValueOnce(refresh);
    pending.next(result); pending.complete(); fixture.detectChanges();
    expect(component.selected().has(2)).toBe(true);
    expect(component.bulkNote()).toBe('nota posterior');
    expect(feedback.success).not.toHaveBeenCalled();
    refresh.next(page([report(1, 'RESOLVED'), reports[1], reports[2]])); refresh.complete(); fixture.detectChanges();
    expect(component.selected().has(2)).toBe(true);
    expect(component.bulkNote()).toBe('nota posterior');
  });

  it('vuelve a la última página disponible si una operación deja vacía la página final', () => {
    jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
    api['reports'].mockImplementation((_filter: string, index: number) =>
      of(index === 1 ? page([], 1, 1) : page([reports[0]], 0, 1)));
    component.goToReportPage(1); fixture.detectChanges();
    expect(component.reportPage()).toBe(0);
    expect(component.reports()?.items.map((item) => item.id)).toEqual([1]);
    expect(api['reports']).toHaveBeenLastCalledWith('OPEN', 0);
  });
});
