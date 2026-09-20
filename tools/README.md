# Herramientas del proyecto

Software propio del foro que **no se despliega**: se ejecuta en la máquina de quien
desarrolla y en la CI. Ayuda a mantener el repositorio en orden y a leer lo que el foro
registra. No es código de la aplicación: si una herramienta crece hasta tener usuarios
finales, se muda a `apps/`.

| Herramienta | Lenguaje | Qué resuelve | Pruebas |
| ----------- | -------- | ------------ | ------- |
| [`versioning`](versioning/README.md) | Python | Mantiene la misma versión en los cinco sitios donde vive, calcula la siguiente, escribe el CHANGELOG y etiqueta el release. | `python3 -m unittest discover -s tools/versioning` |
| [`audit-viewer`](audit-viewer/README.md) | Python + Tkinter | Lee el registro de auditoría (API o volcado), lo filtra, lo resume, lo exporta y lo redacta para poder compartirlo. | `python3 -m unittest discover -s tools/audit-viewer` |
| [`deps-audit`](deps-audit/README.md) | Python | Convierte `npm audit` en un estado con política: umbral, excepciones con motivo y fecha de revisión. | `python3 -m unittest discover -s tools/deps-audit` |
| [`guard`](guard/README.md) | Zig | Auditoría estática del repositorio: secretos, credenciales literales, migraciones destructivas, restos de depuración, pruebas enfocadas, deuda y tamaño. | `zig build test` + `tests/golden.sh` |
| [`api-surface-map`](api-surface-map/README.md) | Python | Cruza cada llamada del frontend con la ruta del backend que la sirve; una llamada rota hace fallar la comprobación. | `python3 -m unittest discover -s tools/api-surface-map` |
| [`journal-inspector`](journal-inspector/README.md) | Python | Inspector del diario unificado: cola y filtros, resúmenes, cadena completa por `correlation_id` cruzando canales, exportación replicable y cierre de incidencias. | `python3 -m unittest discover -s tools/journal-inspector` |
| [`doctor`](doctor/README.md) | Python | Diagnóstico integral del entorno: versiones, migraciones Flyway, configuración, artefactos, puertos y servicios vivos, con la vía de reparación junto a cada hallazgo. | `python3 -m unittest discover -s tools/doctor` |
| [`schema-map`](schema-map/README.md) | Python | Mapa vivo del esquema: reproduce las migraciones Flyway y devuelve resumen, descripción por tabla, `docs/SCHEMA.md` con diagrama Mermaid y un guardián de anomalías para CI. | `python3 -m unittest discover -s tools/schema-map` |
| [`a11y-audit`](a11y-audit/README.md) | Python | Auditoría de contraste WCAG AA de los tokens del tema (light, dark y modo calma): ratio por uso real, política en `.a11y-audit.json`, fallo encadenable en CI. | `python3 -m unittest discover -s tools/a11y-audit` |

## Reglas de la casa

1. **Sin dependencias de ejecución.** Python, solo biblioteca estándar; Zig, solo su
   biblioteca estándar. Lo que no cabe ahí se replantea, no se instala. El único
   ingrediente externo es el compilador de Zig, que `scripts-agent-ai/bootstrap-tools.sh` trae como
   rueda de PyPI a un entorno aislado.
2. **Pruebas propias, siempre.** Una herramienta sin pruebas no entra en el repositorio.
   Se ejecutan con `make tools-test` y `make guard-test`.
3. **Códigos de salida utilizables.** `0` correcto, `1` hay hallazgos o desajustes, `2` uso
   incorrecto: así se pueden encadenar en la CI y en el `Makefile`.
4. **La política se escribe fuera del código.** El auditor lee `.guard`, la comprobación de
   dependencias lee `.deps-audit.json`, el versionado lee los ficheros del proyecto.
   Cambiar una regla es un cambio de datos revisable en el diff, no un cambio de programa, y
   las excepciones llevan motivo y fecha de revisión al lado.
5. **Los motivos, al lado de la regla.** Cada exclusión del `.guard`, cada regla de
   redacción y cada presupuesto lleva escrito por qué existe, en el mismo sitio donde se
   aplica.

El porqué de los lenguajes elegidos (y por qué no Rust, C o C++ hoy) está en
[`docs/adr/0002`](../docs/adr/0002-lenguajes-de-las-herramientas.md).
