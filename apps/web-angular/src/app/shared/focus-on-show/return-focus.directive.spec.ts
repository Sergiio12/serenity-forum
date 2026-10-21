import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReturnFocusDirective } from './return-focus.directive';

@Component({
  standalone: true,
  imports: [ReturnFocusDirective],
  template: `
    <button id="elsewhere" type="button">Otro</button>
    @if (open()) {
      <div appReturnFocus="#missing, #opener">
        <button id="cancel" type="button" (click)="open.set(false)">Cancelar</button>
      </div>
    } @else {
      <button id="opener" type="button" (click)="open.set(true)">Abrir</button>
    }
  `,
})
class HostComponent {
  readonly open = signal(false);
}

describe('ReturnFocusDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  const byId = (id: string): HTMLButtonElement => document.getElementById(id) as HTMLButtonElement;

  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  it('devuelve el foco al primer selector que exista cuando el panel se cierra desde dentro', async () => {
    byId('opener').click();
    fixture.detectChanges();
    byId('cancel').focus();
    byId('cancel').click();
    fixture.detectChanges();
    await settle();
    expect(document.activeElement).toBe(byId('opener'));
  });

  it('no roba el foco si la persona ya estaba en otro control', async () => {
    byId('opener').click();
    fixture.detectChanges();
    byId('elsewhere').focus();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    await settle();
    expect(document.activeElement).toBe(byId('elsewhere'));
  });
});
