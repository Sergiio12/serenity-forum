# Serenity Forum

[![Verificación](https://img.shields.io/badge/verificaci%C3%B3n-make%20check-2ea44f)](#calidad-y-ci)
[![Versión](https://img.shields.io/badge/version-2.202.0-blue)](CHANGELOG.md)
[![Licencia](https://img.shields.io/badge/licencia-AGPL--3.0-blue)](LICENSE)

**Foro comunitario de salud mental** con la estructura, la estética y las funcionalidades de un
foro clásico XenForo (al estilo del foro de Hypixel): categorías con subforos, hilos fijados y
cerrados, prefijos y etiquetas, respuestas con me gusta, trofeos y títulos por puntos, perfiles
con muro, mensajería privada, moderación completa, cumpleaños, sindicación RSS y calendario iCalendar.

El proyecto está pensado para **construirse y ejecutarse sin sorpresas durante años**: dependencias
fijadas al detalle, instalación guiada paso a paso y cero pasos manuales ocultos. H2 es la base
por defecto; el perfil opcional `postgres` permite desplegar con PostgreSQL 16 sin alterar el
flujo local ni las migraciones H2 históricas.

| Capa       | Tecnología                                                                     |
| ---------- | ------------------------------------------------------------------------------ |
| API        | Java 21 · Spring Boot 3.5.16 · Spring Security (sesión HS256 propia) · Spring Data JPA · Flyway · H2 (por defecto) · PostgreSQL 16 (perfil opcional) |
| Web        | Angular 22 (standalone + signals) · SCSS propio, sin frameworks CSS            |
| Auditoría técnica | Rust 1.88 sin crates + `libsqlite3` por FFI — proceso, base y credenciales propios |
| Calidad    | JUnit 5 + MockMvc (421) · Checkstyle · Jest (586) · ESLint · Puppeteer (11 flujos) · GitHub Actions |
| Herramientas | 9 propias: Python 3 sin dependencias (8) y Zig (1) · sin `node_modules` ni instaladores |

El estado real del repositorio —inventario, dependencias entre módulos, ramas y deuda
detectada— está auditado en [`docs/TECHNICAL-AUDIT.md`](docs/TECHNICAL-AUDIT.md). Las
decisiones de diseño, en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) y
[`docs/adr/`](docs/adr/); la seguridad, en [`docs/security/AUDITORIA-2026-10.md`](docs/security/AUDITORIA-2026-10.md);
la identidad visual, en [`docs/DESIGN.md`](docs/DESIGN.md); el trabajo pendiente, en
[`docs/BACKLOG.md`](docs/BACKLOG.md) y [`docs/ROADMAP.md`](docs/ROADMAP.md).

---

## Requisitos previos

| Herramienta | Versión   | Comprobación           | Para qué sirve |
| ----------- | --------- | ---------------------- | -------------- |
| Java (JDK)  | 21        | `java -version`        | Compilar y ejecutar la API |
| Node.js     | 22        | `node -v`              | SPA y suite E2E |
| npm         | ≥ 10      | `npm -v`               | Dependencias del frontend |
| Python      | ≥ 3.10    | `python3 --version`    | Las ocho herramientas de `tools/` |
| Maven       | ≥ 3.9     | `mvn -v` (opcional *)  | Vía alternativa de build de la API |
| Rust        | 1.88.0    | `cargo --version` (opcional **) | Solo el módulo externo `technical-audit-rs` |

\* Maven solo es necesario si no usas el *bundle offline* de dependencias (ver abajo). El frontend
no necesita nada adicional: `npm ci` descarga todo desde el lockfile.

\*\* Rust es opcional: `technical-audit-rs` es un servicio aparte que no forma parte del
arranque del foro. Sin toolchain, `make check` se salta sus tres objetivos con un aviso
explícito. Se instala con `scripts-agent-ai/bootstrap-rust.sh`, que lo trae del registro de npm
(rustc, cargo, rust-std, rustfmt y clippy, sin red de crates.io).

> **Nota sobre la cobertura de CI.** El comentario del `Makefile` anuncia que «con
> `AUDIT_RS_STRICT=1` fallan, que es lo que hace la CI», pero **`ci.yml` no invoca ningún
> objetivo `audit-rs`**: no hay ninguna referencia a `audit-rs`, `technical-audit-rs` ni
> `bootstrap-rust` en `.github/`. El módulo —1.203 líneas de Rust— solo se verifica cuando
> alguien ejecuta `make audit-rs-build|test|lint` a mano. Es una brecha abierta; ver
> [`docs/TECHNICAL-AUDIT.md`](docs/TECHNICAL-AUDIT.md), apartado 9.

Zig 0.14.1, Ruff, ShellCheck y PostgreSQL 16 —necesarios para `make audit`, `make tools-lint`, `make postgres-smoke` y
`make lint-sh`— no se instalan a mano: `make tools-setup` los trae como ruedas de PyPI a un
entorno aislado.

`tools/doctor` comprueba todo lo anterior de una vez y dice qué falta:

```bash
PYTHONPATH=tools/doctor/src python3 -m serenity_doctor --repo .
```

## Instalación y arranque

> **¿Desarrollas en Windows?** Los ejemplos de esta sección son bash y solo sirven en Linux y
> macOS. En Windows 10 los equivalentes son PowerShell y están en [`scripts/`](scripts/):
> `api-run.ps1`, `web-start.ps1`, `check.ps1` y el resto del catálogo. Empieza por
> [`scripts/README.md`](scripts/README.md) — la política de ejecución de Windows 10 bloquea los
> `.ps1` por defecto y hay que permitirla una vez con
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
>
> ```powershell
> .\scripts\check-deps.ps1     # qué falta por instalar y cómo
> .\scripts\selftest.ps1       # comprueba que la capa funciona en tu Windows
> .\scripts\api-run.ps1        # API en http://localhost:8080
> .\scripts\web-start.ps1      # SPA en http://localhost:4200
> .\scripts\check.ps1          # verificación completa (equivalente a `make check`)
> ```

### 1. Obtener el código

```bash
git clone https://github.com/Sergiio12/serenity-forum.git
cd serenity-forum
```

### 2. Backend (Spring Boot, puerto 8080)

**Opción A — Maven (recomendada para desarrollo):**

```bash
cd apps/api-java
mvn spring-boot:run
```

**Opción B — Scripts del repositorio (compilan con `javac` contra un bundle local de JARs):**

```bash
# Solo si ya dispones del bundle offline (~/.m2/serenity); lo restaura desde la rama ci/deps-cache
scripts-agent-ai/bootstrap-deps.sh

scripts-agent-ai/api-build.sh        # compila a apps/api-java/target/classes
scripts-agent-ai/api-run.sh 8080     # arranca la API en el puerto 8080
scripts-agent-ai/api-test.sh         # suite de integración (481 pruebas)
scripts-agent-ai/api-coverage.sh     # la misma suite con JaCoCo: informe en target/site/jacoco y suelo
scripts-agent-ai/api-checkstyle.sh   # estilo de código
scripts-agent-ai/semilla-demo.py     # opcional: enriquece la semilla de una API en marcha vía HTTP
```

Con Maven: `mvn test`, `mvn checkstyle:check`.

La base de datos es **H2 embebida en fichero** (`apps/api-java/data/serenity.mv.db`): se crea sola en el
primer arranque y **Flyway aplica las 56 migraciones** de esquema automáticamente (`V1`–`V56`).
Un seeder puebla
la base con un foro de demostración (categorías, hilos, respuestas, trofeos, mensajes, denuncias…)
solo cuando la base está vacía. `scripts-agent-ai/semilla-demo.py [base]` (Python 3, sin dependencias)
añade sobre esa semilla, usando solo la API pública, lo que el seeder no cubre: conversación, respuestas
con reacciones, cuarentena aprobada, muro, seguimiento y una etiqueta vigilada con su hilo nuevo.

### 3. Frontend (Angular, puerto 4200)

```bash
cd apps/web-angular
npm ci          # NUNCA "npm install": el lockfile es la fuente de la verdad
npm start       # http://localhost:4200 (proxifica /api al 8080)
```

Otras órdenes útiles: `npm run build` (build de producción), `npm test` (Jest), `npm run lint`.

### 4. Cuentas de demostración

Las seis las crea `config/DataSeeder.java` con la misma contraseña:

| Usuario           | Contraseña      | Rol    | Notas                                   |
| ----------------- | --------------- | ------ | --------------------------------------- |
| `admin`           | `Serenidad2026` | ADMIN  | Acceso al panel de administración       |
| `EquipoSerenidad` | `Serenidad2026` | STAFF  | Miembro del equipo, cola de moderación  |
| `nube_tinta`      | `Serenidad2026` | MEMBER | Cumple años **hoy** (para el widget)    |
| `apuntes_y_cafe`  | `Serenidad2026` | MEMBER | Cumple años dentro de 3 días            |
| `piano_y_lluvia`  | `Serenidad2026` | MEMBER | Sin cumpleaños sembrado                 |
| `paso_a_paso`     | `Serenidad2026` | MEMBER | Sin cumpleaños sembrado                 |

> El sembrado está activo por defecto (`serenity.seed-demo-data: true`) y la contraseña es
> literal en el código. Antes de exponer el foro hay que desactivarlo o cambiar esas
> credenciales; ver [`docs/TECHNICAL-AUDIT.md`](docs/TECHNICAL-AUDIT.md), apartado 7.

---

### 5. Despliegue en contenedores

Para un servidor con Docker, [`deploy/`](deploy/README.md) trae dos imágenes
(API sobre JRE 21 de Temurin, SPA sobre nginx con proxy a `/api`) y un
`compose.yml` con la base H2 en un volumen:

```bash
cp deploy/.env.example deploy/.env       # rellenar SERENITY_JWT_SECRET y la URL pública
docker compose -f deploy/compose.yml up --build -d
```

Un foro desplegado sin datos de demostración nace vacío: **la primera cuenta
que se registra es la administradora**, y desde ella se crean los tableros y
se ajusta el registro. Lo verificado y lo pendiente de verificar con Docker
real está en el README de `deploy/`.

## Cómo funciona el foro (funcionalidades)

Todo lo siguiente está operativo y verificado por los tests.

### Estructura del foro

- **Estética XenForo con identidad serena**: cabecera fija con buscador global y **tira de
  navegación por pestañas** (la activa queda conectada con el contenido y un **subrayado
  animado**, como en XenForo), bloques con **franja de título y separadores finos**, filas de
  nodo densas con columnas de estadísticas y último mensaje, acento verde tranquilo y **tema
  oscuro sereno por defecto** (conmutable a claro desde la cabecera; la elección se recuerda).
- **Fundación visual v2.4**: sistema de sombras y foco compartido, botones con **spinner de
  envío** (entrar, verificar 2FA, publicar), tarjetas que se elevan al pasar el cursor,
  campana con **disco de color por tipo de aviso** e insignia que late, avisos del sistema
  con disco tintado por gravedad y animaciones contenidas que respetan
  `prefers-reduced-motion`.
- **Categorías y subforos** con contadores de hilos/mensajes y último mensaje al estilo XenForo.
  Los staff pueden crear y reordenar categorías desde el panel.
- **Wiki ligera de recursos por foro**: `/c/:slug/recursos` ofrece páginas públicas de texto plano,
  enlaces externos opcionales y detalle compartible; STAFF/ADMIN publican, editan y retiran
  recursos desde un editor inline. La API mantiene el orden de publicación, valida los enlaces
  `http(s)` y conserva la retirada en la auditoría.
- **Nodos leídos/no leídos**: cada nodo enciende un punto ámbar cuando tiene contenido más
  nuevo que tu última visita (invitado: nunca encendido); entrar en el foro lo marca como
  leído (`POST /api/categories/{slug}/visit`), igual que el clásico «mark read» de XenForo.
- **Contenido sensible (CW)**: al publicar un hilo o responder puedes marcar «Contenido
  sensible»; el mensaje queda cubierto por un aviso hasta que el lector pulsa «Mostrar», también
  en su extracto de Novedades y de la búsqueda (desde 2.38.0; antes esas dos pantallas lo
  imprimían sin cubrir).
- **Búsqueda rápida**: al escribir en el buscador de la cabecera cae un desplegable con hasta
  4 hilos y 4 miembros coincidentes, navegable con el teclado, más el salto a la búsqueda
  completa («Buscar «…» en todo el foro»).
- **Medallas por puntos de trofeo** bajo el avatar de cada mensaje: bronce (5), plata (25) y
  oro (100) puntos.
- **Hilos** con fijado (sticky), cierre (locked), contador de visitas/respuestas, paginación y
  **respuesta rápida** más **respuesta citando** (multi-cita que se acumula entre hilos).
- **Prefijos de hilo** (resuelto, duda, guía…): cada categoría define los suyos; se muestran como
  chapas de color junto al título y se pueden filtrar los listados por prefijo.
- **Etiquetas** (hasta 5 por hilo, elegidas con autocompletado) con nube de etiquetas y filtrado.
- **Encuestas** embebidas en hilos: votar, ver resultados en tiempo real, cierre por fecha.
- **Hilos resueltos**: el autor marca la «mejor respuesta»; aparece destacada y el prefijo
  cambia a resuelto.
- **Borradores**: lo escrito sin enviar se guarda automáticamente y se recupera al volver.
- **Ediciones con historial**: editar un mensaje con motivo opcional guarda cada revisión; los
  moderadores (y el autor) pueden consultar el historial y restaurar cualquier versión anterior.

### Comunidad y perfiles

- **Perfil completo XenForo** (réplica de la página de miembro clásica): barra lateral con el
  avatar grande, estadísticas en filas, rejillas de avatares de «Siguiendo» y «Seguidores» con
  contador y «Mostrar todos», y bloque de información (género, cumpleaños con edad, ubicación);
  cabecera-banner con degradado propio según el estilo del miembro, nombre grande, galones del
  equipo, **estado** (su última publicación del muro en cursiva), «Fue visto por última vez:
  viendo …» (latido de presencia por navegación; quien oculta su presencia no muestra ni la
  hora ni la sección) y botón «Seguir» con la nota «Te sigue / No te sigue»; la barra lateral
  lista los **trofeos** conseguidos y, solo para el propio miembro y el staff, los **puntos de
  advertencia** acumulados. El staff suspende desde el perfil con motivo y duración (nunca
  permanente sin decirlo) y salta a la ficha del miembro en la consola.
  Pestañas: **Mensajes del perfil** (muro con publicaciones, **comentarios anidados** y cajas de
  «A X le gusta esto.» también en comentarios), **Actividad reciente** (hilos y mensajes
  mezclados por fecha), **Publicaciones** (hilos o mensajes, con enlace a todo su contenido) e
  **Información** (ficha completa + edición rápida del propio perfil).
- **Muro con acciones por publicación**: cada mensaje del perfil lleva su propia fila de
  acciones — fecha, «Me gusta», «Editar» (autor o staff, en línea y auditado), «Eliminar»
  (con confirmación) y «Denunciar» … «Comentar» a la derecha, como en la página de miembro
  clásica. Los comentarios largos se pliegan («Ver comentarios anteriores (N)») y cualquier
  miembro puede denunciar una publicación ajena: va a la cola de moderación como tarjeta
  «MURO» con enlace directo al perfil.
- **Cumpleaños**: cada miembro puede publicar su fecha de nacimiento; el día de su cumpleaños su
  perfil muestra el aviso «¡Hoy es su cumpleaños!» y la portada lista los próximos en el widget
  «Cumpleaños» (hoy primero, con la edad que cumplen).
- **Seguir / seguidores** con muro de actividad del miembro seguido.
- **Ignorar miembros**: lo ignorado no aparece en tu experiencia y no puede interactuar contigo
  (ni conversaciones privadas, ni muro, ni avisos en tu campana; para esa persona parece un ajuste
  de privacidad); gestión desde Ajustes → Privacidad.
- **Autoridad del equipo**: el staff y la administración no pueden ser ignorados ni denunciados
  (regla aplicada por la API y reflejada en la interfaz), y el equipo no puede ignorar a nadie:
  su deber es ver toda la comunidad. Sus perfiles llevan galones («Equipo de moderación» /
  «Administración») y una tarjeta que explica su papel.
- **Tarjeta de miembro** al pasar el cursor: avatar, rango, estadísticas y accesos rápidos.
- **Rachas de trofeos**: los trofeos se otorgan solos por hitos (mensajes, me gusta recibidos,
  tiempo de registro…), con escalera de títulos por puntos y página pública de trofeos.
- **Directorio de miembros** (`/miembros`): ranking numerado por puntos de trofeo, mensajes,
  me gusta o antigüedad, con filtro por nombre que espera a que dejes de teclear. Orden, filtro
  y página viven en la URL (`/miembros?orden=posts&q=nube&pagina=2`), así que un ranking se
  comparte y el botón atrás lo restaura. Quien oculta su presencia aparece como «presencia
  oculta», nunca como «nunca conectado».
- **Conectados ahora**: widget lateral y página con quién está en línea y el staff destacado.
- **Destacados del mes**: la clasificación separa la reputación histórica de un reconocimiento
  UTC mensual basado en mensajes visibles y reacciones recibidas; la puntuación y el desglose
  son públicos en `/api/members/highlights`; se pueden restringir a un foro hijo con `category=`
  y el widget no falla si el periodo está vacío.

### Comunicación

- **Mensajería privada** (`/mensajes`): conversaciones de hasta seis participantes, con
  bandeja paginada, quién participa en cada fila y contador de no leídos. La conversación
  pinta los mensajes con el mismo formato que el editor (negrita, cursiva, código, citas), se
  refresca sola cuando llega un aviso en vivo mientras la lees y, si la historia supera los 200
  mensajes, muestra los más recientes y dice cuántos anteriores quedan fuera (`messageCount`).
  El formulario de nueva conversación explica antes de enviar (tope de destinatarios, repetidos,
  longitud) y, si la API rechaza, muestra su motivo exacto (buzón cerrado, aislamiento, nombre
  desconocido) en lugar de una suposición.
- **Menciones** `@usuario` con aviso y enlace al perfil.
- **Notificaciones** en la campana y en su página (`/notificaciones`): cada aviso muestra un
  icono propio de su tipo (respuesta, me gusta, mención, seguidor, mensaje privado, aviso del
  staff), el **tiempo relativo** («ahora mismo», «hace 5 min», «hace 2 h»…) y las **no leídas
  destacadas** en negrita. Desde la campana se puede marcar todo como leído al instante y en la
  página cada fila se puede borrar por separado (`DELETE /api/notifications/{id}`); nada de esto
  recarga la página. Un aviso que ocurrió en un mensaje concreto (respuesta, reacción, mención,
  solución) lo recuerda (`postId`/`postKey`, V36) y abre el hilo **en la página de ese mensaje**;
  si el mensaje ya no existe, el aviso sigue ahí y abre el hilo desde el principio. La página
  agrupa por día («Hoy», «Ayer», día de la semana, fecha), filtra **«Sin leer»**
  (`?unread=true`) y, si falla la carga, ofrece reintentar en lugar de quedarse en blanco. La
  campana olvida: los avisos leídos se purgan a los 90 días, los borrados a los 30 y cualquiera
  al año (`NotificationMaintenance`, S-80).
- **Avisos del staff**: mensajes oficiales destacados para todo el foro.
- **Avisos en vivo (SSE)**: la campana se actualiza al instante por un canal de eventos del
  servidor (`/api/notifications/stream`) que se abre con la sesión y se cierra al salir; los
  latidos cada 25 s mantienen la conexión. Si el canal no está disponible, el sondeo periódico
  habitual sigue de red.

### Mensajes del sistema y reactividad

- **Sistema global de mensajes**: toda incidencia relevante (sesión expirada, error de red,
  sanción, confirmación con acción) aparece como una tarjeta del sistema en la parte **superior
  central** (banda a lo ancho en móvil), bajo la cabecera y nunca en una esquina. Cada tarjeta
  usa el color e icono de su gravedad (`success`, `info`, `warning`, `error`, `critical`), puede
  llevar acciones integradas («Iniciar sesión», «Reintentar») y las críticas no se cierran solas.
  Las acciones triviales exitosas (como dar un me gusta) no generan aviso: el propio estado del
  botón ya es la confirmación.
- **Todo instantáneo, cero recargas**: votar encuestas, fijar o dejar de fijar un hilo, vigilar o
  dejar de vigilar, marcar notificaciones como leídas, borrar una notificación, enviar un
  mensaje privado o **borrar un mensaje de un hilo** (desaparece en sitio, con los contadores
  que dependían de él; solo si era el último mensaje se va el hilo y se vuelve al foro)
  actualizan la pantalla al momento con una actualización optimista que el backend confirma
  (y revierte si rechaza). Ninguna interacción ordinaria recarga la página.
- **Nuevas respuestas mientras lees**: el hilo abierto escucha el canal SSE de la sesión —una
  notificación suele ser una respuesta ahí mismo— y comprueba al instante si hay mensajes que
  la vista no muestra; un sondeo lento (cada minuto, nunca con la pestaña oculta) cubre a los
  visitantes sin sesión y a las conexiones caídas. En ambos casos aparece el aviso «Nueva
  respuesta disponible» y es el lector quien decide cuándo actualizar.
- **Validaciones antes de la red**: los formularios (login, registro, nuevo hilo, encuestas…)
  comprueban en el cliente los mínimos de título, contenido y contraseña, así no se llama al
  backend en balde. Las acciones privadas de visitantes van directamente al acceso, sin enviar
  la escritura ni mostrar un aviso de error; las lecturas públicas siguen abiertas. Login,
  registro, recuperación y enlaces de cuenta conservan sus peticiones públicas.
- **Responsive sin desbordes (320–2560 px)**: la portada, los hilos, las notificaciones y la
  cabecera se reorganizan sin scroll horizontal en ningún ancho — el héroe se apila en móvil,
  la cabecera de invitado compacta sus botones y oculta el texto de la marca, las pestañas con
  scroll propio y los paneles nunca dejan que un título largo defina el ancho de la página.

### Moderación y administración

- **Automoderación por filtros de palabras**: la administración define
  expresiones en «Admin → Automoderación» y decide qué hacer cuando un
  mensaje nuevo las contiene: retenerlo en la cuarentena para que el
  equipo lo revise, o rechazarlo antes de que llegue a la comunidad. La
  comparación es de palabra suelta, sin distinguir mayúsculas ni acentos
  («cafe amargo» atrapa «Café  Amargo»; «spam» no atrapa «spamming»), y
  nunca se compila como expresión regular: un patrón no puede cambiar de
  significado ni colgar una petición. El equipo del foro no se filtra y
  cada regla cuenta cuántos mensajes ha detenido.
- **Incidentes técnicos fuera de la aplicación**: los errores inesperados
  de la API, los inicios de sesión fallidos, los accesos rechazados y los
  límites de frecuencia alcanzados ya no se guardan ni se consultan en el
  foro. La aplicación los emite a un servicio de observabilidad propio
  (`technical-audit-rs`) y se olvida de ellos. Se consultan en la consola de
  ese módulo, no en el foro: `make audit-rs-serve TOKEN=…` levanta el servicio
  y sirve en `http://127.0.0.1:8790/` una consola web de exploración al estilo
  de Kibana (consulta, histograma, facetas, correlación, vistas guardadas);
  `make audit-desktop-run` abre la **aplicación gráfica de escritorio** (Java 21
  + Swing, sin dependencias) contra el mismo servicio —y para Windows hay un
  **instalador `.exe` con el runtime Java dentro**, adjunto a cada release y
  generado con `jpackage` por `scripts\audit-desktop-installer.ps1`—;
  `make audit-rs-dashboard` abre el cuadro de mando de terminal en vivo y
  `make audit-rs-demo` dibuja una composición de ejemplo sin servicio ni puerto.
  El recorrido completo está en `technical-audit-rs/README.md`. Para quien
  en lugar de recibir prefiere **tirar**, `GET /api/metrics` sirve el texto
  Prometheus del proceso con un token de operador (`SERENITY_METRICS_TOKEN`;
  sin él, 404) y `GET /api/openapi.json` el contrato generado desde los
  controladores (ADR 0015). No
  hay pestaña que los
  muestre porque no hay nada que mostrar: un administrador de la comunidad
  modera el foro, y la traza interna del backend no es material de
  moderación. Lo que sí queda en la consola son los registros funcionales —
  quién moderó qué, a quién se le negó la entrada—, que son otra cosa.
- **Rastro de seguridad en la consola**: la pestaña «Admin → Acceso y
  seguridad» muestra las invitaciones emitidas y el registro de auditoría
  (`/api/admin/audit`, filtrable por actor y por evento, paginado): altas y bajas,
  inicios de sesión fallidos, accesos anónimos rechazados, **negativas por permiso**
  y cambios de configuración, con actor, dirección y momento; los rechazos van en rojo. Cada entrada lleva la
  huella de correlación de la petición (`rid=…`), que es lo que permite
  reconstruir una cadena completa. Los actos de moderación tienen su propio
  registro (`moderation_log`).
  El diario de eventos unificado (`event_journal`) dejó de existir en 2.23.0:
  era un espejo de esas dos tablas que nadie leía, y un duplicado que nadie
  consulta es un duplicado que deja de ser verdad en silencio.
- **Notas del equipo**: el staff deja notas privadas sobre un miembro en
  su perfil (contexto, patrones, acuerdos); el miembro nunca las ve y
  cada alta o borrado queda en el registro de auditoría.
- **Consola de moderación** con lenguaje de centro de control: cabecera con contador en vivo
  (denuncias, cuarentena, sanciones, apelaciones), pestañas con icono y conteo, tarjetas de resumen
  navegables (las de silenciados, hilos eliminados y acciones abren el registro ya filtrado),
  filas de miembros con avatar y estados codificados por color. El **registro de moderación**
  etiqueta en español las 38 acciones auditables (un spec lo contrasta con el enumerado de la
  API), las colorea por naturaleza (sanción, aviso, restitución, estructura), antepone el tipo
  de objetivo y enlaza al perfil cuando el objetivo es un miembro; se filtra por acción y por
  moderador.
- **Denuncias** de hilos, mensajes y muros con motivo; cola de revisión para el staff con
  confirmación en cada acción.
- **Cola de denuncias legible en el sitio**: cada tarjeta muestra el contenido denunciado
  (extracto de hasta 320 caracteres con los saltos de línea aplanados), quién lo escribió y
  cuándo, con aviso de contenido sensible y enlace directo al mensaje (`#post-{clave}`; la
  pantalla del hilo pregunta al servidor en qué página cae y la abre). Un botón
  despliega la **ficha del autor** sin salir de la cola: puntos y avisos acumulados, notas del
  equipo, cuántas veces se ha denunciado su contenido y cuántas denuncias ha presentado, junto a
  sus sanciones y aislamientos activos.
- **Cierre por lotes**: las denuncias abiertas se seleccionan (una a una o todas de la página),
  se les pone una nota común y se resuelven o descartan de golpe (`POST /api/reports/bulk`,
  máximo 50 por lote). Las ya revisadas o inexistentes se omiten sin romper el lote, y cada
  veredicto queda auditado por separado.
- **Cuarentena anti-spam**: los primeros mensajes de una cuenta nueva quedan retenidos hasta
  que el staff los revisa (pestaña «Cuarentena» con contador en el resumen y en la cabecera;
  cada tarjeta enlaza al mensaje exacto y cubre el texto marcado como sensible hasta que quien
  revisa lo pide; aprobar publica y avisa al autor con enlace al mensaje, rechazar elimina y
  avisa; todo auditado). Mientras tanto solo los ven su autor y el staff: ni los demás
  miembros, ni los visitantes sin sesión, ni el RSS. El umbral se mide sobre **mensajes
  aprobados**, no sobre intentos: una cuenta sigue en revisión hasta que el equipo le ha dejado
  pasar ese número de mensajes, y un mensaje retenido **no cuenta** en ningún contador que la
  comunidad vea (`replyCount` del hilo, `postCount` del perfil, trofeos) ni avisa a los
  vigilantes ni a los mencionados: todo eso ocurre al aprobarlo. Un hilo cuyo **mensaje de
  apertura** está retenido no existe aún para la comunidad (`awaitingReview`): no sale en su
  foro, en «tendencias», en la portada, en la búsqueda, en el perfil ni en el RSS; solo su
  autor y el equipo pueden abrirlo, nadie puede responder en él hasta que se apruebe, y
  rechazar la apertura elimina el hilo. Umbral configurable
  (`serenity.moderation.quarantine-first-posts`, 3 por defecto; el equipo y el contenido
  semilla de demostración nunca se cuarentenan).
- **Sanciones**: avisos con puntos, suspensión temporal (presets de 1 h a 30 días o duración
  exacta) y permanente, con levantado anotado y registro visible. La tabla de miembros de
  «Admin» las aplica todas desde la fila —advertir, silenciar, suspender con duración,
  levantar, cambiar rol con confirmación, permisos finos, eliminar— y despliega bajo la fila
  el historial de moderación del miembro.
- **Edición y borrado** de contenido con motivos; cierre y fijado de hilos.
- **Barra de acciones uniforme por mensaje, estilo XenForo**: reaccionar, citar, compartir y un
  menú «…» con icono en la misma fila — tanto para miembros como para el staff, cuyas
  herramientas quedan alineadas con las de cualquier usuario (sin botones fuera de la fila).
  El menú «…» integra Editar, Eliminar, Copiar enlace y Anclar/Quitar fijado, cada entrada con
  su icono y las destructivas marcadas en rojo; abrirlo no desplaza el contenido.
- **Enlaces permanentes que abren la página correcta**: «Copiar enlace» produce
  `/t/{hilo}?page=N#post-{clave}`; cambiar de página deja `?page=N` en la barra (sin ancla ni
  entrada de historial), y un enlace antiguo o una notificación que solo lleve el ancla
  pregunta a `GET /api/posts/{ref}/location` en qué página cae el mensaje para quien mira y
  abre esa. Si el mensaje no existe o no es visible, el hilo se abre desde el principio.
- **Cuentas posiblemente relacionadas (staff)**: herramienta de investigación que, a partir del
  historial de IPs con las que cada cuenta inició sesión, avisa al staff de qué cuentas podrían
  ser la misma persona y **cuántas direcciones comparten** (`sharedAccesses`). Nunca muestra
  direcciones crudas, solo la pista, y cada consulta queda en el registro de seguridad. El
  historial de accesos se purga automáticamente a los 90 días.
- **Panel de administración**: gestión de categorías, prefijos, avisos y revisión de denuncias.
- **Eliminar cuentas (ADMIN)**: la cuenta queda marcada como eliminada —sin login, sin perfil y
  con su nombre reservado— conservando los mensajes para no romper el historial de los hilos.
  Las cuentas del equipo no se pueden eliminar.
- **Configuración del foro (ADMIN)**: nombre, lema, normas de la comunidad y apertura del
  registro (al cerrarlo, nadie puede crear cuenta hasta reabrirlo). Se edita desde
  Administración → Configuración y se refleja en el pie de página y la ayuda.

### Descubrimiento y actividad

- **Buscador global** (hilos, mensajes, miembros) sobre un **índice propio** (ADR 0025, sin
  dependencias): encuentra por **título del hilo, contenido de los mensajes, etiqueta,
  sinónimo y nombre del foro**, sin distinguir mayúsculas, acentos ni plural («emoción»
  encuentra «Emociones»), exige todas las palabras, toma la última como prefijo y ordena por
  relevancia (o actividad, antigüedad, respuestas). Buscar «ansiedad» devuelve tanto el hilo
  etiquetado como las discusiones de ese foro. El índice se actualiza en la misma transacción
  que cada cambio y puede reconstruirse desde Administración. Si no hay
  resultados, la página sugiere las etiquetas más usadas. También admite
  resultados paginados y
  **búsqueda de todo el contenido de un miembro** (`/busqueda?author=usuario`,
  estilo «Find all content» de XenForo): lista sus discusiones y mensajes más
  recientes, con acceso desde el menú «Contenido» de cualquier perfil.
- **Novedades**: los últimos mensajes de todo el foro, cada fila con quién «abrió el hilo» o
  «respondió en», extracto en texto plano (sin marcadores de formato ni citas ajenas), enlace
  que aterriza en el mensaje concreto y las mismas cubiertas que el hilo (contenido sensible y
  miembros ignorados). La lista de mensajes de la búsqueda funciona igual. **Hilos vigilados**
  con aviso de respuesta.
- **Marcadores de lectura**: los foros sin leer llevan punto naranja y
  contador «N nuevos»; la portada ofrece «Marcar leído» para limpiarlos de
  una vez (clásico «Mark Forums Read» de XenForo).
- **Inicios guiados**: al crear un hilo en los foros de bienestar, tres
  plantillas («Mi semana», «Lo que aprendí», «Necesito desahogarme»)
  rellenan el mensaje con una estructura amable.
- **SEO básico de SPA**: descripción y Open Graph por sección y título de
  pestaña por hilo, foro y miembro.
- **Tendencias**: los hilos con más actividad reciente, y **tendencias del día** en portada.
- **Hilos similares**: bajo las respuestas de cada hilo se listan hasta 5 discusiones
  relacionadas — primero las que comparten etiquetas (por actividad), y si no hay, las más
  recientes del mismo foro — con enlace directo, como el bloque de «similar threads» de XenForo.
- **Portada estilo XenForo**: un **aviso de bienvenida fino** (eslogan, acceso a crear hilo o
  unirse y a «Qué hay de nuevo») sobre el **árbol de categorías**, donde cada nodo muestra su
  icono, título, descripción, contadores de hilos y mensajes y su **último mensaje** con autor
  y hora; la barra lateral de la portada desaparece porque todas las secciones viven en la
  **tira de pestañas** bajo la cabecera. La «última respuesta» es el **último mensaje que la
  comunidad puede leer** —ni borrado ni en cuarentena— y se acredita a quien lo escribió, no a
  quien abrió el hilo; su enlace abre el hilo **en la página de ese mensaje**
  (`postId`/`postKey`), y la fila de cada tablón muestra lo mismo (`lastPostAuthorUsername`,
  `lastPostKey`). El sello de actividad `lastPostAt` sigue esa misma regla: retrocede si se
  borra la última respuesta y una respuesta retenida no lo mueve hasta que el staff la aprueba.
- **Marcadores** (bookmarks) privados con página propia.
- **Tabla de líderes**: top de miembros por puntos de trofeo y mensajes, con los destacados
  del mes UTC en una sección independiente para no mezclar actividad reciente y reputación.
- **RSS**: `GET /api/feed/rss.xml` expone los 20 últimos hilos activos en formato RSS 2.0
  (enlace «RSS del foro» en el pie de página) para seguir la actividad desde
  cualquier lector.
- **Ayuda**: páginas estáticas (normas, FAQ) integradas en el menú.

### Cuentas, privacidad y blindaje

- **Registro y login** con sesión firmada HS256 hecha en casa (sin librería JWT de terceros);
  contraseñas con BCrypt; roles `MEMBER`, `STAFF`, `ADMIN`.
- **Sesión viva sin refrescos**: la sesión viaja siempre en `sessionStorage` (breve y por
  pestaña), se valida contra el backend al arrancar y cada vez que la pestaña recupera el foco,
  y un interceptor HTTP la da de baja en cuanto la API responde 401 — con un aviso que ofrece
  «Iniciar sesión» sin perder el contexto. Cerrar sesión en una pestaña cierra la sesión en las
  demás (evento `storage`).
- **«Recuérdame» = solo autocompletar el usuario**: si marcas la casilla, la siguiente visita a
  la pantalla de entrada rellena tu usuario o correo; **la contraseña nunca se guarda** (una
  entrada antigua que la llevara ofuscada se purga al leerla), la sesión caduca igualmente y el
  navegador no conserva ninguna sesión.
- **Volver a donde ibas**: cuando una ruta privada, una sesión caducada o una acción de invitado
  te mandan a entrar, la dirección lleva `returnUrl` y, al entrar (también tras el segundo
  factor) o al registrarte desde ahí, vuelves a esa página en vez de a la portada. Solo se
  aceptan rutas internas del foro (`/…`; nunca `//host`, esquemas ni las propias páginas de
  acceso), así que un enlace manipulado no puede convertir la entrada en una redirección
  abierta. Quien ya tiene sesión y abre `/login` sigue al destino sin ver el formulario.
- **Cierre de sesión = limpieza total**: al salir se borran sesión, credenciales recordadas,
  borradores, contadores y cualquier dato privado del navegador, sin dejar rastro en el
  dispositivo.
- **Integridad de sesión multi-dispositivo**: cambiar la contraseña incrementa la versión del
  token (`token_version`) y **revoca al instante todas las sesiones emitidas**, mientras el
  dispositivo actual recibe una sesión nueva y continúa donde estaba. El login guarda la última
  IP de la cuenta, base de la herramienta de cuentas relacionadas **reservada a la
  administración** — el moderador trabaja siempre fuera de los datos confidenciales—.
- **Modo de acceso privado**: un interruptor de administración cierra el foro entero detrás del
  login — un visitante sin cuenta solo ve la pantalla de entrada, la API devuelve 401 a todo lo
  demás (backend y frontend lo aplican) y el registro exige un **código de invitación**.
- **Invitaciones de un solo uso**: la administración genera códigos legibles (`XXXX-XXXX-XXXX`,
  sin caracteres confundibles), con nota, caducidad opcional, consumo automático al usarse y
  retirada instantánea; solo pueden canjearse una vez.
- **Muro antifuerza bruta**: límite de intentos por IP y por cuenta en el login (429 al
  superarlo) y de registros por IP; ventanas deslizantes en memoria, sin dependencias.
- **Sin oráculo de nombres**: la comprobación en vivo de disponibilidad de usuario tiene su
  propio techo (60/h por IP), así que no sirve para enumerar miembros registrados.
- **Techos anti-flood por cuenta**: hilos 5/h, respuestas 60/h, acciones de muro 30/h, privados
  120/h y reportes 10/h; una cuenta dañada no puede ahogar el foro y cada 429 explica el canal
  y dice cuándo se libera (`Retry-After`), que la SPA traduce a «podrás volver a intentarlo en…».
- **Dieciséis años o más**: el registro pide declararlo en una casilla propia, el perfil no
  acepta fechas de nacimiento por debajo y la ayuda incluye líneas para menores (ADR 0019).
  Sin verificación documental ni perfilado: una regla clara, no una sospecha.
- **Irse es un derecho, no una emergencia**: cualquier miembro puede pedir la baja desde
  Ajustes (contraseña y, si la usa, segundo factor); la cuenta sigue viva 14 días con un botón
  para cancelar, y después se aplica la tumba y se borran diario de ánimo, push, marcadores,
  seguimientos y avatar (ADR 0018). Antes puede descargarse todo con «Mis datos».
- **URL con claves públicas**: hilos, posts, conversaciones y muro se nombran por `publicKey`
  en la barra y en los enlaces; no hay PK numérico que enumerar ni adivinar, y los guards del
  servidor aceptan la clave o el ID interno del staff indistintamente. Las pantallas de hilo y
  de conversación pasan la referencia de la URL a la API sin convertirla (desde 2.37.2: antes la
  forzaban a número y un enlace por clave abría la pantalla vacía).
- **Canal en vivo sin token en la URL**: la campana abre su SSE comprando primero un ticket
  efímero de un solo uso ligado a la cuenta; el token jamás aparece en un enlace ni en un log.
- **Listados con techo duro**: todo `?size=` queda acotado a 100 filas en el servidor y la
  página nunca es negativa — un knob menos para martillear la base.
- **Franja de roles contractual**: el administrador lo ve todo; el moderador, solo lo no
  confidencial (nada de credenciales, datos de acceso ni configuración del sitio). El límite
  está marcado en código y en sus tests.
- **Contraseñas exigentes**: mínimo 10 caracteres con mayúsculas, minúsculas y números,
  comprobadas en el formulario y reforzadas en el servidor en registro y cambio de clave.
- **Verificación en dos pasos (TOTP propio, RFC 6238)**: desde Ajustes → Seguridad generas tu
  clave secreta (se escribe a mano en la app autenticadora, sin QR ni cámara), la activas con el
  primer código de 6 dígitos y desde entonces cada inicio de sesión pide un código vigente;
  con el 2FA activo, la contraseña sola no abre la cuenta. Implementación propia (Base32 +
  HMAC-SHA1), sin dependencias nuevas; el desafío del segundo paso caduca en 180 s y se usa
  una sola vez.
- **Registro de seguridad**: intentos de acceso rechazados, invitaciones creadas/usadas/retiradas
  y cambios de modo de acceso quedan auditados en la base de datos y se consultan desde
  Administración → Acceso y seguridad.
- **Cabeceras de endurecimiento** en cada respuesta de la API: `X-Content-Type-Options`,
  `X-Frame-Options: DENY`, `Content-Security-Policy`, `Referrer-Policy`, `Permissions-Policy` y
  `Cache-Control: no-store` en los extremos de sesión.
- **Transferencia medida, no supuesta**: las respuestas viajan comprimidas (un listado de
  categorías pasa de 5,2 KB a 1,7 KB) y las lecturas públicas llevan `ETag`: cuando nada ha
  cambiado, el navegador recibe un `304` sin cuerpo. Solo las rutas anónimas; las privadas
  (notificaciones, conversaciones, ajustes) no se etiquetan a propósito.
- **PWA instalable y resiliente**: la web ofrece manifiesto e iconos para instalar Serenity como
  aplicación, registra un service worker en producción y conserva el shell, los bundles y las
  lecturas **públicas** ya visitadas. Las páginas intentan actualizarse desde la red y, si no la
  hay, vuelven al último JSON público guardado; las peticiones con `Authorization` nunca entran
  en la caché, de modo que cerrar sesión no expone mensajes, notificaciones ni preferencias a
  otra cuenta del mismo dispositivo. Una franja accesible informa de la desconexión y de las
  nuevas versiones; `ng serve` no registra el worker para no contaminar el desarrollo. Si
  `/api/site` no estaba cacheado, el shell conserva la última configuración pública conocida y,
  en una primera visita desconocida, falla cerrado sin dejar la pantalla en blanco.
- **Web Push opcional además de SSE**: desde Ajustes puedes activar las notificaciones del
  dispositivo con permiso explícito. La API guarda la suscripción por cuenta, cifra el cuerpo
  con `aes128gcm` y lo entrega con VAPID solo cuando `SERENITY_PUSH_*` está configurado; los
  endpoints autenticados y los avisos privados nunca entran en la caché pública. Si el navegador
  no lo soporta, la campana SSE sigue funcionando.
- **Vocabulario de etiquetas administrable**: el equipo puede crear sinónimos, retirar alias y
  fusionar etiquetas desde la nueva pestaña «Admin → Etiquetas». Los alias se resuelven al
  guardar, navegar, buscar y vigilar; una fusión mueve sus hilos y vigilancias, elimina enlaces
  duplicados y conserva la URL de origen.
- **Menú de cuenta estilo XenForo**: al pulsar tu nombre (arriba a la derecha) se despliega una
  ficha con tu identidad — avatar, título y «Miembro desde: …» — tus contadores en columnas
  (mensajes, puntos, me gusta) y accesos directos con icono: tu página de perfil, tu contenido,
  mensajes privados, hilos vigilados y, en la zona de preferencias, enlaces directos a
  Preferencias, Firma y Contraseña, más «Cerrar sesión».
- **Enlaces directos (deep links)** a cada pestaña: las preferencias y las pestañas del perfil
  leen y actualizan `?tab=…` en la URL (`/ajustes?tab=perfil`, `/miembros/yo?tab=mensajes`), así
  cualquier acceso del menú o marcador aterriza en la sección exacta.
- **Nombre de usuario único e identificador principal**: obligatorio al crear la cuenta, es el
  nombre que se muestra en todo el foro (publicaciones, likes, sanciones, notificaciones…), no
  se puede repetir (único e insensitive a mayúsculas) ni cambiar, y el formulario comprueba la
  disponibilidad en vivo mientras se escribe (`GET /api/auth/username-available`). Los nombres
  que suplantarían al equipo o a la infraestructura (`staff`, `admin…`) están reservados. Nada
  de nombres reales: un apodo es toda la identidad.
- **Centro de ajustes** del miembro: perfil (bio, ubicación, firma, fecha de nacimiento),
  preferencias, seguridad y privacidad efectiva (miembros ignorados).
- **Privacidad efectiva**: las validaciones del backend tienen en cuenta al espectador (si te
  ignora, no ves su contenido ni puede interactuar contigo).

### Bienestar (propio de Serenity)

- **Diario de ánimo privado**: un registro al día (escala 1-5 + nota solo
  para ti) con racha de días consecutivos y mejor racha; nadie más puede
  verlo, ni siquiera el equipo.
- **Modo calma**: el botón de hoja de la cabecera desatura la interfaz y
  quita movimiento y sombras para momentos sensibles; se recuerda por
  navegador.
- **Resumen semanal por correo, si lo pides dos veces** (ADR 0024): desde Ajustes ›
  Notificaciones se solicita, el foro envía un enlace y solo ese enlace lo activa. Un correo
  los lunes, en texto plano, con los títulos de los hilos vigilados con respuestas, los nuevos
  en las etiquetas que sigues y lo más comentado; nunca mensajes privados ni extractos, y sin
  novedades no se envía. Cada correo lleva una baja de un clic que funciona sin sesión. Solo
  existe si el despliegue configura un relé SMTP (`SERENITY_MAIL_HOST`).
- **Con ese mismo relé, el alta verifica el correo y la contraseña se recupera sola**
  (ADR 0035, 0036): la cuenta nueva entra desde el enlace del correo y el alta responde igual
  exista o no la dirección; «¿Olvidaste tu contraseña?» envía un enlace de una hora y un solo
  uso que cierra todas las sesiones y no abre ninguna. Sin relé, nada de esto cambia.
- **Cambiar la dirección de correo** (ADR 0046) desde Ajustes › Cuenta: se pide con la
  contraseña, el buzón nuevo confirma abriendo un enlace de 24 horas y el antiguo recibe aviso
  al pedirlo y al confirmarse; hasta entonces no cambia nada. Si cambias la contraseña entre
  medias el enlace deja de valer. Sin relé, el cambio se aplica con la contraseña. Para quien
  perdió también la contraseña, la administración puede enviar ese mismo enlace desde la consola
  («Cambiar correo…», con reautenticación y motivo en el registro de moderación): la cuenta
  tampoco cambia hasta que el buzón nuevo lo abra, y con él ya se puede recuperar la contraseña.

### Salud mental, el propósito del foro

- Categorías orientadas a bienestar (ansiedad, hábitos, desahogo, primeros pasos…) con normas
  visibles y páginas de ayuda con recursos.
- El tono visual (oscuro sereno por defecto, con tema claro disponible) y la moderación activa buscan un espacio seguro para hablar.

---

## Estructura del repositorio

```
apps/api-java/                       API REST — Spring Boot 3.5.16, Java 21
  checkstyle/checkstyle.xml          reglas de estilo (Sun checks adaptadas, 120 cols)
  src/main/java/com/serenity/forum/  39 paquetes por dominio, 473 clases
    access/          control de acceso del staff, invitaciones, registro de auditoría
    ai/              puerto de IA: `AiProvider`, pasarela con presupuesto, cortacircuitos y veto a lo externo (ADR 0014)
    audit/           pista de auditoría por entidad (Envers) y borrado lógico
    auth/            login, registro, JWT HS256, TOTP, roles, avisos de seguridad al buzón
    automod/         filtros de palabras y sus acciones
    bookmark/        marcadores
    common/          excepciones de dominio, RFC 7807, paginación, referencias públicas
    config/          SecurityConfig, propiedades, semilla de datos
    conversation/    mensajería privada
    edithistory/     revisiones de mensajes
    event/           calendario comunitario y su suscripción iCalendar
    export/          exportación de los datos propios del miembro (ADR 0013)
    feed/            RSS 2.0
    category/        categorías y subforos, visitas y marcados como leídos
    health/          GET /api/health y /api/health/ready
    ignore/          miembros ignorados
    mail/            resumen semanal por correo: puerto `OutboundMail`, doble consentimiento, tokens HMAC, envío programado (ADR 0024)
    mention/         menciones
    moderation/      denuncias, avisos, bans, apelaciones, aislamientos, permisos (61 clases)
    mood/            diario de ánimo
    notification/    avisos y canal SSE
    observability/   incidentes y métricas técnicas hacia el servicio de auditoría,
                     GET /api/metrics (Prometheus, ADR 0015) y contexto de petición (correlación e IP)
    openapi/         GET /api/openapi.json generado desde los controladores (ADR 0015)
    poll/            encuestas
    post/            mensajes, citas, reacciones
    presence/        conectados ahora
    prefix/          prefijos de hilo
    profilepost/     muro del perfil
    resource/        recursos recomendados por categoría
    safety/          señales de apoyo: léxico, clasificador local de reglas, cola revisada por personas (ADR 0012, 0014)
    search/          buscador
    security/        filtros de endurecimiento, limitadores, TOTP, IP de confianza
    siteconfig/      configuración del sitio en tabla clave/valor
    stats/           estadísticas del sitio
    tag/             etiquetas
    thread/          hilos y vigilados
    trophy/          trofeos y títulos
    user/            miembros, perfiles, seguidores, cumpleaños, ajustes, bajas
    watch/           hilos vigilados
  src/main/resources/application.yml    configuración y valores por defecto (desarrollo)
  src/main/resources/application-prod.yml  perfil `prod`: sin secretos literales ni datos de demo
  src/main/resources/db/migration/      V1–V56 (Flyway, inmutables; `db/migration-postgres/` es el dialecto PostgreSQL)
  src/test/java/                        suite de integración (MockMvc + contexto real + H2)
apps/web-angular/                    SPA — Angular 22 standalone + signals
  src/app/core/        35 servicios y utilidades + 28 specs (fachadas HTTP `ForumApi`, `ModerationApi`, `SafetyApi`); models/ (api.models.ts reexporta moderation.models.ts y export.models.ts)
  src/app/features/    23 pantallas, todas de carga perezosa
  src/app/shared/      22 componentes y directivas reutilizables + 3 utilidades (rich-text, acciones de moderación, ilustraciones)
  src/styles/          styles.scss (tokens y base) + _fonts, _editor, _profile-social y _console
  src/assets/fonts/    Instrument Sans y Fraunces (variables, subconjunto latino, OFL 1.1) — docs/DESIGN.md
technical-audit-rs/                  módulo EXTERNO de auditoría técnica (Rust, sin crates)
  src/console/         consola web de exploración embebida en el binario (HTML, CSS, JS)
  src/query.rs         lenguaje de consulta de la consola, analizado en el servidor
  src/ui/              consola de terminal a pantalla completa (lienzo, ANSI, gráficas)
  src/mysql.rs         cliente del protocolo MySQL, opcional (ADR 0008)
  examples/demo.rs     cuadro de mando de ejemplo: `make audit-rs-demo`
  desktop/             aplicación gráfica de escritorio (Java 21 + Swing, solo JDK): `make audit-desktop-run`
  desktop/packaging/   icono del instalador de Windows (.exe por jpackage: `scripts\audit-desktop-installer.ps1`)
tools/                               10 herramientas propias (9 en Python, 1 en Zig)
  a11y-audit/          contraste WCAG AA de los tokens del tema
  ui-audit/            medición de la interfaz real en Chromium sin cabeza
  i18n-map/            claves `| t` de la SPA y textos Java de la API frente a sus diccionarios; cobertura y envoltura
  api-surface-map/     cruza frontend, backend y docs/API.md (rotas, sin documentar, fantasmas)
  audit-viewer/        consola del registro de auditoría, con redacción de datos
  deps-audit/          política sobre npm audit y sobre las dependencias Maven
  doctor/              diagnóstico del entorno (versiones, migraciones, config, puertos)
  guard/               auditor estático del repositorio (Zig, binario único)
  schema-map/          mapa del esquema a partir de las migraciones; genera docs/SCHEMA.md
  versioning/          versión SemVer en los cinco sitios, CHANGELOG y etiqueta
scripts/               PowerShell para Windows 10 (28 .ps1) + e2e/ (Puppeteer, multiplataforma)
scripts-agent-ai/      shell para Linux y macOS: build/test/checkstyle/run + bootstraps
docs/                  ARCHITECTURE.md, API.md, SCHEMA.md, BUNDLE-AUDIT.md, ROADMAP.md,
                       BACKLOG.md, TECHNICAL-AUDIT.md, security/ (auditorías) y adr/ (22 decisiones)
.github/               workflows/ (ci, release, deps-cache), actions/, scripts/,
                       ISSUE_TEMPLATE/, CODEOWNERS, SECURITY.md, dependabot.yml
deploy/                Dockerfile de la API y de la SPA, plantilla de nginx, compose.yml y scripts de backup
Makefile               33 objetivos de desarrollo (`make help`)
.guard                 política del auditor estático (clave = valor)
.deps-audit.json       política de dependencias (umbral, excepciones con caducidad)
.a11y-audit.json       política de contraste
LICENSE                GNU AGPL-3.0
CHANGELOG.md           historial de versiones (Keep a Changelog)
CONTRIBUTING.md        flujo de trabajo y calidad exigida
```

El inventario completo, con el recuento verificado de cada capa, está en
[`docs/TECHNICAL-AUDIT.md`](docs/TECHNICAL-AUDIT.md).

Los nombres de directorio dicen el **rol y el lenguaje** de cada pieza (y por qué, en
[`docs/adr/0001`](docs/adr/0001-estructura-del-monorepo.md)). Un directorio nuevo entra
con su README, sus pruebas y su trabajo en la CI en el mismo commit.

## Herramientas del proyecto

Software propio que no se despliega: ayuda a mantener el repositorio en orden y se
ejecuta en la máquina de quien desarrolla y en la CI. Son nueve. Todo es de biblioteca estándar (Python) o un binario único (Zig), sin
dependencias que arrastren `node_modules` ni instaladores. El detalle de cada una está en su
propio README; el catálogo con las reglas de la casa, en [`tools/README.md`](tools/README.md),
y el porqué de los lenguajes, en [`docs/adr/0002`](docs/adr/0002-lenguajes-de-las-herramientas.md).

| Herramienta | Lenguaje | Qué resuelve | Comando |
| ----------- | -------- | ------------ | ------- |
| [`tools/versioning`](tools/versioning/README.md) | Python | Que la versión sea la misma en `pom.xml`, `package.json`, el lockfile, el CHANGELOG y la insignia; cálculo de la siguiente y notas de release. | `make version-check` |
| [`tools/guard`](tools/guard/README.md) | Zig | Auditoría estática: secretos, credenciales literales, migraciones destructivas, restos de depuración, pruebas enfocadas, deuda y ficheros desmesurados. | `make audit` |
| [`tools/api-surface-map`](tools/api-surface-map/README.md) | Python | Cruza cada llamada del frontend con la ruta del backend que la sirve, y las rutas del backend con `docs/API.md`; una llamada rota, una ruta sin documentar o una fila fantasma hacen fallar la comprobación. | `make api-surface` |
| [`tools/deps-audit`](tools/deps-audit/README.md) | Python | Convierte `npm audit` y los avisos Maven (GitHub Advisory Database sobre `mvn dependency:list`) en un estado con política escrita: bloquea los avisos nuevos por encima del umbral y exige revisar los aceptados cuando caducan. | `make deps-check` |
| [`tools/schema-map`](tools/schema-map/README.md) | Python | Reproduce las migraciones Flyway y devuelve resumen, descripción por tabla y `docs/SCHEMA.md` con diagrama Mermaid; `compare` cruza H2 con PostgreSQL y `live` cruza las migraciones con el catálogo de un PostgreSQL que acaba de aplicarlas (`make postgres-migrate`). | `python3 -m serenity_schema_map check` |
| [`tools/doctor`](tools/doctor/README.md) | Python | Diagnóstico del entorno: versiones, secuencia de migraciones, configuración, artefactos y servicios vivos, con la reparación junto a cada hallazgo. | `python3 -m serenity_doctor --repo .` |
| [`tools/a11y-audit`](tools/a11y-audit/README.md) | Python | Contraste WCAG AA de los tokens del tema (claro, oscuro y modo calma), con política en `.a11y-audit.json`. | `python3 -m serenity_a11y_audit check` |
| [`tools/ui-audit`](tools/ui-audit/README.md) | Node | Mide la SPA real en un Chromium sin cabeza: botones hermanos con alturas o radios distintos, objetivos de menos de 24 px, desbordes y capturas de cada pantalla. Fuera de `make check` (necesita navegador y las dos apps). | `make ui-audit` |
| [`tools/i18n-map`](tools/i18n-map/README.md) | Python | Cruza las claves `'texto' \| t` y `t('texto')` de la SPA con `src/assets/i18n/*.json`, y los textos que emite la API (`new XException("…")`, `message = "…"`, `build(HttpStatus.X, "…")`) con `apps/api-java/src/main/resources/i18n/*.json`: claves sin traducir, entradas huérfanas, marcadores que no coinciden, pantallas a medias y literales concatenados con variables fallan; `report`/`server-report` miden la cobertura y `wrap` envuelve una plantilla nueva. | `make i18n-check` |
| [`tools/audit-viewer`](tools/audit-viewer/README.md) | Python + Tkinter | Lee el registro de auditoría (API o volcado), lo filtra, lo resume, lo exporta y lo redacta para poder compartirlo. | `python3 -m serenity_audit_viewer stats --demo` |

```bash
make tools-setup            # Zig, Ruff y ShellCheck, en un entorno aislado
make help                   # catálogo de los 33 objetivos
make tools-test             # 241 pruebas de las herramientas de Python
```

## API REST

Contrato completo y ejemplos en [`docs/API.md`](docs/API.md). La superficie real, contada
sobre el código, son **35 controladores y 198 endpoints** (91 `GET`, 69 `POST`, 19 `PUT`,
19 `DELETE`); son cifras que mueven cada cambio, así que la referencia es la herramienta
que las mide y no este párrafo. `make api-surface` comprueba en cada push que cada llamada
del frontend tiene su ruta en el backend y que `docs/API.md` lista exactamente las rutas que
existen; hoy no hay ninguna rota, ninguna sin documentar y ninguna fantasma. Resumen de familias:

| Área            | Endpoints (base `/api`)                                        |
| --------------- | -------------------------------------------------------------- |
| Auth            | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`      |
| Foros           | `GET /categories`, `POST /categories/{slug}/threads`           |
| Hilos           | `GET/PUT/DELETE /threads/{id}`, prefijos, etiquetas, watch     |
| Mensajes        | `POST/PUT/DELETE /posts/{id}`, likes, citas, edit-history      |
| Miembros        | `GET /members`, `/members/{username}`, `PUT /members/me`       |
| Cumpleaños      | `GET /members/birthdays?windowDays=7`                          |
| Foro (config)   | `GET /site` (público), `PUT /admin/site` (ADMIN)               |
| Baja de cuentas | `DELETE /admin/users/{username}` (ADMIN; el equipo protegido)  |
| Social          | `follow`, `ignore`, menciones, muro (`/members/{u}/posts`)     |
| Mensajería      | `GET/POST /conversations`, `POST …/messages`                   |
| Notificaciones  | `GET /notifications`, `POST …/read`, `DELETE …/{id}`           |
| Trofeos         | `GET /trophies`, `/leaderboard`                                |
| Moderación      | `GET/POST /reports`, `POST /sanctions`, `GET /moderation/related` |
| Presencia       | `GET /presence/online`                                         |
| RSS             | `GET /feed/rss.xml` (público)                                  |

## Calidad y CI

> **GitHub Actions está desactivado (2026-09-22).** Los tres flujos de
> `.github/workflows/` conservan sus trabajos intactos pero solo se lanzan a mano
> (`workflow_dispatch`): la cuenta tiene la facturación de Actions bloqueada y cada
> push dejaba una ejecución roja al nacer que no decía nada del código. **La puerta
> de calidad es `make check`** (Linux/macOS) o `scripts\check.ps1` (Windows), que
> ejecutan los mismos pasos en la máquina de quien desarrolla; el resultado se anota
> en el CHANGELOG de cada versión. Para reactivar la CI basta con restaurar los
> disparadores comentados en la cabecera de cada workflow.

Cuando está activa, **cada push, en cualquier rama**, publica un estado por
verificación: la rama se pone verde cuando pasan todos. El reparto y el porqué
están en [`docs/adr/0004`](docs/adr/0004-estados-de-ci.md).

| Estado | Qué comprueba |
| ------ | ------------- |
| `Cambios del push` | Decide si el E2E puede aportar algo y si el push toca la aplicación |
| `mvn build` | Compila la API; Checkstyle (Sun checks adaptadas, sin avisos) va incluido en la fase `validate` |
| `Tests Java (JUnit + MockMvc)` | 528 pruebas de integración sobre el contexto real con H2, con la cobertura de JaCoCo en el resumen (artefacto `cobertura-api`) y su suelo (líneas ≥ 85 %, ramas ≥ 65 %; ADR 0023) |
| `Vía offline (sin Maven)` | Compila con `javac` contra el bundle de `ci/deps-cache` y ejecuta la misma suite (falla si no descubre ninguna prueba) |
| `PostgreSQL 16 (migraciones y recorrido real)` | Arranca la aplicación entera contra el motor de producción (contenedor de servicio): las 56 migraciones del dialecto, `ddl-auto: validate`, el barrido de todos los GET y las tres historias de escritura (miembro, moderación, administración: unos 110 pasos, todos 2xx). En local, `make postgres-smoke` levanta un PostgreSQL efímero sin Docker |
| `Tests Web (Jest)` | 731 pruebas de la SPA en 112 suites, con la cobertura en el resumen del flujo |
| `Build web (Angular)` | Build de producción sin warnings, con el mismo script que `make web-build` dentro de `make check` (AOT comprueba las plantillas; `make web-typecheck` adelanta en tres segundos los errores de tipos que Jest no ve). Las métricas del build —inicial bruto y transferido, trozos perezosos, tiempo— van al resumen del flujo y al artefacto `metricas-web` (`.github/scripts/metricas_web.py`) |
| `Lint web (ESLint)` | Estilo de TypeScript y de las plantillas |
| `npm audit` | Política de dependencias (`.deps-audit.json`): bloquea los avisos nuevos sobre el umbral y exige revisar las excepciones caducadas |
| `Avisos Maven (GitHub Advisory DB)` | La misma política sobre los jars del backend: `mvn dependency:list` cruzado con la GitHub Advisory Database (ADR 0022) |
| `Versión (SemVer)` | Los cinco sitios cuadran y, si el push toca `apps/`, la versión sube |
| `Herramientas (Python y Zig)` | Pruebas de las herramientas, Ruff y ShellCheck (`TOOLS_STRICT=1`: si faltan, falla), pruebas del auditor, auditoría estática (`tools/guard --strict`: los avisos también bloquean), superficie API cruzada, esquema reproducido y paridad, migraciones aplicadas en un PostgreSQL 16 real con el catálogo cotejado (`make postgres-migrate`, sin JVM), contraste WCAG AA, diccionarios de la interfaz sincronizados (`make i18n-check`), variables de despliegue reenviadas por compose (`make deploy-env-check`), configuración de nginx renderizada y aceptada por `nginx -t` (`make nginx-check`), compatibilidad hacia Spring Boot 4 (`make boot4-readiness`, ADR 0029) y el cableado de las propias puertas (`make gates-check`) |
| `Módulo de auditoría técnica (Rust)` | Clippy `-D warnings`, `rustfmt` y las pruebas del módulo, con `AUDIT_RS_STRICT` para que un toolchain ausente falle en vez de saltarse |
| `Aplicación de escritorio de la auditoría (Java 21 + Swing)` | Checkstyle con las reglas de la API y 28 pruebas JUnit en modo headless; las capturas PNG que pintan se publican como artefacto. Después, la parte portátil del instalador: JAR + runtime `jlink` + imagen `jpackage` (`make audit-desktop-package`) |
| `Herramientas en Python 3.10 / 3.13` | El suelo de versiones que prometen los `pyproject` (la matriz publica dos estados) |
| `E2E navegable (Puppeteer)` | 11 flujos críticos (portada, registro, login, hilo con encuesta, marcadores, Escape en diálogos, moderación, automoderación, tablas de administración, tema y cierre de sesión) contra un entorno real |
| `Resumen de la verificación` | Los anteriores en un solo estado |

> **Ninguna puerta queda hueca.** Cada trabajo cuelga del `Resumen` (también el
> de escritorio, que hasta la 2.104.2 fallaba sin que el veredicto lo contara),
> todo `make` de la CI es requisito de `make check` y los lints opcionales corren
> con `TOOLS_STRICT=1`; `make gates-check` lo comprueba en cada push.

En local, `make check` ejecuta lo mismo sin navegador y `make check-all` añade
la suite E2E (con una API y una SPA arrancadas). Todo lo que la CI publica se
puede reproducir en la máquina de quien desarrolla:

```bash
make help          # catálogo de objetivos
make check         # API, web (tipos, tests, lint, build), dependencias, herramientas, auditoría y cableado de puertas
make check-all     # lo anterior + E2E en navegador
```

Detalles: la suite E2E vive en `scripts/e2e` (cada fallo deja un pantallazo en
`scripts/e2e/artifacts/`; ver su README) y el tamaño del build de producción
está auditado en `docs/BUNDLE-AUDIT.md`. Las dependencias de Maven se cachean en
la rama `ci/deps-cache` (`deps-cache.yml`) para poder compilar sin Maven Central.

## Organización de las ramas

El flujo es **rama de trabajo → `desarrollo` → `main`**, y las etiquetas salen solas al
llegar a `main` (`release.yml`; su segundo trabajo, `instalador-windows`, construye en un
runner Windows el `.exe` de la aplicación de escritorio y lo adjunta a la release). Estado
comprobado sobre el remoto el 2026-09-20:

| Rama | Commits | Versión | Último commit | Papel |
| ---- | ------- | ------- | ------------- | ----- |
| `desarrollo` | 212 | 2.21.0 | 2026-09-20 | **Rama de integración activa.** Todas las rondas de trabajo se fusionan aquí. |
| `main` | 38 | 2.16.0 | 2026-09-13 | Rama por defecto del repositorio y disparador del release. **Va cinco versiones por detrás de `desarrollo`.** |
| `arena/*` | — | 2.21.0 | 2026-09-20 | Ramas de trabajo de una ronda. Se abren contra `desarrollo`, nunca contra `main`. |
| `ci/deps-cache` | 1 | — | 2026-09-13 | Artefacto de máquina: el bundle de JARs y el JDK portátil que consume `scripts-agent-ai/bootstrap-deps.sh`. No es código y la CI la ignora (`branches-ignore`). |
| `dependabot/*` (8) | 39 | — | 2026-09-13 | Propuestas de Dependabot. Todas salen del mismo punto de `main`. |

**Sobre las ramas `dependabot/*`.** `dependabot.yml` no declara `target-branch`, así que
Dependabot apunta a la rama por defecto (`main`). Las ocho propuestas abiertas —entre ellas
dos saltos mayores, Spring Boot `3.5.4 → 4.1.1` y Angular `19.2 → 22.1`— están calculadas
sobre `main` 2.16.0, no sobre `desarrollo` 2.21.0. Antes de fusionarlas hay que
rebasesarlas o regenerarlas; el análisis está en
[`docs/TECHNICAL-AUDIT.md`](docs/TECHNICAL-AUDIT.md), apartado 6.

**Etiquetas.** Hay 24, de `v1.0.0` a `v2.16.0`. Faltan `v2.17.0`–`v2.21.0`: `release.yml`
solo etiqueta al llegar a `main`, y esas cinco rondas todavía viven en `desarrollo`. El
propio workflow lo reconoce en su comentario de cabecera («las últimas versiones se
quedaron sin ella»).

**Ramas que ya no existen.** El historial de `main` conserva fusiones desde una rama
`integracion` que ya no está en el remoto: era un paso intermedio del flujo antiguo. No
queda ninguna rama huérfana ni abandonada en el remoto.

## Políticas del proyecto

### Versionado (SemVer)

- `MAJOR.MINOR.PATCH`: **patch** en cada ronda de mejoras internas, **minor** al añadir
  funcionalidad visible, **major** ante cambios que rompan la API o las migraciones.
- La versión vive en **cinco sitios** —`apps/api-java/pom.xml`,
  `apps/web-angular/package.json`, `package-lock.json`, la insignia de este README y este
  historial ([`CHANGELOG.md`](CHANGELOG.md))— y se actualiza en cada push que cambia algo
  funcional. La coherencia entre los cinco la verifica
  [`tools/versioning`](tools/versioning/README.md) (`make version-check`), que además
  calcula la siguiente versión, escribe la entrada del CHANGELOG y crea la etiqueta Git.

### Estabilidad de dependencias (anti-cambio constante)

- **Versiones exactas y mínimas**: el `pom.xml` solo declara los starters de Spring Boot,
  Flyway y H2 — el soporte de sesiones firmadas (HS256), el limitador de peticiones y las
  cabeceras de seguridad son código propio, sin librerías de terceros; el frontend usa
  `package-lock.json` siempre con `npm ci`. Ninguna gama `LATEST`/`^` flotante en el camino
  de build.
- **Actualizaciones deliberadas**: se suben versiones cuando hay motivo (seguridad, bug),
  nunca por rutina; cada salto se prueba con la batería completa antes de aceptarse.
- **Bundle offline**: `scripts-agent-ai/bootstrap-deps.sh` puede reconstruir el entorno de dependencias
  desde la rama `ci/deps-cache`, de modo que el proyecto compila incluso sin Maven Central.
- **Tecnologías longevas**: Java LTS 21, Angular en su línea LTS de soporte, H2 como base
  embebida sin servidores externos. Nada de frameworks de moda: dos pilares (Spring, Angular).

### Commits y migraciones

- Mensajes de commit detallados (`feat:`, `fix:`, `docs:`, `chore(release):`) con cuerpo que
  explica el qué y el por qué.
- Todo cambio de esquema es una **migración Flyway nueva** (`V{n}__*.sql`), nunca un edit de una
  anterior: las bases existentes se actualizan solas al arrancar.

## Solución de problemas

| Problema | Solución |
| -------- | -------- |
| `mvn` no disponible o sin red | Usa los scripts (`scripts-agent-ai/api-build.sh` + `scripts-agent-ai/api-run.sh`) tras `scripts-agent-ai/bootstrap-deps.sh`. |
| `java: command not found` pero el bundle está restaurado | El JDK portátil vive en `~/tools/jdk21`, fuera del PATH: `export PATH="$HOME/tools/jdk21/bin:$PATH"`. Los `scripts-agent-ai/api-*.sh` ya lo buscan ahí solos. |
| Puerto 8080 ocupado | `scripts-agent-ai/api-run.sh 9090` (y ajusta el proxy en `apps/web-angular/proxy.conf.json`). |
| El frontend no llega a la API | Arranca la API primero; `npm start` proxifica `/api` a `http://localhost:8080`. |
| `Schema-validation: missing table [event_journal]` | Ejecuta `mvn clean spring-boot:run` en `apps/api-java`: pueden quedar entidades antiguas en `target/classes`. **No borres la base de datos**. Véase [diagnóstico de arranque](docs/API-STARTUP.md). |
| Otros errores de esquema o Flyway | Conserva una copia de seguridad de `data/` con la API detenida y revisa la causa concreta y las migraciones. No uses `ddl-auto: update`, `flyway repair` ni borres datos como solución genérica. |
| `npm ci` falla por Node antiguo | Instala Node 22 (`engines` del proyecto). |
| `make audit` dice que falta el compilador | `make tools-setup` instala Zig, Ruff y ShellCheck en un entorno aislado. |
| Los objetivos `audit-rs-*` se saltan con un aviso | Falta el toolchain de Rust: `make audit-rs-setup` (o `scripts-agent-ai/bootstrap-rust.sh`). |
| La consola de auditoría no abre ventana | Falta Tkinter (`python3-tk` en Debian/Ubuntu): `stats`, `export` y `pii` no lo necesitan. |
| No sabes qué falta en el entorno | `PYTHONPATH=tools/doctor/src python3 -m serenity_doctor --repo .` lo diagnostica todo y dice cómo arreglarlo. En Windows: `.\scripts\check-deps.ps1`. |
| En Windows, los `.ps1` no se ejecutan | La política de ejecución está en `Restricted`. Una vez: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| En Windows falta Zig o ShellCheck | No se pueden instalar desde este proyecto: sus bootstraps solo reparten binarios de Linux y macOS. Esas dos puertas se ejecutan en la CI; `check.ps1` las lista como «NO COMPROBADO». |

## Licencia

GNU Affero General Public License v3.0 — ver [`LICENSE`](LICENSE). El proyecto es
software libre: se puede usar, estudiar, modificar y redistribuir; quien lo ofrezca como
servicio en red debe publicar también el código de la versión que ejecuta (sección 13).
Los motivos y las alternativas consideradas están en
[`docs/adr/0003`](docs/adr/0003-licencia-agpl.md).

Las contribuciones se aceptan en las mismas condiciones, sin firmar ningún acuerdo
adicional: ver [`CONTRIBUTING.md`](CONTRIBUTING.md).
