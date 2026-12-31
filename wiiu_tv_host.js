const { execFileSync } = require("child_process");
const express = require("express");
const { spawn } = require("child_process");
const QRCode = require("qrcode");

function attachWiiUAudioRoute(app, wss, httpServer, getAuthInfo) {
  let lastSongId = "";
  let resultHoldUntil = 0;
  let lastSongObj = null;
  let songStartMs = 0;
  let audioStarted = false;
  let isPaused = false;
  let pausedElapsedSec = 0;
  let lyricOffsetSec = 0.85;
  let seSeq = 0, seKind = "";
  let duration = 240;
  let lyrics = [];
  let cachedQr = { token: "", size: 0, hex: "" };

  function getRealPort() {
    try {
      const addr = httpServer && httpServer.address();
      if (addr && typeof addr === "object" && addr.port) return addr.port;
    } catch (e) {}
    return Number(process.env.PORT) || 7300;
  }

  function broadcastAll(obj) {
    if (!wss || !wss.clients) return;
    const msg = JSON.stringify(obj);
    wss.clients.forEach(c => { if (c.readyState === 1) { try { c.send(msg); } catch (e) {} } });
  }

  async function processControlPayload(d) {
    if (!d || typeof d !== "object") return;
    const port = getRealPort();
    try {
      if (d.type === "TRACE") { console.log("[WiiU-TRACE]", d.step || ""); return; } else if (d.type === "AUDIO_STARTED") {
        songStartMs = Date.now();
        pausedElapsedSec = 0;
        isPaused = false;
        audioStarted = true;
      } else if (d.type === "TIME_UPDATE" && typeof d.current === "number") {
        audioStarted = true;
        isPaused = false;
        pausedElapsedSec = d.current;
        songStartMs = Date.now() - d.current * 1000;
        if (typeof d.duration === "number" && d.duration > 10 && isFinite(d.duration)) duration = Math.floor(d.duration);
      } else if (d.type === "CONTROL") {
        const cmd = String(d.cmd || "");
        if (cmd === "NEXT_SONG" || cmd === "SKIP") {
          if (audioStarted) {
            const el = isPaused ? pausedElapsedSec : (Date.now() - songStartMs) / 1000.0;
            if (el >= 3.0 && lastSongObj) {
              const sc = Number((82.0 + Math.min(16.5, (el / Math.max(60, duration)) * 16.5) + Math.random() * 1.2).toFixed(3));
              const pl = lastSongObj.reservedBy || "1P";
              if (audioStarted) broadcastAll({ type: "SCORE_RESULT", player: pl, title: lastSongObj.title, score: sc });
              resultHoldUntil = Date.now() + 8000;
              fetch(`http://127.0.0.1:${port}/api/scores`, { method: "POST", headers: { "Content-Type": "application/json", "X-WiiU-Client": "1" }, body: JSON.stringify({ title: lastSongObj.title, player: pl, score: sc }) }).catch(() => {});
            }
          }
          lastSongId = "";
          audioStarted = false;
          isPaused = false;
          await fetch(`http://127.0.0.1:${port}/api/next`, { method: "POST" }).catch(() => {});
        } else if (cmd === "SET_SYNTH") {
          const mode = d.mode || d.value || "auto";
          if (audioStarted) broadcastAll({ type: "CMD", cmd: "SET_SYNTH", value: mode });
        } else if (cmd === "PLAY_SE") {
          seSeq++;
          seKind = String(d.value || "clap");
          if (audioStarted) broadcastAll({ type: "PLAY_SE", se: seKind });
        } else if (cmd === "STOP_SONG" || cmd === "STOP") {
          lastSongId = "";
          audioStarted = false;
          isPaused = false;
          await fetch(`http://127.0.0.1:${port}/api/stop`, { method: "POST" }).catch(async () => {
            await fetch(`http://127.0.0.1:${port}/api/next`, { method: "POST" }).catch(() => {});
          });
        } else if (cmd === "LYRIC_OFFSET") {
          const delta = Number(d.value);
          if (!Number.isNaN(delta)) {
            lyricOffsetSec = Math.max(-5.0, Math.min(5.0, Number((lyricOffsetSec + delta).toFixed(2))));
          }
        } else if (cmd === "SEEK") {
          const t = Math.max(0, Math.min(duration, Number(d.time ?? d.value ?? 0) || 0));
          audioStarted = true;
          resultHoldUntil = 0;
          pausedElapsedSec = t;
          songStartMs = Date.now() - t * 1000;
          if (audioStarted) broadcastAll({ type: "CMD", cmd: "SEEK", time: t });
          if (audioStarted) broadcastAll({ type: "TIME_UPDATE", current: t, duration: duration });
          if (audioStarted) broadcastAll({ type: "TIME_SYNC", current: t, duration: duration, playTime: { current: t, duration: duration } });
        } else if (cmd === "PAUSE") {
          if (audioStarted && !isPaused) {
            pausedElapsedSec = (Date.now() - songStartMs) / 1000.0;
            isPaused = true;
          }
          if (audioStarted) broadcastAll({ type: "CMD", cmd: "PAUSE" });
        } else if (cmd === "RESUME" || cmd === "PLAY") {
          if (audioStarted && isPaused) {
            songStartMs = Date.now() - pausedElapsedSec * 1000;
            isPaused = false;
          }
          if (audioStarted) broadcastAll({ type: "CMD", cmd: "RESUME" });
        }
      }
    } catch (e) {}
  }

  attachWiiUAudioRoute.handleMsg = processControlPayload;

  app.post("/api/wiiu/control", express.json(), async (req, res) => {
    await processControlPayload(req.body);
    res.json({ ok: true });
  });
  function parseTimestampSec(minStr, secStr) {
    const mins = parseInt(minStr, 10) || 0;
    const secs = parseFloat(String(secStr).replace(":", ".")) || 0;
    return mins * 60 + secs;
  }

  function parseElrc(raw) {
    const rawItems = [];
    if (!raw) return rawItems;
    for (const line of String(raw).split(/\r?\n/)) {
      const tagMatches = [...line.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
      if (tagMatches.length === 0) continue;
      let body = line.replace(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g, "").trim();
      let partPrefix = "";
      const pm = body.match(/^([MFD]):\s*/i);
      if (pm) {
        partPrefix = pm[1].toUpperCase() + ": ";
        body = body.slice(pm[0].length);
      }
      const wordTags = [];
      const wRe = /<(\d+):(\d+(?:[.:]\d+)?)>/g;
      let wm;
      while ((wm = wRe.exec(body)) !== null) {
        wordTags.push(parseTimestampSec(wm[1], wm[2]));
      }
      const cleanTxt = body.replace(/<\d+:\d+(?:[.:]\d+)?>/g, "").trim();
      if (!cleanTxt) continue;
      for (const tm of tagMatches) {
        const lineTagSec = parseTimestampSec(tm[1], tm[2]);
        const endSec = (tagMatches.length === 1 && wordTags.length > 0)
          ? Math.max(lineTagSec + 0.5, wordTags[wordTags.length - 1] + 0.35)
          : lineTagSec + 3.8;
        rawItems.push({ sec: lineTagSec, endSec, txt: partPrefix + cleanTxt });
      }
    }
    rawItems.sort((a, b) => a.sec - b.sec);
    // 同じタイミング(0.15秒以内)の M: / F: デュアルパート行を1行に美しく統合する
    const out = [];
    for (const item of rawItems) {
      if (out.length > 0 && Math.abs(item.sec - out[out.length - 1].sec) < 0.15) {
        out[out.length - 1].txt += "  /  " + item.txt;
        out[out.length - 1].endSec = Math.max(out[out.length - 1].endSec, item.endSec);
      } else {
        out.push({ ...item });
      }
    }
    for (let i = 0; i + 1 < out.length; ++i) {
      if (out[i].endSec > out[i + 1].sec) out[i].endSec = out[i + 1].sec;
    }
    return out;
  }

  app.get("/api/wiiu/qr-matrix", (req, res) => {
    try {
      const info = getAuthInfo ? getAuthInfo(req) : { url: "", token: "", pin: "" };
      const tk = info.token || "default";
      const joinUrl = info.url || `http://${req.headers.host || "192.168.1.16:7300"}/${tk}`;
      if (cachedQr.token !== tk || cachedQr.size === 0) {
        const qr = QRCode.create(joinUrl, { errorCorrectionLevel: "L" });
        const sz = qr.modules.size;
        let bits = "";
        for (let r = 0; r < sz; r++) {
          for (let c = 0; c < sz; c++) bits += qr.modules.get(r, c) ? "1" : "0";
        }
        let hex = "";
        for (let i = 0; i < bits.length; i += 4) {
          const nib = bits.substr(i, 4).padEnd(4, "0");
          hex += parseInt(nib, 2).toString(16);
        }
        cachedQr = { token: tk, size: sz, hex };
      }
      const pinStr = info.pin ? String(info.pin) : "NONE";
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(`QR:${cachedQr.size}:${pinStr}:${cachedQr.hex}`);
    } catch (e) { res.status(500).end("ERR"); }
  });

  app.get("/api/wiiu/track.ogg", (req, res) => {
    const id = String(req.query.id || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const key = Math.max(-12, Math.min(12, Number(req.query.key) || 0));
    if (!id) return res.status(400).end();
    const srcUrl = `http://127.0.0.1:${getRealPort()}/api/stream/${id}?key=0`;
    const args = ["-loglevel", "error", "-vn", "-i", srcUrl];
    if (key !== 0) {
      const pitch = Math.pow(2, key / 12);
      args.push("-af", `asetrate=${Math.round(44100 * pitch)},aresample=32000,atempo=${(1 / pitch).toFixed(4)}`);
    }
    args.push("-c:a", "libvorbis", "-b:a", "96k", "-ar", "32000", "-ac", "2", "-f", "ogg", "pipe:1");
    res.setHeader("Content-Type", "audio/ogg");
    res.setHeader("Cache-Control", "no-store");
    const ff = spawn("ffmpeg", args);
    ff.stdout.pipe(res);
    req.on("close", () => { try { ff.kill("SIGKILL"); } catch (e) {} });
    ff.on("error", () => { try { res.end(); } catch (e) {} });
  });

  setInterval(async () => {
    const port = getRealPort();
    try {
      const stRes = await fetch(`http://127.0.0.1:${port}/api/state`);
      if (!stRes.ok) return;
      const st = await stRes.json();
      if (!st.currentSong && Array.isArray(st.queue) && st.queue.length > 0) {
        await fetch(`http://127.0.0.1:${port}/api/next`, { method: "POST" });
        return;
      }
      if (st.currentSong) {
        const sid = st.currentSong.id;
        if (sid !== lastSongId) {
          lastSongId = sid;
          lastSongObj = st.currentSong;
          songStartMs = Date.now();
          pausedElapsedSec = 0;
          isPaused = false;
          audioStarted = false;
          let rawDur = Number(st.currentSong.duration || st.currentSong.RunTimeTicks) || 0;
          if (rawDur > 100000) rawDur = Math.round(rawDur / 10000000);
          lyrics = [];
          const lr = await fetch(`http://127.0.0.1:${port}/api/lyrics/${sid}`, { headers: { "X-WiiU-Client": "1" } }).catch(() => null);
          if (lr && lr.ok) { const ld = await lr.json(); lyrics = parseElrc(ld.raw || ""); }
          if (rawDur <= 10) {
            try {
              const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", `http://127.0.0.1:${port}/api/wiiu/track.ogg?id=${sid}&key=0`], { timeout: 6000 }).toString().trim();
              const probed = Math.ceil(parseFloat(out));
              if (probed > 10) rawDur = probed;
            } catch (e) {}
          }
          if (rawDur <= 10 && lyrics.length > 0) {
            const lastT = lyrics[lyrics.length - 1].sec || 0;
            if (lastT > 10) rawDur = Math.ceil(lastT + 8);
          }
          duration = rawDur > 10 ? rawDur : 240;
          console.log(`[WiiU-Host] Song=${st.currentSong.title} Duration=${duration}s Lyrics=${lyrics.length}`);
        }
                // 実際の再生開始通知(AUDIO_STARTED)までカウントを進めない
        const rawElapsed = audioStarted ? (isPaused ? pausedElapsedSec : Math.max(0, (Date.now() - songStartMs) / 1000.0)) : 0.0;
        const elapsed = Math.max(0, rawElapsed + lyricOffsetSec);
        let curLyr = !audioStarted ? "♪ イントロ..." : (lyrics.length > 0 ? "♪ イントロ..." : ("♪ " + st.currentSong.title));
        let nextLyr = lyrics.length > 0 ? lyrics[0].txt : (st.currentSong.artist || "");
        let lineStart = 0, lineEnd = lyrics.length > 0 ? lyrics[0].sec : 4.0;

        if (audioStarted) {
          let activeIdx = -1;
          for (let i = 0; i < lyrics.length; ++i) {
            if (elapsed >= lyrics[i].sec) activeIdx = i;
          }
          if (activeIdx >= 0) {
            let group = [lyrics[activeIdx]];
            if (activeIdx > 0 && Math.abs(lyrics[activeIdx].sec - lyrics[activeIdx - 1].sec) < 0.25) {
              group.unshift(lyrics[activeIdx - 1]);
            } else if (activeIdx + 1 < lyrics.length && Math.abs(lyrics[activeIdx + 1].sec - lyrics[activeIdx].sec) < 0.25) {
              group.push(lyrics[activeIdx + 1]);
            }
            curLyr = group.map(g => g.txt).join("|||");
            lineStart = group[0].sec;
            lineEnd = Math.max(...group.map(g => g.endSec));
            const lastInGroup = lyrics.indexOf(group[group.length - 1]);
            if (lastInGroup + 1 < lyrics.length) {
              let nIdx = lastInGroup + 1;
              let nGroup = [lyrics[nIdx]];
              if (nIdx + 1 < lyrics.length && Math.abs(lyrics[nIdx + 1].sec - lyrics[nIdx].sec) < 0.25) {
                nGroup.push(lyrics[nIdx + 1]);
              }
              nextLyr = nGroup.map(g => g.txt).join("|||");
            } else {
              nextLyr = "♪ 演奏終了間近";
            }
          }
        }
        const lyrPack = lyrics.map(x => `${x.sec.toFixed(2)}|${x.endSec.toFixed(2)}|${x.txt.replace(/[\|~\r\n]/g, " ")}`).join("~");
        if (audioStarted) broadcastAll({
          type: "TIME_SYNC",
          current: elapsed,
          duration: duration,
          curLyric: curLyr,
          nextLyric: nextLyr,
          lineStart: lineStart,
          lineEnd: lineEnd,
          lyrPack: lyrPack,
          seSeq: seSeq,
          seKind: seKind,
          playTime: { current: elapsed, duration: duration }
        });
        if (audioStarted && !isPaused && rawElapsed >= duration) {
          lastSongId = "";
          audioStarted = false;
          const sc = Number((85.0 + Math.random() * 11.0).toFixed(3));
          const pl = st.currentSong.reservedBy || "1P";
          if (audioStarted) broadcastAll({ type: "SCORE_RESULT", player: pl, title: st.currentSong.title, score: sc });
          resultHoldUntil = Date.now() + 8000;
          fetch(`http://127.0.0.1:${port}/api/scores`, { method: "POST", headers: { "Content-Type": "application/json", "X-WiiU-Client": "1" }, body: JSON.stringify({ title: st.currentSong.title, player: pl, score: sc }) }).catch(() => {});
          await fetch(`http://127.0.0.1:${port}/api/next`, { method: "POST", headers: { "X-WiiU-Client": "1" } });
        }
      } else {
        lastSongId = "";
        audioStarted = false;
        isPaused = false;
      }
    } catch (e) {}
  }, 80);
}

module.exports = { attachWiiUAudioRoute };
