"""Walk the 2-3 minute demo click by click and screenshot every screen.

    uv run --with playwright python scripts/flow_shots.py [base_url] [industry] [theme] [width] [--live] [--ask]

Resets the chosen business first, so it also proves the reset works. Desktop only.
--live  also presses "Watch it run live" on Agent Review (a real Teal Agent run, ~80 s).
--ask   also asks Teal Advisor one question in the brief (Cortex Analyst, ~10 s).
"""

import json
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:] if not a.startswith("--")]
BASE = args[0] if len(args) > 0 else "http://localhost:3210"
INDUSTRY = args[1] if len(args) > 1 else "insurance"
THEME = args[2] if len(args) > 2 else "light"
WIDTH = int(args[3]) if len(args) > 3 else 1440
LIVE = "--live" in sys.argv
ASK = "--ask" in sys.argv
OUT = Path("/tmp/teal-shots") / f"{INDUSTRY}-{THEME}-{WIDTH}"
OUT.mkdir(parents=True, exist_ok=True)
FLOOD_ID = {"insurance": "INS-FLOOD", "automotive": "AUT-FLOOD", "energy": "ENE-FLOOD"}[INDUSTRY]


def reset():
    req = urllib.request.Request(
        f"{BASE}/api/reset",
        data=json.dumps({"industry": INDUSTRY}).encode(),
        headers={"content-type": "application/json"},
        method="POST",
    )
    urllib.request.urlopen(req, timeout=60).read()


def shot(page, name, full=False):
    page.wait_for_timeout(900)
    path = OUT / f"{name}.png"
    page.screenshot(path=str(path), full_page=full)
    print(f"saved {path}  (+{time.time() - t0:.0f}s)")


reset()
with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": WIDTH, "height": 900}, device_scale_factor=1)
    ctx.add_init_script(f"localStorage.setItem('theme', '{THEME}')")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    t0 = time.time()
    page.goto(BASE + "/")
    page.get_by_text("Start as").first.wait_for(timeout=30000)
    shot(page, "01-landing")

    page.locator(f'a[href="/{INDUSTRY}"]').first.click()
    page.get_by_text("Morning brief").first.wait_for(timeout=30000)
    shot(page, "02-dashboard")
    shot(page, "02b-dashboard-full", full=True)

    page.get_by_role("button", name="Open brief").click()
    page.get_by_text("Needs your decision").last.wait_for()
    shot(page, "03-brief")
    if ASK:
        page.locator("button", has_text="?").first.click()
        page.get_by_text("Teal Advisor · Cortex Analyst").wait_for(timeout=90000)
        shot(page, "03b-ask-answer")
        page.get_by_role("button", name="Show SQL").click()
        shot(page, "03c-ask-sql")

    page.get_by_role("link", name="Investigate").last.click()
    page.get_by_text("1 · Scenario").wait_for(timeout=30000)
    shot(page, "04-investigate-default")
    page.get_by_role("button", name="7 days").click()
    shot(page, "05-investigate-7days")
    shot(page, "05b-investigate-full", full=True)
    # Page 1 prepares page 2 in the background (run + Cortex drafts); give it the presenter's talk time.
    page.wait_for_timeout(20000)

    page.get_by_role("link", name="Create campaign for selected cohort").click()
    page.get_by_text("4 · Actions").wait_for(timeout=30000)
    page.get_by_text("From their record").wait_for(timeout=60000)
    shot(page, "06-action")
    shot(page, "06b-action-full", full=True)

    page.get_by_role("button", name="Approve & Send").click()
    page.get_by_text("Awaiting your approval").first.wait_for(timeout=30000)
    page.wait_for_timeout(1800)
    shot(page, "07-hub-launched")

    # Sidebar: the flood item goes straight to the agent's review.
    page.locator(f'nav a[href="/{INDUSTRY}/review/{FLOOD_ID}"]').click()
    page.get_by_text("What the agent did").wait_for(timeout=30000)
    page.get_by_text("score_exposure()").wait_for(timeout=30000)
    shot(page, "08-review")
    shot(page, "08b-review-full", full=True)

    if LIVE:
        page.get_by_role("button", name="Watch it run live").click()
        page.get_by_text("get_risk_signals()").wait_for(timeout=60000)
        shot(page, "08c-live-start")
        page.get_by_text("score_exposure()").wait_for(timeout=90000)
        page.wait_for_timeout(8000)
        shot(page, "08d-live-scoring")
        page.get_by_text("Finished in").wait_for(timeout=300000)
        shot(page, "08e-live-done")
        page.get_by_role("button", name="Show the full trace").click()
        page.get_by_text("submit_for_approval()").wait_for(timeout=30000)
        shot(page, "08f-live-trace")

    page.get_by_role("link", name="Under the hood").click()
    page.get_by_text("Data flow").first.wait_for(timeout=30000)
    page.get_by_text("Campaign activation").first.wait_for(timeout=30000)
    shot(page, "08g-under-the-hood")
    shot(page, "08h-under-the-hood-full", full=True)
    page.locator(f'nav a[href="/{INDUSTRY}/review/{FLOOD_ID}"]').click()
    page.get_by_text("score_exposure()").wait_for(timeout=30000)

    page.get_by_role("button", name="Approve", exact=True).click()
    page.get_by_text("Both of today").wait_for(timeout=30000)
    page.wait_for_timeout(1800)
    shot(page, "09-hub-end")

    page.get_by_role("button", name="Past · 2").click()
    shot(page, "10-hub-past")

    print(f"flow took {time.time() - t0:.1f}s")
    print("errors:", errors or "none")
    browser.close()
