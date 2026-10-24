import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { LoadErrorComponent } from './load-error.component';

@Component({
  standalone: true,
  imports: [LoadErrorComponent],
  template: `<app-load-error [title]="'No pudimos cargar el hilo'" [level]="level()" [busy]="busy()" (retry)="retries = retries + 1" />`,
})
class HostComponent {
  readonly level = signal<1 | 2>(2);
  readonly busy = signal(false);
  retries = 0;
}

@Component({
  standalone: true,
  imports: [LoadErrorComponent],
  template: `
    <section>
      <h2>Denuncias</h2>
      @if (failed()) {
        <app-load-error [title]="'No pudimos cargar las denuncias'" (retry)="failed.set(false)" />
      } @else {
        <h3>Abiertas</h3>
        <button type="button">Resolver</button>
      }
    </section>`,
})
class PanelHostComponent {
  readonly failed = signal(true);
}

/** The usual shape: the retry shows a loading state first and the content lands when the response arrives. */
@Component({
  standalone: true,
  imports: [LoadErrorComponent],
  template: `
    <section>
      <h2>Configuración</h2>
      @if (failed()) {
        <app-load-error [title]="'No pudimos cargar la configuración'" (retry)="retry()" />
      } @else if (!loaded()) {
        <p>Cargando…</p>
      } @else {
        <h3>Modo de acceso</h3>
        <button type="button">Aplicar</button>
      }
      <h3>Invitaciones</h3>
      <button type="button">Crear</button>
    </section>`,
})
class AsyncPanelHostComponent {
  readonly failed = signal(true);
  readonly loaded = signal(false);
  retry(): void {
    this.failed.set(false);
  }
}

describe('LoadErrorComponent', () => {
  it('muestra el título al nivel pedido, la pista por defecto y «Reintentar» repite la carga', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h2')?.textContent).toContain('No pudimos cargar el hilo');
    expect(el.querySelector('h1')).toBeNull();
    expect(el.querySelector('p')?.textContent).toContain('Comprueba tu conexión');
    (el.querySelector('button') as HTMLButtonElement).click();
    expect(fixture.componentInstance.retries).toBe(1);

    fixture.componentInstance.level.set(1);
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('No pudimos cargar el hilo');
    const retry = el.querySelector('button') as HTMLButtonElement;
    expect(retry.disabled).toBe(false); // busy, not disabled: the button keeps the focus (U-74)
    expect(retry.getAttribute('aria-busy')).toBe('true');
    retry.click();
    expect(fixture.componentInstance.retries).toBe(1);
  });

  it('cuando el reintento funciona, el foco pasa al título de lo que llegó en vez de caer a <body> (U-77)', () => {
    jest.useFakeTimers();
    const fixture = TestBed.createComponent(PanelHostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    document.body.appendChild(el);
    const retry = el.querySelector('app-load-error button') as HTMLButtonElement;
    retry.focus();
    expect(document.activeElement).toBe(retry);

    retry.click();
    fixture.detectChanges();
    expect(el.querySelector('app-load-error')).toBeNull();
    jest.advanceTimersByTime(1);

    // Not the panel heading that was already there: the heading of what the retry brought.
    const landing = document.activeElement as HTMLElement;
    expect(landing.tagName).toBe('H3');
    expect(landing.textContent).toBe('Abiertas');
    expect(landing.getAttribute('tabindex')).toBe('-1');
    el.remove();
    jest.useRealTimers();
  });

  it('si la carga tarda, el foco espera a lo que llega (y nunca cae a <body> mientras tanto)', async () => {
    jest.useFakeTimers();
    const fixture = TestBed.createComponent(AsyncPanelHostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    document.body.appendChild(el);
    const retry = el.querySelector('app-load-error button') as HTMLButtonElement;
    retry.focus();
    retry.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Cargando…');
    jest.advanceTimersByTime(1);
    // Nothing landed yet: «Invitaciones» was already there, the content is still on its way.
    expect(document.activeElement).toBe(document.body);

    jest.advanceTimersByTime(700);
    fixture.componentInstance.loaded.set(true);
    fixture.detectChanges();
    await Promise.resolve(); // MutationObserver callback
    jest.advanceTimersByTime(1);
    const landing = document.activeElement as HTMLElement;
    expect(landing.tagName).toBe('H3');
    expect(landing.textContent).toBe('Modo de acceso');
    el.remove();
    jest.useRealTimers();
  });

  it('si la carga no llega en 8 s, el foco se queda en el contenedor en vez de perderse', () => {
    jest.useFakeTimers();
    const fixture = TestBed.createComponent(AsyncPanelHostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    document.body.appendChild(el);
    const retry = el.querySelector('app-load-error button') as HTMLButtonElement;
    retry.focus();
    retry.click();
    fixture.detectChanges();
    jest.advanceTimersByTime(8100);
    const landing = document.activeElement as HTMLElement;
    expect(landing.tagName).toBe('SECTION');
    expect(landing.getAttribute('tabindex')).toBe('-1');
    el.remove();
    jest.useRealTimers();
  });

  it('un blur sin destino mientras el bloque sigue en pantalla (clic en el vacío) sí suelta el seguimiento', () => {
    jest.useFakeTimers();
    const fixture = TestBed.createComponent(PanelHostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    document.body.appendChild(el);
    const retry = el.querySelector('app-load-error button') as HTMLButtonElement;
    retry.focus();
    retry.blur(); // relatedTarget null, block still in the document
    jest.advanceTimersByTime(1);
    fixture.componentInstance.failed.set(false);
    fixture.detectChanges();
    jest.advanceTimersByTime(1);
    expect(document.activeElement).toBe(document.body);
    expect(el.querySelector('h3')?.getAttribute('tabindex')).toBeNull();
    el.remove();
    jest.useRealTimers();
  });

  it('el blur que Chromium dispara al retirar el botón enfocado no cancela la entrega', () => {
    jest.useFakeTimers();
    const fixture = TestBed.createComponent(PanelHostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    document.body.appendChild(el);
    const retry = el.querySelector('app-load-error button') as HTMLButtonElement;
    retry.focus();
    retry.click();
    // Chromium: blur without relatedTarget, then the node leaves the DOM in the same task.
    retry.dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
    fixture.detectChanges();
    jest.advanceTimersByTime(1);
    expect((document.activeElement as HTMLElement).textContent).toBe('Abiertas');
    el.remove();
    jest.useRealTimers();
  });

  it('si el botón no tenía el foco, desaparecer no toca el foco de nadie', () => {
    jest.useFakeTimers();
    const fixture = TestBed.createComponent(PanelHostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    document.body.appendChild(el);
    const outside = document.createElement('input');
    document.body.appendChild(outside);
    outside.focus();

    fixture.componentInstance.failed.set(false);
    fixture.detectChanges();
    jest.advanceTimersByTime(1);
    expect(document.activeElement).toBe(outside);
    outside.remove();
    el.remove();
    jest.useRealTimers();
  });
});
