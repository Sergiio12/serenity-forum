# ADR 0038 — Moderación en línea y barra del equipo: el patrón de los foros clásicos

**Estado:** aceptada · **Fecha:** 2026-10-19 · **Versión:** 2.134.0

## Contexto

Las herramientas del equipo estaban completas pero repartidas: la consola de moderación
era una página de pestañas horizontales con ocho secciones al mismo nivel; en un hilo,
eliminar o marcar como spam exigía abrir el menú «···» de cada mensaje, uno por uno; en
un tablón no había ninguna acción de equipo (había que entrar en cada hilo para fijarlo,
cerrarlo o retirarlo); y el único aviso global de trabajo pendiente era un número sumado
junto al enlace «Moderación», sin decir de qué cola venía.

Se pidió mejorar la interfaz con el foro de Hypixel (XenForo 2) como referencia. De ese
patrón interesan tres piezas, no la estética: la **barra del equipo** bajo la navegación
(colas con su contador), la **moderación en línea** (casillas en mensajes e hilos y una
barra flotante con acciones por lote) y el **panel con navegación lateral agrupada**.

## Decisión

1. **Barra del equipo** (`shared/staff-bar`): una tira de 30 px bajo la navegación, solo
   para STAFF/ADMIN y nunca durante una pausa de bienestar, con las tres colas que
   esperan veredicto —denuncias, cuarentena, apelaciones—, cada una con su número y su
   enlace directo a la pestaña de la consola, más los accesos a las dos consolas. Se
   alimenta de `GET /api/moderation/pending-count`, que ahora devuelve el desglose
   (`reports`, `appeals`, `quarantined`) además del `count` histórico; el sondeo ya
   existía junto a los contadores de la campana, así que no añade peticiones.
2. **Moderación en línea** (`shared/inline-mod`): `InlineSelection` (conjunto de
   identificadores con señales) y `InlineModBarComponent` (barra flotante inferior con el
   recuento, las acciones que proyecta la página y «Quitar selección», también con
   Escape). En el hilo (`thread-inline-mod.component.ts`): eliminar y marcar spam. En el
   tablón (`category-inline-mod.component.ts`): fijar, quitar fijado, cerrar, abrir,
   eliminar. **Un lote es una confirmación y N llamadas**, una por elemento, a los mismos
   endpoints que la acción individual: no se crea ningún endpoint de lote, la
   autorización y la auditoría del servidor son las de siempre y un fallo en una llamada
   no aborta las demás (el aviso final cuenta hechas y fallidas). La selección sobrevive a
   la recarga de la página solo para los elementos que siguen en ella (`retain`).
3. **Consola con navegación lateral** (`styles/_console.scss`, `.console-layout`): las
   pestañas de moderación y administración pasan a una columna izquierda pegajosa con
   grupos (Panel · Colas · Miembros · Historial; Comunidad · Contenido · Protección ·
   Sistema) y contador por sección; las colas con trabajo se tiñen. Por debajo de 900 px
   la columna se tumba y vuelve a ser la tira desplazable. Las pestañas siguen declaradas
   como datos (`MODERATION_TABS`, `ADMIN_TABS`, ahora con `group`) y la URL `?pestana=`
   no cambia.

## Consecuencias

- Quien modera ve desde cualquier página cuánto espera y dónde, y actúa sobre varios
  mensajes o hilos sin abrir cada uno. Nada de esto existe para quien no es del equipo:
  las casillas y la barra no se renderizan, y el servidor sigue exigiendo el permiso en
  cada llamada.
- Sin endpoint de lote, un lote de 20 elementos son 20 peticiones. Es deliberado: el
  volumen de este foro no lo justifica y así cada acción conserva su entrada propia en el
  registro con su motivo. Si algún día hiciera falta, el lote del servidor se añade sin
  tocar la interfaz (la barra solo cambiaría `run`).
- `pending-count` cambia de forma compatible (campos nuevos, `count` intacto); la SPA
  tolera una respuesta sin desglose (colas a cero).
- Pruebas: `inline-mod.spec.ts`, `thread-inline-mod.component.spec.ts`,
  `category-inline-mod.component.spec.ts`, `staff-bar.component.spec.ts`,
  `notification-store.spec.ts`; `QuarantineOverviewFlowTest` comprueba el desglose.
