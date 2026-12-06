"""PriceRadar's single-user loopback preview. Not a public web server."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import sqlite3
from threading import Event, Lock, Thread
from time import monotonic
from urllib.parse import parse_qs, urlsplit

from providers import ProviderError, configured
from tracking import Tracker

ROOT = Path(__file__).resolve().parent
STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/live.html": ("live.html", "text/html; charset=utf-8"),
    "/live.js": ("live.js", "text/javascript; charset=utf-8"),
    "/live.css": ("live.css", "text/css; charset=utf-8"),
}
PROVIDER_NAMES = ("bestbuy", "ebay", "authorized", "demo")


class App:
    def __init__(self, providers, tracker, poll_seconds):
        self.providers = providers
        self.tracker = tracker
        self.poll_seconds = poll_seconds
        self.stop = Event()
        self.limiter = Lock()
        self.last = {}
        self.pool = ThreadPoolExecutor(max_workers=4)

    def can_fetch(self, route):
        with self.limiter:
            instant = monotonic()
            if instant - self.last.get(route, -100.0) < 1:
                return False
            self.last[route] = instant
            return True

    def search(self, query, zip_code, pickup):
        def run(name):
            provider = self.providers.get(name)
            if provider is None:
                return [], {"provider": name, "status": "disabled", "message": "Not configured."}
            if pickup and name != "ebay":
                msg = ("Use the Find pickup button on a Best Buy result."
                       if name == "bestbuy" else "This source does not report local pickup.")
                return [], {"provider": name, "status": "unsupported", "message": msg}
            try:
                return provider.search(query, zip_code, pickup), {
                    "provider": name, "status": "ok", "message": "Lookup complete."}
            except ProviderError as exc:
                return [], {"provider": name, "status": "error", "message": str(exc)}

        offers, sources = [], []
        names = [name for name in PROVIDER_NAMES if name in self.providers or name in ("bestbuy", "ebay")]
        for found, status in self.pool.map(run, names):
            offers.extend(found)
            sources.append(status)
        return {"offers": offers, "sources": sources}

    def refresh(self, provider, id):
        if provider not in ("demo", "authorized") or provider not in self.providers:
            return None
        try:
            return self.providers[provider].get(id)
        except ProviderError:
            return None

    def poll(self):
        while not self.stop.is_set():
            try:
                self.tracker.poll(self.refresh)
            except sqlite3.Error:
                print("Tracking database unavailable; will retry.", flush=True)
            self.stop.wait(self.poll_seconds)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        # Don't log searches, ZIPs, or provider responses.
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def _respond(self, status, body, content_type, *, demo_page=False):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        csp = ("default-src 'self'; base-uri 'none'; frame-ancestors 'none'; "
               "object-src 'none'; form-action 'self'; connect-src 'self'; "
               "script-src 'self'; style-src 'self'")
        if demo_page:
            csp = csp.replace("script-src 'self'; style-src 'self'",
                              "script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'")
        self.send_header("Content-Security-Policy", csp)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, status, body):
        self._respond(status, json.dumps(body, allow_nan=False).encode(), "application/json; charset=utf-8")

    def _dispatch(self):
        port = self.server.server_port
        app = self.server.app
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if self.headers.get("Host", "") not in hosts:
            return self._json(403, {"error": "Use the local address printed by the server."})
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self._json(403, {"error": "Cross-site requests are not allowed."})
        origin = self.headers.get("Origin")
        if (origin is not None and origin not in {"http://" + h for h in hosts}
                or self.command in ("POST", "DELETE") and origin is None):
            return self._json(403, {"error": "Use the PriceRadar page to change tracking."})
        try:
            if len(self.path) > 2500:
                raise ValueError("Request is too long.")
            uri = urlsplit(self.path)
            params = parse_qs(uri.query, keep_blank_values=True, max_num_fields=6)
        except ValueError:
            return self._json(400, {"error": "Invalid request URL."})

        def param(key):
            values = params.get(key, [""])
            if len(values) != 1:
                raise ValueError("Repeated parameter.")
            return values[0].strip()

        try:
            if self.command in ("GET", "HEAD") and uri.path in STATIC:
                path, content_type = STATIC[uri.path]
                return self._respond(200, (ROOT / path).read_bytes(), content_type,
                                     demo_page=path == "index.html")
            if self.command == "GET" and uri.path == "/api/search":
                query, zip_code, pickup = param("q"), param("zip"), param("pickup")
                if not 2 <= len(query) <= 100 or any(ord(c) < 32 for c in query):
                    raise ValueError("Enter a product name, model, or barcode (2–100 characters).")
                if zip_code and not re.fullmatch(r"[0-9]{5}", zip_code):
                    raise ValueError("Enter a five-digit US ZIP code.")
                if pickup not in ("", "0", "1") or pickup == "1" and not zip_code:
                    raise ValueError("Local pickup requires a five-digit US ZIP code.")
                if not app.can_fetch("search"):
                    return self._json(429, {"error": "Wait a second before searching again."})
                return self._json(200, app.search(query, zip_code, pickup == "1"))
            if self.command == "GET" and uri.path == "/api/stores":
                sku, zip_code = param("sku"), param("zip")
                if not re.fullmatch(r"[0-9]{1,14}", sku) or not re.fullmatch(r"[0-9]{5}", zip_code):
                    raise ValueError("A valid Best Buy SKU and five-digit US ZIP are required.")
                if not app.can_fetch("stores"):
                    return self._json(429, {"error": "Wait a second before trying again."})
                if "bestbuy" not in app.providers:
                    return self._json(503, {"error": "Best Buy is not configured."})
                return self._json(200, {"stores": app.providers["bestbuy"].stores(sku, zip_code)})
            if uri.path == "/api/tracks":
                if self.command == "GET":
                    return self._json(200, {"tracks": app.tracker.list()})
                if self.command == "DELETE":
                    id = param("id")
                    if not re.fullmatch(r"[0-9]{1,19}", id) or int(id) > 2**63 - 1:
                        raise ValueError("Invalid tracking ID.")
                    return self._json(200, {"removed": app.tracker.remove(int(id))})
                if self.command == "POST":
                    if self.headers.get_content_type() != "application/json":
                        return self._json(415, {"error": "JSON is required."})
                    size = self.headers.get("Content-Length", "")
                    if not re.fullmatch(r"[0-9]{1,4}", size) or not 1 <= int(size) <= 4096:
                        return self._json(400, {"error": "Invalid request body size."})
                    data = json.loads(self.rfile.read(int(size)))
                    if not isinstance(data, dict):
                        raise ValueError("Expected a JSON object.")
                    provider, id, target = (data.get(k) for k in ("provider", "offer_id", "target_cents"))
                    if provider not in ("demo", "authorized") or not isinstance(id, str) or not (
                        re.fullmatch(r"[A-Za-z0-9_-]{1,80}", id)
                    ) or type(target) is not int or not 1 <= target <= 10_000_000:
                        raise ValueError("Choose a trackable offer and a valid target price.")
                    entry = app.refresh(provider, id)
                    if entry is None:
                        return self._json(404, {"error": "That tracking offer is no longer available."})
                    return self._json(201, app.tracker.add(entry, target))
            return self._json(404, {"error": "Not found."})
        except (json.JSONDecodeError, UnicodeError, RecursionError):
            return self._json(400, {"error": "Invalid JSON."})
        except ValueError as exc:
            return self._json(400, {"error": str(exc)})
        except ProviderError as exc:
            return self._json(502, {"error": str(exc)})
        except (OSError, sqlite3.Error):
            return self._json(503, {"error": "Local storage unavailable. Try again later."})

    do_GET = do_HEAD = do_POST = do_DELETE = _dispatch


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--data-dir", type=Path, default=Path.home() / ".priceradar-usa")
    parser.add_argument("--poll-seconds", type=int, default=300)
    parser.add_argument("--demo", action="store_true", help="Enable clearly labeled sample offers.")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535 or not 30 <= args.poll_seconds <= 86400:
        parser.error("Use a port from 1024 to 65535 and a poll interval from 30 to 86400 seconds.")
    args.data_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    provider_map = configured(ROOT, demo=args.demo)
    allowed = {"demo", "authorized"} & provider_map.keys()
    app = App(provider_map, Tracker(args.data_dir / "history.sqlite3",
                                   allowed_providers=allowed), args.poll_seconds)
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.app = app
        poll = Thread(target=app.poll, daemon=True)
        poll.start()
        print(f"PriceRadar 0.2: http://127.0.0.1:{args.port}/live.html", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            app.stop.set()
            poll.join(timeout=3)
            app.pool.shutdown(wait=True, cancel_futures=True)


if __name__ == "__main__":
    main()
