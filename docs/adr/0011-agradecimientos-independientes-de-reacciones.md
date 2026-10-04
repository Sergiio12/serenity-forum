# ADR 0011: agradecimientos independientes de las reacciones

- **Estado**: aceptada
- **Fecha**: 2026-10-04
- **Decide**: que agradecer un mensaje sea una acción positiva independiente de
  la reacción, con un contador propio y una marca personal para cada lector

## Contexto

Las reacciones del foro son mutuamente excluyentes: cada miembro puede tener
una reacción por mensaje y cambiarla por otra. Eso sirve para expresar un tono
—me gusta, amor, sorpresa o desacuerdo—, pero no para decir «este mensaje me
ha ayudado» sin alterar ese tono.

La hoja de ruta necesita un agradecimiento explícito sin romper las reacciones
existentes ni convertirlo en una variante de `LIKE`.

## Decisión

Se añade una entidad `post.PostThanks` y la tabla `post_thanks`, única por
`(post_id, user_id)`. `PostThanksService` mantiene esa tabla separada de
`PostReactionService` y actualiza el contador denormalizado
`posts.thanks_count` dentro de la misma transacción.

- `POST /api/posts/{id}/thank` alterna el agradecimiento y devuelve
  `{thanksCount, thankedByMe}`.
- `PostDto` expone `thanksCount` y `thankedByMe` junto al resumen de reacciones.
- No se permite agradecer el propio mensaje ni interactuar con un miembro
  aislado, igual que con las reacciones.
- El autor recibe una notificación `THANK` cuando entra un agradecimiento; usa
  la preferencia existente de notificaciones de reacciones y nunca se emite al
  retirar el agradecimiento.
- La fila se conserva junto con el mensaje cuando este se oculta lógicamente,
  por lo que una restauración no pierde el reconocimiento recibido.

## Alternativas descartadas

- **Reutilizar `post_reactions` con un nuevo tipo.** Obliga a elegir entre
  agradecer y reaccionar, mezcla semánticas y cambia el cálculo de
  `reactionScore`.
- **Calcular siempre el contador con `COUNT(*)`.** Evita el campo denormalizado,
  pero añade una agregación a cada página de mensajes; el contador de reacciones
  ya demuestra el patrón que el foro usa para este dato caliente.
- **Una tabla global de agradecimientos sin fila por miembro.** No permitiría
  alternar de forma segura ni rellenar `thankedByMe` sin perder quién realizó
  la acción.

## Consecuencias

La migración V43 es aditiva e inmutable. La SPA puede actualizar el botón y el
contador de forma optimista, pero conserva la reacción y corrige ambos valores
con la respuesta del servidor. La notificación añade un tipo explícito al
contrato compartido y no requiere una preferencia nueva: «avisos de reacciones»
agrupa ambas señales de aprecio.
