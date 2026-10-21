# ADR 0023 — Cobertura del backend con JaCoCo: un informe en cada ejecución y un suelo, no un examen

**Estado:** aceptada · **Fecha:** 2026-10-10 · **Versión:** 2.107.0

## Contexto

La SPA publica su cobertura desde 2.60 (Jest, resumen del flujo, artefacto
`cobertura-web`). La API, con 481 pruebas de integración, no publicaba
ninguna: la hoja de ruta lo dejó en «requiere JaCoCo (nueva dependencia de
build), pendiente de decisión» por la regla R27 (sin dependencias nuevas). Sin
cifra, nadie sabe qué parte de la API protegen esas pruebas ni si una ronda
deja un paquete al descubierto; y la auditoría de 2026-10 acaba de recordar
que lo que no se mide no se vigila.

Medición previa, por la vía offline con el agente y la CLI de JaCoCo 0.8.11
sobre la suite completa (2026-10-10): **líneas 90,8 %, instrucciones 90,3 %,
métodos 89,6 %, ramas 74,6 %, clases 97,9 %**. Paquetes más bajos:
`prefix` 60,7 % (28 líneas), `observability` 69,3 %, `notification` 75,3 %.

## Decisión

1. **`jacoco-maven-plugin` entra en el pom** (0.8.15) como excepción
   razonada a R27: es una dependencia de build, no viaja en el jar ni toca al
   usuario. `prepare-agent` se engancha a Surefire; `report` y `check` van en
   la fase `test`, de modo que `mvn test` —lo que la CI ejecuta— deja el informe
   (`target/site/jacoco`: XML, CSV, HTML) y aplica el suelo sin pasos extra.
2. **Un suelo, no un objetivo.** `jacoco.min-lines` 0,85 y
   `jacoco.min-branches` 0,65 a nivel de bundle, unos puntos por debajo de lo
   medido. Se falla si una ronda deja la API bastante peor que hoy; no se
   persigue la cifra ni se exige por clase o paquete (eso fabrica pruebas que
   ejecutan código sin comprobar nada). Si la cobertura sube de forma estable,
   el suelo sube con ella en el pom, con su motivo.
3. **La vía offline mide lo mismo.** `scripts-agent-ai/api-coverage.sh`
   (`make api-coverage`) corre la suite con el agente del paquete offline
   (`deps-cache.yml` publica `org.jacoco.agent-*-runtime.jar` y
   `org.jacoco.cli-*-nodeps.jar` en `tools/`), genera el informe en la misma
   ruta que Maven y aplica el mismo suelo —leído del pom— con
   `.github/scripts/cobertura.py --jacoco`. No forma parte de `make check`
   (repite la suite, ~3 min); es la medida bajo demanda y la que se usa aquí,
   donde no hay Maven Central.
4. **La CI publica la cifra** en el resumen del job `Tests Java` y el informe
   como artefacto `cobertura-api`, igual que la web.

## Consecuencias

- Cada ronda ve qué cubre; una caída grande para la rama.
- Dos versiones de JaCoCo conviven hasta que se regenere el paquete offline
  (0.8.11 en local hoy, 0.8.15 en el pom y en el paquete nuevo): las cifras
  pueden diferir en décimas por mejoras del análisis; el suelo tiene margen.
- El pom con el plugin se compila y ejecuta en la CI (`mvn test`), no en este
  entorno: la red local es la medición offline, que ya pasa el suelo.

## Alternativas descartadas

- **Suelo por paquete o por clase.** Convierte la cobertura en un examen y
  premia la prueba que ejecuta sin afirmar nada.
- **Sin suelo (solo informativa, como la web).** La web no tiene cifra
  estable aún; la API sí (90 %), y una cifra que nadie exige se deja caer.
- **Agente solo en la vía offline, sin plugin.** La CI es la puerta: lo que
  no corre allí no vigila nada.
