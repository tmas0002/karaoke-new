(function(){var rSt=document.createElement("style");rSt.textContent="ruby.k-ruby{display:ruby;ruby-align:center;ruby-position:over;vertical-align:baseline;margin:0 1px;} ruby.k-ruby rt{display:ruby-text;font-size:0.46em;font-weight:900;line-height:1.05;letter-spacing:0.02em;text-align:center;white-space:nowrap;}";document.head.appendChild(rSt);
function el(t,css,txt,p){var d=document.createElement(t);if(css)d.style.cssText=css;if(txt!=null)d.textContent=txt;if(p)p.appendChild(d);return d;}
var stTv=document.createElement("style");
stTv.textContent="*{box-sizing:border-box;} body{margin:0;background:#09090b;color:#fff;height:100vh;overflow:hidden;font-family:'Hiragino Kaku Gothic ProN','Meiryo',sans-serif;} .k-line{font-weight:900;letter-spacing:0.04em;line-height:1.4;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.95));} .k-wipe-span{display:inline-block;white-space:pre;transition:color 0.08s linear;}";
document.head.appendChild(stTv);

var root=document.getElementById("tv")||el("div",null,null,document.body);root.id="tv";
root.style.cssText="position:fixed;inset:0;overflow:hidden;display:grid;grid-template-columns:116px 1fr 134px;gap:12px;padding:12px;background:linear-gradient(135deg,#0f172a 0%,#1e1b4b 50%,#09090b 100%);";
var audio=document.getElementById("audio")||document.body.appendChild(document.createElement("audio"));
var _tvAudioUnlocked=false;
var tvActx=null;
function ensureTvActx(){
  try{
    var AC=window.AudioContext||window.webkitAudioContext;
    if(AC&&(!window._sharedTvActx||window._sharedTvActx.state==="closed")){
      window._sharedTvActx=new AC();
    }
    tvActx=window._sharedTvActx||null;
    if(tvActx&&tvActx.state==="suspended"){tvActx.resume().catch(function(){});}
    unlockTvMicAudios();
  }catch(e){}
}
function unlockTvMicAudios(){
  if(!_tvAudioUnlocked){
    try{
      if(tvActx){var b=tvActx.createBuffer(1,1,22050);var s=tvActx.createBufferSource();s.buffer=b;s.connect(tvActx.destination);s.start(0);if(tvActx.state==="suspended")tvActx.resume().catch(function(){});}
      _tvAudioUnlocked=true;
    }catch(e){}
  }
  Object.keys(tvAudios).forEach(function(p){
    var a=tvAudios[p];
    if(a){a.muted=!tvMicOn;a.volume=Math.min(1,tvMicVol);a.play().catch(function(){});}
  });
}
["pointerdown","touchstart","click"].forEach(function(ev){
  document.addEventListener(ev,unlockTvMicAudios,{passive:true});
});
var tvMicOn=false,tvMicVol=0.85,tvPeers={},tvAudios={},tvIceQ={};
var tvPcmCtx=null,tvPcmNode=null,tvPcmRings={},tvPcmPrimed={};
function initTvPcmNode(){
  if(tvPcmNode)return;
  var AC=window.AudioContext||window.webkitAudioContext;
  if(!tvPcmCtx||tvPcmCtx.state==="closed")tvPcmCtx=new AC();
  tvPcmNode=tvPcmCtx.createScriptProcessor(4096,1,1);
  tvPcmNode.onaudioprocess=function(ev){
    var out=ev.outputBuffer.getChannelData(0);
    out.fill(0);
    if(!tvMicOn)return;
    var ratio=(tvPcmCtx.sampleRate||48000)/16000,vol=Math.min(1,tvMicVol);
    Object.keys(tvPcmRings).forEach(function(p){
      var q=tvPcmRings[p];
      if(!q||q.length===0){tvPcmPrimed[p]=false;return;}
      if(!tvPcmPrimed[p]){if(q.length<3200)return;tvPcmPrimed[p]=true;}
      var need=Math.ceil(out.length/ratio)+2;
      if(q.length<need){tvPcmPrimed[p]=false;return;}
      for(var i=0;i<out.length;i++){
        var pos=i/ratio,idx=Math.floor(pos),frac=pos-idx;
        var s0=q[idx]||0,s1=q[idx+1]||s0;
        out[i]+=(s0+(s1-s0)*frac)*vol;
      }
      var consumed=Math.floor(out.length/ratio);
      q.splice(0,consumed);
      if(q.length>9600)q.splice(0,q.length-4000);
    });
  };
  tvPcmNode.connect(tvPcmCtx.destination);
}
function playTvPcm(d){
  if(!tvMicOn||!d||!d.pcm)return;
  try{
    initTvPcmNode();
    if(tvPcmCtx.state==="suspended")tvPcmCtx.resume().catch(function(){});
    var bin=atob(d.pcm),len=bin.length>>1,p=d.player||"MIC1";
    if(!tvPcmRings[p])tvPcmRings[p]=[];
    var q=tvPcmRings[p];
    for(var i=0;i<len;i++){
      var lo=bin.charCodeAt(i*2),hi=bin.charCodeAt(i*2+1);
      var v=(hi<<8)|lo;if(v>=32768)v-=65536;
      q.push(v/32768);
    }
  }catch(e){}
}
var leftBar=el("div","display:flex;flex-direction:column;gap:10px;height:100%;",null,root);
var logoBox=el("div","background:linear-gradient(180deg,#ffffff,#e2e8f0);border:2px solid #94a3b8;border-radius:14px;padding:10px 6px;text-align:center;",null,leftBar);
el("div","font-size:18px;font-weight:900;color:#2563eb;letter-spacing:1px;line-height:1.1;","OASYS",logoBox);
el("div","font-size:9px;font-weight:900;color:#475569;margin-top:2px;","KARAOKE PRO",logoBox);
function makeSideBtn(ic,tx,bd,bg){var b=el("button","flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border-radius:14px;border:2px solid "+bd+";background:"+bg+";color:#fff;font-weight:900;cursor:pointer;padding:6px 4px;",null,leftBar);el("span","font-size:22px;line-height:1;",ic,b);var lb=el("span","font-size:11px;line-height:1.2;text-align:center;",tx,b);b._lbl=lb;return b;}
var bSideQr=makeSideBtn("📱","リモコンQR","#38bdf8","linear-gradient(180deg,#1e3a8a,#172554)");
var bSideMon=makeSideBtn("🎤","テスト出力:OFF","#fde047","linear-gradient(180deg,#1e3a8a,#172554)");
var bSideSc=makeSideBtn("🎙️","精密採点:ON","#fb923c","linear-gradient(180deg,#1e3a8a,#172554)");
var bSideNext=makeSideBtn("⏭️","次の曲へ","#f472b6","linear-gradient(180deg,#1e3a8a,#172554)");
bSideQr.onclick=function(){qrBox.style.display=(qrBox.style.display==="none")?"flex":"none";};
bSideMon.onclick=function(){var nxt=!tvMicOn;sendWS({type:"CONTROL",micEnabled:nxt});sendWS({type:"MIC_TEST_MONITOR",enabled:nxt});};
bSideSc.onclick=function(){sendWS({type:"CONTROL",scoring:!scoringEnabled});};
bSideNext.onclick=function(){fetch("/api/next",{method:"POST"});};
var mainMon=el("div","position:relative;height:100%;border-radius:20px;border:3px solid #60a5fa;background:radial-gradient(circle at 50% 42%,#1d4ed8 0%,#1e3a8a 45%,#0f172a 100%);box-shadow:inset 0 0 40px rgba(0,0,0,0.55);display:flex;flex-direction:column;justify-content:space-between;padding:14px 18px;overflow:hidden;",null,root);
var bgStageOn=true,bgCanvas=el("canvas","position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;",null,mainMon);bgCanvas.width=960;bgCanvas.height=540;var bgCtx=bgCanvas.getContext("2d");
var bgPts=new Array();for(var bi=0;bi<55;bi++)bgPts.push({x:Math.random()*960,y:Math.random()*540,r:1.5+Math.random()*3.5,sp:0.35+Math.random()*0.95,hue:185+Math.random()*150});
var topBar=el("div","display:flex;justify-content:space-between;align-items:flex-start;gap:12px;z-index:5;",null,mainMon);
var infoBox=el("div","background:rgba(15,23,42,0.78);border:2px solid #38bdf8;border-radius:14px;padding:10px 14px;min-width:210px;max-width:340px;",null,topBar);
var tvStatus=el("span","display:inline-block;background:#ef4444;color:#fff;font-size:12px;font-weight:900;padding:2px 10px;border-radius:6px;margin-bottom:6px;","待機中",infoBox);
var tvTitle=el("div","font-size:18px;font-weight:900;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;","---",infoBox);
var tvArtist=el("div","font-size:12px;color:#cbd5e1;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;","---",infoBox);
var tvMode=el("div","font-size:11px;font-weight:bold;color:#38bdf8;margin-top:6px;","解析エンジン: 待機中",infoBox);
var tvNext=el("div","font-size:11px;color:#e2e8f0;margin-top:2px;","次の予約: なし",infoBox);
var aiPanel=el("div","background:rgba(15,23,42,0.92);border:2px solid #f59e0b;border-radius:16px;padding:12px 16px;width:450px;flex-shrink:0;box-shadow:0 6px 20px rgba(0,0,0,0.5);",null,topBar);
var aiHead=el("div","display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;",null,aiPanel);
el("span","font-size:17px;font-weight:900;color:#fde047;letter-spacing:0.5px;","★ 精密採点AI",aiHead);
var tvKey=el("span","background:#18181b;border:1.5px solid #fde047;color:#fde047;padding:3px 10px;border-radius:8px;font-size:13px;font-weight:900;","原曲キー",aiHead);
var refNote=el("div","font-size:14px;font-weight:900;color:#fde047;text-align:right;margin-bottom:8px;","ガイド音程: 休符",aiPanel);
var WIRED_SLOTS=new Array("MIC1","MIC2"),WIIU_SLOTS=new Array("WIIU1","WIIU2"),REMOTE_SLOTS=new Array("1P","2P","3P","4P","5P");
var SLOTS=WIRED_SLOTS.concat(WIIU_SLOTS).concat(REMOTE_SLOTS),COLORS={"MIC1":"#f59e0b","MIC2":"#06b6d4","WIIU1":"#a3e635","WIIU2":"#fb923c","1P":"#3b82f6","2P":"#f43f5e","3P":"#22c55e","4P":"#eab308","5P":"#a855f7"},NOTES=new Array("C","C#","D","D#","E","F","F#","G","G#","A","A#","B");
var wiiuActive=false;
var micCards={},scRows={};
function buildSlotCard(p,parent,isWired){var mb=el("div","background:"+(isWired?"#292524":"#1e293b")+";border:1.5px solid "+(isWired?"#f59e0b":"#475569")+";border-radius:10px;padding:"+(isWired?"6px 8px":"6px 4px")+";text-align:center;",null,parent);var ml=el("div","color:#e2e8f0;font-size:"+(isWired?"13px":"12px")+";font-weight:900;",p==="MIC1"?"🎤 MIC 1":(p==="MIC2"?"🎤 MIC 2":(p==="WIIU1"?"🎮 WIIU 1":(p==="WIIU2"?"🎮 WIIU 2":p))),mb);var mx=el("div","color:#94a3b8;font-size:12px;font-weight:900;margin:2px 0;","OFF",mb);var bg=el("div","height:6px;background:#09090b;border-radius:4px;overflow:hidden;margin:3px 2px;",null,mb);var fl=el("div","height:100%;width:0%;background:"+COLORS[p]+";",null,bg);var sv=el("div","font-size:12px;font-weight:900;color:#fde047;margin-top:3px;font-variant-numeric:tabular-nums;","--.--",mb);micCards[p]={box:mb,lbl:ml,txt:mx,fill:fl};scRows[p]={row:sv,val:sv};}
var wiredRow=el("div","display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:8px;",null,aiPanel);
WIRED_SLOTS.forEach(function(p){buildSlotCard(p,wiredRow,true);});
var wiiuRow=el("div","display:none;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:8px;",null,aiPanel);
WIIU_SLOTS.forEach(function(p){buildSlotCard(p,wiiuRow,true);});
var micRow=el("div","display:grid;grid-template-columns:repeat(5,1fr);gap:5px;",null,aiPanel);
REMOTE_SLOTS.forEach(function(p){buildSlotCard(p,micRow,false);});
el("div","font-size:11px;color:#93c5fd;text-align:center;margin-top:6px;font-weight:bold;","上段: 有線マイク(UR22C) ／ 下段: スマホリモコン(1P〜5P)",aiPanel);
function updTvRtcStat(){var outOn=tvMicOn;if(bSideMon&&bSideMon._lbl)bSideMon._lbl.textContent="テスト出力:"+(outOn?"ON":"OFF");Object.keys(tvAudios).forEach(function(p){var a=tvAudios[p];if(a){a.muted=!outOn;a.volume=Math.min(1,tvMicVol);if(outOn)a.play().catch(function(){});}});}
async function handleTvRtcOffer(p,off){try{if(tvPeers[p]){try{tvPeers[p].close();}catch(e){}}var pc=new RTCPeerConnection({iceServers:new Array()});pc._rd=false;tvPeers[p]=pc;pc.oniceconnectionstatechange=updTvRtcStat;pc.onconnectionstatechange=updTvRtcStat;pc.ontrack=function(ev){var ms=(ev.streams&&ev.streams.length)?ev.streams.at(0):new MediaStream(new Array(ev.track));var au=tvAudios[p];if(!au){au=document.createElement("audio");au.autoplay=true;au.playsInline=true;document.body.appendChild(au);tvAudios[p]=au;}au.srcObject=ms;updTvRtcStat();};pc.onicecandidate=function(ev){if(ev.candidate)sendWS({type:"RTC_ICE",target:"PHONE",player:p,candidate:ev.candidate});};await pc.setRemoteDescription(new RTCSessionDescription(off));pc._rd=true;var q=tvIceQ[p]||new Array();while(q.length){await pc.addIceCandidate(new RTCIceCandidate(q.shift())).catch(function(){});}var ans=await pc.createAnswer();await pc.setLocalDescription(ans);sendWS({type:"RTC_ANSWER",player:p,answer:ans});updTvRtcStat();}catch(e){}}
function syncTvMic(){updTvRtcStat();}
var titleCard=el("div","position:absolute;inset:0;z-index:50;display:none;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 45%,#1e3a8a 0%,#0f172a 90%);padding:28px;text-align:center;",null,mainMon);var tcBadge=el("div","background:linear-gradient(90deg,#f59e0b,#ef4444);color:#fff;font-weight:900;font-size:16px;padding:6px 22px;border-radius:999px;margin-bottom:18px;","NOW LOADING",titleCard);var tcTitle=el("div","font-size:clamp(30px,4.2vw,56px);font-weight:900;color:#fff;text-shadow:0 4px 16px rgba(0,0,0,0.8);margin-bottom:14px;line-height:1.25;max-width:92%;","---",titleCard);var tcArtist=el("div","font-size:clamp(18px,2.5vw,32px);font-weight:bold;color:#fde047;border-top:2px solid rgba(253,224,71,0.4);padding-top:12px;margin-bottom:22px;max-width:85%;","---",titleCard);var tcSub=el("div","font-size:15px;color:#7dd3fc;font-weight:bold;background:rgba(15,23,42,0.7);border:1px solid #38bdf8;padding:6px 18px;border-radius:999px;margin-bottom:12px;","⏳ 歌詞とメロディを事前解析しています...",titleCard);var tcLyrInfo=el("div","font-size:14px;color:#fde047;font-weight:900;background:rgba(30,41,59,0.85);border:1.5px solid #f59e0b;padding:6px 18px;border-radius:10px;","⏳ 歌詞フォーマットを確認中...",titleCard);
var stage=el("div","flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:8px 14px 48px 14px;z-index:5;pointer-events:none;",null,mainMon);
var lyrWrap=el("div","width:98%;max-width:1160px;display:flex;flex-direction:column;gap:12px;justify-content:center;",null,stage);
var lyrCur=el("div","font-size:clamp(21px,2.6vw,36px);line-height:1.55;word-break:break-word;text-align:center;color:#fff;","♪ スマモクから曲を選んでスタート ♪",lyrWrap);lyrCur.className="k-line";
var lyrNxt=el("div","display:none;font-size:clamp(21px,2.6vw,36px);line-height:1.55;word-break:break-word;text-align:right;color:#e2e8f0;",null,lyrWrap);lyrNxt.className="k-line";
var lyrSubNext=el("div","display:none;font-size:clamp(15px,1.9vw,22px);line-height:1.2;font-weight:900;text-align:center;color:#fde047;letter-spacing:0.15em;",null,lyrWrap);lyrSubNext.className="k-line";
var qrBox=el("div","background:#ffffff;color:#09090b;border:3px solid #f59e0b;border-radius:16px;padding:10px 18px;margin-top:18px;display:flex;align-items:center;gap:14px;",null,stage);
var qrImg=el("img","width:96px;height:96px;display:block;background:#f1f5f9;",null,qrBox);
var qrTxt=el("div","text-align:left;",null,qrBox);
el("div","display:inline-block;background:#f59e0b;color:#fff;font-weight:900;font-size:11px;padding:2px 8px;border-radius:4px;margin-bottom:4px;","🔒 ワンタイムQR（1回限り・自動更新）",qrTxt);
el("div","font-weight:900;font-size:14px;color:#1e293b;","あなたのスマホがリモコン＆マイクに！QRを読み取って選曲・歌唱！",qrTxt);
var qrUrlLbl=el("div","font-size:11px;font-weight:bold;color:#2563eb;word-break:break-all;margin-top:2px;","",qrTxt);var qrPinLbl=el("div","font-size:15px;font-weight:900;color:#0f172a;background:#fde047;display:inline-block;padding:2px 10px;border-radius:6px;margin-top:4px;","🔑 入室PIN: ----",qrTxt);var qrExpLbl=el("div","font-size:11px;font-weight:900;color:#dc2626;margin-top:3px;","⏳ 有効期限: あと 3分00秒（読取で即更新）",qrTxt);var qrRemSec=180;setInterval(function(){if(qrRemSec>0){qrRemSec--;var m=Math.floor(qrRemSec/60),s=String(qrRemSec%60).padStart(2,"0");qrExpLbl.textContent="⏳ 有効期限: あと "+m+"分"+s+"秒（読取で即更新）";}else{refreshTvQr();}},1000);
var barWrap=el("div","display:none;position:absolute;left:0;right:0;bottom:0;width:100%;height:190px;background:linear-gradient(180deg,rgba(9,9,11,0.0) 0%,rgba(9,9,11,0.58) 22%,rgba(9,9,11,0.78) 100%);border-top:1px solid rgba(245,158,11,0.35);overflow:hidden;z-index:2;pointer-events:none;",null,mainMon);
var techBar=el("div","position:absolute;bottom:4px;left:12px;font-size:11px;font-weight:bold;color:#38bdf8;z-index:2;","〜 ビブラート 0回  ／  ↗ しゃくり 0回",barWrap);
var canvas=el("canvas","width:100%;height:100%;display:block;opacity:0.88;",null,barWrap);canvas.width=960;canvas.height=190;var ctx=canvas.getContext("2d");
var rightBar=el("div","display:flex;flex-direction:column;gap:12px;height:100%;",null,root);
function makeRightCard(ic,t1,t2){var c=el("div","flex:1;background:linear-gradient(180deg,#ffffff,#e2e8f0);border:2px solid #94a3b8;border-radius:16px;padding:10px 8px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;",null,rightBar);el("div","font-size:28px;line-height:1;margin-bottom:6px;",ic,c);el("div","font-size:13px;font-weight:900;color:#1d4ed8;",t1,c);el("div","font-size:10px;font-weight:bold;color:#475569;margin-top:3px;line-height:1.2;",t2,c);return c;}
var cBgCard=makeRightCard("🎬","背景映像","ライブステージ ON");cBgCard.style.cursor="pointer";cBgCard.onclick=function(){bgStageOn=!bgStageOn;bgCanvas.style.display=bgStageOn?"block":"none";var lb=cBgCard.querySelectorAll("div").item(2);if(lb)lb.textContent=bgStageOn?"ライブステージ ON":"シンプル背景 OFF";};makeRightCard("🏆","精密採点AI","5パート同時対応");makeRightCard("🎵","自動解析","ボカロ・原曲・オフ対応");
var ws=null,currentSongId=null,lyricOffset=0,lyricsData=new Array(),preGuide=new Array(),preCands=new Array(),preStep=0.05,keyShift=0,scoringEnabled=true,currentGuideVisible=true,isVocalTrack=true,isSynthVocal="auto";
var players={},stats={},userTrack={},techMarks=new Array(),sparkles=new Array(),secEval={lastBlk:-1,hits:0,tot:0,banner:null};
function resetStats(){techMarks=new Array();sparkles=new Array();secEval={lastBlk:-1,hits:0,tot:0,banner:null};SLOTS.forEach(function(p){stats[p]={joined:false,frames:0,pitchSum:0,stable:0,rmsList:new Array(),rhyTot:0,rhyHit:0,vib:0,sha:0,kob:0,fall:0,diffs:new Array(),silent:true,lastStep:-1,shaArmed:false,shaLow:0,vibCd:0,kobCd:0,fallCd:0};userTrack[p]={};});}
resetStats();

function refreshTvQr(forcedTk){fetch("/api/info?t="+Date.now(),{cache:"no-store"}).then(function(r){return r.json();}).then(function(info){if(info&&info.url){var tk=forcedTk||info.token||"";var u=info.url;if(typeof info.expiresInSec==="number")qrRemSec=info.expiresInSec;if(info.activeJoinPin){if(typeof qrPinLbl!=="undefined"){qrPinLbl.textContent="🔑 入室PIN: "+info.activeJoinPin;qrPinLbl.style.background="#ef4444";qrPinLbl.style.color="#fff";}}else if(typeof qrPinLbl!=="undefined"&&!window._pinActive){qrPinLbl.textContent="🔑 入室PIN: QR読取後に表示";qrPinLbl.style.background="#fde047";qrPinLbl.style.color="#0f172a";}qrUrlLbl.textContent=u;qrImg.src="/api/qr?tk="+encodeURIComponent(tk)+"&t="+Date.now();}}).catch(function(){});}
function setQr(u){qrUrlLbl.textContent=u;qrImg.src="/api/qr?t="+Date.now();}
refreshTvQr();

function parseLyrics(raw){
  if(!raw)return new Array();
  var lines=raw.split(/\r?\n/),parsed=new Array();
  lines.forEach(function(line,order){
    var m=line.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);if(!m)return;
    var t=parseInt(m.at(1),10)*60+parseFloat(m.at(2)),body=m.at(3).trim(),part=0;
    if(/^M:/i.test(body)){part=1;body=body.slice(2).trim();}else if(/^F:/i.test(body)){part=2;body=body.slice(2).trim();}
    var cleanTxt=body.replace(/<\d+:\d+(?:[.:]\d+)?>/g,"").trim();
    if(!cleanTxt){parsed.push({time:t,endTime:t,text:"",empty:true,part:0,order:order});return;}
    var segs=[],tagRe=/<(\d+):(\d+(?:[.:]\d+)?)>/g,lastPos=0,curTime=t,hasTag=false,tm;
    while((tm=tagRe.exec(body))!==null){
      if(tm.index>lastPos)segs.push({time:curTime,text:body.slice(lastPos,tm.index)});
      curTime=parseInt(tm[1],10)*60+parseFloat(tm[2].replace(":","."));hasTag=true;lastPos=tagRe.lastIndex;
    }
    if(lastPos<body.length)segs.push({time:curTime,text:body.slice(lastPos)});
    var chars=[];
    segs.forEach(function(sg){for(var ci=0;ci<sg.text.length;ci++){chars.push({ch:sg.text[ci],time:sg.time});}});
    var isKanji=function(ch){return /[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF々ヶ〆]/.test(ch);};
    var tokens=[],idx=0;
    while(idx<chars.length){
      var c=chars[idx].ch;
      if((c==="("||c==="（")&&tokens.length>0&&!tokens[tokens.length-1].ruby&&isKanji(tokens[tokens.length-1].text)){
        var closeIdx=-1,rStr="";
        for(var j=idx+1;j<chars.length;j++){
          if(chars[j].ch===")"||chars[j].ch==="）"){closeIdx=j;break;}
          rStr+=chars[j].ch;
        }
        if(closeIdx>idx+1&&rStr.trim().length>0){
          var kEnd=tokens.length-1,kStart=kEnd;
          while(kStart>0&&!tokens[kStart-1].ruby&&isKanji(tokens[kStart-1].text))kStart--;
          var baseTxt="",firstTime=tokens[kStart].time;
          for(var k=kStart;k<=kEnd;k++)baseTxt+=tokens[k].text;
          tokens.splice(kStart,kEnd-kStart+1,{time:firstTime,text:baseTxt,ruby:rStr.trim()});
          idx=closeIdx+1;continue;
        }
      }
      tokens.push({time:chars[idx].time,text:c,ruby:null});
      idx++;
    }
    var hasRuby=tokens.some(function(tk){return !!tk.ruby;});
    var plainNoRuby=tokens.map(function(tk){return tk.text;}).join("");
    parsed.push({time:t,endTime:t+4.0,text:plainNoRuby,words:(hasTag||hasRuby)?tokens:null,hasTag:hasTag,empty:false,part:part,order:order});
  });
  parsed.sort(function(a,b){return a.time!==b.time?(a.time-b.time):(a.order-b.order);});
  var merged=new Array();
  for(var i=0;i<parsed.length;i++){var cur=parsed.at(i);if(cur.empty&&merged.length>0&&merged.at(merged.length-1).empty)continue;merged.push(cur);}
  for(var i=0;i<merged.length-1;i++){if(merged.at(i+1).time>merged.at(i).time)merged.at(i).endTime=merged.at(i+1).time;}
  var withGaps=new Array();
  for(var i=0;i<merged.length;i++){
    var cur=merged.at(i),nxt=(i+1<merged.length)?merged.at(i+1):null;
    withGaps.push(cur);
    if(!cur.empty){
      var hasW=(cur.words&&cur.words.length>0);
      var lastW=hasW?cur.words.at(cur.words.length-1).time:cur.time;
      var estDur=Math.max(3.5,Math.min(9.0,(cur.text||"").length*0.35));
      var singEnd=hasW?(lastW+1.5):(nxt?nxt.time:(cur.time+estDur));
      if(nxt&&singEnd>nxt.time)singEnd=nxt.time;
      cur.endTime=singEnd;
      if(hasW&&nxt&&!nxt.empty&&(nxt.time-singEnd)>=4.5){
        withGaps.push({time:singEnd,endTime:nxt.time,text:"",empty:true,part:0,order:cur.order+0.5});
      }else if(!hasW&&nxt&&!nxt.empty&&(nxt.time-cur.time)>=10.0){
        var lrcEnd=Math.min(nxt.time,cur.time+estDur);
        cur.endTime=lrcEnd;
        if((nxt.time-lrcEnd)>=4.5)withGaps.push({time:lrcEnd,endTime:nxt.time,text:"",empty:true,part:0,order:cur.order+0.5});
      }else if(!nxt){
        withGaps.push({time:singEnd,endTime:99999,text:"",empty:true,part:0,order:cur.order+0.5});
      }
    }
  }
  if(withGaps.length>0&&withGaps.at(withGaps.length-1).empty)withGaps.at(withGaps.length-1).endTime=99999;
  return withGaps;
}
function isSingableTime(sec){
  if(!lyricsData||!lyricsData.length||!lyricsData.some(function(x){return !x.empty;}))return true;
  var first=lyricsData.find(function(x){return !x.empty;});if(first&&sec<first.time)return false;
  var act=false,endT=0,hasNextEmpty=false;
  for(var i=0;i<lyricsData.length;i++){
    var it=lyricsData.at(i);
    if(it.time<=sec){if(it.empty){act=false;endT=0;}else{act=true;endT=it.endTime;hasNextEmpty=(i+1<lyricsData.length&&lyricsData.at(i+1).empty);}}
    else break;
  }
  if(!act)return false;
  return hasNextEmpty?(sec<endT):(sec<=endT+0.15);
}
function drawWipe(target,line,t,baseColor,litColor){
  if(!line||line.empty){if(target._lineRef!==null){target.textContent="";target._lineRef=null;target._spans=null;}return;}
  if(target._lineRef!==line){
    target._lineRef=line;target.style.color=baseColor;target.innerHTML="";target._spans=new Array();
    if(line.words&&line.words.length){
      line.words.forEach(function(w){
        if(w.ruby){
          var rb=document.createElement("ruby");rb.className="k-wipe-span k-ruby";rb.style.color=baseColor;
          rb.appendChild(document.createTextNode(w.text));
          var rt=document.createElement("rt");rt.textContent=w.ruby;rt.style.color=baseColor;rb.appendChild(rt);
          target.appendChild(rb);target._spans.push({el:rb,rt:rt,start:w.time,lit:false});
        }else{
          var sp=document.createElement("span");sp.className="k-wipe-span";sp.textContent=w.text;sp.style.color=baseColor;
          target.appendChild(sp);target._spans.push({el:sp,rt:null,start:w.time,lit:false});
        }
      });
    }else{
      var sp=document.createElement("span");sp.className="k-wipe-span";sp.textContent=line.text||"";sp.style.color=baseColor;target.appendChild(sp);target._spans.push({el:sp,rt:null,start:line.time,lit:false});
    }
  }
  if(target._spans){for(var i=0;i<target._spans.length;i++){var item=target._spans.at(i),sh=(t>=0&&t>=item.start);if(item.lit!==sh){item.lit=sh;var cNow=sh?litColor:baseColor;item.el.style.color=cNow;if(item.rt)item.rt.style.color=cNow;}}}
}
window._preCache=null;
function applyCachedPitchMode(mode){
  if(!window._preCache)return false;
  var c=window._preCache,useHigh=(mode===true||mode==="vocaloid")?true:(mode==="normal"?false:c.autoHigh);
  var sel=useHigh?c.vocaloid:c.normal;
  preGuide=sel.guide.slice();
  preCands=sel.cands.map(function(x){return x?x.slice():null;});
  var tag=!c.isVocalTrack?"オフボーカル":(useHigh?"ボカロ高音域":"通常ボーカル");
  tvMode.textContent="解析エンジン: 完了 ["+tag+"]";
  if(tcSub)tcSub.textContent="✅ 解析完了 ["+tag+"] まもなくスタート！";
  return true;
}
async function preAnalyzeSong(streamUrl,songTitle,songArtist){
  window._preCache=null;preGuide=[];preCands=[];tvMode.textContent="解析エンジン: ⏳ 全モード一括解析中...";if(tcSub)tcSub.textContent="⏳ 全モード高速メロディ解析中...";
  try{
    var rawUrl=streamUrl.split("?")[0],res=await fetch(rawUrl),arrBuf=await res.arrayBuffer();
    var AC=window.AudioContext||window.webkitAudioContext,tmpCtx=new AC(),audioBuf=await tmpCtx.decodeAudioData(arrBuf);
    var sr=audioBuf.sampleRate,ch0=audioBuf.getChannelData(0),ch1=audioBuf.numberOfChannels>1?audioBuf.getChannelData(1):ch0,len=ch0.length;
    var totalSq=0,cE=0,sE=0,cnt=0;for(var i=0;i<len;i+=256){var m=(ch0[i]+ch1[i])*0.5,s=(ch0[i]-ch1[i])*0.5;totalSq+=m*m;cE+=m*m;sE+=s*s;cnt++;}
    var gRms=Math.sqrt(totalSq/Math.max(1,cnt)),gain=gRms>0.00005?Math.min(24,0.16/gRms):1,sil=Math.max(0.00012,gRms*0.025);
    var meta=(songTitle||"")+" "+(songArtist||""),fOff=/off[\s\-_]*vocal|instrumental|\binst\b|カラオケ/i.test(meta);
    var artStr=String(songArtist||""),ttlStr=String(songTitle||"");var fVocaloid=/初音ミク|鏡音|巡音|重音テト|ずんだもん|ボカロ|ボーカロイド|vocaloid|cevio|synthv|synthesizer|utau|miku|teto|kafu/i.test(meta)||/可不|星界|裏命|狐子|羽累|flower|歌愛ユキ|音街ウナ|結月ゆかり|紲星あかり|琴葉|東北きりたん|東北ずん子|小春六花|夏色花梨|花隈千冬|\bgumi\b|\bia\b/i.test(artStr)||/(?:feat|ft)\.?\s*(?:可不|星界|裏命|flower|歌愛ユキ|音街ウナ|ゆかり|あかり|きりたん|gumi|ia)/i.test(ttlStr);
    isVocalTrack=fOff?false:((cE/(sE+0.00001))>1.05);
    var stepSec=0.15,repCnt=3,stepS=Math.floor(sr*stepSec),fft=1024,hzB=sr/fft;
    var minB=Math.max(1,Math.floor(125/hzB)),maxB=Math.min(Math.floor(fft/2)-2,Math.ceil(2600/hzB)),maxBNorm=Math.min(maxB,Math.ceil(2000/hzB)),stride=Math.max(1,Math.floor(sr/6000));
    var S=Math.floor(fft/stride),cosT={},sinT={},cos2T={},sin2T={};
    for(var k=minB;k<=maxB;k++){var c1=new Float32Array(S),s1=new Float32Array(S),c2=new Float32Array(S),s2=new Float32Array(S),w1=2*Math.PI*k/fft;for(var j=0;j<S;j++){var nn=j*stride,w=0.5*(1-Math.cos(2*Math.PI*nn/(fft-1)));c1[j]=Math.cos(w1*nn)*w;s1[j]=Math.sin(w1*nn)*w;c2[j]=Math.cos(w1*2*nn)*w;s2[j]=Math.sin(w1*2*nn)*w;}cosT[k]=c1;sinT[k]=s1;cos2T[k]=c2;sin2T[k]=s2;}
    var fc=0,vBuf=new Float32Array(S),rawNorm=[],rawVoc=[],sideCancel=isVocalTrack?0.55:0.15,maxCands=isVocalTrack?3:5;
    for(var pos=0;pos+fft<len;pos+=stepS){
      if((++fc%300)===0)await new Promise(function(r){setTimeout(r,0);});
      var rms=0,vRms=0;for(var j=0;j<S;j++){var idx=pos+j*stride,ms=(ch0[idx]+ch1[idx])*0.5,ss=(ch0[idx]-ch1[idx])*0.5,vv=(ms-sideCancel*ss)*gain;rms+=ms*ms;vRms+=vv*vv;vBuf[j]=vv;}
      if(Math.sqrt(rms/S)<sil&&Math.sqrt(vRms/S)<sil*gain){rawNorm.push(null);rawVoc.push(null);continue;}
      var locGain=Math.min(4.0,0.18/Math.max(0.01,Math.sqrt(vRms/S))),cNorm=[],cVoc=[];
      for(var k=minB;k<=maxB;k++){
        var r1=0,i1=0,r2=0,i2=0,c1=cosT[k],s1=sinT[k],c2=cos2T[k],s2=sin2T[k];
        for(var j=0;j<S;j++){var v=vBuf[j]*locGain;r1+=v*c1[j];i1-=v*s1[j];r2+=v*c2[j];i2-=v*s2[j];}
        var baseSc=Math.hypot(r1,i1)*(Math.hypot(r2,i2)+0.65);if(baseSc<=0.0003)continue;
        var midi=69+12*Math.log2((k*hzB)/440);
        if(k<=maxBNorm){var vwN=isVocalTrack?((midi>=57&&midi<=81)?1.85:((midi>=52&&midi<57)?1.15:((midi>81&&midi<=85)?0.70:0.30))):((midi>=58&&midi<=82)?1.85:((midi>=53&&midi<58)?1.10:0.30));if(baseSc*vwN>0.0005)cNorm.push({m:midi,s:baseSc*vwN});}
        var vwV=isVocalTrack?((midi>=60&&midi<=96)?1.65:((midi>=55&&midi<60)?1.15:0.45)):((midi>=58&&midi<=82)?1.85:((midi>=53&&midi<58)?1.10:0.30));if(baseSc*vwV>0.0005)cVoc.push({m:midi,s:baseSc*vwV});
      }
      cNorm.sort(function(a,b){return b.s-a.s;});var topN=[];for(var ci=0;ci<cNorm.length&&topN.length<maxCands;ci++){var cm=cNorm[ci].m;if(!topN.some(function(x){return Math.abs(x-cm)<1.1;}))topN.push(cm);}rawNorm.push(topN.length?topN:null);
      cVoc.sort(function(a,b){return b.s-a.s;});var topV=[];for(var ci=0;ci<cVoc.length&&topV.length<maxCands;ci++){var cm=cVoc[ci].m;if(!topV.some(function(x){return Math.abs(x-cm)<1.1;}))topV.push(cm);}rawVoc.push(topV.length?topV:null);
    }
    function buildTrack(rs){var gOut=[],cOut=[],tp=null;for(var i=0;i<rs.length;i++){var cl=rs[i];if(cl&&!isVocalTrack&&tp!==null){var bi=0,bj=99;for(var ci=0;ci<cl.length;ci++){var jp=Math.abs(cl[ci]-tp)+ci*0.65;if(jp<bj){bj=jp;bi=ci;}}if(bi>0&&Math.abs(cl[bi]-tp)<=5.5){var pk=cl[bi];cl.splice(bi,1);cl.unshift(pk);}}var cur=cl?cl[0]:null,prv=i>0&&rs[i-1]?rs[i-1][0]:null,nxt=i+1<rs.length&&rs[i+1]?rs[i+1][0]:null;if(cur!==null&&prv===null&&nxt===null){cur=null;cl=null;}else if(cur!==null&&prv!==null&&Math.abs(cur-prv)>9&&nxt!==null&&Math.abs(nxt-prv)<3.5){cur=(prv+nxt)*0.5;if(cl)cl[0]=cur;}if(cur!==null)tp=cur;for(var r=0;r<repCnt;r++){gOut.push(cur);cOut.push(cl);}}return{guide:gOut,cands:cOut};}
var vocFrames=0,highFrames=0,midHighFrames=0,flatFrames=0;
    for(var vi=0;vi<rawVoc.length;vi++){
      if(rawVoc[vi]&&rawVoc[vi].length>0){
        vocFrames++;
        var vm=rawVoc[vi][0];
        if(vm>=80.5)highFrames++;
        if(vm>=77.0)midHighFrames++;
        if(vi>0&&rawVoc[vi-1]&&Math.abs(vm-rawVoc[vi-1][0])<0.08)flatFrames++;
      }
    }
    var highRatio=vocFrames>10?(highFrames/vocFrames):0;
    var midHighRatio=vocFrames>10?(midHighFrames/vocFrames):0;
    var flatRatio=vocFrames>10?(flatFrames/vocFrames):0;
    var audioIsVocaloid=isVocalTrack&&(highRatio>=0.09||midHighRatio>=0.25||(highRatio>=0.06&&flatRatio>=0.28));
    window._preCache={isVocalTrack:isVocalTrack,autoHigh:(fVocaloid||audioIsVocaloid),normal:buildTrack(rawNorm),vocaloid:buildTrack(rawVoc)};
    tmpCtx.close().catch(function(){});applyCachedPitchMode(isSynthVocal);
  }catch(e){tvMode.textContent="解析エンジン: リアルタイム";}
}var tvBaseOffset=0,tvAppliedKey=0,tvRawId="";
function applyTvKeyShift(shift){var s=Number(shift)||0;if(audio){audio.preservesPitch=true;audio.playbackRate=1.0;}if(!tvRawId||!audio||s===tvAppliedKey)return;var cur=((audio.currentTime||0)+(window.tvBaseOffset||0));tvAppliedKey=s;window.tvBaseOffset=cur;tvBaseOffset=cur;audio.oncanplay=function(){audio.oncanplay=null;if(window.isPreAnalyzing||window.isPreCount)return;var p=audio.play();if(p&&p.catch)p.catch(function(){audio.muted=true;audio.play().then(function(){setTimeout(function(){audio.muted=false;},150);}).catch(function(){});});};audio.src="/api/stream/"+tvRawId+"?key="+s+"&t="+cur.toFixed(2);audio.load();}
function setupAudio(){if(audio){audio.onplaying=function(){sendWS({type:"AUDIO_STARTED"});};audio.preservesPitch=true;audio.playbackRate=1.0;}}
["pointerdown","keydown","click"].forEach(function(ev){document.addEventListener(ev,function(){ensureTvActx();if(currentSongId&&audio&&audio.paused&&!window.isPreCount)audio.play().catch(function(){});},{passive:true});});
var playLockBtn=el("button","display:none;position:fixed;inset:0;margin:auto;width:340px;height:76px;background:#ef4444;color:#fff;border:3px solid #fde047;border-radius:16px;font-size:18px;font-weight:900;z-index:999;cursor:pointer;","▶ 決定ボタンを押して再生開始",document.body);

function skipToFirstLyric(){
  var ne=(lyricsData||[]).filter(function(x){return !x.empty;});
  if(!ne.length)return;
  var tgt=Math.max(0,ne[0].time-2.5);
  if((audio.currentTime||0)+(window.tvBaseOffset||0)>=tgt)return;
  if(tvAppliedKey!==0&&tvRawId){window.tvBaseOffset=tgt;tvBaseOffset=tgt;audio.oncanplay=function(){audio.oncanplay=null;audio.play().catch(function(){});};audio.src="/api/stream/"+tvRawId+"?key="+tvAppliedKey+"&t="+tgt.toFixed(2);audio.load();}
  else{window.tvBaseOffset=0;tvBaseOffset=0;audio.currentTime=tgt;}
  
}

function playPartySe(kind){
  try{
    var AC=window.AudioContext||window.webkitAudioContext;
    if(!window._seCtx||window._seCtx.state==="closed")window._seCtx=new AC();
    var ctx=window._seCtx;if(ctx.state==="suspended")ctx.resume().catch(function(){});
    var now=ctx.currentTime;
    if(kind==="clap"){
      for(var c=0;c<14;c++){
        var t0=now+c*0.075+Math.random()*0.02,len=Math.floor(ctx.sampleRate*0.09),buf=ctx.createBuffer(1,len,ctx.sampleRate),ch=buf.getChannelData(0);
        for(var i=0;i<len;i++)ch[i]=(Math.random()*2-1)*Math.exp(-i/(ctx.sampleRate*0.022));
        var src=ctx.createBufferSource();src.buffer=buf;var flt=ctx.createBiquadFilter();flt.type="bandpass";flt.frequency.value=1100+Math.random()*500;
        var g=ctx.createGain();g.gain.value=0.35;src.connect(flt);flt.connect(g);g.connect(ctx.destination);src.start(t0);
      }
      for(var sp=0;sp<18;sp++)sparkles.push({x:(Math.random()-0.5)*260,y:68,vx:(Math.random()-0.5)*4,vy:1.5+Math.random()*3,life:1.3,col:"#fde047",sz:4});
    }else if(kind==="tamb"){
      for(var j=0;j<4;j++){
        var t0=now+j*0.045,len=Math.floor(ctx.sampleRate*0.14),buf=ctx.createBuffer(1,len,ctx.sampleRate),ch=buf.getChannelData(0);
        for(var i=0;i<len;i++)ch[i]=(Math.random()*2-1)*Math.exp(-i/(ctx.sampleRate*0.035));
        var src=ctx.createBufferSource();src.buffer=buf;var hp=ctx.createBiquadFilter();hp.type="highpass";hp.frequency.value=5200;
        var g=ctx.createGain();g.gain.value=0.45;src.connect(hp);hp.connect(g);g.connect(ctx.destination);src.start(t0);
      }
      for(var sp=0;sp<16;sp++)sparkles.push({x:(Math.random()-0.5)*240,y:72,vx:(Math.random()-0.5)*4,vy:1.5+Math.random()*3,life:1.2,col:"#38bdf8",sz:4});
    }else if(kind==="fanfare"){
      [{f:523.25,t:0,d:0.13},{f:659.25,t:0.12,d:0.13},{f:783.99,t:0.24,d:0.14},{f:1046.5,t:0.38,d:0.65}].forEach(function(n){
        var o=ctx.createOscillator(),g=ctx.createGain();o.type="triangle";o.frequency.setValueAtTime(n.f,now+n.t);
        g.gain.setValueAtTime(0.001,now+n.t);g.gain.linearRampToValueAtTime(0.28,now+n.t+0.02);g.gain.exponentialRampToValueAtTime(0.001,now+n.t+n.d);
        o.connect(g);g.connect(ctx.destination);o.start(now+n.t);o.stop(now+n.t+n.d+0.03);
      });
      for(var sp=0;sp<26;sp++)sparkles.push({x:(Math.random()-0.5)*300,y:75,vx:(Math.random()-0.5)*5,vy:1.5+Math.random()*3.5,life:1.5,col:"#f472b6",sz:4.5});
    }
  }catch(e){}
}
playLockBtn.onclick=function(){playLockBtn.style.display="none";if(audio.readyState<2){audio.oncanplay=function(){audio.oncanplay=null;if(!window.isPreAnalyzing&&!window.isPreCount)audio.play().catch(function(){});};}var pp=audio.play();if(pp&&pp.catch)pp.catch(function(){playLockBtn.style.display="none";setTimeout(function(){if(currentSongId&&audio&&audio.paused&&!window.isPreAnalyzing&&!window.isPreCount)audio.play().catch(function(){});},500);});};
async function startSong(song){
  currentSongId=song.uid||song.id;window.isPreAnalyzing=true;window.isPreCount=false;lyricOffset=0;qrBox.style.display="none";playLockBtn.style.display="none";resetStats();
  var oldOv=document.getElementById("kResOv");if(oldOv)oldOv.remove();
  if(typeof song.scoring==="boolean")applyScoringMode(song.scoring);if(typeof song.keyShift==="number"){keyShift=song.keyShift;tvKey.textContent=keyShift===0?"原曲キー":(keyShift>0?"キー +"+keyShift:"キー "+keyShift);}if(typeof song.synthVocal==="boolean"||typeof song.synthVocal==="string")isSynthVocal=song.synthVocal;currentGuideVisible=(song.guideVisible!==false);barWrap.style.display=currentGuideVisible?"block":"none";tvStatus.textContent="演奏準備中 ("+song.reservedBy+")";tvTitle.textContent=song.title;tvArtist.textContent=song.artist;
  lyrCur._lineRef=null;lyrCur.textContent="";lyrNxt._lineRef=null;lyrNxt.textContent="";lyrSubNext.textContent="";
  tcBadge.textContent="♪ 予約: "+(song.reservedBy||"1P")+" ♪";tcTitle.textContent=song.title;tcArtist.textContent=song.artist||"---";titleCard.style.display="flex";
  tvRawId=song.id;tvAppliedKey=keyShift;window.tvBaseOffset=0;tvBaseOffset=0;var streamUrl="/api/stream/"+song.id+(keyShift!==0?("?key="+keyShift):"");
  setupAudio();audio.src=streamUrl;audio.load();
  
  if(tcLyrInfo)tcLyrInfo.textContent="⏳ 歌詞フォーマットを確認中...";var lyrPref=encodeURIComponent(song.lyricFormat||"auto");var lyrP=fetch("/api/lyrics/"+song.id+"?prefer="+lyrPref).then(function(r){return r.json();}).then(function(d){lyricsData=parseLyrics(d.raw);var isElrc=lyricsData.some(function(x){return !x.empty&&x.words&&x.words.length>0;});var hasLyr=lyricsData.some(function(x){return !x.empty;});if(tcLyrInfo)tcLyrInfo.textContent=isElrc?"🎤 歌詞表示：1文字ずつ色が変わります（カラオケ店と同じワイプ表示）":(hasLyr?"📄 歌詞表示：1行ずつ色が変わります（歌う行ごとに歌詞を表示）":"🎵 歌詞表示：歌詞データなし（メロディガイド採点モード）");}).catch(function(){lyricsData=new Array();if(tcLyrInfo)tcLyrInfo.textContent="🎵 歌詞表示：歌詞データなし（メロディガイド採点モード）";});
  var minP=new Promise(function(r){setTimeout(r,1100);});
  await Promise.all(new Array(lyrP,Promise.race([preAnalyzeSong(streamUrl,song.title,song.artist),new Promise(function(r){setTimeout(r,3500);})]),minP));window.isPreAnalyzing=false;
  if(currentSongId!==(song.uid||song.id))return;
  
  if(currentSongId!==(song.uid||song.id))return;
  titleCard.style.display="none";barWrap.style.display=currentGuideVisible?"block":"none";
  var firstLyr=lyricsData.find(function(x){return !x.empty;});
  if(firstLyr&&firstLyr.time<4.0){
    window.isPreCount=true;
    var needWait=Math.max(1.5,4.0-firstLyr.time),endTs=Date.now()+needWait*1000;
    tvStatus.textContent="♪ 歌い出し準備中（予約: "+song.reservedBy+"）";
    lyrCur.style.display="block";lyrCur.style.textAlign="left";lyrCur.style.color="#38bdf8";
    lyrNxt.style.display="block";lyrNxt.style.textAlign="right";drawWipe(lyrNxt,firstLyr,-1,"#ffffff","#fde047");
    while(Date.now()<endTs){
      if(currentSongId!==(song.uid||song.id)){window.isPreCount=false;window.isPreAnalyzing=false;return;}
      var remSec=Math.max(0,(endTs-Date.now())/1000),totRem=remSec+firstLyr.time;
      lyrCur.textContent="♪ イントロ（残り "+Math.max(1,Math.ceil(totRem))+"秒）";
      lyrSubNext.style.display="block";lyrSubNext.textContent=(totRem<=1.1)?"●":((totRem<=2.2)?"● ●":"● ● ●");
      await new Promise(function(r){setTimeout(r,60);});
    }
    window.isPreCount=false;
  }
  audio.muted=false;if(audio.currentTime>0.05&&isFinite(audio.duration))try{audio.currentTime=0;}catch(e){}
  tvStatus.textContent="♪ 演奏中（予約: "+song.reservedBy+"）";if(!lyricsData.length)lyrCur.textContent=song.title;
  updTvRtcStat();
    if(audio.readyState<2){audio.oncanplay=function(){audio.oncanplay=null;if(!window.isPreAnalyzing&&!window.isPreCount)audio.play().catch(function(){});};}var pp=audio.play();if(pp&&pp.catch)pp.catch(function(){playLockBtn.textContent="▶ 画面クリック または スペースキーで再生開始";playLockBtn.style.display="block";setTimeout(function(){if(currentSongId&&audio&&audio.paused&&!window.isPreAnalyzing&&!window.isPreCount)audio.play().then(function(){playLockBtn.style.display="none";}).catch(function(){});},500);});
}
function applyScoringMode(en){scoringEnabled=!!en;if(bSideSc&&bSideSc._lbl)bSideSc._lbl.textContent="精密採点:"+(scoringEnabled?"ON":"OFF");wiredRow.style.display=scoringEnabled?"grid":"none";micRow.style.display=scoringEnabled?"grid":"none";barWrap.style.display=(currentGuideVisible&&currentSongId)?"block":"none";updTvRtcStat();}
function sendWS(o){if(ws&&ws.readyState===1)ws.send(JSON.stringify(o));}
function connectWS(){
  var proto=location.protocol==="https:"?"wss:":"ws:";ws=new WebSocket(proto+"//"+location.host);
  ws.binaryType="arraybuffer";ws.onmessage=function(ev){if(ev.data instanceof ArrayBuffer)return;
    var d=JSON.parse(ev.data);
    if(d.type==="STATE"){wiiuActive=!!d.wiiuConnected;if(wiiuRow)wiiuRow.style.display=wiiuActive?"grid":"none";
      if(typeof d.synthVocal==="boolean"||typeof d.synthVocal==="string")isSynthVocal=d.synthVocal;if(typeof d.scoringEnabled==="boolean")applyScoringMode(d.scoringEnabled);if(typeof d.guideVisible==="boolean"){currentGuideVisible=d.guideVisible;if(currentSongId)barWrap.style.display=currentGuideVisible?"block":"none";}
      if(typeof d.volume==="number"&&audio)audio.volume=Math.max(0,Math.min(1,d.volume/100));
      keyShift=d.keyShift||0;applyTvKeyShift(keyShift);tvKey.textContent=keyShift===0?"原曲キー":(keyShift>0?"キー +"+keyShift:"キー "+keyShift);
      var q=d.queue||new Array();tvNext.textContent=q.length?("次の予約: "+q.at(0).title):"次の予約: なし";
      if(typeof d.micEnabled==="boolean"){tvMicOn=d.micEnabled;updTvRtcStat();}if(typeof d.micVolume==="number"){tvMicVol=Math.max(0,Math.min(1,d.micVolume/100));updTvRtcStat();}if(d.currentSong&&(d.currentSong.uid||d.currentSong.id)!==currentSongId)startSong(d.currentSong);
      else if(!d.currentSong){currentSongId=null;titleCard.style.display="none";barWrap.style.display="none";lyrNxt.style.display="none";lyrSubNext.style.display="none";lyrCur.style.textAlign="center";qrBox.style.display="flex";audio.pause();tvStatus.textContent="待機中";tvTitle.textContent="---";tvArtist.textContent="---";lyrCur.textContent="♪ スマモクから曲を選んでスタート ♪";}
    }else if(d.type==="RTC_OFFER"&&d.player&&d.offer){handleTvRtcOffer(d.player,d.offer);}else if(d.type==="RTC_ICE"&&d.target==="TV"&&d.player&&d.candidate){var tpc=tvPeers[d.player];if(tpc&&tpc._rd)tpc.addIceCandidate(new RTCIceCandidate(d.candidate)).catch(function(){});else{if(!tvIceQ[d.player])tvIceQ[d.player]=new Array();tvIceQ[d.player].push(d.candidate);}}else if(d.type==="RTC_STOP"&&d.player){if(tvPeers[d.player]){try{tvPeers[d.player].close();}catch(e){}}delete tvPeers[d.player];if(tvAudios[d.player])tvAudios[d.player].srcObject=null;updTvRtcStat();}else if(d.type==="PITCH_UPDATE"){
      var tNow=Date.now(),so=d.data||d,prev=players[d.player],m=(typeof so.midi==="number")?so.midi:null;
      if(m===null&&prev&&prev.midi!==null&&(tNow-prev.lastValidTs)<500&&(so.rms||0)>0.0003){m=prev.midi;}
      players[d.player]={midi:m,rms:so.rms||0,ts:tNow,localTs:tNow,lastValidTs:(typeof so.midi==="number")?tNow:(prev?prev.lastValidTs:0)};
      if(m!==null&&audio&&!audio.paused&&stats[d.player]&&isSingableTime(audio.currentTime)){
        var curIx=Math.floor(((audio.currentTime||0)+(window.tvBaseOffset||0))/preStep),st=stats[d.player];
        st.joined=true;
        var rawR=(curIx<preGuide.length)?preGuide.at(curIx):null;
        var er=(rawR!==null)?(rawR+keyShift):m;
        var hitOk=(Math.abs(signedDiff(er,m))<=1.15);
        var fromIx=(st.lastStep>=0&&(curIx-st.lastStep)<=15)?(st.lastStep+1):curIx;
        if(fromIx>curIx)fromIx=curIx;
        for(var k=fromIx;k<=curIx;k++){userTrack[d.player][k]={m:m,hit:hitOk};}
        st.lastStep=curIx;
      }
    }else if(d.type==="SHOW_JOIN_PIN"){
      window._pinActive=true;if(window._pinTimer)clearTimeout(window._pinTimer);
      if(typeof qrPinLbl!=="undefined"){qrPinLbl.textContent=(d.isAdmin?"⚠️ 管理者PIN: ":"🔑 入室PIN: ")+d.pin+"（60秒有効）";qrPinLbl.style.background="#ef4444";qrPinLbl.style.color="#fff";}
      if(!window._pinPop){window._pinPop=el("div","position:fixed;top:24px;left:50%;transform:translateX(-50%);z-index:9999;background:#0f172a;border:3px solid #fde047;border-radius:18px;padding:18px 34px;text-align:center;box-shadow:0 12px 40px rgba(0,0,0,0.85);",null,document.body);window._pinTit=el("div","font-size:14px;font-weight:900;color:#fde047;margin-bottom:6px;","",window._pinPop);window._pinBig=el("div","font-size:48px;font-weight:900;letter-spacing:10px;color:#fff;background:#09090b;border:2px solid #38bdf8;border-radius:12px;padding:6px 20px;","",window._pinPop);window._pinSub=el("div","font-size:13px;font-weight:bold;color:#cbd5e1;margin-top:8px;","",window._pinPop);}if(window._pinTit){window._pinTit.textContent=d.isAdmin?"⚠️ 管理画面へのアクセスが検知されました（心当たりがない場合は入力しないでください）":"📱 スマホでQRコードが読み取られました";window._pinTit.style.color=d.isAdmin?"#fca5a5":"#fde047";}if(window._pinPop){window._pinPop.style.borderColor=d.isAdmin?"#ef4444":"#fde047";}if(window._pinSub){window._pinSub.textContent=d.isAdmin?"管理者画面に上記の4桁PINを入力してください（60秒有効）":"スマホ画面に上記の4桁PINを入力してください（60秒有効）";}
      window._pinBig.textContent=d.pin;window._pinPop.style.display="block";
      window._pinTimer=setTimeout(function(){window._pinActive=false;if(window._pinPop)window._pinPop.style.display="none";if(typeof qrPinLbl!=="undefined"){qrPinLbl.textContent="🔑 入室PIN: QR読取後に表示";qrPinLbl.style.background="#fde047";qrPinLbl.style.color="#0f172a";}},(d.sec||60)*1000);
    }else if(d.type==="HIDE_JOIN_PIN"){
      window._pinActive=false;if(window._pinTimer)clearTimeout(window._pinTimer);if(window._pinPop)window._pinPop.style.display="none";
      if(typeof qrPinLbl!=="undefined"){qrPinLbl.textContent="🔑 入室PIN: QR読取後に表示";qrPinLbl.style.background="#fde047";qrPinLbl.style.color="#0f172a";}
    }else if(d.type==="PCM_AUDIO"){playTvPcm(d);}else if(d.type==="QR_REFRESH"){refreshTvQr(d.token);}else if(d.type==="CMD"){
      if(d.cmd==="RESTART"){audio.currentTime=0;audio.play();resetStats();}
      else if(d.cmd==="TOGGLE_PAUSE"){if(audio.paused)audio.play();else audio.pause();}
      else if(d.cmd==="STOP"){audio.pause();if(typeof startFinalScoringSequence==="function"&&scoringEnabled){startFinalScoringSequence();}else{showResult();}}
      else if(d.cmd==="SEEK"&&typeof d.time==="number"){
  var nowTs=Date.now();
  if(window._lastTvSeekAt&&(nowTs-window._lastTvSeekAt)<300)return;
  window._lastTvSeekAt=nowTs;
  var wasPlaying=!audio.paused;
  if(tvRawId){
    window.tvBaseOffset=d.time;tvBaseOffset=d.time;
    audio.pause();
    audio.oncanplay=function(){
      audio.oncanplay=null;
      if(wasPlaying){
        var p=audio.play();
        if(p&&p.catch)p.catch(function(){audio.muted=true;audio.play().then(function(){setTimeout(function(){audio.muted=false;},150);}).catch(function(){});});
      }
      emitTvTimeUpdate(true);
    };
    audio.src="/api/stream/"+tvRawId+"?key="+tvAppliedKey+"&t="+d.time.toFixed(2);
    audio.load();
    emitTvTimeUpdate(true);
  }else{
    window.tvBaseOffset=0;tvBaseOffset=0;audio.currentTime=d.time;emitTvTimeUpdate(true);
  }
}
      else if(d.cmd==="TOGGLE_QR"){qrBox.style.display=(qrBox.style.display==="none")?"flex":"none";}
      else if(d.cmd==="CLOSE_RESULT"){closeResultAndNext();}
      else if(d.cmd==="LYRIC_OFFSET"){lyricOffset=Number(d.value)||0;tickTv();}else if(d.cmd==="SKIP_INTRO"){skipToFirstLyric();}else if(d.cmd==="PLAY_SE"){playPartySe(d.value);}else if(d.cmd==="SET_SYNTH"){isSynthVocal=(d.value===true)?"vocaloid":((d.value===false)?"normal":(d.value||"auto"));if(!applyCachedPitchMode(isSynthVocal)&&tvRawId)preAnalyzeSong("/api/stream/"+tvRawId,tvTitle.textContent,tvArtist.textContent);else tickTv();}
    }
  };
  ws.onopen=function(){sendWS({type:"RTC_REQ"});};ws.onclose=function(){setTimeout(connectWS,1000);};
}
connectWS();
var _lastTuSend=0;
function emitTvTimeUpdate(force){
  if(!audio)return;
  var now=Date.now();
  if(!force&&now-_lastTuSend<600)return;
  _lastTuSend=now;
  var cur=(audio.currentTime||0)+(window.tvBaseOffset||0);
  var d0=(audio.duration&&isFinite(audio.duration))?audio.duration:0;
  fetch("/api/time_update",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({current:cur,duration:d0})}).catch(function(){});
}
if(audio){audio.addEventListener("timeupdate",function(){if(!audio.paused)emitTvTimeUpdate(false);});}
setInterval(function(){if(audio&&!audio.paused&&((audio.currentTime||0)>0.02||(window.tvBaseOffset||0)>0))emitTvTimeUpdate(false);},400);
function signedDiff(r,u){var d=(u-r)%12;if(d>6)d-=12;if(d<-6)d+=12;return d;}function bestRef(ix,u){var b=null,bd=99;for(var o=-4;o<=4;o++){var k=ix+o;if(k>=0&&k<preCands.length&&isSingableTime(k*preStep)){var cl=preCands.at(k);if(cl){for(var ci=0;ci<cl.length;ci++){var r=cl.at(ci)+keyShift,df=signedDiff(r,u),ad=Math.abs(df)+Math.abs(o)*0.08+ci*0.05;if(ad<bd){bd=ad;b=u-df;}}}}}var maxBd=isVocalTrack?2.8:3.0;return(b!==null&&bd<=maxBd)?b:null;}
function calcTechBonus(v,s,k,f){var b=Math.min(3.0,(v||0)*0.35)+Math.min(2.0,(s||0)*0.18)+Math.min(0.9,(k||0)*0.30)+Math.min(0.9,(f||0)*0.30);return Math.min(6.0,Math.round(b*1000)/1000);}function calcScore(st){if(st.frames<6)return null;var offMul=isVocalTrack?1.0:1.04,offAdd=isVocalTrack?0.0:0.02;var pR=Math.min(1,(st.pitchSum/st.frames)*1.02*offMul+0.02+offAdd),sR=Math.min(1,(st.stable/st.frames)*1.05*(isVocalTrack?1.0:1.03)+0.10+(isVocalTrack?0:0.02)),eP=8.0;if(st.rmsList.length>10){var sp=Math.min(1,(Math.max.apply(null,st.rmsList)-Math.min.apply(null,st.rmsList))/0.09);eP=7.2+sp*2.8;}var rP=6.2+(st.rhyTot>0?Math.min(1,(st.rhyHit/st.rhyTot)*1.20):0.90)*1.8,tP=Math.min(5,(st.vib*1.4+st.sha*1.0+(st.kob||0)*1.3+(st.fall||0)*1.2)*0.45+1.6+(isVocalTrack?0:0.2));var aud=st._finalAudit||{pAdd:0,sAdd:0,eAdd:0,totAdd:0};pR=Math.min(1,pR+aud.pAdd);sR=Math.min(1,sR+aud.sAdd);eP=Math.min(10,eP+aud.eAdd);var baseTot=Math.min(100,pR*65+sR*12+eP+rP+tP+(isVocalTrack?0:0.8)+aud.totAdd);var bonus=calcTechBonus(st.vib,st.sha,st.kob,st.fall);return{total:Math.min(100,baseTot+bonus),baseTotal:baseTot,bonus:bonus,pPct:Math.round(pR*100),sPct:Math.round(sR*100),ePct:Math.round(eP*10),rPct:Math.round((rP/8)*100),vib:st.vib,sha:st.sha};}
var prevRef=null;
function tickTv(){
  var now=Date.now();
  SLOTS.forEach(function(p){var inf=players[p],c=micCards[p],on=inf&&(now-(inf.localTs||inf.ts))<2000;if(on){var pct=Math.min(100,Math.round((inf.rms||0)*650)),sg=inf.midi!==null&&pct>5;c.box.style.borderColor=sg?COLORS[p]:"#44403c";c.lbl.style.color=COLORS[p];c.fill.style.width=pct+"%";if(sg){var rd=Math.round(inf.midi);c.txt.textContent=NOTES.at(((rd%12)+12)%12);c.txt.style.color="#fde047";}else{c.txt.textContent="待機";c.txt.style.color="#a8a29e";}}else{c.box.style.borderColor="#27272a";c.lbl.style.color="#94a3b8";c.fill.style.width="0%";c.txt.textContent="OFF";c.txt.style.color="#71717a";}var d=calcScore(stats[p]);scRows[p].val.textContent=d?(d.total.toFixed(3)+" 点"):"--.--- 点";});
  var t=(audio.currentTime||0)+(window.tvBaseOffset||0),isInst=false,nxtT=null;
  if(!window.isPreCount&&!audio.paused&&lyricsData.length>0){
    var lt=t+lyricOffset;
    lyrCur.style.display="block";lyrNxt.style.display="block";lyrSubNext.style.display="block";
    var actM=null,actF=null,actS=null,nxtS=null,actEmpty=null;
    for(var i=0;i<lyricsData.length;i++){var it=lyricsData.at(i);if(it.time<=lt){if(it.empty){actM=null;actF=null;actS=null;actEmpty=it;}else if(it.part===1){actM=it;actS=null;actEmpty=null;}else if(it.part===2){actF=it;actS=null;actEmpty=null;}else{actS=it;actM=null;actF=null;actEmpty=null;}}else{if(!nxtS&&!it.empty){nxtS=it;nxtT=it.time;}if(it.time>lt+0.5)break;}}
    var ne=lyricsData.filter(function(x){return !x.empty;});
    var shortGap=actEmpty&&nxtS&&((actEmpty.endTime-actEmpty.time)<4.5);
    if(actM||actF){lyrCur.style.textAlign="left";lyrNxt.style.textAlign="right";drawWipe(lyrCur,actM,lt,"#ffffff","#38bdf8");drawWipe(lyrNxt,actF,lt,"#fce7f3","#fb7185");lyrSubNext.textContent="";}
    else if(actS){var idx=ne.indexOf(actS),nl=(idx>=0&&idx+1<ne.length)?ne.at(idx+1):null,shN=(nl&&(nl.time-lt)<=3)?nl:null;var cLit=actS.part===1?"#38bdf8":(actS.part===2?"#f472b6":"#fde047"),nLit=shN?(shN.part===1?"#38bdf8":(shN.part===2?"#f472b6":"#fde047")):"#fde047";lyrCur.style.textAlign="left";lyrNxt.style.textAlign="right";if(idx%2===0){drawWipe(lyrCur,actS,lt,"#ffffff",cLit);drawWipe(lyrNxt,shN,-1,"#e2e8f0",nLit);}else{drawWipe(lyrNxt,actS,lt,"#ffffff",cLit);drawWipe(lyrCur,shN,-1,"#e2e8f0",nLit);}lyrSubNext.textContent="";}
    else if(shortGap){var idx=ne.indexOf(nxtS),nl=(idx>=0&&idx+1<ne.length)?ne.at(idx+1):null;lyrCur.style.textAlign="left";lyrNxt.style.textAlign="right";if(idx%2===0){drawWipe(lyrCur,nxtS,-1,"#ffffff","#fde047");drawWipe(lyrNxt,nl,-1,"#e2e8f0","#fde047");}else{drawWipe(lyrNxt,nxtS,-1,"#ffffff","#fde047");drawWipe(lyrCur,nl,-1,"#e2e8f0","#fde047");}lyrSubNext.textContent="";}
    else{isInst=true;lyrCur.style.textAlign="left";lyrNxt.style.textAlign="right";if(nxtT!==null){var rem=nxtT-lt;lyrCur._lineRef=null;lyrCur.style.color="#38bdf8";lyrCur.textContent=((ne.length>0&&lt<ne.at(0).time)?"♪ イントロ":"♪ 間奏")+"（残り "+Math.max(1,Math.ceil(rem))+"秒）";lyrSubNext.textContent=(rem<=3.2)?(rem<=1?"●":(rem<=2?"● ●":"● ● ●")):"";drawWipe(lyrNxt,(nxtS&&rem<=3)?nxtS:null,-1,"#ffffff","#fde047");}else{lyrCur._lineRef=null;lyrCur.textContent="♪ アウトロ";lyrNxt._lineRef=null;lyrNxt.textContent="";lyrSubNext.textContent="";}}
  }
  var curPart=0;if(lyricsData&&lyricsData.length){for(var pi=0;pi<lyricsData.length;pi++){if(lyricsData[pi].time<=t&&!lyricsData[pi].empty)curPart=lyricsData[pi].part||0;else if(lyricsData[pi].time>t)break;}}

  var singOk=(!isInst&&isSingableTime(t)),stepIdx=Math.floor(t/preStep),rawRef=(!isInst&&singOk&&stepIdx<preGuide.length)?preGuide.at(stepIdx):null;
  var sMidis=new Array();SLOTS.forEach(function(p){var inf=players[p];if(inf&&(now-(inf.localTs||inf.ts))<800&&inf.midi!==null)sMidis.push(inf.midi);});
  if(!isInst&&singOk&&rawRef===null&&sMidis.length>0){rawRef=(sMidis.reduce(function(a,b){return a+b;},0)/sMidis.length)-keyShift;if(stepIdx<preGuide.length)preGuide[stepIdx]=rawRef;}
  if(rawRef!==null){var rd=Math.round(rawRef+keyShift);refNote.textContent="ガイド音程: "+NOTES.at(((rd%12)+12)%12)+(Math.floor(rd/12)-1);}else{refNote.textContent=(!singOk||isInst)?("ガイド音程: "+((lt<lyricsData.at(0).time)?"イントロ":(nxtT!==null?"間奏":"アウトロ"))+"（採点対象外）"):"ガイド音程: 休符";}
  var refM=(rawRef!==null)?(rawRef+keyShift):null;
  if(!audio.paused){
    var onset=(refM!==null&&(prevRef===null||Math.abs(refM-prevRef)>1.5));
    SLOTS.forEach(function(p){
      var inf=players[p],st=stats[p];if(onset)st.rhyTot++;
      if(inf&&(now-(inf.localTs||inf.ts))<2000&&inf.midi!==null){
        st.joined=true;
        if(singOk){
          var br2=bestRef(stepIdx,inf.midi);var er=(br2!==null)?br2:((refM!==null)?refM:inf.midi);
          var pWt=1.0;if(curPart===1){pWt=(p==="1P"||p==="MIC1")?1.0:0.45;}else if(curPart===2){pWt=(p==="2P"||p==="MIC2")?1.0:0.45;}st.frames+=pWt;if(inf.rms)st.rmsList.push(inf.rms);
          var df=signedDiff(er,inf.midi),ad=Math.abs(df);
          var maxAd=isVocalTrack?2.4:2.6;if(ad<=maxAd)st.pitchSum+=Math.max(0.15,1-(ad/maxAd)*0.85)*pWt;
          if(st.diffs.length>0&&Math.abs(df-st.diffs.at(st.diffs.length-1))<0.22&&ad<1.1)st.stable++;
          if(onset)st.rhyHit++;
          if(st.vibCd>0)st.vibCd--;if(st.kobCd>0)st.kobCd--;if(st.fallCd>0)st.fallCd--;
          if((st.silent||onset)&&df<=-0.55&&df>=-3.2){st.shaArmed=true;st.shaLow=df;}
          else if(st.shaArmed){if(ad<=0.65&&(df-st.shaLow)>=0.55){st.sha++;st.shaArmed=false;techMarks.push({ix:stepIdx,m:inf.midi,t:"↗しゃくり",bg:"#ec4899"});}else if(df<-3.5||st.diffs.length>6){st.shaArmed=false;}}
          var dLen=st.diffs.length;
          if(dLen>=3&&st.kobCd===0){var p2=st.diffs.at(dLen-2),p1=st.diffs.at(dLen-1);if(Math.abs(p2)<0.7&&(p1-p2)>=0.75&&(p1-p2)<=2.4&&Math.abs(df-p2)<0.65){st.kob++;st.kobCd=14;techMarks.push({ix:stepIdx,m:inf.midi,t:"⤴こぶし",bg:"#f97316"});}}
          if(dLen>=3&&st.fallCd===0){var f2=st.diffs.at(dLen-2),f1=st.diffs.at(dLen-1);if(Math.abs(f2)<0.6&&f1<-0.55&&df<-1.1&&df>=-3.8&&(f1-df)>=0.45){st.fall++;st.fallCd=16;techMarks.push({ix:stepIdx,m:inf.midi,t:"↘フォール",bg:"#10b981"});}}
          st.diffs.push(df);if(st.diffs.length>14)st.diffs.shift();
          if(st.diffs.length>=9&&st.vibCd===0&&ad<1.5){var sc=0,mn=99,mx=-99;for(var k=1;k<st.diffs.length;k++){var v0=st.diffs.at(k-1),v1=st.diffs.at(k);if(v1<mn)mn=v1;if(v1>mx)mx=v1;if(k>=2&&(v0-st.diffs.at(k-2))*(v1-v0)<0)sc++;}var amp=mx-mn;if(sc>=4&&amp>=0.24&&amp<=1.7){st.vib++;st.vibCd=20;techMarks.push({ix:stepIdx,m:inf.midi,t:"〜ビブラート",bg:"#0284c7"});}}
          var isHit=(ad<=(isVocalTrack?1.15:1.25));
          if(isHit){secEval.hits++;if(Math.random()<0.7)sparkles.push({x:0,y:inf.midi,vx:-1.2-Math.random()*2.2,vy:(Math.random()-0.5)*2.4,life:1.0,col:COLORS[p],sz:2.5+Math.random()*2.5});}
          secEval.tot++;
          var sFrom=(typeof st.lastStep==="number"&&st.lastStep>=0&&(stepIdx-st.lastStep)<=12)?(st.lastStep+1):stepIdx;
          if(sFrom>stepIdx)sFrom=stepIdx;
          for(var fx=sFrom;fx<=stepIdx;fx++){userTrack[p][fx]={m:inf.midi,hit:isHit};}
          st.lastStep=stepIdx;
        }
        st.silent=false;
      }else{st.silent=true;st.lastStep=-1;}
    });
  }
  prevRef=refM;
  var curBlk=Math.floor(stepIdx/120);
  if(singOk&&!audio.paused&&curBlk>secEval.lastBlk){
    if(secEval.lastBlk>=0&&secEval.tot>=8){
      var rt=secEval.hits/secEval.tot;
      var ev=rt>=0.85?{t:"🌈 PERFECT!!",c1:"#f472b6",c2:"#38bdf8"}:(rt>=0.68?{t:"✨ EXCELLENT!",c1:"#f59e0b",c2:"#fde047"}:(rt>=0.50?{t:"🔥 GOOD!",c1:"#ef4444",c2:"#fb923c"}:{t:"💧 FIGHT!",c1:"#0284c7",c2:"#38bdf8"}));
      secEval.banner={t:ev.t,c1:ev.c1,c2:ev.c2,life:1.0};
      for(var sp=0;sp<26;sp++){var ang=(Math.PI*2*sp)/26,spd=1.5+Math.random()*3.5;sparkles.push({x:0,y:68,vx:Math.cos(ang)*spd,vy:Math.sin(ang)*spd,life:1.3,col:sp%2===0?ev.c1:ev.c2,sz:3.5});}
    }
    secEval.lastBlk=curBlk;secEval.hits=0;secEval.tot=0;
  }
  if(bgCtx&&bgStageOn){
    var bw=bgCanvas.width,bh=bgCanvas.height,tm=now*0.001,en=0;
    SLOTS.forEach(function(p){if(players[p]&&(now-(players[p].localTs||players[p].ts))<600)en=Math.max(en,players[p].rms||0);});
    var pulse=(!audio.paused)?(0.16+Math.min(0.42,en*4.2)+Math.abs(Math.sin(tm*2.3))*0.10):0.09;
    bgCtx.clearRect(0,0,bw,bh);
    for(var b=0;b<3;b++){var bx=bw*(0.20+b*0.30)+Math.sin(tm*(0.65+b*0.25))*120;var g=bgCtx.createRadialGradient(bx,0,12,bx,bh*0.88,bw*0.38);g.addColorStop(0,"hsla("+(195+b*55+Math.sin(tm)*22)+",92%,65%,"+pulse+")");g.addColorStop(1,"rgba(15,23,42,0)");bgCtx.fillStyle=g;bgCtx.fillRect(0,0,bw,bh);}
    for(var i=0;i<bgPts.length;i++){var pt=bgPts.at(i);pt.y-=pt.sp*(1+pulse*3.2);pt.x+=Math.sin(tm+i)*0.5;if(pt.y<-10){pt.y=bh+10;pt.x=Math.random()*bw;}bgCtx.fillStyle="hsla("+pt.hue+",95%,76%,"+(0.22+pulse*0.85)+")";bgCtx.beginPath();bgCtx.arc(pt.x,pt.y,pt.r*(1+pulse*0.75),0,Math.PI*2);bgCtx.fill();}
  }
  var W=canvas.width,H=canvas.height;ctx.clearRect(0,0,W,H);ctx.strokeStyle="rgba(255,255,255,0.09)";for(var i=1;i<=5;i++){ctx.beginPath();ctx.moveTo(0,(H/6)*i);ctx.lineTo(W,(H/6)*i);ctx.stroke();}
  var past=70,fut=50,sw=W/(past+fut),cx=past*sw;ctx.strokeStyle="#facc15";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cx,0);ctx.lineTo(cx,H);ctx.stroke();
  var visMin=999,visMax=-999;
  for(var vo=-past;vo<fut;vo++){var vix=stepIdx+vo;if(vix>=0&&vix<preGuide.length&&preGuide[vix]!=null&&isSingableTime(vix*preStep)){var vm=preGuide.at(vix)+keyShift;if(vm<visMin)visMin=vm;if(vm>visMax)visMax=vm;}}
  var targetMid=(visMin<=visMax)?((visMin+visMax)*0.5):64;
  if(typeof window._barMid!=="number"||!isFinite(window._barMid))window._barMid=targetMid;
  window._barMid+=(targetMid-window._barMid)*0.12;
  var halfSpan=15.0,minMidi=window._barMid-halfSpan,maxMidi=window._barMid+halfSpan;
  function toY(m){var norm=(m-minMidi)/(maxMidi-minMidi);if(norm<0)norm=0;if(norm>1)norm=1;return H-16-norm*(H-32);}
  for(var o=-past;o<fut;o++){var ix=stepIdx+o;if(ix>=0&&ix<preGuide.length&&preGuide[ix]!=null&&isSingableTime(ix*preStep)){ctx.fillStyle=o<=0?"rgba(255,255,255,0.25)":"rgba(255,255,255,0.50)";ctx.fillRect((o+past)*sw,toY(preGuide.at(ix)+keyShift)-5.5,sw+0.5,11);}}
  SLOTS.forEach(function(p){
    var pX=null,pY=null;
    for(var o=-past;o<=0;o++){
      var ix=stepIdx+o,u=userTrack[p]&&userTrack[p][ix];
      if(u&&u.m!==null){
        var ux=(o+past)*sw,uy=toY(u.m);
        ctx.fillStyle=COLORS[p];
        ctx.fillRect(ux-0.5,uy-3.5,sw+1.5,7);
        if(pX!==null&&Math.abs(uy-pY)<26){ctx.strokeStyle=COLORS[p];ctx.lineWidth=u.hit?9:6;ctx.beginPath();ctx.moveTo(pX,pY);ctx.lineTo(ux+sw*0.5,uy);ctx.stroke();if(u.hit){ctx.strokeStyle="rgba(255,255,255,0.65)";ctx.lineWidth=2;ctx.stroke();}}
        pX=ux+sw*0.5;pY=uy;
      }else{pX=null;}
    }
    var inf=players[p];if(inf&&(now-(inf.localTs||inf.ts))<=2000&&inf.midi!==null){var y=toY(inf.midi);ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(cx,y,6,0,Math.PI*2);ctx.fill();ctx.strokeStyle=COLORS[p];ctx.lineWidth=3;ctx.stroke();}
  });
  for(var si=sparkles.length-1;si>=0;si--){var sp=sparkles.at(si);sp.x+=sp.vx;sp.life-=0.04;if(sp.life<=0){sparkles.splice(si,1);continue;}var sx=cx+sp.x,sy=toY(sp.y)+sp.vy*(1.3-sp.life)*14;ctx.save();ctx.globalAlpha=Math.min(1,sp.life);ctx.fillStyle=sp.col;ctx.beginPath();ctx.arc(sx,sy,sp.sz,0,Math.PI*2);ctx.fill();ctx.restore();}
  if(secEval.banner&&secEval.banner.life>0){var bn=secEval.banner;bn.life-=0.018;ctx.save();ctx.globalAlpha=Math.min(1,bn.life*1.5);var grd=ctx.createLinearGradient(W-250,12,W-16,46);grd.addColorStop(0,bn.c1);grd.addColorStop(1,bn.c2);ctx.fillStyle=grd;ctx.beginPath();ctx.roundRect(W-250,12,234,34,17);ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.stroke();ctx.fillStyle="#fff";ctx.font="900 16px sans-serif";ctx.textAlign="center";ctx.fillText(bn.t,W-133,35);ctx.restore();}
  ctx.font="bold 11px sans-serif";ctx.textAlign="center";for(var mIdx=techMarks.length-1;mIdx>=0;mIdx--){var mk=techMarks.at(mIdx),doff=mk.ix-stepIdx;if(doff<-past){techMarks.splice(mIdx,1);continue;}if(doff<=0){var mx=(doff+past)*sw,my=Math.max(16,toY(mk.m)-16),bw=ctx.measureText(mk.t).width+10;ctx.fillStyle=mk.bg;ctx.beginPath();ctx.roundRect(mx-bw*0.5,my-11,bw,16,8);ctx.fill();ctx.fillStyle="#fff";ctx.fillText(mk.t,mx,my+1);}}var tv=0,ts=0,tk=0,tf=0;SLOTS.forEach(function(p){if(stats[p].joined){tv+=stats[p].vib;ts+=stats[p].sha;tk+=(stats[p].kob||0);tf+=(stats[p].fall||0);}});var maxB=0;SLOTS.forEach(function(p){if(stats[p].joined){var pb=calcTechBonus(stats[p].vib,stats[p].sha,stats[p].kob,stats[p].fall);if(pb>maxB)maxB=pb;}});techBar.textContent="〜 ビブラート "+tv+"回 ／ ↗ しゃくり "+ts+"回 ／ ⤴ こぶし "+tk+"回 ／ ↘ フォール "+tf+"回   ✨ 技法加点 +"+maxB.toFixed(2)+"点";
}setInterval(tickTv,20);
function closeResultAndNext(){if(window.stopResultBgm)window.stopResultBgm();var ov=document.getElementById("kResOv");if(ov)ov.remove();sendWS({type:"UI_SYNC",action:"RESULT_CLOSE"});fetch("/api/next",{method:"POST"});}
window.closeResultAndNext=closeResultAndNext;
function showResult(){
  if(!scoringEnabled){fetch("/api/next",{method:"POST"});return;}
  var res=SLOTS.filter(function(p){return stats[p]&&stats[p].joined;}).map(function(p){
    var d=calcScore(stats[p]),kob=(stats[p].kob||0),fall=(stats[p].fall||0),lng=Math.min(100,Math.round(((stats[p].stable||0)/Math.max(1,stats[p].frames||1))*125+18));
    var bPts=d?d.bonus:calcTechBonus(stats[p].vib,stats[p].sha,kob,fall),bBase=d?d.baseTotal:85.0;var det=d?{pPct:d.pPct,sPct:d.sPct,ePct:d.ePct,rPct:d.rPct,lPct:lng,vib:d.vib,sha:d.sha,kob:kob,fall:fall,bonus:bPts,baseTotal:bBase}:{pPct:84,sPct:82,ePct:80,rPct:85,lPct:83,vib:1,sha:2,kob:0,fall:1,bonus:bPts,baseTotal:bBase};
    return{p:p,col:COLORS[p],sc:d?d.total:85.0,d:det};
  }).sort(function(a,b){return b.sc-a.sc;});
  if(!res.length)res.push({p:"1P",col:"#38bdf8",sc:85.71,d:{pPct:84,sPct:82,ePct:80,rPct:85,lPct:83,vib:1,sha:2,kob:0,fall:0,bonus:0.71,baseTotal:85.0}});
var duetSync=null;
  if(res.length>=2){
    var pA=res[0].p,pB=res[1].p,trA=userTrack[pA]||{},trB=userTrack[pB]||{},same=0,both=0;
    Object.keys(trA).forEach(function(k){if(trB[k]){both++;if(Math.abs(trA[k].m-trB[k].m)<=1.5)same++;}});
    if(both>=10)duetSync=Math.min(100,Math.round((same/both)*100+15));
  }
  if(window.renderDeluxeResult)window.renderDeluxeResult(res,{id:tvRawId,title:tvTitle.textContent,artist:tvArtist.textContent,duetSync:duetSync});
  sendWS({type:"UI_SYNC",action:"RESULT_OPEN"});
}
async function startFinalScoringSequence(){
  if(!scoringEnabled){fetch("/api/next",{method:"POST"});return;}
  if(document.getElementById("kCalcOv"))return;
  var ov=document.createElement("div");ov.id="kCalcOv";
  ov.style.cssText="position:fixed;inset:0;background:radial-gradient(circle at center,rgba(15,23,42,0.95) 0%,rgba(9,9,11,0.98) 85%);display:flex;align-items:center;justify-content:center;z-index:9998;padding:16px;";
  var box=document.createElement("div");
  box.style.cssText="background:linear-gradient(180deg,#1e1b4b,#09090b);border:3px solid #38bdf8;border-radius:22px;padding:26px 34px;width:92vw;max-width:620px;box-shadow:0 0 40px rgba(56,189,248,0.45);text-align:center;";
  ov.appendChild(box);
  var badge=document.createElement("div");badge.style.cssText="display:inline-block;background:linear-gradient(90deg,#0284c7,#38bdf8);color:#fff;font-weight:900;font-size:13px;padding:4px 16px;border-radius:999px;letter-spacing:1.5px;margin-bottom:10px;";badge.textContent="AI SCORING ENGINE";box.appendChild(badge);
  var ttl=document.createElement("div");ttl.style.cssText="font-size:26px;font-weight:900;color:#fde047;letter-spacing:1.5px;margin-bottom:16px;text-shadow:0 0 12px rgba(253,224,71,0.5);";ttl.textContent="★ 精密採点AI 最終集計中... ★";box.appendChild(ttl);
  var pWrap=document.createElement("div");pWrap.style.cssText="width:100%;height:14px;background:#0f172a;border:1.5px solid #38bdf8;border-radius:999px;overflow:hidden;margin-bottom:16px;";box.appendChild(pWrap);
  var pBar=document.createElement("div");pBar.style.cssText="width:0%;height:100%;background:linear-gradient(90deg,#38bdf8,#fde047,#f59e0b);transition:width 0.12s linear;";pWrap.appendChild(pBar);
  var steps=["🎼 曲メロディ解析の事後修復＆全フレーム再採点中...","📊 10区間抑揚ダイナミクス＆安定度解析中...","✨ ビブラート・しゃくり・こぶし・フォール加点算出中...","🏆 AI感性評価・総合スコア確定！"];
  var stepEls=steps.map(function(st){var r=document.createElement("div");r.style.cssText="font-size:14px;font-weight:bold;color:#64748b;text-align:left;padding:5px 10px;border-radius:8px;margin-bottom:4px;background:rgba(15,23,42,0.6);transition:all 0.2s;";r.textContent="⏳ "+st;box.appendChild(r);return r;});
  document.body.appendChild(ov);
  try{ensureTvActx();if(tvActx){var now=tvActx.currentTime;[523.25,659.25,783.99,1046.5].forEach(function(fq,idx){var o=tvActx.createOscillator(),g=tvActx.createGain();o.type="sine";o.frequency.setValueAtTime(fq,now+idx*0.52);g.gain.setValueAtTime(0.001,now+idx*0.52);g.gain.linearRampToValueAtTime(0.08,now+idx*0.52+0.03);g.gain.exponentialRampToValueAtTime(0.001,now+idx*0.52+0.25);o.connect(g);g.connect(tvActx.destination);o.start(now+idx*0.52);o.stop(now+idx*0.52+0.27);});}}catch(e){}
  var auditDone=[false,false,false,false],auditSummary=["","","",""];
  function runAuditStep(idx){
    if(auditDone[idx])return;
    auditDone[idx]=true;
    var activeSlots=SLOTS.filter(function(p){return stats[p]&&stats[p].joined;});
    if(idx===0){
      var guideFixed=0,bwdNext=null;
      for(var gi=preGuide.length-1;gi>=0;gi--){
        if(!isSingableTime(gi*preStep)){bwdNext=null;continue;}
        var cl=preCands[gi],curG=preGuide[gi];
        if(cl&&cl.length>1&&bwdNext!==null){
          var prvG=(gi>0&&preGuide[gi-1]!==null)?preGuide[gi-1]:bwdNext,anchor=(prvG+bwdNext)*0.5;
          var bestIdx=0,bestCost=Math.abs(curG-anchor);
          for(var ci=1;ci<cl.length;ci++){
            var rangePen=(cl[ci]<52||cl[ci]>88)?3.0:0;
            var cost=Math.abs(cl[ci]-anchor)+ci*0.45+rangePen;
            if(cost+1.8<bestCost){bestCost=cost;bestIdx=ci;}
          }
          if(bestIdx>0){var chosen=cl[bestIdx];cl.splice(bestIdx,1);cl.unshift(chosen);preGuide[gi]=chosen;curG=chosen;guideFixed++;}
        }
        if(curG!==null)bwdNext=curG;
      }
      for(var gi=0;gi<preGuide.length;gi++){
        if(!isSingableTime(gi*preStep))continue;
        var cl=preCands[gi];if(!cl||cl.length<2)continue;
        var uMidis=[];
        activeSlots.forEach(function(p){var uCell=userTrack[p]&&userTrack[p][gi];if(uCell&&typeof uCell.m==="number")uMidis.push(uCell.m);});
        if(!uMidis.length)continue;
        var uAvg=uMidis.reduce(function(a,b){return a+b;},0)/uMidis.length;
        if(Math.abs(signedDiff(preGuide[gi]+keyShift,uAvg))>2.2){
          var matchIdx=-1,matchDiff=99;
          for(var ci=1;ci<cl.length;ci++){var dAlt=Math.abs(signedDiff(cl[ci]+keyShift,uAvg));if(dAlt<=1.35&&dAlt<matchDiff){matchDiff=dAlt;matchIdx=ci;}}
          if(matchIdx>0){var picked=cl[matchIdx];cl.splice(matchIdx,1);cl.unshift(picked);preGuide[gi]=picked;guideFixed++;}
        }
      }
      for(var gi=2;gi<preGuide.length-2;gi++){
        var gCur=preGuide[gi];if(!isSingableTime(gi*preStep))continue;
        var win=[];for(var wo=-3;wo<=3;wo++){if(wo!==0&&preGuide[gi+wo]!==null&&isSingableTime((gi+wo)*preStep))win.push(preGuide[gi+wo]);}
        if(win.length>=3){
          win.sort(function(a,b){return a-b;});var med=win[Math.floor(win.length/2)];
          if(gCur===null&&preGuide[gi-1]!==null&&preGuide[gi+1]!==null&&Math.abs(preGuide[gi-1]-preGuide[gi+1])<=3.0){preGuide[gi]=med;preCands[gi]=[med];guideFixed++;}
          else if(gCur!==null&&Math.abs(gCur-med)>5.0){preGuide[gi]=med;if(preCands[gi]&&preCands[gi].indexOf(med)<0)preCands[gi].unshift(med);guideFixed++;}
        }
      }
      var totalRescued=0,totalChecked=0;
      activeSlots.forEach(function(p){
        var st=stats[p],tr=userTrack[p]||{};
        if(!st._finalAudit)st._finalAudit={pAdd:0,sAdd:0,eAdd:0,totAdd:0,rescued:0,maxRun:0,dynPct:0};
        var keys=Object.keys(tr).map(Number).sort(function(a,b){return a-b;});
        totalChecked+=keys.length;
        var rescued=0,rePitchSum=0,reStable=0,prevDf=null,maxAd=isVocalTrack?2.4:2.6,hitLim=isVocalTrack?1.15:1.25;
        for(var ki=0;ki<keys.length;ki++){
          var k=keys[ki],cur=tr[k];if(!cur)continue;
          var refC=bestRef(k,cur.m);if(refC===null&&k<preGuide.length&&preGuide[k]!==null)refC=preGuide[k]+keyShift;
          var df=(refC!==null)?signedDiff(refC,cur.m):0,ad=Math.abs(df);
          if(refC!==null){if(ad<=maxAd)rePitchSum+=Math.max(0.15,1-(ad/maxAd)*0.85);if(prevDf!==null&&Math.abs(df-prevDf)<0.24&&ad<1.15)reStable++;prevDf=df;}
          else{rePitchSum+=0.65;prevDf=null;}
          var newHit=(refC!==null)?(ad<=hitLim):cur.hit;
          if(!cur.hit&&newHit)rescued++;
          cur.hit=newHit;
        }
        for(var ki=1;ki<keys.length-1;ki++){
          var k=keys[ki],cur=tr[k];
          if(cur&&!cur.hit){
            var prevHit=false,nextHit=false;
            for(var back=1;back<=3;back++){if(ki-back>=0&&(k-keys[ki-back])<=4&&tr[keys[ki-back]]&&tr[keys[ki-back]].hit){prevHit=true;break;}}
            for(var fwd=1;fwd<=3;fwd++){if(ki+fwd<keys.length&&(keys[ki+fwd]-k)<=4&&tr[keys[ki+fwd]]&&tr[keys[ki+fwd]].hit){nextHit=true;break;}}
            if(prevHit&&nextHit){cur.hit=true;rescued++;rePitchSum+=0.75;}
          }
        }
        var run=0,maxRun=0;for(var ki=0;ki<keys.length;ki++){if(tr[keys[ki]]&&tr[keys[ki]].hit){run++;if(run>maxRun)maxRun=run;}else{run=0;}}
        if(keys.length>=8&&st.frames>0){st.pitchSum=(rePitchSum/keys.length)*st.frames;st.stable=(reStable/keys.length)*st.frames;}
        st._finalAudit.rescued=rescued;st._finalAudit.maxRun=maxRun;
        st._finalAudit.pAdd=Math.min(0.03,(rescued/Math.max(30,keys.length))*0.30);
        totalRescued+=rescued;
      });
      auditSummary[0]=totalChecked>0?("（曲音程"+guideFixed+"箇所修復・"+totalRescued+"フレーム再採点反映）"):"（曲解析・全フレーム再照合完了）";
    }else if(idx===1){
      var avgDyn=0;
      activeSlots.forEach(function(p){
        var st=stats[p];if(!st._finalAudit)st._finalAudit={pAdd:0,sAdd:0,eAdd:0,totAdd:0,rescued:0,maxRun:0,dynPct:0};
        var rawRms=st.rmsList||[],dyn=0;
        if(rawRms.length>=15){
          var sorted=rawRms.slice().sort(function(a,b){return a-b;});
          var p10=sorted[Math.floor(sorted.length*0.10)],p90=sorted[Math.floor(sorted.length*0.90)];
          var spreadDyn=Math.min(1,(p90-p10)/0.075),blkCnt=10,blkSize=Math.floor(rawRms.length/blkCnt),bMin=99,bMax=0;
          for(var b=0;b<blkCnt;b++){var sum=0;for(var j=b*blkSize;j<(b+1)*blkSize;j++)sum+=rawRms[j];var avg=sum/Math.max(1,blkSize);if(avg<bMin)bMin=avg;if(avg>bMax)bMax=avg;}
          var secDyn=Math.min(1,(bMax-bMin)/0.055);
          dyn=spreadDyn*0.6+secDyn*0.4;
        }
        st._finalAudit.sAdd=Math.min(0.035,(st._finalAudit.maxRun/110)*0.030);
        st._finalAudit.eAdd=dyn*0.50;st._finalAudit.dynPct=Math.round(dyn*100);
        if(st._finalAudit.dynPct>avgDyn)avgDyn=st._finalAudit.dynPct;
      });
      auditSummary[1]=activeSlots.length?("（10区間ダイナミクス "+avgDyn+"% 確定）"):"（解析完了）";
    }else if(idx===2){
      var topBonus=0;activeSlots.forEach(function(p){var st=stats[p],b=calcTechBonus(st.vib,st.sha,st.kob,st.fall);if(b>topBonus)topBonus=b;});
      auditSummary[2]="（確定技法ボーナス +"+topBonus.toFixed(2)+"点）";
    }else if(idx===3){
      activeSlots.forEach(function(p){var st=stats[p];if(!st._finalAudit)return;var extra=0;if(st._finalAudit.maxRun>=40&&st.vib>=1)extra+=0.25;if(st._finalAudit.dynPct>=65&&(st.sha+(st.kob||0)+(st.fall||0))>=2)extra+=0.20;st._finalAudit.totAdd=extra;});
      auditSummary[3]="（全パート精密統合スコア確定）";
    }
  }
  var totalMs=3600,t0=Date.now();
  while(true){
    var elp=Date.now()-t0,pct=Math.min(100,(elp/totalMs)*100);
    pBar.style.width=pct.toFixed(1)+"%";
    var activeIdx=Math.min(steps.length-1,Math.floor((pct/100)*steps.length));
    for(var sIdx=0;sIdx<=activeIdx;sIdx++)runAuditStep(sIdx);
    for(var i=0;i<steps.length;i++){
      if(i<activeIdx||pct>=99){runAuditStep(i);stepEls[i].style.color="#4ade80";stepEls[i].style.background="rgba(20,83,45,0.45)";stepEls[i].textContent="✅ "+steps[i].replace("中...","完了！")+auditSummary[i];}
      else if(i===activeIdx){stepEls[i].style.color="#38bdf8";stepEls[i].style.background="rgba(3,105,161,0.35)";stepEls[i].textContent="⚡ "+steps[i];}
    }
    if(elp>=totalMs)break;
    await new Promise(function(r){setTimeout(r,50);});
  }
  await new Promise(function(r){setTimeout(r,350);});
  ov.remove();
  showResult();
}
audio.addEventListener("ended",startFinalScoringSequence);audio.addEventListener("play",function(){ensureTvActx();});
})();
