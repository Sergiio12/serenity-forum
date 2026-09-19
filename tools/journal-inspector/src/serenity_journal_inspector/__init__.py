"""Inspector del diario de eventos unificado del foro Serenity (2.19.0+).

El foro centraliza en ``event_journal`` auditores de seguridad, acciones del
equipo, moderación y sistema: canales compartidos, IP y ``correlation_id``
común. Esta herramienta lo explora desde fuera —API en vivo o volcado
NDJSON—, con la vista que la consola web no agrupa: la cadena completa de un
``correlation_id`` a través de todos los canales.
"""

__version__ = "1.0.0"
