"""Pruebas de la lectura de fuentes Java: los textos que emite el servidor."""

from __future__ import annotations

import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

from serenity_i18n_map import cli
from serenity_i18n_map.server import (
    ConstantTable,
    fold,
    scan_java_tree,
    split_top_level,
    strip_comments,
    texts_of,
)

SERVICE = '''
package com.serenity.forum.user;

import com.serenity.forum.common.*;

/** Comentario con "comillas" y new BadRequestException("no cuenta"). */
public class FollowService {
    public static final String LIMIT_RULE = "Como mucho " + MAX + " seguidos."; // new X("tampoco")
    private static final int MAX = 50;

    void follow(ForumUser followed, String username) {
        if (same) {
            throw new BadRequestException("No puedes seguirte a ti mismo.");
        }
        if (already) {
            throw new ConflictException("Ya sigues a {0}.", followed.getUsername());
        }
        if (full) {
            throw new BadRequestException(LIMIT_RULE);
        }
        users.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        throw NotFoundException.of("No sigues a {0}", username);
        notifications.notify(followed, follower, NotificationType.FOLLOW, null, null,
                Notice.of("{0} ahora te sigue.", follower.getUsername()));
    }

    void mixed(String name) {
        throw new ForbiddenException("Hola " + name + ".");
    }

    void forwarded(String reason) {
        throw new BadRequestException(reason);
    }

    void flood(String account) {
        guard("thread|" + account, 5, "Has abierto demasiados hilos. Espera un poco.");
        throw new FloodingException("Ya has descargado tus datos hoy.", retryAfter);
    }

    public record Request(
            @NotBlank(message = "el nombre no puede estar vacío")
            @Size(max = 20, message = Rules.TOO_LONG) String name,
            String message) {
        void set() {
            this.message = message;
        }
    }
}
'''

RULES = '''
package com.serenity.forum.user;

public final class Rules {
    public static final String TOO_LONG =
            "el nombre no puede superar los " + Limits.NAME + " caracteres";
}
'''

LIMITS = '''
package com.serenity.forum.user;

public final class Limits {
    public static final int NAME = 20;
    static final String SQL = """
            select "x" from y
            """;
}
'''

HANDLER = '''
package com.serenity.forum.common;

public class RestExceptionHandler {
    ProblemDetail a(MissingServletRequestParameterException ex) {
        return build(HttpStatus.BAD_REQUEST, "Falta el parámetro obligatorio '{0}'.",
                ex.getParameterName());
    }
    ProblemDetail b(Exception ex) {
        return build(status, ex.getReason() == null ? status.getReasonPhrase() : ex.getReason());
    }
    ProblemDetail c(TypeMismatch ex) {
        Object expected = ex.getRequiredType() == null ? MessageKey.of("esperado") : ex.getType();
        return build(HttpStatus.BAD_REQUEST, "El parámetro '{0}' no tiene el tipo {1}.",
                ex.getName(), expected);
    }
}
'''

NOT_FOUND = '''
package com.serenity.forum.common;

public class NotFoundException extends ApiException {
    public NotFoundException(String resource, Object id) {
        super(HttpStatus.NOT_FOUND,
                isFeminine(resource) ? "{0} no encontrada: {1}" : "{0} no encontrado: {1}",
                MessageKey.of(resource), id);
    }
    public static NotFoundException of(String template, Object... args) {
        return new NotFoundException(template, args);
    }
}
'''

EXPECTED_KEYS = {
    "No puedes seguirte a ti mismo.",
    "Ya sigues a {0}.",
    "Como mucho 50 seguidos.",
    "Usuario",
    "No sigues a {0}",
    "{0} ahora te sigue.",
    "el nombre no puede estar vacío",
    "el nombre no puede superar los 20 caracteres",
    "Falta el parámetro obligatorio '{0}'.",
    "esperado",
    "El parámetro '{0}' no tiene el tipo {1}.",
    "{0} no encontrada: {1}",
    "{0} no encontrado: {1}",
    "Has abierto demasiados hilos. Espera un poco.",
    "Ya has descargado tus datos hoy.",
}


def make_api(dictionary: dict[str, str] | None = None) -> Path:
    root = Path(tempfile.mkdtemp())
    base = root / "src" / "main" / "java" / "com" / "serenity" / "forum"
    (base / "user").mkdir(parents=True)
    (base / "common").mkdir(parents=True)
    (base / "user" / "FollowService.java").write_text(SERVICE, encoding="utf-8")
    (base / "user" / "Rules.java").write_text(RULES, encoding="utf-8")
    (base / "user" / "Limits.java").write_text(LIMITS, encoding="utf-8")
    (base / "common" / "RestExceptionHandler.java").write_text(HANDLER, encoding="utf-8")
    (base / "common" / "NotFoundException.java").write_text(NOT_FOUND, encoding="utf-8")
    i18n = root / "src" / "main" / "resources" / "i18n"
    i18n.mkdir(parents=True)
    entries = {key: f"EN {key}" for key in EXPECTED_KEYS} if dictionary is None else dictionary
    (i18n / "en.json").write_text(json.dumps(entries, ensure_ascii=False), encoding="utf-8")
    return root


class JavaReadingTest(unittest.TestCase):
    def test_strip_comments_keeps_strings_and_line_numbers(self) -> None:
        source = 'a("// no es comentario"); // sí\n/* bloque\n */ b("x");'
        stripped = strip_comments(source)
        self.assertEqual(stripped, 'a("// no es comentario"); \n\n b("x");')

    def test_split_top_level_respects_quotes_and_parens(self) -> None:
        self.assertEqual(
            split_top_level('"a, b" + f(x, y) + "c"', "+"),
            ['"a, b"', "f(x, y)", '"c"'],
        )
        self.assertEqual(split_top_level('cond ? "a: b" : "c"', ":"), ['cond ? "a: b"', '"c"'])

    def test_fold_resolves_constants_across_files(self) -> None:
        table = ConstantTable()
        table.collect('static final int MAX = 50; static final String RULE = "Hasta " + MAX + ".";')
        self.assertEqual(fold('"x" + Clase.RULE', table), "xHasta 50.")
        self.assertIsNone(fold('"x" + variable', table))

    def test_texts_of_classifies_literal_mixed_and_dynamic(self) -> None:
        table = ConstantTable()
        self.assertEqual(texts_of('"Hola"', table), (["Hola"], False, False))
        self.assertEqual(texts_of('"Hola " + nombre', table), ([], True, False))
        self.assertEqual(texts_of("reason", table), ([], False, True))
        self.assertEqual(texts_of('a ? "Sí" : "No"', table), (["Sí", "No"], False, False))

    def test_scan_tree_collects_keys_mixed_and_dynamic(self) -> None:
        usage = scan_java_tree(make_api() / "src" / "main" / "java")
        self.assertEqual(set(usage.keys), EXPECTED_KEYS)
        self.assertEqual([m.text for m in usage.mixed], ['"Hola " + name + "."'])
        self.assertEqual([m.line for m in usage.mixed], [29])
        self.assertEqual(
            sorted(m.text for m in usage.dynamic),
            ["ex.getReason() == null ? status.getReasonPhrase() : ex.getReason()", "reason"],
        )


class ServerCliTest(unittest.TestCase):
    def run_cli(self, *args: str) -> tuple[int, str]:
        out = io.StringIO()
        with redirect_stdout(out):
            code = cli.main(list(args))
        return code, out.getvalue()

    def test_server_check_reports_the_mixed_concatenation_only(self) -> None:
        code, out = self.run_cli("--api", str(make_api()), "server-check")
        self.assertEqual(code, 1)
        self.assertIn("FollowService.java:29: texto concatenado con una variable", out)
        self.assertIn("15 claves", out)
        self.assertIn("2 paso(s) de variable", out)
        self.assertIn("1 hallazgo(s)", out)

    def test_server_check_reports_missing_orphan_and_placeholders(self) -> None:
        entries = {key: f"EN {key}" for key in EXPECTED_KEYS}
        del entries["Usuario"]
        entries["Ya sigues a {0}."] = "You already follow {1}."
        entries["Nadie la emite"] = "Orphan"
        code, out = self.run_cli("--api", str(make_api(entries)), "server-check")
        self.assertEqual(code, 1)
        self.assertIn("falta la clave «Usuario» (com/serenity/forum/user/FollowService.java)", out)
        self.assertIn("entrada huérfana «Nadie la emite»", out)
        self.assertIn("los marcadores de «Ya sigues a {0}.» no coinciden", out)

    def test_server_keys_lists_what_the_dictionary_lacks(self) -> None:
        code, out = self.run_cli("--api", str(make_api({})), "server-keys")
        self.assertEqual(code, 0)
        self.assertEqual(set(json.loads(out)), EXPECTED_KEYS)

    def test_server_report_lists_files_and_pass_throughs(self) -> None:
        code, out = self.run_cli("--api", str(make_api()), "server-report")
        self.assertEqual(code, 0)
        self.assertIn("com/serenity/forum/user/FollowService.java", out)
        self.assertIn("Pasos de variable", out)
        self.assertIn("FollowService.java:33: reason", out)

    def test_server_check_refuses_a_folder_without_sources(self) -> None:
        with self.assertRaises(SystemExit):
            self.run_cli("--api", tempfile.mkdtemp(), "server-check")
