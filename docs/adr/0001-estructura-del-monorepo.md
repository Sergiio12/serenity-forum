# ADR 0001 — Estructura del monorepo y nombres de directorio

- **Estado**: aceptada
- **Fecha**: 2026-09-12
- **Decide**: cómo se organizan las aplicaciones y las herramientas dentro del repositorio

## Contexto

El repositorio nació con dos directorios en la raíz, `backend/` y `frontend/`, que
nombraban cada aplicación por su papel en el despliegue. Al añadir software propio que
**no se despliega** (versionado, visor del registro de auditoría, auditor estático)
ese esquema se queda corto: `backend/` y `frontend/` no dicen nada sobre el lenguaje ni
dejan un sitio obvio para herramientas escritas en otros lenguajes.

Además, el repositorio es políglota: Java 21, TypeScript/Angular, Python y Zig. En un
árbol con cuatro lenguajes, quien llega nuevo necesita saber con qué se compila cada
directorio sin abrir un fichero.

## Decisión

```
apps/            aplicaciones desplegables (una carpeta por desplegable)
  api-java/      API REST — Spring Boot 3.5, Java 21
  web-angular/   SPA — Angular 19
tools/           software propio que no se despliega, con sus pruebas
  versioning/    SemVer y CHANGELOG (Python)
  audit-viewer/  visor del registro de auditoría (Python + Tkinter)
  guard/         auditor estático del repositorio (Zig)
scripts/         automatización de build/test/lint/run y suite E2E
docs/            decisiones y contratos (este directorio incluye los ADR)
.github/         CI, plantillas y políticas
```

Reglas asociadas:

1. **Rol primero, lenguaje después.** `api-java`, `web-angular`: al leer el nombre ya se
   sabe qué es y con qué se construye. El sufijo del lenguaje es la convención habitual
   en monorepos políglotas y evita los nombres por herramienta.
2. **Un directorio nuevo entra completo**: código, README, pruebas y su trabajo en la CI
   en el mismo commit. Un directorio sin pruebas no se acepta.
3. **`apps/` es para lo que se despliega; `tools/` para lo que se ejecuta en la máquina
   de quien desarrolla o en la CI.** Un script de un solo uso no crea carpeta: vive en
   `scripts/`.

## Alternativas consideradas

| Alternativa | Por qué no |
| ----------- | ---------- |
| Mantener `backend/` y `frontend/` en la raíz | No hay sitio natural para las herramientas y el nombre no dice el lenguaje en un árbol políglota. |
| `java-cli/` y `angular-cli/` | Nombran por herramienta, envejecen mal y confunden: `angular-cli` es el compilador oficial de Angular (`@angular/cli`) y `java-cli` sugiere un programa de consola donde hay un servicio web. |
| `apps/api` y `apps/web` sin sufijo | Correcto mientras haya un solo lenguaje por rol; deja de serlo en cuanto aparece el segundo (por ejemplo, un `apps/api-go`). |
| `services/` para la API y `web/` para la SPA | Mezcla dos criterios de clasificación (despliegue y presentación) en el mismo nivel del árbol. |

## Consecuencias

- Renombrar toca CI, scripts, README, ADR y rutas de datos (`apps/api-java/data/`), pero
  se hace **una sola vez** y con la herramienta de versionado del propio repositorio
  revisando que no queden referencias cruzadas.
- Los enlaces e instrucciones antiguas (`cd backend`, `frontend/package.json`) quedan
  documentados en el CHANGELOG de la versión donde ocurrió el cambio; el historial no se
  reescribe.
- Si mañana aparecen tres o más desplegables (móvil, BFF, trabajadores en segundo plano),
  `apps/` ya los admite sin reorganizar nada.
