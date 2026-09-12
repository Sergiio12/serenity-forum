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
tools/guard/        auditor estático del repositorio (Zig)
scripts/            build/test/lint/run de la API + suite E2E (scripts/e2e/)
docs/               ARCHITECTURE.md, API.md, BUNDLE-AUDIT.md, ROADMAP.md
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

Un solo comando ejecuta todo lo que se puede verificar en local: `make check`.

- API: 100 % de la suite de integración en verde
  (`scripts/api-test.sh`) y Checkstyle Sun checks sin avisos
  (`scripts/api-checkstyle.sh`).
- Web: build de producción **sin warnings**
  (`cd apps/web-angular && npx ng build`), 90+ tests en verde
  (`npm test -- --watch=false`) y ESLint sin errores (`npx ng lint`).
- Herramientas: pruebas de `tools/versioning` y `tools/audit-viewer`
  (`python3 -m unittest`), estilo de Python con Ruff y pruebas del auditor
  (`cd tools/guard && zig build test`).
- Auditoría del repositorio: `tools/guard/zig-out/bin/guard --root .` sin
  hallazgos. Antes de subir nada que añada una excepción, líneas de deuda
  o un literal de credencial, ejecútalo: la política está en `.guard` y se
  lee en el diff.
- E2E: si tocas flujos críticos (portada, registro, login, hilo,
  marcadores, moderación, tema, logout), ejecuta `scripts/e2e` en local
  y adjunta el resultado.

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

## Reportar problemas

Usa las plantillas de issue (bug / propuesta). Para vulnerabilidades de
seguridad, sigue `SECURITY.md` — no abras un issue público.
