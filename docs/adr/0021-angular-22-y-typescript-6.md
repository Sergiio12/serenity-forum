# ADR 0021 — Angular 22 con TypeScript 6: el salto que faltaba, con dos cambios de semántica a la vista

**Estado:** aceptada · **Fecha:** 2026-10-10 · **Versión:** 2.105.0

## Contexto

ADR 0017 fijó la regla: un salto mayor de Angular por ronda, con la suite como
red, y dejó la SPA en 21.2 (LTS). El registro ofrece ya 22.2 («latest»), y 22
trae dos cosas que no son solo números de versión:

- **Exige TypeScript 6.0** (`@angular/compiler-cli` 22 pide `>=6.0 <6.1`). Es un
  salto mayor del compilador, no un parche.
- **Cambia la semántica de `?.` en las plantillas**: hasta 21, `a?.b` con `a`
  nulo valía `null`; desde 22 vale `undefined`, como en JavaScript. La migración
  oficial envuelve cada uso «sensible a nulo» en `$safeNavigationMigration(…)`
  para conservar el `null` antiguo, y añade al `tsconfig` la supresión de dos
  diagnósticos extendidos.

Además, `HttpClient` pasa a usar `fetch` por defecto; la migración añade
`withXhr()` para no cambiar el transporte sin querer.

## Decisión

1. **Subir a Angular 22.2.2, CLI 22.2.2, TypeScript 6.0.3 y `angular-eslint` 22.5**
   en una ronda (`ng update @angular/core@22 @angular/cli@22 angular-eslint@22`).
   `jest-preset-angular` 16.2 admite Angular `<23`, Jest 30 y jsdom se quedan.
2. **No conservar el `null` antiguo con envoltorios.** La migración marcó diez
   sitios en seis plantillas; en todos el receptor admite `undefined`
   (`[avatarUrl]` es `string | null | undefined`, `routerLink`/`queryParams`
   dentro de bloques donde el valor existe). Se dejan los `?.` limpios y no se
   suprimen los diagnósticos: si algún día una plantilla distingue `null` de
   `undefined`, el build de producción, que falla con el primer aviso, lo dirá.
3. **Seguir en XHR a propósito** (`withXhr()` con su comentario en
   `app.config.ts`): es el transporte verificado por la suite y el smoke; pasar
   a `fetch` es una decisión aparte, con su propia ronda, igual que zoneless.
4. La política de dependencias pierde el aviso de `uuid` (se fue con el CLI 22)
   y conserva el de `braces` (herramienta de compilación, no se despliega).

## Alternativas descartadas

- **Esperar a que 22 sea LTS.** La regla de ADR 0017 es ir a una mayor por ronda
  mientras la suite esté verde; esperar solo acumula distancia, y 21 deja de
  recibir correcciones en mayo de 2027.
- **Aceptar la migración tal cual (`$safeNavigationMigration` + supresiones).**
  Deja en las plantillas una función que no existe en tiempo de ejecución y
  esconde dos diagnósticos útiles para conservar un `null` que nadie consumía.
- **Cambiar a `fetch` de paso.** Dos cambios de comportamiento en una ronda es
  justo lo que la regla evita.

## Consecuencias

- `package.json`: Angular 22.2.2, CLI/devkit 22.2.2, TypeScript 6.0.3,
  `angular-eslint` 22.5.0; `rxjs`, `zone.js` 0.15, Jest 30, `jest-preset-angular`
  16.2 sin cambios. Node 22.22+ (lo que el CLI 22 exige; la CI usa Node 22).
- Verificado: `tsc` con TypeScript 6 limpio, Jest 685/685, `ng lint` limpio,
  build de producción sin avisos (inicial 551,6 kB brutos / 144,2 kB transferidos
  en 9 ficheros frente a 534,0 / 145,4 en 28: el empaquetador agrupa distinto;
  el presupuesto de 800 kB sigue lejos), a11y-check, deps-check.
- Lo que queda, en el ROADMAP y como decisiones propias: zoneless y `fetch`.
