(function () {
  var css = [
    "@keyframes k-gold-pulse { 0%,100% { box-shadow: 0 0 18px rgba(245,158,11,0.5); } 50% { box-shadow: 0 0 34px rgba(251,191,36,0.95); } }",
    "@keyframes k-tech-float { 0% { transform: translateY(0px); opacity: 1; } 100% { transform: translateY(-28px); opacity: 0; } }",
    "/* 全体UIをJOYSOUND・業務用カラオケ風ダーク＆ゴールドに統一 */",
    "body { background: radial-gradient(circle at top, #1e1b4b 0%, #09090b 65%, #000000 100%) !important; color: #f8fafc !important; font-family: 'Hiragino Kaku Gothic ProN', 'Yu Gothic', 'Meiryo', sans-serif !important; }",
    "body:not(.k-tv-mode) main, body:not(.k-tv-mode) section, body:not(.k-tv-mode) header { background-color: rgba(15, 23, 42, 0.85) !important; border-color: #b45309 !important; }",
    "body:not(.k-tv-mode) input { background: #09090b !important; color: #fde047 !important; border: 2px solid #d97706 !important; border-radius: 10px !important; }",
    "body:not(.k-tv-mode) button:not(.k-own) { border-radius: 10px !important; border: 1px solid #d97706 !important; }",
    ".k-gold-frame { background: linear-gradient(165deg, rgba(24,24,27,0.96) 0%, rgba(9,9,11,0.98) 100%); border: 2px solid #d97706; box-shadow: 0 8px 28px rgba(0,0,0,0.9); }",
    ".k-gold-text { color: #fde047; text-shadow: 0 0 8px rgba(245,158,11,0.7); font-weight: 900; }",
    "body.k-tv-mode p, body.k-tv-mode span, body.k-tv-mode div { text-shadow: 2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 0 4px 10px rgba(0,0,0,0.95); }",
    ".k-no-shadow, .k-no-shadow * { text-shadow: none !important; }",
    ".k-remocon-btn { background: linear-gradient(180deg, #27272a 0%, #18181b 100%); border: 1px solid #52525b; color: #f4f4f5; border-radius: 8px; font-weight: bold; cursor: pointer; padding: 6px 4px; font-size: 11px; text-align: center; }"
  ].join("\n");

  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  function autoCorrelate(buf, sampleRate) {
    var SIZE = buf.length;
    var rms = 0;
    for (var i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / SIZE);
    if (rms < 0.014) return { freq: -1, rms: rms };

    var r1 = 0, r2 = SIZE - 1, thres = 0.2;
    for (var i = 0; i < SIZE / 2; i++) { if (Math.abs(buf[i]) < thres) { r1 = i; break; } }
    for (var i = 1; i < SIZE / 2; i++) { if (Math.abs(buf[SIZE - i]) < thres) { r2 = SIZE - i; break; } }
    buf = buf.slice(r1, r2);
    SIZE = buf.length;

    var c = new Array(SIZE).fill(0);
    for (var i = 0; i < SIZE; i++) {
      for (var j = 0; j < SIZE - i; j++) c[i] = c[i] + buf[j] * buf[j + i];
    }
    var d = 0;
    while (c[d] > c[d + 1]) d++;
    var maxval = -1, maxpos = -1;
    for (var i = d; i < SIZE; i++) {
      if (c[i] > maxval) { maxval = c[i]; maxpos = i; }
    }
    if (maxpos <= 0 || maxpos >= SIZE - 1) return { freq: sampleRate / maxpos, rms: rms };
    var x1 = c[maxpos - 1], x2 = c[maxpos], x3 = c[maxpos + 1];
    var a = (x1 + x3 - 2 * x2) / 2;
    var b = (x3 - x1) / 2;
    var T0 = a ? maxpos - b / (2 * a) : maxpos;
    return { freq: sampleRate / T0, rms: rms };
  }

  function extractMusicMelodyFreq(analyser, sampleRate) {
    var fftSize = analyser.fftSize;
    var binCount = analyser.frequencyBinCount;
    var freqData = new Float32Array(binCount);
    analyser.getFloatFrequencyData(freqData);

    var mag = new Float32Array(binCount);
    var maxMag = 0;
    for (var i = 0; i < binCount; i++) {
      var db = freqData[i];
      var val = db > -75 ? Math.pow(10, db / 20) : 0;
      mag[i] = val;
      if (val > maxMag) maxMag = val;
    }
    if (maxMag < 0.002) return -1;

    var hzPerBin = sampleRate / fftSize;
    var minBin = Math.max(1, Math.floor(120 / hzPerBin));
    var maxBin = Math.min(Math.floor(binCount / 3), Math.ceil(1050 / hzPerBin));

    var bestBin = -1, bestScore = 0;
    for (var k = minBin; k <= maxBin; k++) {
      var h1 = mag[k];
      var h2 = mag[k * 2] || 0;
      var h3 = mag[k * 3] || 0;
      var hps = h1 * (h2 + 0.0005) * (h3 + 0.0005);
      if (hps > bestScore) { bestScore = hps; bestBin = k; }
    }
    if (bestBin <= 0 || bestScore <= 0) return -1;
    var y1 = mag[bestBin - 1] || 0, y2 = mag[bestBin], y3 = mag[bestBin + 1] || 0;
    var denom = 2 * (2 * y2 - y1 - y3);
    var delta = denom !== 0 ? (y3 - y1) / denom : 0;
    return (bestBin + delta) * hzPerBin;
  }

  function freqToMidi(freq) {
    if (freq <= 0) return null;
    return 69 + 12 * Math.log2(freq / 440);
  }

  var NOTE_NAMES = ["ド(C)", "ド#(C#)", "レ(D)", "レ#(D#)", "ミ(E)", "ファ(F)", "ファ#(F#)", "ソ(G)", "ソ#(G#)", "ラ(A)", "ラ#(A#)", "シ(B)"];
  function midiToNoteName(midi) {
    if (midi === null) return "--";
    var rounded = Math.round(midi);
    var octave = Math.floor(rounded / 12) - 1;
    var name = NOTE_NAMES[((rounded % 12) + 12) % 12];
    return name + octave;
  }

  function signedPitchDiff(refMidi, userMidi) {
    var diff = (userMidi - refMidi) % 12;
    if (diff > 6) diff -= 12;
    if (diff < -6) diff += 12;
    return diff;
  }

  var PLAYER_COLORS = { "1P": "#38bdf8", "2P": "#fb7185", "3P": "#4ade80", "4P": "#facc15" };
  var SLOTS = ["1P", "2P", "3P", "4P"];
  var isTV = window.location.pathname.indexOf("/tv") === 0;

  function boot() {
    if (!document.body) { setTimeout(boot, 100); return; }
    if (document.getElementById("k-addon-root")) return;
    var root = document.createElement("div");
    root.id = "k-addon-root";
    document.body.appendChild(root);

    // ==========================================
    // 1. スマホ（キョクナビ）側 UI
    // ==========================================
    if (!isTV) {
      var currentPlayer = localStorage.getItem("karaoke_player_slot") || "1P";
      var currentKeyShift = 0;
      document.body.style.paddingBottom = "130px";

      // 上部キョクナビ風ヘッダーバー
      var topBar = document.createElement("div");
      topBar.className = "k-gold-frame k-no-shadow";
      Object.assign(topBar.style, {
        position: "sticky", top: "0", zIndex: "9997",
        padding: "8px 14px", borderTop: "none", borderLeft: "none", borderRight: "none",
        display: "flex", justifyContent: "space-between", alignItems: "center"
      });
      topBar.innerHTML = '<span class="k-gold-text" style="font-size:14px;letter-spacing:1px;">★ KYOKUNAVI REMOTE</span><span style="font-size:11px;color:#38bdf8;font-weight:bold;">分析採点AI 連動中</span>';
      document.body.insertBefore(topBar, document.body.firstChild);

      // 下部リモコンドック
      var dock = document.createElement("div");
      dock.className = "k-gold-frame k-no-shadow";
      Object.assign(dock.style, {
        position: "fixed", bottom: "0", left: "0", right: "0", zIndex: "9998",
        borderRadius: "16px 16px 0 0", borderBottom: "none", borderLeft: "none", borderRight: "none",
        padding: "8px 10px 10px 10px", display: "flex", flexDirection: "column", gap: "7px"
      });

      dock.innerHTML = [
        '<div style="display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr 1fr;gap:5px;align-items:center;">',
        '  <div style="background:#09090b;border:1px solid #44403c;border-radius:8px;padding:3px 4px;display:flex;align-items:center;justify-content:space-between;">',
        '    <button id="kn-key-down" class="k-own" style="background:#27272a;border:none;color:#38bdf8;font-weight:900;border-radius:5px;width:26px;height:28px;cursor:pointer;font-size:14px;">♭</button>',
        '    <div style="text-align:center;line-height:1.1;"><div style="font-size:9px;color:#a8a29e;">キー</div><div id="kn-key-val" style="font-size:13px;font-weight:900;color:#fde047;">±0</div></div>',
        '    <button id="kn-key-up" class="k-own" style="background:#27272a;border:none;color:#fb7185;font-weight:900;border-radius:5px;width:26px;height:28px;cursor:pointer;font-size:14px;">♯</button>',
        '  </div>',
        '  <button id="kn-key-reset" class="k-remocon-btn k-own">♮<br>原曲キー</button>',
        '  <button id="kn-restart" class="k-remocon-btn k-own">⏮<br>歌い直し</button>',
        '  <button id="kn-pause" class="k-remocon-btn k-own">⏯<br>一時停止</button>',
        '  <button id="kn-stop" class="k-remocon-btn k-own" style="border-color:#991b1b;color:#fca5a5;">⏹<br>演奏中止</button>',
        '</div>',
        '<div style="display:flex;gap:6px;align-items:center;">',
        '  <button id="kn-slot-badge" class="k-own" style="padding:10px 12px;border-radius:10px;border:2px solid #38bdf8;background:#09090b;color:#38bdf8;font-weight:900;font-size:13px;cursor:pointer;min-width:52px;">1P</button>',
        '  <button id="kn-test-btn" class="k-own" style="padding:10px 12px;border-radius:10px;border:1px solid #d97706;background:#1c1917;color:#fde047;font-weight:bold;font-size:13px;cursor:pointer;white-space:nowrap;">🎛️ マイクテスト</button>',
        '  <button id="kn-mic-btn" class="k-own" style="flex:1;padding:10px 14px;border-radius:10px;border:1px solid #fca5a5;background:linear-gradient(180deg,#dc2626,#991b1b);color:#fff;font-weight:900;font-size:14px;cursor:pointer;">🎤 1P 歌唱開始</button>',
        '</div>'
      ].join("");
      document.body.appendChild(dock);

      var panel = document.createElement("div");
      panel.className = "k-gold-frame k-no-shadow";
      Object.assign(panel.style, {
        position: "fixed", bottom: "118px", right: "12px", left: "12px", maxWidth: "340px", marginLeft: "auto",
        zIndex: "9999", color: "#fff", padding: "16px", borderRadius: "14px", display: "none"
      });
      var slotBtns = SLOTS.map(function (p) {
        return '<button data-p="' + p + '" class="mt-slot-btn k-own" style="padding:7px 0;border-radius:8px;border:1px solid #57534e;background:#1c1917;color:#fff;font-weight:900;cursor:pointer;">' + p + '</button>';
      }).join("");

      panel.innerHTML = [
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #44403c;padding-bottom:6px;">',
