//! `guard` — el auditor propio del repositorio Serenity.
//!
//! Recorre el árbol de trabajo, aplica el catálogo de reglas (`.guard` decide
//! qué se mira y con qué gravedad) y sale con código distinto de cero si hay
//! algo que arreglar. Sin dependencias y sin motor de expresiones regulares:
//! recorre el repositorio entero en milisegundos, así que vale igual para un
//! *hook* de pre-commit que para la CI.
//!
//! Uso:
//!     guard [ruta] [--root DIR] [--format text|json|github] [--strict]
//!           [--rule NOMBRE]... [--list-rules] [--quiet] [--version]

const std = @import("std");
const glob = @import("glob.zig");
const rules = @import("rules.zig");
const config_mod = @import("config.zig");
const report = @import("report.zig");

/// Versión de la herramienta (independiente de la versión del foro).
const version = "1.0.0";

/// Tope de lectura por fichero: por encima se cuenta el tamaño, pero no se audita línea a línea.
const MAX_CONTENT_BYTES: usize = 8 * 1024 * 1024;

pub const Options = struct {
    root: []const u8 = ".",
    format: report.Format = .text,
    strict: bool = false,
    quiet: bool = false,
    list_rules: bool = false,
    help: bool = false,
    show_version: bool = false,
    only: std.ArrayList([]const u8),
};

pub fn main() !u8 {
    var gpa = std.heap.GeneralPurposeAllocator(.{}){};
    defer _ = gpa.deinit();
    // La herramienta vive unos milisegundos: todo se reserva en una arena y se
    // libera de golpe al salir, en vez de ir soltando cada cadena por el camino.
    var arena = std.heap.ArenaAllocator.init(gpa.allocator());
    defer arena.deinit();
    const allocator = arena.allocator();

    const args = try std.process.argsAlloc(allocator);
    defer std.process.argsFree(allocator, args);

    const options = parseArgs(allocator, args) catch |err| {
        const stderr = std.io.getStdErr().writer();
        try stderr.print("guard: {s}\n\n", .{@errorName(err)});
        try usage(stderr);
        return 2;
    };
    defer options.only.deinit();

    const stdout = std.io.getStdOut().writer();
    if (options.help) {
        try usage(stdout);
        return 0;
    }
    if (options.show_version) {
        try stdout.print("guard {s}\n", .{version});
        return 0;
    }
    if (options.list_rules) {
        try listRules(stdout);
        return 0;
    }

    var config = try config_mod.Config.load(allocator, options.root, ".guard");
    defer config.deinit();

    var findings = std.ArrayList(report.Finding).init(allocator);
    defer findings.deinit();
    const summary = try audit(allocator, &config, options, &findings);
    std.mem.sort(report.Finding, findings.items, {}, report.Finding.lessThan);

    try report.write(stdout, findings.items, summary, options.format, options.quiet);
    return if (report.Finding.hasErrors(findings.items, options.strict)) 1 else 0;
}

// ── Argumentos ──────────────────────────────────────────────────────────────
fn parseArgs(allocator: std.mem.Allocator, args: []const [:0]u8) !Options {
    var options = Options{ .only = std.ArrayList([]const u8).init(allocator) };
    var index: usize = 1;
    while (index < args.len) : (index += 1) {
        const arg = args[index];
        if (std.mem.eql(u8, arg, "--help") or std.mem.eql(u8, arg, "-h")) {
            options.help = true;
        } else if (std.mem.eql(u8, arg, "--version")) {
            options.show_version = true;
        } else if (std.mem.eql(u8, arg, "--list-rules")) {
            options.list_rules = true;
        } else if (std.mem.eql(u8, arg, "--strict")) {
            options.strict = true;
        } else if (std.mem.eql(u8, arg, "--quiet")) {
            options.quiet = true;
        } else if (std.mem.eql(u8, arg, "--root")) {
            index += 1;
            if (index >= args.len) return error.FaltaLaRaiz;
            options.root = args[index];
        } else if (std.mem.eql(u8, arg, "--format")) {
            index += 1;
            if (index >= args.len) return error.FaltaElFormato;
            options.format = report.Format.parse(args[index]) orelse return error.FormatoDesconocido;
        } else if (std.mem.eql(u8, arg, "--rule")) {
            index += 1;
            if (index >= args.len) return error.FaltaElNombreDeLaRegla;
            if (rules.find(args[index]) == null) return error.ReglaDesconocida;
            try options.only.append(args[index]);
        } else if (std.mem.startsWith(u8, arg, "--")) {
            return error.OpcionDesconocida;
        } else {
            options.root = arg;
        }
    }
    return options;
}

fn usage(writer: anytype) !void {
    try writer.writeAll(
        \\guard — auditor estático del repositorio Serenity
        \\
        \\Uso: guard [ruta] [opciones]
        \\
        \\  --root DIR            raíz del repositorio (por defecto, el directorio actual)
        \\  --format FORMATO      text (por defecto), json o github
        \\  --rule NOMBRE         audita solo esa regla; repetible
        \\  --strict              los avisos también hacen fallar
        \\  --quiet               sin el resumen final
        \\  --list-rules          explica el catálogo de reglas
        \\  --version             versión de la herramienta
        \\  --help                esta ayuda
        \\
        \\La política vive en `.guard`, en la raíz del repositorio.
        \\
    );
}

fn listRules(writer: anytype) !void {
    try writer.print("guard {s} — {d} reglas\n\n", .{ version, rules.CATALOG.len });
    for (rules.CATALOG) |rule| {
        try writer.print("  {s:<22} {s:<8} {s}\n", .{ rule.name, rule.severity.label(), rule.why });
    }
}

// ── Recorrido y análisis ────────────────────────────────────────────────────
fn audit(
    allocator: std.mem.Allocator,
    config: *const config_mod.Config,
    options: Options,
    findings: *std.ArrayList(report.Finding),
) !report.Summary {
    var summary = report.Summary{ .files = 0, .findings = 0, .errors = 0, .warnings = 0, .infos = 0, .skipped = 0 };
    var todo_total: usize = 0;
    // Marcas de deuda por fichero, para poder señalar dónde está el exceso.
    var mark_counts = std.StringHashMap(usize).init(allocator);
    const todo_rule = rules.find("todo-budget").?;

    var dir = try std.fs.cwd().openDir(options.root, .{ .iterate = true });
    defer dir.close();
    var walker = try dir.walk(allocator);
    defer walker.deinit();

    while (try walker.next()) |entry| {
        if (entry.kind != .file) continue;
        const path = entry.path;
        // El fichero de política no se audita a sí mismo.
        if (config.source_path) |policy| {
            if (std.mem.eql(u8, policy, path)) continue;
        }
        if (config.isIgnored(path)) {
            summary.skipped += 1;
            continue;
        }
        if (!rules.isTextFile(path)) continue;
        summary.files += 1;

        const file = dir.openFile(path, .{}) catch {
            summary.skipped += 1;
            continue;
        };
        defer file.close();
        const size = (try file.stat()).size;

        for (&rules.CATALOG) |*rule| {
            if (!wanted(rule, options)) continue;
            const severity = config.severityOf(rule.*) orelse continue;
            if (!rule.scopeAllows(path)) continue;
            if (config.isIgnoredFor(rule.name, path)) continue;

            if (std.mem.eql(u8, rule.name, "large-file")) {
                const budget = config.budgetOf(rule.*);
                if (size > budget) {
                    try add(findings, .{
                        .rule = rule.name,
                        .severity = severity,
                        .path = try allocator.dupe(u8, path),
                        .line = 0,
                        .message = "fichero grande versionado",
                    });
                }
                continue;
            }

            if (size > MAX_CONTENT_BYTES) continue; // demasiado grande para auditarlo por líneas
            const data = std.fs.cwd().readFileAlloc(allocator, try std.fs.path.join(allocator, &.{ options.root, path }), MAX_CONTENT_BYTES) catch continue;
            defer allocator.free(data);

            if (std.ascii.indexOfIgnoreCase(data, rules.ALLOW_FILE_MARKER) != null) continue;

            if (std.mem.eql(u8, rule.name, "oversized-file")) {
                const budget = config.budgetOf(rule.*);
                const lines = countLines(data);
                if (lines > budget) {
                    try add(findings, .{
                        .rule = rule.name,
                        .severity = severity,
                        .path = try allocator.dupe(u8, path),
                        .line = 0,
                        .message = "fichero con demasiadas líneas",
                    });
                }
                continue;
            }

            if (std.mem.eql(u8, rule.name, "todo-budget")) {
                const marks = countMatches(data, rule.patterns);
                if (marks > 0) try mark_counts.put(try allocator.dupe(u8, path), marks);
                todo_total += marks;
                continue;
            }

            try scanLines(allocator, data, path, rule.*, severity, findings);
        }
    }

    // El presupuesto de TODO/FIXME se evalúa una vez, sobre el total del repositorio.
    if (wanted(todo_rule, options)) {
        if (config.severityOf(todo_rule.*)) |severity| {
            const budget = config.budgetOf(todo_rule.*);
            if (todo_total > budget) {
                try add(findings, .{
                    .rule = todo_rule.name,
                    .severity = severity,
                    .path = try allocator.dupe(u8, ".guard"),
                    .line = 0,
                    .message = try std.fmt.allocPrint(
                        allocator,
                        "hay {d} marcas de deuda en el código y el techo es {d} — {s}",
                        .{ todo_total, budget, try busiest(&mark_counts, allocator) },
                    ),
                });
            }
        }
    }

    summary.findings = findings.items.len;
    summary.errors = report.Finding.count(findings.items, .err);
    summary.warnings = report.Finding.count(findings.items, .warning);
    summary.infos = report.Finding.count(findings.items, .info);
    return summary;
}

/// Los tres ficheros con más marcas, para que el hallazgo diga dónde mirar.
fn busiest(counts: *std.StringHashMap(usize), allocator: std.mem.Allocator) ![]const u8 {
    if (counts.count() == 0) return "ninguno";
    var entries = std.ArrayList(struct { path: []const u8, marks: usize }).init(allocator);
    var it = counts.iterator();
    while (it.next()) |entry| {
        try entries.append(.{ .path = entry.key_ptr.*, .marks = entry.value_ptr.* });
    }
    // Orden estable (marcas de más a menos y, en empate, por ruta) para que el
    // informe salga siempre igual y se pueda comparar en las pruebas.
    std.sort.block(@TypeOf(entries.items[0]), entries.items, {}, struct {
        fn byMarks(_: void, a: @TypeOf(entries.items[0]), b: @TypeOf(entries.items[0])) bool {
            if (a.marks != b.marks) return a.marks > b.marks;
            return std.mem.lessThan(u8, a.path, b.path);
        }
    }.byMarks);

    var text = std.ArrayList(u8).init(allocator);
    for (entries.items[0..@min(3, entries.items.len)], 0..) |entry, index| {
        if (index > 0) try text.appendSlice(", ");
        try text.writer().print("{s} ({d})", .{ entry.path, entry.marks });
    }
    return text.items;
}

fn wanted(rule: *const rules.Rule, options: Options) bool {
    if (options.only.items.len == 0) return true;
    for (options.only.items) |name| {
        if (std.mem.eql(u8, name, rule.name)) return true;
    }
    return false;
}

fn scanLines(
    allocator: std.mem.Allocator,
    data: []const u8,
    path: []const u8,
    rule: rules.Rule,
    severity: rules.Severity,
    findings: *std.ArrayList(report.Finding),
) !void {
    var number: usize = 0;
    var it = std.mem.splitScalar(u8, data, '\n');
    while (it.next()) |line| {
        number += 1;
        // `guard:allow` en la línea apaga el auditor ahí, con el motivo al lado.
        if (std.ascii.indexOfIgnoreCase(line, rules.ALLOW_MARKER) != null) continue;
        for (rule.patterns) |pattern| {
            if (indexOfPattern(line, pattern) == null) continue;
            if (std.mem.eql(u8, rule.name, "secrets") and looksLikePlaceholder(line)) continue;
            try add(findings, .{
                .rule = rule.name,
                .severity = severity,
                .path = try allocator.dupe(u8, path),
                .line = number,
                .message = pattern.message,
            });
            break; // una línea, un hallazgo por regla
        }
    }
}

/// Busca el patrón en la línea, exigiendo palabra completa cuando la regla lo pide.
fn indexOfPattern(line: []const u8, pattern: rules.Pattern) ?usize {
    var from: usize = 0;
    while (findFrom(line, from, pattern)) |found| {
        if (!pattern.word_bounded) return found;
        const before_ok = found == 0 or !std.ascii.isAlphanumeric(line[found - 1]);
        const end = found + pattern.needle.len;
        const after_ok = end >= line.len or !std.ascii.isAlphanumeric(line[end]);
        if (before_ok and after_ok) return found;
        from = found + 1;
    }
    return null;
}

/// Busca desde ``from`` respetando si el patrón distingue mayúsculas.
fn findFrom(line: []const u8, from: usize, pattern: rules.Pattern) ?usize {
    if (pattern.case_sensitive) {
        if (from > line.len) return null;
        const offset = std.mem.indexOfPos(u8, line, from, pattern.needle) orelse return null;
        return offset;
    }
    return std.ascii.indexOfIgnoreCasePos(line, from, pattern.needle);
}

/// Descarta las líneas donde el patrón es un ejemplo y no un secreto.
fn looksLikePlaceholder(line: []const u8) bool {
    const markers = [_][]const u8{
        "placeholder", "example", "ejemplo", "xxxx", "${", "process.env", "getenv", "\"<",
        "TODO", "cambiar", "change-me", "changeme", "dummy",
    };
    for (markers) |marker| {
        if (std.ascii.indexOfIgnoreCase(line, marker) != null) return true;
    }
    return false;
}

fn countLines(data: []const u8) usize {
    if (data.len == 0) return 0;
    var total: usize = 1;
    for (data) |byte| {
        if (byte == '\n') total += 1;
    }
    if (data[data.len - 1] == '\n') total -= 1;
    return total;
}

/// Cuenta las marcas de una regla (TODO/FIXME), saltando las líneas exentas.
fn countMatches(data: []const u8, patterns: []const rules.Pattern) usize {
    var total: usize = 0;
    var it = std.mem.splitScalar(u8, data, '\n');
    while (it.next()) |line| {
        if (std.ascii.indexOfIgnoreCase(line, rules.ALLOW_MARKER) != null) continue;
        for (patterns) |pattern| {
            if (indexOfPattern(line, pattern) != null) {
                total += 1;
                break;
            }
        }
    }
    return total;
}

fn add(findings: *std.ArrayList(report.Finding), finding: report.Finding) !void {
    for (findings.items) |existing| {
        if (existing.line == finding.line and std.mem.eql(u8, existing.path, finding.path) and
            std.mem.eql(u8, existing.rule, finding.rule))
        {
            return;
        }
    }
    try findings.append(finding);
}

// ── Pruebas ─────────────────────────────────────────────────────────────────
const testing = std.testing;

test "las líneas se cuentan como las cuenta un editor" {
    try testing.expectEqual(@as(usize, 0), countLines(""));
    try testing.expectEqual(@as(usize, 1), countLines("una línea"));
    try testing.expectEqual(@as(usize, 1), countLines("una línea\n"));
    try testing.expectEqual(@as(usize, 3), countLines("a\nb\nc\n"));
    try testing.expectEqual(@as(usize, 3), countLines("a\nb\nc"));
}

test "los marcadores exigen palabra completa" {
    const rule = rules.find("todo-budget").?;
    // `XXXX-XXXX-XXXX` es el formato de una invitación, no una marca de deuda.
    try testing.expectEqual(@as(usize, 0), countMatches("placeholder=\"XXXX-XXXX-XXXX\"\n", rule.patterns));
    try testing.expectEqual(@as(usize, 1), countMatches("// TODO: revisar esto\n", rule.patterns));
    try testing.expectEqual(@as(usize, 1), countMatches("//FIXME arreglar\n", rule.patterns));
    try testing.expectEqual(@as(usize, 1), countMatches("// XXX: revisar\n", rule.patterns));
    try testing.expectEqual(@as(usize, 0), countMatches("// TODOX no es una marca\n", rule.patterns));
    // «todo» en español no es un TODO, y las marcas van en mayúsculas.
    try testing.expectEqual(@as(usize, 0), countMatches("// se revisa todo el árbol\n", rule.patterns));
    try testing.expectEqual(@as(usize, 0), countMatches("// todo: minúsculas no cuentan\n", rule.patterns));
}

test "los marcadores de ejemplo no cuentan como secreto" {
    try testing.expect(looksLikePlaceholder("String password = \"${DB_PASSWORD}\";"));
    try testing.expect(looksLikePlaceholder("api_key = \"placeholder\""));
    try testing.expect(!looksLikePlaceholder("String password = \"Serenidad2026\";"));
}

test "la marca guard:allow exime la línea" {
    var arena = std.heap.ArenaAllocator.init(testing.allocator);
    defer arena.deinit();
    const allocator = arena.allocator();

    const data = "String password = \"x\"; // guard:allow credentials-in-code — prueba\nString password = \"y\";\n";
    var findings = std.ArrayList(report.Finding).init(allocator);
    try scanLines(allocator, data, "A.java", rules.find("credentials-in-code").?.*, .warning, &findings);
    try testing.expectEqual(@as(usize, 1), findings.items.len);
    try testing.expectEqual(@as(usize, 2), findings.items[0].line);
}

test "los patrones de una regla cuentan por líneas" {
    const rule = rules.find("debug-output").?;
    const data = "System.out.println(\"hola\");\nconsole.log('x');\nlet limpio = 1;\n";
    try testing.expectEqual(@as(usize, 2), countMatches(data, rule.patterns));
}
