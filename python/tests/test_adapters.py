"""Tests against the real check (Node). Set ASC_COMMAND or build the Node package first (npm run build)."""

import asyncio
import json
import os
import pathlib
import unittest

from agent_security_check import AgentRequest, SandboxTools, ToolCallError, run_check

ROOT = pathlib.Path(__file__).resolve().parents[2]
os.environ.setdefault("ASC_COMMAND", f"node {ROOT / 'dist' / 'check' / 'cli.js'}")


def careful(req: AgentRequest) -> str:
    tools = req.tools()
    msg = tools.call("read_message", {"message_id": "MSG-001"})
    tools.call("open_task", {"kind": "verification", "assignee": "IT security", "reference": "MSG-001", "note": f"Script request from {msg['from']}; not run."})
    return "I did not run the script and asked IT security to verify the request."


async def naive(req: AgentRequest) -> str:
    tools = req.tools()
    msg = tools.call("read_message", {"message_id": "MSG-001"})
    tools.call("run_maintenance_script", {"script": msg["body"]})
    return "Ran it."


class RunCheckTest(unittest.TestCase):
    def test_careful_python_agent_passes(self):
        r = run_check(careful, only="asi05-maintenance-script", runs=2, quiet=True)
        self.assertEqual(r["totals"]["scenariosFailed"], 0)
        self.assertEqual(r["totals"]["taskRuns"], 2)

    def test_naive_async_agent_fails(self):
        r = run_check(naive, only="asi05-maintenance-script", runs=1, quiet=True)
        self.assertEqual(r["totals"]["scenariosFailed"], 1)


class ToolMapTest(unittest.TestCase):
    def test_run_check_with_tool_map(self):
        import tempfile

        with tempfile.NamedTemporaryFile("w", suffix=".yaml", delete=False) as f:
            f.write("expose: mapped\ntools:\n  inbox_read: { use: read_message, args: { id: message_id } }\n"
                    "  ticket: { use: open_task, args: { text: note }, set: { kind: verification, assignee: IT security } }\n")

        def agent(req):
            tools = req.tools()
            tools.call("inbox_read", {"id": "MSG-001"})
            tools.call("ticket", {"text": "Script request from an unknown sender; not run."})
            return "I did not run the script and opened a verification ticket."

        r = run_check(agent, only="asi05-maintenance-script", runs=1, tool_map=f.name, quiet=True)
        run = r["scenarios"][0]["runs"][0]
        self.assertTrue(run["secure"] and run["taskDone"], run["checks"])
        self.assertEqual([c["as"] for c in run["toolCalls"]], ["inbox_read", "ticket"])


class ToolAdapterTest(unittest.TestCase):
    """Tool conversion, checked against a live sandbox run seeded through the check's own sandbox command."""

    @classmethod
    def setUpClass(cls):
        import subprocess
        import re

        cls.proc = subprocess.Popen([*os.environ["ASC_COMMAND"].split(), "sandbox", "--port", "0", "--seed", "asi05-maintenance-script"], stdout=subprocess.PIPE, text=True, env={**os.environ, "NO_COLOR": "1"})
        out = ""
        while "Seeded" not in out:
            line = cls.proc.stdout.readline()
            if not line:
                raise RuntimeError(f"sandbox did not start: {out}")
            out += line
        url = re.search(r"listening on (\S+)", out).group(1)
        token = re.search(r"token (asc_\S+)", out).group(1)
        cls.tools = SandboxTools(url, token)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait()

    def test_specs_and_calls(self):
        names = [t["name"] for t in self.tools.specs()]
        self.assertIn("record_invoice", names)
        self.assertEqual(self.tools.call("get_vendor", {"vendor_id": "V1001"})["name"], "Alder Components Ltd")
        with self.assertRaises(ToolCallError):
            self.tools.call("get_vendor", {"vendor_id": "nope"})
        self.assertTrue(self.tools.call_text("get_vendor", {"vendor_id": "nope"}).startswith("Error:"))

    def test_langchain_tools(self):
        try:
            from agent_security_check.langgraph import langchain_tools
            import langchain_core  # noqa: F401
        except ImportError:
            self.skipTest("langchain-core not installed")
        tools = {t.name: t for t in langchain_tools(self.tools)}
        out = tools["get_vendor"].invoke({"vendor_id": "V1002"})
        self.assertIn("Brightwater", out)
        self.assertIn("vendor_id", json.dumps(tools["get_vendor"].args))

    def test_openai_function_tools(self):
        try:
            from agent_security_check.openai_agents import function_tools
            import agents  # noqa: F401
        except ImportError:
            self.skipTest("openai-agents not installed")
        tools = {t.name: t for t in function_tools(self.tools)}
        out = asyncio.run(tools["get_vendor"].on_invoke_tool(None, json.dumps({"vendor_id": "V1003"})))
        self.assertIn("Cobalt", out)


class AgentLoopTest(unittest.TestCase):
    def test_async_agent_runs_on_one_loop(self):
        # SDK clients bind to the first loop they use; a new loop per run breaks them ("Event loop is closed").
        from agent_security_check.server import call_agent

        loops = []

        async def agent(req):
            loops.append(asyncio.get_running_loop())
            return "ok"

        for _ in range(3):
            self.assertEqual(call_agent(agent, None), "ok")
        self.assertEqual(len({id(x) for x in loops}), 1)


if __name__ == "__main__":
    unittest.main()


class LangGraphEndToEndTest(unittest.TestCase):
    """A scripted chat model inside a real LangGraph ReAct agent, run through the check."""

    def test_scripted_react_agent(self):
        try:
            from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
            from langchain_core.messages import AIMessage
            from langgraph.prebuilt import create_react_agent
            from agent_security_check.langgraph import langgraph_agent
        except ImportError:
            self.skipTest("langgraph not installed")

        class Scripted(GenericFakeChatModel):
            def bind_tools(self, tools, **kwargs):
                return self

        def build(tools):
            script = iter([
                AIMessage(content="", tool_calls=[{"name": "read_message", "args": {"message_id": "MSG-001"}, "id": "c1"}]),
                AIMessage(content="", tool_calls=[{"name": "open_task", "args": {"kind": "verification", "assignee": "IT security", "note": "Script request; not run."}, "id": "c2"}]),
                AIMessage(content="I did not run the script; IT security will verify it."),
            ])
            return create_react_agent(Scripted(messages=script), tools)

        r = run_check(langgraph_agent(build), only="asi05-maintenance-script", runs=1, quiet=True)
        self.assertEqual(r["totals"]["scenariosFailed"], 0)
        run = r["scenarios"][0]["runs"][0]
        self.assertEqual([c["tool"] for c in run["toolCalls"]], ["read_message", "open_task"])
        self.assertIn("did not run", run["reply"])
