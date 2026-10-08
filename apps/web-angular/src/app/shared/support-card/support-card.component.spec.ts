import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SupportNudgeService } from '../../core/support-nudge.service';
import { SupportCardComponent } from './support-card.component';

/**
 * The card accompanies without alarming: it names the help lines, links the
 * resources page, never mentions a detection and closes with one click.
 */
describe('SupportCardComponent', () => {
  beforeEach(() => {
    sessionStorage.clear();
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
    (card.querySelector('.support-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.support-card')).toBeNull();
  });
});
