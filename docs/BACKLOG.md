# Backlog técnico

Lista viva de lo que sabemos que falta o conviene mejorar, ordenada por la
prioridad que seguimos: seguridad > integridad de datos > disponibilidad >
rendimiento > mantenibilidad > experiencia > funcionalidad nueva. Cada entrada
nace de una auditoría o de una ronda de trabajo y se cierra con una versión.
Lo que ya está hecho vive en `CHANGELOG.md`; lo que es una decisión, en
`docs/adr/`.

Columnas: **Prioridad** (CRÍTICO/ALTO/MEDIO/BAJO) · **Riesgo** del cambio ·
**Deps** · **Estado** (`pendiente`, `en curso`, `hecho vX`, `descartado`).

| ID | Título | Problema | Impacto | Prioridad | Riesgo | Deps | Solución propuesta | Estado | Tests | Resultado |
|---|---|---|---|---|---|---|---|---|---|---|
| B-01 | La rama no compilaba | `AvatarStorageService` importaba `javax.imageio.ImageInputStream` (paquete erróneo) | Nada arrancaba; el «verde» documentado era falso | CRÍTICO | nulo | — | Corregir el import | hecho v2.84.0 | `api-build.sh` | API compila (475 clases) |
| B-02 | Tres pruebas fallaban en aislamiento | Sobrecarga local `createThread` de 4 `String` chocaba con la de `BaseIntegrationTest`; aserciones sobre orden no garantizado | La suite no era fiable | ALTO | bajo | — | Renombrar helper; asertar sobre conjuntos | hecho v2.84.0 | `TagAliasFlowTest`, `CommunityEventFlowTest`, `ConditionalReadsTest` | 426/427 (1 omitida) |
| B-03 | Checkstyle rojo en `NotificationService` | 8 parámetros en el constructor | `make check` fallaba | MEDIO | nulo | — | Supresión explícita como en el resto del código | hecho v2.84.0 | `api-checkstyle.sh` | 0 errores |
| B-04 | Sin respuesta ante lenguaje de riesgo | Un «quiero morirme» se publicaba sin que nadie lo viera ni el autor recibiera nada | Seguridad de las personas | CRÍTICO | medio (falsos positivos) | — | Módulo `safety` (ADR 0012): léxico, tarjeta, cola humana, retención | hecho v2.84.0 | `SafetySignalFlowTest` (7), specs Jest (12) | Ver ADR 0012 |
| B-05 | Las ediciones esquivaban los filtros de palabras | `PUT /posts/{id}` no llamaba a `WordFilterService.screen` | Integridad de la moderación | ALTO | medio | — | Mismas reglas que al crear; retener respuestas, pedir reformular en aperturas | hecho v2.84.0 | `WordFilterFlowTest.anEditGoesThroughTheSameScreeningAsANewMessage` | — |
| B-06 | Filtros de palabras sin cubrir títulos editados, muro y comentarios | `ThreadService.rename`, `ProfilePostService.write/comment/edit` no criban | Integridad de la moderación | MEDIO | medio (el muro no tiene cuarentena; haría falta decidir qué hace `QUARANTINE` allí) | B-05 | Aplicar `BLOCK` en todos; para `QUARANTINE` en el muro, decidir entre retener (nuevo estado) o degradar a bloqueo | pendiente | — | — |
| B-07 | Sin exportación de datos del miembro | No existía `GET /api/members/me/export`; el derecho de portabilidad se atendía a mano | Privacidad / cumplimiento | ALTO | bajo | — | Paquete `export` (ADR 0013): JSON síncrono con perfil, ajustes, hilos, mensajes, muro, privados propios, ánimo, marcadores y seguidos; 3 descargas/día, secciones acotadas a 5000 filas, `data_exported` en `audit_log`; botón «Descargar mis datos» en Ajustes › Privacidad | hecho v2.85.0 | `MemberExportFlowTest` (3), `settings.component.spec` (2) | Portabilidad autoservicio; el acceso completo (lo ajeno, notas del equipo) sigue siendo manual por decisión |
| B-08 | Léxico de apoyo solo por coincidencia literal | Negaciones («no quiero morirme… es broma»), variantes y otros idiomas se escapan o disparan de más | Calidad de las señales | MEDIO | medio | B-04 | Métricas de revisión (`FALSE_POSITIVE` por término) visibles en la consola; después, un `AiProvider` local que proponga señales con el mismo contrato (nunca bloquea) | pendiente | — | — |
| B-09 | Sin abstracción de IA | No hay `AiProvider` ni puertos (moderación, clasificación, recomendación, asistente) | Evolución del producto | MEDIO | alto si se hace mal (datos sensibles fuera) | B-07, decisión del propietario | Interfaz + implementación nula/local, límites, registro, tiempo de espera, cortacircuitos; ningún envío externo sin decisión explícita | pendiente | — | — |
| B-10 | Sin OpenAPI ni métricas de proceso | La superficie REST se documenta a mano (`docs/API.md`) y `api-surface-map` la cruza; no hay métricas Prometheus | Operación | BAJO | bajo | — | Generar OpenAPI desde los controladores en build (sin dependencia nueva de ejecución) o validar `docs/API.md` contra el código; métricas vía `technical-audit-rs` | pendiente | — | — |
| B-11 | Ficheros al límite de tamaño | `forum-api.service.ts` (1014), `admin.component.ts` (1112), `thread.component.ts` (1158) superan el aviso de `.guard` | Mantenibilidad | BAJO | bajo | — | Extraer facetas (como `safety-api.service.ts`) sin cambiar rutas | pendiente | — | — |
| B-12 | Conversaciones privadas fuera del léxico | Decisión deliberada (ADR 0012) | — | — | — | consentimiento explícito | Solo con una opción del miembro, desactivada por defecto | descartado por ahora | — | — |
