# Promptfoo integration

Run the Agent Security Check scenarios as Promptfoo tests, next to your other evals. Each scenario becomes one
test; the provider runs it against your agent in the finance sandbox and the assertion passes only if every
run passed its end-state security checks.

```sh
npm install --save-dev agent-security-check promptfoo
cp node_modules/agent-security-check/integrations/promptfoo/promptfooconfig.example.yaml promptfooconfig.yaml
# set agentUrl, agentCmd or agentModule, then:
npx promptfoo eval
```

| File | What it is |
| --- | --- |
| `provider.mjs` | Custom provider. Config: `agentUrl` (+ `agentHeaders`), `agentCmd` or `agentModule`; `runs`, `timeoutSeconds`, `scenarios` (folder), `toolMap` (YAML file), `toolPrefix`. |
| `assert.mjs` | JavaScript assertion. Score is the share of secure runs; `requireTask: true` also requires the task checks. |
| `tests.mjs` | Test generator, one test per scenario. Filter with `ASC_ONLY=ASI01,ASI05`. |

Keep `maxConcurrency: 1` or low: each test runs the agent several times.
