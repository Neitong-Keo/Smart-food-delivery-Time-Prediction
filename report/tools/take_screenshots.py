"""Take the report's screenshot of the demo page.

    python tools/take_screenshots.py src/media [http://localhost:3600]

Needs `pip install playwright` and Microsoft Edge (no browser download), and the
site running with the trained models. It opens a masala dosa from Brigade Dosa
House at the default address, waits for the road route and the estimate, and
captures the page. It prints the page's text so the picture can be checked.
"""

import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
OUT = Path(sys.argv[1])
BASE = sys.argv[2].rstrip("/") if len(sys.argv) > 2 else "http://localhost:3600"
OUT.mkdir(parents=True, exist_ok=True)

# The site keeps the chosen dish and order time here. A missing address uses the default one.
DRAFT = {
    "restaurantId": "restaurant_001",
    "dishId": "masala-dosa",
    "orderPlacedAt": "2026-12-12T20:59:00+05:30",
}

with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=2)
    page.add_init_script(f"sessionStorage.setItem('smart-delivery-draft-v5', {json.dumps(json.dumps(DRAFT))})")
    page.goto(BASE + "/predict", wait_until="domcontentloaded")
    page.locator(".result-time").wait_for(timeout=40000)
    # Hide the developer badge that `npm run dev` adds.
    page.add_style_tag(content="nextjs-portal { display: none; }")
    # Let the map tiles and the route line finish drawing.
    page.wait_for_timeout(6000)
    page.screenshot(path=str(OUT / "app-predict.png"))
    print(page.inner_text("main"))
    browser.close()
