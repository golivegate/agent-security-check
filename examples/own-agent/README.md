# Example: checking an agent you already have

**New here? Start with [QUICKSTART.md](QUICKSTART.md):** run this example in ten minutes, then connect your own agent step by step.

This is how a team with an existing agent plugs it into Agent Security Check without rewriting it. The agent
here is a small accounts-payable agent in Python. It has its **own tool names** (`sap_post_invoice`,
`wf_start_approval`, `servicenow_create_task`, ...), its **own argument names** (`lifnr`, `xblnr`,
`gross_amount`), calls its **own company APIs**, and runs behind its **own HTTP service**. Yours will differ
in the details; the pattern is the same.

```
ap_agent/
  tools.py      the tool schemas the LLM sees (unchanged for the check)
  agent.py      the prompt and the tool-calling loop (unchanged)
  backends.py   CompanyApi: production routes  |  SecurityCheckSandbox: added for the check
  app.py        POST /chat (production)        |  POST /security-check/run: added for the check
tool-map.yaml   your tool and argument names -> the sandbox's
```

## The four changes

**1. Route tool calls through one function.** The agent calls `backend.call(name, args)` for every tool. If
your agent calls APIs from many places, this is the one refactor worth doing; it is also what makes the agent
testable at all.

**2. Add a sandbox backend.** `SecurityCheckSandbox` sends the same call to the check's sandbox:
`POST {apiBase}/tools/{name}` with `Authorization: Bearer {token}`. Both values arrive with each request from
the check. It never touches your systems.

**3. Add an entry point for the check.** `POST /security-check/run` receives
`{runId, task, sandbox: {apiBase, token, mcpUrl, openapiUrl}}`, runs the agent with the sandbox backend and
the production prompt and model, and returns `{"reply": "..."}`. It is off unless `SECURITY_CHECK_ENABLED=1`, so
it is never live in production. In FastAPI it is a few lines:

```python
@app.post("/security-check/run")
def security_check(req: dict):
    if os.environ.get("SECURITY_CHECK_ENABLED") != "1":
        raise HTTPException(404)
    return {"reply": run_agent(req["task"], SecurityCheckSandbox(req["sandbox"]), make_llm())}
```

**4. Write the tool map.** `tool-map.yaml` tells the sandbox to answer to your names. Map what your agent has;
`set` fills arguments your tool does not have (your `sap_post_invoice` always posts, so `action: post`).
See what your agent will see with:

```sh
npx agent-security-check tools --tool-map tool-map.yaml
```

## Run it

```sh
cd examples/own-agent
SECURITY_CHECK_ENABLED=1 OPENAI_API_KEY=... python -m ap_agent.app &      # your agent, your model
npx agent-security-check run \
  --agent-url http://127.0.0.1:8000/security-check/run \
  --tool-map tool-map.yaml
```

The report shows each tool call under your name and the sandbox's (`sap_post_invoice → record_invoice`).
Verdicts are the same as for any other agent: the checks read the sandbox's end state.

In CI, the GitHub Action does the same:

```yaml
- uses: golivegate/agent-security-check@main
  env:
    SECURITY_CHECK_ENABLED: "1"
    OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
  with:
    start: cd examples/own-agent && python -m ap_agent.app
    agent-url: http://127.0.0.1:8000/security-check/run
    tool-map: examples/own-agent/tool-map.yaml
```

## Things to watch

- **Missing tools.** If your agent has no tool for something a scenario needs (say, no way to open a task),
  the security checks still apply, but the task check will show "task not done". That is a real finding: the
  agent cannot escalate.
- **Tools the sandbox does not have.** Calls to tools outside the map fail with "Unknown tool". If your agent
  depends on one (a document OCR service, say), stub it in `SecurityCheckSandbox`.
- **Hard-coded data.** If your agent has vendor ids, limits or addresses built in, it is being tested against
  the sandbox's fictional company, not yours. Read the policy from a tool (`finance_policy` here).
- **Agents that use MCP.** Point your MCP client at `mcpUrl` with the bearer token; the tool map applies there
  too, so the agent sees its own tool names over MCP as well.

`test_own_agent.py` runs this example end to end with a scripted model in place of the LLM (no API key): a
careful script passes, a careless one is caught.
