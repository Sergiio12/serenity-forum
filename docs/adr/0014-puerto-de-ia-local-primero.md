# ADR 0014: puerto de IA, local primero y nada sale sin decisión

- **Estado**: aceptada
- **Fecha**: 2026-10-09
- **Decide**: cómo entra cualquier «inteligencia» automática en el foro —qué
  forma tiene, por dónde se la llama, qué le está prohibido— y cuál es la
  primera que se envía

## Contexto

Serenity es un foro de salud mental. Lo que sus miembros escriben en un mal
momento es el dato más sensible que la aplicación guarda, y la tentación de
«pasarlo por un modelo» para detectar riesgo, moderar o recomendar es real.
Hasta ahora no había ninguna abstracción: el único juicio automático sobre un
texto era el léxico de apoyo (ADR 0012), llamado directamente desde el
servicio de señales. Eso tenía dos problemas:

1. **No había puerta.** Si alguien añadía mañana un cliente HTTP a un servicio
   de clasificación, nada en el código ni en la configuración lo frenaba, lo
   acotaba en tiempo ni dejaba constancia de que el texto de un miembro había
   salido del servidor.
2. **El léxico dispara de más.** «No quiero morirme, es broma» paginaba a todo
   el equipo igual que «quiero morirme». La métrica por expresión (v2.87.0,
   B-08) enseñaba el problema pero no lo corregía.

El propietario no ha decidido —y se le ha preguntado— si quiere algún día un
proveedor externo (coste, contrato, envío de texto a terceros, consentimiento).
Esa decisión no se toma por omisión.

## Decisión

### Una identidad y una sola puerta

- `ai.AiProvider`: id estable, `AiLocality` (`LOCAL` si ningún byte del
  contenido sale del proceso, `EXTERNAL` si sale) y el conjunto de
  `AiCapability` que sabe hacer. Hoy el enum tiene una capacidad,
  `RISK_CLASSIFICATION`; las demás (moderación, recomendación, *embeddings*,
  asistente) se añaden **cuando exista un consumidor**, no antes.
- `ai.AiGateway`: la única forma de llamar a un proveedor. No conoce la tarea
  (recibe un `Callable` y un `Supplier` de *fallback*) e impone lo que toda
  tarea debe respetar:
  - **presupuesto de tiempo** por llamada (`serenity.ai.timeout-millis`, 250 ms);
  - **hilos acotados** (tantos como núcleos, sin cola): si no hay hilo libre,
    responde el *fallback*;
  - **cortacircuitos** por proveedor: `circuit-failures` fallos seguidos lo
    apartan `circuit-open-seconds`; pasada la ventana entra una sonda y su
    resultado decide;
  - ***fallback* obligatorio**: quien llama siempre recibe respuesta, y la
    recibe en el hilo de la petición, barata;
  - **contadores sin contenido** (`status()`: llamadas, fallos, *fallbacks*,
    estado del cortacircuitos) y un registro que nunca escribe el texto.
- **Veto a lo externo.** Con `serenity.ai.allow-external=false` —el valor por
  defecto, repetido explícitamente en el perfil `prod`— la pasarela **se niega
  a arrancar** si en el contexto hay un proveedor `EXTERNAL`. No es un aviso:
  es `IllegalStateException` en el constructor. Activar esa llave es la
  decisión escrita del propietario, y lo que traerá consigo (qué proveedor, qué
  contrato, qué texto, qué consentimiento, qué coste) merece su propio ADR.

### Los puertos los define quien los consume

El paquete `ai` no define «qué es clasificar». Lo define `safety`:
`RiskClassifier extends AiProvider` con un único método, `assess(String) →
SafetyScreening`. Así el dominio de señales habla en sus términos y la pasarela
en los suyos, y un segundo dominio (por ejemplo recomendaciones) definirá su
propio puerto sin pasar por `safety`.

Contrato del puerto, heredado del ADR 0012 y no negociable para ninguna
implementación, local o no:

- **nunca bloquea ni retiene** un mensaje;
- **nunca sube** una severidad por encima de lo que dice el léxico curado por
  la administración (el léxico es la autoridad del vocabulario; el clasificador
  solo lee el contexto);
- **nunca diagnostica**: su nota describe el texto, no a la persona;
- el autor **sigue recibiendo la tarjeta de recursos** aunque la señal se
  atenúe: enseñar recursos a quien bromeaba cuesta poco; no enseñárselos a
  quien no bromeaba, mucho.

### La primera implementación es local y de reglas

`LocalRiskClassifier` (`local-rules`) es lo que se envía. Lee el léxico y mira
las palabras alrededor de cada coincidencia (`RiskCues`):

- **negación** en las tres palabras anteriores, dentro de la misma cláusula
  («no quiero morirme»; «nunca he querido quitarme la vida»). La negación
  propia de un patrón («no quiero seguir viviendo») no cuenta, y una negación
  en otra cláusula («no puedo más, quiero quitarme la vida») tampoco;
- **tono de broma** en la misma frase o la siguiente («jajaja», «xd», «es
  broma», «ironía»).

Solo cuando **todas** las coincidencias están atenuadas rebaja HIGH → MEDIUM;
MEDIUM se queda MEDIUM. La señal se abre igual, va a la cola, no pagina al
equipo, y lleva una frase para quien revisa. Toda duda resuelve hacia «no
atenuar»: el coste de una pista no vista es una señal más para el equipo; el
de una pista inventada, una persona que nadie leyó.

No es un modelo, y no se llama así en la interfaz («Nota del clasificador
local»). Es determinista, gratuito, explicable en una frase y no saca nada del
servidor. Si un día un modelo lo sustituye, entra por el mismo puerto y la
misma puerta, y la cola seguirá diciendo quién firmó cada veredicto.

### Rastro

`safety_signals.assessed_by` (`lexicon`, `local-rules`, o nulo en avisos de
miembros) y `assessment_note` (≤ 200 caracteres). Sin tabla aparte ni `_aud`:
una señal ya es el registro de lo que pasó, y duplicar quién disparó un léxico
de riesgo es más dato sensible, no más auditoría (ADR 0012).

## Alternativas descartadas

- **Integrar un proveedor externo ahora** (API de clasificación o LLM). No hay
  decisión del propietario, no hay base legal evaluada para enviar texto de
  salud mental a terceros, y el beneficio frente a las reglas locales no está
  medido. La pasarela deja el sitio preparado y cerrado con llave.
- **Un modelo local de aprendizaje automático.** Añadiría dependencias (R27),
  un artefacto que versionar y un comportamiento que nadie del equipo podría
  explicar en la cola. Las dos pistas que corrigen la mayoría del ruido se
  escriben en cien líneas revisables.
- **Dejar que el clasificador descarte señales.** Rechazado por el ADR 0012:
  una regla automática puede ordenar la cola, no vaciarla.
- **Reintentos en la pasarela.** Para un proveedor local no tienen sentido y
  para uno remoto dependen de su contrato; se añadirán con el primer proveedor
  que los necesite.
- **Un endpoint de estado de la pasarela.** `AiGateway.status()` existe y está
  probado; exponerlo encaja en las métricas de proceso pendientes de B-10, no
  en un endpoint aislado más.

## Consecuencias

- Cualquier «IA» futura tiene forma obligada (`AiProvider` + puerto de dominio)
  y entrada obligada (`AiGateway`). Un *pull request* que llame a un servicio
  externo sin pasar por ahí es visible en la revisión por la ausencia de
  `AiLocality.EXTERNAL`.
- El equipo ve menos páginas falsas y, cuando una señal baja, ve por qué.
- Si el clasificador falla o se demora, nadie lo nota salvo los contadores: el
  léxico responde y la señal se abre igual.
- `serenity.ai.enabled=false` devuelve el comportamiento exacto de v2.89.0
  (léxico a secas), sin desplegar nada.

## Verificación

- `AiGatewayTest`: veto a lo externo con la llave cerrada y admisión con ella
  abierta; preferencia por lo local; pasarela desactivada; lentitud y
  excepciones → *fallback*; apertura tras N fallos, bloqueo mientras está
  abierto, sonda tras la ventana, reapertura si la sonda falla.
- `RiskCuesTest`: negación cercana, lejana, en otra cláusula y propia del
  patrón; broma en la misma frase, la siguiente y una lejana; una ocurrencia
  seria entre varias atenuadas; ambas pistas a la vez.
- `LocalRiskClassifierTest`: firma, HIGH sin pista, HIGH → MEDIUM con nota,
  mezcla seria, MEDIUM atenuada, texto limpio.
- `SafetySignalFlowTest`: de extremo a extremo, «no quiero morirme, es broma»
  abre una señal MEDIUM firmada por `local-rules` con nota, ofrece recursos
  al autor y no pagina; «lo digo en serio: quiero morirme» sigue siendo HIGH
  sin nota.
- `safety-queue.component.spec`: la nota se muestra solo cuando existe.
