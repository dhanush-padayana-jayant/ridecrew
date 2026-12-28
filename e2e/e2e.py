import subprocess, time, os, sys, struct, zlib
from playwright.sync_api import sync_playwright, expect

PORT = 3111
env = dict(os.environ, PORT=str(PORT), UPLOAD_DIR="/tmp/ride_e2e_uploads")
srv = subprocess.Popen(["node", "../server.js"], env=env, cwd=os.path.dirname(os.path.abspath(__file__)))
time.sleep(1)
BASE = f"http://127.0.0.1:{PORT}"
STUB = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "leaflet_stub.js")).read()

def png_bytes():
    def chunk(t, d): c = struct.pack(">I", len(d)) + t + d; return c + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    raw = b"".join(b"\x00" + bytes([255, 100, 0]) * 8 for _ in range(8))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")

def setup(ctx):
    def route(r):
        u = r.request.url
        if u.endswith("leaflet.js"): r.fulfill(body=STUB, content_type="text/javascript")
        elif "leaflet.css" in u: r.fulfill(body="", content_type="text/css")
        elif "nominatim" in u:
            r.fulfill(json=[{"display_name": "Nandi Hills, Karnataka, India", "lat": "13.37", "lon": "77.68"}],
                      headers={"Access-Control-Allow-Origin": "*"})
        else: r.continue_()
    ctx.route("**/*", route)

results = []
def check(name, cond):
    results.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        def new_ctx(lat, lng):
            c = b.new_context(bypass_csp=True, viewport={"width": 390, "height": 800}, geolocation={"latitude": lat, "longitude": lng},
                              permissions=["geolocation", "microphone"])
            setup(c); return c
        c1, c2 = new_ctx(12.97, 77.59), new_ctx(12.99, 77.62)
        a, r = c1.new_page(), c2.new_page()
        errs = []
        for pg in (a, r): pg.on("pageerror", lambda e: errs.append(str(e)))

        a.goto(BASE); a.fill("#name", "Asha"); a.fill("#rideName", "Sunday ride"); a.click("#createBtn")
        a.wait_for_selector("#ride:not(.hidden)")
        code = a.inner_text("#rideCode"); check("create ride gives a 6-char code", len(code) == 6)
        check("ride title shown", "Sunday ride" in a.inner_text("#rideTitle") or a.wait_for_function("document.getElementById('rideTitle').textContent.includes('Sunday')"))

        r.goto(f"{BASE}/r/{code}")
        check("invite link prefills code", r.input_value("#code") == code)
        r.fill("#name", "Ravi"); r.click("#joinBtn"); r.wait_for_selector("#ride:not(.hidden)")

        a.wait_for_function("document.querySelectorAll('#riderList li').length === 2")
        check("host sees both riders", "Ravi" in a.inner_text("#riderList"))
        r.wait_for_function("document.querySelectorAll('.stub-marker').length === 2")
        check("joiner sees 2 map markers", True)
        tags = r.eval_on_selector_all(".stub-marker .tag", "els => els.map(e => e.textContent)")
        check("markers carry rider names", sorted(tags) == ["Asha", "Ravi"])

        a.click("#destBtn"); a.fill("#destQuery", "nandi"); a.click("#destSearch")
        a.click("#destResults li >> nth=0")
        r.wait_for_function("document.getElementById('destLabel').textContent.includes('Nandi')")
        check("destination syncs to other rider", True)
        r.wait_for_function("document.getElementById('riderList').textContent.includes('to go')")
        check("distance to destination shown", "km" in r.inner_text("#riderList"))

        r.fill("#songInput", "Test song - Test artist"); r.click("#songBtn")
        a.wait_for_function("document.getElementById('riderList').textContent.includes('Test song')")
        check("now-playing syncs", True)

        r.click("button[data-tab=media]")
        r.set_input_files("#fileInput", files=[{"name": "ride.png", "mimeType": "image/png", "buffer": png_bytes()}])
        a.click("button[data-tab=media]")
        a.wait_for_function("document.querySelectorAll('#gallery .item').length === 1")
        check("uploaded photo appears for everyone", True)
        loaded = a.eval_on_selector("#gallery img", "i => new Promise(res => i.complete ? res(i.naturalWidth) : i.onload = () => res(i.naturalWidth))")
        check("photo downloads and decodes", loaded == 8)

        a.click("button[data-tab=call]"); r.click("button[data-tab=call]")
        a.click("#callBtn"); r.wait_for_function("document.getElementById('callBtn').textContent.includes('Join call')")
        check("other rider is told a call is running", True)
        r.click("#callBtn")
        a.wait_for_function("[...document.querySelectorAll('#callList li')].some(li => li.textContent.includes('Ravi') && li.textContent.includes('Connected'))", timeout=15000)
        r.wait_for_function("[...document.querySelectorAll('#callList li')].some(li => li.textContent.includes('Asha') && li.textContent.includes('Connected'))", timeout=15000)
        check("two riders connected by WebRTC voice", True)
        a.screenshot(path="/tmp/ride_call.png")
        a.click("button[data-tab=riders]")
        a.screenshot(path="/tmp/ride_riders.png")
        r.click("#callBtn")
        a.wait_for_function("document.querySelectorAll('#callList li').length === 1")
        check("leaving the call updates the roster", True)

        c2.close()
        a.wait_for_function("document.getElementById('riderList').textContent.includes('Offline')", timeout=10000)
        check("rider shows offline after disconnect", True)

        h = c1.new_page(); h.goto(BASE); h.screenshot(path="/tmp/ride_home.png")
        check("no uncaught page errors", not errs or print(errs))
        b.close()
finally:
    srv.terminate()

print(f"\n{sum(ok for _, ok in results)}/{len(results)} passed")
sys.exit(0 if all(ok for _, ok in results) else 1)
