"""Optional loopback server for the self-contained app, with Ollama planning and Python checks."""
import argparse
import json
import secrets
import subprocess
import sys
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def ollama(args, payload):
    model = args.model
    # A local model receives only a planning prompt, never files or the observation array.
    req = urllib.request.Request(
        f"http://127.0.0.1:{args.ollama_port}/api/chat",
        data=json.dumps({"model": model, "messages": [{"role": "user", "content": payload}],
                         "format": "json", "stream": False, "think": False,
                         "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 240}}).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **kw):
            return None
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    with client.open(req, timeout=80) as raw:
        data = json.loads(raw.read(64000))
    return {"text": data["message"]["content"], "model": model,
            "input": data.get("prompt_eval_count"), "output": data.get("eval_count")}


def check(values):
    # Execute one bundled, reviewed recipe. Never evaluate model/user-provided Python.
    job = subprocess.run([sys.executable, "-I", "-S", "-B", str(ROOT / "tools" / "verify_stats.py")],
                         input=json.dumps(values).encode(), capture_output=True, timeout=5, check=True)
    return json.loads(job.stdout)


def serve(args):
    authority = f"127.0.0.1:{args.port}"
    key = secrets.token_urlsafe(24)
    content = (ROOT / "index.html").read_text("utf-8").replace(
        '<meta name="local-check" content="">', f'<meta name="local-check" content="{key}">', 1).encode()

    class Handler(BaseHTTPRequestHandler):
        def send_body(self, status, body=b"{}", mime="application/json"):
            self.send_response(status)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Content-Type", mime+"; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.headers.get("Host") != authority or self.path not in ("/", "/index.html"):
                return self.send_body(404)
            self.send_body(200, content, "text/html")

        def do_POST(self):
            if (self.headers.get("Host") != authority or self.headers.get("Origin") != "http://"+authority
                    or self.headers.get("X-Local") != key or self.headers.get_content_type() != "application/json"):
                return self.send_body(403)
            try:
                length = int(self.headers.get("Content-Length", 0))
                if not 0 < length <= 600000:
                    return self.send_body(413)
                payload = json.loads(self.rfile.read(length))
                if self.path == "/api/plan" and isinstance(payload, str) and len(payload) <= 8500:
                    result = ollama(args, payload)
                elif self.path == "/api/check":
                    result = check(payload)
                else:
                    return self.send_body(400)
                self.send_body(200, json.dumps(result, allow_nan=False).encode())
            except Exception:
                self.send_body(502)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        print("SHMAgent 2.0 -> http://"+authority+"/", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="qwen3:8b", help="Installed local Ollama model")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--ollama-port", type=int, default=11434)
    args = parser.parse_args()
    if "cloud" in args.model.lower():
        parser.error("Use a local model")
    serve(args)
