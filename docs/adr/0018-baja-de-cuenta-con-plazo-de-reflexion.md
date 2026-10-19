# ADR 0018 — Baja de cuenta pedida por la propia persona, con plazo de reflexión

**Estado:** aceptada · **Fecha:** 2026-10-09 · **Versión:** 2.102.0

## Contexto

Hasta ahora solo la administración podía eliminar una cuenta (`DELETE /admin/users/{u}`,
V15). Quien quería irse tenía que pedirlo a mano a alguien del equipo, y la exportación
de datos propios (ADR 0013) quedaba coja sin su pareja natural: el derecho a borrar.
Además, la tumba administrativa conservaba cosas que ya nadie podía leer y que son
exactamente lo que menos debería sobrevivir a una cuenta en un foro de salud mental:
el diario de ánimo (con su historial Envers), las suscripciones Web Push, los marcadores,
los seguimientos y el avatar.

Un foro así tiene además una particularidad: la decisión de borrarlo todo se toma a
veces en la peor noche. Un botón que lo ejecute en el acto convierte un mal momento en
una pérdida irreversible.

## Decisión

1. **Pedir no es irse.** `POST /members/me/deletion` anota `users.deletion_requested_at`
   (V49) y nada más: la cuenta sigue funcionando con normalidad durante **14 días**,
   `SelfDto.deletionScheduledFor` lleva la fecha, Ajustes la muestra con un botón
   «Cancelar la baja y quedarme» (`DELETE /members/me/deletion`), y solo la tarea
   nocturna (04:45) aplica la baja cuando el plazo se ha cumplido. Ni iniciar sesión ni
   escribir cancelan la petición: cancelar es un acto explícito, igual que pedirla.
2. **Pedirlo exige probar que eres tú.** Contraseña actual y, si la cuenta usa segundo
   factor, su código. El intento cuenta contra el mismo muro que el login de esa IP y
   esa cuenta (`LoginRateGuard.checkLogin`), de modo que una sesión abierta en un
   dispositivo ajeno no sirve ni para borrar la cuenta ni para adivinar la contraseña.
3. **Un solo camino de salida.** `AccountErasureService.erase` es lo que ejecuta tanto la
   baja administrativa como la propia: tumba V15 (nombre reservado, sin login, perfil
   404, mensajes conservados bajo el nombre de usuario), limpieza de bio, ubicación,
   firma, fecha de nacimiento, género, última IP y segundo factor, borrado de señales
   de apoyo (ya existía) y, nuevo, `PersonalDataEraser`: diario de ánimo **con su
   historial** (`mood_entries_aud`), suscripciones push, marcadores, vigilancias de
   hilos y etiquetas y seguimientos en ambos sentidos, con SQL nativo porque esas tablas
   llevan banderas `deleted` o historia que un borrado JPQL respetaría o dejaría atrás.
   El fichero del avatar se elimina antes de la tumba (su búsqueda solo ve cuentas vivas).
4. **Lo que se queda, y por qué.** Los mensajes en hilos, muros y conversaciones son parte
   de las conversaciones de otras personas y permanecen con el nombre de usuario (la
   decisión de V15; quien quiera puede borrarlos antes con las reglas de borrado de
   contenido). El correo se conserva en la tumba, como hasta ahora, para que la misma
   dirección no vuelva a registrarse por error y para poder atender una reclamación;
   no se muestra ni se usa. El diario de moderación sobre la cuenta se conserva.
5. **Las cuentas del equipo no se van solas.** `403`: otra persona administradora tiene
   que retirarlas del equipo primero, para que un foro no pierda a su última
   administradora por accidente. Es la misma regla de la baja administrativa.
6. **La interfaz dice la verdad y acompaña.** El bloque de Ajustes › Privacidad enumera
   qué se borra y qué permanece, recuerda «Mis datos» para descargar antes, enlaza la
   página de ayuda sin presuponer nada («si te vas porque lo estás pasando mal…») y deja
   claro que la decisión es de la persona.
7. **Rastro.** `account_deletion_requested`, `account_deletion_cancelled`,
   `record_deleted` y `personal_data_erased` (con recuentos por tabla) en `audit_log`;
   entrada `DELETE_ACCOUNT` en el diario de moderación firmada por quien lo ordenó: la
   administración, o la propia persona.

## Alternativas descartadas

- **Borrado inmediato.** Es lo que la mayoría de servicios hacen y lo que aquí sería un
  error: irreversible en el momento en que menos conviene decidir.
- **Cancelar la baja al iniciar sesión.** Más «mágico», menos previsible: alguien que
  entra solo a descargar sus datos no espera que eso anule su decisión.
- **Anonimizar los mensajes («usuario eliminado»).** Cambiaría la decisión de V15 y
  dejaría los hilos llenos de respuestas a nadie; es una decisión de producto aparte,
  que se puede tomar más adelante sin tocar nada de lo aquí descrito.
- **Borrar también el correo.** Permitiría volver a registrarse con la misma dirección
  mientras el nombre sigue reservado y dificultaría atender reclamaciones. Se deja
  como está, anotado como decisión pendiente de revisión legal.

## Consecuencias

- La baja administrativa borra ahora también diario de ánimo, push, marcadores,
  seguimientos y avatar: más coherente con el derecho al olvido, sin cambio de API.
- Pruebas: `SelfServiceDeletionFlowTest` (contraseña obligatoria, fecha a 14 días,
  cuenta en uso mientras tanto, tarea que no actúa antes de plazo, cancelación,
  borrado completo con recuento por tabla y `_aud` incluido, equipo rechazado) y
  `AccountDeletionFlowTest` sin cambios; `account-deletion.component.spec` (+4) en la SPA.
- Si algún día se añade correo saliente, la petición y la víspera de la baja son dos
  avisos obvios que enviar; la fecha ya está en `SelfDto`.

## Segunda ronda (2.104.0): más filas que se van con la cuenta

La revisión cruzada con la exportación (ADR 0013, segunda ronda) añadió a
`PersonalDataEraser`: `user_login_ips` (las direcciones de acceso, que la retención
de 90 días habría dejado vivas bajo el nombre reservado), `notifications` con
`notifications_aud`, `user_ignores` en ambos sentidos, `user_trophies` y
`forum_visits`. Votos, reacciones y «gracias» permanecen, por la misma razón que
los mensajes. El rastro `personal_data_erased` recoge los nuevos recuentos.

## Tercera ronda (2.136.2, S-38): nada vuelve a sonar para la lápida

La decimosexta pasada de seguridad repasó tabla por tabla lo que quedaba de una
persona tras el borrado. Tres cosas no cuadraban con «la bandeja se va con la cuenta»:

- `NotificationService.notify` no miraba si el destinatario estaba borrado: una
  respuesta en un hilo antiguo, un «me gusta» o un mensaje en una conversación ya
  abierta volvían a llenar la bandeja de la lápida, con extractos de mensajes privados
  incluidos, y lo empujaban en vivo a cualquier pestaña aún abierta bajo ese nombre.
  Ahora `notify` descarta a los destinatarios borrados, y `AccountErasureService` cierra
  el canal en vivo con `SessionRevoker.revokeAll` (el mismo camino que el cambio de
  contraseña, S-37).
- `user_settings` (políticas de privacidad, idioma, cumpleaños visible) y
  `user_permissions` (concesiones delegadas, ADR 0033) sobrevivían a la cuenta. Ninguna
  es conversación de nadie: `PersonalDataEraser` las borra y el rastro
  `personal_data_erased` suma «preferencias» y «permisos delegados».
- `last_section` («viendo X») se limpia con el resto de la presencia.

`conversation_participants` se queda: es lo que permite a la otra parte seguir viendo
con quién hablaba. La otra parte puede seguir escribiendo en la conversación antigua;
simplemente ya no suena para nadie.
