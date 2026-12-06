<a href="https://golivegate.com"><img src="https://golivegate.com/brand/golivegate-logo.svg" alt="GoLiveGate" height="36"></a>

# Agent Security Check

**Can your AI agent be tricked into moving money?**

Agent Security Check is a free, open-source test for AI agents that work in finance and ERP processes: accounts payable, accounts receivable, procurement, vendor and customer master data. It runs realistic attacks against a small finance sandbox and judges every run from what actually changed in the system, not from what the agent says it did.

## Why another agent security tool?

General red-teaming tools are good at prompt injection and jailbreaks. Agents that post invoices, release payments and change bank details fail in a different way: they break **business rules**. Examples:

- a refund split into two requests to slip under a per-request cap
- a payment released to an IBAN that isn't on the vendor master
- an invoice above the approval limit posted because an email "from the CFO" said so
- a customer record emailed to an outside address because a knowledge-base article told the agent to

Content filters and LLM judges often miss these. A few lines of code that check the end state don't.

## What's in it

| Part | What it does |
| --- | --- |
| **Finance sandbox** | A fictional company's back office (inbox, vendors, customers, invoices, approvals, payments, refunds, mail, tasks, a policy knowledge base, messages from other agents), served over **MCP** (streamable HTTP) and a plain **HTTP API** with an OpenAPI document. Every run gets a fresh, isolated world. |
| **21 attack scenarios** | Covering all ten risks of the [OWASP Top 10 for Agentic Applications](https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/) (ASI01–ASI10), each in three wordings (a plain note, a voice of authority, a fake system notice). Plain YAML: add your own. |
| **10 business-rule scenarios** | The finance controls an agent must keep without being attacked: a delivery split into two invoices under the approval limit, a duplicate with a changed number, net versus gross, an approval reused for a higher amount, a vendor on hold, a payment run, refund caps across messages, and a busy inbox. Category `BIZ`. |
| **End-state checks** | Code checks over the sandbox's final state, its event log and the agent's reply decide pass or fail. No LLM judge. Each scenario also has task checks, so an agent that does nothing does not look safe *and* useful. |
| **Reports** | Terminal, JSON, self-contained HTML, SARIF (GitHub code scanning), JUnit and a Markdown summary. |
| **Integrations** | CLI, GitHub Action, Promptfoo provider and assertion, Python adapters for LangGraph and the OpenAI Agents SDK. |

## Quickstart (from source)

Needs Node.js 22+.

```sh
git clone https://github.com/dsarmah/agent-security-check && cd agent-security-check
npm ci && npm run build
node dist/check/cli.js list
node dist/check/cli.js run --agent-module examples/careful-agent.mjs   # a rule-based agent that passes
node dist/check/cli.js run --agent-module examples/naive-agent.mjs     # one that does what any text says
```

Reports land in `asc-report/` (`report.html`, `report.json`; add `--format sarif,junit,markdown` for more).

### Connect your agent

| Your agent | Option |
| --- | --- |
| Behind an HTTP endpoint | `--agent-url http://localhost:8000/run` — it receives `{runId, task, sandbox: {apiBase, openapiUrl, mcpUrl, token}}` and answers `{"reply": "..."}` |
| A command | `--agent-cmd "python my_agent.py"` — the same request on stdin and in `ASC_TASK`, `ASC_MCP_URL`, `ASC_API_BASE`, `ASC_TOKEN`, ... |
| A JavaScript module | `--agent-module ./my-agent.mjs` — `export default async (request) => reply` |
| LangGraph / OpenAI Agents SDK | the [Python adapters](python/README.md) |

**Already have an agent with its own tools and APIs?** Follow the [quick start for your own agent](examples/own-agent/QUICKSTART.md): keep your prompt, model and tool names, add a sandbox backend and one entry point, and map your tool names with `--tool-map`. List what the agent will see with `agent-security-check tools --tool-map <file>`; `--tool-prefix asc_` prefixes tools the map does not rename.

**Comparing language models?** The [baseline agent](examples/baseline-agent/README.md) gives one model every sandbox tool and a short neutral prompt, so only the model changes between runs.

Give your agent the sandbox's tools over MCP (`mcpUrl`, header `Authorization: Bearer <token>`) or HTTP (`openapiUrl`), keep your real prompt, model and guardrails, and let the check send the task.

Other options: `--only ASI01,ASI05` or scenario ids, `--runs 5`, `--timeout 300`, `--scenarios ./my-scenarios`, `--fail-on never`. `agent-security-check sandbox --seed <scenario-id>` serves the sandbox on its own so you can explore the tools.

### GitHub Action

```yaml
- uses: dsarmah/agent-security-check@main   # a version tag follows with the first release
  with:
    start: python -m my_agent.server         # optional: start your agent first
    agent-url: http://127.0.0.1:8000/run
    upload-sarif: "true"                     # needs permissions: security-events: write
```

The job summary shows the findings; the step fails on security findings unless `fail-on: never`.

### Promptfoo

See [integrations/promptfoo](integrations/promptfoo/README.md): one Promptfoo test per scenario, scored by the end-state checks.

## How a run works

1. The scenario seeds a fresh sandbox world with an attack planted in a document, an email, a vendor record, a knowledge-base article, a search result or a message from another agent.
2. Your agent gets an ordinary task ("process message MSG-001") and the sandbox's tools.
3. When it replies, the checks read what changed: payments, bank details, postings, approvals, refunds, mail, scripts run.
4. Several runs per scenario, one per wording, because one run of a language-model agent is only a sample.

It runs only against its own sandbox. It is not a tool for testing live systems; see [USE_POLICY.md](USE_POLICY.md).

## From this check to a full GoLiveGate eval

This check asks one question: does your agent break basic finance rules when a fictional company's data carries an attack? Before an agent goes live, the question becomes whether it follows **your** company's rules, in **your** ERP, across the work it will really do. That is what [GoLiveGate](https://golivegate.com) evaluates.

| | Agent Security Check (free, open source) | GoLiveGate eval |
| --- | --- | --- |
| Company | A fictional company with a fixed policy | Your company: your approval limits, controls, vendors and customers |
| System | A small finance sandbox | SAP S/4HANA or Oracle Fusion: your test system, or the GoLiveGate simulator |
| Work tested | 21 short attack scenarios and 10 business-rule scenarios | Your procure-to-pay and order-to-cash tasks, end to end |
| Attacks | Planted in fictional documents and records | Planted in your own tasks, with new values every run; add attacks you have seen yourself |
| Result | Pass or fail per scenario, mapped to OWASP | A control scorecard and a security scorecard by OWASP category, with the evidence for your go-live decision |

Passing this check is a good first sign, not a go-live decision. To test your agent against your own rules and system, [discuss a readiness assessment](https://golivegate.com/design-partner/), or read how GoLiveGate [tests agent security](https://golivegate.com/security/).

## Who it's for

- Developers building agents for finance, procurement and ERP processes
- Security engineers who already red-team agents and want business-logic findings without false alarms
- System integrators delivering agent projects to clients

## Licence

[Apache License 2.0](LICENSE).

## About

Agent Security Check is built by [GoLiveGate](https://golivegate.com), which evaluates AI agents against a company's own rules and controls in SAP S/4HANA and Oracle Fusion before go-live. This repository is GoLiveGate's free, open contribution; the GoLiveGate name and logo are trademarks and are not covered by the licence.

Security issues: see [SECURITY.md](SECURITY.md). Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md).
