# ADR 0022 — Las dependencias del backend se vigilan con la misma política que las de npm, y la línea de Spring Boot se mueve con ella

**Estado:** aceptada · **Fecha:** 2026-10-10 · **Versión:** 2.106.0

## Contexto

La auditoría de seguridad de 2026-10 (`docs/security/AUDITORIA-2026-10.md`)
encontró el backend en Spring Boot 3.5.4 con doce parches de su línea sin
aplicar y, cruzando los jars con la GitHub Advisory Database, 73 avisos (9
críticos). Mientras tanto la puerta de dependencias (`make deps-check`, job
`npm audit`) estaba verde: solo miraba la SPA. Maven no trae un `audit`;
las alternativas habituales son una dependencia de build nueva (OWASP
dependency-check, con su base de datos de varios cientos de MB) o un servicio
externo (Snyk, Dependabot sobre `main`, con la CI apagada por ADR 0009).

Además, la línea 3.5 de Spring Boot ha cerrado su soporte OSS: 3.5.16
(2026-06-25) es el último parche, y dos avisos de Spring Framework 6.2 solo se
corrigen en 7.x.

## Decisión

1. **Una política, dos ecosistemas.** `.deps-audit.json` sigue siendo el único
   sitio donde se aceptan avisos, con motivo y fecha de revisión. Cada grupo
   declara su `ecosystem` (`npm` o `maven`; sin él vale para ambos). El umbral
   (`fail-at: high`) y la revisión global son comunes.
2. **La fuente de avisos de Maven es la GitHub Advisory Database**, la misma
   que alimenta Dependabot, consultada por su API pública con
   `affects=grupo:artefacto@versión` en lotes. `tools/deps-audit check-maven`
   lee `mvn dependency:list` (o una coordenada por línea), consulta, vuelve a
   cruzar los rangos del aviso con la versión exacta y aplica la política.
   Librería estándar, sin dependencias nuevas (R27), con un token opcional
   (`GITHUB_TOKEN`/`GH_TOKEN`) que la CI ya tiene.
3. **Dónde corre.** Job `Avisos Maven (GitHub Advisory DB)` en `ci.yml`
   (resuelve el pom con Maven); `make deps-check-maven` dentro de
   `deps-check` (Maven si lo hay; si no, el `dependencies.txt` que
   `deps-cache.yml` publica ahora en el paquete offline, y si ese paquete está
   desfasado respecto al pom la comprobación se omite con aviso, porque juzgar
   jars que el pom ya no declara diría cosas falsas).
4. **La línea de Spring Boot se mantiene en su último parche** mientras siga
   en la mayor actual (3.5.16 hoy), y las propiedades del BOM se adelantan
   solo dentro del mismo menor y solo por un aviso con nombre
   (`tomcat.version` 10.1.61, `jackson-bom.version` 2.21.7,
   `postgresql.version` 42.7.14). Cada propiedad lleva su motivo en el pom y
   se retira cuando el BOM la alcance. La versión se toma de lo **anunciado**
   por el proyecto, no del número que cita el aviso: Tomcat etiqueta cada
   candidata y una votación fallida deja un número sin artefacto (10.1.58,
   «not released» en su `changelog.xml`), que Maven Central no tiene; el pom
   lo llevó así en 2.116.0–2.118.0 y solo se vio al compilar con Maven.
5. **Los avisos sin corrección en la línea se aceptan solo si no aplican**,
   con la prueba escrita en el motivo (aquí: ningún renderizado de vistas en
   la API) y con la fecha del salto que los cierra de verdad. El salto a
   Spring Boot 4 es una ronda propia (BACKLOG B-38), con la regla de ADR 0017:
   una mayor por ronda, suite como red.

## Consecuencias

- Un aviso alto o crítico nuevo en cualquier jar del backend pone roja la
  rama, igual que en npm, y la excepción hay que escribirla.
- Los parches de Spring Boot dejan de acumularse en silencio: la puerta los
  reclama por sus avisos.
- Este entorno de desarrollo no alcanza Maven Central: la subida del `parent`
  se verifica en la CI (`mvn build`, `Tests Java`, `PostgreSQL 16`) y el
  paquete offline se regenera con `deps-cache.yml`. Hasta entonces la suite
  local corre contra 3.5.4 y `bootstrap-deps.sh` lo dice.
- La consulta necesita red hacia `api.github.com`; sin red,
  `deps-check-maven` falla con un mensaje claro (no se finge un verde).

## Alternativas descartadas

- **OWASP dependency-check como plugin de Maven.** Dependencia de build nueva,
  base de datos NVD de cientos de MB en cada ejecución (o un espejo), y falsos
  positivos por nombre que habría que silenciar en otro fichero más.
- **Dependabot solo.** Está apuntado a `main`, abre propuestas sobre un punto
  viejo y no bloquea nada con la CI apagada; sirve como aviso, no como
  puerta.
- **Saltar ya a Spring Boot 4.** Cierra los dos avisos de Spring Framework
  6.2, pero es una migración mayor (Framework 7, Security 7, Hibernate 7,
  Jackson 3) que no cabe en una ronda de auditoría ni se puede verificar
  aquí; mezclarla con la subida de parche habría dejado el backend sin
  corregir mientras tanto.
