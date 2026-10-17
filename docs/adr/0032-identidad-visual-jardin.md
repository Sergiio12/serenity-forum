# ADR 0032 — Identidad visual propia («Jardín»): tipografía autohospedada, forma hoja e ilustración

**Estado:** aceptada · **Fecha:** 2026-10-17 · **Versión:** 2.120.0

## Contexto

Tras la ronda de interfaz medida (ADR 0031 / `docs/UI-AUDIT-2026-10.md`) la SPA era
consistente y accesible, pero visualmente intercambiable: fuente del sistema, tarjetas
rectangulares, acentos verdes sobre gris neutro. Un foro de salud mental compite por la
confianza, no por la atención; una identidad reconocible y serena es parte del producto.

Restricciones que no se negocian:

- **Sin dependencias nuevas** (R27) ni recursos de terceros en tiempo de ejecución: la CSP
  de producción es `font-src 'self'`, `img-src 'self' data: blob:`.
- **Accesibilidad** medida: contraste AA en los cuatro temas (`make a11y-check`), objetivos
  ≥ 24 px (`make ui-audit`), `prefers-reduced-motion` y modo calma respetados.
- **Sin cambios de funcionalidad ni de API**; presupuesto de *bundle* vigente
  (`anyComponentStyle` 20/40 kB; inicial sin avisos).

## Decisión

1. **Una metáfora, el jardín**, documentada en `docs/DESIGN.md`. Toda decisión visual nueva
   debe poder explicarse desde ahí.
2. **Tipografía propia autohospedada**: Instrument Sans (interfaz) y Fraunces (titulares,
   marca, cifras, énfasis), ambas **OFL 1.1**, variables, subconjunto latino, cuatro
   ficheros `woff2` (≈ 227 kB en total, 105 kB precargados). Se eligen por licencia
   permisiva, por ser variables (un fichero por estilo) y porque Fraunces tiene eje óptico:
   la misma familia sirve a 2.3 rem en el portal y a 1.1 rem en un nombre de tablero.
3. **Radio «hoja»** asimétrico como forma de la casa (`--radius-leaf`, `--radius-leaf-soft`,
   `--radius-btn`), aplicado a iconos de tablero, avatares, botones, hero, portal y aviso de
   crisis. Los círculos quedan para lo que es redondo (botón-icono, puntos de presencia).
4. **Superficies de papel**: tema claro cálido, tema oscuro verde-gris, grano fijo. Los
   acentos verdes de marca no cambian; `--warm` se ajusta a `#886d03` para seguir AA sobre
   el nuevo papel.
5. **Ilustración propia** (`shared/illustration/`, tres motivos SVG en línea, `aria-hidden`,
   `currentColor`) en el hero, el portal de acceso, los vacíos «aún no hay nada» y el aviso
   de crisis. Los vacíos de error y de permisos conservan su icono.
6. **Movimiento mínimo**: fundido de 180 ms entre rutas (`withViewTransitions`, sin
   transición inicial) y una rama que se mece en el hero. Reduced-motion y modo calma los
   apagan, incluidos los pseudoelementos `::view-transition-*`.

## Alternativas descartadas

- *Google Fonts por CDN*: rompe la CSP, filtra IP de los miembros a un tercero y añade una
  dependencia de red a una comunidad que debe funcionar también sin conexión (PWA).
- *Fuente del sistema con más color*: no da identidad; el color es justamente lo que el
  modo calma retira.
- *Ilustraciones de un paquete externo*: licencias dispares, estilo ajeno, peso. Tres
  motivos propios de 1–2 kB bastan.
- *Transiciones por ruta con `@angular/animations`*: módulo extra y más JS; la View
  Transitions API hace lo mismo con CSS y degrada a nada.

## Consecuencias

- +5 kB de CSS inicial y 105 kB de fuentes precargadas (una vez, en caché del SW); el
  texto nunca espera (`swap`).
- `.a11y-audit.json` sigue siendo la única fuente de pares de contraste: el nuevo papel
  obligó a oscurecer `--warn` un punto.
- `index.html` precarga dos fuentes con `crossorigin`; si alguna vez se sirve la SPA desde
  otro origen que los assets, habrá que revisar la CSP (`font-src`).
- La guía `docs/DESIGN.md` pasa a ser obligatoria para pantallas nuevas (sección 6).
- Pendiente (BACKLOG): la página de miembro (`profile.component.scss`) sigue heredada; una
  versión «hoja» de los iconos PWA/OG; capturas de referencia versionadas.
