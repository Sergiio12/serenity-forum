import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { BusyDirective } from '../busy/busy.directive';
import { StableImeSubmitDirective } from './stable-ime-submit.directive';

@Component({
  standalone: true,
  imports: [BusyDirective, StableImeSubmitDirective],
  template: `<form appStableImeSubmit #ime="stableImeSubmit" (submit)="submit($event)">
    <input id="draft" />
    <button id="send" type="submit" [appBusy]="busy()" [disabled]="!ime.composing() && empty()"><span>Enviar</span></button>
    <button id="other" type="button">Cancelar</button>
  </form>
  <div appStableImeSubmit><textarea id="editor"></textarea>
    <button id="explicit" type="button" data-ime-submit (click)="actions = actions + 1">Publicar</button>
  </div>`,
})
class HostComponent {
  readonly empty = signal(false);
  readonly busy = signal(false);
  submits = 0;
  actions = 0;
  submitted = '';
  submit(event: Event): void {
    event.preventDefault();
    this.submits++;
    this.submitted = (document.querySelector('#draft') as HTMLInputElement).value;
  }
}

describe('StableImeSubmitDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let field: HTMLInputElement;
  let button: HTMLButtonElement;
  let directive: StableImeSubmitDirective;

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    field = fixture.nativeElement.querySelector('#draft');
    button = fixture.nativeElement.querySelector('#send');
    directive = fixture.debugElement.query(By.directive(StableImeSubmitDirective)).injector.get(StableImeSubmitDirective);
  });

  afterEach(() => {
    fixture.destroy();
    fixture.nativeElement.remove();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function start(): void {
    field.focus();
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    fixture.detectChanges();
  }

  function end(): void {
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: field.value }));
  }

  function holdEndReplay(): VoidFunction {
    // Zone.js can flush native microtasks before dispatchEvent returns in
    // jsdom. Hold just this callback to model a DOM change before it runs.
    const schedule = jest.spyOn(globalThis, 'queueMicrotask').mockImplementation(() => {});
    end();
    const tasks = schedule.mock.calls.map(([callback]) => callback);
    schedule.mockRestore();
    expect(tasks.length).toBeGreaterThan(0);
    return () => tasks.forEach((callback) => callback());
  }

  function down(target: Element, mouseButton = 0): MouseEvent {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: mouseButton });
    target.dispatchEvent(event);
    return event;
  }

  it('no modifica el ratón ni el envío nativos cuando no hay composición', () => {
    expect(down(button).defaultPrevented).toBe(false);
    button.click();
    expect(fixture.componentInstance.submits).toBe(1);
    expect(directive.composing()).toBe(false);
  });

  it('mantiene el foco durante el clic, confirma antes de enviar y admite un candidato aún no guardado', () => {
    fixture.componentInstance.empty.set(true);
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    start();
    expect(button.disabled).toBe(false);
    field.value = '日本語';
    const nativeFocus = button.focus.bind(button);
    jest.spyOn(button, 'focus').mockImplementation((options) => { end(); nativeFocus(options); });

    expect(down(button.querySelector('span')!).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(field);
    button.click();
    expect(fixture.componentInstance.submits).toBe(1);
    expect(fixture.componentInstance.submitted).toBe('日本語');
    expect(document.activeElement).toBe(button);
    expect(directive.composing()).toBe(false);
  });

  it('no interfiere con acciones secundarias ni con el botón derecho', () => {
    start();
    const other = fixture.nativeElement.querySelector('#other') as HTMLButtonElement;
    expect(down(other).defaultPrevented).toBe(false);
    expect(down(button, 2).defaultPrevented).toBe(false);
    expect(directive.composing()).toBe(true);
  });

  it('también protege una acción explícita de un editor que no está en un formulario', () => {
    const editor = fixture.nativeElement.querySelector('#editor') as HTMLTextAreaElement;
    editor.focus();
    editor.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    const explicit = fixture.nativeElement.querySelector('#explicit') as HTMLButtonElement;
    const nativeFocus = explicit.focus.bind(explicit);
    jest.spyOn(explicit, 'focus').mockImplementation((options) => {
      editor.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      nativeFocus(options);
    });
    expect(down(explicit).defaultPrevented).toBe(true);
    explicit.click();
    expect(fixture.componentInstance.actions).toBe(1);
    expect(fixture.componentInstance.submits).toBe(0);
  });

  it('espera una confirmación IME asíncrona antes de activar el botón una sola vez', async () => {
    start();
    field.value = '候補';
    expect(down(button).defaultPrevented).toBe(true);
    button.click();
    expect(fixture.componentInstance.submits).toBe(0);
    expect(document.activeElement).toBe(button);
    end();
    await Promise.resolve();
    expect(fixture.componentInstance.submits).toBe(1);
    expect(fixture.componentInstance.submitted).toBe('候補');
  });

  it('descarta la acción diferida si la persona vuelve a interactuar o la confirmación no llega pronto', async () => {
    start();
    button.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    end();
    await Promise.resolve();
    expect(fixture.componentInstance.submits).toBe(0);

    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
    start();
    button.click();
    jest.advanceTimersByTime(1000);
    end();
    await Promise.resolve();
    expect(fixture.componentInstance.submits).toBe(0);
  });

  it('cancela la repetición si se activa otra acción sin eventos de puntero o teclado', async () => {
    start();
    field.value = '候補';
    button.click();
    const other = fixture.nativeElement.querySelector('#other') as HTMLButtonElement;
    // A screen reader or another assistive switch can activate a button by
    // click alone, without moving DOM focus or dispatching pointerdown.
    other.click();
    expect(document.activeElement).toBe(button);
    end();
    await Promise.resolve();
    expect(fixture.componentInstance.submits).toBe(0);
  });

  it('no envía el valor anterior si el campo desaparece durante la composición', () => {
    start();
    field.remove();
    button.click();
    expect(fixture.componentInstance.submits).toBe(0);
    expect(directive.composing()).toBe(false);
  });

  it('no repite una acción si su campo desaparece antes de la repetición', () => {
    start();
    button.click();
    const replay = holdEndReplay();
    field.remove();
    replay();
    expect(fixture.componentInstance.submits).toBe(0);
  });

  it('no activa un botón oculto, inerte o que cambió de acción antes de la repetición', () => {
    let clicks = 0;
    button.addEventListener('click', () => { clicks++; });
    for (const attr of ['hidden', 'inert', 'aria-disabled']) {
      start();
      button.click();
      const replay = holdEndReplay();
      button.setAttribute(attr, 'true');
      replay();
      expect(clicks).toBe(0);
      expect(fixture.componentInstance.submits).toBe(0);
      button.removeAttribute(attr);
    }
    start();
    button.click();
    const replay = holdEndReplay();
    button.type = 'button';
    replay();
    expect(clicks).toBe(0);
  });

  it('respeta la validación nativa y las cancelaciones del clic repetido', async () => {
    field.required = true;
    let invalid = 0;
    field.addEventListener('invalid', () => { invalid++; });
    start();
    button.click();
    end();
    await Promise.resolve();
    expect(invalid).toBe(1);
    expect(fixture.componentInstance.submits).toBe(0);

    field.value = '候補';
    start();
    button.addEventListener('click', (event) => event.preventDefault(), { once: true });
    button.click();
    end();
    await Promise.resolve();
    expect(fixture.componentInstance.submits).toBe(0);
  });

  it('no repite al deshabilitar el botón, marcarlo ocupado o destruir la vista', async () => {
    start();
    button.click();
    button.disabled = true;
    end();
    await Promise.resolve();
    expect(fixture.componentInstance.submits).toBe(0);

    button.disabled = false;
    start();
    button.click();
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    end();
    await Promise.resolve();
    expect(fixture.componentInstance.submits).toBe(0);

    fixture.componentInstance.busy.set(false);
    fixture.detectChanges();
    start();
    button.click();
    expect(fixture.componentInstance.submits).toBe(0);
    const replay = holdEndReplay();
    fixture.destroy();
    replay();
    expect(fixture.componentInstance.submits).toBe(0);
  });

  it('no altera la tecla usada por el IME ni un clic secundario', () => {
    start();
    const event = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true });
    field.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(down(button, 2).defaultPrevented).toBe(false);
    expect(fixture.componentInstance.submits).toBe(0);
  });

  it('respeta el bloqueo de una operación ocupada incluso al confirmar la composición', () => {
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    start();
    const nativeFocus = button.focus.bind(button);
    jest.spyOn(button, 'focus').mockImplementation((options) => { end(); nativeFocus(options); });
    expect(down(button).defaultPrevented).toBe(true);
    button.click();
    expect(fixture.componentInstance.submits).toBe(0);
    expect(document.activeElement).toBe(button);
  });
});
