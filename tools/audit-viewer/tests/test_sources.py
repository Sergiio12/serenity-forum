"""Lectura del volcado: NDJSON, JSON, CSV y la API en vivo (sin red real)."""

from __future__ import annotations

import json
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

from serenity_audit_viewer import sources
from serenity_audit_viewer.sources import ApiOptions, SourceError

from .test_model import ROW

NDJSON = "\n".join(
    json.dumps({**ROW, "id": index, "createdAt": f"2026-09-12T09:1{index}:00Z"})
    for index in (3, 1, 2)
)


class LoadTextTest(unittest.TestCase):
    def test_ndjson_is_ordered_by_time(self) -> None:
        events = sources.load_text(".ndjson", NDJSON)
        self.assertEqual([event.id for event in events], [1, 2, 3])

    def test_json_accepts_the_paged_shape_of_the_api(self) -> None:
        payload = json.dumps({"items": [ROW], "totalElements": 1})
        events = sources.load_text(".json", payload)
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0].action, "login_failed")

    def test_csv_round_trips_an_export(self) -> None:
        from serenity_audit_viewer.model import AuditEvent
        from serenity_audit_viewer.report import to_csv

        csv_text = to_csv([AuditEvent.from_row(ROW)])
        events = sources.load_text(".csv", csv_text)
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0].id, 7)

    def test_broken_lines_say_which_line_fails(self) -> None:
        with self.assertRaises(SourceError) as caught:
            sources.load_text(".ndjson", json.dumps(ROW) + "\n{roto}\n")
        self.assertIn("línea 2", str(caught.exception))

    def test_unknown_extension_falls_back_to_ndjson(self) -> None:
        self.assertEqual(len(sources.load_text("", NDJSON)), 3)


class LoadFileTest(unittest.TestCase):
    def test_reads_a_file_from_disk(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "volcado.ndjson"
            path.write_text(NDJSON, encoding="utf-8")
            messages: list[str] = []
            events = sources.load_file(path, progress=messages.append)
        self.assertEqual(len(events), 3)
        self.assertTrue(any("eventos cargados" in message for message in messages))

    def test_missing_file_is_reported(self) -> None:
        with self.assertRaises(SourceError):
            sources.load_file(Path("/no/existe/volcado.ndjson"))


class ApiOptionsTest(unittest.TestCase):
    def test_base_url_and_token_from_a_full_url(self) -> None:
        options = ApiOptions.from_url("http://localhost:8080?token=abc&limit=25")
        self.assertEqual(options.base_url, "http://localhost:8080")
        self.assertEqual(options.token, "abc")
        self.assertEqual(options.limit, 25)

    def test_export_url_carries_the_filters(self) -> None:
        options = ApiOptions("http://foro.local:8080/", token="t", actor="admin", action="login_failed")
        url = options.export_url()
        self.assertTrue(url.startswith("http://foro.local:8080/api/admin/audit/export?"))
        self.assertIn("actor=admin", url)
        self.assertIn("action=login_failed", url)
        self.assertIn("limit=1000", url)

    def test_actions_url_points_at_the_catalogue(self) -> None:
        self.assertEqual(
            ApiOptions("http://x").actions_url(), "http://x/api/admin/audit/actions"
        )


class FetchApiTest(unittest.TestCase):
    def _response(self, payload: str):
        response = mock.MagicMock()
        response.read.return_value = payload.encode("utf-8")
        response.__enter__ = lambda self: self
        response.__exit__ = lambda *_: False
        return response

    def test_downloads_and_parses_the_dump(self) -> None:
        with mock.patch("urllib.request.urlopen", return_value=self._response(NDJSON)) as opened:
            events = sources.fetch_api(ApiOptions("http://localhost:8080", token="t"))
        self.assertEqual(len(events), 3)
        request = opened.call_args.args[0]
        self.assertEqual(request.get_header("Authorization"), "Bearer t")

    def test_explains_a_rejected_token(self) -> None:
        error = urllib.error.HTTPError("http://x", 403, "Forbidden", {}, None)
        with mock.patch("urllib.request.urlopen", side_effect=error), self.assertRaises(
            SourceError
        ) as caught:
            sources.fetch_api(ApiOptions("http://x"))
        self.assertIn("administradora", str(caught.exception))

    def test_explains_an_unreachable_api(self) -> None:
        error = urllib.error.URLError("conexión rechazada")
        with mock.patch("urllib.request.urlopen", side_effect=error), self.assertRaises(
            SourceError
        ) as caught:
            sources.fetch_api(ApiOptions("http://x"))
        self.assertIn("no se pudo contactar", str(caught.exception))

    def test_action_catalogue_is_optional(self) -> None:
        with mock.patch("urllib.request.urlopen", return_value=self._response('[{"action":"login_ok","count":3}]')):
            catalogue = sources.fetch_actions(ApiOptions("http://x"))
        self.assertEqual(catalogue, [("login_ok", 3)])

        with mock.patch("urllib.request.urlopen", side_effect=urllib.error.URLError("nope")):
            self.assertEqual(sources.fetch_actions(ApiOptions("http://x")), [])


if __name__ == "__main__":
    unittest.main()
