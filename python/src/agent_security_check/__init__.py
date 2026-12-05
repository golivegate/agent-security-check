"""Agent Security Check for Python agents.

The check itself (sandbox, scenarios, end-state checks, reports) runs in Node.js (`npx agent-security-check`).
This package connects Python agents to it:

* :class:`SandboxTools` calls the sandbox's tools for one run.
* :func:`serve_agent` exposes your agent as the HTTP endpoint the check calls.
* :func:`run_check` does both and runs the check, returning the report.
* :mod:`agent_security_check.langgraph` and :mod:`agent_security_check.openai_agents` turn the sandbox's tools
  into LangChain/LangGraph tools or OpenAI Agents SDK function tools.
"""

from .sandbox import AgentRequest, SandboxTools, ToolCallError
from .server import serve_agent
from .runner import run_check

__all__ = ["AgentRequest", "SandboxTools", "ToolCallError", "serve_agent", "run_check"]
__version__ = "0.1.0"
