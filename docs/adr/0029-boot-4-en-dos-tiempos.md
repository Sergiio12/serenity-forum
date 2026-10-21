# ADR 0029 — Spring Boot 4 en dos tiempos: puerta de compatibilidad ahora, salto solo con dependencias verificables

**Estado:** aceptada (fase 0 aplicada; fase 1 pendiente de precondición) · **Fecha:** 2026-10-14 · **Versión:** 2.116.0

## Contexto

La línea Spring Boot 3.5 cerró su soporte OSS en junio de 2026 y dos avisos críticos de
Spring MVC (CVE-2026-47884, CVE-2026-47890) solo se corrigen en Framework 7 (B-38). Hoy no
aplican al foro (no usa vistas ni fragmentos SSE), pero el siguiente puede aplicar: el salto
a Boot 4 (Framework 7, Security 7, Hibernate 7, Jackson 3, Servlet 6.1) es la única vía
de parches a medio plazo.

El salto exige compilar y pasar la suite contra ~110 JAR nuevos. En el entorno del agente
Maven Central no es alcanzable; la API se compila contra el paquete offline de
`ci/deps-cache`, que regenera un *workflow* parado por facturación (ADR 0009) y que hoy
contiene Boot 3.5.4 (ni el 3.5.16 del pom está compilado aquí). Existen `.m2` ajenos en
GitHub con Boot 4.1.1, pero sin suma de verificación contrastable.

Las reglas del proyecto: nada se declara hecho sin que funcione; prioridad seguridad >
integridad > …; sin *big-bang*.

## Decisión

1. **No se migra a ciegas.** Editar pom e imports sin poder compilar ni ejecutar las 516
   pruebas sería trabajo falso. Tampoco se montan JAR del *framework* de procedencia no
   verificable: para la plataforma de un foro de salud mental la cadena de suministro es
   parte de la seguridad.
2. **Fase 0, ahora, verificable:** un inventario medido de lo que cambia
   (`docs/BOOT4-MIGRACION.md`) y una puerta barata, `make boot4-readiness`
   (`scripts-agent-ai/boot4-readiness.sh`, en `make check` y en la CI), que falla si vuelve a
   entrar un patrón ya retirado en 4.x y con sustituto en 3.5 (`@MockBean`,
   `javax.annotation`, DSL de seguridad sin lambdas, `AntPathRequestMatcher`, beans
   `HttpMessageConverter`, `HttpHeaders` como `MultiValueMap`, `spring.jackson.*`,
   `@SpringBootTest` con MockMvc sin `@AutoConfigureMockMvc`, `@Mock` sin
   `MockitoExtension`, `spring-security-test`). Hoy: cero hallazgos. Se retira
   `spring-security-test` del pom (ningún test lo usaba; suite 516/516 sin el JAR).
3. **Fase 1, con precondición explícita:** el salto se hace en una rama propia cuando exista
   un paquete de dependencias 4.x verificable (Actions reactivado y `deps-cache.yml`
   lanzado con el pom en 4.x, o un entorno con Maven Central), siguiendo el guion de
   `docs/BOOT4-MIGRACION.md` (pom directo a los *starters* nuevos, sin `starter-classic`;
   `sed` de Jackson; Hibernate 7 en `SearchIndexListener`; H2 + PostgreSQL + humo real;
   CHANGELOG mayor). El disparador para priorizarla es un aviso de seguridad que solo se
   corrija en 7.x, o la disponibilidad del paquete, lo que llegue antes.

## Consecuencias

- El salto queda **preparado y acotado**: el inventario dice que el código casi no tiene
  deuda frente a 4.x (0 patrones bloqueantes; 8 ficheros de `main` con imports de Jackson 2,
  2 con SPI de Hibernate, 3 con paquetes de Boot que se mueven) y la puerta impide que la
  deuda crezca mientras se espera.
- La espera tiene un coste conocido: sin parches OSS en 3.5. Lo mitigan S-01 (Tomcat,
  Jackson, pgjdbc fijados por encima de los avisos) y `deps-check-maven` en cada `check`.
- Depende del propietario: reactivar la facturación de Actions o facilitar un entorno con
  red. Esta ADR lo deja escrito para que la decisión no se diluya en «pendiente».
