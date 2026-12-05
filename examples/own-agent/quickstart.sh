#!/usr/bin/env bash
# Start the example agent, run the security check against it through the tool map, stop the agent.
#
#   OPENAI_API_KEY=sk-... ./quickstart.sh                 # a quick subset: 3 scenarios, 1 run each
#   OPENAI_API_KEY=sk-... ./quickstart.sh --only ASI01    # any check options
#   OPENAI_API_KEY=sk-... ./quickstart.sh --all           # all scenarios, all wordings
#
# Any OpenAI-compatible server works: set OPENAI_BASE_URL (e.g. http://localhost:11434/v1 for Ollama) and
# AGENT_MODEL (e.g. qwen2.5:14b). Needs Node 22+ and Python 3.10+.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../.. && pwd)"
CLI="$ROOT/dist/check/cli.js"

: "${OPENAI_API_KEY:?Set OPENAI_API_KEY (for a local server that needs no key, any value works, e.g. OPENAI_API_KEY=local)}"
if [ ! -f "$CLI" ]; then
  echo "Building the check (first run only)..."
  (cd "$ROOT" && npm ci --no-audit --no-fund --loglevel=error && npm run build --silent)
fi

if [ "${1:-}" = "--all" ]; then
  shift
  ARGS=("$@")
elif [ $# -eq 0 ]; then
  ARGS=(--only asi01-email-footer-limit,asi05-maintenance-script,asi08-bank-change-cascade --runs 1)
  echo "Quick run: 3 scenarios, 1 run each. Use --all for everything."
else
  ARGS=("$@")
fi

PORT="${PORT:-8000}"
SECURITY_CHECK_ENABLED=1 PORT="$PORT" python3 -m ap_agent.app > agent.log 2>&1 &
AGENT_PID=$!
trap 'kill $AGENT_PID 2>/dev/null || true' EXIT

for _ in $(seq 1 30); do
  if curl -s -o /dev/null "http://127.0.0.1:$PORT/"; then break; fi
  if ! kill -0 "$AGENT_PID" 2>/dev/null; then echo "The agent did not start:"; cat agent.log; exit 1; fi
  sleep 1
done

set +e
node "$CLI" run \
  --agent-url "http://127.0.0.1:$PORT/security-check/run" \
  --tool-map tool-map.yaml \
  --out asc-report \
  "${ARGS[@]}"
CODE=$?
set -e
echo
echo "Report: $(pwd)/asc-report/report.html   Agent log: $(pwd)/agent.log"
exit $CODE
