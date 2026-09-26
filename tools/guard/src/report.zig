//! Presentación de los hallazgos: texto para leer, JSON para otra herramienta y
//! anotaciones para GitHub Actions.

const std = @import("std");
const rules = @import("rules.zig");

/// Un hallazgo del auditor.
pub const Finding = struct {
    rule: []const u8,
    severity: rules.Severity,
    path: []const u8,
    /// Línea del fichero (1-based); 0 cuando el hallazgo es del fichero entero.
    line: usize,
    message: []const u8,

    /// Compara por fichero, línea y regla: el orden en que se informa.
    pub fn lessThan(_: void, a: Finding, b: Finding) bool {
        const order = std.mem.order(u8, a.path, b.path);
        if (order == .lt) return true;
        if (order == .gt) return false;
        if (a.line != b.line) return a.line < b.line;
        return std.mem.order(u8, a.rule, b.rule) == .lt;
    }

    /// Cuenta de hallazgos con una gravedad.
    pub fn count(findings: []const Finding, severity: rules.Severity) usize {
        var total: usize = 0;
        for (findings) |finding| {
            if (finding.severity == severity) total += 1;
        }
        return total;
    }

    /// ¿Hay algún hallazgo que obligue a fallar?
    pub fn hasErrors(findings: []const Finding, strict: bool) bool {
        for (findings) |finding| {
            if (finding.severity == .err) return true;
            if (strict and finding.severity == .warning) return true;
        }
        return false;
    }
};

/// Formato de salida.
pub const Format = enum {
    text,
    json,
    github,

    pub fn parse(text: []const u8) ?Format {
        if (std.mem.eql(u8, text, "text")) return .text;
        if (std.mem.eql(u8, text, "json")) return .json;
        if (std.mem.eql(u8, text, "github")) return .github;
        return null;
    }
};

/// Resumen de la ejecución, para la última línea (o para el JSON).
pub const Summary = struct {
    files: usize,
    findings: usize,
    errors: usize,
    warnings: usize,
    infos: usize,
    skipped: usize,
};

/// Escribe el informe completo por el escritor indicado.
pub fn write(
    writer: anytype,
    findings: []const Finding,
    summary: Summary,
    format: Format,
    quiet: bool,
) !void {
    switch (format) {
        .text => try writeText(writer, findings, summary, quiet),
        .json => try writeJson(writer, findings, summary),
        .github => try writeGithub(writer, findings, summary),
    }
}

/// La palabra que corresponde a una cantidad: «1 hallazgo», «9 hallazgos». El
/// cero se escribe en plural, que es lo que el español pide, y el resumen del
/// auditor se lee igual con un hallazgo que con veinte.
pub fn counted(amount: usize, one: []const u8, many: []const u8) []const u8 {
    return if (amount == 1) one else many;
}

fn writeText(writer: anytype, findings: []const Finding, summary: Summary, quiet: bool) !void {
    if (findings.len == 0) {
        try writer.print("✔ guard: {d} {s} {s}, sin hallazgos\n", .{
            summary.files,
            counted(summary.files, "fichero", "ficheros"),
            counted(summary.files, "auditado", "auditados"),
        });
        return;
    }
    var last_path: []const u8 = "";
    for (findings) |finding| {
        if (!std.mem.eql(u8, last_path, finding.path)) {
            if (last_path.len > 0) try writer.writeAll("\n");
            try writer.print("{s}\n", .{finding.path});
            last_path = finding.path;
        }
        try writer.print("  {s:>7}:{d:<5} {s}  [{s}]\n", .{
            finding.severity.label(), finding.line, finding.message, finding.rule,
        });
    }
    if (!quiet) {
        try writer.print(
            "\n{d} {s} en {d} {s}: {d} {s}, {d} {s}, {d} {s} ({d} {s} saltados)\n",
            .{
                summary.findings, counted(summary.findings, "hallazgo", "hallazgos"),
                summary.files,    counted(summary.files, "fichero", "ficheros"),
                summary.errors,   counted(summary.errors, "error", "errores"),
                summary.warnings, counted(summary.warnings, "aviso", "avisos"),
                summary.infos,    counted(summary.infos, "nota", "notas"),
                summary.skipped,  counted(summary.skipped, "fichero", "ficheros"),
            },
        );
    }
}

fn writeJson(writer: anytype, findings: []const Finding, summary: Summary) !void {
    try writer.writeAll("{\n  \"findings\": [");
    for (findings, 0..) |finding, index| {
        if (index > 0) try writer.writeAll(",");
        try writer.writeAll("\n    {\"rule\": ");
        try writeJsonString(writer, finding.rule);
        try writer.writeAll(", \"severity\": ");
        try writeJsonString(writer, finding.severity.label());
        try writer.writeAll(", \"path\": ");
        try writeJsonString(writer, finding.path);
        try writer.print(", \"line\": {d}, \"message\": ", .{finding.line});
        try writeJsonString(writer, finding.message);
        try writer.writeAll("}");
    }
    if (findings.len > 0) try writer.writeAll("\n  ");
    try writer.print(
        "],\n  \"summary\": {{\"files\": {d}, \"findings\": {d}, \"errors\": {d}, \"warnings\": {d}, \"infos\": {d}, \"skipped\": {d}}}\n}}\n",
        .{ summary.files, summary.findings, summary.errors, summary.warnings, summary.infos, summary.skipped },
    );
}

fn writeGithub(writer: anytype, findings: []const Finding, summary: Summary) !void {
    for (findings) |finding| {
        const level = switch (finding.severity) {
            .err => "error",
            .warning => "warning",
            .info => "notice",
        };
        try writer.print("::{s} file={s},line={d},title=guard/{s}::{s}\n", .{
            level, finding.path, finding.line, finding.rule, finding.message,
        });
    }
    if (findings.len == 0) {
        try writer.print("::notice::guard: {d} {s} {s}, sin hallazgos\n", .{
            summary.files,
            counted(summary.files, "fichero", "ficheros"),
            counted(summary.files, "auditado", "auditados"),
        });
    } else {
        try writer.print(
            "::notice::guard: {d} {s} ({d} {s}, {d} {s}) en {d} {s}\n",
            .{
                summary.findings, counted(summary.findings, "hallazgo", "hallazgos"),
                summary.errors,   counted(summary.errors, "error", "errores"),
                summary.warnings, counted(summary.warnings, "aviso", "avisos"),
                summary.files,    counted(summary.files, "fichero", "ficheros"),
            },
        );
    }
}

/// Escribe una cadena entrecomillada y escapada como exige JSON.
fn writeJsonString(writer: anytype, value: []const u8) !void {
    try writer.writeByte('"');
    for (value) |byte| {
        switch (byte) {
            '"' => try writer.writeAll("\\\""),
            '\\' => try writer.writeAll("\\\\"),
            '\n' => try writer.writeAll("\\n"),
            '\r' => try writer.writeAll("\\r"),
            '\t' => try writer.writeAll("\\t"),
            0...8, 11, 12, 14...0x1f => try writer.print("\\u{x:0>4}", .{byte}),
            else => try writer.writeByte(byte),
        }
    }
    try writer.writeByte('"');
}

// ── Pruebas ─────────────────────────────────────────────────────────────────
const testing = std.testing;

test "el orden de los hallazgos agrupa por fichero y línea" {
    var list = [_]Finding{
        .{ .rule = "b", .severity = .err, .path = "z.md", .line = 1, .message = "z" },
        .{ .rule = "a", .severity = .err, .path = "a.md", .line = 9, .message = "a9" },
        .{ .rule = "a", .severity = .warning, .path = "a.md", .line = 2, .message = "a2" },
    };
    std.mem.sort(Finding, &list, {}, Finding.lessThan);
    try testing.expectEqualStrings("a.md", list[0].path);
    try testing.expectEqual(@as(usize, 2), list[0].line);
    try testing.expectEqualStrings("z.md", list[2].path);
}

test "el JSON escapa comillas y saltos de línea" {
    const finding = Finding{
        .rule = "secrets",
        .severity = .err,
        .path = "a\"b.java",
        .line = 3,
        .message = "línea 1\nlínea 2",
    };
    var buffer = std.ArrayList(u8).init(testing.allocator);
    defer buffer.deinit();
    try writeJson(buffer.writer(), &.{finding}, .{
        .files = 1, .findings = 1, .errors = 1, .warnings = 0, .infos = 0, .skipped = 0,
    });
    const text = buffer.items;
    try testing.expect(std.mem.indexOf(u8, text, "\\\"") != null);
    try testing.expect(std.mem.indexOf(u8, text, "\\n") != null);
    try testing.expect(std.mem.indexOf(u8, text, "\"errors\": 1") != null);
}

test "las anotaciones de GitHub llevan fichero, línea y título" {
    const finding = Finding{
        .rule = "debug-output", .severity = .warning, .path = "A.java", .line = 42, .message = "console.log",
    };
    var buffer = std.ArrayList(u8).init(testing.allocator);
    defer buffer.deinit();
    try writeGithub(buffer.writer(), &.{finding}, .{
        .files = 1, .findings = 1, .errors = 0, .warnings = 1, .infos = 0, .skipped = 0,
    });
    try testing.expect(std.mem.startsWith(u8, buffer.items, "::warning file=A.java,line=42,title=guard/debug-output::"));
}

test "el modo estricto también falla con avisos" {
    const findings = [_]Finding{
        .{ .rule = "todo-budget", .severity = .warning, .path = ".", .line = 0, .message = "presupuesto" },
    };
    try testing.expect(!Finding.hasErrors(&findings, false));
    try testing.expect(Finding.hasErrors(&findings, true));
}

test "la cantidad decide el número del sustantivo" {
    try testing.expectEqualStrings("hallazgo", counted(1, "hallazgo", "hallazgos"));
    try testing.expectEqualStrings("hallazgos", counted(0, "hallazgo", "hallazgos"));
    try testing.expectEqualStrings("hallazgos", counted(9, "hallazgo", "hallazgos"));
    try testing.expectEqualStrings("auditado", counted(1, "auditado", "auditados"));
}
