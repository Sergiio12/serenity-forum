import { ApplicationConfig, inject, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
import { HttpInterceptorFn, provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import {
  TitleStrategy, provideRouter, withComponentInputBinding, withInMemoryScrolling, withPreloading, withViewTransitions,
} from '@angular/router';

import { authInterceptor } from './core/auth.interceptor';
import { apiErrorInterceptor } from './core/api-error.interceptor';
import { languageInterceptor } from './core/language.interceptor';
import { stepUpInterceptor } from './core/step-up.interceptor';
import { routes } from './app.routes';
import { I18nService } from './core/i18n/i18n.service';
import { PageTitleStrategy } from './core/i18n/page-title.strategy';
import { IdlePreloadStrategy } from './core/idle-preload.strategy';
import { skipMessageViewTransition } from './core/route-transition';

/** Error handling stays inside step-up so a retry is checked against its renewed session. */
export const FORUM_HTTP_INTERCEPTORS: HttpInterceptorFn[] = [
  authInterceptor, languageInterceptor, stepUpInterceptor, apiErrorInterceptor,
];

/** Root application configuration: routing + HTTP with the auth interceptor. */
export const appConfig: ApplicationConfig = {
  providers: [
    // Angular 21 arranca sin zona por defecto; la SPA sigue con zone.js hasta
    // que la migración a zoneless se haga a propósito (ADR 0017).
    provideZoneChangeDetection(),
    // El diccionario del idioma elegido llega antes del primer pintado: un
    // visitante en español no descarga ninguno (ADR 0026, v2.128.0).
    provideAppInitializer(() => inject(I18nService).whenReady()),
    // Título de cada ruta en el idioma de la interfaz (U-69).
    { provide: TitleStrategy, useExisting: PageTitleStrategy },
    provideRouter(
      routes,
      withComponentInputBinding(),
      // 'enabled' = comportamiento de foro real: volver atrás desde un hilo te
      // devuelve al punto exacto de la lista que estabas leyendo; navegar hacia
      // adelante sigue empezando arriba. Los anchors internos siguen activos.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      // Fundido corto entre rutas; sin instantáneas al entrar o salir de
      // mensajes privados, para no mezclar conversaciones bajo otra URL.
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: ({ from, to, transition }) => skipMessageViewTransition(from, to, transition),
      }),
      // Portada, foro, hilo y perfil se descargan en un rato libre del
      // navegador (no con ahorro de datos ni en 2G): el primer salto entre
      // ellas no espera a su trozo (U-73).
      withPreloading(IdlePreloadStrategy),
    ),
    // Angular 22 usa fetch por defecto; la SPA sigue con XHR a propósito (ADR 0021):
    // el mismo transporte que hasta ahora, verificado; cambiar a fetch es una
    // decisión aparte, con su ronda de pruebas, no un efecto lateral de la subida.
    provideHttpClient(withXhr(), withInterceptors(FORUM_HTTP_INTERCEPTORS)),
  ],
};
