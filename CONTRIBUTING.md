# Contribuir a Serenity Forum

Gracias por tu interés. Este documento resume cómo trabajar dentro del
proyecto sin fricción: qué ramas usar, cómo se versiona y qué se espera de
cada cambio.

## Cómo está montado el repositorio

```
apps/api-java/      API REST (Spring Boot 3.5, Java 21, H2 + Flyway)
apps/web-angular/   SPA (Angular 19 standalone, signals, SCSS propio)
tools/versioning/   versionado SemVer y CHANGELOG (Python)
tools/audit-viewer/ visor del registro de auditoría (Python + Tkinter)
tools/deps-audit/   política de dependencias sobre `npm audit` (Python)
tools/guard/        auditor estático del repositorio (Zig)
scripts/            build/test/lint/run de la API + suite E2E (scripts/e2e/)
docs/               ARCHITECTURE.md, API.md, BUNDLE-AUDIT.md, ROADMAP.md y adr/
.github/            CI, plantillas de issues y PR, políticas
```

Los nombres de directorio dicen el **rol y el lenguaje** de cada aplicación
(`api-java`, `web-angular`), nunca la herramienta que la compila. Ver
«Estructura del repositorio y nombres de directorio» en
`docs/ARCHITECTURE.md` antes de proponer renombrados o directorios nuevos.

## Flujo de trabajo

1. Partir siempre de la rama de trabajo vigente (nunca commitear sobre
   `main` directamente).
2. Un cambio amplio y coherente por commit: código + tests + README +
   CHANGELOG en el mismo commit, con mensaje detallado en estilo
   profesional (qué, por qué y verificación realizada).
3. Antes de persistir cualquier cambio de interfaz: verificarlo en un
   navegador real y guardar la captura de evidencia. Nada se sube sin
   verificación visual.
4. Cada push lleva una versión SemVer nueva (`apps/web-angular/package.json`,
   `apps/api-java/pom.xml`, `package-lock.json`) y entrada de CHANGELOG
   correspondiente.

## Calidad exigida (lo comprueba la CI)

Cada verificación es un **estado** que GitHub publica sobre el commit, en
cualquier rama y en cada pull request. La rama se pone verde cuando pasan todos:

| Estado | Qué comprueba | En local |
| ------ | ------------- | -------- |
| `mvn build` | Compila la API (Checkstyle incluido, en la fase `validate`) | `make api-build` |
| `Tests Java (JUnit + MockMvc)` | Suite de integración de la API sobre H2 | `make api-test` |
| `Tests Web (Jest)` | Suite de la SPA | `make web-test` |
| `Build web (Angular)` | Build de producción, sin warnings | `make web-build` |
| `Lint web (ESLint)` | Estilo de TypeScript y de las plantillas | `make web-lint` |
| `npm audit` | Política de dependencias (`.deps-audit.json`) | `make deps-check` |
| `Herramientas (Python y Zig)` | Pruebas, Ruff, auditoría estática y versión coherente | `make tools-test tools-lint audit version-check` |
| `E2E navegable (Puppeteer)` | Flujos críticos en un navegador real | `make check-all` |
| `Resumen de la verificación` | Resume todos los anteriores | — |

El porqué de este reparto está en
[`docs/adr/0004`](docs/adr/0004-estados-de-ci.md).

Antes de subir nada, `make check` ejecuta de una vez todo lo que la CI
comprueba sin navegador (API, web, dependencias, herramientas y auditoría); con
una API y una SPA arrancadas en dos terminales, `make check-all` añade la suite
E2E. Lo que se espera de cada capa:

- **API**: la suite de integración completa en verde y Checkstyle Sun checks sin
  avisos. Una prueba nueva se escribe para que no dependa del orden en que se
  ejecute: la CI la ejecuta sola y contra una base de datos recién creada.
- **Web**: build de producción **sin warnings**, tests en verde y ESLint sin
  errores.
- **Herramientas**: pruebas de `tools/versioning`, `tools/audit-viewer` y
  `tools/deps-audit` (`python3 -m unittest`), Ruff limpio, auditoría del
  repositorio sin hallazgos (`make audit`) y la versión coherente en los cinco
  sitios (`make version-check`).
- **Dependencias**: `make deps-check` aplica la política; ver la sección
  siguiente antes de añadir o actualizar una dependencia.

## Reglas del proyecto

- **Dependencias mínimas**: cualquier dependencia nueva necesita
  justificación de seguridad o escalabilidad. Lo que cabe en 30 líneas
  propias, se escribe (ver R27 en `docs/ARCHITECTURE.md`).
- **Sin emojis** en la interfaz: los iconos son SVG del componente
  `app-icon`.
- **Seguridad del personal inviolable**: las acciones de moderación nunca
  se ocultan solo en frontend; el backend es la autoridad.
- **Diálogos anchos y accesibles**: todo modal nuevo debe cerrarse con
  Escape y revisarse en `onEscape()` del hilo cuando aplique.
- Mensajería informativa solo para cambios no visibles sin refresco;
  nada de toasts para acciones triviales.

## Entorno local en 6 comandos

```bash
bash scripts/bootstrap-deps.sh            # bundle offline de la API (solo si no hay Maven Central)
bash scripts/bootstrap-tools.sh           # Python (versionado/visor) y Zig (auditor)
cd apps/web-angular && npm ci             # SPA
JAVA_HOME=$HOME/tools/jdk21 scripts/api-build.sh
scripts/api-run.sh 8080                   # terminal 1
cd apps/web-angular && npm start          # terminal 2 → http://localhost:4200
```

Y para trabajar en las herramientas: `make tools-test` (pruebas), `make audit`
(auditoría del repositorio) y `make help` para ver todos los objetivos.

## Dependencias y avisos de seguridad

`npm audit` informa, pero quien decide si un aviso bloquea es
[`.deps-audit.json`](.deps-audit.json), que aplica
[`tools/deps-audit`](tools/deps-audit/README.md). Dos cosas que se esperan de
cualquier cambio que añada o suba una dependencia:

1. **Se acepta un aviso concreto, nunca un paquete**: el identificador
   (`GHSA-…`), con su motivo y su fecha de revisión, en el mismo commit del
   cambio que lo justifica.
2. **La fecha se cumple**: cuando vence, la CI se pone roja aunque no haya nada
   nuevo. Es el recordatorio de que la excepción era temporal; se renueva
   discutiéndola, no cambiando la fecha sin más.

Un aviso nuevo por encima del umbral (`fail-at` en la política) se arregla
actualizando la dependencia; si el arreglo exige un salto de versión mayor, se
acepta con fecha y con la migración apuntada en la hoja de ruta.

## Exigir los estados (protección de ramas)

Los estados se configuran en GitHub, no en el repositorio (aunque el nombre de
cada uno está en `.github/workflows/ci.yml`). Quien administre el proyecto puede
hacerlo desde **Settings → Rules → Rulesets** (o **Branches**) marcando como
obligatorios, para `desarrollo` y `main`, al menos `Resumen de la verificación`
—o los ocho estados, si se quiere además saber cuál falló— y prohibiendo el
push directo.

Por API, con un token con permisos de administración:

```bash
gh api -X PUT repos/Sergiio12/serenity-forum/branches/desarrollo/protection \
  -f required_status_checks[strict]=true \
  -f required_status_checks[contexts][]=Resumen de la verificación \
  -F enforce_admins=false \
  -F required_pull_request_reviews=null \
  -F restrictions=null
```

## Reportar problemas

Usa las plantillas de issue (bug / propuesta). Para vulnerabilidades de
seguridad, sigue `SECURITY.md` — no abras un issue público.
