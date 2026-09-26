#!/usr/bin/env bash
# Empaqueta la aplicación de escritorio de forma portátil: JAR ejecutable + runtime Java recortado
# con jlink + lanzadores. Es la mitad del instalador que sí se puede hacer en cualquier sistema; el
# .exe de Windows lo termina scripts/audit-desktop-installer.ps1 (jpackage) sobre estas mismas piezas.
#
# Resultado: technical-audit-rs/desktop/target/package/
#   ├── audit-desktop.jar         la aplicación
#   ├── runtime/                  Java mínimo (java.base, java.desktop, java.net.http, TLS, locales es/en)
#   ├── serenity-auditoria        lanzador POSIX
#   └── serenity-auditoria.cmd    lanzador Windows (para copiar la carpeta sin instalar)
#
# Necesita un JDK 21 COMPLETO con jlink y jmods (el portátil de bootstrap-deps.sh no los trae): se
# usa el `java` del PATH si lo tiene, y si no, JAVA_HOME. Con Maven en el PATH el JAR sale de
# `mvn package` (misma vía que Windows); sin él, se construye con las clases de audit-desktop-build.sh.
#
# Uso: scripts-agent-ai/audit-desktop-package.sh
source "$(dirname "$0")/lib.sh"
set -euo pipefail

cd "$AUDIT_RS_DIR/desktop"

# ── JDK con jlink ─────────────────────────────────────────────────────────────
JLINK=""
for candidate in "${JAVA_HOME:-}/bin/jlink" "$(command -v jlink || true)" "$JDK_DIR/bin/jlink"; do
  if [ -n "$candidate" ] && [ -x "$candidate" ]; then JLINK="$candidate"; break; fi
done
[ -n "$JLINK" ] || fail "No hay jlink: hace falta un JDK 21 completo (JAVA_HOME o en el PATH). El JDK portátil del bundle no lo trae."
JAVA_BIN="$(dirname "$JLINK")"
JMODS="$(dirname "$JAVA_BIN")/jmods"
[ -d "$JMODS" ] || fail "El JDK de $JAVA_BIN no trae jmods: jlink no puede recortar un runtime con él."
info "JDK con jlink: $JAVA_BIN"

# ── JAR ───────────────────────────────────────────────────────────────────────
VERSION="$(sed -n 's#.*<version>\([0-9][0-9.]*\)</version>.*#\1#p' pom.xml | head -1)"
OUT="target/package"
rm -rf "$OUT"
mkdir -p "$OUT"
if command -v mvn >/dev/null 2>&1; then
  info "mvn package (pom del módulo)…"
  mvn -B -q --no-transfer-progress -DskipTests -Dcheckstyle.skip=true package
  cp "target/audit-desktop-$VERSION.jar" "$OUT/audit-desktop.jar"
else
  info "Sin Maven: JAR a partir de las clases compiladas por audit-desktop-build.sh…"
  "$REPO_ROOT/scripts-agent-ai/audit-desktop-build.sh" >/dev/null
  # Sin la herramienta `jar` en el JDK portátil, el archivo se escribe con java.util.jar.
  cat > target/MakeJar.java <<'JAVA'
import java.io.*; import java.nio.file.*; import java.util.jar.*; import java.util.stream.*;
public class MakeJar { public static void main(String[] a) throws Exception {
  Manifest m = new Manifest(); m.getMainAttributes().put(Attributes.Name.MANIFEST_VERSION, "1.0");
  m.getMainAttributes().put(Attributes.Name.MAIN_CLASS, "com.serenity.audit.desktop.Main");
  Path root = Path.of(a[0]);
  try (JarOutputStream jar = new JarOutputStream(new FileOutputStream(a[1]), m); Stream<Path> s = Files.walk(root)) {
    for (Path p : (Iterable<Path>) s.filter(Files::isRegularFile)::iterator) {
      JarEntry e = new JarEntry(root.relativize(p).toString().replace(File.separatorChar, '/'));
      e.setTime(0L); jar.putNextEntry(e); Files.copy(p, jar); jar.closeEntry(); } } } }
JAVA
  "$JAVA_BIN/java" target/MakeJar.java target/classes "$OUT/audit-desktop.jar"
fi

# ── Runtime recortado ─────────────────────────────────────────────────────────
info "jlink: runtime mínimo…"
"$JLINK" --module-path "$JMODS" \
  --add-modules java.base,java.desktop,java.net.http,jdk.crypto.ec,jdk.localedata \
  --include-locales es,en \
  --strip-debug --no-header-files --no-man-pages --compress zip-6 \
  --output "$OUT/runtime"

# ── Lanzadores ────────────────────────────────────────────────────────────────
cat > "$OUT/serenity-auditoria" <<'SH'
#!/usr/bin/env bash
# Lanzador portátil: usa el runtime recortado que viene al lado.
here="$(cd "$(dirname "$0")" && pwd)"
exec "$here/runtime/bin/java" -Dfile.encoding=UTF-8 -jar "$here/audit-desktop.jar" "$@"
SH
chmod +x "$OUT/serenity-auditoria"
printf '@echo off\r\nsetlocal\r\nset "AQUI=%%~dp0"\r\n"%%AQUI%%runtime\\bin\\javaw.exe" -Dfile.encoding=UTF-8 -jar "%%AQUI%%audit-desktop.jar" %%*\r\n' > "$OUT/serenity-auditoria.cmd"

# ── Comprobación: el runtime arranca la aplicación de verdad ─────────────────
"$OUT/serenity-auditoria" --help >/dev/null || fail "El lanzador no arranca la aplicación con el runtime recortado."

# ── jpackage app-image: las mismas opciones comunes que el instalador de Windows ──
# Sirve para detectar aquí, en cualquier sistema, una opción que jpackage rechace
# (por ejemplo --license-file no vale con app-image) sin esperar al runner Windows.
if [ -x "$JAVA_BIN/jpackage" ]; then
  info "jpackage: imagen de aplicación (misma configuración base que el .exe)…"
  rm -rf target/jpackage-image
  "$JAVA_BIN/jpackage" --type app-image --name "Serenity Auditoria" \
    --app-version "$(sed -n 's#.*<version>\([0-9][0-9.]*\)[^<]*</version>.*#\1#p' "$API_DIR/pom.xml" | head -1)" \
    --vendor Serenity \
    --description "Auditoria tecnica del foro Serenity: explorador de incidentes y metricas" \
    --copyright "Serenity. Licencia AGPL-3.0." \
    --icon packaging/icon.png \
    --input "$OUT" --main-jar audit-desktop.jar --main-class com.serenity.audit.desktop.Main \
    --runtime-image "$OUT/runtime" \
    --java-options -Dfile.encoding=UTF-8 --java-options -Dsun.java2d.uiScale.enabled=true \
    --dest target/jpackage-image >/dev/null
  "target/jpackage-image/Serenity Auditoria/bin/Serenity Auditoria" --help >/dev/null \
    || fail "La imagen de jpackage no arranca."
  ok "jpackage app-image OK → technical-audit-rs/desktop/target/jpackage-image/Serenity Auditoria"
else
  warn "Este JDK no trae jpackage: se omite la imagen de aplicación (el runtime y el JAR sí están)."
fi
SIZE="$(du -sh "$OUT" | cut -f1)"
ok "PAQUETE OK → technical-audit-rs/desktop/target/package ($SIZE; jar + runtime + lanzadores)"
