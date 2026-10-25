# ADR 0043 — Llaves de acceso (passkeys / WebAuthn) como segundo factor

**Estado:** aceptada · **Fecha:** 2026-10-25 · **Versión:** 2.153.0

## Contexto

El segundo factor del foro era TOTP (ADR 0021). Resiste el robo de la contraseña, pero no
una página de *phishing* que retransmita el código en tiempo real: quien escribe sus seis
dígitos en el sitio equivocado abre la sesión al atacante. Las cuentas de administración y
del equipo son el objetivo más valioso del foro y la directiva vigente pide la máxima
protección posible contra intrusiones. WebAuthn ata cada firma al **origen** que la pidió
y a un **desafío** de un solo uso, de modo que una página impostora no puede reutilizarla.

Restricciones: sin acceso a Maven Central no se puede incorporar `webauthn4j` ni
BouncyCastle; la política del repositorio es no añadir dependencias; y la SPA tiene una
CSP con Trusted Types (ADR 0041) que no debe aflojarse.

## Decisión

1. **Verificador propio y acotado** en `security/webauthn` (`Cbor`, `CoseKey`,
   `WebAuthnVerifier`): atestación `none` únicamente (no se valida la cadena del
   fabricante: el foro no necesita saber *qué* autenticador es, solo que la clave pública es
   la misma en cada entrada), algoritmos **ES256** y **RS256 (≥ 2048 bits)** con la JCA del
   JDK, decodificador CBOR que rechaza profundidad > 8, flotantes, etiquetas y longitudes
   indefinidas, y comprobación **explícita de que el punto P-256 está en la curva**
   (`KeyFactory` del JDK no lo hace). Se verifica `type`, `challenge`, `origin`,
   `crossOrigin`, `rpIdHash`, bandera UP y el **contador** (un contador que no avanza es una
   clave clonada → rechazo + auditoría `passkey_rejected`).
2. **Segundo factor, no inicio sin contraseña**: la llave se suma al reto actual. Con TOTP o
   al menos una llave, `POST /auth/login` devuelve `totpRequired: true` (compatibilidad) y
   `secondFactor: {totp, passkey}`; el segundo paso es `/login/verify` con el código o
   `/login/passkey/options` + `/login/passkey` con la firma. El `challengeToken` es de un
   solo uso en ambos caminos. Hasta **5 llaves** por cuenta, con etiqueta legible.
3. **Retirar una llave exige la contraseña actual** (`DELETE /auth/passkeys/{id}` con
   `currentPassword`): una sesión robada no puede desarmar el factor. La administración
   conserva su vía de rescate (`DELETE /admin/users/{u}/second-factor`), que ahora retira TOTP
   y llaves a la vez. Altas y bajas se auditan (`passkey_added`, `passkey_removed`) y se
   avisan por correo si hay remitente.
4. **Ámbito configurable sin valores mágicos**: `rpId` se deduce del host de
   `serenity.public-base-url` y los orígenes aceptados del mismo valor; en desarrollo
   `localhost` admite cualquier puerto. `SERENITY_WEBAUTHN_RP_ID` y
   `SERENITY_WEBAUTHN_ORIGINS` permiten un dominio registrable distinto o varios orígenes.
5. **Datos mínimos**: tabla `passkey_credentials` (V57) con id de credencial, clave pública
   COSE, contador, etiqueta, transportes y fechas; se borra en duro con la llave, con la
   cuenta (`PersonalDataEraser`) y con el rescate administrativo. Ningún dato biométrico
   sale del dispositivo: el foro solo guarda una clave pública.
6. **SPA sin sumideros nuevos**: `WebAuthnService` convierte las opciones JSON a
   `BufferSource` (usa `parseCreationOptionsFromJSON`/`toJSON` cuando existen) y traduce los
   errores del navegador (cancelado, duplicado, sin soporte); el bloque «Llaves de acceso»
   de Ajustes y el botón «Usar llave de acceso» del segundo paso solo mueven JSON. La CSP
   no cambia.

## Consecuencias

- Una página de *phishing* que capture usuario, contraseña y código ya no basta contra una
  cuenta que solo tenga llaves; con TOTP y llaves conviven, el código sigue siendo el eslabón
  débil, y la documentación lo dice.
- El verificador no soporta atestaciones ni algoritmos fuera de ES256/RS256; un
  autenticador que solo ofrezca otros (raros) será rechazado al registrarse, no al entrar.
- La verificación en vivo se hizo con el **autenticador virtual de Chromium**
  (`tools/ui-audit/passkeys.mjs`, CDP `WebAuthn`): alta desde Ajustes, entrada con la llave,
  retirada con contraseña. Las pruebas Java usan un autenticador de software (`FakeAuthenticator`)
  para repetición, clonado y origen ajeno.
- **Nota (v2.154.0, B-83)**: la cobertura del segundo paso entre las cuentas con permisos se
  consulta en `GET /api/admin/users/second-factor` (permiso `admin.audit`) y se muestra en
  Acceso y seguridad; cada cuenta del equipo ve en su barra si le falta el segundo paso o si
  solo la protege el código. Los orígenes configurados deben pertenecer a `rpId`; si no, la
  aplicación no arranca (S-53).
- Cuando Maven Central vuelva a estar disponible se podrá contrastar el verificador con
  `webauthn4j` (vectores compartidos) sin tocar la API ni la SPA.
