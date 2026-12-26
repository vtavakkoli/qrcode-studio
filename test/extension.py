from playwright.sync_api import sync_playwright
from pathlib import Path
import tempfile, zipfile
import xml.etree.ElementTree as ET

with sync_playwright() as pl:
    ext = str(Path("dist/extension").resolve())
    ctx = pl.chromium.launch_persistent_context(
        tempfile.mkdtemp(),
        channel="chromium",
        ignore_default_args=["--disable-extensions"],
        headless=True,
        args=[
            "--no-sandbox",
            "--disable-extensions-except=" + ext,
            "--load-extension=" + ext,
        ],
    )
    workers = ctx.service_workers
    worker = (
        workers[0] if workers else ctx.wait_for_event("serviceworker", timeout=20000)
    )
    for url in [
        Path("index.html").resolve().as_uri(),
        worker.url.replace("open.js", "index.html"),
    ]:
        print(url)
        p = ctx.new_page()
        p.set_default_timeout(15000)
        p.on("pageerror", lambda e: print(e))
        p.goto(url)
        p.locator(".batch summary").click()
        for code, values in [
            ("qr", "Hello 世界\n\nhttps://example.org"),
            ("code128", "111\n\n222"),
        ]:
            if code == "code128":
                p.locator("[data-type=barcode]").click()
            p.locator("#batchText").fill(values)
            with p.expect_download() as dl:
                p.locator("#batchExport").click()
            with zipfile.ZipFile(dl.value.path()) as z:
                print(z.namelist())
                assert z.testzip() is None
                assert z.namelist() == [code + "-001.svg", code + "-003.svg"]
                assert len(set(z.read(f) for f in z.namelist())) == 2
                for f in z.namelist():
                    ET.fromstring(z.read(f))
        p.close()
    ctx.close()
