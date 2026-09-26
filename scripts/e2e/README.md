# Suite E2E del foro Serenity

Pruebas de extremo a extremo con [Puppeteer](https://pptr.dev) contra un
entorno **real** en marcha: recorren la portada, el registro, el login, un
hilo con encuesta, los marcadores, los diálogos del hilo, el centro de
moderación, el tema y el cierre de sesión. En cada paso que falla se guarda
un pantallazo en `artifacts/` con el nombre del paso.

## Requisitos

1. Backend Spring Boot en `:8080` (desde la raíz:
   `scripts-agent-ai/api-build.sh && scripts-agent-ai/api-run.sh 8080`).
2. Frontend Angular en `:4200` (desde `apps/web-angular/`: `npm start`).
3. Node 20+.

## Ejecución

```bash
cd scripts/e2e
npm install
npm test
```

La primera ejecución descarga Chromium para Puppeteer (~150 MB). Si ya
tienes un Chrome o Chromium instalado puedes evitar la descarga:

```bash
E2E_EXEC=/usr/bin/chromium npm test
```

## Variables de entorno

| Variable    | Por defecto              | Uso                                          |
|-------------|--------------------------|----------------------------------------------|
| `E2E_BASE`  | `http://localhost:4200`  | URL del frontend                             |
| `E2E_ADMIN` | `admin`                  | cuenta staff para moderación y prefijos      |
| `E2E_PASS`  | `Serenidad2026`          | contraseña de esa cuenta                     |
| `E2E_EXEC`  | —                        | ruta a un Chromium ya instalado              |

## Qué cubre

| Paso | Comprueba |
|------|-----------|
| Portada | banner de bienvenida, árbol de grupos y foros |
| Registro | alta de una cuenta única (`e2e_…`) con sesión inmediata |
| Login | sesión válida en `sessionStorage` |
| Hilo con encuesta | mensajes, 4 opciones de encuesta, editor y franja staff |
| Marcadores | guardar un hilo, aparece en `/marcadores`; quitarlo, vacía |
| Escape | «Prefijo y etiquetas» se cierra con Escape |
| Moderación | pestañas y tabla/vacío de denuncias |
| Tema | `data-theme` conmuta claro/oscuro |
| Cierre de sesión | `sessionStorage` queda limpio |

El registro crea una cuenta nueva en cada ejecución (nombre con marca de
tiempo), por lo que la suite es reejecutable sin datos previos. Si el foro
está en modo privado (con invitación) el paso de registro se omite con un
aviso en lugar de fallar.
