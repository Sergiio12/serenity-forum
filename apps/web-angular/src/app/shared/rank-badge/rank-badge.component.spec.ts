import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RankBadgeComponent } from './rank-badge.component';

@Component({
  standalone: true,
  imports: [RankBadgeComponent],
  template: `<app-rank-badge [title]="title()" [isStaff]="staff()" [role]="role()" [compact]="compact()" />`,
})
class HostComponent {
  readonly title = signal('Nuevo miembro');
  readonly staff = signal(false);
  readonly role = signal<string | undefined>(undefined);
  readonly compact = signal(false);
}

describe('RankBadgeComponent', () => {
  function mount(): { host: HostComponent; root: HTMLElement; render: () => void } {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return { host: fixture.componentInstance, root: fixture.nativeElement as HTMLElement, render: () => fixture.detectChanges() };
  }

  it('una persona miembro luce solo la chapa de su escalera', () => {
    const { root } = mount();
    const plates = root.querySelectorAll('.rank');
    expect(plates.length).toBe(1);
    expect(plates[0].classList.contains('rank--new')).toBe(true);
    expect(plates[0].textContent?.trim()).toBe('Nuevo miembro');
  });

  it('el equipo suma la chapa STAFF y la administración la dora como ADMIN', () => {
    const { host, root, render } = mount();
    host.staff.set(true);
    render();
    expect(root.querySelector('.rank--team')?.textContent?.trim()).toBe('STAFF');
    expect(root.querySelector('.rank--team')?.classList.contains('rank--admin')).toBe(false);

    host.role.set('ADMIN');
    render();
    expect(root.querySelector('.rank--team')?.textContent?.trim()).toBe('ADMIN');
    expect(root.querySelector('.rank--team')?.classList.contains('rank--admin')).toBe(true);
  });

  it('el modo compacto solo marca el host: ambas chapas siguen en el DOM (la CSS decide por ancho)', () => {
    const { host, root, render } = mount();
    const badge = root.querySelector('app-rank-badge')!;
    expect(badge.classList.contains('compact')).toBe(false);

    host.staff.set(true);
    host.compact.set(true);
    render();
    expect(badge.classList.contains('compact')).toBe(true);
    expect(root.querySelectorAll('.rank').length).toBe(2);
  });
});
