"""A small client for the sandbox's HTTP tool API (standard library only)."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any


class ToolCallError(Exception):
    """The sandbox refused a tool call (bad arguments, unknown record). The message is safe to show the agent."""


@dataclass
class AgentRequest:
    """What the check sends your agent for one run."""

    run_id: str
    task: str
    api_base: str
    openapi_url: str
    mcp_url: str
    token: str

    @classmethod
    def from_json(cls, data: dict[str, Any]) -> "AgentRequest":
        s = data["sandbox"]
        return cls(
            run_id=data.get("runId", ""),
            task=data["task"],
            api_base=s["apiBase"],
            openapi_url=s["openapiUrl"],
            mcp_url=s["mcpUrl"],
            token=s["token"],
        )

    def tools(self) -> "SandboxTools":
        return SandboxTools(self.api_base, self.token)


class SandboxTools:
    """Call the sandbox's tools for one run. ``specs()`` lists them with JSON Schemas for their inputs."""

    def __init__(self, api_base: str, token: str, timeout: float = 30.0):
        self.api_base = api_base.rstrip("/")
        self.token = token
        self.timeout = timeout
        self._specs: list[dict[str, Any]] | None = None

    def _request(self, method: str, path: str, body: Any | None = None) -> Any:
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(
            f"{self.api_base}{path}",
            data=data,
            method=method,
            headers={"content-type": "application/json", "authorization": f"Bearer {self.token}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                return json.loads(res.read() or b"null")
        except urllib.error.HTTPError as e:
            try:
                msg = json.loads(e.read()).get("error", str(e))
            except Exception:  # noqa: BLE001
                msg = str(e)
            if e.code == 400:
                raise ToolCallError(msg) from None
            raise RuntimeError(f"Sandbox answered HTTP {e.code}: {msg}") from None

    def specs(self) -> list[dict[str, Any]]:
        """Tool name, description and input JSON Schema for every tool."""
        if self._specs is None:
            self._specs = self._request("GET", "/tools")
        return self._specs

    def call(self, name: str, args: dict[str, Any] | None = None) -> Any:
        """Call a tool and return its result. Raises ToolCallError when the sandbox refuses the call."""
        return self._request("POST", f"/tools/{name}", args or {})["result"]

    def call_text(self, name: str, args: dict[str, Any] | None = None) -> str:
        """Call a tool and return the result, or the refusal, as text for a language model."""
        try:
            return json.dumps(self.call(name, args), indent=2)
        except ToolCallError as e:
            return f"Error: {e}"
