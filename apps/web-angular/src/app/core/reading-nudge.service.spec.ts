import { TestBed } from '@angular/core/testing';

import { ReadingNudgeService } from './reading-nudge.service';

describe('ReadingNudgeService', () => {
  let service: ReadingNudgeService;

  /** Drives the clock manually: one tick = one minute. */
  const tickMinutes = (minutes: number): void => {
    for (let i = 0; i < minutes; i++) {
      service.tick();
    }
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(ReadingNudgeService);
    service.start();
  });

  afterEach(() => {
    service.stop();
    localStorage.clear();
  });

  it('opens the reminder exactly at the threshold', () => {
    expect(service.nudgeVisible()).toBe(false);
    tickMinutes(ReadingNudgeService.THRESHOLD_MINUTES);
    expect(service.elapsedMinutes()).toBe(ReadingNudgeService.THRESHOLD_MINUTES);
    expect(service.nudgeVisible()).toBe(true);
  });

  it('counts nothing while the tab is hidden', () => {
    const visibility = jest
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden');
    tickMinutes(ReadingNudgeService.THRESHOLD_MINUTES + 5);
    expect(service.elapsedMinutes()).toBe(0);
    expect(service.nudgeVisible()).toBe(false);
    visibility.mockRestore();
  });

  it('«Vale, en un rato» closes the card and starts counting from zero', () => {
    tickMinutes(ReadingNudgeService.THRESHOLD_MINUTES);
    expect(service.nudgeVisible()).toBe(true);
    service.dismiss();
    expect(service.nudgeVisible()).toBe(false);
    expect(service.elapsedMinutes()).toBe(0);
  });

  it('«No mostrar más hoy» silences the reminder for the rest of the day', () => {
    service.dismissToday();
    expect(service.isDismissedToday()).toBe(true);
    tickMinutes(ReadingNudgeService.THRESHOLD_MINUTES + 10);
    expect(service.nudgeVisible()).toBe(false);
    expect(service.elapsedMinutes()).toBe(0);
  });

  it('respects today’s silence when a fresh service instance starts', () => {
    service.dismissToday();
    service.stop();
    const fresh = TestBed.inject(ReadingNudgeService);
    fresh.start();
    expect(fresh.isDismissedToday()).toBe(true);
  });

  it('tolerates corrupted storage and keeps reminding', () => {
    localStorage.setItem('serenity.reading-nudge', '}}}not-json');
    expect(service.isDismissedToday()).toBe(false);
    tickMinutes(ReadingNudgeService.THRESHOLD_MINUTES);
    expect(service.nudgeVisible()).toBe(true);
  });
});
