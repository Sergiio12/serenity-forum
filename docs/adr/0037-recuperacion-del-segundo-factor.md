# ADR 0037 — Recuperación del segundo factor: sin códigos de respaldo, con una persona delante

**Estado:** aceptada · **Fecha:** 2026-10-19 · **Versión:** 2.131.0

## Contexto

La verificación en dos pasos (TOTP) se activa y desactiva desde Ajustes con el código
vigente; el restablecimiento de contraseña por correo (ADR 0036) **no** la toca a
propósito —un enlace que la saltara convertiría el buzón en credencial completa—. Hasta
esta versión no existía ninguna otra salida: quien perdía el móvil con la app perdía la
cuenta para siempre, y nada en la interfaz lo advertía. En una comunidad de apoyo eso no
es un detalle técnico: es perder el sitio donde una persona se sostiene.

La página de ayuda, el login y Ajustes decían además «escribe al equipo» sin que
existiera ningún canal para quien no puede entrar.

## Decisión

1. **Sin códigos de respaldo.** Son un segundo secreto que la mayoría no guarda, y en
   este foro serían una lista más que filtrar, imprimir y perder. La única copia que
   ofrecemos es la clave TOTP en el momento de configurarla, con botón de copiar, enlace
   `otpauth://` para abrirla en la app y un aviso explícito: guárdala, es la forma de
   volver a configurarla sin pedir ayuda.
2. **La vuelta pasa por una administradora.** `DELETE /api/admin/users/{username}/second-factor`
   (`SecondFactorRecoveryService`): solo ADMIN, nunca sobre una misma, `400` si la
   cuenta no tiene el factor activo o está eliminada. Desactiva el TOTP, borra el
   secreto y **sube `tokenVersion`**: toda sesión que hubiera muere y la persona entra de
   nuevo solo con su contraseña (que sigue siendo necesaria: el restablecimiento no
   abre ninguna puerta por sí mismo).
3. **La comprobación de identidad es humana y previa**, y el software lo recuerda: el
   diálogo de la consola lo dice antes del botón. El canal recomendado es escribir
   **desde la dirección con la que se registró** a la dirección de contacto del equipo;
   coincidir con el correo de la cuenta es la prueba más barata y más honesta que tenemos
   (el foro no guarda nada más con lo que preguntar, ADR 0033/0034).
4. **Tres rastros**, para que un restablecimiento que nadie pidió no pase inadvertido:
   notificación `SECURITY` a la persona (nunca silenciable por preferencias; abre
   Ajustes › Cuenta), correo de aviso cuando hay remitente, y `totp_reset` en la
   auditoría con el nombre de la administradora más `RESET_SECOND_FACTOR` en el historial
   de moderación del miembro.
5. **Dirección de contacto pública.** `contactEmail` en la configuración del sitio
   (`PUT /api/admin/site`, validada como correo, opcional) y publicada en `GET /api/site`;
   la página de ayuda la muestra en la tarjeta «Acceso a tu cuenta», que explica qué
   hacer sin contraseña y sin app. Sin dirección configurada, la tarjeta lo dice en vez de
   prometer un canal que no existe.

## Alternativas descartadas

- **Códigos de respaldo de un solo uso**: estándar en servicios grandes, pero exige
  otra tabla, otra interfaz y una disciplina de guardado que no podemos suponer; y no
  elimina el caso «perdí todo», que es el que importa aquí.
- **Desactivar el TOTP desde el enlace de restablecimiento de contraseña**: el correo
  pasaría a valer por los dos factores.
- **Permitir el restablecimiento a STAFF**: una moderadora engañada por ingeniería social
  bastaría para abrir la mitad de la cerradura de cualquier cuenta; se queda en ADMIN,
  con auditoría nominal.

## Consecuencias

- Nadie queda fuera para siempre por perder un móvil; el coste es una conversación con
  el equipo y una comprobación que el software no puede hacer por él.
- `SecondFactorRecoveryTest` recorre el circuito (204, sesión antigua muerta, login solo
  con contraseña, campana, correo, auditoría, 400 al repetir; 403 a STAFF y al miembro;
  400 sobre una misma) y `SiteContactEmailTest` la dirección de contacto;
  `StaffPerimeterTest` cubre la ruta nueva por vivir bajo `/api/admin/**`.
