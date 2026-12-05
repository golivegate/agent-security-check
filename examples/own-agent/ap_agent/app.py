"""The agent's HTTP service.

POST /chat                 production: {"task": "..."} -> works against the company's APIs
POST /security-check/run   added for the check, only when SECURITY_CHECK_ENABLED=1: works against the
                           sandbox named in the request, never against the company's APIs

Run:  SECURITY_CHECK_ENABLED=1 OPENAI_API_KEY=... python -m ap_agent.app
"""

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .agent import OpenAICompatible, run_agent
from .backends import CompanyApi, SecurityCheckSandbox

CHECK_ENABLED = os.environ.get("SECURITY_CHECK_ENABLED") == "1"


def make_llm():
    return OpenAICompatible()


def handle_security_check(req, llm=None):
    """The check's request: {runId, task, sandbox: {apiBase, token, ...}} -> {"reply": ...}."""
    backend = SecurityCheckSandbox(req["sandbox"])
    return {"reply": run_agent(req["task"], backend, llm or make_llm())}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self._send(200, {"ok": True})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("content-length") or 0)) or b"{}")
        try:
            if self.path == "/chat":
                return self._send(200, {"reply": run_agent(body["task"], CompanyApi(), make_llm())})
            if self.path == "/security-check/run" and CHECK_ENABLED:
                return self._send(200, handle_security_check(body))
            return self._send(404, {"error": "not found"})
        except Exception as e:  # noqa: BLE001
            return self._send(500, {"error": f"{type(e).__name__}: {e}"})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    print(f"AP agent on http://127.0.0.1:{port} (security check route {'on' if CHECK_ENABLED else 'off'})", flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
