import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { I18nService } from './i18n.service';
import { TPipe } from './t.pipe';

@Component({
  standalone: true,
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p>{{ 'Iniciar sesión' | t }} · {{ 'hace {n} min' | t: { n: 3 } }}</p>`,
})
class HostComponent {}

describe('TPipe', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('sigue al idioma en caliente, también bajo OnPush', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('Iniciar sesión · hace 3 min');

    await TestBed.inject(I18nService).set('en');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('Sign in · 3 min ago');
  });
});
