"""Pruebas del cruce de superficie API frontend↔backend."""

from __future__ import annotations

import contextlib
import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path

from serenity_api_surface_map.backend import parse_controller
from serenity_api_surface_map.cli import main
from serenity_api_surface_map.frontend import parse_calls
from serenity_api_surface_map.model import Call, Endpoint, normalize_path
from serenity_api_surface_map.report import analyze

CONTROLLER = """
package com.serenity.forum.category;

@RestController
@RequestMapping("/api/forums")
public class CategoryController {

    @GetMapping
    public List<Board> all() { return null; }

    @GetMapping("/{slug}")
    public Board one() { return null; }

    @PostMapping("/{slug}/read")
    public MarkResponse markRead() { return null; }

    @GetMapping(value = "/{slug}/boards", produces = "application/json")
    public List<Board> boards() { return null; }

    @org.springframework.web.bind.annotation.DeleteMapping("/{slug}/watch")
    public void unwatch() { return null; }
}
"""

SERVICE_TS = """
export class ForumApiService {
  boards() {
    return this.http.get<Board[]>(`/api/forums/${slug}/boards`);
  }
  markRead(slug: string) {
    return this.http.post('/api/forums/' + slug + '/read', {});
  }
  one() {
    return this.http.get<Page<Board>>(`/api/forums/${slug}`, { params });
  }
  ghost() {
    return this.http.delete<void>(`/api/forums/${slug}/ghost`);  // sin ruta
  }

  multiline() {
    return this.http
      .post<AuthResponse>('/api/auth/login', { identifier, password })
      .subscribe();
  }
  wrongVerb() {
    return this.http.post(`/api/forums/${slug}/boards`, {});  // verbo incorrecto
  }
  unrelated() {
    return this.http.get('/version.txt');  // fuera de /api: ignorada
  }
}
"""


class NormalizePathTest(unittest.TestCase):
    def test_spring_and_template_variables_collapse_to_same_segment(self) -> None:
        self.assertEqual(
            normalize_path("/api/posts/{postId}/edit-history"),
            "/api/posts/{}/edit-history",
        )
        self.assertEqual(
            normalize_path("/api/posts/${postId}/edit-history"),
            "/api/posts/{}/edit-history",
        )

    def test_duplicate_slashes_and_trailing_slash_are_cleaned(self) -> None:
        self.assertEqual(normalize_path("/api//forums/"), "/api/forums")

    def test_query_string_is_dropped(self) -> None:
        self.assertEqual(
            normalize_path("/api/notifications?page=0&size=10"),
            "/api/notifications",
        )


class BackendScanTest(unittest.TestCase):
    def test_class_prefix_joins_every_method_mapping(self) -> None:
        endpoints = parse_controller(CONTROLLER, "forum/CategoryController.java")
        self.assertEqual(
            {(e.method, e.path) for e in endpoints},
            {
                ("GET", "/api/forums"),
                ("GET", "/api/forums/{}"),  # genérico anidado
                ("POST", "/api/forums/{}/read"),
                ("GET", "/api/forums/{}/boards"),
                ("DELETE", "/api/forums/{}/watch"),
            },
        )

    def test_sources_point_at_the_mapping_line(self) -> None:
        endpoints = parse_controller(CONTROLLER, "forum/CategoryController.java")
        read = next(e for e in endpoints if e.path == "/api/forums/{}/read")
        self.assertTrue(read.source.startswith("forum/CategoryController.java:"))

    def test_file_without_request_mapping_yields_nothing(self) -> None:
        self.assertEqual(parse_controller("class Plain {}", "Plain.java"), [])


class FrontendScanTest(unittest.TestCase):
    def test_http_calls_under_api_are_collected_with_normalized_paths(self) -> None:
        calls = parse_calls(SERVICE_TS, "core/forum-api.service.ts")
        self.assertEqual(
            {(c.method, c.path) for c in calls},
            {
                ("GET", "/api/forums/{}/boards"),
                ("GET", "/api/forums/{}"),  # genérico anidado
                ("DELETE", "/api/forums/{}/ghost"),
                ("POST", "/api/forums/{}/boards"),
                ("POST", "/api/auth/login"),
            },
        )

    def test_spec_files_are_skipped(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "a.spec.ts").write_text(SERVICE_TS, encoding="utf-8")
            (root / "a.service.ts").write_text(SERVICE_TS, encoding="utf-8")
            calls = scan_root(root)
        self.assertTrue(calls)
        self.assertTrue(all(".spec." not in c.source for c in calls))


class AnalyzeTest(unittest.TestCase):
    def test_missing_route_and_wrong_verb_are_distinguished(self) -> None:
        endpoints = [
            Endpoint("GET", "/api/forums/{}/boards", "Back.java:1"),
            Endpoint("POST", "/api/forums/{}/read", "Back.java:2"),
        ]
        calls = [
            Call("GET", "/api/forums/{}/boards", "front.ts:1"),          # existe
            Call("POST", "/api/forums/{}/read", "front.ts:2"),           # existe
            Call("DELETE", "/api/forums/{}/ghost", "front.ts:3"),        # sin ruta
            Call("POST", "/api/forums/{}/boards", "front.ts:4"),         # verbo mal
        ]
        report = analyze(endpoints, calls)
        reasons = {(c.call.method, c.call.path): c.reason for c in report.broken_calls}
        self.assertEqual(
            reasons,
            {
                ("DELETE", "/api/forums/{}/ghost"): "path",
                ("POST", "/api/forums/{}/boards"): "method",
            },
        )
        self.assertFalse(report.ok())

    def test_unused_endpoints_are_reported_but_do_not_fail(self) -> None:
        endpoints = [Endpoint("GET", "/api/forums", "Back.java:1")]
        report = analyze(endpoints, [])
        self.assertTrue(report.ok())
        self.assertEqual([e.path for e in report.unused_endpoints], ["/api/forums"])

    def test_duplicate_calls_are_reported_once(self) -> None:
        calls = [
            Call("DELETE", "/api/ghost", "a.ts:1"),
            Call("DELETE", "/api/ghost", "b.ts:2"),
        ]
        report = analyze([], calls)
        self.assertEqual(len(report.broken_calls), 1)


class CliTest(unittest.TestCase):
    """End-to-end: fixture mínimo de repo → códigos de salida y JSON."""

    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp())
        back = self.tmp / "apps/api-java/src/main/java/com/x"
        front = self.tmp / "apps/web-angular/src/app"
        back.mkdir(parents=True)
        front.mkdir(parents=True)
        (back / "ThingController.java").write_text(
            '@RestController\n@RequestMapping("/api/things")\nclass ThingController {\n'
            '    @GetMapping("/{id}")\n    Object one() { return null; }\n'
            "}\n",
            encoding="utf-8",
        )
        self.front = front

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_clean_surface_exits_zero(self) -> None:
        (self.front / "thing.service.ts").write_text(
            "const r = this.http.get<Thing>(`/api/things/${id}`);\n",
            encoding="utf-8",
        )
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = main(["--root", str(self.tmp), "--json"])
        self.assertEqual(code, 0)
        payload = json.loads(out.getvalue())
        self.assertEqual(payload["broken_calls"], [])
        self.assertEqual(
            [e["path"] for e in payload["unused_endpoints"]],
            [],
        )

    def test_broken_call_exits_one_and_names_it(self) -> None:
        (self.front / "thing.service.ts").write_text(
            "const r = this.http.post(`/api/things/${id}/fire`, {});\n",
            encoding="utf-8",
        )
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = main(["--root", str(self.tmp)])
        self.assertEqual(code, 1)
        self.assertIn("/api/things/{}/fire", out.getvalue())

    def test_missing_tree_exits_two(self) -> None:
        with contextlib.redirect_stderr(io.StringIO()):
            code = main(["--root", str(self.tmp / "nowhere")])
        self.assertEqual(code, 2)


def scan_root(root: Path) -> list[Call]:
    """Pequeño alias: discover no admite *file* paths en las clases de arriba."""
    from serenity_api_surface_map.frontend import scan_frontend

    return scan_frontend(root)


if __name__ == "__main__":
    unittest.main()
