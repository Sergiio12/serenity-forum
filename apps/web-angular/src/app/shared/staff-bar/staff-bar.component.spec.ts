import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';

import { AuthStore } from '../../core/auth-store';
import { NotificationStore } from '../../core/notification-store';
import { hasIcon } from '../icon/icon.component';
import { STAFF_QUEUES, StaffBarComponent } from './staff-bar.component';

describe('StaffBarComponent', () => {
  let fixture: ComponentFixture<StaffBarComponent>;
  const permissions = signal<readonly string[]>(['moderation.reports', 'moderation.bans', 'moderation.audit']);
  const user = signal<{ totpEnabled?: boolean; passkeyCount?: number } | null>({ totpEnabled: false, passkeyCount: 0 });
  const auth = {
    isStaff: signal(true), isAdmin: signal(false), isPaused: signal(false), user,
    canModerate: () => auth.isStaff() || permissions().length > 0,
    can: (key: string) => auth.isAdmin() || permissions().includes(key),
  };
  const notifications = { moderationQueues: signal({ reports: 2, appeals: 0, quarantined: 1 }), moderationQueuesLoaded: signal(true) };

  const text = (): string => fixture.nativeElement.textContent || '';
  const bar = (): HTMLElement | null => fixture.nativeElement.querySelector('.staff-bar');

  beforeEach(() => {
    auth.isStaff.set(true);
    auth.isAdmin.set(false);
    auth.isPaused.set(false);
    permissions.set(['moderation.reports', 'moderation.bans', 'moderation.audit']);
    user.set({ totpEnabled: false, passkeyCount: 0 });
    notifications.moderationQueues.set({ reports: 2, appeals: 0, quarantined: 1 });
    notifications.moderationQueuesLoaded.set(true);
    TestBed.configureTestingModule({
      imports: [StaffBarComponent],
      providers: [
        provideRouter([{ path: 'moderacion', children: [] }, { path: 't/:id', children: [] }]),
        { provide: AuthStore, useValue: auth },
        { provide: NotificationStore, useValue: notifications },
      ],
    });
    fixture = TestBed.createComponent(StaffBarComponent);
    fixture.detectChanges();
  });

  it('shows the three queues with their counts and highlights the ones that wait', () => {
    expect(bar()).not.toBeNull();
    expect(text()).toContain('Denuncias');
    expect(text()).toContain('Cuarentena');
    expect(text()).toContain('Apelaciones');
    const queues = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.staff-queue'));
    expect(queues.map((queue) => queue.classList.contains('attention'))).toEqual([true, true, false]);
    expect(queues.map((queue) => queue.querySelector('strong')?.textContent?.trim())).toEqual(['2', '1', '0']);
  });

  it('every queue links to its own console tab', () => {
    const links = Array.from<HTMLAnchorElement>(fixture.nativeElement.querySelectorAll('a.staff-queue'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/moderacion?pestana=denuncias', '/moderacion?pestana=cuarentena', '/moderacion?pestana=apelaciones',
    ]);
  });

  it('nudges a privileged account towards a second step, and towards a passkey while only the code protects it', () => {
    const nudge = () => fixture.nativeElement.querySelector('.factor-nudge') as HTMLAnchorElement | null;
    expect(nudge()?.textContent).toContain('Sin segundo paso');
    expect(nudge()?.classList.contains('exposed')).toBe(true);
    expect(nudge()?.getAttribute('href')).toBe('/ajustes?tab=cuenta#passkeys-block');

    user.set({ totpEnabled: true, passkeyCount: 0 });
    fixture.detectChanges();
    expect(nudge()?.textContent).toContain('Añade una llave de acceso');
    expect(nudge()?.classList.contains('exposed')).toBe(false);

    user.set({ totpEnabled: true, passkeyCount: 1 });
    fixture.detectChanges();
    expect(nudge()).toBeNull();

    // An older API without the field: no nudge rather than a wrong one.
    user.set({ totpEnabled: false });
    fixture.detectChanges();
    expect(nudge()).toBeNull();
  });

  it('offers the administration console only to administrators', () => {
    expect(text()).not.toContain('Administración');
    auth.isAdmin.set(true);
    fixture.detectChanges();
    expect(text()).toContain('Administración');
  });

  it('a delegate sees the bar with only the queues of their keys (B-72)', () => {
    auth.isStaff.set(false);
    permissions.set(['moderation.reports']);
    fixture.detectChanges();
    expect(bar()).not.toBeNull();
    expect(text()).toContain('Denuncias');
    expect(text()).toContain('Cuarentena');
    expect(text()).not.toContain('Apelaciones');
  });

  it('hides itself from members and during a wellbeing pause', () => {
    auth.isStaff.set(false);
    permissions.set([]);
    fixture.detectChanges();
    expect(bar()).toBeNull();

    auth.isStaff.set(true);
    auth.isPaused.set(true);
    fixture.detectChanges();
    expect(bar()).toBeNull();
  });


  it('keeps the security nudge but avoids repeating queue links inside the console', async () => {
    await TestBed.inject(Router).navigateByUrl('/moderacion?pestana=cuarentena');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.staff-queue').length).toBe(0);
    expect(fixture.nativeElement.querySelector('.factor-nudge')?.textContent).toContain('Sin segundo paso');
    expect(fixture.nativeElement.querySelector('.factor-nudge')?.getAttribute('aria-label')).toContain('segundo paso');
    user.set({ totpEnabled: true, passkeyCount: 1 });
    fixture.detectChanges();
    expect(bar()).toBeNull();
    await TestBed.inject(Router).navigateByUrl('/t/123');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.staff-queue').length).toBe(3);
  });

  it('waits for the first successful queue breakdown before displaying counts', () => {
    notifications.moderationQueuesLoaded.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.staff-queue strong').length).toBe(0);
    notifications.moderationQueuesLoaded.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.staff-queue strong').length).toBe(3);
  });

  it('does not show a fabricated zero to delegates who cannot read the counts', () => {
    permissions.set(['moderation.reports']);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.staff-queue').length).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('.staff-queue strong').length).toBe(0);
  });

  it('declares only existing icons', () => {
    for (const queue of STAFF_QUEUES) {
      expect(hasIcon(queue.icon)).toBe(true);
    }
  });
});
