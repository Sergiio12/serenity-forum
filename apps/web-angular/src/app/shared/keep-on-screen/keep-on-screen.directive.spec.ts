import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { KeepOnScreenDirective } from './keep-on-screen.directive';

@Component({
  imports: [KeepOnScreenDirective],
  template: `<span class="pop" appKeepOnScreen>opciones</span>`,
})
class HostComponent {}

function fakeRect(el: HTMLElement, left: number, width: number): void {
  el.getBoundingClientRect = () => ({ left, right: left + width, width, height: 40, top: 0, bottom: 40, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
}

describe('KeepOnScreenDirective', () => {
  function mount(left: number, width: number): HTMLElement {
    const fixture = TestBed.createComponent(HostComponent);
    const el: HTMLElement = fixture.nativeElement.querySelector('.pop');
    fakeRect(el, left, width);
    Object.defineProperty(document.documentElement, 'clientWidth', { value: 390, configurable: true });
    fixture.detectChanges();
    return el;
  }

  it('does nothing when the popover already fits', () => {
    const el = mount(100, 186);
    expect(el.style.getPropertyValue('--keep-on-screen-shift')).toBe('');
  });

  it('pushes a popover that sticks out on the left back inside the margin', () => {
    const el = mount(-41, 216);
    expect(el.style.getPropertyValue('--keep-on-screen-shift')).toBe('49px');
  });

  it('pulls a popover that sticks out on the right back inside the margin', () => {
    const el = mount(250, 216);
    expect(el.style.getPropertyValue('--keep-on-screen-shift')).toBe('-84px');
  });

  it('recalculates after the viewport changes instead of leaving options off-screen', () => {
    const el = mount(100, 186);
    Object.defineProperty(document.documentElement, 'clientWidth', { value: 200, configurable: true });
    window.dispatchEvent(new Event('resize'));
    expect(el.style.getPropertyValue('--keep-on-screen-shift')).toBe('-94px');
    Object.defineProperty(document.documentElement, 'clientWidth', { value: 390, configurable: true });
    window.dispatchEvent(new Event('resize'));
    expect(el.style.getPropertyValue('--keep-on-screen-shift')).toBe('');
  });

  it('does not compound the existing shift on repeated measurements', () => {
    const fixture = TestBed.createComponent(HostComponent);
    const el: HTMLElement = fixture.nativeElement.querySelector('.pop');
    Object.defineProperty(document.documentElement, 'clientWidth', { value: 390, configurable: true });
    el.getBoundingClientRect = () => {
      const shift = parseFloat(el.style.getPropertyValue('--keep-on-screen-shift')) || 0;
      const left = -41 + shift;
      return { left, right: left + 216, width: 216, height: 40, top: 0, bottom: 40, x: left, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    fixture.detectChanges();
    expect(el.style.getPropertyValue('--keep-on-screen-shift')).toBe('49px');
    window.dispatchEvent(new Event('resize'));
    expect(el.style.getPropertyValue('--keep-on-screen-shift')).toBe('49px');
  });

  it('responds to content resizing and releases both observers when removed', () => {
    const original = globalThis.ResizeObserver;
    const observe = jest.fn(), disconnect = jest.fn();
    let callback: ResizeObserverCallback = () => undefined;
    class TestObserver {
      constructor(next: ResizeObserverCallback) { callback = next; }
      observe = observe;
      disconnect = disconnect;
      unobserve = jest.fn();
    }
    globalThis.ResizeObserver = TestObserver;
    try {
      const fixture = TestBed.createComponent(HostComponent);
      const el: HTMLElement = fixture.nativeElement.querySelector('.pop');
      Object.defineProperty(document.documentElement, 'clientWidth', { value: 390, configurable: true });
      fakeRect(el, 100, 186);
      fixture.detectChanges();
      expect(observe).toHaveBeenCalledWith(el);
      fakeRect(el, -21, 216);
      callback([], {} as ResizeObserver);
      expect(el.style.getPropertyValue('--keep-on-screen-shift')).toBe('29px');
      fixture.destroy();
      expect(disconnect).toHaveBeenCalledTimes(1);
      fakeRect(el, -50, 216);
      callback([], {} as ResizeObserver);
      window.dispatchEvent(new Event('resize'));
      expect(el.style.getPropertyValue('--keep-on-screen-shift')).toBe('29px');
    } finally {
      globalThis.ResizeObserver = original;
    }
  });
});
