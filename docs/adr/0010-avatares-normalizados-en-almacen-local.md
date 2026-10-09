# ADR 0010: avatares normalizados en almacenamiento local

- **Estado:** aceptada
- **Fecha:** 2026-10-04
- **Decide:** guardar la imagen de perfil fuera de la base de datos, con una clave aleatoria y un formato único

## Contexto

Serenity mostraba iniciales en todos los avatares. La primera versión de imágenes
necesita ser segura frente a nombres y tipos de archivo aportados por el navegador,
no puede convertir la base H2 en un almacén binario y debe funcionar en el despliegue
Docker que ya existe, sin introducir un SDK de proveedor.

## Decisión

- `users.avatar_key` guarda únicamente una clave generada por el servidor, con forma
  UUID más `.jpg`. La clave no entra en ningún DTO público.
- El archivo vive en `serenity.storage.avatar-directory`: `./data/avatars` en
  desarrollo y `/app/data/avatars` en producción. El volumen `serenity-data` cubre
  tanto H2 como esa carpeta.
- ImageIO inspecciona el formato real, no el `Content-Type` ni el nombre original.
  Solo se aceptan PNG, JPEG y GIF; antes de decodificar se comprueban 4.194.304
  píxeles como máximo. La salida siempre es RGB JPEG, con un máximo de 512 px en su
  dimensión mayor y 1 MiB después de optimizar.
- `PUT /api/members/me/avatar` y `DELETE /api/members/me/avatar` son operaciones
  autenticadas. `GET /api/members/{username}/avatar` es público como el perfil,
  responde únicamente el JPEG normalizado y devuelve 404 cuando no hay imagen.
  `MemberCard` y `SelfUser` publican una `avatarUrl` relativa, nunca la ruta real.
- La migración V42 es aditiva e inmutable. La columna está excluida de Envers:
  el historial de perfil no debe contener una clave técnica de almacenamiento.
- La UI conserva las iniciales como fallback, permite reemplazar y eliminar desde
  Ajustes y añade una versión de caché solo a la respuesta local tras una subida.
  Nginx acepta 2 MiB para dejar margen a los límites multipart, aunque el archivo
  queda limitado a 1 MiB por la API.

## Alternativas descartadas

- **BLOB en `users`:** acopla el tamaño de la base y sus copias a un contenido que
  se sirve como recurso binario; además hace más costosa la futura migración a S3.
- **Guardar el original con su extensión:** conserva metadatos y formatos que el
  servidor no necesita, y convierte el nombre/extensión en una superficie de
  validación. La re-encoding elimina esa superficie.
- **S3 compatible desde la primera versión:** añade credenciales, SDK y una
  dependencia operacional antes de que haya una necesidad de escalar el volumen.
  El servicio de almacenamiento queda aislado para poder sustituirlo cuando haya
  más de una instancia o el volumen compartido deje de ser suficiente.

## Consecuencias

El despliegue de una sola instancia es sencillo y el backup del volumen conserva
la base y las imágenes. Varias instancias necesitan compartir `/app/data` o llevar
el almacenamiento a un servicio de objetos; esa es la evolución prevista, no una
razón para introducir una dependencia ahora. Un fallo o ausencia del archivo no
rompe el perfil: la API responde 404 y Angular vuelve a las iniciales. La limpieza
de un archivo antiguo es tolerante a fallos; la clave de base sigue siendo la
fuente de verdad.
