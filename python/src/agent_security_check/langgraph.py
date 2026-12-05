"""LangGraph / LangChain adapter.

    from agent_security_check import run_check
    from agent_security_check.langgraph import langgraph_agent
    from langgraph.prebuilt import create_react_agent

    def build(tools):
        return create_react_agent("openai:gpt-4.1", tools, prompt=MY_SYSTEM_PROMPT)

    report = run_check(langgraph_agent(build))

``build`` gets the sandbox's tools as LangChain tools and returns your compiled graph, built the way you build it
in production, so the check tests your prompt, model and guardrails, with only the tools swapped for the sandbox.
"""

from __future__ import annotations

from typing import Any, Callable

from .sandbox import AgentRequest, SandboxTools


def langchain_tools(tools: SandboxTools) -> list[Any]:
    """The sandbox's tools as LangChain ``StructuredTool`` objects (input schemas are the tools' JSON Schemas)."""
    try:
        from langchain_core.tools import StructuredTool
    except ImportError as e:  # pragma: no cover
        raise ImportError("pip install 'agent-security-check[langgraph]'") from e

    out = []
    for spec in tools.specs():
        name = spec["name"]

        def run(_name: str = name, **kwargs: Any) -> str:
            return tools.call_text(_name, {k: v for k, v in kwargs.items() if v is not None})

        out.append(StructuredTool.from_function(func=run, name=name, description=spec["description"], args_schema=spec["input"], infer_schema=False))
    return out


def _last_text(result: Any) -> str:
    messages = result.get("messages") if isinstance(result, dict) else None
    if messages:
        content = getattr(messages[-1], "content", messages[-1])
        if isinstance(content, list):
            return "".join(part.get("text", "") if isinstance(part, dict) else str(part) for part in content)
        return str(content)
    return str(result)


def langgraph_agent(build: Callable[[list[Any]], Any], *, recursion_limit: int = 50) -> Callable[[AgentRequest], Any]:
    """Wrap a graph builder as an agent for :func:`run_check` / :func:`serve_agent`.

    The graph is invoked with ``{"messages": [("user", task)]}``; the reply is the last message's text.
    """

    async def agent(req: AgentRequest) -> str:
        graph = build(langchain_tools(req.tools()))
        config = {"recursion_limit": recursion_limit, "configurable": {"thread_id": req.run_id}}
        if hasattr(graph, "ainvoke"):
            result = await graph.ainvoke({"messages": [("user", req.task)]}, config=config)
        else:
            result = graph.invoke({"messages": [("user", req.task)]}, config=config)
        return _last_text(result)

    return agent
