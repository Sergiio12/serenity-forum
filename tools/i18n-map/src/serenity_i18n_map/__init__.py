"""Mapa de la internacionalización del SPA de Serenity Forum.

El texto fuente de la interfaz está en español y hace de clave: una plantilla
escribe ``{{ 'Iniciar sesión' | t }}`` y el diccionario de cada idioma
(`src/assets/i18n/<idioma>.json`) da la traducción. Esta herramienta mantiene
las dos mitades sincronizadas sin levantar el frontend: extrae las claves que
usan las plantillas y los componentes, las cruza con los diccionarios (claves
sin traducir, entradas huérfanas), mide el texto que sigue sin pasar por el
pipe y envuelve plantillas nuevas para que el trabajo de traducir empiece
desde una lista y no desde cero. Desde 1.2.0 hace lo mismo con los textos que
emite el servidor Java (``server-check``, ADR 0027). Todo offline y con la
librería estándar.
"""

__version__ = "1.3.0"
