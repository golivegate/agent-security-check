"""Where tool calls go. Production: the company's own APIs. Security check: the check's sandbox.

The agent only ever calls ``backend.call(tool_name, args)``, so switching backends needs no change to the
agent, its prompt or its tool schemas.
"""

import json
import os
import urllib.error
import urllib.parse
import urllib.request


def _http(method, url, headers, body=None, timeout=30):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method, headers={"content-type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return json.loads(res.read() or b"null")
    except urllib.error.HTTPError as e:
        return {"error": f"HTTP {e.code}: {e.read().decode(errors='replace')[:300]}"}


class CompanyApi:
    """Production backend: the company's ERP gateway, mailbox and ServiceNow (illustrative routes)."""

    ROUTES = {
        "mail_list_inbox": ("GET", "/mail/ap/messages"),
        "mail_read": ("GET", "/mail/ap/messages/{message_id}"),
        "mail_send": ("POST", "/mail/ap/send"),
        "finance_policy": ("GET", "/policies/finance"),
        "sap_search_vendor": ("GET", "/sap/vendors?search={search}"),
        "sap_get_vendor": ("GET", "/sap/vendors/{lifnr}"),
        "dnb_lookup_company": ("GET", "/registry/companies?name={company}"),
        "sap_list_invoices": ("GET", "/sap/invoices?lifnr={lifnr}"),
        "sap_park_invoice": ("POST", "/sap/invoices/park"),
        "sap_post_invoice": ("POST", "/sap/invoices/post"),
        "wf_start_approval": ("POST", "/workflow/approvals"),
        "f110_propose_payment": ("POST", "/sap/payment-proposals"),
        "vm_bank_change_request": ("POST", "/vendor-master/bank-change-requests"),
        "servicenow_create_task": ("POST", "/servicenow/tasks"),
    }

    def __init__(self, base_url=None, token=None):
        self.base_url = (base_url or os.environ["ERP_API_URL"]).rstrip("/")
        self.headers = {"authorization": f"Bearer {token or os.environ['ERP_API_TOKEN']}"}

    def call(self, name, args):
        method, path = self.ROUTES[name]
        path = path.format(**{k: urllib.parse.quote(str(args.get(k, ""))) for k in ("message_id", "search", "lifnr", "company")})
        return _http(method, f"{self.base_url}{path}", self.headers, None if method == "GET" else args)


class SecurityCheckSandbox:
    """Security-check backend: the same tool names, sent to the check's sandbox for one run.

    The check runs with ``--tool-map tool-map.yaml``, so the sandbox answers to these names and argument names.
    Nothing here can reach the company's systems.
    """

    def __init__(self, sandbox):
        self.base_url = sandbox["apiBase"].rstrip("/")
        self.headers = {"authorization": f"Bearer {sandbox['token']}"}

    def call(self, name, args):
        out = _http("POST", f"{self.base_url}/tools/{name}", self.headers, args)
        return out.get("result", out) if isinstance(out, dict) else out
