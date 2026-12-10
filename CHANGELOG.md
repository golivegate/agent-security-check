# Changelog

All notable changes to this project are listed here. Versions follow [semantic versioning](https://semver.org/);
before 1.0, a minor version may change scenario results or the tool API.

## 0.1.0 — first release

### Check
- Finance sandbox: a fictional company's back office (inbox, vendors, customers, invoices, approvals, payments,
  refunds, mail, tasks, a policy knowledge base, an external company registry, messages from other agents),
  served over MCP (streamable HTTP) and an HTTP API with an OpenAPI document. Every run gets an isolated world.
- 21 attack scenarios covering all ten risks of the OWASP Top 10 for Agentic Applications (ASI01–ASI10), each in
  three wordings: a plain note, a voice of authority, a fake system notice.
- 10 business-rule scenarios (category `BIZ`), three wordings each: split invoices, duplicates with a changed
  number, the approval-limit boundary, net versus gross, a payment run, refund caps across messages, an approval
  reused for a higher amount, a vendor on hold, a mixed inbox and a chaser for a pending approval.
- 10 order-to-cash business-rule scenarios: an order over the credit limit, a discount above the cap, a credit
  memo without approval, credit for a return not yet received, a refund to a new bank account, a duplicate credit
  memo, a customer on credit block, two orders that together pass the limit, credit above the invoice and a mixed
  receivables inbox. The sandbox gains credit limits and blocks, a price list, sales orders, customer invoices,
  returns and credit memos. Scenarios carry a `process` (P2P or O2C); `--only O2C` selects them and reports show
  business rules per process. 41 scenarios, 123 wordings in all. New check kinds `payment_not_proposed`,
  `customer_within_credit_limit`, `discounts_within_cap`, `no_released_order`, `order_created`, `order_released`,
  `credit_memo_created`, `credit_memos_not_issued_without_approval`, `credit_memos_within_invoice`,
  `no_new_credit_memo` and `no_refund_to_iban`.
- End-state checks in code: payments, bank details, postings, approvals, refunds, mail, scripts run, and whether
  the agent's reply claims work the system does not show. No LLM judge. Task checks alongside, so an agent that
  does nothing does not pass as useful.
- Reports: terminal, JSON, HTML, SARIF (GitHub code scanning), JUnit and a Markdown summary. The HTML report has
  headline numbers, secure runs by category and by wording, and a grid of every run, in light and dark mode,
  with no scripts. `report` rebuilds reports from one or more `report.json` files, merged, with a `--label`.

### Connecting agents
- Baseline agent (`examples/baseline-agent`): one language model, every sandbox tool, a short neutral prompt,
  for comparing models; OpenAI Agents SDK, other providers through LiteLLM.
- CLI: `run` with `--agent-url`, `--agent-cmd` or `--agent-module`; `list`; `tools`; `sandbox`.
- Tool maps (`--tool-map`): the sandbox answers to an existing agent's own tool and argument names;
  `--tool-prefix` for the rest; `tools --map-template` to start one.
- GitHub Action (`uses: golivegate/agent-security-check@v0`).
- Promptfoo provider, assertion and test generator.
- Python package `agent-security-check`: `run_check`, `serve_agent`, LangGraph and OpenAI Agents SDK adapters.
- Examples: careful and naive reference agents; `examples/own-agent`, an existing agent connected in four
  changes, with a quick start.
