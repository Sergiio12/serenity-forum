import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FeedbackPositionDirective } from './feedback-position.directive';

@Component({
  imports: [FeedbackPositionDirective],
  template: `
    <header class="site-header"></header>
    <div class="feedback-outlet" appFeedbackPosition>
      @if (show()) { <div class="card"><button class="close" type="button">Cerrar</button></div> }
    </div>
    <button class="covered" type="button">Acción</button>
    <button class="outside" type="button">Otra acción</button>
  `,
})
class HostComponent { readonly show = signal(true); }

const rect = (left: number, top: number, width: number, height: number): DOMRect => ({
  left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}),
});

describe('FeedbackPositionDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let outlet: HTMLElement;
  let covered: HTMLButtonElement;
  let outside: HTMLButtonElement;
  let previousObserver: typeof ResizeObserver;
  let changed: ResizeObserverCallback;
  let disconnect: jest.Mock;
  let observe: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    previousObserver = globalThis.ResizeObserver;
    disconnect = jest.fn(); observe = jest.fn();
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) { changed = callback; }
      observe = observe; unobserve = jest.fn(); disconnect = disconnect;
    } as unknown as typeof ResizeObserver;
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    outlet = fixture.nativeElement.querySelector('.feedback-outlet');
    covered = fixture.nativeElement.querySelector('.covered');
    outside = fixture.nativeElement.querySelector('.outside');
    const header = fixture.nativeElement.querySelector('.site-header') as HTMLElement;
    header.style.position = 'sticky';
    header.getBoundingClientRect = () => rect(0, 0, 320, 73);
    outlet.getBoundingClientRect = () => rect(10, parseFloat(outlet.style.getPropertyValue('--feedback-top')) || 80, 300,
      Math.min(80, parseFloat(outlet.style.getPropertyValue('--feedback-max-height')) || 80));
    covered.getBoundingClientRect = () => rect(20, 100, 100, 44);
    outside.getBoundingClientRect = () => rect(20, 200, 100, 44);
    covered.scrollIntoView = jest.fn(() => { covered.getBoundingClientRect = () => rect(20, 180, 100, 44); });
    outside.scrollIntoView = jest.fn();
  });

  afterEach(() => {
    fixture.destroy(); fixture.nativeElement.remove();
    globalThis.ResizeObserver = previousObserver;
    jest.useRealTimers();
  });

  it('reserva la altura real y revela el control enfocado sin mover el foco', () => {
    covered.focus(); jest.advanceTimersByTime(50);
    expect(observe).toHaveBeenCalledWith(outlet);
    expect(observe).toHaveBeenCalledWith(fixture.nativeElement.querySelector('.site-header'));
    expect(outlet.style.getPropertyValue('--feedback-header')).toBe('73px');
    expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('168px');
    expect(covered.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    expect(document.activeElement).toBe(covered);
  });

  it('publica la altura de la cabecera incluso sin avisos y la actualiza al envolver sus acciones', () => {
    fixture.componentInstance.show.set(false); fixture.detectChanges();
    jest.advanceTimersByTime(50);
    expect(document.documentElement.style.getPropertyValue('--nav-height')).toBe('73px');
    const header = fixture.nativeElement.querySelector('.site-header') as HTMLElement;
    header.getBoundingClientRect = () => rect(0, 0, 320, 111.2);
    changed([], {} as ResizeObserver); jest.advanceTimersByTime(50);
    expect(document.documentElement.style.getPropertyValue('--nav-height')).toBe('112px');
    header.style.position = 'relative';
    changed([], {} as ResizeObserver); jest.advanceTimersByTime(50);
    expect(document.documentElement.style.getPropertyValue('--nav-height')).toBe('0px');
    fixture.destroy();
    expect(document.documentElement.style.getPropertyValue('--nav-height')).toBe('');
  });

  it('reduce el margen en ventanas muy bajas para dejar espacio al control y al dock', () => {
    const height = window.innerHeight;
    try {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 240 });
      covered.focus(); jest.advanceTimersByTime(50);
      expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('161px');
    } finally {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
    }
  });

  it('mide la expansión por puntero incluso si el observador no se dispara', () => {
    jest.advanceTimersByTime(50);
    outlet.getBoundingClientRect = () => rect(10, 80, 300, 120);
    outlet.dispatchEvent(new MouseEvent('mouseenter')); jest.advanceTimersByTime(50);
    expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('208px');
  });

  it('acorta la bandeja si el control sigue tapado al llegar al principio del documento', () => {
    covered.getBoundingClientRect = () => rect(20, 135, 100, 30);
    covered.scrollIntoView = jest.fn();
    covered.focus(); jest.advanceTimersByTime(50);
    expect(outlet.style.getPropertyValue('--feedback-max-height')).toBe('47px');
    expect(outlet.style.getPropertyValue('--feedback-top')).toBe('');
    expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('135px');
    expect(document.activeElement).toBe(covered);
  });

  it('acorta más la bandeja y vuelve a revelar el control si la letra grande lo saca por abajo', () => {
    const height = window.innerHeight;
    try {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 240 });
      covered.getBoundingClientRect = () => rect(20, 150, 100, 100);
      covered.scrollIntoView = jest.fn()
        .mockImplementationOnce(() => {})
        .mockImplementationOnce(() => { covered.getBoundingClientRect = () => rect(20, 140, 100, 100); });
      covered.focus(); jest.advanceTimersByTime(50);
      expect(outlet.style.getPropertyValue('--feedback-max-height')).toBe('58px');
      expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('139px');
      expect(covered.scrollIntoView).toHaveBeenCalledTimes(2);
      expect(covered.getBoundingClientRect().bottom).toBe(240);
      expect(document.activeElement).toBe(covered);
    } finally {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
    }
  });

  it('reduce un aviso expandido cuando el foco queda parcialmente bajo la ventana sin solaparse', () => {
    const height = window.innerHeight;
    try {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 240 });
      outlet.getBoundingClientRect = () => rect(10, 80, 300,
        Math.min(136, parseFloat(outlet.style.getPropertyValue('--feedback-max-height')) || 136));
      covered.getBoundingClientRect = () => rect(20, 216.5, 100, 55.625);
      covered.scrollIntoView = jest.fn()
        .mockImplementationOnce(() => {})
        .mockImplementationOnce(() => { covered.getBoundingClientRect = () => rect(20, 183, 100, 55.625); });
      covered.focus(); jest.advanceTimersByTime(50);
      expect(outlet.style.getPropertyValue('--feedback-max-height')).toBe('102px');
      expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('183px');
      expect(covered.scrollIntoView).toHaveBeenCalledTimes(2);
      expect(covered.getBoundingClientRect().bottom).toBeLessThanOrEqual(240);
      expect(document.activeElement).toBe(covered);
    } finally {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
    }
  });

  it('no trata como superpuesta una barra que está en el flujo del documento', () => {
    const dock = document.createElement('nav'); dock.className = 'mobile-dock'; dock.style.position = 'static';
    dock.getBoundingClientRect = () => rect(0, 220, 320, 60); document.body.append(dock);
    outside.getBoundingClientRect = () => rect(20, 180, 100, 60);
    outside.focus(); window.dispatchEvent(new Event('resize')); jest.advanceTimersByTime(50);
    expect(outside.scrollIntoView).not.toHaveBeenCalled();
    dock.remove();
  });

  it('pone la bandeja debajo si no cabe encima del control', () => {
    covered.getBoundingClientRect = () => rect(20, 90, 100, 44);
    covered.scrollIntoView = jest.fn();
    covered.focus(); jest.advanceTimersByTime(50);
    expect(outlet.style.getPropertyValue('--feedback-top')).toBe('142px');
    expect(outlet.style.getPropertyValue('--feedback-max-height')).toBe('618px');
    expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('');
    expect(document.activeElement).toBe(covered);
  });

  it('no desplaza un control anterior si la persona ya eligió otro', () => {
    covered.focus(); outside.focus(); jest.advanceTimersByTime(50);
    expect(covered.scrollIntoView).not.toHaveBeenCalled();
    expect(outside.scrollIntoView).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(outside);
  });

  it('al redimensionar revela el foco que quedó detrás de la cabecera, incluso sin avisos', () => {
    fixture.componentInstance.show.set(false); fixture.detectChanges();
    outside.focus(); jest.advanceTimersByTime(50);
    outside.getBoundingClientRect = () => rect(20, 10, 100, 44);
    window.dispatchEvent(new Event('resize')); jest.advanceTimersByTime(50);
    expect(outside.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(outside);
    expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('');
  });

  it('no persigue el foco que se desplazó manualmente fuera de pantalla', () => {
    outside.focus(); jest.advanceTimersByTime(50);
    outside.getBoundingClientRect = () => rect(20, 10, 100, 44);
    changed([], {} as ResizeObserver); jest.advanceTimersByTime(50);
    expect(outside.scrollIntoView).not.toHaveBeenCalled();
  });

  it('no intenta desplazar controles que ya están dentro de la cabecera fija', () => {
    const link = document.createElement('button');
    link.getBoundingClientRect = () => rect(20, 10, 80, 40);
    link.scrollIntoView = jest.fn();
    fixture.nativeElement.querySelector('.site-header').appendChild(link);
    link.focus(); window.dispatchEvent(new Event('resize')); jest.advanceTimersByTime(50);
    expect(link.scrollIntoView).not.toHaveBeenCalled();
  });

  it('no desplaza la página detrás de un diálogo ni desde el propio aviso', () => {
    const dialog = document.createElement('div'); dialog.setAttribute('aria-modal', 'true'); document.body.append(dialog);
    covered.focus(); window.dispatchEvent(new Event('resize')); jest.advanceTimersByTime(50);
    expect(covered.scrollIntoView).not.toHaveBeenCalled();
    dialog.remove();
    (outlet.querySelector('.close') as HTMLButtonElement).focus();
    jest.advanceTimersByTime(50);
    expect(covered.scrollIntoView).not.toHaveBeenCalled();
  });

  it('retira la reserva al cerrar el último aviso y limpia observadores al destruirse', () => {
    jest.advanceTimersByTime(50);
    expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('168px');
    fixture.componentInstance.show.set(false); fixture.detectChanges();
    changed([], {} as ResizeObserver); jest.advanceTimersByTime(50);
    expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('');
    fixture.destroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
    changed([], {} as ResizeObserver); jest.advanceTimersByTime(50);
    expect(document.documentElement.style.getPropertyValue('--feedback-scroll-top')).toBe('');
  });
});

@Component({
  imports: [FeedbackPositionDirective],
  template: `
    <header class="site-header"></header>
    <nav class="mobile-dock"><a href="#x">Inicio</a></nav>
    <div class="feedback-outlet" appFeedbackPosition></div>
  `,
})
class DockHostComponent {}

describe('FeedbackPositionDirective with the mobile dock', () => {
  let fixture: ComponentFixture<DockHostComponent>;
  let dock: HTMLElement;
  let previousObserver: typeof ResizeObserver;

  beforeEach(() => {
    jest.useFakeTimers();
    previousObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      observe = jest.fn(); unobserve = jest.fn(); disconnect = jest.fn();
    } as unknown as typeof ResizeObserver;
    fixture = TestBed.createComponent(DockHostComponent);
    document.body.appendChild(fixture.nativeElement);
    const header = fixture.nativeElement.querySelector('.site-header') as HTMLElement;
    header.style.position = 'sticky';
    header.getBoundingClientRect = () => rect(0, 0, 320, 112);
    dock = fixture.nativeElement.querySelector('.mobile-dock') as HTMLElement;
    dock.style.position = 'fixed';
    // Two rows of links once the labels wrap at large text sizes.
    dock.getBoundingClientRect = () => rect(0, 640, 320, 118);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy(); fixture.nativeElement.remove();
    globalThis.ResizeObserver = previousObserver;
    jest.useRealTimers();
  });

  it('publica la altura real de la barra para no tapar el último contenido', () => {
    jest.advanceTimersByTime(50);
    expect(document.documentElement.style.getPropertyValue('--dock-h')).toBe('118px');
    expect(document.documentElement.style.getPropertyValue('--nav-height')).toBe('112px');
    fixture.destroy();
    expect(document.documentElement.style.getPropertyValue('--dock-h')).toBe('');
  });

  it('deja de reservar la barra cuando pasa al flujo del documento', () => {
    jest.advanceTimersByTime(50);
    dock.style.position = 'static';
    window.dispatchEvent(new Event('resize'));
    jest.advanceTimersByTime(50);
    expect(document.documentElement.style.getPropertyValue('--dock-h')).toBe('0px');
  });
});
