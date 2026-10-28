import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyOutcome, SafetySignal } from '../../core/models/api.models';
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

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [SafetyQueueComponent],
      providers: [
        provideRouter([]),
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
    first.next([buildSignal('old-first')]);
    expect(fixture.componentInstance.historyLoading()).toBe(true);
    second.next([buildSignal('old-second', { status: 'REVIEWED', outcome: 'NO_ACTION' })]);
    fixture.detectChanges();
    expect(fixture.componentInstance.history().map((item) => item.key)).toEqual(['old-second']);
    expect(cards[0].querySelector('.history-list')).toBeNull();
    expect(cards[1].querySelector('.history-list')?.textContent).toContain('Sin acción');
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
