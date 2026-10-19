import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';

import { AuthStore } from '../../core/auth-store';
import { NotificationStore } from '../../core/notification-store';
import { hasIcon } from '../icon/icon.component';
import { STAFF_QUEUES, StaffBarComponent } from './staff-bar.component';

describe('StaffBarComponent', () => {
  let fixture: ComponentFixture<StaffBarComponent>;
  const auth = { isStaff: signal(true), isAdmin: signal(false), isPaused: signal(false) };
  const notifications = { moderationQueues: signal({ reports: 2, appeals: 0, quarantined: 1 }) };

  const text = (): string => fixture.nativeElement.textContent || '';
  const bar = (): HTMLElement | null => fixture.nativeElement.querySelector('.staff-bar');

  beforeEach(() => {
    auth.isStaff.set(true);
    auth.isAdmin.set(false);
    auth.isPaused.set(false);
    notifications.moderationQueues.set({ reports: 2, appeals: 0, quarantined: 1 });
    TestBed.configureTestingModule({
      imports: [StaffBarComponent],
      providers: [
        provideRouter([]),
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

  it('offers the administration console only to administrators', () => {
    expect(text()).not.toContain('Administración');
    auth.isAdmin.set(true);
    fixture.detectChanges();
    expect(text()).toContain('Administración');
  });

  it('hides itself from members and during a wellbeing pause', () => {
    auth.isStaff.set(false);
    fixture.detectChanges();
    expect(bar()).toBeNull();

    auth.isStaff.set(true);
    auth.isPaused.set(true);
    fixture.detectChanges();
    expect(bar()).toBeNull();
  });

  it('declares only existing icons', () => {
    for (const queue of STAFF_QUEUES) {
      expect(hasIcon(queue.icon)).toBe(true);
    }
  });
});
