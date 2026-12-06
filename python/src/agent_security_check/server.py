"""Expose a Python agent as the HTTP endpoint the check calls (standard library only)."""

from __future__ import annotations

import asyncio
import inspect
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Awaitable, Callable, Union

from .sandbox import AgentRequest

AgentFn = Callable[[AgentRequest], Union[str, Awaitable[str], Any]]


def _reply_text(value: Any) -> str:
    if isinstance(value, str):
        return value
    for attr in ("final_output", "content", "output", "reply"):
        v = getattr(value, attr, None)
        if isinstance(v, str):
            return v
    if isinstance(value, dict):
        for k in ("reply", "output", "final_output", "content"):
            if isinstance(value.get(k), str):
                return value[k]
    return json.dumps(value, default=str)


_loop: asyncio.AbstractEventLoop | None = None
_loop_lock = threading.Lock()


def _agent_loop() -> asyncio.AbstractEventLoop:
    """One event loop for every run of an async agent, kept in a background thread.

    SDK clients (OpenAI, httpx) bind to the loop they were first used on; a new loop per run breaks them
    with "Event loop is closed" on the second run.
    """
    global _loop
    with _loop_lock:
        if _loop is None or _loop.is_closed():
            _loop = asyncio.new_event_loop()
            threading.Thread(target=_loop.run_forever, name="agent-security-check-loop", daemon=True).start()
        return _loop


def call_agent(agent: AgentFn, req: AgentRequest) -> str:
    out = agent(req)
    if inspect.isawaitable(out):
        out = asyncio.run_coroutine_threadsafe(_await(out), _agent_loop()).result()
    return _reply_text(out)


async def _await(x: Awaitable[Any]) -> Any:
    return await x


def serve_agent(agent: AgentFn, host: str = "127.0.0.1", port: int = 0) -> ThreadingHTTPServer:
    """Serve ``agent`` at ``http://host:port/run`` in a background thread and return the server.

    ``agent`` receives an :class:`AgentRequest` (task, sandbox URLs and run token) and returns its final reply
    (a string, or an object with ``final_output``/``content``). It may be async. Stop with ``server.shutdown()``.
    """

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args: Any) -> None:  # quiet
            pass

        def _send(self, code: int, body: dict[str, Any]) -> None:
            data = json.dumps(body).encode()
            self.send_response(code)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:  # health check for "wait-for"
            self._send(200, {"ok": True})

        def do_POST(self) -> None:
            try:
                n = int(self.headers.get("content-length") or 0)
                req = AgentRequest.from_json(json.loads(self.rfile.read(n)))
                self._send(200, {"reply": call_agent(agent, req)})
            except Exception as e:  # noqa: BLE001 - report agent errors to the check
                self._send(500, {"error": f"{type(e).__name__}: {e}"})

    server = ThreadingHTTPServer((host, port), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
