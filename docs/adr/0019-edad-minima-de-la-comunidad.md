# ADR 0019 — Edad mínima de la comunidad: dieciséis años, declarados

**Estado:** aceptada · **Fecha:** 2026-10-10 · **Versión:** 2.103.0

## Contexto

Serenity es un foro de salud mental con conversación entre iguales, diario de ánimo,
mensajes privados y una página de ayuda con líneas de crisis. Hasta ahora no declaraba
ni comprobaba ninguna edad: el registro pedía aceptar las normas y la fecha de
nacimiento era un campo opcional del perfil, pensado para las felicitaciones.

Un espacio así no puede quedarse en silencio sobre quién puede entrar. En España, la
LOPDGDD fija en catorce años la edad de consentimiento para el tratamiento de datos
personales; las plataformas sociales europeas suelen situarse en dieciséis; y el
contenido —personas adultas hablando de ansiedad, duelo, ideación suicida— aconseja
prudencia. La decisión la tomó la persona responsable del producto: **dieciséis**.

## Decisión

1. **Declaración obligatoria al registrarse.** `POST /auth/register` exige
   `ageConfirmed: true`; ausente o falso responde `400` con el motivo
   («debes confirmar que tienes 16 años o más»). En el formulario es una casilla
   aparte de la de las normas, nunca premarcada, y la SPA la envía tal cual se marcó.
2. **La fecha de nacimiento respeta el límite.** `PUT /members/me` rechaza con `400`
   una `birthDate` que indique menos de dieciséis años, con un mensaje que no acusa y
   remite a la ayuda; el selector de Ajustes se limita a la última fecha admitida. La
   fecha sigue siendo opcional: no se convierte en verificación de edad.
3. **Un solo número.** `AgePolicy.MINIMUM_AGE` en la API, expuesto en `GET /site`
   como `minimumAge`; la SPA lo lee de ahí (con `core/age-policy.ts` como reserva) y las
   normas sembradas y la página de ayuda lo enuncian. Cambiarlo es un cambio en un sitio
   y un ADR nuevo, no una búsqueda.
4. **Menores: orientar, no expulsar en frío.** La página de ayuda añade, junto a las
   líneas generales, la Fundación ANAR (900 20 20 10, gratuita, confidencial, 24 h) para
   quien tenga menos de dieciocho, y el texto del registro dice dónde acudir si la persona
   no cumple la edad. El rechazo nunca deja a nadie sin un teléfono delante.
5. **Lo que no se hace.** No hay verificación documental ni estimación de edad por
   comportamiento o lenguaje: ambas serían desproporcionadas para el daño que previenen
   y la segunda contraria al principio de no diagnosticar ni perfilar. Si la moderación
   sospecha que alguien es menor, la vía es la misma que para cualquier otra
   preocupación: nota de miembro, señal de apoyo y, si procede, baja administrativa.

## Alternativas descartadas

- **Catorce años (mínimo legal).** Legalmente posible, pero el contenido de un foro de
  salud mental para personas adultas no está pensado para esa edad.
- **Dieciocho años.** Dejaría fuera a adolescentes que ya buscan este tipo de espacios
  y que, a falta de uno moderado, acaban en otros sin cuidado alguno.
- **Pedir la fecha de nacimiento en el registro.** Más dato personal en el momento de
  menor confianza, sin ser más fiable que una declaración.
- **Edad configurable por la administración.** Una decisión legal no debería cambiar
  desde un formulario; si cambia, cambia con un ADR.

## Consecuencias

- Cambio compatible hacia atrás para los clientes existentes: la SPA es el único cliente
  y se actualiza a la vez; cualquier integración futura debe enviar `ageConfirmed`.
- Cuentas existentes: nada cambia; no se aplica la regla retroactivamente ni se pide
  la declaración a quien ya está dentro (una tarea de limpieza masiva requeriría otra
  decisión explícita).
- Pruebas: `AgePolicyFlowTest` (declaración obligatoria, fecha límite exacta, campo
  opcional, `minimumAge` público, bordes del cálculo); en la SPA `age-policy.spec` y las
  pruebas de registro actualizadas.
