"""Public homepage and analysis navigation smoke; no exchange requests/orders."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse
import os
import shutil
from playwright.sync_api import sync_playwright

DOCS = Path(__file__).resolve().parents[1] / "docs"
class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(DOCS)))
Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"

def within(page):
    return page.evaluate("document.documentElement.scrollWidth <= innerWidth")

def block_external(route):
    if urlparse(route.request.url).netloc == urlparse(origin).netloc:
        route.continue_()
    else:
        route.abort()

try:
    with sync_playwright() as pw:
        chrome = os.environ.get("CHROME_BIN") or shutil.which("google-chrome") or shutil.which("chromium")
        opts = {"headless": True, "args": ["--no-sandbox"]}
        if chrome:
            opts["executable_path"] = chrome
        browser = pw.chromium.launch(**opts)
        errors = []
        desktop = browser.new_page(viewport={"width": 1440, "height": 900})
        desktop.route("**/*", block_external)
        desktop.on("pageerror", lambda error: errors.append(str(error)))
        desktop.goto(origin + "/", wait_until="domcontentloaded")
        assert desktop.locator("h1").inner_text() == "Твой торговый бот."
        assert desktop.locator(".arm-group").count() == 8
        assert desktop.locator(".station.active").count() == 1
        original = desktop.locator("#robot").get_attribute("transform")
        desktop.wait_for_timeout(650)
        assert desktop.locator("#robot").get_attribute("transform") != original
        desktop.locator("#pause").click()
        assert desktop.locator("#pause").get_attribute("aria-pressed") == "true"
        paused = desktop.locator("#robot").get_attribute("transform")
        desktop.wait_for_timeout(350)
        assert desktop.locator("#robot").get_attribute("transform") == paused
        desktop.locator("#pause").click()
        desktop.wait_for_timeout(5000)
        assert desktop.locator("#phase-label").inner_text() == "Проверка сигналов"
        assert desktop.locator(".station.active").count() == 1
        assert within(desktop)
        desktop.locator(".analysis-button").click()
        assert desktop.url.endswith("/analysis.html")
        assert desktop.locator("h1").inner_text() == "ИИ-анализ"
        assert desktop.locator("#prices").count() == 1
        assert desktop.locator('a[href="t13-long.html"]').count() == 1
        assert not desktop.locator('a[href="t13-long.html"]').is_visible()
        desktop.locator("summary").first.click()
        assert desktop.locator('a[href="t13-long.html"]').is_visible()
        assert desktop.locator('a[href="arena.html?view=octo"]').is_visible()
        assert not errors, errors
        mobile = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, reduced_motion="reduce")
        mobile.route("**/*", block_external)
        mobile.goto(origin + "/", wait_until="domcontentloaded")
        assert mobile.locator("#pause").get_attribute("aria-pressed") == "true"
        assert within(mobile)
        assert mobile.locator(".analysis-button").is_visible()
        mobile.locator(".analysis-button").click()
        assert mobile.locator("h1").inner_text() == "ИИ-анализ"
        assert within(mobile)
        browser.close()
finally:
    server.shutdown()
print("UI_SMOKE_OK desktop/mobile animation, pause, reduced motion, navigation")
