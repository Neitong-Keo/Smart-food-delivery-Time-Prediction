"""Take the report's screenshot of the live application.

    python tools/take_screenshots.py src/media

Needs `pip install playwright` and Microsoft Edge (no browser download). It
places an 8.2 km order from Brigade Grill, prints the quiet prediction, then
switches the same order to fog, a jam and two other orders on the trip and
captures that page. It prints each page's text so the numbers can be checked
against the report.
"""

import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
BASE = "https://ml-final-projecct.saovisal.me"
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)


def app_flow(page):
    """Order from Brigade Grill, then capture the busy-evening prediction."""
    page.goto(BASE + "/restaurants", wait_until="networkidle")
    page.wait_for_timeout(1500)
    page.get_by_role("button", name="Brigade Grill").click()
    page.wait_for_timeout(800)

    page.get_by_text("Set delivery location").click()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(3000)
    for _ in range(3):
        page.get_by_role("button", name="Zoom out").click()
        page.wait_for_timeout(700)
    page.wait_for_timeout(2500)
    box = page.query_selector("canvas").bounding_box()
    page.mouse.click(box["x"] + box["width"] * 0.58, box["y"] + box["height"] * 0.50)
    page.get_by_text("Road distance").wait_for(timeout=40000)
    page.wait_for_timeout(3000)

    page.get_by_text("Confirm delivery location").click()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(6000)
    print("---- quiet scenario\n", page.inner_text("main")[:1500])

    # A busy evening: traffic jam, fog, two other orders on the trip.
    page.get_by_text("Jam", exact=True).click(force=True)
    page.locator("button", has_text="Sunny").first.click()
    page.wait_for_timeout(800)
    page.get_by_text("Fog", exact=True).last.click(force=True)
    page.wait_for_timeout(500)
    orders = page.get_by_text("Other orders on trip").locator("xpath=..")
    orders.get_by_text("2", exact=True).click(force=True)
    page.wait_for_timeout(5000)
    page.screenshot(path=str(OUT / "app-predict-busy.png"))
    print("shot app-predict-busy.png")
    print("---- busy scenario\n", page.inner_text("main")[:1500])


with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
    app_flow(page)
    browser.close()
