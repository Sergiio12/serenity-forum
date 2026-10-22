import { of } from 'rxjs';

import { IdlePreloadStrategy } from './idle-preload.strategy';

describe('IdlePreloadStrategy — las páginas del camino de lectura se traen en un rato libre', () => {
  let strategy: IdlePreloadStrategy;
  let loads: number;
  const load = () => { loads += 1; return of('cargado'); };

  beforeEach(() => {
    jest.useFakeTimers();
    strategy = new IdlePreloadStrategy();
    loads = 0;
    delete (navigator as Navigator & { connection?: unknown }).connection;
    (window as Window & { requestIdleCallback?: unknown }).requestIdleCallback = undefined;
    window.matchMedia = jest.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  });

  afterEach(() => jest.useRealTimers());

  it('una ruta marcada se carga cuando el navegador queda libre; una sin marcar, nunca', () => {
    strategy.preload({ path: 't/:id', data: { preload: true } }, load).subscribe();
    expect(loads).toBe(0);
    jest.advanceTimersByTime(2000);
    expect(loads).toBe(1);

    strategy.preload({ path: 'admin' }, load).subscribe();
    jest.advanceTimersByTime(5000);
    expect(loads).toBe(1);
  });

  it('usa requestIdleCallback cuando existe', () => {
    const idle = jest.fn((cb: () => void) => { cb(); return 1; });
    (window as Window & { requestIdleCallback?: unknown }).requestIdleCallback = idle;
    strategy.preload({ path: 'c/:slug', data: { preload: true } }, load).subscribe();
    expect(idle).toHaveBeenCalled();
    expect(loads).toBe(1);
  });

  it('con ahorro de datos, 2G o prefers-reduced-data no se adelanta nada', () => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
    expect(IdlePreloadStrategy.networkAllows()).toBe(false);
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: '2g' }, configurable: true });
    expect(IdlePreloadStrategy.networkAllows()).toBe(false);
    Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g' }, configurable: true });
    expect(IdlePreloadStrategy.networkAllows()).toBe(true);
    window.matchMedia = jest.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    expect(IdlePreloadStrategy.networkAllows()).toBe(false);
    strategy.preload({ path: 't/:id', data: { preload: true } }, load).subscribe();
    jest.advanceTimersByTime(5000);
    expect(loads).toBe(0);
  });
});
