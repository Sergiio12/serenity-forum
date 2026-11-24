import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ModerationApi } from '../../core/moderation-api.service';
import { TEAM_ACTIVITY_SIZE, TeamActivityComponent } from './team-activity.component';

const entry = (id: number, action: string, targetType: string, targetLabel: string, detail: string | null) => ({
  id, moderatorUsername: 'EquipoSerenidad', action, targetType, targetLabel, detail, createdAt: '2026-10-19T10:00:00Z',
});

describe('TeamActivityComponent', () => {
  let fixture: ComponentFixture<TeamActivityComponent>;
  const api = { moderationLog: jest.fn() };
  let session: ReturnType<typeof signal<number>>;
  let audit: ReturnType<typeof signal<boolean>>;

  const text = (): string => fixture.nativeElement.textContent || '';

  const create = (initialSession?: number): void => {
    TestBed.configureTestingModule({
      imports: [TeamActivityComponent],
      providers: [provideRouter([]), { provide: ModerationApi, useValue: api },
        { provide: AuthStore, useValue: { sessionEpoch: session, can: () => audit() } }],
    });
    if (initialSession !== undefined) { session.set(initialSession); }
    fixture = TestBed.createComponent(TeamActivityComponent);
    fixture.detectChanges();
  };

  beforeEach(() => { api.moderationLog.mockReset(); session = signal(0); audit = signal(true); });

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

  it('mantiene el reintento enfocado durante la carga y lleva el foco al título al recuperarse', () => {
    const retry = new Subject<{ items: ReturnType<typeof entry>[] }>();
    api.moderationLog.mockReturnValueOnce(throwError(() => new Error('down'))).mockReturnValueOnce(retry);
    create();
    const button = fixture.nativeElement.querySelector('.activity-empty button') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();
    expect(button.isConnected).toBe(true);
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(button);
    button.click();
    expect(api.moderationLog).toHaveBeenCalledTimes(2);
    retry.next({ items: [entry(1, 'WARN', 'USUARIO', 'nube_tinta', null)] });
    fixture.detectChanges();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#team-activity-title'));
  });

  it('conserva la actividad anterior durante una actualización y si esta falla', () => {
    const refresh = new Subject<{ items: ReturnType<typeof entry>[] }>();
    api.moderationLog.mockReturnValueOnce(of({ items: [entry(1, 'WARN', 'USUARIO', 'nube_tinta', null)] }))
      .mockReturnValueOnce(refresh);
    create();
    fixture.componentInstance.load();
    fixture.detectChanges();
    expect(text()).toContain('Aviso emitido');
    expect(fixture.nativeElement.querySelector('[role="status"]')).not.toBeNull();
    fixture.componentInstance.load();
    expect(api.moderationLog).toHaveBeenCalledTimes(2);
    refresh.error(new Error('offline'));
    fixture.detectChanges();
    expect(text()).toContain('Aviso emitido');
    expect(text()).toContain('No se pudo actualizar la actividad');
  });

  it('no mueve el foco si la persona se ha ido del reintento', () => {
    const retry = new Subject<{ items: ReturnType<typeof entry>[] }>();
    api.moderationLog.mockReturnValueOnce(throwError(() => new Error('down'))).mockReturnValueOnce(retry);
    create();
    const button = fixture.nativeElement.querySelector('.activity-empty button') as HTMLButtonElement;
    const log = fixture.nativeElement.querySelector('.section-head button') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();
    log.focus();
    retry.next({ items: [] });
    fixture.detectChanges();
    expect(document.activeElement).toBe(log);
  });

  it('lleva el foco al título si una actualización retira la fila enfocada', () => {
    const refresh = new Subject<{ items: ReturnType<typeof entry>[] }>();
    api.moderationLog.mockReturnValueOnce(of({ items: [entry(1, 'WARN', 'USUARIO', 'nube_tinta', null)] }))
      .mockReturnValueOnce(refresh);
    create();
    (fixture.nativeElement.querySelector('.activity-row a') as HTMLAnchorElement).focus();
    fixture.componentInstance.load();
    refresh.next({ items: [] });
    fixture.detectChanges();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#team-activity-title'));
  });

  it('limpia y cancela la actividad de otra sesión antes de cargar la nueva', () => {
    const old = new Subject<{ items: ReturnType<typeof entry>[] }>();
    const fresh = new Subject<{ items: ReturnType<typeof entry>[] }>();
    api.moderationLog.mockReturnValueOnce(old).mockReturnValueOnce(fresh);
    create(1);
    expect(old.observed).toBe(true);
    session.set(2);
    fixture.detectChanges();
    expect(old.observed).toBe(false);
    old.next({ items: [entry(1, 'WARN', 'USUARIO', 'anterior', null)] });
    expect(text()).not.toContain('anterior');
    fresh.next({ items: [entry(2, 'WARN', 'USUARIO', 'actual', null)] });
    fixture.detectChanges();
    expect(text()).toContain('actual');
  });

  it('elimina la actividad y la respuesta en vuelo si se revoca auditoría', () => {
    const pending = new Subject<{ items: ReturnType<typeof entry>[] }>();
    api.moderationLog.mockReturnValueOnce(of({ items: [entry(1, 'WARN', 'USUARIO', 'anterior', null)] }))
      .mockReturnValueOnce(pending)
      .mockReturnValueOnce(of({ items: [entry(2, 'WARN', 'USUARIO', 'nueva', null)] }));
    create();
    expect(text()).toContain('anterior');
    fixture.componentInstance.load();
    audit.set(false);
    pending.next({ items: [entry(99, 'WARN', 'USUARIO', 'tardía', null)] });
    fixture.detectChanges();
    expect(pending.observed).toBe(false);
    expect(text()).not.toContain('anterior');
    expect(text()).not.toContain('tardía');
    expect(fixture.componentInstance.hasSnapshot()).toBe(false);
    audit.set(true);
    fixture.detectChanges();
    expect(text()).toContain('nueva');
    expect(api.moderationLog).toHaveBeenCalledTimes(3);
  });

  it('cancela la lectura de actividad al salir de la sección', () => {
    const request = new Subject<{ items: ReturnType<typeof entry>[] }>();
    api.moderationLog.mockReturnValueOnce(request);
    create();
    expect(request.observed).toBe(true);
    fixture.destroy();
    expect(request.observed).toBe(false);
  });
});
