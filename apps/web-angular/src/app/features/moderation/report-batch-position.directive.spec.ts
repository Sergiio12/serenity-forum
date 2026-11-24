import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ReportBatchPositionDirective } from './report-batch-position.directive';

@Component({
  imports: [ReportBatchPositionDirective],
  template: `
    <header class="site-header"></header>
    <div class="console-main">
      @if (show()) { <div class="bulk-bar" appReportBatchPosition style="position: sticky"></div> }
      <article class="report-card" id="report-1">
        <label class="report-pick"><input class="pick" type="checkbox" /></label>
      </article>
    </div>
    <button class="outside" type="button">Otro control</button>
  `,
})
class HostComponent { readonly show = signal(true); }

const rect = (left: number, top: number, width: number, height: number): DOMRect => ({
  left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}),
});

describe('ReportBatchPositionDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let bar: HTMLElement;
  let root: HTMLElement;
  let pick: HTMLInputElement;
  let observe: jest.Mock;
  let disconnect: jest.Mock;
  let changed: ResizeObserverCallback;
  let previousObserver: typeof ResizeObserver;

  beforeEach(() => {
    jest.useFakeTimers();
    previousObserver = globalThis.ResizeObserver;
    observe = jest.fn(); disconnect = jest.fn();
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) { changed = callback; }
      observe = observe;
      unobserve = jest.fn();
      disconnect = disconnect;
    } as unknown as typeof ResizeObserver;
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    root = host.querySelector('.console-main')!;
    bar = host.querySelector('.bulk-bar')!;
    pick = host.querySelector('.pick')!;
    host.querySelector<HTMLElement>('.site-header')!.getBoundingClientRect = () => rect(0, 0, 320, 61);
    bar.getBoundingClientRect = () => rect(20, 69, 280, 150);
    host.querySelector<HTMLElement>('.report-pick')!.getBoundingClientRect = () => rect(30, 80, 44, 44);
    pick.scrollIntoView = jest.fn();
  });

  afterEach(() => {
    fixture.destroy(); fixture.nativeElement.remove();
    globalThis.ResizeObserver = previousObserver;
    jest.useRealTimers();
  });

  it('mide la cabecera y revela la casilla enfocada que queda bajo la barra', () => {
    pick.focus();
    jest.advanceTimersByTime(50);
    expect(observe).toHaveBeenCalledTimes(2);
    expect(bar.style.getPropertyValue('--report-batch-top')).toBe('69px');
    expect(root.style.getPropertyValue('--report-batch-scroll-margin')).toContain('211px');
    expect(pick.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    expect(document.activeElement).toBe(pick);
  });

  it('no desplaza una selección detrás de un diálogo ni roba el foco a otro control', () => {
    pick.focus();
    const dialog = document.createElement('div'); dialog.setAttribute('aria-modal', 'true'); document.body.append(dialog);
    jest.advanceTimersByTime(50);
    expect(pick.scrollIntoView).not.toHaveBeenCalled();
    dialog.remove();
    fixture.nativeElement.querySelector('.outside').focus();
    window.dispatchEvent(new Event('resize'));
    jest.advanceTimersByTime(50);
    expect(pick.scrollIntoView).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.outside'));
  });

  it('en una ventana demasiado baja reserva solo la cabecera y limpia observadores al desaparecer', () => {
    bar.style.position = 'static'; pick.focus();
    jest.advanceTimersByTime(50);
    expect(root.style.getPropertyValue('--report-batch-scroll-margin')).toContain('61px');
    expect(pick.scrollIntoView).not.toHaveBeenCalled();
    fixture.componentInstance.show.set(false); fixture.detectChanges();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(root.style.getPropertyValue('--report-batch-scroll-margin')).toBe('');
    changed([], {} as ResizeObserver); // Una notificación ya encolada no revive el elemento.
    jest.advanceTimersByTime(50);
    expect(root.style.getPropertyValue('--report-batch-scroll-margin')).toBe('');
  });
});
