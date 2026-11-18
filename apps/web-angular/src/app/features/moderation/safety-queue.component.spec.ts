import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { Page, SafetyOutcome, SafetyOverview, SafetySignal } from '../../core/models/api.models';
import { SafetyApi } from '../../core/safety-api.service';
import { SafetyQueueComponent } from './safety-queue.component';

const buildSignal = (key: string, over: Partial<SafetySignal> = {}): SafetySignal => ({
  key,
  member: { username: 'nube_tinta', role: 'MEMBER', trophyPoints: 3, postCount: 12 } as SafetySignal['member'],
  source: 'LEXICON',
  severity: 'HIGH',
  contentType: 'POST',
  threadId: 4,
  threadKey: 'hilo-clave',
  threadTitle: 'Un día difícil',
  postId: 9,
  postKey: 'post-clave',
  profilePostId: null,
  profileCommentId: null,
  profileOwnerUsername: null,
  excerpt: 'Últimamente pienso que quiero morirme.',
  contentDeleted: false,
  matchedTerms: ['quiero morirme'],
  reporterUsername: null,
  reporterNote: null,
  assessedBy: 'lexicon',
  assessmentNote: null,
  status: 'OPEN',
  outcome: null,
  reviewNote: null,
  reviewedByUsername: null,
  reviewedAt: null,
  createdAt: '2026-10-01T10:00:00Z',
  ...over,
});

/**
 * La cola de señales: lista lo abierto con su extracto vivo, enlaza al
 * contexto, registra la revisión de una persona y refleja los contadores.
 */
describe('SafetyQueueComponent', () => {
  let fixture: ComponentFixture<SafetyQueueComponent>;
  let signals: SafetySignal[];
  let reviews: Array<{ key: string; outcome: SafetyOutcome; note: string | null }>;
  let queueFails: boolean;
  let toasts: string[];
  let canSafety: ReturnType<typeof signal<boolean>>;
  let session: ReturnType<typeof signal<number>>;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [SafetyQueueComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { sessionEpoch: session, can: (key: string) => key === 'moderation.safety' && canSafety() } },
        {
          provide: SafetyApi,
          useValue: {
            queue: () => (queueFails ? throwError(() => new Error('down'))
              : of({ items: signals, page: 0, size: 20, totalElements: signals.length, totalPages: 1 })),
            overview: () => of({ open: signals.filter((s) => s.status === 'OPEN').length, openHigh: 1, reviewed: 2 }),
            history: (username: string) => of([buildSignal('old', { status: 'REVIEWED', outcome: 'NO_ACTION',
              reviewedByUsername: 'EquipoSerenidad', member: { username } as SafetySignal['member'] })]),
            review: (key: string, outcome: SafetyOutcome, note: string | null) => {
              reviews.push({ key, outcome, note });
              const reviewed = buildSignal(key, {
                status: 'REVIEWED', outcome, reviewNote: note, reviewedByUsername: 'EquipoSerenidad',
                reviewedAt: '2026-10-01T11:00:00Z',
              });
              signals = signals.map((s) => (s.key === key ? reviewed : s));
              return of(reviewed);
            },
          },
        },
        { provide: FeedbackService, useValue: { success: (m: string) => toasts.push(m), error: (m: string) => toasts.push(m) } },
        // The member hover card reaches the main API; nothing here opens it.
        { provide: ModerationApi, useExisting: ForumApi },
        { provide: ForumApi, useValue: {} },
      ],
    });
    fixture = TestBed.createComponent(SafetyQueueComponent);
    fixture.detectChanges();
  };

  beforeEach(() => {
    signals = [buildSignal('s1'), buildSignal('s2', { severity: 'MEDIUM', source: 'MEMBER_REPORT',
      reporterUsername: 'apuntes_y_cafe', reporterNote: 'Me preocupa cómo escribe.', matchedTerms: [] })];
    reviews = [];
    queueFails = false;
    toasts = [];
    canSafety = signal(true);
    session = signal(0);
  });

  it('cancela y borra cola, contadores e historial al perder el permiso de señales', () => {
    setup();
    const component = fixture.componentInstance;
    const queue = new Subject<Page<SafetySignal>>();
    const overview = new Subject<SafetyOverview>();
    const history = new Subject<SafetySignal[]>();
    jest.spyOn(TestBed.inject(SafetyApi), 'queue').mockReturnValue(queue);
    jest.spyOn(TestBed.inject(SafetyApi), 'overview').mockReturnValue(overview);
    jest.spyOn(TestBed.inject(SafetyApi), 'history').mockReturnValue(history);
    component.toggleHistory(signals[0]);
    component.load(0);
    canSafety.set(false);
    queue.next({ items: [buildSignal('late')], page: 0, size: 20, totalElements: 1, totalPages: 1 });
    overview.next({ open: 99, openHigh: 99, reviewed: 0 });
    history.next([buildSignal('past')]);
    fixture.detectChanges();
    expect(queue.observed).toBe(false);
    expect(overview.observed).toBe(false);
    expect(history.observed).toBe(false);
    expect(component.page()).toBeNull();
    expect(component.overview()).toBeNull();
    expect(component.history()).toEqual([]);
    expect(fixture.nativeElement.querySelectorAll('.safety-card')).toHaveLength(0);
    expect(toasts).toEqual([]);
  });

  it('no solicita ni registra revisiones sin permiso, incluso antes del repintado', () => {
    setup();
    const component = fixture.componentInstance;
    component.openReview(signals[0]);
    component.note.set('Nota de la sesión');
    const api = TestBed.inject(SafetyApi);
    const queue = jest.spyOn(api, 'queue');
    const history = jest.spyOn(api, 'history');
    const review = jest.spyOn(api, 'review');
    canSafety.set(false);
    component.load(0);
    component.toggleHistory(signals[0]);
    component.submitReview(signals[0]);
    expect(queue).not.toHaveBeenCalled();
    expect(history).not.toHaveBeenCalled();
    expect(review).not.toHaveBeenCalled();
  });

  it('no conserva borradores de una sesión o permiso anterior al volver a acceder', () => {
    setup();
    const component = fixture.componentInstance;
    component.openReview(signals[0]);
    component.note.set('Nota privada de la sesión anterior');
    component.outcome.set('ESCALATED');
    session.set(1);
    fixture.detectChanges();
    component.openReview(signals[0]);
    expect(component.note()).toBe('');
    expect(component.outcome()).toBe('SUPPORT_OFFERED');
    component.note.set('Nota que pierde el permiso');
    canSafety.set(false);
    fixture.detectChanges();
    canSafety.set(true);
    fixture.detectChanges();
    component.openReview(signals[0]);
    expect(component.note()).toBe('');
  });

  it('no atribuye a otra sesión el éxito anterior y vuelve a consultar con el permiso actual', () => {
    setup();
    const component = fixture.componentInstance;
    const pending = new Subject<SafetySignal>();
    const api = TestBed.inject(SafetyApi);
    jest.spyOn(api, 'review').mockReturnValue(pending);
    const queue = jest.spyOn(api, 'queue');
    component.openReview(signals[0]);
    component.submitReview(signals[0]);
    session.set(1);
    pending.next(buildSignal('s1', { status: 'REVIEWED' }));
    expect(toasts).toEqual([]);
    expect(queue).toHaveBeenCalledWith('OPEN', 0);
  });

  it('consulta el estado actual cuando termina una revisión de un permiso anterior', () => {
    setup();
    const component = fixture.componentInstance;
    const pending = new Subject<SafetySignal>();
    const api = TestBed.inject(SafetyApi);
    jest.spyOn(api, 'review').mockReturnValue(pending);
    const queue = jest.spyOn(api, 'queue');
    component.openReview(signals[0]);
    component.submitReview(signals[0]);
    canSafety.set(false);
    fixture.detectChanges();
    canSafety.set(true);
    fixture.detectChanges();
    queue.mockClear();
    pending.next(buildSignal('s1', { status: 'REVIEWED' }));
    expect(queue).toHaveBeenCalledWith('OPEN', 0);
    expect(toasts).toEqual([]);
  });

  it('reinicia una lectura anterior al resultado aunque ya hubiera otra carga en curso', () => {
    setup();
    const component = fixture.componentInstance;
    const pendingReview = new Subject<SafetySignal>();
    const pendingRead = new Subject<Page<SafetySignal>>();
    const api = TestBed.inject(SafetyApi);
    jest.spyOn(api, 'review').mockReturnValue(pendingReview);
    component.openReview(signals[0]);
    component.submitReview(signals[0]);
    canSafety.set(false);
    fixture.detectChanges();
    canSafety.set(true);
    fixture.detectChanges();
    const queue = jest.spyOn(api, 'queue').mockReturnValueOnce(pendingRead)
      .mockReturnValueOnce(of({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }));
    component.openReview(signals[1]);
    component.note.set('Se conserva durante la carga');
    component.load(0);
    expect(pendingRead.observed).toBe(true);
    pendingReview.next(buildSignal('s1', { status: 'REVIEWED' }));
    expect(pendingRead.observed).toBe(false);
    expect(queue).toHaveBeenCalledTimes(2);
    expect(component.items()).toEqual([]);
  });

  it('aplaza esa actualización si se está editando otra tarjeta y bloquea la señal desactualizada', () => {
    setup();
    const component = fixture.componentInstance;
    const pending = new Subject<SafetySignal>();
    const api = TestBed.inject(SafetyApi);
    const review = jest.spyOn(api, 'review').mockReturnValue(pending);
    const queue = jest.spyOn(api, 'queue');
    component.openReview(signals[0]);
    component.submitReview(signals[0]);
    canSafety.set(false);
    fixture.detectChanges();
    canSafety.set(true);
    fixture.detectChanges();
    component.openReview(signals[1]);
    component.note.set('Otra revisión en curso');
    fixture.detectChanges();
    const textarea = fixture.nativeElement.querySelector('#safety-s2 textarea') as HTMLTextAreaElement;
    textarea.focus();
    queue.mockClear();
    pending.next(buildSignal('s1', { status: 'REVIEWED' }));
    fixture.detectChanges();
    expect(queue).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(textarea);
    expect(component.note()).toBe('Otra revisión en curso');
    expect(fixture.nativeElement.querySelector('#safety-s1 .review-pending')?.textContent).toContain('Actualiza la cola');
    component.openReview(signals[0]);
    component.submitReview(signals[0]);
    expect(review).toHaveBeenCalledTimes(1);
    component.reload();
    fixture.detectChanges();
    expect(queue).toHaveBeenCalledWith('OPEN', 0);
    expect(fixture.nativeElement.querySelector('#safety-s1 .review-pending')).toBeNull();
  });

  it('avisa también cuando la señal desactualizada no está en la página que se está editando', () => {
    setup();
    const component = fixture.componentInstance;
    const pending = new Subject<SafetySignal>();
    jest.spyOn(TestBed.inject(SafetyApi), 'review').mockReturnValue(pending);
    component.openReview(signals[0]);
    component.submitReview(signals[0]);
    canSafety.set(false);
    fixture.detectChanges();
    canSafety.set(true);
    fixture.detectChanges();
    component.page.set({ items: [signals[1]], page: 0, size: 20, totalElements: 1, totalPages: 1 });
    component.openReview(signals[1]);
    component.note.set('Conserva esta revisión');
    fixture.detectChanges();
    const textarea = fixture.nativeElement.querySelector('#safety-s2 textarea') as HTMLTextAreaElement;
    textarea.focus();
    pending.next(buildSignal('s1', { status: 'REVIEWED' }));
    fixture.detectChanges();
    const notice = fixture.nativeElement.querySelector('.safety-panel > .review-pending[role="status"]');
    expect(notice?.textContent).toContain('Actualiza la cola');
    expect(document.activeElement).toBe(textarea);
    expect(component.note()).toBe('Conserva esta revisión');
  });

  it('no registra una señal desfasada o que no tenga un formulario abierto', () => {
    setup();
    const component = fixture.componentInstance;
    const review = jest.spyOn(TestBed.inject(SafetyApi), 'review');
    component.submitReview(signals[0]);
    component.openReview(signals[0]);
    component.submitReview(signals[1]);
    component.page.set({ items: [buildSignal('s1', { status: 'REVIEWED' })], page: 0, size: 20, totalElements: 1, totalPages: 1 });
    component.submitReview(signals[0]);
    expect(review).not.toHaveBeenCalled();
  });

  it('mantiene el reintento de la cola y el foco durante la carga y ante otro fallo', () => {
    queueFails = true;
    setup();
    const pending = new Subject<Page<SafetySignal>>();
    const queue = jest.spyOn(TestBed.inject(SafetyApi), 'queue').mockReturnValue(pending);
    const button = fixture.nativeElement.querySelector('.empty-state[role="alert"] button') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();
    expect(button.isConnected).toBe(true);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute('aria-busy')).toBe('true');
    button.click();
    expect(queue).toHaveBeenCalledTimes(1);
    pending.error({ status: 503 });
    fixture.detectChanges();
    expect(document.activeElement).toBe(button);
  });

  it('ofrece reintentar el historial en la misma tarjeta sin confundir un error con una lista vacía', () => {
    setup();
    const history = new Subject<SafetySignal[]>();
    const api = TestBed.inject(SafetyApi);
    jest.spyOn(api, 'history').mockReturnValue(history);
    const toggle = fixture.nativeElement.querySelector('#safety-s1 .context-toggle') as HTMLButtonElement;
    toggle.focus();
    toggle.click();
    history.error({ status: 503 });
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('#safety-s1 .history-error button')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#safety-s1 .history-list')?.textContent).not.toContain('Es la primera señal');
  });

  it('no duplica una revisión si se sale y se vuelve a entrar mientras sigue pendiente', () => {
    setup();
    const pending = new Subject<SafetySignal>();
    const review = jest.spyOn(TestBed.inject(SafetyApi), 'review').mockReturnValue(pending);
    fixture.componentInstance.openReview(signals[0]);
    fixture.componentInstance.submitReview(signals[0]);
    fixture.destroy();
    expect(pending.observed).toBe(true);
    fixture = TestBed.createComponent(SafetyQueueComponent);
    fixture.detectChanges();
    fixture.componentInstance.openReview(signals[0]);
    fixture.componentInstance.submitReview(signals[0]);
    expect(review).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('revisión');
  });

  it('lleva el foco al título cuando se recupera el reintento de la cola', () => {
    queueFails = true;
    setup();
    const pending = new Subject<Page<SafetySignal>>();
    jest.spyOn(TestBed.inject(SafetyApi), 'queue').mockReturnValue(pending);
    const button = fixture.nativeElement.querySelector('.empty-state[role="alert"] button') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();
    pending.next({ items: [buildSignal('fresh')], page: 0, size: 20, totalElements: 1, totalPages: 1 });
    fixture.detectChanges();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.section-head h2'));
    expect(fixture.nativeElement.querySelector('#safety-fresh')).not.toBeNull();
  });

  it('no roba el foco si la persona se fue del reintento antes de que termine', () => {
    queueFails = true;
    setup();
    const pending = new Subject<Page<SafetySignal>>();
    jest.spyOn(TestBed.inject(SafetyApi), 'queue').mockReturnValue(pending);
    const button = fixture.nativeElement.querySelector('.empty-state[role="alert"] button') as HTMLButtonElement;
    const filter = fixture.nativeElement.querySelector('.filter-row button') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();
    filter.focus();
    pending.next({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    fixture.detectChanges();
    expect(document.activeElement).toBe(filter);
  });

  it('lleva el foco de Refrescar al reintento si la actualización falla', async () => {
    setup();
    const pending = new Subject<Page<SafetySignal>>();
    jest.spyOn(TestBed.inject(SafetyApi), 'queue').mockReturnValue(pending);
    const refresh = fixture.nativeElement.querySelector('.section-head button') as HTMLButtonElement;
    refresh.focus();
    refresh.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(refresh);
    expect(refresh.getAttribute('aria-busy')).toBe('true');
    pending.error({ status: 503 });
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.empty-state[role="alert"] button'));
  });

  it('cancela el historial al refrescar para no mostrar una lectura de una tarjeta antigua', () => {
    setup();
    const history = new Subject<SafetySignal[]>();
    jest.spyOn(TestBed.inject(SafetyApi), 'history').mockReturnValue(history);
    const component = fixture.componentInstance;
    component.toggleHistory(signals[0]);
    expect(history.observed).toBe(true);
    component.reload();
    expect(history.observed).toBe(false);
    expect(component.historyOf()).toBeNull();
    expect(component.history()).toEqual([]);
  });

  it('mantiene el foco y evita duplicados al reintentar el historial', () => {
    setup();
    const pending = new Subject<SafetySignal[]>();
    const history = jest.spyOn(TestBed.inject(SafetyApi), 'history')
      .mockReturnValueOnce(throwError(() => new Error('down'))).mockReturnValueOnce(pending);
    const toggle = fixture.nativeElement.querySelector('#safety-s1 .context-toggle') as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();
    const retry = fixture.nativeElement.querySelector('#safety-s1 .history-error button') as HTMLButtonElement;
    retry.focus();
    retry.click();
    fixture.detectChanges();
    expect(retry.isConnected).toBe(true);
    expect(retry.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(retry);
    retry.click();
    expect(history).toHaveBeenCalledTimes(2);
    pending.next([buildSignal('past', { status: 'REVIEWED', outcome: 'NO_ACTION' })]);
    fixture.detectChanges();
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-controls')).toBe('safety-history-s1');
    expect(fixture.nativeElement.querySelector('#safety-history-s1')?.textContent).toContain('Sin acción');
  });

  it('lleva el foco al formulario al abrirlo y lo devuelve al cancelar', async () => {
    setup();
    const open = fixture.nativeElement.querySelector('#safety-s1 .row-action') as HTMLButtonElement;
    open.focus();
    open.click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#safety-s1 .review-form input[type="radio"]'));
    expect(document.activeElement?.getAttribute('tabindex')).toBeNull();
    const cancel = fixture.nativeElement.querySelector('#safety-s1 .review-form button[type="button"]') as HTMLButtonElement;
    cancel.focus();
    cancel.click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#safety-s1 .row-action'));
    expect(document.activeElement?.getAttribute('tabindex')).toBeNull();
  });

  it('no roba el foco al abrir la revisión si la persona ya eligió otro control', async () => {
    setup();
    const open = fixture.nativeElement.querySelector('#safety-s1 .row-action') as HTMLButtonElement;
    const other = fixture.nativeElement.querySelector('.filter-row button') as HTMLButtonElement;
    open.focus();
    open.click();
    fixture.detectChanges();
    other.focus();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(document.activeElement).toBe(other);
  });

  it('identifica el borrador al cambiar de una tarjeta a otra', () => {
    setup();
    fixture.componentInstance.openReview(signals[0]);
    fixture.componentInstance.note.set('Un apunte a medio escribir');
    fixture.componentInstance.openReview(signals[1]);
    fixture.detectChanges();
    const open = fixture.nativeElement.querySelector('#safety-s1 .row-action') as HTMLButtonElement;
    expect(open.textContent).toContain('Continuar revisión');
    open.click();
    expect(fixture.componentInstance.note()).toBe('Un apunte a medio escribir');
  });

  it('conserva un borrador sin enviar al salir y volver, solo en la sesión autorizada', () => {
    setup();
    fixture.componentInstance.openReview(signals[0]);
    fixture.componentInstance.outcome.set('ESCALATED');
    fixture.componentInstance.note.set('Nota aún sin enviar');
    fixture.destroy();
    fixture = TestBed.createComponent(SafetyQueueComponent);
    fixture.detectChanges();
    const open = fixture.nativeElement.querySelector('#safety-s1 .row-action') as HTMLButtonElement;
    expect(open.textContent).toContain('Continuar revisión');
    open.click();
    expect(fixture.componentInstance.outcome()).toBe('ESCALATED');
    expect(fixture.componentInstance.note()).toBe('Nota aún sin enviar');
  });

  it('descarta los borradores sin enviar si se pierde el permiso mientras la sección está cerrada', () => {
    setup();
    fixture.componentInstance.openReview(signals[0]);
    fixture.componentInstance.note.set('No debe volver a mostrarse');
    fixture.destroy();
    canSafety.set(false);
    TestBed.tick();
    canSafety.set(true);
    TestBed.tick();
    fixture = TestBed.createComponent(SafetyQueueComponent);
    fixture.detectChanges();
    const open = fixture.nativeElement.querySelector('#safety-s1 .row-action') as HTMLButtonElement;
    expect(open.textContent).not.toContain('Continuar revisión');
    open.click();
    expect(fixture.componentInstance.note()).toBe('');
  });

  it('no restaura el foco del formulario cancelado si ya se eligió otro control', async () => {
    setup();
    const open = fixture.nativeElement.querySelector('#safety-s1 .row-action') as HTMLButtonElement;
    open.click();
    fixture.detectChanges();
    const cancel = fixture.nativeElement.querySelector('#safety-s1 .review-form button[type="button"]') as HTMLButtonElement;
    const other = fixture.nativeElement.querySelector('.filter-row button') as HTMLButtonElement;
    cancel.focus();
    cancel.click();
    fixture.detectChanges();
    other.focus();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(document.activeElement).toBe(other);
  });

  it('recupera el borrador de una revisión fallida incluso si se salió de la sección', () => {
    setup();
    const pending = new Subject<SafetySignal>();
    jest.spyOn(TestBed.inject(SafetyApi), 'review').mockReturnValue(pending);
    fixture.componentInstance.openReview(signals[0]);
    fixture.componentInstance.outcome.set('ESCALATED');
    fixture.componentInstance.note.set('Conversación aún sin guardar');
    fixture.componentInstance.submitReview(signals[0]);
    fixture.destroy();
    pending.error({ status: 503 });
    fixture = TestBed.createComponent(SafetyQueueComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('#safety-s1 .row-action') as HTMLButtonElement;
    expect(button.textContent).toContain('Continuar revisión');
    button.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.outcome()).toBe('ESCALATED');
    expect(fixture.componentInstance.note()).toBe('Conversación aún sin guardar');
  });

  it('bloquea la misma señal entre sesiones y no recupera la nota ni anuncia su respuesta tardía', () => {
    setup();
    const pending = new Subject<SafetySignal>();
    const review = jest.spyOn(TestBed.inject(SafetyApi), 'review').mockReturnValue(pending);
    fixture.componentInstance.openReview(signals[0]);
    fixture.componentInstance.note.set('No debe pasar a otra sesión');
    fixture.componentInstance.submitReview(signals[0]);
    session.set(1);
    fixture.detectChanges();
    expect(fixture.componentInstance.note()).toBe('');
    expect(fixture.nativeElement.querySelector('#safety-s1 .review-pending')).not.toBeNull();
    fixture.componentInstance.openReview(signals[0]);
    fixture.componentInstance.submitReview(signals[0]);
    expect(review).toHaveBeenCalledTimes(1);
    pending.error({ status: 503 });
    fixture.detectChanges();
    expect(toasts).toEqual([]);
    fixture.componentInstance.openReview(signals[0]);
    expect(fixture.componentInstance.note()).toBe('');
  });

  it('oculta la cola anterior al cambiar el filtro y solo pinta la respuesta más reciente', () => {
    setup();
    const component = fixture.componentInstance;
    const older = new Subject<Page<SafetySignal>>();
    const newer = new Subject<Page<SafetySignal>>();
    jest.spyOn(TestBed.inject(SafetyApi), 'queue').mockReturnValueOnce(older).mockReturnValueOnce(newer);

    component.setStatus('REVIEWED');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.safety-card')).toHaveLength(0);
    expect(fixture.nativeElement.querySelector('p[role="status"]')?.textContent).toContain('Cargando');
    component.setStatus(null);
    expect(older.observed).toBe(false);
    older.next({ items: [buildSignal('older')], page: 0, size: 20, totalElements: 1, totalPages: 1 });
    older.error(new Error('late'));
    expect(component.loading()).toBe(true);
    expect(component.failed()).toBe(false);

    newer.next({ items: [buildSignal('newer')], page: 0, size: 20, totalElements: 1, totalPages: 1 });
    fixture.detectChanges();
    expect(component.status()).toBeNull();
    expect(component.items().map((item) => item.key)).toEqual(['newer']);
    expect(fixture.nativeElement.querySelector('#safety-newer')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#safety-older')).toBeNull();
    expect(toasts).toEqual([]);
  });

  it('al completar una revisión tardía recarga la página elegida del filtro actual', () => {
    setup();
    const component = fixture.componentInstance;
    const source = buildSignal('s1');
    const review = new Subject<SafetySignal>();
    jest.spyOn(TestBed.inject(SafetyApi), 'review').mockReturnValue(review);
    const pendingPage = new Subject<Page<SafetySignal>>();
    const queue = jest.spyOn(TestBed.inject(SafetyApi), 'queue')
      .mockReturnValueOnce(of({ items: [source], page: 2, size: 20, totalElements: 41, totalPages: 3 }))
      .mockReturnValueOnce(pendingPage)
      .mockReturnValueOnce(of({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }));
    component.load(2);
    component.openReview(source);
    component.submitReview(source);
    component.setStatus('REVIEWED');
    review.next(buildSignal('s1', { status: 'REVIEWED' }));
    expect(queue).toHaveBeenLastCalledWith('REVIEWED', 0);
    expect(pendingPage.observed).toBe(false);
    expect(component.status()).toBe('REVIEWED');
    expect(component.page()?.page).toBe(0);
  });

  it('reintenta la página solicitada después de un fallo, no la primera página', () => {
    setup();
    const component = fixture.componentInstance;
    const queue = jest.spyOn(TestBed.inject(SafetyApi), 'queue')
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValueOnce(of({ items: [], page: 2, size: 20, totalElements: 41, totalPages: 3 }));
    component.goToPage(2);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[role="alert"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(queue.mock.calls).toEqual([['OPEN', 2], ['OPEN', 2]]);
    expect(component.page()?.page).toBe(2);
    expect(component.failed()).toBe(false);
  });

  it('conserva borradores al pasar de una señal o filtro a otro, y cancelar los descarta', () => {
    setup();
    const component = fixture.componentInstance;
    component.openReview(signals[0]);
    component.outcome.set('ESCALATED');
    component.note.set('Consultar con el equipo');
    component.openReview(signals[1]);
    expect(component.note()).toBe('');
    component.setStatus(null);
    component.openReview(signals[0]);
    expect(component.note()).toBe('Consultar con el equipo');
    expect(component.outcome()).toBe('ESCALATED');
    component.cancelReview();
    component.openReview(signals[0]);
    expect(component.note()).toBe('');
    expect(component.outcome()).toBe('SUPPORT_OFFERED');
  });

  it('durante la revisión evita duplicados y conserva nota y foco ante un fallo', () => {
    setup();
    const component = fixture.componentInstance;
    const review = new Subject<SafetySignal>();
    const call = jest.spyOn(TestBed.inject(SafetyApi), 'review').mockReturnValue(review);
    component.openReview(signals[0]);
    component.note.set('Nota para el equipo');
    fixture.detectChanges();
    const submit: HTMLButtonElement = fixture.nativeElement.querySelector('.review-form button[type="submit"]');
    submit.focus();
    component.submitReview(signals[0]);
    component.submitReview(signals[0]);
    component.openReview(signals[1]);
    component.cancelReview();
    fixture.detectChanges();
    expect(call).toHaveBeenCalledTimes(1);
    expect(component.reviewing()).toBe('s1');
    expect((fixture.nativeElement.querySelector('fieldset') as HTMLFieldSetElement).disabled).toBe(true);
    expect((fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement).readOnly).toBe(true);
    review.error({ status: 503 });
    fixture.detectChanges();
    expect(component.note()).toBe('Nota para el equipo');
    expect(component.saving()).toBe(false);
    expect(document.activeElement).toBe(submit);
    expect(toasts).toHaveLength(1);
  });

  it('recupera el borrador si la revisión falla después de cambiar de filtro', () => {
    setup();
    const component = fixture.componentInstance;
    const review = new Subject<SafetySignal>();
    jest.spyOn(TestBed.inject(SafetyApi), 'review').mockReturnValue(review);
    component.openReview(signals[0]);
    component.outcome.set('NO_ACTION');
    component.note.set('Comentario que aún no se ha guardado');
    component.submitReview(signals[0]);
    component.setStatus('REVIEWED');
    review.error({ status: 503 });
    component.setStatus('OPEN');
    component.openReview(signals[0]);
    expect(component.note()).toBe('Comentario que aún no se ha guardado');
    expect(component.outcome()).toBe('NO_ACTION');
  });

  it('mantiene la revisión al salir y anuncia el resultado sin actualizar la vista destruida', () => {
    setup();
    const component = fixture.componentInstance;
    const review = new Subject<SafetySignal>();
    jest.spyOn(TestBed.inject(SafetyApi), 'review').mockReturnValue(review);
    const queue = jest.spyOn(TestBed.inject(SafetyApi), 'queue');
    component.openReview(signals[0]);
    component.submitReview(signals[0]);
    fixture.destroy();
    review.next(buildSignal('s1', { status: 'REVIEWED' }));
    expect(queue).not.toHaveBeenCalled();
    expect(toasts).toEqual(['Señal revisada. Gracias por mirar.']);
  });

  it('shows the note of the local classifier only when it had something to say', () => {
    signals = [
      buildSignal('s1', { assessedBy: 'local-rules', assessmentNote: null }),
      buildSignal('s2', { severity: 'MEDIUM', assessedBy: 'local-rules',
        assessmentNote: 'Las coincidencias aparecen con negación. Severidad rebajada de alta a media.' }),
    ];
    setup();
    const cards = fixture.nativeElement.querySelectorAll('.safety-card');
    expect(cards[0].querySelector('.assessment-note')).toBeNull();
    const note: HTMLElement | null = cards[1].querySelector('.assessment-note');
    expect(note).not.toBeNull();
    expect(note?.textContent).toContain('Nota del clasificador local');
    expect(note?.textContent).toContain('rebajada de alta a media');
  });

  it('lists the open signals with excerpt, severity, member and context link', () => {
    setup();
    const cards = fixture.nativeElement.querySelectorAll('.safety-card');
    expect(cards.length).toBe(2);
    const first: HTMLElement = cards[0];
    expect(first.classList).toContain('high');
    expect(first.textContent).toContain('Urgente');
    expect(first.textContent).toContain('quiero morirme');
    expect(first.textContent).toContain('nube_tinta');
    expect(first.querySelector('.context-link')).not.toBeNull();
    const second: HTMLElement = cards[1];
    expect(second.textContent).toContain('Aviso de un miembro');
    expect(second.textContent).toContain('Me preocupa cómo escribe.');
    expect(fixture.nativeElement.querySelector('.safety-counters').textContent).toContain('2');
  });

  it('records the verdict of a person and shows it on the card', () => {
    setup();
    const card: HTMLElement = fixture.nativeElement.querySelector('.safety-card');
    (card.querySelector('.row-action') as HTMLButtonElement).click();
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.outcome.set('SUPPORT_OFFERED');
    component.note.set('Le escribí en privado.');
    component.submitReview(signals[0]);
    fixture.detectChanges();
    expect(reviews).toEqual([{ key: 's1', outcome: 'SUPPORT_OFFERED', note: 'Le escribí en privado.' }]);
    expect(toasts).toContain('Señal revisada. Gracias por mirar.');
    const reviewed: HTMLElement = fixture.nativeElement.querySelector('.safety-card');
    expect(reviewed.textContent).toContain('Apoyo ofrecido');
    expect(reviewed.textContent).toContain('EquipoSerenidad');
  });

  it('unfolds the earlier signals about the member, leaving out the current one', () => {
    setup();
    const card: HTMLElement = fixture.nativeElement.querySelector('.safety-card');
    (card.querySelector('.context-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    const history: HTMLElement = card.querySelector('.history-list')!;
    expect(history.textContent).toContain('Sin acción');
    expect(history.textContent).toContain('EquipoSerenidad');
    expect(history.querySelectorAll('li').length).toBe(1);
    (card.querySelector('.context-toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(card.querySelector('.history-list')).toBeNull();
  });

  it('announces the selected filter as a pressed button, not a malformed tablist', () => {
    setup();
    const group: HTMLElement = fixture.nativeElement.querySelector('.filter-row');
    const buttons = group.querySelectorAll('button');
    expect(group.getAttribute('role')).toBe('group');
    expect(Array.from(buttons).map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    buttons[1].click(); fixture.detectChanges();
    expect(Array.from(buttons).map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
  });

  it('expands only the selected card even if two signals belong to the same person', () => {
    setup();
    const cards: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.safety-card');
    (cards[0].querySelector('.context-toggle') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(cards[0].querySelector('.history-list')).not.toBeNull();
    expect(cards[1].querySelector('.history-list')).toBeNull();
    expect(cards[1].querySelector('.context-toggle')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the empty history after excluding the current signal', () => {
    setup();
    jest.spyOn(TestBed.inject(SafetyApi), 'history').mockReturnValue(of([signals[0]]));
    const card: HTMLElement = fixture.nativeElement.querySelector('.safety-card');
    (card.querySelector('.context-toggle') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(card.querySelector('.history-list')?.textContent).toContain('Es la primera señal sobre esta persona.');
  });

  it('ignores a late history response after another card is opened', () => {
    setup();
    const first = new Subject<SafetySignal[]>();
    const second = new Subject<SafetySignal[]>();
    jest.spyOn(TestBed.inject(SafetyApi), 'history').mockReturnValueOnce(first).mockReturnValueOnce(second);
    const cards: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.safety-card');
    (cards[0].querySelector('.context-toggle') as HTMLButtonElement).click();
    (cards[1].querySelector('.context-toggle') as HTMLButtonElement).click();
    expect(first.observed).toBe(false);
    first.next([buildSignal('old-first')]);
    expect(fixture.componentInstance.historyLoading()).toBe(true);
    second.next([buildSignal('old-second', { status: 'REVIEWED', outcome: 'NO_ACTION' })]);
    fixture.detectChanges();
    expect(fixture.componentInstance.history().map((item) => item.key)).toEqual(['old-second']);
    expect(cards[0].querySelector('.history-list')).toBeNull();
    expect(cards[1].querySelector('.history-list')?.textContent).toContain('Sin acción');
  });

  it('cancela y olvida el historial sensible al cambiar de filtro', () => {
    setup();
    const history = new Subject<SafetySignal[]>();
    jest.spyOn(TestBed.inject(SafetyApi), 'history').mockReturnValue(history);
    const component = fixture.componentInstance;
    component.toggleHistory(signals[0]);
    expect(history.observed).toBe(true);
    component.setStatus('REVIEWED');
    expect(history.observed).toBe(false);
    history.error({ status: 503 });
    expect(component.historyOf()).toBeNull();
    expect(component.history()).toEqual([]);
    expect(toasts).toEqual([]);
  });

  it('reports updated counters to the parent after reviewing', () => {
    setup();
    const observed: number[] = [];
    fixture.componentInstance.overviewChanged.subscribe((overview) => observed.push(overview.open));
    fixture.componentInstance.openReview(signals[0]);
    fixture.componentInstance.submitReview(signals[0]);
    expect(observed).toEqual([1]);
  });

  it('tells the deleted content apart and offers a retry when the queue fails', () => {
    signals = [buildSignal('gone', { contentDeleted: true, excerpt: null })];
    setup();
    const card: HTMLElement = fixture.nativeElement.querySelector('.safety-card');
    expect(card.textContent).toContain('ya no está en el foro');
    expect(card.querySelector('.context-link')).toBeNull();

    queueFails = true;
    fixture.componentInstance.load(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('No pudimos cargar');
    expect(fixture.nativeElement.querySelectorAll('.safety-card').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('button').length).toBe(4); // filtros y un único reintento
  });
});
