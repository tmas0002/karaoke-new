const { spawn } = require("child_process");
const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const fs = require("fs");
const path = require("path");
const os = require("os");
const QRCode = require("qrcode");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.json());
const crypto = require("crypto");
const ADMIN_PATH = "/" + (process.env.ADMIN_PATH || "admin-panel-example").replace(/^\/+/, "");
const ADMIN_VERIFY_PATH = ADMIN_PATH + "-verify";
const ADMIN_LOGOUT_PATH = "/api" + ADMIN_PATH + "-logout";
const JOIN_PREFIX = "/" + (process.env.JOIN_PATH || "join-room-example").replace(/^\/+/, "");
const JOIN_VERIFY_PATH = JOIN_PREFIX + "-verify";
let activeQrToken = crypto.randomBytes(16).toString("hex");
let activePin = String(Math.floor(1000 + Math.random() * 9000));
let activeQrExpires = Date.now() + 300000;
let validTokens = new Map([[activeQrToken, activeQrExpires]]);
let validSessions = new Set();
let pendingJoins = new Map();
let lastShownPin = null;
let lastShownPinExp = 0;

function rotateQrToken() {
  activeQrToken = crypto.randomBytes(16).toString("hex");
  activePin = String(Math.floor(1000 + Math.random() * 9000));
  activeQrExpires = Date.now() + 300000;
  validTokens.set(activeQrToken, activeQrExpires);
  for (const [k, exp] of validTokens.entries()) { if (Date.now() > exp) validTokens.delete(k); }
  wss.clients.forEach(c => { if (c.readyState === 1) c.send(JSON.stringify({ type: "QR_REFRESH", token: activeQrToken, expiresInSec: 300 })); });
}
setInterval(() => { if (Date.now() > activeQrExpires) rotateQrToken(); }, 10000);

function parseCookies(req) {
  const list = {};
  (req.headers.cookie || "").split(";").forEach(p => {
    const idx = p.indexOf("=");
    if (idx > 0) list[p.slice(0, idx).trim()] = decodeURIComponent(p.slice(idx + 1).trim());
  });
  return list;
}
function isWiiURequest(req) {
  const ua = String(req.headers["user-agent"] || "");
  return ua.includes("Nintendo WiiU") || req.headers["x-wiiu-client"] === "1";
}
function isAuthed(req) {
  if (isWiiURequest(req)) return true; const ip = String(req.ip || req.socket.remoteAddress || ""); if (ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1") return true;
  const ref = req.headers.referer || "";
  if (ref.includes("/tv") || ref.includes(ADMIN_PATH)) return true;
  const sid = parseCookies(req).karaoke_auth;
  return !!(sid && validSessions.has(sid));
}
function lockHtml(msg) {
  return `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#09090b;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:24px"><div style="max-width:380px;background:#1e293b;border:2px solid #ef4444;border-radius:16px;padding:24px"><div style="font-size:48px;margin-bottom:8px">🔒</div><h2 style="color:#f59e0b;margin:0 0 10px">アクセス制限中</h2><p style="color:#cbd5e1;font-size:14px;line-height:1.6">${msg}</p></div></body>`;
}

app.post("/api/auth/logout", (req, res) => {
  const sid = parseCookies(req).karaoke_auth;
  if (sid) validSessions.delete(sid);
  res.setHeader("Set-Cookie", [
    "karaoke_auth=; Path=/; HttpOnly; Max-Age=0",
    "karaoke_logged_out=1; Path=/; HttpOnly; Max-Age=300"
  ]);
  res.json({ ok: true });
});

function renderPinForm(jid, errText) {
  const errHtml = errText ? `<div style="background:#7f1d1d;border:1px solid #ef4444;color:#fecaca;font-size:12px;font-weight:bold;padding:8px;border-radius:8px;margin-bottom:10px">${errText}</div>` : "";
  return `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#09090b;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;padding:20px"><form method="POST" action="${JOIN_VERIFY_PATH}" style="width:100%;max-width:340px;background:#1e293b;border:2px solid #f59e0b;border-radius:16px;padding:22px;text-align:center"><div style="font-size:36px">🔑</div><h3 style="color:#fde047;margin:8px 0">入室PINコード入力</h3>${errHtml}<p style="font-size:13px;color:#cbd5e1;line-height:1.5">ただいまテレビ画面に表示された<br><b>4桁の暗証番号（60秒有効）</b>を入力してください</p><input type="hidden" name="jid" value="${jid}"><input name="pin" type="tel" maxlength="4" pattern="[0-9]{4}" required autofocus placeholder="0000" style="width:160px;font-size:28px;letter-spacing:8px;text-align:center;padding:10px;border-radius:10px;border:2px solid #38bdf8;background:#09090b;color:#fff;font-weight:900;margin:10px 0 16px"><br><button type="submit" style="width:100%;padding:12px;border-radius:10px;border:none;background:#0284c7;color:#fff;font-weight:900;font-size:15px;cursor:pointer">認証してリモコンを開く</button></form></body>`;
}
app.get(JOIN_PREFIX + "/:token", (req, res) => {
  const oldSid = parseCookies(req).karaoke_auth;
  if (oldSid) validSessions.delete(oldSid);
  const tk = String(req.params.token || "");
  const tkExp = validTokens.get(tk); if (!tk || !tkExp || Date.now() > tkExp) {
    return res.status(403).send(lockHtml("このワンタイムQRコードは既に使用されたか、有効期限が切れています。<br><b>テレビ画面の最新QRコード</b>を再度読み取ってください。"));
  }
  const showPin = String(Math.floor(1000 + Math.random() * 9000));
  const jid = crypto.randomBytes(12).toString("hex");
  pendingJoins.set(jid, { pin: showPin, exp: Date.now() + 60000, tries: 0 });
  lastShownPin = showPin; lastShownPinExp = Date.now() + 60000; wss.clients.forEach(c => { if (c.readyState === 1) c.send(JSON.stringify({ type: "SHOW_JOIN_PIN", pin: showPin, sec: 60 })); });
  res.send(renderPinForm(jid, ""));
});

app.get(JOIN_VERIFY_PATH, (req, res) => res.redirect("/"));
app.post(JOIN_VERIFY_PATH, express.urlencoded({ extended: false }), (req, res) => {
  const { jid, pin } = req.body || {};
  const rec = pendingJoins.get(jid);
  if (!rec || Date.now() > rec.exp) {
    pendingJoins.delete(jid);
    lastShownPin = null; lastShownPinExp = 0; wss.clients.forEach(c => { if (c.readyState === 1) c.send(JSON.stringify({ type: "HIDE_JOIN_PIN" })); });
    return res.status(403).send(lockHtml("有効期限（60秒）が切れました。<br>テレビ画面の最新QRコードからやり直してください。"));
  }
  if (String(pin || "").trim() !== rec.pin) {
    rec.tries = (rec.tries || 0) + 1;
    const rem = 3 - rec.tries;
    if (rem > 0) {
      return res.status(401).send(renderPinForm(jid, `⚠️ PINコードが違います（あと ${rem} 回試行できます）`));
    }
    pendingJoins.delete(jid);
    lastShownPin = null; lastShownPinExp = 0; wss.clients.forEach(c => { if (c.readyState === 1) c.send(JSON.stringify({ type: "HIDE_JOIN_PIN" })); });
    return res.status(403).send(lockHtml("PINコードを3回連続で間違えたためロックされました。<br>テレビ画面の最新QRコードからやり直してください。"));
  }
  pendingJoins.delete(jid);
  lastShownPin = null; lastShownPinExp = 0; wss.clients.forEach(c => { if (c.readyState === 1) c.send(JSON.stringify({ type: "HIDE_JOIN_PIN" })); });
  const sid = crypto.randomBytes(20).toString("hex");
  validSessions.add(sid);
  const isHttps = (req.headers["x-forwarded-proto"] === "https" || req.secure); res.setHeader("Set-Cookie", "karaoke_auth=" + sid + "; Path=/; HttpOnly; Max-Age=43200" + (isHttps ? "; SameSite=None; Secure" : "; SameSite=Lax"));
  res.redirect("/");
});

app.post("/api/auth/reset", (req, res) => {
  validSessions.clear(); validTokens.clear(); lastShownPin = null; lastShownPinExp = 0;
  pendingJoins.clear();
  rotateQrToken();
  wss.clients.forEach(c => {
    if (c._isPhoneClient && c.readyState === 1) {
      try { c.send(JSON.stringify({ type: "FORCE_LOGOUT" })); c.close(4003, "Logged out"); } catch (e) {}
    }
  });
  res.json({ ok: true });
});

app.use((req, res, next) => {
  if (req.path === "/" || req.path === "/index.html") {
    if (!isAuthed(req)) { if (parseCookies(req).karaoke_logged_out === "1") { res.setHeader("Set-Cookie", "karaoke_logged_out=; Path=/; HttpOnly; Max-Age=0"); return res.status(200).send(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#09090b;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:24px"><div style="max-width:380px;background:#1e293b;border:2px solid #38bdf8;border-radius:16px;padding:24px"><div style="font-size:48px;margin-bottom:8px">👋</div><h2 style="color:#7dd3fc;margin:0 0 10px">ログアウトしました</h2><p style="color:#cbd5e1;font-size:14px;line-height:1.6">ご利用ありがとうございました。<br>再入室するには、<b>テレビ画面に表示されている最新のワンタイムQRコード</b>を再度読み取ってください。</p></div></body>`); } return res.status(403).send(lockHtml("固定URLからの直接アクセスは制限されています。<br><b>テレビ画面のワンタイムQRコード</b>を読み取って入室してください。")); }
  }
  if (req.path.startsWith("/api/") && req.headers["x-wiiu-client"] !== "1" && !req.path.startsWith("/api/wiiu/") && !["/api/info", "/api/qr", "/api/auth/reset"].includes(req.path)) {
    if (!isAuthed(req)) return res.status(403).json({ error: "Unauthorized" });
  }
  next();
});
app.use(express.static(path.join(__dirname, "public")));
app.post("/api/time_update", (req, res) => {
  const cur = Math.max(0, Number((req.body && req.body.current) ?? 0) || 0);
  const dur = Math.max(0, Number((req.body && req.body.duration) ?? 0) || 0);
  try {
    const wiiuMod = require("./wiiu_tv_host");
    if (wiiuMod && wiiuMod.attachWiiUAudioRoute && wiiuMod.attachWiiUAudioRoute.handleMsg) {
      wiiuMod.attachWiiUAudioRoute.handleMsg({ type: "TIME_UPDATE", current: cur, duration: dur });
    }
  } catch (e) {}
  broadcast({ type: "TIME_UPDATE", current: cur, duration: dur });
  res.json({ ok: true });
});

app.post("/api/seek", (req, res) => {
  const t = Math.max(0, Number((req.body && req.body.time) ?? 0) || 0);
  console.log("[SEEK-API] time=" + t);
  const payload = { type: "CONTROL", cmd: "SEEK", time: t };
  try {
    const wiiuMod = require("./wiiu_tv_host");
    if (wiiuMod && wiiuMod.attachWiiUAudioRoute && wiiuMod.attachWiiUAudioRoute.handleMsg) {
      wiiuMod.attachWiiUAudioRoute.handleMsg(payload);
    }
  } catch (e) {}
  broadcast({ type: "CMD", cmd: "SEEK", time: t });
  broadcast({ type: "TIME_UPDATE", current: t, duration: (state.currentSong && state.currentSong.duration) || 0 });
  res.json({ ok: true, time: t });
});

app.get("/api/state", (req, res) => res.json(state));
try {
  const { attachWiiUAudioRoute } = require("./wiiu_tv_host");
  attachWiiUAudioRoute(app, wss, server, (req) => ({ url: (cachedQrUrl || getLocalUrl(req)) + JOIN_PREFIX + "/" + activeQrToken, token: activeQrToken, pin: (lastShownPin && Date.now() < lastShownPinExp) ? lastShownPin : "", isAdmin: false }));
} catch (e) { console.error("[WiiU-Hook] Skipped:", e.message); }
app.get("/tv", (req, res) => res.sendFile(path.join(__dirname, "public", "tv.html")));
let validAdminSessions = new Map(); let micTestMonitorActive = false; const ADMIN_SESSION_TTL_MS = 10 * 60 * 1000; setInterval(() => { const now = Date.now(); for (const [k, exp] of validAdminSessions.entries()) { if (now > exp) validAdminSessions.delete(k); } }, 60000);
let pendingAdminJoins = new Map();
function isAdminAuthed(req) {
  const aid = parseCookies(req).karaoke_admin;
  const exp = validAdminSessions.get(aid); if (!aid || !exp) return false; if (Date.now() > exp) { validAdminSessions.delete(aid); return false; } return true;
}
app.post(ADMIN_LOGOUT_PATH, (req, res) => {
  const aid = parseCookies(req).karaoke_admin;
  if (aid) validAdminSessions.delete(aid);
  res.setHeader("Set-Cookie", "karaoke_admin=; Path=/; HttpOnly; Max-Age=0");
  res.json({ ok: true });
});
app.get(ADMIN_VERIFY_PATH, (req, res) => res.redirect(ADMIN_PATH));
app.post(ADMIN_VERIFY_PATH, express.urlencoded({ extended: false }), (req, res) => {
  const { ajid, pin } = req.body || {};
  const rec = pendingAdminJoins.get(ajid);
  pendingAdminJoins.delete(ajid); lastShownPin = null; lastShownPinExp = 0; lastShownPinExp = 0;
  wss.clients.forEach(c => { if (c.readyState === 1) c.send(JSON.stringify({ type: "HIDE_JOIN_PIN" })); });
  if (!rec || Date.now() > rec.exp || String(pin || "").trim() !== rec.pin) {
    return res.status(403).send(lockHtml("管理者PINコードが正しくないか、有効期限（60秒）が切れました。<br>最初からやり直してください。"));
  }
  const aid = crypto.randomBytes(20).toString("hex");
  validAdminSessions.set(aid, Date.now() + ADMIN_SESSION_TTL_MS);
  const isHttps = (req.headers["x-forwarded-proto"] === "https" || req.secure);
  res.setHeader("Set-Cookie", "karaoke_admin=" + aid + "; Path=/; HttpOnly; Max-Age=43200" + (isHttps ? "; SameSite=None; Secure" : "; SameSite=Lax"));
  res.redirect(ADMIN_PATH);
});
app.get(ADMIN_PATH, (req, res) => {
  if (isAdminAuthed(req)) return res.sendFile(path.join(__dirname, "public", "admin.html"));
  const admPin = String(Math.floor(1000 + Math.random() * 9000));
  const ajid = crypto.randomBytes(12).toString("hex");
  pendingAdminJoins.set(ajid, { pin: admPin, exp: Date.now() + 60000 });
  lastShownPin = admPin; lastShownPinExp = Date.now() + 60000; wss.clients.forEach(c => { if (c.readyState === 1) c.send(JSON.stringify({ type: "SHOW_JOIN_PIN", pin: admPin, sec: 60, isAdmin: true })); });
  res.send(`<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#09090b;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;padding:20px"><form method="POST" action="${ADMIN_VERIFY_PATH}" style="width:100%;max-width:340px;background:#1e293b;border:2px solid #ef4444;border-radius:16px;padding:22px;text-align:center"><div style="font-size:36px">🛠️</div><h3 style="color:#fca5a5;margin:8px 0">管理画面 認証PIN入力</h3><p style="font-size:13px;color:#cbd5e1;line-height:1.5">ただいまテレビ画面に表示された<br><b>4桁の管理者PIN（60秒有効）</b>を入力してください</p><input type="hidden" name="ajid" value="${ajid}"><input name="pin" type="tel" maxlength="4" pattern="[0-9]{4}" required autofocus placeholder="0000" style="width:160px;font-size:28px;letter-spacing:8px;text-align:center;padding:10px;border-radius:10px;border:2px solid #ef4444;background:#09090b;color:#fff;font-weight:900;margin:10px 0 16px"><br><button type="submit" style="width:100%;padding:12px;border-radius:10px;border:none;background:#dc2626;color:#fff;font-weight:900;font-size:15px;cursor:pointer">認証して管理画面を開く</button></form></body>`);
});

const JF_URL = (process.env.JELLYFIN_SERVER_URL || "").replace(/\/+$/, "");
const JF_KEY = process.env.JELLYFIN_API_KEY || "";
const JF_USER = process.env.JELLYFIN_USERNAME || "";
let cachedUserId = null;

async function jfFetch(p, opts = {}) {
  const sep = p.includes("?") ? "&" : "?";
  const url = `${JF_URL}${p}${sep}api_key=${JF_KEY}`;
  return fetch(url, opts);
}

async function getUserId() {
  if (cachedUserId) return cachedUserId;
  const r = await jfFetch("/Users");
  const users = await r.json();
  const u = users.find(x => x.Name === JF_USER) || users[0];
  if (u) cachedUserId = u.Id;
  return cachedUserId;
}

function mapSong(it) {
  return {
    id: it.Id,
    title: it.Name || "無題",
    artist: (it.Artists && it.Artists.length ? it.Artists.join(", ") : it.AlbumArtist) || "不明なアーティスト",
    album: it.Album || "",
    duration: it.RunTimeTicks ? Math.round(it.RunTimeTicks / 10000000) : 0
  };
}

app.set("trust proxy", true);
function getLocalUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, "");
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0].trim();
  const host = (req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  if (host && !host.startsWith("localhost") && !host.startsWith("127.0.0.1")) {
    return `${proto}://${host}`;
  }
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === "IPv4" && !net.internal) return `http://${net.address}:${process.env.PORT || 7300}`;
    }
  }
  return `http://${host || "localhost:3000"}`;
}

app.get("/api/info", (req, res) => { if (Date.now() > activeQrExpires) rotateQrToken(); const base = getLocalUrl(req); cachedQrUrl = base; res.setHeader("Cache-Control", "no-store"); res.json({ url: base + JOIN_PREFIX + "/" + activeQrToken, baseUrl: base, token: activeQrToken, expiresInSec: Math.max(0, Math.round((activeQrExpires - Date.now()) / 1000)), activeJoinPin: (lastShownPin && Date.now() < lastShownPinExp) ? lastShownPin : null }); });
app.get("/api/qr", async (req, res) => {
  try {
    if (Date.now() > activeQrExpires) rotateQrToken(); const base = getLocalUrl(req); const tk = req.query.tk || activeQrToken; const u = base + JOIN_PREFIX + "/" + tk; res.setHeader("Cache-Control", "no-store");
    const buf = await QRCode.toBuffer(u, { width: 160, margin: 1 });
    res.type("image/png").send(buf);
  } catch (e) { res.status(500).send("QR Error"); }
});

app.get("/api/songs", async (req, res) => {
  try {
    const uid = await getUserId();
    const q = req.query.q || "";
    const qs = q ? `&SearchTerm=${encodeURIComponent(q)}` : "";
    const r = await jfFetch(`/Users/${uid}/Items?IncludeItemTypes=Audio&Recursive=true&Fields=MediaSources&Limit=150${qs}`);
    const data = await r.json();
    res.json({ items: (data.Items || []).map(mapSong) });
  } catch (e) { res.status(500).json({ items: [], error: e.message }); }
});

app.get("/api/playlists", async (req, res) => {
  try {
    const uid = await getUserId();
    const r = await jfFetch(`/Users/${uid}/Items?IncludeItemTypes=Playlist&Recursive=true`);
    const data = await r.json();
    res.json({ items: (data.Items || []).map(p => ({ id: p.Id, title: p.Name, count: p.ChildCount || 0 })) });
  } catch (e) { res.status(500).json({ items: [] }); }
});

app.get("/api/playlists/:id", async (req, res) => {
  try {
    const uid = await getUserId();
    const r = await jfFetch(`/Playlists/${req.params.id}/Items?UserId=${uid}`);
    const data = await r.json();
    res.json({ items: (data.Items || []).map(mapSong) });
  } catch (e) { res.status(500).json({ items: [] }); }
});

app.get("/api/lyrics/:id", async (req, res) => {
  try {
    const uid = await getUserId(); const ir = uid ? await jfFetch(`/Users/${uid}/Items/${req.params.id}`) : { ok: false };
    if (ir.ok) {
      const item = await ir.json();
      if (item && item.Path) {
        const posixPath = item.Path.replace(/^[A-Za-z]:[\\\/]Music/i, "/music").replace(/\\/g, "/");
        const baseNoExt = posixPath.replace(/\.[^.\/]+$/, "");
        const prefer = String(req.query.prefer || "auto").toLowerCase();
        const hasElrc = [".elrc", ".ELRC"].some(e => fs.existsSync(baseNoExt + e));
        const hasLrc = [".lrc", ".LRC"].some(e => fs.existsSync(baseNoExt + e));
        const exts = prefer === "lrc" ? [".lrc", ".LRC", ".elrc", ".ELRC"] : [".elrc", ".ELRC", ".lrc", ".LRC"];
        for (const ext of exts) {
          if (fs.existsSync(baseNoExt + ext)) {
            const raw = fs.readFileSync(baseNoExt + ext, "utf8").replace(/^\uFEFF/, "");
            return res.json({ raw, source: ext, hasElrc, hasLrc });
          }
        }
      }
    }
    const r = await jfFetch(`/Audio/${req.params.id}/Lyrics`);
    if (r.ok) {
      const data = await r.json();
      if (data && Array.isArray(data.Lyrics)) {
        const raw = data.Lyrics.map(l => {
          const sec = (l.Start || 0) / 10000000;
          const mm = String(Math.floor(sec / 60)).padStart(2, "0");
          const ss = (sec % 60).toFixed(2).padStart(5, "0");
          return `[${mm}:${ss}]${l.Text || ""}`;
        }).join("\n");
        return res.json({ raw });
      }
    }
  } catch (e) {}
  res.json({ raw: "" });
});

app.get("/api/stream/:id", async (req, res) => {
  try {
    const key = Math.max(-12, Math.min(12, Number(req.query.key) || 0));
    const seek = Math.max(0, Number(req.query.t) || 0); console.log("[STREAM]", req.params.id, "key=" + key, "t=" + seek);
    const url = `${JF_URL}/Audio/${req.params.id}/stream?static=true&api_key=${JF_KEY}`;
    if (key === 0 && seek === 0) {
      const up = await fetch(url, { headers: req.headers.range ? { Range: req.headers.range } : {} });
      res.status(up.status);
      up.headers.forEach((v, k) => { if (!["content-encoding", "transfer-encoding"].includes(k.toLowerCase())) res.setHeader(k, v); });
      return res.send(Buffer.from(await up.arrayBuffer()));
    }
    const ratio = Math.pow(2, key / 12);
    const inv = (1 / ratio).toFixed(6);
    const rate = Math.round(44100 * ratio);
    const af = (key === 0) ? "anull" : `aresample=44100,asetrate=${rate},aresample=44100,atempo=${inv}`;
    res.setHeader("Content-Type", "audio/mpeg");
    const args = ["-hide_banner", "-loglevel", "error"];
    if (seek > 0) args.push("-ss", String(seek));
    args.push("-i", url, "-af", af, "-b:a", "256k", "-f", "mp3", "pipe:1");
    const ff = spawn("ffmpeg", args);
    ff.stdout.pipe(res);
    req.on("close", () => { try { ff.kill("SIGKILL"); } catch (e) {} });
  } catch (e) { res.status(500).end(); }
});
let state = {
  currentSong: null,
  queue: [],
  volume: 80,
  keyShift: 0,
  scoringEnabled: true
};

function broadcast(obj) {
  const msg = JSON.stringify(obj);
  wss.clients.forEach(c => { if (c.readyState === WebSocket.OPEN) c.send(msg); });
}
function broadcastState() {
  broadcast({ type: "STATE", ...state });
}
function applySongOptions(song) {
  if (!song) {
    state.keyShift = 0;
    state.scoringEnabled = true;
    state.synthVocal = "auto";
    state.guideVisible = true;
    return;
  }
  state.keyShift = (typeof song.keyShift === "number") ? song.keyShift : 0;
  state.scoringEnabled = (typeof song.scoring === "boolean") ? song.scoring : true;
  state.synthVocal = (song.synthVocal === true) ? "vocaloid" : ((song.synthVocal === false || !song.synthVocal) ? "auto" : song.synthVocal);
  state.guideVisible = (typeof song.guideVisible === "boolean") ? song.guideVisible : true;
}

function playNext() {
  if (state.queue.length > 0) {
    state.currentSong = state.queue.shift();
    applySongOptions(state.currentSong);
  } else {
    state.currentSong = null;
    applySongOptions(null);
  }
  broadcastState();
}

app.post("/api/queue", (req, res) => {
  const { song, priority, reservedBy, scoring, keyMode, keyShift, synthVocal, guideVisible, lyricFormat } = req.body || {};
  if (!song || !song.id) return res.status(400).json({ error: "Invalid song" });
  const item = {
    uid: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    id: song.id,
    duration: Number(song.duration) || 0,
    title: song.title || "無題",
    artist: song.artist || "不明",
    reservedBy: reservedBy || "1P",
    scoring: (typeof scoring === "boolean") ? scoring : ((typeof song.scoring === "boolean") ? song.scoring : true),
    keyMode: keyMode || song.keyMode || "manual", keyShift: (typeof keyShift === "number") ? keyShift : ((typeof song.keyShift === "number") ? song.keyShift : 0),
    synthVocal: (synthVocal !== undefined) ? synthVocal : ((song.synthVocal !== undefined) ? song.synthVocal : "auto"),
    guideVisible: (typeof guideVisible === "boolean") ? guideVisible : ((typeof song.guideVisible === "boolean") ? song.guideVisible : true), lyricFormat: lyricFormat || song.lyricFormat || "auto"
  };
  if (!state.currentSong) {
    state.currentSong = item;
    applySongOptions(item);
  } else if (priority) {
    state.queue.unshift(item);
  } else {
    state.queue.push(item);
  }
  broadcastState();
  res.json({ ok: true });
});

app.delete("/api/queue/:uid", (req, res) => {
  state.queue = state.queue.filter(x => x.uid !== req.params.uid);
  broadcastState();
  res.json({ ok: true });
});

app.delete("/api/queue", (req, res) => {
  state.queue = [];
  broadcastState();
  res.json({ ok: true });
});

const DATA_DIR = path.join(__dirname, "data");
try { if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}
const SCORES_FILE = path.join(DATA_DIR, "scores.json");

function loadScoresData() {
  try {
    if (fs.existsSync(SCORES_FILE)) {
      const d = JSON.parse(fs.readFileSync(SCORES_FILE, "utf8"));
      if (d && Array.isArray(d.history)) return d;
    }
  } catch (e) {}
  return { history: [] };
}

function saveScoresData(d) {
  try { fs.writeFileSync(SCORES_FILE, JSON.stringify(d, null, 2), "utf8"); } catch (e) {}
}

function getTodayStr() {
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

app.get("/api/scores", (req, res) => {
  const db = loadScoresData();
  const today = getTodayStr();
  const songMap = {};
  const todayList = [];
  const playerAgg = {};

  db.history.forEach(item => {
    const sid = item.songId || item.title;
    if (!songMap[sid]) songMap[sid] = { songId: item.songId, title: item.title, artist: item.artist, top: [] };
    songMap[sid].top.push(item);

    if (item.date === today) {
      todayList.push(item);
      const pl = item.player || "1P";
      if (!playerAgg[pl]) playerAgg[pl] = { player: pl, count: 0, sum: 0, max: 0 };
      playerAgg[pl].count++;
      playerAgg[pl].sum += Number(item.score) || 0;
      if ((Number(item.score) || 0) > playerAgg[pl].max) playerAgg[pl].max = Number(item.score) || 0;
    }
  });

  Object.values(songMap).forEach(s => {
    s.top.sort((a, b) => b.score - a.score);
    s.top = s.top.slice(0, 3);
  });

  todayList.sort((a, b) => b.score - a.score);
  const todayPlayers = Object.values(playerAgg).map(p => ({
    player: p.player,
    count: p.count,
    avg: Math.round((p.sum / Math.max(1, p.count)) * 1000) / 1000,
    max: p.max
  })).sort((a, b) => b.max - a.max);

  res.json({
    songRankings: Object.values(songMap).sort((a, b) => (b.top[0]?.ts || 0) - (a.top[0]?.ts || 0)).slice(0, 50),
    todayTop: todayList.slice(0, 20),
    todayPlayers,
    recent: db.history.slice().reverse().slice(0, 50)
  });
});

app.post("/api/scores", (req, res) => {
  const { songId, title, artist, results } = req.body || {};
  if (!Array.isArray(results) || !results.length) return res.status(400).json({ error: "No results" });
  const db = loadScoresData();
  const today = getTodayStr();
  const sid = songId || title || "unknown";

  const prevSongBest = db.history.filter(x => (x.songId || x.title) === sid).reduce((m, x) => Math.max(m, Number(x.score) || 0), 0);
  const prevTodayBest = db.history.filter(x => x.date === today).reduce((m, x) => Math.max(m, Number(x.score) || 0), 0);

  let curSongBest = prevSongBest;
  let curTodayBest = prevTodayBest;
  const badges = {};

  results.forEach(r => {
    const sc = Math.round((Number(r.sc) || 0) * 1000) / 1000;
    const pl = String(r.p || "1P");
    const isAllTimeBest = sc > 0 && sc > curSongBest;
    const isTodayBest = sc > 0 && sc > curTodayBest;
    if (isAllTimeBest) curSongBest = sc;
    if (isTodayBest) curTodayBest = sc;
    badges[pl] = { isAllTimeBest, isTodayBest, prevSongBest };

    db.history.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      ts: Date.now(),
      date: today,
      songId: songId || "",
      title: title || "無題",
      artist: artist || "",
      player: pl,
      score: sc,
      detail: r.d || {}
    });
  });

  if (db.history.length > 1000) db.history = db.history.slice(-1000);
  saveScoresData(db);
  res.json({ ok: true, badges });
});

app.get("/api/scores/export", (req, res) => {
  if (!isAdminAuthed(req)) return res.status(403).json({ error: "Admin auth required" });
  const db = loadScoresData();
  res.setHeader("Content-Disposition", `attachment; filename="karaoke-scores-backup-${getTodayStr()}.json"`);
  res.json(db);
});

app.post("/api/scores/import", (req, res) => {
  if (!isAdminAuthed(req)) return res.status(403).json({ error: "Admin auth required" });
  const body = req.body || {};
  if (!Array.isArray(body.history)) return res.status(400).json({ error: "Invalid backup format" });
  saveScoresData({ history: body.history.slice(-1000) });
  res.json({ ok: true, count: Math.min(1000, body.history.length) });
});

app.delete("/api/scores", (req, res) => {
  if (!isAdminAuthed(req)) return res.status(403).json({ error: "Admin auth required" });
  const mode = String(req.query.mode || "today");
  const db = loadScoresData();
  if (mode === "all") {
    saveScoresData({ history: [] });
  } else {
    const today = getTodayStr();
    saveScoresData({ history: db.history.filter(x => x.date !== today) });
  }
  res.json({ ok: true });
});

app.post("/api/control", (req, res) => {
  const d = req.body || {};
  try {
    const wiiuMod = require("./wiiu_tv_host");
    if (wiiuMod && wiiuMod.attachWiiUAudioRoute && wiiuMod.attachWiiUAudioRoute.handleMsg) {
      wiiuMod.attachWiiUAudioRoute.handleMsg(d);
    }
  } catch (e) {}
  if (typeof d.volume === "number") state.volume = d.volume;
  if (typeof d.keyShift === "number") state.keyShift = d.keyShift;
  if (typeof d.scoring === "boolean") state.scoringEnabled = d.scoring;
  if (typeof d.guideVisible === "boolean") state.guideVisible = d.guideVisible;
  if (typeof d.micEnabled === "boolean") state.micEnabled = d.micEnabled;
  if (typeof d.micVolume === "number") state.micVolume = d.micVolume;
  if (d.cmd === "SET_SYNTH") {
    var v0 = (d.mode !== undefined ? d.mode : d.value);
    var nv = (v0 === true) ? "vocaloid" : ((v0 === false) ? "normal" : (v0 || "auto"));
    state.synthVocal = nv;
    if (state.currentSong) state.currentSong.synthVocal = nv;
  }
  if (typeof d.seek === "number") {
    broadcast({ type: "CMD", cmd: "SEEK", time: d.seek });
  }
  if (d.cmd) {
    broadcast({ type: "CMD", cmd: d.cmd, time: d.time, value: d.value });
  }
  broadcastState();
  res.json({ ok: true });
});

app.post("/api/next", (req, res) => {
  playNext();
  res.json({ ok: true });
});

function updateWiiUStatus() {
  let hasWiiU = false;
  wss.clients.forEach(c => { if (c.readyState === 1 && c._isWiiU) hasWiiU = true; });
  if (state.wiiuConnected !== hasWiiU) {
    state.wiiuConnected = hasWiiU;
    broadcastState();
  }
}
wss.on("connection", (ws, req) => {
  if (isWiiURequest(req)) { ws._isWiiU = true; updateWiiUStatus(); }
  ws.on("close", () => { if (ws._isWiiU) updateWiiUStatus(); }); try { ws.send(JSON.stringify({ type: "MIC_TEST_MONITOR", enabled: micTestMonitorActive })); } catch(e){}  const sid = parseCookies(req).karaoke_auth; if (sid) { if (validSessions.has(sid)) { ws._isPhoneClient = true; } }
  ws.send(JSON.stringify({ type: "STATE", ...state }));
  ws.on("message", (raw, isBinary) => { if (isBinary) { wss.clients.forEach(c => { if (c !== ws && c.readyState === 1) c.send(raw, { binary: true }); }); return; }
    try {
      const d = JSON.parse(raw);
      if (d.type === "AUDIO_STARTED") { if (attachWiiUAudioRoute.handleMsg) attachWiiUAudioRoute.handleMsg(d); broadcast(d); return; } if (d.type === "WIIU_HELLO") { ws._isWiiU = true; updateWiiUStatus(); return; } if (d.type === "PITCH" || d.type === "PITCH_UPDATE") {
        broadcast({ type: "PITCH_UPDATE", player: d.player, data: d });
      } else if (d.type === "CONTROL") { if (attachWiiUAudioRoute.handleMsg) attachWiiUAudioRoute.handleMsg(d);
        if (typeof d.volume === "number") state.volume = d.volume;
        if (typeof d.keyShift === "number") state.keyShift = d.keyShift;
        if (typeof d.scoring === "boolean") state.scoringEnabled = d.scoring; if (typeof d.guideVisible === "boolean") state.guideVisible = d.guideVisible; if (typeof d.micEnabled === "boolean") state.micEnabled = d.micEnabled; if (typeof d.micVolume === "number") state.micVolume = d.micVolume;
        if (d.cmd === "SET_SYNTH") { var v0 = (d.mode !== undefined ? d.mode : d.value); var nv = (v0 === true) ? "vocaloid" : ((v0 === false) ? "normal" : (v0 || "auto")); state.synthVocal = nv; if (state.currentSong) state.currentSong.synthVocal = nv; } if (d.cmd) { console.log("[WS-CMD]", d.cmd, d.time); broadcast({ type: "CMD", cmd: d.cmd, time: d.time, value: d.value }); }
        broadcastState();
      } else if (["UI_SYNC", "TIME_UPDATE", "PCM_AUDIO", "PCM_AUDIO", "RTC_REQ", "RTC_OFFER", "RTC_ANSWER", "RTC_ICE", "RTC_STOP", "ADM_REQ", "ADM_OFFER", "ADM_ANSWER", "ADM_ICE", "ADM_STOP", "MIC_TEST_MONITOR"].includes(d.type)) { if (d.type === "TIME_UPDATE" && attachWiiUAudioRoute.handleMsg) attachWiiUAudioRoute.handleMsg(d); if (d.type === "MIC_TEST_MONITOR") micTestMonitorActive = !!d.enabled;
        broadcast(d);
      }
    } catch (e) {}
  });
});

const PORT = process.env.PORT || 7300;
const dgram = require("dgram");
const udpSrv = dgram.createSocket("udp4");
udpSrv.on("message", (msg, rinfo) => {
  if (msg.toString() === "KARAOKE_DISCOVER") udpSrv.send(Buffer.from("KARAOKE_HERE"), rinfo.port, rinfo.address);
});
udpSrv.bind(Number(PORT) + 1);
server.listen(PORT, "0.0.0.0", () => {
  console.log(`OASYS Karaoke Pro running on port ${PORT}`);
});
