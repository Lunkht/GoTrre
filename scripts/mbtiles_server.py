"""Serve the GoTrre MBTiles as XYZ vector tiles plus the local demo app.

Usage (from the project root):
  "C:\Program Files\QGIS 4.2.2\bin\python-qgis.bat" scripts\mbtiles_server.py

Then open http://localhost:8080/maplibre.html (or /index.html).
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import posixpath
import sqlite3
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MBTILES = (
    ROOT / "data" / "mbtiles" / "gotrre-world.mbtiles"
    if (ROOT / "data" / "mbtiles" / "gotrre-world.mbtiles").is_file()
    else ROOT / "data" / "mbtiles" / "geolan-world.mbtiles"
)
DEFAULT_APP = ROOT / "app"

mimetypes.add_type("application/x-protobuf", ".pbf")
mimetypes.add_type("application/geo+json", ".geojson")


class TileHandler(SimpleHTTPRequestHandler):
    mbtiles_path: Path
    metadata: dict[str, str]

    def end_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:
        if "/tiles/" in self.path:
            return
        super().log_message(fmt, *args)

    def _send_json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _base_url(self) -> str:
        host = self.headers.get("Host", f"localhost:{self.server.server_port}")
        return f"http://{host}"

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        if path == "/tiles.json":
            vector_layers = []
            try:
                vector_layers = json.loads(self.metadata.get("json", "{}")).get("vector_layers", [])
            except json.JSONDecodeError:
                pass
            payload = {
                "tilejson": "3.0.0",
                "name": self.metadata.get("name", "gotrre"),
                "description": self.metadata.get("description", ""),
                "attribution": "Natural Earth (public domain)",
                "tiles": [self._base_url() + "/tiles/{z}/{x}/{y}.pbf"],
                "minzoom": int(self.metadata.get("minzoom", 0)),
                "maxzoom": int(self.metadata.get("maxzoom", 7)),
                "bounds": [float(v) for v in self.metadata.get("bounds", "-180,-85,180,85").split(",")],
                "center": [float(v) for v in self.metadata.get("center", "0,0,2").split(",")],
                "scheme": "xyz",
                "format": "pbf",
                "vector_layers": vector_layers,
            }
            self._send_json(payload)
            return

        if path.startswith("/tiles/"):
            pieces = path.strip("/").split("/")
            if len(pieces) != 4 or pieces[0] != "tiles":
                self.send_error(400, "Invalid tile path")
                return
            try:
                if not pieces[3].endswith(".pbf"):
                    raise ValueError
                zoom = int(pieces[1])
                x = int(pieces[2])
                y = int(pieces[3][:-4])
                tms_y = (1 << zoom) - 1 - y
            except (ValueError, OverflowError):
                self.send_error(400, "Invalid tile coordinates")
                return

            connection = sqlite3.connect(f"file:{self.mbtiles_path}?mode=ro", uri=True)
            try:
                row = connection.execute(
                    "SELECT tile_data FROM tiles WHERE zoom_level=? AND tile_column=? AND tile_row=?",
                    (zoom, x, tms_y),
                ).fetchone()
            finally:
                connection.close()

            if not row or not row[0]:
                self.send_response(204)
                self.end_headers()
                return

            tile = bytes(row[0])
            self.send_response(200)
            self.send_header("Content-Type", "application/x-protobuf")
            if tile[:2] == b"\x1f\x8b":
                self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(tile)))
            self.end_headers()
            self.wfile.write(tile)
            return

        if path in ("/style.json", "/style-night.json"):
            night = path == "/style-night.json"
            colors = {
                "ocean": "#141414" if night else "#eaf3fb",
                "land": "#2b2b2b" if night else "#d9e8f5",
                "land_outline": "#4d4d4d" if night else "#9fb6c9",
                "coast": "#ffffff" if night else "#2f5f82",
                "border": "#9a9a9a" if night else "#4d7799",
                "road": "#c9c9c9" if night else "#2f8f5b",
                "road_casing": "#4d4d4d" if night else "#155f3d",
                "label": "#ffffff" if night else "#163247",
                "halo": "#1a1a1a" if night else "#ffffff",
            }
            payload = {
                "version": 8,
                "name": "GoTrre Vector" + (" Night" if night else ""),
                "glyphs": self._base_url() + "/glyphs/{fontstack}/{range}.pbf",
                "sources": {"world": {"type": "vector", "url": self._base_url() + "/tiles.json"}},
                "layers": [
                    {"id": "ocean", "type": "background",
                     "paint": {"background-color": colors["ocean"]}},
                    {"id": "countries", "type": "fill", "source": "world", "source-layer": "countries",
                     "paint": {"fill-color": colors["land"], "fill-outline-color": colors["land_outline"]}},
                    {"id": "coastline", "type": "line", "source": "world", "source-layer": "coastline",
                     "paint": {"line-color": colors["coast"], "line-width": 1.6}},
                    {"id": "borders", "type": "line", "source": "world", "source-layer": "borders",
                     "paint": {"line-color": colors["border"], "line-width": 0.9}},
                    {"id": "roads-casing", "type": "line", "source": "world", "source-layer": "roads",
                     "minzoom": 3, "paint": {"line-color": colors["road_casing"],
                                             "line-width": 2.2, "line-opacity": 0.55}},
                    {"id": "roads", "type": "line", "source": "world", "source-layer": "roads",
                     "minzoom": 3, "paint": {"line-color": colors["road"], "line-width": 1.2}},
                    {"id": "names", "type": "symbol", "source": "world", "source-layer": "labels",
                     "layout": {"text-field": ["coalesce", ["get", "name_fr"], ["get", "name"]],
                                "text-font": ["Noto Sans Regular"], "text-size": 12},
                     "paint": {"text-color": colors["label"], "text-halo-color": colors["halo"],
                               "text-halo-width": 1.2}},
                ],
            }
            self._send_json(payload)
            return

        super().do_GET()


def read_metadata(path: Path) -> dict[str, str]:
    connection = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        return dict(connection.execute("SELECT name, value FROM metadata").fetchall())
    finally:
        connection.close()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mbtiles", type=Path, default=DEFAULT_MBTILES)
    parser.add_argument("--app", type=Path, default=DEFAULT_APP)
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()

    if not args.mbtiles.is_file():
        print(f"MBTiles introuvable : {args.mbtiles}", file=sys.stderr)
        return 1
    if not args.app.is_dir():
        print(f"Dossier app introuvable : {args.app}", file=sys.stderr)
        return 1

    metadata = read_metadata(args.mbtiles)
    TileHandler.mbtiles_path = args.mbtiles
    TileHandler.metadata = metadata
    handler = partial(TileHandler, directory=str(args.app))

    server = ThreadingHTTPServer((args.host, args.port), handler)
    print(f"GoTrre : http://{args.host}:{args.port}/index.html")
    print(f"Mode vectoriel : http://{args.host}:{args.port}/maplibre.html")
    print(f"TileJSON : http://{args.host}:{args.port}/tiles.json")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nArret du serveur.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
