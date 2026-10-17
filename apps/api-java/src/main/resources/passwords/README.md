# Contraseñas comunes (`common.txt`)

Lista que `PasswordPolicy` consulta al **establecer** una contraseña (registro,
cambio, restablecimiento): si el candidato, en minúsculas, o su raíz sin
dígitos ni símbolos por delante o detrás, está aquí, se rechaza con el mensaje
`TOO_COMMON` (ADR 0031).

- Origen: unión de `Passwords/Common-Credentials/10k-most-common.txt` y
  `Passwords/Common-Credentials/Pwdb_top-10000.txt` de
  [SecLists](https://github.com/danielmiessler/SecLists) (licencia MIT).
- Normalización: minúsculas, una por línea, sin duplicados, solo entradas de
  cinco caracteres o más (las más cortas ya las rechaza la regla de forma),
  ordenadas. 13 304 entradas.
- El fichero no admite comentarios: el cargador toma cada línea no vacía como
  una contraseña. La documentación va aquí.
- Para regenerarla: descargar las dos listas, `cat a b | tr 'A-Z' 'a-z' | awk
  'length($0) >= 5' | sort -u > common.txt`, y revisar el `diff`.

`.guard` aparta el fichero de las reglas de tamaño y de secretos: son
contraseñas filtradas a propósito, no nuestras.
