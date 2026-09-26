import { ApplicationConfig } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';

import { authInterceptor } from './core/auth.interceptor';
import { apiErrorInterceptor } from './core/api-error.interceptor';
import { routes } from './app.routes';

/** Root application configuration: routing + HTTP with the auth interceptor. */
export const appConfig: ApplicationConfig = {
  providers: [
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
