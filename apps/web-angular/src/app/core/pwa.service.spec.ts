import { TestBed } from '@angular/core/testing';

import { PwaService } from './pwa.service';

describe('PwaService', () => {
  let service: PwaService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PwaService);
  });

  afterEach(() => {
    service.destroy();
  });

  it('tracks the browser going offline and coming back online', () => {
    window.dispatchEvent(new Event('offline'));
    expect(service.online()).toBe(false);

    window.dispatchEvent(new Event('online'));
    expect(service.online()).toBe(true);
  });

  it('keeps the install prompt until the member chooses', async () => {
    const prompt = jest.fn().mockResolvedValue(undefined);
    const event = new Event('beforeinstallprompt');
    Object.defineProperty(event, 'prompt', { value: prompt });
    Object.defineProperty(event, 'userChoice', {
      value: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
    });
    const preventDefault = jest.spyOn(event, 'preventDefault');

    window.dispatchEvent(event);

    expect(preventDefault).toHaveBeenCalled();
    expect(service.installable()).toBe(true);
    await service.install();

    expect(prompt).toHaveBeenCalledTimes(1);
    expect(service.installable()).toBe(false);
    expect(service.installed()).toBe(true);
  });

  it('does not try to install when the browser offered no prompt', async () => {
    await expect(service.install()).resolves.toBeUndefined();
    expect(service.installable()).toBe(false);
  });
});
