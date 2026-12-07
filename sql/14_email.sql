-- Teal Agentic Operations: Approve & Send also emails the presenter one real message from the campaign.
--   TEAL_EMAIL_INT       email integration; its ALLOWED_RECIPIENTS is the presenter's inbox (and the only address used)
--   AI.EMAIL_EXAMPLE     renders the run's L3 example (the richest; L2 or L1 if the cohort has no L3) as the branded
--                        email the app previews, and sends it with SYSTEM$SEND_EMAIL. Called by SEND_CAMPAIGN.
-- Run once with your own address (Snowflake rejects the placeholder). SYSTEM$SEND_EMAIL only delivers to
-- addresses that a user in this account has verified. Without the integration the demo still works and
-- Approve & Send just skips the email.
-- CREATE NOTIFICATION INTEGRATION IF NOT EXISTS TEAL_EMAIL_INT
--   TYPE = EMAIL ENABLED = TRUE ALLOWED_RECIPIENTS = ('<your-email>')
--   COMMENT = 'Teal Enterprises demo: next best action emails to the presenter only';

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE ADHOC_WH;
USE SCHEMA TEAL_OPS.AI;

CREATE OR REPLACE PROCEDURE EMAIL_EXAMPLE(RUN_ID VARCHAR, APPROVER VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'main'
COMMENT = 'Emails the presenter the L3 example message of an approved run, laid out as the app previews it. Not an agent tool.'
EXECUTE AS OWNER
AS
$$
import html
import re

INTEGRATION = "TEAL_EMAIL_INT"
INTERNAL = {"Task list", "Store plan", "Delivery plan", "Site checklist"}
TOKEN = re.compile(r"\[([^\]]{2,40})\]")
CLOSING = re.compile(r"^((warm|kind|best)\s+)?(regards|wishes|thanks|thank you|cheers|sincerely)[,.!]?$|^(stay safe|take care)\b[^[]{0,24}$", re.I)
FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"


def fallback_cta(channel, body):
    if re.search(r"reply yes", body, re.I):
        return "Reply YES"
    if channel in ("Task list", "Site checklist"):
        return "Open checklist"
    if channel in ("Store plan", "Delivery plan"):
        return "Confirm receipt"
    return "Open the Teal app"


def parse(body, sender, channel):
    """Same split as components/email-preview.tsx: paragraphs, "- " action lines, [Link] buttons, sign-off."""
    lines = [l.strip() for l in body.split("\n") if l.strip()]
    signer = closing = None
    if lines and len(lines[-1]) <= 40 and re.match(r"^teal\b", lines[-1], re.I):
        signer = lines.pop()
        if lines and CLOSING.search(lines[-1]):
            closing = lines.pop()
    ctas, blocks = [], []
    for raw in lines:
        for m in TOKEN.finditer(raw):
            if m.group(1) not in ctas:
                ctas.append(m.group(1))
        if raw.startswith("- "):
            text = TOKEN.sub(r"\1", re.sub(r"\s*[:—–-]\s*\[[^\]]+\]\s*$", "", raw[2:]))
            if blocks and blocks[-1][0] == "actions":
                blocks[-1][1].append(text)
            else:
                blocks.append(("actions", [text]))
        else:
            blocks.append(("p", raw))
    return blocks, ctas or [fallback_cta(channel, body)], closing, signer or sender


def inline(text):
    return TOKEN.sub(r'<span style="font-weight:600;color:#0b6fa4;text-decoration:underline">\1</span>', html.escape(text))


def render(m, s, approver):
    e = html.escape
    internal = m["CHANNEL"] in INTERNAL
    haze = s["SCENARIO_ID"] == "haze"
    blocks, ctas, closing, signer = parse(m["BODY"], s["SENDER"], m["CHANNEL"])
    out = []
    for kind, val in blocks:
        if kind == "p":
            out.append(f'<p style="margin:0 0 12px">{inline(val)}</p>')
        else:
            mark = ('<span style="display:inline-block;width:14px;height:14px;border:2px solid #0b7a75;border-radius:3px"></span>' if internal
                    else '<span style="display:inline-block;width:18px;height:18px;line-height:18px;border-radius:9px;background:#0b7a75;color:#fff;text-align:center;font-size:12px;font-weight:700">&#10003;</span>')
            for t in val:
                out.append('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 6px;border:1px solid #e3ecee;'
                           f'border-radius:8px;background:#f5f9f9"><tr><td width="30" valign="top" style="padding:10px 0 10px 12px">{mark}</td>'
                           f'<td style="padding:10px 14px 10px 6px;font-size:13.5px;line-height:1.4">{e(t)}</td></tr></table>')
    buttons = "".join(
        f'<span style="display:inline-block;margin:6px 8px 0 0;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:600;'
        + ("background:#ea580c;color:#ffffff" if i == 0 else "border:1px solid #cbd8dc;color:#1d2b31") + f'">{e(c)}</span>'
        for i, c in enumerate(ctas))
    alert_style = "background:#fff7e8;border-bottom:1px solid #fde3b0;color:#8a4b0a" if haze else "background:#ecf6fc;border-bottom:1px solid #cfe6f4;color:#0b4f78"
    alert = f'<b>{"Haze advisory" if haze else "Flash-flood warning"}</b> · {e(s["TRIGGER_TEXT"])}'
    way = {"SMS": "a text message", "Push": "a push alert on the Teal app"}.get(m["CHANNEL"], f'{"an" if m["CHANNEL"] == "Email" else "a"} {m["CHANNEL"].lower()}')
    note = (f'<b>Teal Agentic Operations demo.</b> {e(approver)} approved <b>{e(s["CAMPAIGN_NAME"])}</b>. This is the {e(m["LEVEL"])} message Cortex wrote for '
            f'{e(m["DISPLAY_NAME"])} ({e(m["ROLE_LABEL"])}, {e(m["MASKED_ID"])}), which the campaign sends as {e(way)}. It came to you instead of them.'
            f'<br><span style="color:#5d717a">From their record: {e(m["FACTS"] or "")}</span>')
    foot = "Internal operations notice. " if internal else f'Sent to {e(m["MASKED_ID"])} · Manage preferences. '
    return f"""<!doctype html><html><body style="margin:0;background:#e9eff1;{FONT};color:#1d2b31">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e9eff1"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
<tr><td style="padding:0 2px 14px;font-size:12.5px;line-height:1.5;color:#1d2b31">{note}</td></tr>
<tr><td style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(3,22,26,0.08)">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="background:#0a3a42;background-image:linear-gradient(90deg,#052a30,#0a3a42,#0b5d63);padding:16px 24px">
<div style="font-size:18px;font-weight:700;color:#ffffff">{e(s["SENDER"])}</div>
<div style="font-size:11.5px;color:#9cc3c2">{"Operations notice · Singapore" if internal else "Singapore"}</div></td></tr>
<tr><td style="{alert_style};padding:10px 24px;font-size:12.5px;line-height:1.4">{alert}</td></tr>
<tr><td style="padding:20px 24px;font-size:14px;line-height:1.6">{"".join(out)}<div>{buttons}</div>
<div style="padding-top:14px;font-size:14px;line-height:1.4">{f"<div>{e(closing)}</div>" if closing else ""}<div style="font-weight:600">{e(signer)}</div>
<div style="font-size:12.5px;color:#5d717a">{e("Teal Enterprises · " + s["CAMPAIGN_NAME"]) if internal else "Teal Enterprises, Singapore"}</div></div></td></tr>
<tr><td style="border-top:1px solid #e3ecee;background:#f4f7f8;padding:12px 24px;font-size:11px;line-height:1.4;color:#6b7f87">{foot}Teal Enterprises is fictional and appears here only for a Snowflake demo.</td></tr>
</table></td></tr></table></td></tr></table></body></html>"""


def main(session, run_id, approver):
    msg = session.sql(
        "SELECT LEVEL, DISPLAY_NAME, ROLE_LABEL, CHANNEL, MASKED_ID, FACTS, SUBJECT, BODY FROM TEAL_OPS.CORE.RUN_MESSAGES "
        "WHERE RUN_ID = ? AND BODY IS NOT NULL ORDER BY SORT LIMIT 1", params=[run_id]).collect()
    if not msg:
        return {"sent": False, "reason": "No drafted message for run " + str(run_id)}
    scen = session.sql(
        "SELECT s.SCENARIO_ID, s.SENDER, s.TRIGGER_TEXT, s.CAMPAIGN_NAME FROM TEAL_OPS.CORE.AGENT_RUNS r "
        "JOIN TEAL_OPS.CORE.SCENARIOS s ON s.INDUSTRY = r.INDUSTRY AND s.SCENARIO_ID = r.SCENARIO_ID WHERE r.RUN_ID = ?", params=[run_id]).collect()
    allowed = [r["property_value"] for r in session.sql(f"DESC NOTIFICATION INTEGRATION {INTEGRATION}").collect() if r["property"] == "ALLOWED_RECIPIENTS"]
    to = (allowed[0] if allowed else "").strip("[]").replace(" ", "")
    if not to or "<" in to:
        return {"sent": False, "reason": f"Set ALLOWED_RECIPIENTS on {INTEGRATION} to your address"}
    m, s = msg[0].as_dict(), scen[0].as_dict()
    subject = "[Teal demo] " + (m["SUBJECT"] or s["CAMPAIGN_NAME"])
    session.sql("CALL SYSTEM$SEND_EMAIL(?, ?, ?, ?, 'text/html')", params=[INTEGRATION, to, subject, render(m, s, approver or "A manager")]).collect()
    return {"sent": True, "to": to, "level": m["LEVEL"], "recipient": m["DISPLAY_NAME"], "subject": subject}
$$;
