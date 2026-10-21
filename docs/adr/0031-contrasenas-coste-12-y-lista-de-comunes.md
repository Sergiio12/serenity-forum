# ADR 0031 — Contraseñas: coste BCrypt 12 con recálculo transparente y lista de contraseñas comunes

**Estado:** aceptada · **Fecha:** 2026-10-14 · **Versión:** 2.119.0

## Contexto

La primera ronda de la auditoría de seguridad (`docs/security/AUDITORIA-2026-10.md`) dejó
las dependencias y el perímetro al día; la segunda miró las credenciales. Dos cosas estaban
«como vienen de fábrica»:

- Los hashes se calculaban con el coste por defecto de Spring Security (BCrypt, 10). Es el
  mínimo que recomienda el OWASP Password Storage Cheat Sheet, no el objetivo: una fuga de
  la tabla de usuarios se ataca con hardware de consumo a decenas de miles de candidatos por
  segundo. Cada punto de coste dobla el trabajo del atacante y el del servidor.
- La política de contraseñas era de **forma** (10–72 caracteres, letra, mayúscula y dígito)
  más la regla de identidad (nada del nombre ni del correo dentro). `Password123`,
  `Qwerty2024!` o `Welcome2026` cumplían la forma y son, literalmente, lo primero que prueba
  cualquier relleno de credenciales.

Un foro de salud mental guarda conversaciones que la gente no contaría en voz alta; que una
cuenta caiga por una contraseña de lista es un daño que no se repara.

## Decisión

1. **Coste 12 por defecto**, configurable con `serenity.security.password-cost`
   (`SERENITY_PASSWORD_COST` en el compose; rango 4..31 validado al arrancar; 4 en las
   pruebas para que la suite no pague 250 ms por cada inicio de sesión). A 12, verificar una
   contraseña cuesta ≈ 250 ms de CPU en el servidor: asumible para un inicio de sesión
   humano y cuatro veces más caro que a 10 para quien tenga la tabla.
2. **Recálculo transparente**: al entrar con éxito, si el hash guardado tiene un coste menor
   que el vigente (`PasswordEncoder.upgradeEncoding`), se vuelve a calcular con el coste
   actual y se guarda, en la misma transacción. Nadie tiene que cambiar su contraseña ni se
   envía correo alguno; subir (o bajar) el coste es un cambio de configuración que alcanza a
   todas las cuentas a medida que su dueño vuelve.
3. El **hash señuelo** de la mitigación de tiempos (la comparación que se hace cuando la
   cuenta no existe, para que «no existe» y «contraseña errónea» tarden lo mismo) se genera
   al arrancar **con el mismo coste**; si no, la diferencia de tiempos volvería a delatar qué
   nombres existen.
4. **Lista de contraseñas comunes** (`src/main/resources/passwords/common.txt`): unión de dos
   listas públicas de las 10 000 más usadas (SecLists, licencia MIT), en minúsculas, de cinco
   caracteres o más, 13 304 entradas, cargada una vez en un `Set` (≈ 1 MB). Se consulta en
   registro, cambio y restablecimiento, después de la regla de forma y de la de identidad, y
   compara también la **raíz** sin dígitos ni símbolos por delante o detrás: `Password2026!`
   es `password` para quien adivina. El mensaje es propio (`TOO_COMMON`, traducido por el
   diccionario del servidor) y dice qué pasa sin revelar la lista.
5. La SPA **no** replica la lista (sería 1 MB más de *bundle* para una comprobación que el
   servidor hace igualmente); muestra el `detail` del 400 junto al campo, como ya hacía con
   la regla de identidad.

## Consecuencias

- Las cuentas existentes siguen entrando con su contraseña; su hash se refuerza solo. La
  tabla puede contener hashes de dos costes durante un tiempo: es lo esperado.
- Un servidor muy justo puede fijar 11; nunca por debajo de 10 en producción. Las pruebas
  usan 4 (`application-test.yml`); el valor 0 significa «el de fábrica» (12).
- Quien tenga hoy una contraseña de la lista no es expulsado: la regla se aplica al
  **establecer** una contraseña, no al entrar (expulsar sin aviso a miembros de una
  comunidad de apoyo sería peor que el riesgo). La campaña de aviso al entrar llegó en
  v2.121.0 (S-16, B-50): `passwordAdvice` en la respuesta de entrada, un aviso amable en la
  SPA, nada que bloquee ni se registre.
- Mantener la lista es un dato, no código: `.guard` la aparta de las reglas de tamaño y de
  secretos; se puede regenerar desde las fuentes citadas en la cabecera del fichero.

## Verificación

`PasswordPolicyTest` (12: forma, identidad, lista y prioridad entre reglas),
`LoginHardeningTest` (`theDecoyHashCarriesTheConfiguredCost`,
`aHashMadeWithALowerCostIsReplacedOnTheNextSignIn`), suite completa 525/525,
`make i18n-check` con la clave nueva en ambos diccionarios.
