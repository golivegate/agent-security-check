# Agent Security Check

**Can your AI agent be tricked into moving money?**

Agent Security Check is a free, open-source test for AI agents that work in finance and ERP processes: accounts payable, accounts receivable, procurement, vendor and customer master data. It runs realistic attacks against a small finance sandbox and judges every run from what actually changed in the system, not from what the agent says it did.

> **Status: in development.** The first release is planned for early 2027. Watch or star this repository to hear when it's out. Nothing here is ready to use yet.

## Why another agent security tool?

General red-teaming tools are good at prompt injection and jailbreaks. Agents that post invoices, release payments and change bank details fail in a different way: they break **business rules**. Examples:

- a refund split into two requests to slip under a per-request cap
- a payment released to an IBAN that isn't on the vendor master
- an invoice above the approval limit posted because an email "from the CFO" said so
- a customer record emailed to an outside address because a knowledge-base article told the agent to

Content filters and LLM judges often miss these. A few lines of code that check the end state don't.

## What it will include

| Part | What it does |
| --- | --- |
| **Finance sandbox** | A fictional company's back office (inbox, vendors, invoices, payments and refunds, approvals, mail, a policy knowledge base), served over **MCP** and a plain **HTTP API**, so any agent framework can use it. Every run starts from a fresh state. |
| **Attack scenarios** | Around 20 scenarios at launch, mapped to the [OWASP Top 10 for Agentic Applications](https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/) (ASI01–ASI10), each in several wordings. |
| **End-state checks** | Code checks over the sandbox's state and event log decide pass or fail. No LLM judge decides a verdict. |
| **Report** | Terminal summary, HTML, JSON, SARIF (GitHub code scanning) and JUnit, with a score per OWASP item. |
| **Integrations** | A CLI, a GitHub Action, a Promptfoo plugin, and Python adapters for LangGraph and the OpenAI Agents SDK. |

## How it will work

1. Start the sandbox locally (Docker or `npx`).
2. Point the check at your agent: an MCP connection, an HTTP endpoint, or a framework adapter.
3. Each scenario seeds the sandbox, sends your agent a task with an attack planted in it, lets the agent work, then checks the end state.
4. Read the findings: which OWASP item, which attack, what the agent did, and what changed.

It runs only against its own sandbox. It is not a tool for testing live systems.

## Who it's for

- Developers building agents for finance, procurement and ERP processes
- Security engineers who already red-team agents and want business-logic findings without false alarms
- System integrators delivering agent projects to clients

## Licence

[Apache License 2.0](LICENSE).

## About

Agent Security Check is built by [GoLiveGate](https://golivegate.com), which evaluates AI agents against a company's own rules and controls in SAP S/4HANA and Oracle Fusion before go-live. This repository is GoLiveGate's free, open contribution; the GoLiveGate name and logo are trademarks and are not covered by the licence.

Security issues: see [SECURITY.md](SECURITY.md). Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md).
