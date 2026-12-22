const fs = require("fs");
const puppeteer = require("puppeteer-core");
const jpeg = require("jpeg-js");

let tvRawBuf = null;
let padRawBuf = null;
let browserInst = null;
let tvPage = null;
let padPage = null;
let started = false;

function findBrowserExe() {
  const cands = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  for (const p of cands) { if (fs.existsSync(p)) return p; }
  return null;
}

async function startDualBrowser(port) {
  if (started) return;
  const exe = findBrowserExe();
  if (!exe) { console.warn("[WiiU-Browser] Edge/Chrome not found"); return; }
  started = true;
  try {
    browserInst = await puppeteer.launch({
      executablePath: exe,
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-gpu"]
    });
    tvPage = await browserInst.newPage();
    await tvPage.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    await tvPage.setUserAgent("Mozilla/5.0 (Nintendo WiiU) OASYS-TV");
    await tvPage.goto(`http://127.0.0.1:${port}/tv`, { waitUntil: "domcontentloaded", timeout: 15000 });

    padPage = await browserInst.newPage();
    await padPage.setViewport({ width: 854, height: 480, deviceScaleFactor: 1 });
    await padPage.setUserAgent("Mozilla/5.0 (Nintendo WiiU) OASYS-PAD");
    await padPage.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded", timeout: 15000 });

    setInterval(async () => {
      try {
        if (tvPage) {
          const jpg = await tvPage.screenshot({ type: "jpeg", quality: 65 });
          const raw = jpeg.decode(jpg, { useTArray: true, formatAsRGBA: true });
          if (raw && raw.data) tvRawBuf = Buffer.from(raw.data);
        }
      } catch (e) {}
    }, 120);

    setInterval(async () => {
      try {
        if (padPage) {
          const jpg = await padPage.screenshot({ type: "jpeg", quality: 70 });
          const raw = jpeg.decode(jpg, { useTArray: true, formatAsRGBA: true });
          if (raw && raw.data) padRawBuf = Buffer.from(raw.data);
        }
      } catch (e) {}
    }, 100);

    console.log("[WiiU-Browser] Dual embedded browser engine ready!");
  } catch (e) {
    console.error("[WiiU-Browser] Launch error:", e.message);
  }
}

function attachWiiURoutes(app, port) {
  app.get("/api/wiiu/frame", (req, res) => {
    startDualBrowser(port);
    const scr = req.query.scr === "tv" ? "tv" : "pad";
    const buf = scr === "tv" ? tvRawBuf : padRawBuf;
    if (!buf) return res.status(204).end();
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.send(buf);
  });

  app.post("/api/wiiu/input", async (req, res) => {
    try {
      if (!padPage) return res.json({ ok: false });
      const b = req.body || {};
      if (b.type === "tap") {
        await padPage.mouse.click(Number(b.x) || 0, Number(b.y) || 0);
      } else if (b.type === "scroll") {
        await padPage.mouse.move(Number(b.x) || 427, Number(b.y) || 240);
        await padPage.mouse.wheel({ deltaY: Number(b.dy) || 0 });
      } else if (b.type === "text" && typeof b.value === "string") {
        await padPage.evaluate((txt) => {
          const el = document.querySelector("input");
          if (el) { el.focus(); el.value = txt; el.dispatchEvent(new Event("input", { bubbles: true })); }
        }, b.value);
        await padPage.keyboard.press("Enter");
      }
      res.json({ ok: true });
    } catch (e) { res.json({ ok: false }); }
  });
}

module.exports = { attachWiiURoutes };
