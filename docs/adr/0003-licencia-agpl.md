# ADR 0003 — Licencia AGPL-3.0

- **Estado**: aceptada
- **Fecha**: 2026-09-12
- **Decide**: la licencia del código del proyecto

## Contexto

Hasta ahora el repositorio no tenía `LICENSE`: sin licencia explícita, el código queda
«todos los derechos reservados» y nadie puede reutilizarlo con seguridad jurídica, ni
siquiera la propia comunidad que participa con parches. El foro es, además, un caso de
uso muy concreto: **software que normalmente se despliega para que lo usen otras
personas** (una comunidad de salud mental), no una biblioteca que se integra en un
programa ajeno.

## Decisión

El proyecto se publica bajo **GNU Affero General Public License, versión 3 (AGPL-3.0)**,
cuyo texto completo está en [`LICENSE`](../../LICENSE).

## Motivos

1. **Cubre el servicio en red.** La sección 13 de la AGPL obliga a quien ofrece el
   programa por red a facilitar el código fuente de la versión que ejecuta, incluidas las
   modificaciones. En un foro, quien administra el despliegue y quien participa en él son
   personas distintas; con una licencia permisiva, un foro modificado podría cerrarse sin
   que la comunidad vea los cambios. Con la AGPL, no.
2. **Mantiene las cuatro libertades para las usuarias finales**: usar, estudiar, modificar
   y redistribuir, con la misma obligación para quien distribuya versiones derivadas.
3. **Coherente con el dominio.** Proyecto de salud mental, datos sensibles, código
   auditable: cuanto más se pueda leer y corregir la implementación que se despliega,
   mejor.
4. **Compatible con las dependencias actuales** (Spring Boot, Angular y demás, en su
   mayoría Apache-2.0 o MIT, compatibles con la GPLv3 y por tanto con la AGPLv3). No hay
   código de terceros con licencia incompatible en el árbol.

## Alternativas consideradas

| Licencia | Por qué no |
| -------- | ---------- |
| **MIT / BSD-2** | Permisiva y de una línea, pero permite reempaquetar el foro y ofrecerlo como servicio sin devolver nada a nadie: el trabajo de la comunidad acabaría en un producto cerrado. |
| **Apache-2.0** | Añade una concesión explícita de patentes (nada desdeñable) pero sigue permitiendo el servicio cerrado: no cubre el caso de uso principal del proyecto. |
| **GPL-3.0 sin la cláusula de red** | Protege la distribución, no el uso como servicio: cualquiera puede modificarlo y ofrecerlo alojado sin publicar los cambios, que es justo el escenario del foro. |
| **Sin licencia (código privado de facto)** | Nadie puede contribuir con seguridad jurídica y no cumple el objetivo de un repositorio profesional y auditable. |

## Consecuencias

- Quien contribuya lo hace **en las mismas condiciones** (modelo *inbound = outbound*): no
  hace falta firmar ningún CLA. Se documenta en `CONTRIBUTING.md`.
- Los ficheros derivados de terceros mantienen su aviso de copyright original; el aviso
  del proyecto se añade cuando corresponda.
- Si alguna vez se distribuye un binario o un paquete, debe acompañarse del código fuente
  correspondiente (o de una oferta escrita de facilitarlo), como exige la licencia.
- La insignia de licencia del README y la sección «Licencia» reflejan esta decisión.
