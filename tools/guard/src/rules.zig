//! El catálogo de reglas del auditor.
//!
//! Cada regla es una búsqueda textual sobre las líneas del fichero, más un
//! ámbito (qué ficheros mira) y una gravedad por defecto. Textual a propósito:
//! sin motor de expresiones regulares, el auditor es un binario sin
//! dependencias que recorre el repositorio entero en milisegundos.

const std = @import("std");
const glob = @import("glob.zig");

/// Gravedad de un hallazgo.
pub const Severity = enum {
    info,
    warning,
    err,

    /// Nombre en minúsculas, como se escribe en `.guard` y en las salidas.
    pub fn label(self: Severity) []const u8 {
        return switch (self) {
            .info => "info",
            .warning => "warning",
            .err => "error",
        };
    }

    /// Gravedad a partir del nombre escrito en la configuración.
    pub fn parse(text: []const u8) ?Severity {
        if (std.mem.eql(u8, text, "info")) return .info;
        if (std.mem.eql(u8, text, "warning") or std.mem.eql(u8, text, "warn")) return .warning;
        if (std.mem.eql(u8, text, "error")) return .err;
        if (std.mem.eql(u8, text, "off") or std.mem.eql(u8, text, "none")) return null;
        return null;
    }
};

/// Un patrón literal dentro de una regla, con su explicación.
pub const Pattern = struct {
    needle: []const u8,
    message: []const u8,
    /// Exige que el patrón sea una palabra completa: `XXX` no casa en `XXXX`.
    word_bounded: bool = false,
    /// Distingue mayúsculas: las marcas de deuda se escriben en mayúsculas, y
    /// «todo» en español no es un TODO.
    case_sensitive: bool = false,
};

/// Una regla: qué busca, dónde y con qué gravedad.
pub const Rule = struct {
    /// Identificador estable: se usa en `.guard`, en `--rule` y en las anotaciones.
    name: []const u8,
    severity: Severity,
    /// Una línea que explique qué problema señala, para `guard --list-rules`.
    why: []const u8,
    patterns: []const Pattern,
    /// Ámbitos: si están vacíos, la regla mira todos los ficheros de texto.
    include: []const []const u8 = &.{},
    exclude: []const []const u8 = &.{},
    /// Umbral a partir del cual la regla habla (líneas, bytes o marcas).
    budget: usize = 0,

    /// ¿Le toca a este fichero?
    pub fn scopeAllows(self: Rule, path: []const u8) bool {
        if (glob.matchesAny(self.exclude, path)) return false;
        if (self.include.len == 0) return true;
        return glob.matchesAny(self.include, path);
    }
};

/// Extensiones que el auditor considera texto legible línea a línea.
///
/// Un fichero que no esté aquí se salta: los binarios no se auditan a lo bruto.
pub const TEXT_EXTENSIONS = [_][]const u8{
    ".java", ".kt", ".ts", ".js", ".mjs", ".cjs", ".json", ".sql",  ".scss", ".css",
    ".html", ".md",   ".sh", ".py", ".zig", ".c",   ".h",   ".cpp", ".hpp",  ".yml",
    ".yaml", ".xml",  ".toml", ".cfg", ".ini", ".properties", ".txt", ".ndjson",
};

/// Ficheros sin extensión que sí son texto.
pub const TEXT_FILENAMES = [_][]const u8{
    "Makefile", ".guard", ".gitignore", ".gitattributes", ".editorconfig",
};

/// ¿Es un fichero de texto auditable?
pub fn isTextFile(path: []const u8) bool {
    const name = std.fs.path.basename(path);
    for (TEXT_FILENAMES) |known| {
        if (std.mem.eql(u8, name, known)) return true;
    }
    const extension = std.fs.path.extension(path);
    for (TEXT_EXTENSIONS) |known| {
        if (std.ascii.eqlIgnoreCase(extension, known)) return true;
    }
    return false;
}

const APP_SOURCES = [_][]const u8{ "apps/api-java/src/**", "apps/web-angular/src/**" };
const TEST_SOURCES = [_][]const u8{ "apps/**/src/test/**", "apps/web-angular/src/**/*.spec.ts" };
const MIGRATIONS = [_][]const u8{"apps/api-java/src/main/resources/db/migration/**"};
const GENERATED_OR_DOCS = [_][]const u8{ "**/*.md", "**/package-lock.json", "**/*.lock" };
const SOURCE_TREES = [_][]const u8{ "apps/**", "tools/**", "scripts/**", "technical-audit-rs/**" };

/// El catálogo completo. El orden es el de los informes.
pub const CATALOG = [_]Rule{
    .{
        .name = "secrets",
        .severity = .err,
        .why = "credenciales de verdad en el código: una clave así en el repositorio es un incidente",
        .include = &APP_SOURCES,
        .patterns = &.{
            .{ .needle = "BEGIN RSA PRIVATE KEY", .message = "clave privada en el repositorio" },
            .{ .needle = "BEGIN OPENSSH PRIVATE KEY", .message = "clave privada en el repositorio" },
            .{ .needle = "AKIA", .message = "identificador de acceso de AWS" },
            .{ .needle = "sk_live_", .message = "clave de servicio en modo producción" },
            .{ .needle = "ghp_", .message = "token de GitHub en el código" },
            .{ .needle = "xoxb-", .message = "token de Slack en el código" },
        },
    },
    .{
        .name = "credentials-in-code",
        .severity = .warning,
        .why = "contraseñas y secretos literales en el código de la aplicación (las pruebas usan valores falsos)",
        .include = &APP_SOURCES,
        .exclude = &TEST_SOURCES,
        .patterns = &.{
            .{ .needle = "password = \"", .message = "contraseña literal en el código" },
            .{ .needle = "password=\"", .message = "contraseña literal en el código" },
            .{ .needle = "api_key", .message = "clave de API en el código" },
            .{ .needle = "apikey", .message = "clave de API en el código" },
            .{ .needle = "secret = \"", .message = "secreto literal en el código" },
        },
    },
    .{
        .name = "destructive-migration",
        .severity = .err,
        .why = "una migración Flyway borra datos: se compensa con una migración nueva y reversible",
        .include = &MIGRATIONS,
        .patterns = &.{
            .{ .needle = "drop table", .message = "migración que borra una tabla" },
            .{ .needle = "drop column", .message = "migración que borra una columna" },
            .{ .needle = "truncate", .message = "migración que vacía una tabla" },
            .{ .needle = "delete from", .message = "migración con DELETE (revisa el WHERE y el respaldo)" },
        },
    },
    .{
        .name = "debug-output",
        .severity = .err,
        .why = "salida de depuración en el código de la aplicación: tapa los errores reales",
        .include = &APP_SOURCES,
        .exclude = &TEST_SOURCES,
        .patterns = &.{
            .{ .needle = "System.out.print", .message = "System.out en el código de la aplicación" },
            .{ .needle = "System.err.print", .message = "System.err en el código de la aplicación" },
            .{ .needle = "printStackTrace()", .message = "volcado de pila impreso en lugar de registrado" },
            .{ .needle = "console.log(", .message = "console.log en el código de la aplicación" },
            .{ .needle = "console.debug(", .message = "console.debug en el código de la aplicación" },
            .{ .needle = "debugger;", .message = "punto de ruptura olvidado" },
        },
    },
    .{
        .name = "focused-test",
        .severity = .err,
        .why = "una prueba enfocada o desactivada deja la suite mintiendo en verde",
        .include = &TEST_SOURCES,
        .patterns = &.{
            .{ .needle = "@Disabled", .message = "prueba desactivada" },
            .{ .needle = "fdescribe(", .message = "suite enfocada (fdescribe)" },
            .{ .needle = "fit(", .message = "prueba enfocada (fit)" },
            .{ .needle = "xdescribe(", .message = "suite desactivada (xdescribe)" },
            .{ .needle = "xit(", .message = "prueba desactivada (xit)" },
            .{ .needle = ".only(", .message = "prueba o suite enfocada (.only)" },
        },
    },
    .{
        .name = "todo-budget",
        .severity = .warning,
        .why = "los TODO/FIXME se acumulan: el presupuesto evita que el repositorio sea un cajón",
        .budget = 40,
        // Solo cuentan las marcas del código; la documentación habla de ellas
        // (y el propio catálogo las nombra para poder buscarlas).
        .include = &SOURCE_TREES,
        .exclude = &GENERATED_OR_DOCS,
        .patterns = &.{
            .{ .needle = "TODO:", .message = "TODO pendiente", .word_bounded = true, .case_sensitive = true },
            .{ .needle = "FIXME:", .message = "FIXME pendiente", .word_bounded = true, .case_sensitive = true },
            .{ .needle = "FIXME", .message = "FIXME pendiente", .word_bounded = true, .case_sensitive = true },
            .{ .needle = "XXX:", .message = "XXX pendiente", .word_bounded = true, .case_sensitive = true },
        },
    },
    .{
        .name = "oversized-file",
        .severity = .warning,
        .why = "un fichero enorme esconde responsabilidades mezcladas",
        .budget = 900,
        // La documentación y los ficheros generados pueden ser tan largos como haga falta.
        .exclude = &GENERATED_OR_DOCS,
        .patterns = &.{},
    },
    .{
        .name = "large-file",
        .exclude = &GENERATED_OR_DOCS,
        .severity = .warning,
        .why = "ficheros de más de 1 MiB versionados: el repositorio no es un almacén",
        .budget = 1024 * 1024,
        .patterns = &.{},
    },
};

/// Busca una regla por nombre.
pub fn find(name: []const u8) ?*const Rule {
    for (&CATALOG) |*rule| {
        if (std.mem.eql(u8, rule.name, name)) return rule;
    }
    return null;
}

/// Marca que apaga el auditor en la línea donde aparece, con su motivo al lado:
/// `// guard:allow secrets — es un ejemplo de la documentación`.
pub const ALLOW_MARKER = "guard:allow";

/// Marca que apaga el auditor para todo el fichero.
pub const ALLOW_FILE_MARKER = "guard:allow-file";

/// Los ficheros que se saltan siempre, aunque no haya configuración: las salidas
/// de build de cada herramienta y el estado en tiempo de ejecución, lo mismo que
/// `.gitignore` aparta de Git. Auditarlos solo produce ruido —el presupuesto de
/// marcas de deuda contaba los chunks empaquetados de Vite dentro de la caché de
/// Angular, y la regla de tamaño señalaba ficheros que nadie ha escrito—, y un
/// auditor con ruido es un auditor que se deja de leer.
pub const ALWAYS_IGNORED = [_][]const u8{
    ".git/**",          "**/.git/**",        "**/node_modules/**", "**/target/**",
    "**/dist/**",       "**/.venv/**",       "**/venv/**",         "**/build/**",
    "**/zig-out/**",    "**/.zig-cache/**",  "**/zig-cache/**",    "**/coverage/**",
    "**/artifacts/**",  "**/__pycache__/**", "**/.pytest_cache/**", "**/.mypy_cache/**",
    "**/.ruff_cache/**", "**/.angular/**",   "**/out-tsc/**",
};

// ── Pruebas ─────────────────────────────────────────────────────────────────
const testing = std.testing;

test "el ámbito de una regla respeta incluir y excluir" {
    // Una credencial en una prueba sigue siendo una credencial: `secrets` mira
    // todo el código de las dos aplicaciones, incluidas sus pruebas.
    const secrets = find("secrets").?;
    try testing.expect(secrets.scopeAllows("apps/api-java/src/main/java/A.java"));
    try testing.expect(secrets.scopeAllows("apps/api-java/src/test/java/A.java"));
    try testing.expect(!secrets.scopeAllows("docs/README.md"));
    try testing.expect(!secrets.scopeAllows("tools/guard/src/main.zig"));

    const migrations = find("destructive-migration").?;
    try testing.expect(migrations.scopeAllows("apps/api-java/src/main/resources/db/migration/V26__x.sql"));
    try testing.expect(!migrations.scopeAllows("apps/api-java/src/main/java/A.java"));
}

test "las pruebas se excluyen de debug-output" {
    const rule = find("debug-output").?;
    try testing.expect(!rule.scopeAllows("apps/web-angular/src/app/core/logger.spec.ts"));
    try testing.expect(rule.scopeAllows("apps/web-angular/src/app/core/logger.ts"));
}

test "se distinguen los ficheros de texto de los binarios" {
    try testing.expect(isTextFile("apps/api-java/src/main/java/A.java"));
    try testing.expect(isTextFile("Makefile"));
    try testing.expect(isTextFile(".guard"));
    try testing.expect(!isTextFile("apps/web-angular/dist/main.js.map.zip"));
    try testing.expect(!isTextFile("imagen.png"));
}

test "todas las reglas del catálogo tienen nombre y explicación" {
    for (CATALOG) |rule| {
        try testing.expect(rule.name.len > 0);
        try testing.expect(rule.why.len > 0);
        if (rule.patterns.len == 0) {
            try testing.expect(rule.budget > 0); // una regla sin patrones mide algo
        }
    }
}

test "la credencial de verdad y la de prueba se distinguen" {
    const secrets = find("secrets").?;
    try testing.expect(secrets.scopeAllows("apps/api-java/src/test/java/A.java"));
    const literals = find("credentials-in-code").?;
    try testing.expect(!literals.scopeAllows("apps/api-java/src/test/java/A.java"));
    try testing.expect(literals.scopeAllows("apps/api-java/src/main/java/A.java"));
}

test "el presupuesto de TODO solo mira el código" {
    const rule = find("todo-budget").?;
    try testing.expect(rule.scopeAllows("apps/api-java/src/main/java/A.java"));
    try testing.expect(rule.scopeAllows("tools/guard/src/main.zig"));
    try testing.expect(!rule.scopeAllows("README.md"));
    try testing.expect(!rule.scopeAllows("apps/web-angular/package-lock.json"));
}

test "los ficheros largos por naturaleza no cuentan como desmesurados" {
    const rule = find("oversized-file").?;
    try testing.expect(!rule.scopeAllows("CHANGELOG.md"));
    try testing.expect(!rule.scopeAllows("apps/web-angular/package-lock.json"));
    try testing.expect(rule.scopeAllows("apps/web-angular/src/app/app.component.ts"));
}

test "la gravedad se interpreta desde el texto de la configuración" {
    try testing.expectEqual(Severity.err, Severity.parse("error").?);
    try testing.expectEqual(Severity.warning, Severity.parse("warn").?);
    try testing.expect(Severity.parse("off") == null);
    try testing.expectEqualStrings("error", Severity.err.label());
}
