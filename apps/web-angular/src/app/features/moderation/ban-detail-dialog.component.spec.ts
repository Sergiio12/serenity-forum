import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Ban } from '../../core/models/api.models';
import { BanDetailDialogComponent } from './ban-detail-dialog.component';

describe('BanDetailDialogComponent', () => {
  let fixture: ComponentFixture<BanDetailDialogComponent>;
  const now = new Date('2026-09-15T12:00:00Z').getTime();
  const ban: Ban = {
    id: 7,
    username: 'tormenta',
    issuedByUsername: 'Eva',
    reason: 'Incumplimiento de normas',
    createdAt: '2026-09-15T06:00:00Z',
    expiresAt: '2026-09-15T18:00:00Z',
    remainingSeconds: 21_600,
    liftedAt: null,
    liftedByUsername: null,
    liftNote: null,
  } as Ban;

  const open = (value: Ban, clock = now): BanDetailDialogComponent => {
    TestBed.configureTestingModule({ imports: [BanDetailDialogComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(BanDetailDialogComponent);
    fixture.componentRef.setInput('ban', value);
    fixture.componentRef.setInput('now', clock);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('una sanción en curso enseña el tiempo vivo, la parte cumplida y la duración original', () => {
    const dialog = open(ban);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(dialog.liveSeconds()).toBe(21_600);
    expect(dialog.progress()).toBe(50);
    expect(text).toContain('6h 0m 0s');
    expect(text).toContain('duración original 12h 0m 0s');
    expect(text).toContain('septiembre de 2026');
    expect(fixture.nativeElement.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('50');
  });

  it('una sanción levantada no tiene cuenta atrás ni botón de levantar, y dice quién la levantó', () => {
    open({ ...ban, liftedAt: '2026-09-15T08:00:00Z', liftedByUsername: 'Eva', liftNote: 'Disculpas aceptadas' });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.ban-timer')).toBeNull();
    expect(root.textContent).toContain('por @Eva');
    expect(root.textContent).toContain('Disculpas aceptadas');
    expect(Array.from(root.querySelectorAll('button')).some((b) => b.textContent!.includes('Levantar'))).toBe(false);
  });

  it('si vence mientras se consulta, actualiza la ficha y conserva el foco sin ofrecer un levantamiento válido', () => {
    const expires = new Date(ban.expiresAt!).getTime();
    const dialog = open(ban, expires - 2_000);
    const lifted: Ban[] = [];
    dialog.lift.subscribe((value) => lifted.push(value));
    const root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    const button = Array.from(root.querySelectorAll('button')).find((b) => b.textContent!.includes('Levantar'))!;
    button.focus();
    expect(root.querySelector('.dialog-head')?.textContent).toContain('En curso');
    expect(root.querySelector('.ban-timer')).not.toBeNull();

    fixture.componentRef.setInput('now', expires);
    fixture.detectChanges();
    expect(root.querySelector('.dialog-head')?.textContent).toContain('Expirada');
    expect(root.querySelector('.ban-state-line')?.textContent).toContain('Expirada el');
    expect(root.querySelector('.ban-timer')).toBeNull();
    expect(root.contains(button)).toBe(true);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(button.textContent).toContain('Sanción expirada');
    expect(document.activeElement).toBe(button);
    button.click();
    expect(lifted).toEqual([]);
    root.remove();
  });

  it('distingue una expiración automática de un levantamiento manual en el historial', () => {
    open({ ...ban, remainingSeconds: 0, liftedAt: '2026-09-15T18:01:00Z',
      liftedByUsername: null, liftNote: 'Sanción expirada' });
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.dialog-head')?.textContent).toContain('Expirada');
    expect(root.querySelector('.ban-state-line')?.textContent).toContain('Expirada el');
    expect(root.querySelector('.ban-state-line')?.textContent).not.toContain('Levantada');
    expect(root.querySelector('.ban-state-line')?.textContent).not.toContain('Nota:');
    expect(root.querySelector('.ban-timer')).toBeNull();
    expect(Array.from(root.querySelectorAll('button')).some((b) => b.textContent!.includes('Levantar'))).toBe(false);
  });

  it('una permanente levantada no vuelve a describirse como sanción activa', () => {
    const dialog = open({ ...ban, expiresAt: null, remainingSeconds: -1, liftedAt: '2026-09-15T08:00:00Z' });
    const root = fixture.nativeElement as HTMLElement;
    expect(dialog.liveSeconds()).toBe(0);
    expect(root.querySelector('.dialog-head')?.textContent).toContain('Levantada');
    expect(root.querySelector('.ban-state-line.permanent')).toBeNull();
    expect(Array.from(root.querySelectorAll('button')).some((b) => b.textContent!.includes('Levantar'))).toBe(false);
  });

  it('levantar y cerrar hablan con la consola; la sombra cierra, la tarjeta no', () => {
    const dialog = open(ban);
    const lifted: Ban[] = [];
    let closed = 0;
    dialog.lift.subscribe((value) => lifted.push(value));
    dialog.closed.subscribe(() => closed++);
    const root = fixture.nativeElement as HTMLElement;
    Array.from(root.querySelectorAll('button')).find((b) => b.textContent!.includes('Levantar'))!.click();
    expect(lifted).toEqual([ban]);
    root.querySelector<HTMLElement>('.modal-card')!.click();
    expect(closed).toBe(0);
    root.querySelector<HTMLElement>('.modal-backdrop')!.click();
    expect(closed).toBe(1);
  });
});
