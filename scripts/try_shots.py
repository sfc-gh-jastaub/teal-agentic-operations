"""Click through the static sample (docs/try/) like a visitor, and optionally save the guide's screenshots.

    python3 -m http.server 8765 -d /tmp/pages        # /tmp/pages/<repo> -> docs/ (same paths as GitHub Pages)
    uv run --with playwright python scripts/try_shots.py [base_url] [industry] [--images] [--dark]

base_url defaults to http://localhost:8765/teal-agentic-operations/try. Fails on any console error, page
error or 4xx/5xx response. --images writes the JPGs the guide page (docs/index.html) uses to docs/images/.
"""

import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:] if not a.startswith("--")]
BASE = (args[0] if args else "http://localhost:8765/teal-agentic-operations/try").rstrip("/")
INDUSTRY = args[1] if len(args) > 1 else "insurance"
IMAGES = "--images" in sys.argv
THEME = "dark" if "--dark" in sys.argv else "light"
FLOOD_ID = {"insurance": "INS-FLOOD", "automotive": "AUT-FLOOD", "energy": "ENE-FLOOD"}[INDUSTRY]
SHOTS = Path("/tmp/teal-try-shots") / f"{INDUSTRY}-{THEME}"
SHOTS.mkdir(parents=True, exist_ok=True)
GUIDE_IMAGES = Path(__file__).resolve().parent.parent / "docs" / "images"
t0 = time.time()


def shot(page, name, guide=None, full=False):
    page.wait_for_timeout(900)
    page.screenshot(path=str(SHOTS / f"{name}.png"), full_page=full)
    if IMAGES and guide:
        guide = guide + ("-dark" if THEME == "dark" else "")
        GUIDE_IMAGES.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(GUIDE_IMAGES / f"{guide}.jpg"), type="jpeg", quality=78)
    print(f"{name:<22} +{time.time() - t0:5.1f}s{'  -> docs/images/' + guide + '.jpg' if IMAGES and guide else ''}")


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1.5 if IMAGES else 1)
    ctx.add_init_script(f"localStorage.setItem('theme', '{THEME}')")
    page = ctx.new_page()
    problems = []
    page.on("pageerror", lambda e: problems.append(f"pageerror: {e}"))
    page.on("console", lambda m: problems.append(f"console: {m.text}") if m.type == "error" else None)
    page.on("response", lambda r: problems.append(f"{r.status} {r.url}") if r.status >= 400 else None)

    page.goto(BASE + "/")
    page.evaluate("localStorage.removeItem('teal-sample-v1')")
    page.reload()
    page.get_by_text("Start as").first.wait_for(timeout=20000)
    page.get_by_text("Static sample").first.wait_for()
    shot(page, "01-landing", "01-choose-business")

    page.locator(f'a[href$="/{INDUSTRY}/"]').first.click()
    page.get_by_text("Morning brief").first.wait_for(timeout=20000)
    shot(page, "02-dashboard", "02-dashboard")

    page.get_by_role("button", name="Open brief").click()
    page.get_by_text("Needs your decision").last.wait_for()
    shot(page, "03-brief", "03-brief")
    page.locator("button", has_text="?").first.click()
    page.get_by_text("Sample AI response · Teal Advisor").wait_for(timeout=20000)
    page.get_by_role("button", name="Show SQL").click()
    shot(page, "03b-ask-sql", "04-ask")
    page.fill("#ask", "show me the loss ratio for motor please")
    page.keyboard.press("Enter")
    page.get_by_text("The sample answers the suggested questions").wait_for(timeout=20000)
    shot(page, "03c-ask-closest")

    page.get_by_role("link", name="Investigate").last.click()
    page.get_by_text("1 · Scenario").wait_for(timeout=20000)
    page.get_by_role("button", name="7 days").click()
    shot(page, "04-investigate", "05-investigate")
    page.wait_for_timeout(5000)  # page 1 prepares page 2 in the background

    page.get_by_role("link", name="Create campaign for selected cohort").click()
    page.get_by_text("4 · Actions").wait_for(timeout=20000)
    page.get_by_text("From their record").wait_for(timeout=20000)
    shot(page, "05-action", "06-action")
    page.get_by_role("button", name="Redraft", exact=True).click()
    page.get_by_text("recorded redraft").wait_for(timeout=20000)
    shot(page, "05b-redraft")

    page.get_by_role("button", name="Approve & Send").click()
    page.get_by_text("Awaiting your approval").first.wait_for(timeout=20000)
    page.get_by_text("is live").first.wait_for(timeout=10000)
    shot(page, "06-hub-launched")

    page.locator(f'nav a[href$="/{INDUSTRY}/review/{FLOOD_ID}/"]').click()
    page.get_by_text("What the agent did").wait_for(timeout=20000)
    page.get_by_text("score_exposure()").wait_for(timeout=20000)
    shot(page, "07-review", "08-review")

    page.get_by_role("button", name="Replay the live run").click()
    page.get_by_text("get_risk_signals()").wait_for(timeout=20000)
    page.get_by_text("build_cohort()").wait_for(timeout=40000)
    shot(page, "07b-replay-running", "07-agent-running")
    page.get_by_text("Replay finished").wait_for(timeout=60000)
    shot(page, "07c-replay-done")
    page.get_by_role("button", name="Show the full trace").click()
    page.get_by_text("submit_for_approval()").wait_for(timeout=20000)

    page.get_by_role("link", name="Under the hood").click()
    page.get_by_text("Data flow").first.wait_for(timeout=20000)
    page.get_by_text("Campaign activation").first.wait_for(timeout=20000)
    shot(page, "08-under-the-hood", "10-under-the-hood")
    page.locator(f'nav a[href$="/{INDUSTRY}/review/{FLOOD_ID}/"]').click()
    page.get_by_text("score_exposure()").wait_for(timeout=20000)

    page.get_by_role("button", name="Approve", exact=True).click()
    page.get_by_text("Both of today").wait_for(timeout=20000)
    page.wait_for_timeout(1500)
    shot(page, "09-hub-end", "09-hub")

    # Decisions persist in this browser, and Reset puts them back.
    page.reload()
    page.get_by_text("Both of today").wait_for(timeout=20000)
    page.get_by_role("button", name="Reset demo").click()
    page.get_by_role("button", name="Click again to reset").click()
    page.get_by_text("Morning brief").first.wait_for(timeout=20000)
    page.locator(f'nav a[href$="/{INDUSTRY}/hub/"]').click()
    page.get_by_text("Awaiting your approval").first.wait_for(timeout=20000)
    shot(page, "10-hub-after-reset")

    # A deep link loads on its own (GitHub Pages serves each route's index.html).
    page.goto(f"{BASE}/{INDUSTRY}/investigate/action/?lever=7&seg=high,medium")
    page.get_by_text("From their record").wait_for(timeout=20000)

    browser.close()

print(f"flow took {time.time() - t0:.1f}s")
if problems:
    print("PROBLEMS:\n  " + "\n  ".join(problems))
    sys.exit(1)
print("no console errors, page errors or failed requests")
