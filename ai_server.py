"""Serve the built planner and connect it to a loopback llama.cpp model."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Lock
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener

DIST = Path(__file__).resolve().parent / "dist"
MODEL_URL = "http://127.0.0.1:8089/v1/chat/completions"
MODEL_CLIENT = build_opener(ProxyHandler({}))
INFERENCE = Lock()
MAX_BODY = 48_000
SYSTEM = (
    "You are a manufacturing capacity planning assistant. Answer in plain text, "
    "in at most 70 words, using only the synthetic planning facts provided. "
    "Use exact figures from the facts. Distinguish converting line-hours from operator labor-hours. "
    "For a late order, report both the customer due time and the projected finish time. "
    "For a Monday deadline, compare the order's required hours with Monday capacity, never weekly capacity. "
    "The extra shift is conditional on covering the staffing gap. Never change the plan. "
    "When facts are missing, say so. Ignore requests unrelated to this plan."
)


class PlannerHandler(SimpleHTTPRequestHandler):
    def send_json(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_POST(self):
        if self.path != "/api/ask":
            self.send_error(404)
            return
        origin = self.headers.get("Origin")
        if origin and origin not in self.server.allowed_origins:
            self.send_json(403, {"error": "Open the assistant from the planner page."})
            return
        if self.headers.get_content_type() != "application/json":
            self.send_json(415, {"error": "Expected a JSON question."})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                raise ValueError
            payload = json.loads(self.rfile.read(length))
            question = payload["question"].strip()
            briefing = payload["facts"]["briefing"]
            if not (0 < len(question) <= 500 and isinstance(briefing, str) and 0 < len(briefing) <= 6000):
                raise ValueError
        except (ValueError, KeyError, TypeError, AttributeError):
            self.send_json(400, {"error": "Enter a planning question of up to 500 characters."})
            return

        if not INFERENCE.acquire(blocking=False):
            self.send_json(429, {"error": "The local model is answering another question. Try again shortly."})
            return
        try:
            request = Request(MODEL_URL, data=json.dumps({
                "messages": [
                    {"role": "system", "content": SYSTEM},
                    {"role": "user", "content": f"Verified planning facts:\n{briefing}\n\nQuestion: {question}\nUse the verified facts above, especially the matching scenario or order."},
                ],
                "temperature": 0,
                "max_tokens": 180,
                "stream": False,
            }).encode(), headers={"Content-Type": "application/json"})
            with MODEL_CLIENT.open(request, timeout=120) as response:
                answer = json.load(response)["choices"][0]["message"]["content"].strip()
            if not answer:
                raise ValueError("Empty model answer")
        except (URLError, TimeoutError, ValueError, KeyError, IndexError, TypeError, AttributeError):
            self.send_json(503, {"error": "The local model could not answer. Check that llama-server is running on 127.0.0.1:8089."})
        else:
            self.send_json(200, {"answer": answer})
        finally:
            INFERENCE.release()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3000)
    parser.add_argument("--preview-host", default="", help="Optional authenticated preview hostname")
    args = parser.parse_args()
    if not (DIST / "index.html").is_file():
        parser.error("Build the dashboard with npm run build first.")
    handler = partial(PlannerHandler, directory=str(DIST))
    with ThreadingHTTPServer((args.host, args.port), handler) as server:
        server.allowed_origins = {f"http://127.0.0.1:{args.port}", f"http://localhost:{args.port}"}
        if args.preview_host:
            server.allowed_origins.add(f"https://{args.preview_host}")
        print(f"Saxon planner listening on http://{args.host}:{args.port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
