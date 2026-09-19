import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CalmService } from '../../core/calm.service';
import { ReadingNudgeService } from '../../core/reading-nudge.service';
import { ReadingNudgeComponent } from './reading-nudge.component';

describe('ReadingNudgeComponent', () => {
  let fixture: ComponentFixture<ReadingNudgeComponent>;
  let nudge: ReadingNudgeService;
  let calm: CalmService;

  const text = (): string => fixture.nativeElement.textContent || '';
  const calmButton = (): HTMLButtonElement | null =>
    Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('modo calma')) ?? null;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('calm-mode');
    TestBed.configureTestingModule({ imports: [ReadingNudgeComponent] });
    nudge = TestBed.inject(ReadingNudgeService);
    calm = TestBed.inject(CalmService);
    fixture = TestBed.createComponent(ReadingNudgeComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    nudge.stop();
    localStorage.clear();
    document.documentElement.classList.remove('calm-mode');
  });

  it('renders nothing while the reader has not reached the threshold', () => {
    expect(fixture.nativeElement.querySelector('.reading-nudge')).toBeNull();
  });

  it('shows the gentle card with the elapsed minutes once the nudge fires', () => {
    nudge.nudgeVisible.set(true);
    nudge.elapsedMinutes.set(40);
    fixture.detectChanges();
    expect(text()).toContain('40 minutos');
    expect(text()).toContain('una pausa pequeña también es cuidarse');
  });

  it('the calm button switches calm mode on and thanks with a closed card', () => {
    nudge.nudgeVisible.set(true);
    fixture.detectChanges();
    calmButton()?.click();
    fixture.detectChanges();
    expect(calm.calm()).toBe(true);
    expect(document.documentElement.classList.contains('calm-mode')).toBe(true);
    expect(nudge.nudgeVisible()).toBe(false);
  });

  it('hides the calm button when the reader is already in calm mode', () => {
    calm.enable();
    nudge.nudgeVisible.set(true);
    fixture.detectChanges();
    expect(calmButton()).toBeNull();
    expect(text()).toContain('Vale, en un rato');
  });

  it('«No mostrar más hoy» stays silent for the rest of the day', () => {
    nudge.nudgeVisible.set(true);
    fixture.detectChanges();
    const notToday = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent?.includes('No mostrar más hoy'));
    notToday?.click();
    expect(nudge.nudgeVisible()).toBe(false);
    expect(nudge.isDismissedToday()).toBe(true);
  });
});
