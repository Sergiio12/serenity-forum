# ADR 0017 — Subida de Angular: un salto mayor cada vez, con la suite como red

**Estado:** aceptada · **Fecha:** 2026-10-09 · **Versión:** 2.100.0 (Angular 20) y 2.101.0 (Angular 21)

## Contexto

La SPA estaba en Angular 19.2.25, última de su línea. Esa línea ya no recibe
correcciones: `npm audit` acumulaba nueve avisos de runtime en `@angular/core`,
`common`, `compiler` y `router` (XSS por saneado de enlaces bidireccionales y de
atributos de eventos en i18n, DoS por formato de fechas, caché de transferencia
HTTP) cuya corrección solo existe en una versión mayor. `.deps-audit.json` los
aceptaba con fecha de caducidad `2026-12-31` y la nota «se revisa al migrar».
Mientras tanto el registro ofrece 20.3 (LTS), 21.2 (LTS) y 22.2 (actual).

## Decisión

1. **Un salto mayor por ronda, el que cierra los avisos.** 19.2 → 20.3 LTS con
   `ng update @angular/core@20 @angular/cli@20` y `angular-eslint@20`. 20.3 ya no
   figura en ninguno de los nueve avisos de runtime; subir a 21 o 22 en la misma
   ronda añadiría cambios de API y de convenciones sin cerrar nada más. Las
   siguientes subidas (21, 22) se harán igual: una por ronda, cada una con la suite
   completa en verde y su entrada en el CHANGELOG.
2. **Las migraciones automáticas se aplican tal cual; las opcionales, no.** Se
   aceptó el único cambio de código que el esquema propuso (`DOCUMENT` pasa de
   `@angular/common` a `@angular/core`, cuatro ficheros). Las opcionales
   (`control-flow-migration`, `router-current-navigation`, `use-application-builder`)
   no aplicaban: la SPA ya usa `@if/@for` y el `application` builder, y no llama a
   `getCurrentNavigation`.
3. **Las reglas nuevas del lint se cumplen, no se apagan.** `angular-eslint` 20
   activa `prefer-inject`; los dos servicios que aún inyectaban por constructor
   (`AuthStore`, `NotificationStore`) pasan a `inject()` y sus specs construyen la
   instancia con `TestBed` en lugar de pasar dobles por el constructor. Ningún otro
   fichero cambió.
4. **Sin cambiar de modelo mental.** Seguimos con zona (`zone.js`), con el sufijo
   `.component` en los nombres y con `platform-browser-dynamic` donde ya estaba: la
   subida es de seguridad y mantenimiento, no una reescritura. Lo que el nuevo
   esquema escribió en `angular.json` (sección `schematics`) solo fija esos sufijos
   para ficheros generados en el futuro.
5. **La política de dependencias se poda, no se arrastra.** Desaparece el grupo de
   Angular 19; el de herramientas de compilación se reduce a los tres avisos que
   siguen apareciendo (`webpack-dev-middleware`, `braces`, `uuid` dentro del CLI 20.3),
   con la misma fecha global de revisión.

## Alternativas descartadas

- **Ir directamente a 22.2 («latest»).** Cierra los mismos avisos de runtime y
  además los del CLI, pero encadena tres saltos mayores de framework, de
  `angular-eslint` y de `jest-preset-angular` (15.x no admite Angular ≥ 21) en una
  sola ronda. Demasiado para verificar de una vez con la suite E2E sin ejecutar en
  este entorno.
- **Quedarse en 19 y rebajar el umbral de la política.** Sería aceptar XSS conocidos
  en el framework que pinta el contenido de un foro de salud mental para no tocar
  dependencias. No.
- **Parchear con `overrides` de npm.** No existe una 19.x corregida que forzar.

## Consecuencias

- `package.json`: Angular 20.3.33, CLI/devkit 20.3.39, TypeScript 5.9.3,
  angular-eslint 20.7, typescript-eslint 8.33; `rxjs`, `zone.js`, Jest 30 y
  `jest-preset-angular` 15 sin cambios. Node 22 sigue siendo el requisito.
- Suite Jest (649 / 96), ESLint, `ng build` (initial 524 kB, igual que antes) y la
  política de dependencias en verde; `npm audit` pasa de 47 avisos distintos a 4.
- Próxima ronda: Angular 21 (LTS hasta mayo de 2027) requiere `jest-preset-angular`
  16; se abre como fila en el ROADMAP y se hace con el mismo guion.

## Segunda ronda: 20.3 → 21.2 LTS (2.101.0)

Mismo guion, mismo día, ronda separada: `ng update @angular/core@21 @angular/cli@21`,
`jest-preset-angular` 16.2 (la 15 no admite Angular ≥ 21) y `angular-eslint` 21.4.

- **La única decisión nueva es la zona.** Angular 21 arranca sin `zone.js` por defecto;
  el esquema propuso envolver `bootstrapApplication` en `main.ts` con
  `provideZoneChangeDetection()`. Se puso en `app.config.ts`, junto al resto de
  proveedores y con su comentario, para que la configuración siga teniendo un solo
  sitio. Pasar a zoneless es una migración aparte (cada `setTimeout`/`subscribe` que
  hoy repinta gracias a la zona tendría que convertirse en señal o `markForCheck`) y
  se hará, si se hace, como decisión propia con su ADR.
- **Las migraciones automáticas no tocaron código**: `lib` sale de `tsconfig.json`
  (el CLI ya aporta ES2022 + DOM), `ApplicationConfig` ya venía de `@angular/core`,
  no hay `bootstrapModule` ni `getCurrentNavigation`.
- **`app.config.spec.ts`** resuelve por primera vez el conjunto real de proveedores de
  producción en `TestBed` (`ApplicationRef`, rutas, `HttpClient`): Jest no ejecuta
  `main.ts`, y el único cambio de esta ronda vive ahí.
- `npm audit`: 4 → 3 avisos distintos (`webpack-dev-middleware` desaparece con el CLI
  21.2); la política acepta `braces` y `uuid`, y `sprintf-js` (moderate) queda bajo el
  umbral. `initial` del bundle: 524,81 → 533,18 kB, dentro del presupuesto.
- `@angular/platform-browser-dynamic` sigue en `package.json` sin importarse desde
  la SPA porque `jest-preset-angular` lo declara como dependencia de pares.
