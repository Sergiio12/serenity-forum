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
});
