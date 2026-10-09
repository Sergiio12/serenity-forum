import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { HelpCountryService } from '../../core/help-country.service';
import { CrisisLineComponent } from './crisis-line.component';

@Component({
  standalone: true,
  imports: [CrisisLineComponent],
  template: `
    <p id="plain"><app-crisis-line /></p>
    <p id="linked"><app-crisis-line [helpLink]="true" /></p>
    <p id="gate"><app-crisis-line lead="Si necesitas ayuda urgente:" /></p>
    <p id="hint">recomienda <app-crisis-line variant="number" />.</p>
  `,
})
class HostComponent {}

/**
 * El aviso de crisis sigue al país elegido en la página de ayuda: la misma
 * frase en el pie, en la entrada y en la puerta de sanción, sin dar por hecho
 * que quien lee está en España.
 */
describe('CrisisLineComponent — líneas de crisis del país elegido', () => {
  let fixture: ComponentFixture<HostComponent>;
  let service: HelpCountryService;

  const text = (id: string): string =>
    (fixture.nativeElement.querySelector('#' + id).textContent as string).replace(/\s+/g, ' ').trim();
  const hrefs = (id: string): string[] =>
    Array.from<HTMLAnchorElement>(fixture.nativeElement.querySelectorAll('#' + id + ' a'))
      .map((a) => a.getAttribute('href') ?? '');

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideRouter([])],
    });
    service = TestBed.inject(HelpCountryService);
    service.setCountry('ES');
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => localStorage.clear());

  it('en España nombra el 024 y el 112 con enlaces marcables', () => {
    expect(text('plain')).toBe('¿Necesitas ayuda urgente? Llama al 024 (atención a la conducta suicida, 24h y gratuita) o al 112');
    expect(hrefs('plain')).toEqual(['tel:024', 'tel:112']);
    expect(text('linked')).toContain('· recursos de ayuda');
    expect(hrefs('linked')).toContain('/ayuda');
    expect(text('gate').startsWith('Si necesitas ayuda urgente: Llama al 024')).toBe(true);
    expect(text('hint')).toBe('recomienda la línea 024.');
  });

  it('cambiar de país en la ayuda cambia todos los avisos a la vez', () => {
    service.setCountry('MX');
    fixture.detectChanges();
    expect(text('plain')).toBe('¿Necesitas ayuda urgente? Llama al 8009112000 (Línea de la Vida, 24h y gratuita) o al 911');
    expect(hrefs('plain')).toEqual(['tel:8009112000', 'tel:911']);
    expect(text('hint')).toBe('recomienda la línea 8009112000.');
  });

  it('un país con un solo número no lo repite, y «otro país» remite a la ayuda', () => {
    service.setCountry('PE');
    fixture.detectChanges();
    expect(text('plain')).toBe('¿Necesitas ayuda urgente? Llama al 113 (marca 113 y elige la opción 5 (Ministerio de Salud))');
    expect(hrefs('plain')).toEqual(['tel:113']);

    service.setCountry('INTL');
    fixture.detectChanges();
    expect(text('plain')).toBe('¿Necesitas ayuda urgente? Llama al 112 (emergencias) o busca la línea de tu país en recursos de ayuda');
    expect(hrefs('plain')).toEqual(['tel:112', '/ayuda']);
    expect(text('hint')).toBe('recomienda la línea de crisis de su país (recursos de ayuda).');
  });

  it('ignora un código de país desconocido y mantiene el actual', () => {
    service.setCountry('XX');
    expect(service.countryCode()).toBe('ES');
    expect(localStorage.getItem('serenity.help-country')).toBe('ES');
  });
});
