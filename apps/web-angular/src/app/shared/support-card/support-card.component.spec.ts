import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { HelpCountryService } from '../../core/help-country.service';
import { SupportNudgeService } from '../../core/support-nudge.service';
import { SupportCardComponent } from './support-card.component';

/**
 * The card accompanies without alarming: it names the help lines, links the
 * resources page, never mentions a detection and closes with one click.
 */
describe('SupportCardComponent', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [SupportCardComponent],
      providers: [provideRouter([])],
    });
  });

  it('renders nothing until the board offers support', () => {
    const fixture = TestBed.createComponent(SupportCardComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.support-card')).toBeNull();
  });

  it('shows the lines and the resources link, and closes', () => {
    const nudge = TestBed.inject(SupportNudgeService);
    nudge.offer();
    const fixture = TestBed.createComponent(SupportCardComponent);
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('.support-card');
    expect(card).not.toBeNull();
    const text = card.textContent ?? '';
    expect(text).toContain('024');
    expect(text).toContain('112');
    expect(text).not.toMatch(/detect|filtr|señal/i);
    expect(card.querySelector('a[href="tel:024"]')).not.toBeNull();
    expect(card.querySelector('a[href="/ayuda"]')).not.toBeNull();
    // The written way for who cannot call: Spain offers the 024 chat.
    const write = card.querySelector('a[href="https://www.sanidad.gob.es/linea024/"]');
    expect(write).not.toBeNull();
    expect(write?.getAttribute('target')).toBe('_blank');
    expect(write?.getAttribute('rel')).toBe('noopener');
    expect(text).toContain('si prefieres escribir');
    (card.querySelector('.support-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.support-card')).toBeNull();
  });

  it('offers the SMS channel of a country whose line answers texts, and none where there is none', () => {
    const nudge = TestBed.inject(SupportNudgeService);
    nudge.offer();
    const countries = TestBed.inject(HelpCountryService);
    countries.setCountry('US');
    const fixture = TestBed.createComponent(SupportCardComponent);
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('.support-card');
    expect(card.querySelector('a[href="sms:988"]')).not.toBeNull();
    expect(card.querySelector('a[href="sms:988"]')?.getAttribute('target')).toBeNull();

    countries.setCountry('AR');
    fixture.detectChanges();
    expect(card.textContent).not.toContain('si prefieres escribir');
    expect(card.querySelector('a[href="tel:135"]')).not.toBeNull();
  });
});
