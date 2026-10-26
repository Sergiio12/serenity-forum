import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { MemberCardService } from '../../core/member-card.service';
import { CommunityEvent, MemberCard } from '../../core/models/api.models';
import { EventsComponent } from './events.component';

const organizer: MemberCard = {
  username: 'EquipoSerenidad',
  role: 'STAFF',
  title: 'Equipo',
  trophyPoints: 100,
  postCount: 20,
  likesReceived: 40,
  staff: true,
  online: true,
  createdAt: '2024-01-01T00:00:00Z',
  banned: false,
  mutedUntil: null,
  lastSeenAt: '2030-05-01T12:00:00Z',
};

const event: CommunityEvent = {
  publicKey: 'event-key',
  title: 'Charla abierta',
  description: 'Un encuentro tranquilo.',
  startsAt: '2030-05-14T18:00:00Z',
  endsAt: '2030-05-14T19:00:00Z',
  location: 'Sala común',
  meetingUrl: 'https://meet.example.org/serenity',
  cancelled: false,
  organizer,
};

describe('EventsComponent — calendario de la comunidad', () => {
  let fixture: ComponentFixture<EventsComponent>;
  let staff: boolean;
  let calendarFails: boolean;
  let api: { communityEvents: jest.Mock; createCommunityEvent: jest.Mock; deleteCommunityEvent: jest.Mock };
  /** Events the calendar returns; a deletion test shrinks it. */
  let listed: CommunityEvent[];
  let feedback: { success: jest.Mock; warning: jest.Mock; error: jest.Mock };

  beforeEach(() => {
    staff = true;
    calendarFails = false;
    listed = [event];
    api = {
      communityEvents: jest.fn(() => calendarFails
        ? throwError(() => new Error('offline'))
        : of({ items: listed, page: 0, size: 100, totalElements: listed.length, totalPages: 1 })),
      createCommunityEvent: jest.fn(() => of(event)),
      deleteCommunityEvent: jest.fn(() => of(undefined)),
    };
    feedback = { success: jest.fn(), warning: jest.fn(), error: jest.fn() };

    TestBed.configureTestingModule({
      imports: [EventsComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { isStaff: () => staff } },
        { provide: ForumApi, useValue: api },
        { provide: MemberCardService, useValue: {} },
        { provide: ConfirmService, useValue: { confirm: () => Promise.resolve(true) } },
        { provide: FeedbackService, useValue: feedback },
      ],
    });
    fixture = TestBed.createComponent(EventsComponent);
    fixture.detectChanges();
  });

  it('carga la agenda, muestra los metadatos y ofrece gestión al equipo', () => {
    const el: HTMLElement = fixture.nativeElement;

    expect(api.communityEvents).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), 0, 100);
    expect(el.textContent).toContain('Charla abierta');
    expect(el.textContent).toContain('Sala común');
    expect(el.textContent).toContain('Entrar en la reunión');
    expect(el.querySelector('button[aria-label="Editar Charla abierta"]')).not.toBeNull();
    expect(el.textContent).toContain('Nuevo evento');
    expect(el.querySelector('a[href="/api/events/calendar.ics"]')).not.toBeNull();
  });

  it('un visitante conserva la lectura pero no ve los controles de edición', () => {
    staff = false;
    const visitor = TestBed.createComponent(EventsComponent);
    visitor.detectChanges();
    const el: HTMLElement = visitor.nativeElement;

    expect(el.textContent).toContain('Charla abierta');
    expect(el.textContent).not.toContain('Nuevo evento');
    expect(el.querySelector('button[aria-label="Editar Charla abierta"]')).toBeNull();
  });

  it('valida la fecha de inicio antes de enviar un nuevo evento', () => {
    const component = fixture.componentInstance;
    component.openCreate();
    component.title = 'Sin fecha';
    component.description = 'Descripción';
    component.save();

    expect(api.createCommunityEvent).not.toHaveBeenCalled();
    expect(feedback.warning).toHaveBeenCalled();
  });

  it('escribe el mes con la inicial en mayúscula y la preposición en minúscula', () => {
    const component = fixture.componentInstance;
    component.month.set({ year: 2026, month: 10 });
    expect(component.monthLabel()).toBe('Octubre de 2026');
  });

  it('al retirar un evento el foco pasa al siguiente de la lista y, sin ninguno, al título del mes (U-66)', async () => {
    jest.useFakeTimers();
    const second: CommunityEvent = { ...event, publicKey: 'second-key', title: 'Paseo al río' };
    listed = [event, second];
    fixture.componentInstance.load();
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('button[aria-label="Retirar Charla abierta"]')!.focus();

    listed = [second];
    await fixture.componentInstance.remove(event);
    fixture.detectChanges();
    jest.advanceTimersByTime(100);
    expect(api.deleteCommunityEvent).toHaveBeenCalledWith('event-key');
    expect(feedback.success).toHaveBeenCalledWith('Evento retirado del calendario.');
    expect(document.activeElement?.id).toBe('event-second-key');

    listed = [];
    await fixture.componentInstance.remove(second);
    fixture.detectChanges();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('calendar-month');
    el.remove();
    jest.useRealTimers();
  });

  it('ofrece reintento cuando falla la carga mensual', () => {
    calendarFails = true;
    const failed = TestBed.createComponent(EventsComponent);
    failed.detectChanges();
    expect(failed.componentInstance.failed()).toBe(true);
    expect(failed.nativeElement.textContent).toContain('No pudimos cargar el calendario');
  });
});
