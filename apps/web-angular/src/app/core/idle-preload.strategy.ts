import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { Observable, of } from 'rxjs';

/** Fallback when the browser has no `requestIdleCallback` (Safari): a quiet moment after the first paint. */
const IDLE_FALLBACK_MS = 2000;

/** What the network tells the page, where the browser exposes it (Chromium, Android). */
interface ConnectionHints {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Qué páginas se descargan antes de que nadie las pida. Cada ruta es un trozo
 * aparte y el primer salto a una página nueva (portada → hilo) esperaba a que
 * llegara el suyo. Las rutas del camino de lectura (`data.preload`) se traen
 * cuando el navegador está desocupado (`requestIdleCallback`), nunca en
 * conexiones con ahorro de datos, lentas (2G) o con `prefers-reduced-data`:
 * ahí cada byte se pide solo cuando hace falta. Las demás rutas (consolas,
 * ajustes, correo) siguen cargándose al navegar.
 */
@Injectable({ providedIn: 'root' })
export class IdlePreloadStrategy implements PreloadingStrategy {

  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    if (route.data?.['preload'] !== true || !IdlePreloadStrategy.networkAllows()) {
      return of(null);
    }
    return new Observable((subscriber) => {
      const run = (): void => {
        load().subscribe({ next: (value) => subscriber.next(value), error: () => subscriber.complete(), complete: () => subscriber.complete() });
      };
      const w = window as Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number };
      if (typeof w.requestIdleCallback === 'function') {
        w.requestIdleCallback(run, { timeout: IDLE_FALLBACK_MS * 2 });
      } else {
        setTimeout(run, IDLE_FALLBACK_MS);
      }
    });
  }

  /** False when the visitor asked for less data or the network would make the extra bytes felt. */
  static networkAllows(): boolean {
    if (typeof navigator === 'undefined') {
      return true;
    }
    const connection = (navigator as Navigator & { connection?: ConnectionHints }).connection;
    if (connection?.saveData === true) {
      return false;
    }
    if (connection?.effectiveType === 'slow-2g' || connection?.effectiveType === '2g') {
      return false;
    }
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-data: reduce)').matches) {
      return false;
    }
    return true;
  }
}
