import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RankBadgeComponent } from './rank-badge.component';

@Component({
  standalone: true,
  imports: [RankBadgeComponent],
  template: `<app-rank-badge [title]="title()" [isStaff]="staff()" [role]="role()" [compact]="compact()" [points]="points()" />`,
})
class HostComponent {
  readonly title = signal('Nuevo miembro');
  readonly staff = signal(false);
  readonly role = signal<string | undefined>(undefined);
  readonly compact = signal(false);
  readonly points = signal<number | undefined>(undefined);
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

  it('cada peldaño lleva su glifo y el tooltip dice cómo se gana y cuánto falta', () => {
    const { host, root, render } = mount();
    const plate = () => root.querySelector<HTMLElement>('.rank:not(.rank--team)')!;
    expect(plate().querySelector('svg')).not.toBeNull();
    expect(plate().title).toContain('Rango por puntos de trofeo');
    expect(plate().title).not.toContain('pts para');

    host.points.set(10);
    render();
    expect(plate().title).toContain('5 pts para Miembro activo');

    host.title.set('Leyenda del foro');
    host.points.set(300);
    render();
    expect(plate().classList.contains('rank--legend')).toBe(true);
    expect(plate().title).toContain('Rango máximo');

    host.title.set('Título que la API aún no tiene');
    render();
    expect(plate().classList.contains('rank--new')).toBe(true);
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
