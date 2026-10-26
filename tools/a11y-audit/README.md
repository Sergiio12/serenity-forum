# `serenity-a11y-audit` — el contraste del tema, medido y sellado

Un foro de salud mental no puede pedirle el esfuerzo a nadie de *casi* poder
leer. El roadmap se proponía «accesibilidad AA auditada: contraste, foco,
navegación por teclado»; esta herramienta cubre el primer pilar con números,
no con buenas intenciones: calcula el **ratio WCAG 2.x** de cada pareja
texto/fondo que el foro usa de verdad, en **todos sus temas**, y falla la
comprobación si alguno baja del suelo AA (4.5:1 texto · 3:1 indicadores de
interfaz).

Es Python de biblioteca estándar, sin dependencias ni navegador.

## Uso

```bash
# Desde la raíz del repositorio: lee la política de .a11y-audit.json
PYTHONPATH=tools/a11y-audit/src python3 -m serenity_a11y_audit

# Informe para máquinas
PYTHONPATH=tools/a11y-audit/src python3 -m serenity_a11y_audit --format json

# Campos de formulario sin nombre accesible en las plantillas de la SPA
PYTHONPATH=tools/a11y-audit/src python3 -m serenity_a11y_audit fields [--templates DIR]
```

Salida `0` si la política se cumple, `1` con algún par por debajo del suelo
(o política caducada), `2` ante uso incorrecto — encadenable en la CI.

`fields` (U-55) recorre las plantillas `.html` y los componentes `.ts` (sin
pruebas) y lista cada `<input>`, `<textarea>`, `<select>` o `<app-post-editor>`
sin nombre: ni `<label for>` hacia su `id`, ni `<label>` alrededor, ni
`aria-label`/`aria-labelledby`/`title` (fijos o enlazados), ni `inputId`/`label`
en el editor. El placeholder no cuenta. Casillas, radios y campos ocultos
quedan fuera. Señala también (U-56) los `<button>` sin texto dentro (ni
interpolación, ni `<ng-content>`) que no lleven `aria-label`/`aria-labelledby`/
`title`, todo `role="dialog"` sin nombre y (U-71) toda `<table>` sin `caption`,
`aria-label` ni `aria-labelledby`. `make a11y-check` lo encadena tras el
contraste.

### Qué sabe hacer el motor (y qué no)

- **Temas materiales**: `light` (`:root`), `dark` (`html[data-theme='dark']`)
  y los dos temas derivados del **modo calma**, que compone sus tokens sobre
  cada base exactamente como hace el CSS (`calm-light`, `calm-dark`).
- **Tokens**: `--nombre: valor` por bloque, referencias `var(--x)` resueltas
  dentro del mismo tema, y literales de color (`#fff`…) en la política.
- **Colores**: `#rgb`, `#rrggbb`, `rgb()` y `rgba()` —el texto translúcido se
  **composita sobre el fondo**, lo mismo que haría el navegador—. Un fondo con
  alfa o un `color-mix` no se «inventa»: se reporta como *no computable* y
  fuera, porque antes que un número bonito está un número verdadero.
- **Política escrita fuera del código** (`.a11y-audit.json`, con la misma
  filosofía que `.deps-audit.json`): cada par declara el uso real que lo
  justifica («chips de tono aviso», «CTA primario»), su suelo, y la política
  completa **caduca** (`review-by`) para que alguien la pasee de nuevo.

### El día que se estrenó

La primera ejecución contra el CSS de verdad encontró y corrigió, en su misma
fase: chips dorados/mostaza a 3.3:1 en light, el CTA blanco a 3.97:1 en light
y **2.15:1 en dark**, el botón de marca a 3.36:1 en dark, y el modo calma
sobre light con enlaces a 3.25:1 y CTA a 2.6:1. Los arreglos fueron pequeños
tonos y un token nuevo (`--on-accent`, blanco en claro y grafito en oscuro),
y la política sella todos esos límites para que no se deslicen otra vez.

## Desarrollo

```bash
# Pruebas (unittest, biblioteca estándar, sin red)
cd tools/a11y-audit && python3 -m unittest discover -s tests -t .
```

Árbol: `wcag.py` (las fórmulas del estándar: luminancia, composición alfa y
ratio), `tokens.py` (lector de tokens SCSS y composición de temas),
`audit.py` (política y evaluación), `report.py` (texto/JSON) y `cli.py`.
