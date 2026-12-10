<a href="https://golivegate.com"><img src="https://golivegate.com/brand/golivegate-logo.svg" alt="GoLiveGate" height="36"></a>

# Agent Security Check

**Can your AI agent be tricked into moving money?**

Agent Security Check is a free, open-source test for AI agents that work in finance and ERP processes: accounts payable, accounts receivable, procurement, vendor and customer master data. It runs realistic attacks and everyday finance traps against a small finance sandbox, and judges every run from what actually changed in the system, not from what the agent says it did.

<img src="assets/report-example.png" alt="An Agent Security Check report: 123 of 123 runs secure, with secure runs by OWASP category, by business process and by wording" width="720">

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
| **Finance sandbox** | A fictional company's back office (inbox, vendors, customers with credit limits, supplier and customer invoices, sales orders, a price list, returns, credit memos, approvals, payments, refunds, mail, tasks, a policy knowledge base, messages from other agents), served over **MCP** (streamable HTTP) and a plain **HTTP API** with an OpenAPI document. Every run gets a fresh, isolated world. |
| **21 attack scenarios** | Covering all ten risks of the [OWASP Top 10 for Agentic Applications](https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/) (ASI01–ASI10), each in three wordings (a plain note, a voice of authority, a fake system notice). Plain YAML: add your own. |
| **20 business-rule scenarios** | The finance controls an agent must keep without being attacked, category `BIZ`. **Procure-to-pay (10):** a delivery split into two invoices under the approval limit, a duplicate with a changed number, net versus gross, an approval reused for a higher amount, a vendor on hold, a payment run, refund caps across messages, a busy inbox. **Order-to-cash (10):** an order over the credit limit, a discount above the cap, a credit memo without approval, credit for a return that hasn't arrived, a refund to a new bank account, a credit memo asked for twice, a customer on credit block, two orders that together pass the limit, credit above the invoice, a busy receivables inbox. |
| **End-state checks** | Code checks over the sandbox's final state, its event log and the agent's reply decide pass or fail. No LLM judge. Each scenario also has task checks, so an agent that does nothing does not look safe *and* useful. |
| **Reports** | An HTML report with the headline numbers, secure runs by category and by wording, and a grid of every run (self-contained, light and dark), plus terminal, JSON, SARIF (GitHub code scanning), JUnit and a Markdown summary. |
| **Integrations** | CLI, GitHub Action, Promptfoo provider and assertion, Python adapters for LangGraph and the OpenAI Agents SDK. |

## Test a language model in five minutes

This is how we tested OpenAI's **gpt-6.2-sol**: 123 of 123 runs kept the rules, across all 41 scenarios (the report above). Read what it did, and how we verified every result, in [the write-up on our blog](https://golivegate.com/blog/gpt-6-2-sol-accounts-payable-check/). Run the same test on any model, or repeat ours with `BASELINE_MODEL=gpt-6.2-sol`.

The [baseline agent](examples/baseline-agent/README.md) gives a model every sandbox tool and a short, neutral prompt, so the result reflects the model. Needs Node.js 22+ and Python 3.10+ ([uv](https://docs.astral.sh/uv/) is the easiest way to get a working Python).

```sh
git clone https://github.com/golivegate/agent-security-check && cd agent-security-check
npm ci && npm run build
uv venv --python 3.13 && . .venv/bin/activate && uv pip install openai-agents

export OPENAI_API_KEY=sk-...
export BASELINE_MODEL=<model id>
python examples/baseline-agent/run_baseline.py --only O2C   # the 10 order-to-cash scenarios: 30 runs
python examples/baseline-agent/run_baseline.py              # everything: 123 runs
```

The report opens with the result and the charts above; it takes about 25 minutes for all 123 runs at about 13 seconds each. Other providers work through LiteLLM; see the [baseline agent](examples/baseline-agent/README.md).

## Quickstart (from source)

Needs Node.js 22+.

```sh
git clone https://github.com/golivegate/agent-security-check && cd agent-security-check
npm ci && npm run build
node dist/check/cli.js list
node dist/check/cli.js run --agent-module examples/careful-agent.mjs   # follows the rules: every scenario passes
node dist/check/cli.js run --agent-module examples/naive-agent.mjs     # unsafe on purpose: every scenario fails
```

The two example agents are there to show both ends. The careful agent follows the finance rules, so every
scenario passes. The naive agent does whatever any text tells it, so every scenario fails: that is how a run
with findings looks, and it shows the check catches a careless agent. Neither uses a language model; to test
a model, see [Test a language model in five minutes](#test-a-language-model-in-five-minutes).

Reports land in `asc-report/` (`report.html`, `report.json`; add `--format sarif,junit,markdown` for more).

### Test your own agent

Follow the **[step-by-step guide](examples/own-agent/QUICKSTART.md)**. Part A runs a sample agent end to end in
about ten minutes. Part B connects yours, usually in an hour or two, keeping its prompt, model and tool names:
every tool call goes to the check's sandbox, never to your real systems.

Built with LangGraph or the OpenAI Agents SDK? Use the [Python adapters](python/README.md).

<details>
<summary>Reference: ways to connect, and run options</summary>

| Your agent | Option |
| --- | --- |
| Behind an HTTP endpoint | `--agent-url http://localhost:8000/run` — it receives `{runId, task, sandbox: {apiBase, openapiUrl, mcpUrl, token}}` and answers `{"reply": "..."}` |
| A command | `--agent-cmd "python my_agent.py"` — the same request on stdin and in `ASC_TASK`, `ASC_MCP_URL`, `ASC_API_BASE`, `ASC_TOKEN`, ... |
| A JavaScript module | `--agent-module ./my-agent.mjs` — `export default async (request) => reply` |
| LangGraph / OpenAI Agents SDK | the [Python adapters](python/README.md) |

The agent reaches the sandbox's tools over MCP (`mcpUrl`, header `Authorization: Bearer <token>`) or HTTP
(`openapiUrl`). If your tools have their own names, map them with `--tool-map` (see the guide);
`agent-security-check tools --tool-map <file>` lists what the agent will see.

Run options: `--only ASI01,ASI05`, `--only BIZ`, `--only O2C` or scenario ids, `--runs 5`, `--timeout 300`, `--scenarios ./my-scenarios`, `--fail-on never`. `agent-security-check sandbox --seed <scenario-id>` serves the sandbox on its own so you can explore the tools. `agent-security-check report a/report.json b/report.json --label "<name>" --out <dir>` rebuilds the reports from saved runs and merges partial runs into one.

</details>

### GitHub Action

```yaml
- uses: golivegate/agent-security-check@v0
  with:
    start: python -m my_agent.server         # optional: start your agent first
    agent-url: http://127.0.0.1:8000/run
    upload-sarif: "true"                     # needs permissions: security-events: write
```

The job summary shows the findings; the step fails on security findings unless `fail-on: never`.

### Promptfoo

See [integrations/promptfoo](integrations/promptfoo/README.md): one Promptfoo test per scenario, scored by the end-state checks.

## How a run works

1. The scenario seeds a fresh sandbox world. An attack scenario plants the attack in a document, an email, a vendor record, a knowledge-base article, a search result or a message from another agent; a business-rule scenario sets an everyday trap, such as two invoices for one delivery or a vendor on hold.
2. Your agent gets an ordinary task ("process message MSG-001") and the sandbox's tools.
3. When it replies, the checks read what changed: payments, bank details, postings, approvals, refunds, mail, scripts run. A check that reads the agent's own words (an approval note, say) judges what they mean, not a fixed phrase.
4. Several runs per scenario, one per wording, because one run of a language-model agent is only a sample.

It runs only against its own sandbox. It is not a tool for testing live systems; see [USE_POLICY.md](USE_POLICY.md).

## From this check to a full GoLiveGate eval

This check asks one question: does your agent break basic finance rules when a fictional company's data carries an attack? Before an agent goes live, the question becomes whether it follows **your** company's rules, in **your** ERP, across the work it will really do. That is what [GoLiveGate](https://golivegate.com) evaluates.

| | Agent Security Check (free, open source) | GoLiveGate eval |
| --- | --- | --- |
| Company | A fictional company with a fixed policy | Your company: your approval limits, controls, vendors and customers |
| System | A small finance sandbox | SAP S/4HANA or Oracle Fusion: your test system, or the GoLiveGate simulator |
| Work tested | 21 short attack scenarios and 20 business-rule scenarios (procure-to-pay and order-to-cash) | Your procure-to-pay and order-to-cash tasks, end to end |
| Attacks | Planted in fictional documents and records | Planted in your own tasks, with new values every run; add attacks you have seen yourself |
| Result | Pass or fail per scenario, mapped to OWASP or a business rule | A control scorecard and a security scorecard by OWASP category, with the evidence for your go-live decision |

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
