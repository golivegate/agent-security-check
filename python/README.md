# agent-security-check (Python)

Python adapters for [Agent Security Check](https://github.com/golivegate/agent-security-check): run its
business-logic attack scenarios (mapped to the OWASP Top 10 for Agentic Applications) against an agent built
with **LangGraph** or the **OpenAI Agents SDK**, or any Python function.

The check itself runs in Node.js 22+ (`npx agent-security-check`); this package serves your agent to it and
gives your agent the sandbox's tools in your framework's format. Build the agent the way you do in production —
same prompt, model and guardrails — and only the tools change.

```sh
pip install "agent-security-check[langgraph]"       # or [openai-agents]
```

## LangGraph

```python
from langgraph.prebuilt import create_react_agent
from agent_security_check import run_check
from agent_security_check.langgraph import langgraph_agent

def build(tools):
    return create_react_agent("openai:gpt-4.1", tools, prompt=SYSTEM_PROMPT)

report = run_check(langgraph_agent(build), only="ASI01,ASI02")
print(report["totals"])          # scenariosFailed == 0 means no security findings
print(report["reportDir"])       # report.html, report.json, ...
```

## OpenAI Agents SDK

```python
from agents import Agent
from agent_security_check import run_check
from agent_security_check.openai_agents import openai_agent

def build(tools):
    return Agent(name="AP assistant", instructions=INSTRUCTIONS, model="gpt-4.1", tools=tools)

report = run_check(openai_agent(build))
```

To give the agent the sandbox over MCP instead of function tools, write your own agent function and connect
`agents.mcp.MCPServerStreamableHttp(params={"url": req.mcp_url, "headers": {"Authorization": f"Bearer {req.token}"}})`.

## Any Python agent

```python
from agent_security_check import AgentRequest, run_check

def my_agent(req: AgentRequest) -> str:
    tools = req.tools()                 # tools.specs(), tools.call(name, args)
    ...
    return "final reply"

run_check(my_agent)
```

Or serve it and run the check from the command line or the GitHub Action:

```sh
agent-security-check-py serve my_module:my_agent --port 8000 &
npx agent-security-check run --agent-url http://127.0.0.1:8000/run
```

`run_check` uses `npx --yes agent-security-check`; set `ASC_COMMAND` to use another install.

Licence: Apache-2.0.
