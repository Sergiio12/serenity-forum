//! Coincidencia de rutas con comodines, para las listas de exclusión del auditor.
//!
//! Zig no trae comparación de *globs* y aquí no hace falta traerse una librería:
//! bastan `*` (cualquier cosa menos la barra), `**` (cualquier cosa, barras
//! incluidas) y `?` (un carácter). Se implementa recursivo porque las rutas del
//! repositorio son cortas y el resultado se lee mejor.

const std = @import("std");

/// ¿Coincide `path` con `pattern`?
///
/// Los patrones se escriben como en `.gitignore` (`**/node_modules/**`), pero
/// sin negaciones: la lista de exclusiones del auditor es una lista blanca de
/// rutas ignoradas y ya.
pub fn matches(pattern: []const u8, path: []const u8) bool {
    return matchAt(pattern, path);
}

fn matchAt(pattern: []const u8, path: []const u8) bool {
    var p: usize = 0;
    var s: usize = 0;
    while (p < pattern.len) {
        const c = pattern[p];
        if (c == '*') {
            const double = p + 1 < pattern.len and pattern[p + 1] == '*';
            const rest = pattern[p + if (double) @as(usize, 2) else 1 ..];
            if (double) {
                // `**` también debe encajar con cero directorios: `a/**/b` casa con `a/b`.
                if (matchAt(rest, path[s..])) return true;
                if (rest.len > 0 and rest[0] == '/') {
                    if (matchAt(rest[1..], path[s..])) return true;
                }
                var i = s;
                while (i <= path.len) : (i += 1) {
                    if (matchAt(rest, path[i..])) return true;
                }
                return false;
            }
            var i = s;
            while (i <= path.len) : (i += 1) {
                if (matchAt(rest, path[i..])) return true;
                if (i < path.len and path[i] == '/') break; // `*` no cruza barras
            }
            return false;
        }
        if (s >= path.len) return false;
        if (c == '?') {
            if (path[s] == '/') return false;
            p += 1;
            s += 1;
            continue;
        }
        if (c != path[s]) return false;
        p += 1;
        s += 1;
    }
    return s == path.len;
}

/// ¿Coincide la ruta con alguno de los patrones?
pub fn matchesAny(patterns: []const []const u8, path: []const u8) bool {
    for (patterns) |pattern| {
        if (matches(pattern, path)) return true;
    }
    return false;
}

// ── Pruebas ─────────────────────────────────────────────────────────────────
const testing = std.testing;

test "los comodines simples no cruzan barras" {
    try testing.expect(matches("src/*.zig", "src/main.zig"));
    try testing.expect(!matches("src/*.zig", "src/otra/main.zig"));
}

test "el doble comodín cruza directorios" {
    try testing.expect(matches("**/node_modules/**", "tools/node_modules/x/y.js"));
    try testing.expect(matches("**/node_modules/**", "node_modules/x"));
    try testing.expect(!matches("**/node_modules/**", "tools/guard/src/main.zig"));
}

test "el doble comodín también encaja con cero directorios" {
    try testing.expect(matches("apps/**/*.json", "apps/package.json"));
    try testing.expect(matches("apps/**/*.json", "apps/web-angular/package.json"));
}

test "los patrones exactos y la interrogación" {
    try testing.expect(matches("Makefile", "Makefile"));
    try testing.expect(!matches("Makefile", "makefile"));
    try testing.expect(matches("V?.sql", "V1.sql"));
    try testing.expect(!matches("V?.sql", "V10.sql"));
}

test "matchesAny recorre la lista" {
    const patterns = [_][]const u8{ "**/target/**", "**/dist/**" };
    try testing.expect(matchesAny(&patterns, "apps/api-java/target/classes/x.class"));
    try testing.expect(matchesAny(&patterns, "apps/web-angular/dist/web/main.js"));
    try testing.expect(!matchesAny(&patterns, "apps/api-java/src/main/App.java"));
}
