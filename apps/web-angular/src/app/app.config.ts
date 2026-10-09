import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';

import { authInterceptor } from './core/auth.interceptor';
import { apiErrorInterceptor } from './core/api-error.interceptor';
import { routes } from './app.routes';

/** Root application configuration: routing + HTTP with the auth interceptor. */
export const appConfig: ApplicationConfig = {
  providers: [
    // Angular 21 arranca sin zona por defecto; la SPA sigue con zone.js hasta
    // que la migración a zoneless se haga a propósito (ADR 0017).
    provideZoneChangeDetection(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // 'enabled' = comportamiento de foro real: volver atrás desde un hilo te
      // devuelve al punto exacto de la lista que estabas leyendo; navegar hacia
      // adelante sigue empezando arriba. Los anchors internos siguen activos.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
    provideHttpClient(withInterceptors([authInterceptor, apiErrorInterceptor])),
  ],
};
