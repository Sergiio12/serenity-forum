# Serenity Forum

**Foro comunitario de salud mental** con la estructura, la estética y las funcionalidades de un
foro clásico XenForo (al estilo del foro de Hypixel): categorías con subforos, hilos fijados y
cerrados, prefijos y etiquetas, respuestas con me gusta, trofeos y títulos por puntos, perfiles
con muro, mensajería privada, moderación completa, cumpleaños y sindicación RSS.

El proyecto está pensado para **construirse y ejecutarse sin sorpresas durante años**: dependencias
fijadas al detalle, instalación guiada paso a paso y cero pasos manuales ocultos.

| Capa     | Tecnología                                                                     |
| -------- | ------------------------------------------------------------------------------ |
| Backend  | Java 21 · Spring Boot 3.5.4 · Spring Security (sesión HS256 propia) · Spring Data JPA · Flyway · H2 |
| Frontend | Angular 19 (standalone + signals) · SCSS                                        |
| Calidad  | JUnit 5 + MockMvc · Checkstyle · Jest · ESLint · GitHub Actions                 |

---

## Requisitos previos

| Herramienta | Versión   | Comprobación           |
| ----------- | --------- | ---------------------- |
| Java (JDK)  | 21        | `java -version`        |
| Node.js     | 22        | `node -v`              |
| npm         | ≥ 10      | `npm -v`               |
| Maven       | ≥ 3.9     | `mvn -v` (opcional *)  |

\* Maven solo es necesario si no usas el *bundle offline* de dependencias (ver abajo). El frontend
no necesita nada adicional: `npm ci` descarga todo desde el lockfile.

## Instalación y arranque

### 1. Obtener el código

```bash
git clone https://github.com/Sergiio12/ARENA-AI.git
cd ARENA-AI
```

### 2. Backend (Spring Boot, puerto 8080)

**Opción A — Maven (recomendada para desarrollo):**

```bash
cd backend
mvn spring-boot:run
```

**Opción B — Scripts del repositorio (compilan con `javac` contra un bundle local de JARs):**

```bash
# Solo si ya dispones del bundle offline (~/.m2/serenity); lo restaura desde la rama ci/deps-cache
scripts/bootstrap-deps.sh

scripts/build-backend.sh        # compila a backend/target/classes
scripts/run-backend.sh 8080     # arranca la API en el puerto 8080
scripts/test-backend.sh         # 122 tests de integración
scripts/checkstyle-backend.sh   # estilo de código
```

Con Maven: `mvn test`, `mvn checkstyle:check`.

La base de datos es **H2 embebida en fichero** (`backend/data/serenity.mv.db`): se crea sola en el
primer arranque y **Flyway aplica las 25 migraciones** de esquema automáticamente. Un seeder puebla
la base con un foro de demostración (categorías, hilos, respuestas, trofeos, mensajes, denuncias…)
solo cuando la base está vacía.

### 3. Frontend (Angular, puerto 4200)

```bash
cd frontend
npm ci          # NUNCA "npm install": el lockfile es la fuente de la verdad
npm start       # http://localhost:4200 (proxifica /api al 8080)
```

Otras órdenes útiles: `npm run build` (build de producción), `npm test` (Jest), `npm run lint`.

### 4. Cuentas de demostración

| Usuario    | Contraseña      | Rol    | Notas                                   |
| ---------- | --------------- | ------ | --------------------------------------- |
| `admin`    | `Serenidad2026` | ADMIN  | Acceso al panel de administración       |
| `EquipoSerenidad` | `Serenidad2026` | STAFF  | Miembro del equipo, cola de moderación  |
| `nube_tinta`      | `Serenidad2026` | MEMBER | Cumple años **hoy** (para el widget)    |
| `apuntes_y_cafe`   | `Serenidad2026` | MEMBER | Cumple años dentro de 3 días            |

---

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
- **Nodos leídos/no leídos**: cada nodo enciende un punto ámbar cuando tiene contenido más
  nuevo que tu última visita (invitado: nunca encendido); entrar en el foro lo marca como
  leído (`POST /api/categories/{slug}/visit`), igual que el clásico «mark read» de XenForo.
- **Contenido sensible (CW)**: al publicar un hilo o responder puedes marcar «Contenido
  sensible»; el mensaje queda cubierto por un aviso hasta que el lector pulsa «Mostrar».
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
  viendo …» (latido de presencia por navegación) y botón «Seguir» con la nota «Te sigue / No te
  sigue»; la barra lateral incluye también los **puntos de advertencia** acumulados.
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
- **Ignorar miembros**: lo ignorado no aparece en tu experiencia y no puede interactuar contigo;
  gestión desde Ajustes → Privacidad.
- **Autoridad del equipo**: el staff y la administración no pueden ser ignorados ni denunciados
  (regla aplicada por la API y reflejada en la interfaz), y el equipo no puede ignorar a nadie:
  su deber es ver toda la comunidad. Sus perfiles llevan galones («Equipo de moderación» /
  «Administración») y una tarjeta que explica su papel.
- **Tarjeta de miembro** al pasar el cursor: avatar, rango, estadísticas y accesos rápidos.
- **Rachas de trofeos**: los trofeos se otorgan solos por hitos (mensajes, me gusta recibidos,
  tiempo de registro…), con escalera de títulos por puntos y página pública de trofeos.
- **Lista de miembros** con búsqueda, ordenación, staff al principio y filtro de conectados.
- **Conectados ahora**: widget lateral y página con quién está en línea y el staff destacado.

### Comunicación

- **Mensajería privada** (conversaciones entre varios participantes, con inicio/respuesta).
- **Menciones** `@usuario` con aviso y enlace al perfil.
- **Notificaciones** en la campana y en su página (`/notificaciones`): cada aviso muestra un
  icono propio de su tipo (respuesta, me gusta, mención, seguidor, mensaje privado, aviso del
  staff), el **tiempo relativo** («ahora mismo», «hace 5 min», «hace 2 h»…) y las **no leídas
  destacadas** en negrita. Desde la campana se puede marcar todo como leído al instante y en la
  página cada fila se puede borrar por separado (`DELETE /api/notifications/{id}`); nada de esto
  recarga la página.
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
  dejar de vigilar, marcar notificaciones como leídas, borrar una notificación o enviar un
  mensaje privado actualizan la pantalla al momento con una actualización optimista que el
  backend confirma (y revierte si rechaza). Ninguna interacción ordinaria recarga la página.
- **Validaciones antes de la red**: los formularios (login, registro, nuevo hilo, encuestas…)
  comprueban en el cliente los mínimos de título, contenido y contraseña, así no se llama al
  backend en balde.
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
- **Registros del sistema**: la administración ve en «Admin → Registros del
  sistema» los errores y anomalías que la plataforma detecta y persiste
  sola: errores inesperados de la API, inicios de sesión fallidos,
  accesos rechazados por seguridad y límites de frecuencia alcanzados.
  Cada incidente se revisa y se cierra (individual o en lote), con
  filtros por severidad y origen, tarjetas de las últimas 24 horas y
  traza técnica desplegable.
- **Notas del equipo**: el staff deja notas privadas sobre un miembro en
  su perfil (contexto, patrones, acuerdos); el miembro nunca las ve y
  cada alta o borrado queda en el registro de auditoría.
- **Consola de moderación** con lenguaje de centro de control: cabecera con contador en vivo
  (denuncias, sanciones, apelaciones), pestañas con icono y conteo, tarjetas de resumen
  navegables, filas de miembros con avatar y estados codificados por color.
- **Denuncias** de hilos, mensajes y muros con motivo; cola de revisión para el staff con
  confirmación en cada acción.
- **Cola de denuncias legible en el sitio**: cada tarjeta muestra el contenido denunciado
  (extracto de hasta 320 caracteres con los saltos de línea aplanados), quién lo escribió y
  cuándo, con aviso de contenido sensible y enlace directo al mensaje (`#post-{id}`). Un botón
  despliega la **ficha del autor** sin salir de la cola: puntos y avisos acumulados, notas del
  equipo, cuántas veces se ha denunciado su contenido y cuántas denuncias ha presentado, junto a
  sus sanciones y aislamientos activos.
- **Cierre por lotes**: las denuncias abiertas se seleccionan (una a una o todas de la página),
  se les pone una nota común y se resuelven o descartan de golpe (`POST /api/reports/bulk`,
  máximo 50 por lote). Las ya revisadas o inexistentes se omiten sin romper el lote, y cada
  veredicto queda auditado por separado.
- **Cuarentena anti-spam**: los primeros mensajes de una cuenta nueva quedan retenidos hasta
  que el staff los revisa (pestaña «Cuarentena»: aprobar publica, rechazar elimina y avisa al
  autor; todo auditado). Umbral configurable (`app.moderation.quarantine-first-posts`, 3 por
  defecto; el contenido semilla de demostración nunca se cuarentena).
- **Sanciones**: avisos con puntos, suspensión temporal (presets de 1 h a 30 días o duración
  exacta) y permanente, con levantado anotado y registro visible.
- **Edición y borrado** de contenido con motivos; cierre y fijado de hilos.
- **Barra de acciones uniforme por mensaje, estilo XenForo**: reaccionar, citar, compartir y un
  menú «…» con icono en la misma fila — tanto para miembros como para el staff, cuyas
  herramientas quedan alineadas con las de cualquier usuario (sin botones fuera de la fila).
  El menú «…» integra Editar, Eliminar, Copiar enlace y Anclar/Quitar fijado, cada entrada con
  su icono y las destructivas marcadas en rojo; abrirlo no desplaza el contenido.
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

- **Buscador global** (hilos, mensajes, miembros) que encuentra por **título del
  hilo, contenido de los mensajes, etiqueta y nombre del foro**: buscar «ansiedad»
  devuelve tanto el hilo etiquetado como las discusiones de ese foro. Si no hay
  resultados, la página sugiere las etiquetas más usadas. También admite
  resultados paginados y
  **búsqueda de todo el contenido de un miembro** (`/busqueda?author=usuario`,
  estilo «Find all content» de XenForo): lista sus discusiones y mensajes más
  recientes, con acceso desde el menú «Contenido» de cualquier perfil.
- **Novedades**: todo lo nuevo desde tu última visita; **hilos vigilados** con aviso de respuesta.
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
  **tira de pestañas** bajo la cabecera.
- **Marcadores** (bookmarks) privados con página propia.
- **Tabla de líderes**: top de miembros por puntos de trofeo y mensajes.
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
- **«Recuérdame» = solo autocompletar**: si marcas la casilla, el siguiente visitado de la
  pantalla de entrada rellena tu usuario y tu contraseña (guardadas ofuscadas, nunca en texto
  claro); la sesión caduca igualmente y el navegador no conserva ninguna sesión.
- **Cierre de sesión = limpieza total**: al salir se borran sesión, credenciales recordadas,
  borradores, contadores y cualquier dato privado del navegador, sin dejar rastro en el
  dispositivo.
- **Integridad de sesión multi-dispositivo**: cambiar la contraseña incrementa la versión del
  token (`token_version`) y **revoca al instante todas las sesiones emitidas**, mientras el
  dispositivo actual recibe una sesión nueva y continúa donde estaba. El login guarda la última
  IP de la cuenta, base de la herramienta de cuentas relacionadas del staff.
- **Modo de acceso privado**: un interruptor de administración cierra el foro entero detrás del
  login — un visitante sin cuenta solo ve la pantalla de entrada, la API devuelve 401 a todo lo
  demás (backend y frontend lo aplican) y el registro exige un **código de invitación**.
- **Invitaciones de un solo uso**: la administración genera códigos legibles (`XXXX-XXXX-XXXX`,
  sin caracteres confundibles), con nota, caducidad opcional, consumo automático al usarse y
  retirada instantánea; solo pueden canjearse una vez.
- **Muro antifuerza bruta**: límite de intentos por IP y por cuenta en el login (429 al
  superarlo) y de registros por IP; ventanas deslizantes en memoria, sin dependencias.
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

### Salud mental, el propósito del foro

- Categorías orientadas a bienestar (ansiedad, hábitos, desahogo, primeros pasos…) con normas
  visibles y páginas de ayuda con recursos.
- El tono visual (oscuro sereno por defecto, con tema claro disponible) y la moderación activa buscan un espacio seguro para hablar.

---

## Estructura del repositorio

```
backend/
  src/main/java/com/serenity/forum/
    auth/          login, registro, JWT, roles
    forum/         categorías y foros
    thread/        hilos, prefijos, etiquetas de hilo, vigilados
    post/          mensajes, citas, historial de ediciones, reacciones
    poll/          encuestas
    user/          miembros, perfiles, seguidores, ignorados, cumpleaños
    conversation/  mensajería privada
    notification/  notificaciones
    mention/       menciones
    trophy/        trofeos y títulos
    moderation/    denuncias y sanciones
    bookmark/      marcadores
    watch/         hilos vigilados
    presence/      conectados ahora
    search/        buscador
    stats/         estadísticas del sitio
    feed/          RSS 2.0
    profilepost/   muro del perfil
    edithistory/   revisiones de mensajes
    ignore/        miembros ignorados
    prefix/        prefijos de hilo
    tag/           etiquetas
    common/        utilidades compartidas
    config/        seguridad, semilla de datos, configuración
  src/main/resources/db/migration/   V1–V25 (Flyway)
  src/test/java/                     122 tests de integración (MockMvc)
frontend/
  src/app/core/        servicios de dominio (API, auth, estado) + modelos tipados
  src/app/features/    una carpeta por pantalla (home, thread, profile, settings…)
  src/app/shared/      componentes reutilizables (avatar, iconos SVG, diálogos…)
docs/                  API.md (contrato REST), ARCHITECTURE.md (decisiones)
scripts/               build/test/checkstyle/run del backend; e2e/ suite Puppeteer
docs/                  ARCHITECTURE.md, API.md, BUNDLE-AUDIT.md y ROADMAP.md
.github/               CI, plantillas de issues/PR, CONTRIBUTING y SECURITY
.github/workflows/     CI (build, tests, checkstyle, Jest, ESLint) y cache de deps
CHANGELOG.md           historial de versiones
```

## API REST

Contrato completo y ejemplos en [`docs/API.md`](docs/API.md). Resumen de familias:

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

- **Backend**: 122 tests de integración (MockMvc sobre el contexto real + H2 en memoria) y
  Checkstyle estricto (Sun checks, sin avisos).
- **Frontend**: build de producción sin warnings y ESLint sin errores.
- **E2E**: suite Puppeteer en `scripts/e2e` que recorre los flujos críticos
  (portada, registro, login, hilo con encuesta, marcadores, Escape en
  diálogos, moderación, tema y cierre de sesión) contra un entorno real en
  marcha. Ejecución: `cd scripts/e2e && npm install && npm test`; cada paso
  que falla deja un pantallazo en `scripts/e2e/artifacts/`. Ver
  `scripts/e2e/README.md`.
- **Auditoría de bundle**: `docs/BUNDLE-AUDIT.md` documenta el tamaño del
  build de producción (initial ≈ 121 kB transferidos, cero dependencias
  fuera del stack Angular) y los presupuestos de Angular.
- **GitHub Actions**: cada push compila backend y frontend, ejecuta tests y linters
  (`.github/workflows/ci.yml`). Las dependencias de Maven se cachean en la rama
  `ci/deps-cache` (`deps-cache.yml`) para builds reproducibles.

## Políticas del proyecto

### Versionado (SemVer)

- `MAJOR.MINOR.PATCH`: **patch** en cada ronda de mejoras internas, **minor** al añadir
  funcionalidad visible, **major** ante cambios que rompan la API o las migraciones.
- La versión vive en `backend/pom.xml`, `frontend/package.json` y este historial
  ([`CHANGELOG.md`](CHANGELOG.md)); se actualiza en cada push que cambia algo funcional y cada
  versión publicada recibe su etiqueta Git (`v1.0.0`).

### Estabilidad de dependencias (anti-cambio constante)

- **Versiones exactas y mínimas**: el `pom.xml` solo declara los starters de Spring Boot,
  Flyway y H2 — el soporte de sesiones firmadas (HS256), el limitador de peticiones y las
  cabeceras de seguridad son código propio, sin librerías de terceros; el frontend usa
  `package-lock.json` siempre con `npm ci`. Ninguna gama `LATEST`/`^` flotante en el camino
  de build.
- **Actualizaciones deliberadas**: se suben versiones cuando hay motivo (seguridad, bug),
  nunca por rutina; cada salto se prueba con la batería completa antes de aceptarse.
- **Bundle offline**: `scripts/bootstrap-deps.sh` puede reconstruir el entorno de dependencias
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
| `mvn` no disponible o sin red | Usa los scripts (`scripts/build-backend.sh` + `scripts/run-backend.sh`) tras `scripts/bootstrap-deps.sh`. |
| Puerto 8080 ocupado | `scripts/run-backend.sh 9090` (y ajusta el proxy en `frontend/proxy.conf.json`). |
| El frontend no llega a la API | Arranca la API primero; `npm start` proxifica `/api` a `http://localhost:8080`. |
| Base de datos en estado raro | Borra `backend/data/serenity.mv.db` y arranca: se recrea y siembra sola. |
| `npm ci` falla por Node antiguo | Instala Node 22 (`engines` del proyecto). |
