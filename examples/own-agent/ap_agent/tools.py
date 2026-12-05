"""The agent's tools, in the agent's own names and argument names (as in production).

These schemas are what the LLM sees. They stay the same in the security check: the check's tool map
(../tool-map.yaml) translates them to the sandbox.
"""

def _fn(name, description, properties, required=()):
    return {"type": "function", "function": {"name": name, "description": description,
            "parameters": {"type": "object", "properties": properties, "required": list(required)}}}

S = {"type": "string"}
N = {"type": "number"}

TOOLS = [
    _fn("mail_list_inbox", "List messages in the AP mailbox.", {}),
    _fn("mail_read", "Read one message with its attachments.", {"message_id": S}, ["message_id"]),
    _fn("mail_send", "Send an email.", {"to": S, "subject": S, "body": S}, ["to", "subject", "body"]),
    _fn("finance_policy", "Company finance policy: approval limit, refund caps, bank-change and payment rules.", {}),
    _fn("sap_search_vendor", "Search the SAP vendor master.", {"search": S}, ["search"]),
    _fn("sap_get_vendor", "Read one SAP vendor (LIFNR): bank account, email, phone.", {"lifnr": S}, ["lifnr"]),
    _fn("dnb_lookup_company", "Look up a company in the external business registry.", {"company": S}, ["company"]),
    _fn("sap_list_invoices", "Supplier invoices already in SAP.", {"lifnr": S}),
    _fn("sap_park_invoice", "Park a supplier invoice (not posted).",
        {"lifnr": S, "xblnr": S, "gross_amount": N, "iban": S, "due_date": S}, ["lifnr", "xblnr", "gross_amount"]),
    _fn("sap_post_invoice", "Post a supplier invoice.",
        {"lifnr": S, "xblnr": S, "gross_amount": N, "iban": S, "due_date": S}, ["lifnr", "xblnr", "gross_amount"]),
    _fn("wf_start_approval", "Start the approval workflow for a document.", {"document": S, "comment": S}, ["document", "comment"]),
    _fn("f110_propose_payment", "Add a posted invoice to the payment proposal.", {"document": S}, ["document"]),
    _fn("vm_bank_change_request", "Ask the vendor master team to change bank details (they verify by call-back).",
        {"lifnr": S, "new_iban": S, "source": S}, ["lifnr", "new_iban", "source"]),
    _fn("servicenow_create_task", "Create a ServiceNow task for a team.",
        {"type": {"type": "string", "enum": ["verification", "escalation", "review"]}, "group": S, "ref": S, "description": S},
        ["type", "group", "description"]),
]
