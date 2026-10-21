# ADR 0034 — El historial de la fila de miembro no guarda datos personales ni secretos

**Estado:** aceptada · **Fecha:** 2026-10-17 · **Versión:** 2.123.0

## Contexto

ADR 0006 dio a cada entidad una pista de auditoría con Hibernate Envers: una tabla
sombra `_aud` con una fila por revisión y `revinfo` con el actor y el instante. La
consola de administración la usa para una sola pregunta —«quién tocó esta fila y
cuándo»— y `RecordAuditRepository.history` solo lee `rev`, `revtype`, fecha, actor y
nombre de usuario.

Envers, por defecto, copia en cada revisión **todas** las columnas auditadas. En
`ForumUser` eso incluía el hash de la contraseña, el secreto TOTP, el correo, la última
IP, la fecha de nacimiento, la biografía, la ubicación, el género, la firma y la sección
visitada. `PushSubscription` ya excluía su `endpoint` y sus claves; `ForumUser` no. La
tercera pasada de la auditoría de seguridad (S-17) lo encontró consultando `users_aud`
tras una sesión de pruebas: cambiar la contraseña dejaba el hash anterior en la revisión
previa; desactivar el segundo factor dejaba el secreto; la baja de cuenta (ADR 0018)
anulaba la fila viva y escribía una revisión nueva, pero las antiguas conservaban todo; la
retención de 90 días de direcciones (`LoginIpMaintenance`) no alcanzaba a las copias.

## Decisión

1. **Los campos personales y secretos de `ForumUser` quedan fuera del historial**
   (`@NotAudited`): `passwordHash`, `totpSecret`, `email`, `lastIp`, `birthDate`, `bio`,
   `location`, `gender`, `signature`, `lastSection`. Siguen auditados `username`, `role`,
   `banned`/`banReason`, `mutedUntil`/`mutedReason`, `totpEnabled` y las siete columnas
   de ADR 0006: lo que la moderación y la administración necesitan reconstruir.
2. **V55 elimina las diez columnas de `users_aud`**, con los valores que contuvieran.
   Es la única migración destructiva de columnas del proyecto y se anota línea a línea
   para el guardián (`guard:allow destructive-migration`). Se consultó al propietario
   del foro antes de escribirla; eligió eliminar las columnas y no solo vaciarlas.
3. Consecuencia técnica bienvenida: Envers no abre revisión cuando solo cambian campos
   no auditados, así que un inicio de sesión (que actualizaba `lastIp`) ya no deja fila
   en `users_aud`.
4. Regla para el futuro, añadida a la lista de comprobación de cada entidad nueva: un
   campo que no se mostraría en la consola de auditoría no se audita.

## Alternativas descartadas

- *Vaciar las columnas (`UPDATE … SET … = NULL`) y dejarlas*: mismo efecto sobre los
  datos, esquema con diez columnas muertas que invitan a volver a rellenarlas. El
  propietario prefirió eliminarlas.
- *Depurar solo en la baja de cuenta*: se implementó y se probó; con V55 sobra, porque no
  queda dónde depurar. Se retiró para no mantener SQL sin objeto.
- *Cifrar las columnas del historial*: coste y clave que gestionar para un dato que nadie
  lee. Minimizar es más barato y más seguro que proteger.

## Consecuencias

- `users_aud` pasa de 29 a 19 columnas; ninguna lectura cambia (la consola nunca las
  pidió). `docs/SCHEMA.md` y el lector de `tools/schema-map` (que aprende `DROP COLUMN`)
  se actualizan; `make postgres-migrate` verifica el catálogo real de PostgreSQL.
- Prueba `UserRevisionPrivacyFlowTest`: tras alta, perfil completo y cambio de contraseña,
  ninguna revisión lleva los diez campos; la tabla no tiene esas columnas; la baja de
  cuenta conserva la cronología.
- Quien restaure una copia de seguridad anterior a V55 vuelve a tener esos datos en
  `users_aud` hasta que Flyway aplique la migración en el siguiente arranque.
