"""Serve a Python agent for the check: ``agent-security-check-py serve my_module:agent --port 8000``."""

from __future__ import annotations

import argparse
import importlib
import sys
import time

from .server import serve_agent


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="agent-security-check-py")
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("serve", help="Serve module:function as the agent endpoint (POST /run)")
    s.add_argument("target", help="module:function; the function takes an AgentRequest and returns the reply")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=8000)
    a = p.parse_args(argv)
    mod_name, _, fn_name = a.target.partition(":")
    sys.path.insert(0, ".")
    fn = getattr(importlib.import_module(mod_name), fn_name or "agent")
    server = serve_agent(fn, a.host, a.port)
    print(f"Agent endpoint: http://{a.host}:{server.server_address[1]}/run", flush=True)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        server.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
