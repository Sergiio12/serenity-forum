# `serenity-deps-audit` — política de dependencias

`npm audit` dice la verdad y no sirve para decidir: en un proyecto con Angular y
su cadena de herramientas, casi siempre encuentra algo, casi nunca es
explotable desde el foro, y **no hay forma de distinguir el aviso nuevo y grave
del ruido de siempre**. Un comando que siempre falla se acaba ignorando, y
entonces da igual que exista.

Esta herramienta convierte esa lista en un **estado de la CI con política
declarada**: los avisos nuevos por encima del umbral hacen fallar la
comprobación, y los ya conocidos están escritos uno a uno en
[`.deps-audit.json`](../../.deps-audit.json) con su motivo y **su fecha de
revisión**. Cuando la fecha pasa, la comprobación falla aunque no haya aparecido
nada nuevo: una excepción sin caducidad deja de ser una excepción y pasa a ser
un descuido.

Es Python de biblioteca estándar: el informe lo produce `npm audit`, no esta
herramienta.

## Uso

```bash
# El informe lo genera npm; aquí solo se juzga
cd apps/web-angular && npm audit --json > /tmp/audit.json

cd -
PYTHONPATH=tools/deps-audit/src python3 -m serenity_deps_audit check /tmp/audit.json \
    --policy .deps-audit.json
```

En la CI se ejecuta con el formato de GitHub, para que cada aviso sin aceptar
salga como anotación sobre la línea que toca:

```bash
npm audit --json | PYTHONPATH=tools/deps-audit/src \
    python3 -m serenity_deps_audit check - --policy .deps-audit.json --format github
```

| Opción | Qué hace |
| ------ | -------- |
| `--policy RUTA` | Política a aplicar (por defecto, `.deps-audit.json`). |
| `--format text\|md\|github` | Texto, tabla Markdown (resumen de la CI) o anotaciones. |
| `--today YYYY-MM-DD` | Fecha que se considera «hoy»: sirve para probar la caducidad. |
| `--quiet` | Solo el veredicto final. |

Códigos de salida: `0` política cumplida, `1` hay avisos que la incumplen (o la
política caducó), `2` informe o política ilegibles.

## La política

```jsonc
{
  "fail-at": "high",              // umbral: de esta gravedad en adelante, falla
  "review-by": "2027-06-30",      // revisión completa de esta política
  "accepted": [
    {
      "reason": "por qué se acepta, escrito para quien lo lea dentro de un año",
      "review-by": "2026-12-31",  // esta excepción caduca aquí
      "advisories": ["GHSA-xxxx-xxxx-xxxx"]   // avisos concretos, uno a uno
    }
  ]
}
```

Tres decisiones que son el sentido de la herramienta:

1. **Se aceptan avisos concretos, no paquetes.** `tar` tiene once avisos
   abiertos; aceptar «`tar`» entero aceptaría el duodécimo sin que nadie lo
   mire. Cada identificador entra con nombre y apellidos.
2. **Cada grupo lleva motivo y fecha.** El motivo se escribe para quien no
   participó en la decisión; la fecha obliga a volver a decidir.
3. **Lo aceptado que ya no aparece se señala.** Sin bloqueo (la lista se limpia
   cuando se quiera), pero se dice: una política llena de excepciones muertas
   deja de leerse.

## Verificación

```bash
python3 -m unittest discover -s tools/deps-audit -t tools/deps-audit   # 35 pruebas
```

Las pruebas cubren la lectura del informe de npm (incluidos los formatos raros
y los informes que no lo son), la deduplicación de avisos compartidos por varios
paquetes, los umbrales, la caducidad de las excepciones, la limpieza de la
política y los tres formatos de salida con sus códigos de salida.

## Estructura

```
src/serenity_deps_audit/model.py   lectura y normalización del informe de npm audit
src/serenity_deps_audit/policy.py  umbral, excepciones, caducidad y veredicto
src/serenity_deps_audit/cli.py     línea de órdenes y formatos de salida
```
