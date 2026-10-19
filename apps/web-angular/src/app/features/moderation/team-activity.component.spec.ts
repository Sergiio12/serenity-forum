import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ModerationApi } from '../../core/moderation-api.service';
import { TEAM_ACTIVITY_SIZE, TeamActivityComponent } from './team-activity.component';

const entry = (id: number, action: string, targetType: string, targetLabel: string, detail: string | null) => ({
  id, moderatorUsername: 'EquipoSerenidad', action, targetType, targetLabel, detail, createdAt: '2026-10-19T10:00:00Z',
});

describe('TeamActivityComponent', () => {
  let fixture: ComponentFixture<TeamActivityComponent>;
  const api = { moderationLog: jest.fn() };

  const text = (): string => fixture.nativeElement.textContent || '';

  const create = (): void => {
    TestBed.configureTestingModule({
      imports: [TeamActivityComponent],
      providers: [provideRouter([]), { provide: ModerationApi, useValue: api }],
    });
    fixture = TestBed.createComponent(TeamActivityComponent);
    fixture.detectChanges();
  };

  beforeEach(() => jest.clearAllMocks());

  it('asks for the newest page of the log and renders who did what to whom', () => {
    api.moderationLog.mockReturnValue(of({
      items: [entry(2, 'BAN', 'USUARIO', 'novata_q', '7 días'), entry(1, 'DELETE_THREAD', 'HILO', 'Spam de relojes', null)],
      page: 0, size: TEAM_ACTIVITY_SIZE, totalElements: 2, totalPages: 1,
    }));
    create();
    expect(api.moderationLog).toHaveBeenCalledWith(0, TEAM_ACTIVITY_SIZE);
    const rows = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.activity-row'));
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Suspensión');
    expect(rows[0].textContent).toContain('EquipoSerenidad');
    expect(rows[0].querySelector('a[href="/miembros/novata_q"]')).not.toBeNull();
    expect(rows[0].textContent).toContain('7 días');
    expect(rows[1].textContent).toContain('Hilo eliminado');
    expect(rows[1].textContent).toContain('Spam de relojes');
    expect(rows[1].querySelectorAll('a')).toHaveLength(1); // a thread is not a member link
  });

  it('says so when nothing was logged yet and offers the full log', () => {
    api.moderationLog.mockReturnValue(of({ items: [], page: 0, size: 8, totalElements: 0, totalPages: 0 }));
    create();
    expect(text()).toContain('Aún no hay acciones registradas.');
    let opened = 0;
    fixture.componentInstance.openLog.subscribe(() => opened++);
    (fixture.nativeElement.querySelector('.section-head button') as HTMLButtonElement).click();
    expect(opened).toBe(1);
  });

  it('a failed load shows a retry instead of an empty feed', () => {
    api.moderationLog
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValueOnce(of({ items: [entry(1, 'WARN', 'USUARIO', 'nube_tinta', null)], page: 0, size: 8, totalElements: 1, totalPages: 1 }));
    create();
    expect(text()).toContain('No se pudo cargar la actividad reciente.');
    (fixture.nativeElement.querySelector('.activity-empty button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(text()).toContain('Aviso emitido');
  });
});
