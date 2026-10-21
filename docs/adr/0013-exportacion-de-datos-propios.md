# ADR 0013: exportación de los datos propios del miembro

- **Estado**: aceptada
- **Fecha**: 2026-10-08
- **Decide**: qué puede descargar un miembro sobre sí mismo sin pedírselo a
  nadie, en qué forma, con qué límites y qué queda deliberadamente fuera

## Contexto

Serenity guarda lo que sus miembros escriben en un momento vulnerable: hilos,
respuestas, el muro, mensajes privados y un diario de ánimo. Hasta ahora, una
persona que quisiera llevarse eso —para conservarlo, para compartirlo con quien
le acompaña o para ejercer la portabilidad que le reconoce el RGPD (art. 20)—
tenía que escribir a la administración, que lo reunía a mano consultando la
base de datos. Eso es lento, depende de quién esté de guardia y expone a quien
atiende la petición a leer todo lo que la persona escribió.

La baja de cuenta ya existe (tumba lógica, V15) y es la otra mitad del
derecho sobre los propios datos. Faltaba la primera: verlos y llevárselos.

## Decisión

Se añade el paquete `com.serenity.forum.export` con un único endpoint,
`GET /api/members/me/export`, que responde un documento JSON descargable
(`Content-Disposition: attachment; filename="serenity-<usuario>-<fecha>.json"`,
`Cache-Control: no-store`) y un botón «Descargar mis datos» en Ajustes ›
Privacidad.

### Qué contiene

Solo lo que **la propia persona aportó**, en estas secciones:

| Sección           | Contenido                                                                  |
| ----------------- | -------------------------------------------------------------------------- |
| `profile`         | Nombre, correo, rol, bio, ubicación, firma, fecha de nacimiento, género, alta, contadores, si tiene 2FA y avatar |
| `settings`        | Las mismas preferencias que `GET /members/me/settings`                     |
| `threads`         | Hilos que abrió (título, foro, fecha, si fue retirado o espera revisión)   |
| `posts`           | Sus respuestas íntegras, también las retenidas y las de hilos retirados    |
| `wallPosts`       | Lo que escribió en muros (propio o ajenos), con el dueño del muro          |
| `wallComments`    | Sus comentarios bajo publicaciones del muro                                |
| `privateMessages` | **Solo sus mensajes** en cada conversación, con el asunto                  |
| `moodEntries`     | El diario de ánimo completo                                                |
| `bookmarks`       | Hilos guardados                                                            |
| `following`       | A quién sigue                                                              |

El documento lleva `format: "serenity-member-export/1"` para que un lector
sepa qué edición tiene delante si la forma cambia.

### Qué queda fuera, y por qué

- **Lo que escribieron otras personas**: las respuestas ajenas de un hilo, los
  mensajes del otro lado de una conversación privada, los comentarios de otros
  en su muro. Son datos personales de terceros; la portabilidad cubre los
  datos *que la persona interesada facilitó*, no los que recibió. Quien quiera
  conservar una conversación entera sigue teniendo la pantalla.
- **Notas del equipo, denuncias que le afectan, señales de apoyo y sanciones**:
  son el trabajo interno de moderación (ADR 0007, ADR 0012). Las sanciones ya
  se ven en el perfil; lo demás forma parte de una petición de **acceso**
  (art. 15), que sigue atendiéndose a mano porque exige ponderar la
  confidencialidad de quien denunció.
- **Direcciones IP, tokens, hash de contraseña, secreto TOTP y claves de
  almacenamiento**: son datos de seguridad de la plataforma, no contenido del
  miembro, y volcarlos en un fichero que viaja por correo o un USB solo
  añadiría riesgo.
- **Quién le sigue, quién le ignora**: decisiones de terceros.

### Límites

- **Tres descargas por día y cuenta** (`RateLimiter`, clave `export|<usuario>`,
  ventana de 24 h, `429` con el motivo). Es un fichero con el correo y todo lo
  escrito: si una sesión se ve comprometida, el límite acota el daño y deja
  rastro.
- **Cada sección se corta en 5000 filas** y lo dice (`truncated: true`,
  `count`). Ningún miembro real está cerca; el tope evita que una cuenta
  masiva convierta la descarga en una consulta sin fin. Si algún día ocurre,
  la SPA avisa y la administración completa el resto a mano.
- **Una consulta por sección**, con `join fetch` de lo que el DTO necesita y
  dentro de una transacción de solo lectura: el coste es O(filas), no O(filas
  × N+1).
- La descarga queda en `audit_log` como `data_exported`, visible en la consola
  de auditoría con la etiqueta «Datos propios descargados». La persona titular
  tiene así una forma de saber si alguien descargó sus datos con su sesión.

### Cómo llega al navegador

La SPA pide el JSON con la cabecera de sesión (un enlace plano no la llevaría)
y lo entrega con `saveTextFile`, el mismo mecanismo que la exportación de
auditoría. El nombre del fichero se forma en el cliente con el usuario y el
día de `exportedAt`, igual que lo haría el servidor.

## Consecuencias

- La portabilidad deja de depender de una persona con acceso a la base de
  datos, y quien atiende las peticiones ya no lee lo que no necesita leer.
- Las peticiones de **acceso completo** (incluido lo que otros escribieron
  sobre la persona o las notas del equipo) siguen siendo manuales; el ADR
  deja claro que es una decisión, no un olvido.
- Añadir un dato nuevo que el miembro aporte (una nueva sección del perfil,
  una nueva clase de contenido) implica añadirlo también aquí; la prueba
  `MemberExportFlowTest` fija la forma actual y el `format` versiona el
  documento.
- No hay migración: el export lee tablas existentes.

## Alternativas descartadas

- **Generar el fichero en segundo plano y avisar por correo.** Es lo que hacen
  las plataformas grandes porque sus exportaciones pesan gigabytes. Aquí un
  miembro muy activo cabe en unos cientos de kilobytes; una respuesta síncrona
  acotada es más simple, no necesita almacenamiento temporal ni caducidad de
  enlaces, y no deja copias del fichero en el servidor.
- **Formato CSV o ZIP con varios ficheros.** El contenido es anidado (hilo →
  respuesta, conversación → mensaje) y un solo JSON es más fácil de verificar,
  de versionar y de leer con cualquier herramienta. Si alguien lo pide, un
  conversor a CSV puede hacerse sobre el mismo DTO sin tocar el servidor.
- **Incluir las conversaciones completas.** Tentador por utilidad, descartado
  por respeto a la otra persona: ella no consintió que sus mensajes salieran
  del foro en un fichero ajeno.
- **Sin límite de frecuencia.** Un endpoint que devuelve el correo y toda la
  escritura de una cuenta es un objetivo natural para una sesión robada; tres
  por día cubre cualquier uso legítimo.

## Segunda ronda (2.104.0): la edición 2 añade lo que la persona hizo

La revisión que acompañó a la baja autoservicio (ADR 0018) comparó lo que la
baja borra con lo que la exportación entrega y encontró que la primera edición
se quedaba en *lo escrito*. La edición `serenity-member-export/2` añade el bloque
`activity`, con el mismo tope y la misma bandera `truncated` por sección:

- **`watchedThreads`, `watchedTags`, `ignoredMembers`**: lo que la persona decidió
  seguir o silenciar. Quién le sigue o le ignora sigue fuera (decisiones de terceros).
- **`pollVotes`, `reactions`, `thanks`**: su voto en cada encuesta (solo la propia
  persona ve su opción), sus reacciones y sus «gracias».
- **`appeals`** y **`reportsFiled`**: únicamente el texto que escribió, su estado y las
  fechas; las notas de resolución y de tramitación son trabajo del equipo (ADR 0007).
- **`trophies`**: lo que ganó y cuándo.

Se mantiene la exclusión de **direcciones de acceso y suscripciones push**: siguen
siendo datos de seguridad de la plataforma, no contenido de la persona, y un fichero
que viaja no debe llevarlos. Lo que sí cambia es su destino al borrar la cuenta:
desde esta versión la baja (ADR 0018) elimina también las direcciones de acceso, las
notificaciones recibidas con su historial, la lista de ignorados en ambos sentidos,
los trofeos y las marcas de visita por foro. Los votos, reacciones y «gracias» no se
borran: son parte de los hilos de otras personas, como los mensajes.

La SPA no interpreta el contenido; solo generaliza el aviso de recorte para que
cubra cualquier sección, esté en el nivel superior o dentro de `activity`.
