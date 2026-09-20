//! Lectura de `.guard`: la política del auditor, en el propio repositorio.
//!
//! El fichero es una lista de `clave = valor` —con `#` para comentarios— a
//! propósito: se revisa en un diff sin pensar y no necesita dependencias.
//!
//!     ignore = tools/guard/fixtures/**
//!     rule.debug-output = error
//!     budget.todo-budget = 30
//!     max-file-lines = 900

const std = @import("std");
const glob = @import("glob.zig");
const rules = @import("rules.zig");

/// Qué hacer con una regla: apagarla o darle una gravedad concreta.
pub const Setting = union(enum) {
    off,
    level: rules.Severity,

    /// Interpreta el valor escrito en la configuración (`off`, `error`…).
    pub fn parse(text: []const u8) ?Setting {
        if (std.mem.eql(u8, text, "off") or std.mem.eql(u8, text, "none")) return .off;
        const severity = rules.Severity.parse(text) orelse return null;
        return .{ .level = severity };
    }
};

/// Una exclusión que solo afecta a una regla concreta.
pub const RuleIgnore = struct {
    rule: []const u8,
    pattern: []const u8,
};

/// La política activa de una ejecución.
pub const Config = struct {
    ignore: []const []const u8 = &.{},
    /// Exclusiones por regla: apartan un fichero de *esa* regla sin dejar de
    /// auditarlo con las demás.
    rule_ignores: std.ArrayList(RuleIgnore),
    settings: std.StringHashMap(Setting),
    budgets: std.StringHashMap(usize),
    /// Fichero del que se leyó, para informar (o `null` si no había ninguno).
    source_path: ?[]const u8 = null,

    /// Configuración por defecto: el catálogo tal cual, sin exclusiones extra.
    pub fn defaults(allocator: std.mem.Allocator) Config {
        return .{
            .ignore = &.{},
            .rule_ignores = std.ArrayList(RuleIgnore).init(allocator),
            .settings = std.StringHashMap(Setting).init(allocator),
            .budgets = std.StringHashMap(usize).init(allocator),
        };
    }

    pub fn deinit(self: *Config) void {
        self.settings.deinit();
        self.budgets.deinit();
        self.rule_ignores.deinit();
    }

    /// Lee `.guard` de la raíz del repositorio. Si no existe, no es un error:
    /// el auditor funciona con sus valores por defecto.
    pub fn load(allocator: std.mem.Allocator, root: []const u8, path: []const u8) !Config {
        var config = defaults(allocator);
        const full_path = try std.fs.path.join(allocator, &.{ root, path });
        defer allocator.free(full_path);

        const data = std.fs.cwd().readFileAlloc(allocator, full_path, 1 << 20) catch |err| switch (err) {
            error.FileNotFound => return config,
            else => return err,
        };
        var lines = std.ArrayList([]const u8).init(allocator);
        defer lines.deinit();
        var ignore = std.ArrayList([]const u8).init(allocator);
        defer ignore.deinit();

        var it = std.mem.splitScalar(u8, data, '\n');
        while (it.next()) |raw_line| {
            const line = std.mem.trim(u8, raw_line, " \t\r");
            if (line.len == 0 or line[0] == '#') continue;
            const separator = std.mem.indexOfScalar(u8, line, '=') orelse continue;
            const key = std.mem.trim(u8, line[0..separator], " \t");
            const value = std.mem.trim(u8, line[separator + 1 ..], " \t");
            if (value.len == 0) continue;

            if (std.mem.eql(u8, key, "ignore")) {
                try ignore.append(try allocator.dupe(u8, value));
            } else if (std.mem.startsWith(u8, key, "ignore.")) {
                const rule_name = key["ignore.".len..];
                if (rules.find(rule_name) == null) {
                    std.debug.print("guard: '{s}' no es una regla del catálogo\n", .{rule_name});
                    continue;
                }
                try config.rule_ignores.append(.{
                    .rule = try allocator.dupe(u8, rule_name),
                    .pattern = try allocator.dupe(u8, value),
                });
            } else if (std.mem.startsWith(u8, key, "rule.")) {
                const setting = Setting.parse(value) orelse {
                    std.debug.print("guard: valor desconocido en '{s} = {s}' (usa off/info/warning/error)\n", .{ key, value });
                    continue;
                };
                try config.settings.put(try allocator.dupe(u8, key["rule.".len..]), setting);
            } else if (std.mem.startsWith(u8, key, "budget.")) {
                const number = std.fmt.parseInt(usize, value, 10) catch continue;
                try config.budgets.put(try allocator.dupe(u8, key["budget.".len..]), number);
            } else if (std.mem.eql(u8, key, "max-file-lines")) {
                const number = std.fmt.parseInt(usize, value, 10) catch continue;
                try config.budgets.put(try allocator.dupe(u8, "oversized-file"), number);
            } else if (std.mem.eql(u8, key, "max-file-bytes")) {
                const number = std.fmt.parseInt(usize, value, 10) catch continue;
                try config.budgets.put(try allocator.dupe(u8, "large-file"), number);
            }
        }
        config.ignore = try ignore.toOwnedSlice();
        config.source_path = try allocator.dupe(u8, path);
        return config;
    }

    /// ¿Esta regla se salta este fichero?
    pub fn isIgnoredFor(self: *const Config, rule_name: []const u8, path: []const u8) bool {
        for (self.rule_ignores.items) |entry| {
            if (std.mem.eql(u8, entry.rule, rule_name) and glob.matches(entry.pattern, path)) return true;
        }
        return false;
    }

    /// ¿Se salta este fichero entero?
    pub fn isIgnored(self: *const Config, path: []const u8) bool {
        if (rules_isIgnored(path)) return true;
        for (self.ignore) |pattern| {
            if (glob.matches(pattern, path)) return true;
        }
        return false;
    }

    /// Gravedad efectiva de una regla (`null` si está apagada).
    pub fn severityOf(self: *const Config, rule: rules.Rule) ?rules.Severity {
        if (self.settings.get(rule.name)) |setting| {
            return switch (setting) {
                .off => null,
                .level => |severity| severity,
            };
        }
        return rule.severity;
    }

    /// Presupuesto efectivo de una regla.
    pub fn budgetOf(self: *const Config, rule: rules.Rule) usize {
        return self.budgets.get(rule.name) orelse rule.budget;
    }

    /// Reglas activas, en el orden del catálogo.
    pub fn active(self: *const Config, allocator: std.mem.Allocator) ![]const *const rules.Rule {
        var list = std.ArrayList(*const rules.Rule).init(allocator);
        defer list.deinit();
        for (&rules.CATALOG) |*rule| {
            if (self.severityOf(rule.*) != null) try list.append(rule);
        }
        return list.toOwnedSlice();
    }
};

fn rules_isIgnored(path: []const u8) bool {
    for (rules.ALWAYS_IGNORED) |pattern| {
        if (glob.matches(pattern, path)) return true;
    }
    return false;
}

// ── Pruebas ─────────────────────────────────────────────────────────────────
const testing = std.testing;

test "la configuración por defecto usa el catálogo tal cual" {
    var config = Config.defaults(testing.allocator);
    defer config.deinit();
    try testing.expectEqual(rules.Severity.err, config.severityOf(rules.find("secrets").?).?);
    try testing.expectEqual(@as(usize, 40), config.budgetOf(rules.find("todo-budget").?));
}

test "un valor apagado desactiva la regla" {
    var config = Config.defaults(testing.allocator);
    defer config.deinit();
    try config.settings.put("debug-output", .off);
    try testing.expect(config.severityOf(rules.find("debug-output").?) == null);
}

test "una exclusión por regla no afecta a las demás" {
    var config = Config.defaults(testing.allocator);
    defer config.deinit();
    try config.rule_ignores.append(.{ .rule = "oversized-file", .pattern = "apps/**/*.scss" });
    try testing.expect(config.isIgnoredFor("oversized-file", "apps/web-angular/src/a.scss"));
    try testing.expect(!config.isIgnoredFor("secrets", "apps/web-angular/src/a.scss"));
    try testing.expect(!config.isIgnored("apps/web-angular/src/a.scss"));
}

test "las rutas generadas se ignoran siempre" {
    var config = Config.defaults(testing.allocator);
    defer config.deinit();
    try testing.expect(config.isIgnored("apps/api-java/target/classes/A.class"));
    try testing.expect(config.isIgnored("apps/web-angular/node_modules/x/y.js"));
    // La caché de build de Angular guarda los paquetes de Vite ya empaquetados:
    // no son código escrito aquí y no deben contar en ningún presupuesto.
    const cache = "apps/web-angular/.angular/cache/19.2.27/web/vite/deps/chunk-J6YSA62T.js";
    try testing.expect(config.isIgnored(cache));
    try testing.expect(config.isIgnored("tools/deps-audit/.pytest_cache/v/cache/lastfailed"));
    try testing.expect(!config.isIgnored("apps/api-java/src/main/java/A.java"));
}

test "el formato de la configuración se interpreta" {
    try testing.expectEqual(Setting.off, Setting.parse("off").?);
    try testing.expectEqual(rules.Severity.err, Setting.parse("error").?.level);
    try testing.expect(Setting.parse("sí") == null);
}
