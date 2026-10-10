"""Mapa vivo del esquema de Serenity Forum.

Las migraciones Flyway (`V{n}__*.sql`) son la única fuente de verdad del
esquema; esta herramienta las lee en orden y reconstruye el estado actual
—tablas, columnas, claves, referencias, índices— para enseñarlo en texto,
informarlo en Markdown (`docs/SCHEMA.md`, regenerable con una orden) o
dibujarlo en Mermaid. Todo offline: el estado del esquema no necesita
levantar el foro ni tocar la base real.
"""

__version__ = "1.1.0"
