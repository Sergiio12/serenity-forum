# syntax=docker/dockerfile:1
#
# Imagen de la API de Serenity (Spring Boot, Java 21).
#
# Se construye desde la raíz del repositorio:
#
#   docker build -f deploy/api.Dockerfile -t serenity-api .
#
# Tres etapas, y solo la última acaba en la imagen:
#
#   1. `dependencies`  resuelve el árbol de Maven con el pom solo, para que un
#                      cambio en el código no vuelva a descargar las dependencias.
#   2. `build`         compila, pasa Checkstyle (fase `validate` del pom) y
#                      empaqueta el jar; después lo extrae por capas con el modo
#                      `tools` del propio Spring Boot, de modo que las
#                      dependencias (que casi nunca cambian) y las clases de la
#                      aplicación (que cambian en cada versión) viajen en capas
#                      de imagen distintas.
#   3. la final        un JRE 21 de Temurin, sin Maven ni fuentes, con un usuario
#                      sin privilegios y el volumen de datos de H2.
#
# La construcción exige acceso a Maven Central (lo hace la imagen `maven`
# oficial, no el bundle offline de `scripts-agent-ai/`, que existe para los
# entornos sin red). Las pruebas se saltan aquí porque la imagen no es la
# puerta de calidad: lo es `make check` antes de cada push (ADR 0009).

ARG MAVEN_IMAGE=maven:3.9-eclipse-temurin-21
ARG RUNTIME_IMAGE=eclipse-temurin:21-jre-noble

# ── 1. Dependencias ──────────────────────────────────────────────────────────
FROM ${MAVEN_IMAGE} AS dependencies
WORKDIR /workspace
COPY apps/api-java/pom.xml ./pom.xml
# `go-offline` no resuelve todos los plugins de todas las fases; el compilado
# de la etapa siguiente descarga lo que falte, pero lo grueso queda ya aquí.
RUN --mount=type=cache,target=/root/.m2/repository \
    mvn -B --no-transfer-progress -q dependency:go-offline

# ── 2. Compilación y extracción por capas ────────────────────────────────────
FROM dependencies AS build
COPY apps/api-java/checkstyle ./checkstyle
COPY apps/api-java/src ./src
RUN --mount=type=cache,target=/root/.m2/repository \
    mvn -B --no-transfer-progress package -DskipTests \
    && cp target/serenity-forum-api-*.jar application.jar \
    && java -Djarmode=tools -jar application.jar extract --layers --destination extracted

# ── 3. Imagen final ──────────────────────────────────────────────────────────
FROM ${RUNTIME_IMAGE}

LABEL org.opencontainers.image.title="Serenity Forum API" \
      org.opencontainers.image.description="API REST del foro de salud mental Serenity" \
      org.opencontainers.image.source="https://github.com/Sergiio12/serenity-forum" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

# Usuario sin privilegios con un directorio propio para la base de datos H2.
RUN groupadd --system serenity \
    && useradd --system --gid serenity --home-dir /app --shell /usr/sbin/nologin serenity \
    && mkdir -p /app/data \
    && chown -R serenity:serenity /app

WORKDIR /app

# Una capa por grupo, de la que menos cambia a la que más: cuando solo cambia
# la aplicación, el registro y el nodo reutilizan las tres primeras.
COPY --from=build --chown=serenity:serenity /workspace/extracted/dependencies/ ./
COPY --from=build --chown=serenity:serenity /workspace/extracted/spring-boot-loader/ ./
COPY --from=build --chown=serenity:serenity /workspace/extracted/snapshot-dependencies/ ./
COPY --from=build --chown=serenity:serenity /workspace/extracted/application/ ./

USER serenity

# Perfil de producción: sin secreto literal, sin datos de demo, sin mensajes de
# error internos (application-prod.yml). Sin SERENITY_JWT_SECRET y
# SERENITY_PUBLIC_BASE_URL la aplicación se niega a arrancar, a propósito.
# La ruta de H2 se ancla al volumen: `./data` relativo dependería del WORKDIR.
ENV SPRING_PROFILES_ACTIVE=prod \
    SERENITY_DB_URL="jdbc:h2:file:/app/data/serenity;MODE=LEGACY;AUTO_SERVER=FALSE" \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75.0 -Djava.security.egd=file:/dev/./urandom"

VOLUME ["/app/data"]
EXPOSE 8080

# `/api/health/ready` comprueba que la API puede obtener una conexión de base
# de datos. La imagen de Temurin trae `curl` (su Dockerfile lo instala junto a
# los certificados), así que la sonda no añade nada. `start-period` cubre el
# arranque de Spring y Flyway.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -fsS http://localhost:8080/api/health/ready || exit 1

ENTRYPOINT ["java", "-jar", "application.jar"]
