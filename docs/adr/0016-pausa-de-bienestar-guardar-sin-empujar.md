# ADR 0016 — Pausa de bienestar: guardar sin empujar

**Estado:** aceptada · **Fecha:** 2026-10-09 · **Versión:** 2.96.0

## Contexto

Un foro de salud mental tiene que poder dejar en paz a quien lo pide. Hasta ahora las
opciones eran todo o nada: apagar cada tipo de notificación por separado (y acordarse
de volver a encenderlas) o cerrar la cuenta. Ninguna cubre lo habitual: «esta semana
no puedo con la campana, pero no quiero perderme lo que me escriban».

## Decisión

1. **Una columna, no un estado**: `user_settings.quiet_until` (V48). Nula o pasada
   significa comportamiento normal; no hay flag aparte que pueda quedarse desalineado.
2. **Guardar siempre, empujar solo si procede.** `NotificationService` persiste la
   notificación como hasta ahora y decide después si la empuja en directo (SSE y Web
   Push). Durante la pausa solo se retienen las **sociales** (`NotificationType.isSocial()`);
   sanciones, avisos formales, cambios de rol, denuncias y apelaciones se entregan
   siempre, porque callarlos sería ocultar a la persona algo que le afecta.
3. **La SPA esconde, no filtra.** `SelfDto.quietUntil` viaja en `/auth/me`; la cabecera
   oculta la campana con número, el contador de mensajes y la racha de ánimo mientras
   dure. Las páginas de notificaciones y mensajes siguen abiertas: quien entre a mirar,
   ve. Al terminar, el recuento acumulado reaparece.
4. **Acotada y reversible desde la propia persona.** `pauseDays` 1–30 por petición
   (volver a pedir reajusta), 0 la termina. No es una acción del equipo ni queda en
   el diario de moderación: es un ajuste personal más.
5. **Sin borrar nada.** Ni al empezar ni al terminar se toca una fila de
   notificaciones; la exportación de datos (ADR 0013) incluye `quietUntil` como el
   resto de ajustes.

## Alternativas descartadas

- **No guardar durante la pausa.** Más simple, pero convierte «descansar» en
  «perderse cosas», que es justo lo que empuja a no descansar.
- **Silenciar también la cola de seguridad.** Un aviso formal o una sanción no
  esperan: la persona tiene derecho a saberlo y a apelar en plazo.
- **Horas de silencio recurrentes (22:00–08:00).** Útil, pero es otra función; la
  pausa resuelve el caso agudo con una columna y se puede ampliar después.

## Consecuencias

- `SettingsService.update` acepta `pauseDays`; `UserSettingsDto` y `SelfDto` llevan
  `quietUntil`. Clientes que no conozcan el campo lo ignoran.
- Prueba de flujo `WellbeingPauseFlowTest`: durante la pausa la respuesta queda en la
  bandeja y ni `NotificationStreamService.push` ni `PushDeliveryService.enqueue` se
  invocan para esa persona; un aviso formal sí los invoca; al terminar vuelve todo.
- Si en el futuro se añaden canales (correo, resumen semanal), la decisión de
  «empujar o no» ya tiene un sitio: `NotificationService.deliversLive`.
