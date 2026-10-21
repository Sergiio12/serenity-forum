# ADR 0033 — La fecha de nacimiento completa no sale del servidor: día-mes, edad y un interruptor

**Estado:** aceptada · **Fecha:** 2026-10-17 · **Versión:** 2.122.0

## Contexto

La fecha de nacimiento es opcional y existe por tres motivos legítimos: la política de edad
mínima (ADR 0019, 16 años), la edad en el perfil y el widget de cumpleaños de la portada.
Hasta ahora `GET /api/members/{username}` y `GET /api/members/birthdays` devolvían la
**fecha completa** (`yyyy-MM-dd`) a cualquiera, también a lectores anónimos. La auditoría de
seguridad la anotó como S-06: no es una falla, es un exceso. La fecha de nacimiento completa
es un dato de identidad (recuperación de cuentas, suplantación, cruces con otras fugas) y en
una comunidad de salud mental conviene que el perfil cuente lo mínimo que hace falta para lo
que la comunidad hace con ello: felicitar y saber, a grandes rasgos, con quién se habla.

## Decisión

1. **La fecha completa solo la ve su dueño.** `MemberProfileDto.birthDate` viaja únicamente
   en el propio perfil (lo edita el formulario de Ajustes y `SelfUser` ya la tenía). Para
   el resto es nula.
2. **Terceros reciben lo que usan:** `birthday` (día-mes ISO 8601, `--MM-DD`, el formato de
   `java.time.MonthDay`), `age` (años cumplidos, calculados en el servidor) y `birthdayToday`.
   El widget (`BirthdayDto`) pierde `birthDate` y gana `birthday`; `turningAge` y
   `daysUntilBirthday` ya existían. La SPA deja de derivar la edad en el navegador.
3. **Un interruptor de privacidad**, `user_settings.show_birthday` (V54, verdadero por
   defecto): apagado, el perfil no muestra ni día-mes ni edad ni «¡hoy!», y el miembro
   desaparece del widget (la consulta del widget excluye las filas con el ajuste en falso;
   sin fila de ajustes se entiende visible). La política de edad mínima no cambia: se aplica
   al guardar la fecha, con o sin interruptor.
4. El export de «mis datos» (ADR 0013) sigue llevando la fecha completa: es del propio
   miembro.

## Alternativas descartadas

- *Quitar la fecha del perfil público y dejar solo la edad*: la comunidad felicita el día;
  el día-mes es justamente lo que el widget necesita y no identifica por sí solo.
- *Rango de edad en vez de edad exacta*: se estudió; la edad exacta ya era pública y bajar a
  rangos cambiaría lo que la gente decidió mostrar sin preguntarle. Queda como opción futura
  si la comunidad lo pide.
- *Pedir a cada miembro que vuelva a consentir*: la etiqueta del campo decía «pública», así
  que la decisión ya estaba tomada; se minimiza lo que se enseña y se da el interruptor para
  retirarlo del todo.

## Consecuencias

- Cambio de contrato en dos respuestas públicas: `birthDate` desaparece para terceros y del
  widget. Clientes propios actualizados (`api.models.ts`, perfil, portada); `docs/API.md` lo
  documenta. Un cliente externo que leyera `birthDate` recibe nulo, no un error.
- Nueva fila en Privacidad («Mostrar mi cumpleaños y mi edad») y etiqueta del campo de
  fecha reescrita: ya no dice «pública».
- Pruebas: `BirthdayPrivacyFlowTest` (terceros y anónimos sin fecha completa; interruptor que
  oculta y saca del widget; dueño intacto), spec del perfil (día-mes + edad del servidor,
  29 de febrero) y de Ajustes (interruptor).
- S-06 pasa a corregido en `docs/security/AUDITORIA-2026-10.md`.
