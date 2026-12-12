#!/usr/bin/env python3
"""Local preview: serves public/ on http://localhost:8888.

Rendering happens in the browser (umbruch as WebAssembly, public/umbruch, see
scripts/fetch-umbruch.sh), so this only has to serve files with the right types.

Usage: scripts/dev.py [port]
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8888


class Handler(SimpleHTTPRequestHandler):
    # module workers and WebAssembly.instantiateStreaming insist on these types
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".wasm": "application/wasm"}

    def end_headers(self):
        self.send_header("cache-control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    if not (ROOT / "public" / "umbruch" / "umbruch_wasm_bg.wasm").exists():
        sys.exit("public/umbruch is missing; run scripts/fetch-umbruch.sh first")
    print(f"Umbruch Studio on http://localhost:{PORT}")
    try:
        ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(ROOT / "public"))).serve_forever()
    except KeyboardInterrupt:
        pass
