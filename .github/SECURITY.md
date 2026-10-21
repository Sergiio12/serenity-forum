# Política de seguridad

## Versiones con soporte

| Versión | Soporte |
| --- | --- |
| 2.119.x | sí |
| < 2.119 | solo la última serie recibe correcciones de seguridad |

## Cómo reportar

El despliegue publica `/.well-known/security.txt` (RFC 9116) con este mismo
contacto, para quien encuentre el fallo en la web y no en el repositorio.

1. Abre un **informe de seguridad privado** desde GitHub
   (Security → Report a vulnerability) del repositorio.
2. No abras issues públicos con detalles de vulnerabilidades, ni pegues
   pruebas de concepto en issues o pull requests.

Qué incluir: versión afectada, pasos mínimos de reproducción, impacto
estimado y, si existe, propuesta de mitigación.

## Compromiso

- Acuse de recibo en un plazo de 72 horas.
- Evaluación y plan de corrección en una semana para fallos con impacto
  real (sesiones, escalada de permisos, XSS, inyección).
- Publicación de la corrección con entrada de CHANGELOG y créditos si el
  reporter lo desea.

## Áreas de interés particular

- El motor de markdown propio (`apps/web-angular/src/app/shared/rich-text.ts`):
  cualquier bypass de saneamiento es crítico.
- Sesiones JWT HS256 y segundo factor TOTP (`apps/api-java/src/main/java/
  com/serenity/forum/security/`).
- Limitador de tasa de login y validaciones de registro
  (`LoginRateGuard`, `AccessAdminController`).
- Aislamiento de conversaciones privadas y de contenido moderado
  (cuarentena no debe filtrarse en búsquedas ni listados).
- Cabeceras de endurecimiento y modo privado del foro
  (`SecurityHeadersConfig`, filtro de acceso).

## Notas de diseño relevantes

- «Recuérdame» guarda credenciales ofuscadas (no cifradas) en
  `localStorage` **por decisión de producto explícita**: la sesión expira
  igualmente y el autocompletado es la única función. Cualquier cambio
  debe discutirse antes.
- **Dependencias**: los avisos de seguridad se revisan en cada push
  (`npm audit` para la SPA y la GitHub Advisory Database para los jars del
  backend, ambos con la política de `.deps-audit.json`). Un aviso nuevo de
  gravedad alta o crítica bloquea la rama hasta que se arregle o se acepte por
  escrito, con motivo y fecha de revisión. Ver `tools/deps-audit/README.md` y
  la última auditoría completa en `docs/security/AUDITORIA-2026-10.md`.
- El backend nunca confía en ocultaciones de frontend: toda acción de
  moderación y de administración revalida permisos en el servidor.
