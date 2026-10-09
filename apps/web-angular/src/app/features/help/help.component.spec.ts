import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { HelpComponent } from './help.component';
import { HELP_COUNTRIES } from '../../core/help-countries';

describe('HelpComponent — ayuda y recursos por país', () => {
  let fixture: ComponentFixture<HelpComponent>;
  let http: HttpTestingController;

  const text = (): string => fixture.nativeElement.textContent || '';
  const flushSite = () =>
    http.expectOne('/api/site').flush({ siteName: 'Serenity', rulesText: '' });

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [HelpComponent, HttpClientTestingModule],
      providers: [provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HelpComponent);
    fixture.detectChanges();
    flushSite();
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('muestra las líneas de España por defecto en un navegador sin preferencia', () => {
    expect(text()).toContain('024');
    expect(text()).toContain('Mostramos las líneas de España');
  });

  it('el banner de crisis enlaza el teléfono del país activo', () => {
    const banner = fixture.nativeElement.querySelector('.crisis-banner');
    expect(banner.textContent).toContain('024');
    expect(
      Array.from<HTMLAnchorElement>(banner.querySelectorAll('a'))
        .some((a) => a.href === 'tel:024'),
    ).toBe(true);
  });

  it('cambiar de país cambia las líneas y lo recuerda en el navegador', () => {
    const mexicoChip = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('.chip'),
    ).find((chip) => chip.textContent?.includes('México'));
    mexicoChip?.click();
    fixture.detectChanges();

    expect(text()).toContain('800 911 2000');
    expect(text()).toContain('Línea de la Vida');
    expect(text()).not.toContain('Teléfono de la Esperanza');
    expect(text()).toContain('Mostramos las líneas de México');
    expect(localStorage.getItem('serenity.help-country')).toBe('MX');
  });

  /** A fresh browser session: the shared country service is built anew. */
  const reopen = (): ComponentFixture<HelpComponent> => {
    http.verify();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [HelpComponent, HttpClientTestingModule],
      providers: [provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    const again = TestBed.createComponent(HelpComponent);
    again.detectChanges();
    http.expectOne('/api/site').flush({ siteName: 'Serenity', rulesText: '' });
    again.detectChanges();
    return again;
  };

  it('respeta la preferencia guardada al entrar de nuevo', () => {
    localStorage.setItem('serenity.help-country', 'CO');

    const again = reopen();

    expect(again.componentInstance.countryCode()).toBe('CO');
    expect(again.nativeElement.textContent).toContain('Línea nacional de salud mental');
  });

  it('tolera una preferencia guardada desconocida y cae a la detección', () => {
    localStorage.setItem('serenity.help-country', 'XX-no-existe');

    const again = reopen();

    expect(HELP_COUNTRIES.some((c) => c.code === again.componentInstance.countryCode()))
      .toBe(true);
  });

  it('ofrece la vía escrita del país cuando existe y la calla cuando no', () => {
    const row = fixture.nativeElement.querySelector('.resource-row.write');
    expect(row).not.toBeNull();
    expect(row.textContent).toContain('Si prefieres escribir');
    expect(row.textContent).toContain('Chat del 024');
    const link: HTMLAnchorElement | null = row.querySelector('a[href="https://www.sanidad.gob.es/linea024/"]');
    expect(link?.getAttribute('rel')).toBe('noopener');
    expect(row.textContent).toContain('sanidad.gob.es/linea024');

    const usChip = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.chip'))
      .find((chip) => chip.textContent?.includes('Estados Unidos'));
    usChip?.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.resource-row.write a[href="sms:988"]')).not.toBeNull();

    const arChip = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.chip'))
      .find((chip) => chip.textContent?.includes('Argentina'));
    arChip?.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.resource-row.write')).toBeNull();
  });

  it('toda vía escrita del catálogo tiene un SMS o una web a la que ir', () => {
    for (const country of HELP_COUNTRIES) {
      if (country.write) {
        expect(Boolean(country.write.sms || country.write.url)).toBe(true);
        expect(country.write.url ?? 'https://').toMatch(/^https:\/\//);
      }
    }
  });

  it('«Otro país» ofrece el directorio internacional en lugar de teléfonos locales', () => {
    fixture.componentInstance.setCountry('INTL');
    fixture.detectChanges();

    expect(text()).toContain('findahelpline.com');
    expect(text()).toContain('Befrienders');
    const banner = fixture.nativeElement.querySelector('.crisis-banner');
    expect(banner.textContent).toContain('Find a Helpline');
  });
});
