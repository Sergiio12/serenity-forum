# Serenity Forum

**Foro comunitario de salud mental** con la estructura, estética y funcionalidades de un foro
XenForo al estilo del foro de Hypixel: categorías con subforos, hilos fijados/cerrados, respuestas,
me gusta, sistema de trofeos y títulos por puntos, lista de miembros, buscador y seguimiento de
hilos ("watch").

| Capa    | Tecnología                                   |
| ------- | -------------------------------------------- |
| Backend | Java 21 · Spring Boot 3.5 · Spring Security (JWT) · Spring Data JPA · Flyway · H2 |
| Frontend| Angular 19 (standalone + signals) · SCSS     |
| Calidad | JUnit 5 + MockMvc · Jest · Checkstyle · ESLint |

## Estructura

```
backend/    API REST (Spring Boot)
frontend/   Aplicación web (Angular)
docs/       Documentación de arquitectura y decisiones
```

## Características principales

- Lista de foros por categorías con contadores de hilos/mensajes y último mensaje al estilo XenForo.
- Hilos con fijados (sticky), cierre (locked), paginación y contador de visitas/respuestas.
- Respuestas con botón de «me gusta», perfiles con rango, mensajes, puntos de trofeo y fecha de alta.
- Trofeos automáticos por hitos (mensajes, me gusta recibidos) y escalera de títulos por puntos.
- Registro/login con JWT, roles de usuario (`MEMBER`, `STAFF`, `ADMIN`) y moderación básica.
- Seguimiento de hilos, feed de «Novedades» y buscador (hilos, mensajes y miembros).
- **Kit de moderación completo**: denuncias con cola de revisión, suspensiones y
  silencios con jerarquía de roles, renombrar/mover/eliminar-restaurar hilos
  (borrado suave), creación y edición de foros, registro de auditoría y panel
  de resumen en `/moderacion` y `/admin`.
- **Sistema de diseño Stacks** (estética Stack Overflow): iconografía SVG plana
  propia (cero emojis en la interfaz), buscador global siempre visible en la
  cabecera, diseño fluido a todo el ancho, diálogos modales accesibles y
  densidad visual tipo tabla.
- Interfaz pulida: tema claro/oscuro persistente, migas de pan estilo XenForo,
  esqueletos de carga, modales de confirmación, denunciar mensajes, widget de
  miembros conectados y `Ctrl+Enter` para publicar.
- Sección de recursos y líneas de ayuda enfocadas a la salud mental.

## Desarrollo

```bash
# Backend
cd backend && mvn spring-boot:run             # http://localhost:8080/api

# Frontend
cd frontend && npm install && npm start        # http://localhost:4200 (proxia /api → :8080)
```

## Cuentas de demostración

Contraseña común: `Serenidad2026`.

| Usuario    | Rol    | Descripción                          |
| ---------- | ------ | ------------------------------------ |
| `admin`    | ADMIN  | Administrador del foro.              |
| `DraElena` | STAFF  | Psicóloga colaboradora.              |
| `Ana` … `Marcos` | MEMBER | Miembros con trofeos variados. |

## Verificación

El proyecto se valida en CI (`.github/workflows/ci.yml`) y en local:

```bash
# Backend: build + tests (21) + Checkstyle
cd backend && mvn verify && mvn checkstyle:check

# Frontend: build de producción + Jest + ESLint
cd frontend && npm run build && npm test && npm run lint
```

## Documentación

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — arquitectura, decisiones y estructura.
- [`docs/API.md`](docs/API.md) — referencia de la API REST.


> Nota: el entorno sandbox de este repositorio no tiene acceso directo a Maven Central; el
> workflow `.github/workflows/deps-cache.yml` publica un bundle de dependencias en la rama
> `ci/deps-cache` para permitir compilaciones locales offline. En un entorno normal no es
> necesario y puede ignorarse.
