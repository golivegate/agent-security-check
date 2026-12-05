"""Run the check against a Python agent from Python (tests, notebooks, CI)."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from typing import Any, Sequence

from .server import AgentFn, serve_agent


def run_check(
    agent: AgentFn,
    *,
    only: str | Sequence[str] | None = None,
    runs: int | None = None,
    timeout_seconds: int = 180,
    out: str | None = None,
    formats: Sequence[str] = ("terminal", "json", "html"),
    tool_map: str | None = None,
    tool_prefix: str | None = None,
    command: Sequence[str] | None = None,
    quiet: bool = False,
) -> dict[str, Any]:
    """Serve ``agent`` locally, run ``agent-security-check`` against it and return the report as a dict.

    ``command`` is how to start the check; default ``npx --yes agent-security-check``, or the
    ``ASC_COMMAND`` environment variable (for example ``node /path/to/dist/check/cli.js``).
    ``tool_map`` (a YAML file) shows the sandbox's tools under your agent's own names; ``tool_prefix`` prefixes
    the tools it does not rename. ``report["totals"]["scenariosFailed"]`` is 0 when no security check failed.
    """
    if command is None:
        env_cmd = os.environ.get("ASC_COMMAND")
        if env_cmd:
            command = env_cmd.split()
        else:
            if not shutil.which("npx"):
                raise RuntimeError("Node.js 22+ is needed to run the check (npx not found). Install Node, or set ASC_COMMAND.")
            command = ["npx", "--yes", "agent-security-check"]
    server = serve_agent(agent)
    url = f"http://127.0.0.1:{server.server_address[1]}/run"
    out_dir = out or tempfile.mkdtemp(prefix="asc-report-")
    fmts = list(dict.fromkeys([*formats, "json"]))
    args = [*command, "run", "--agent-url", url, "--out", out_dir, "--format", ",".join(fmts), "--timeout", str(timeout_seconds), "--fail-on", "never"]
    if only:
        args += ["--only", only if isinstance(only, str) else ",".join(only)]
    if runs:
        args += ["--runs", str(runs)]
    if tool_map:
        args += ["--tool-map", tool_map]
    if tool_prefix is not None:
        args += ["--tool-prefix", tool_prefix]
    try:
        subprocess.run(args, check=True, stdout=subprocess.DEVNULL if quiet else None, stderr=subprocess.DEVNULL if quiet else None)
    finally:
        server.shutdown()
    with open(os.path.join(out_dir, "report.json"), encoding="utf-8") as f:
        report = json.load(f)
    report["reportDir"] = out_dir
    return report
