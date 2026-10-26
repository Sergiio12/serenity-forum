# ADR 0044 — Reautenticación (*step-up*) para las acciones administrativas delicadas

**Estado:** aceptada · **Fecha:** 2026-10-25 · **Versión:** 2.156.0

## Contexto

Una sesión del foro dura 12 horas (30 días con «recordarme»). Durante todo ese tiempo el
token que guarda el navegador basta para cualquier acción que el rol o los permisos
autoricen, incluidas las que deciden quién manda en la comunidad: cambiar el rol de una
cuenta, delegar permisos, eliminar una cuenta, retirar el segundo factor de alguien o
cambiar la configuración del sitio (modo de acceso, registro). Un ordenador del equipo que se
queda abierto, un token copiado de `sessionStorage` por una extensión o un XSS residual
disponen de ese margen entero. El segundo factor (TOTP, llaves) protege el **inicio** de la
sesión, no lo que pasa horas después.

Restricciones: sin dependencias nuevas; la API es la autoridad (la SPA solo acompaña);
compatibilidad con los clientes que ya existen; no revocar las demás sesiones del titular
por el mero hecho de confirmar la identidad.

## Decisión

1. **La prueba de credenciales vive en el propio token**: `iat` es la hora en que la sesión
   demostró una contraseña, un código o una llave por última vez. El foro **no renueva
   tokens en silencio** (nunca lo hizo), así que `iat` solo avanza cuando alguien se
   autentica de verdad. No hace falta tabla nueva ni estado en servidor.
2. **`@StepUp` en el manejador** (`security/StepUp`, ventana de **10 minutos**) y un
   `StepUpInterceptor` que corre **después** de `StaffConsoleInterceptor` y de los permisos:
   si el token es más viejo que la ventana, `403` con `type:
   urn:serenity:problem:step-up-required`. Solo escrituras: ninguna lectura cambia.
   Endpoints marcados: `PUT /moderation/users/{u}/role`, `PUT /admin/users/{u}/permissions`,
   `DELETE /admin/users/{u}`, `DELETE /admin/users/{u}/second-factor`, `PUT /admin/site`.
3. **Reautenticación en el sitio, sin cerrar nada**: `POST /auth/reauth {password}` y la
   pareja `POST /auth/reauth/passkey/options` + `POST /auth/reauth/passkey {credential}`
   devuelven un `AuthResponse` con un token nuevo para **la misma** `tokenVersion` (las
   demás sesiones siguen vivas) y conservan el plazo largo si la sesión era «recordada».
   Contraseña incorrecta → `401` + `login_failed`; todo bajo `LoginRateGuard.checkLogin`
   con la cuenta como clave (no hay oráculo de contraseña sin cuota). Éxito → `step_up` en el
   rastro, con el método (`password` / `passkey`).
4. **La SPA repite la acción**: `stepUpInterceptor` (el último de la cadena) reconoce el
   problema, abre un único diálogo (`StepUpService.prove()` comparte la promesa entre
   peticiones concurrentes), y al confirmar reenvía **la misma petición** con el
   `Authorization` nuevo. Cancelar devuelve a la pantalla su error original. El diálogo ofrece
   la llave de acceso solo si la cuenta tiene alguna y el navegador la soporta. El `401` del
   diálogo no se interpreta como sesión caducada (`api-error.interceptor` lo excluye).

## Alternativas descartadas

- **Pedir la contraseña en cada acción delicada** (como hace el borrado de llaves): más
  ruido para el equipo y, sobre todo, cuerpos de petición distintos por endpoint, lo que rompe
  clientes existentes. La ventana de 10 minutos cubre una tanda de trabajo administrativo con
  una sola confirmación.
- **Tokens de corta vida con refresco automático**: cambia el modelo de sesión de toda la
  aplicación y un refresco silencioso haría de `iat` una prueba vacía.
- **Revocar las demás sesiones al reautenticarse** (subir `tokenVersion`): castiga al titular
  legítimo con varios dispositivos; ya existe `POST /auth/logout-sessions` para cuando se
  quiere eso.

## Consecuencias

- Un token robado de una sesión de más de 10 minutos ya no basta para las cinco acciones que
  cambian la gobernanza del foro: hace falta volver a demostrar la contraseña o la llave.
- Los clientes que no entienden el problema `step-up-required` reciben un `403` claro con el
  detalle traducido; la operación es la misma, solo que exige un token reciente.
- Añadir una acción a la lista es una anotación (`@StepUp`) y una fila en `docs/API.md`;
  cambiar la ventana es una constante. El rastro `step_up` permite auditar quién confirmó la
  identidad y cómo.
- Pruebas: `StepUpFlowTest` (token viejo → `403` y lecturas abiertas; contraseña mala →
  `401`; reautenticación conserva el plazo y la sesión anterior; llave con reto de un solo
  uso), `JwtServiceTest` (claims `iat`/`remembered`), y en la SPA los specs del interceptor,
  del servicio y del diálogo; verificación en vivo con un token firmado con `iat` de hace 20
  minutos contra la consola de administración.

## Ampliación (v2.171.0, S-74)

La alta y la baja de un segundo factor cambian quién puede entrar en la cuenta: una sesión
robada podía inscribir un autenticador que el dueño no tiene (y dejarlo fuera en el siguiente
acceso) o añadir una llave propia. `POST /auth/2fa/setup`, `/2fa/enable`, `/2fa/disable`,
`POST /auth/passkeys/options` y `POST /auth/passkeys` llevan ahora `@StepUp`. `DELETE
/auth/passkeys/{id}`, `change-password` y la baja de cuenta ya exigen la contraseña en cada
llamada, prueba más fuerte que la ventana, y no se duplican. En la SPA no cambia nada: el
interceptor abre el diálogo y repite la petición.
