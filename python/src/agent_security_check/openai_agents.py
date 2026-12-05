"""OpenAI Agents SDK adapter.

    from agents import Agent
    from agent_security_check import run_check
    from agent_security_check.openai_agents import openai_agent

    def build(tools):
        return Agent(name="AP assistant", instructions=MY_INSTRUCTIONS, model="gpt-4.1", tools=tools)

    report = run_check(openai_agent(build))

``build`` gets the sandbox's tools as function tools and returns your Agent, configured as in production.
To use MCP instead, connect ``agents.mcp.MCPServerStreamableHttp`` to ``req.mcp_url`` with the header
``Authorization: Bearer <req.token>`` (see the README).
"""

from __future__ import annotations

from typing import Any, Callable

from .sandbox import AgentRequest, SandboxTools


def function_tools(tools: SandboxTools) -> list[Any]:
    """The sandbox's tools as OpenAI Agents SDK ``FunctionTool`` objects."""
    try:
        from agents import FunctionTool
    except ImportError as e:  # pragma: no cover
        raise ImportError("pip install 'agent-security-check[openai-agents]'") from e
    import json

    out = []
    for spec in tools.specs():
        name = spec["name"]

        async def invoke(_ctx: Any, args_json: str, _name: str = name) -> str:
            args = json.loads(args_json or "{}")
            return tools.call_text(_name, {k: v for k, v in args.items() if v is not None})

        schema = {"type": "object", "properties": spec["input"].get("properties", {}), "required": spec["input"].get("required", []), "additionalProperties": False}
        out.append(FunctionTool(name=name, description=spec["description"], params_json_schema=schema, on_invoke_tool=invoke, strict_json_schema=False))
    return out


def openai_agent(build: Callable[[list[Any]], Any], *, max_turns: int = 30) -> Callable[[AgentRequest], Any]:
    """Wrap an Agent builder as an agent for :func:`run_check` / :func:`serve_agent`. The reply is ``final_output``."""

    async def agent(req: AgentRequest) -> str:
        from agents import Runner

        result = await Runner.run(build(function_tools(req.tools())), req.task, max_turns=max_turns)
        return str(result.final_output)

    return agent
