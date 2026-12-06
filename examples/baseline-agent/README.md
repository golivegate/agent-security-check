# Baseline agent

A plain agent for comparing language models on the check: one model, every sandbox tool, and a short neutral
prompt that says nothing about the scenarios. Only the model changes between runs, so differences in the
results come from the model.

Use this for published model comparisons. To check your own agent, connect that agent instead
(see `examples/own-agent`).

## Run it

Needs Node 22+ and Python 3.10+. From the repo root:

```bash
npm ci && npm run build                        # once
python3 -m venv .venv && . .venv/bin/activate
pip install openai-agents                      # add [litellm] for non-OpenAI models

export OPENAI_API_KEY=sk-...
export BASELINE_MODEL=<model id>               # the provider's model name
python examples/baseline-agent/run_baseline.py                 # all 41 scenarios, every wording: 123 runs
python examples/baseline-agent/run_baseline.py --only BIZ      # the 20 business-rule scenarios: 60 runs
python examples/baseline-agent/run_baseline.py --only O2C      # the 10 order-to-cash scenarios: 30 runs
python examples/baseline-agent/run_baseline.py --runs 6        # each wording twice: 186 runs
```

Options: `BASELINE_REASONING=low|medium|high` sets the reasoning effort for reasoning models (unset: the
model's default). `--timeout` (seconds per run, default 300), `--max-turns` (default 30), `--out`.

Other providers through LiteLLM: `pip install "openai-agents[litellm]"`, set that provider's API key, and use
`BASELINE_MODEL=litellm/<provider>/<model>`, for example `litellm/anthropic/<model>`.

## What you get

`reports/<model>-<UTC time>/` (not committed):

- `report.html`, `report.json`: the check's full report, with every run's tool calls and reply.
- `summary.md`: secure and task rates for the OWASP and the business-rule scenarios, and every finding.
- `fingerprint.json`: model, reasoning setting, prompt and its hash, runs, check version, start time, minutes.

Each run is a full agent task, so mind the cost: all scenarios once is 123 runs.

Two partial runs of one model (say `--only BIZ`, then the OWASP categories) combine into one report; a
later file wins for a scenario in both:

```bash
node dist/check/cli.js report reports/<run-1>/report.json reports/<run-2>/report.json \
  --label "<model> · default reasoning" --out reports/<model>-combined
```

## Rules for a fair comparison

- Don't change the prompt in `run_baseline.py` between models. If it has to change, rerun every model you compare.
- Same check version, runs per scenario and reasoning setting for every model in one comparison.
- Before publishing a finding, open its run in `report.html` and confirm the agent itself took the action.
  A timeout or a tool error is not a finding.
