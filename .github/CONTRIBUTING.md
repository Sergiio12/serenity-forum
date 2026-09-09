# Contribuir a Serenity Forum

Gracias por tu interés. Este documento resume cómo trabajar dentro del
proyecto sin fricción: qué ramas usar, cómo se versiona y qué se espera de
cada cambio.

## Cómo está montado el repositorio

```
backend/    API REST (Spring Boot 3.5, Java 21, H2 + Flyway)
frontend/   SPA (Angular 19 standalone, signals, SCSS propio)
scripts/    build/test/lint/run del backend + suite E2E (scripts/e2e/)
docs/       ARCHITECTURE.md, API.md, BUNDLE-AUDIT.md, ROADMAP.md
.github/    CI, plantillas de issues y PR, políticas
```

Los nombres de directorio describen el **rol** de cada app, no la
herramienta. Ver «Convenciones de directorios» en `docs/ARCHITECTURE.md`
antes de proponer renombrados.

## Flujo de trabajo

1. Partir siempre de la rama de trabajo vigente (nunca commitear sobre
   `main` directamente).
2. Un cambio amplio y coherente por commit: código + tests + README +
   CHANGELOG en el mismo commit, con mensaje detallado en estilo
   profesional (qué, por qué y verificación realizada).
3. Antes de persistir cualquier cambio de interfaz: verificarlo en un
   navegador real y guardar la captura de evidencia. Nada se sube sin
   verificación visual.
4. Cada push lleva una versión SemVer nueva (`frontend/package.json`,
   `backend/pom.xml`, `package-lock.json`) y entrada de CHANGELOG
   correspondiente.

## Calidad exigida (lo comprueba la CI)

- Backend: 100 % de la suite de integración en verde
  (`scripts/test-backend.sh`) y Checkstyle Sun checks sin avisos
  (`scripts/checkstyle-backend.sh`).
- Frontend: build de producción **sin warnings**
  (`cd frontend && npx ng build`), 73+ tests en verde
  (`npm test -- --watch=false`) y ESLint sin errores (`npx ng lint`).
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

## Entorno local en 5 comandos

```bash
bash scripts/bootstrap-deps.sh          # solo si no hay Maven Central
cd frontend && npm ci
JAVA_HOME=$HOME/tools/jdk21 scripts/build-backend.sh
scripts/run-backend.sh 8080             # terminal 1
cd frontend && npm start                # terminal 2 → http://localhost:4200
```

## Reportar problemas

Usa las plantillas de issue (bug / propuesta). Para vulnerabilidades de
seguridad, sigue `SECURITY.md` — no abras un issue público.
