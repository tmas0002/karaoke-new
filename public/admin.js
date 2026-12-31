(function(){
function el(t,css,txt,p){var d=document.createElement(t);if(css)d.style.cssText=css;if(txt!=null)d.textContent=txt;if(p)p.appendChild(d);return d;}
var st=document.createElement("style");
st.textContent="*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;} body{margin:0;background:radial-gradient(circle at top,#1e293b 0%,#09090b 65%);color:#fff;font-family:'Hiragino Kaku Gothic ProN','Meiryo',sans-serif;padding:18px;} button{transition:transform 0.08s,filter 0.12s;} button:hover{filter:brightness(1.12);} button:active{transform:translateY(2px);} input[type=range]{height:10px;border-radius:6px;}";
document.head.appendChild(st);

var root=document.getElementById("admin");if(!root){root=el("div",null,null,document.body);root.id="admin";}
root.style.cssText="max-width:1040px;margin:0 auto;";

// ヘッダー
var head=el("div","display:flex;justify-content:space-between;align-items:center;background:linear-gradient(180deg,#27272a,#18181b);border:2px solid #f59e0b;border-radius:14px;padding:14px 20px;margin-bottom:16px;box-shadow:0 8px 24px rgba(0,0,0,0.6);",null,root);
var titleWrap=el("div","display:flex;align-items:center;gap:12px;",null,head);
el("span","background:linear-gradient(180deg,#ef4444,#991b1b);border:1px solid #fca5a5;color:#fff;font-weight:900;font-size:13px;padding:4px 10px;border-radius:6px;letter-spacing:1px;","OASYS PRO",titleWrap);
el("div","font-size:22px;font-weight:900;color:#fde047;letter-spacing:0.5px;","マスター管理コンソール",titleWrap);
var wsBadge=el("span","padding:6px 14px;border-radius:999px;background:#09090b;border:2px solid #4ade80;font-size:13px;font-weight:900;color:#4ade80;","● 接続中",head);

// 1. ただいま演奏中＆シークバーカード
var playCard=el("div","background:rgba(24,24,27,0.95);border:2px solid #38bdf8;border-radius:16px;padding:18px 20px;margin-bottom:16px;box-shadow:0 8px 24px rgba(0,0,0,0.5);",null,root);
var playTop=el("div","display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;",null,playCard);
el("span","background:#0284c7;color:#fff;font-size:12px;font-weight:900;padding:3px 10px;border-radius:6px;","NOW PLAYING",playTop);
var resByLbl=el("span","font-size:14px;font-weight:bold;color:#fde047;","予約者: ---",playTop);
var nowLbl=el("div","font-size:24px;font-weight:900;color:#fff;margin-bottom:14px;line-height:1.3;","♪ 待機中（スマモクから選曲してください）",playCard);

var seekRow=el("div","display:flex;align-items:center;gap:14px;background:#09090b;padding:12px 16px;border-radius:12px;border:1px solid #3f3f46;margin-bottom:16px;",null,playCard);
var timeCurLbl=el("span","font-size:16px;font-weight:900;color:#fde047;font-variant-numeric:tabular-nums;min-width:52px;","00:00",seekRow);
var seekSl=el("input","flex:1;cursor:pointer;accent-color:#38bdf8;",null,seekRow);seekSl.type="range";seekSl.min=0;seekSl.max=100;seekSl.value=0;
var timeDurLbl=el("span","font-size:16px;font-weight:900;color:#a8a29e;font-variant-numeric:tabular-nums;min-width:52px;text-align:right;","00:00",seekRow);

// メイン再生操作（4つの大型ボタン）
var lyrOff=0,lyrAdjBox=el("div","background:#09090b;border:1px solid #3f3f46;border-radius:12px;padding:12px 14px;margin-bottom:16px;",null,playCard);
var lyrAdjTop=el("div","display:flex;align-items:center;gap:12px;margin-bottom:10px;",null,lyrAdjBox);
el("span","font-size:13px;font-weight:900;color:#38bdf8;white-space:nowrap;","⏱ 歌詞タイミング調整",lyrAdjTop);
var lyrOffSl=el("input","flex:1;cursor:pointer;accent-color:#fde047;",null,lyrAdjTop);lyrOffSl.type="range";lyrOffSl.min=-10;lyrOffSl.max=10;lyrOffSl.step=0.1;lyrOffSl.value=0;
var lyrOffLbl=el("span","font-size:15px;font-weight:900;color:#fde047;min-width:64px;text-align:right;font-variant-numeric:tabular-nums;","0.0s",lyrAdjTop);
var lyrBtnRow=el("div","display:grid;grid-template-columns:repeat(7,1fr);gap:6px;",null,lyrAdjBox);
function setLyrOff(v){lyrOff=Math.max(-10,Math.min(10,Math.round(v*10)/10));lyrOffSl.value=lyrOff;lyrOffLbl.textContent=(lyrOff>0?"+":"")+lyrOff.toFixed(1)+"s";sendWS({type:"CONTROL",cmd:"LYRIC_OFFSET",value:lyrOff});}
lyrOffSl.oninput=function(){setLyrOff(parseFloat(lyrOffSl.value)||0);};
new Array(-1.0,-0.5,-0.1,0,0.1,0.5,1.0).forEach(function(d){var t=d===0?"0s":((d>0?"+":"")+d+"s");var b=el("button","padding:8px 2px;border-radius:8px;border:1px solid "+(d===0?"#fde047":"#475569")+";background:"+(d===0?"#292524":"#1e293b")+";color:"+(d===0?"#fde047":"#fff")+";font-weight:900;font-size:13px;cursor:pointer;",t,lyrBtnRow);b.onclick=function(){if(d===0)setLyrOff(0);else setLyrOff(lyrOff+d);};});
var transGrid=el("div","display:grid;grid-template-columns:repeat(4,1fr);gap:12px;",null,playCard);
function makeBigBtn(icon,txt,bg,bd,col,parent){
  var b=el("button","display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:66px;padding:10px 8px;border-radius:12px;border:2px solid "+bd+";background:"+bg+";color:"+(col||"#fff")+";font-weight:900;cursor:pointer;box-shadow:0 4px 0 rgba(0,0,0,0.6);",null,parent);
  el("span","font-size:22px;line-height:1;",icon,b);
  el("span","font-size:14px;",txt,b);
  return b;
}
var bRestart=makeBigBtn("⏮️","頭出し","linear-gradient(180deg,#334155,#1e293b)","#94a3b8","#fff",transGrid);
var bPause=makeBigBtn("⏯️","一時停止 / 再生","linear-gradient(180deg,#334155,#1e293b)","#94a3b8","#fff",transGrid);
var bNext=makeBigBtn("⏭️","次の曲へスキップ","linear-gradient(180deg,#0284c7,#0369a1)","#7dd3fc","#fff",transGrid);
var bStop=makeBigBtn("⏹️","演奏中止（採点へ）","linear-gradient(180deg,#d97706,#92400e)","#fde047","#fff",transGrid);

// 2. キー変更＆伴奏音量カード（2カラム大型パネル）
var midGrid=el("div","display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;",null,root);
var keyCard=el("div","background:rgba(24,24,27,0.95);border:2px solid #52525b;border-radius:16px;padding:16px;",null,midGrid);
el("div","font-size:15px;font-weight:900;color:#fde047;margin-bottom:10px;","🎵 演奏キー変更（テンポ維持）",keyCard);
var keyRow=el("div","display:grid;grid-template-columns:1fr 1.2fr 1fr;gap:10px;",null,keyCard);
var bKeyDown=makeBigBtn("♭","キー下げ (-1)","linear-gradient(180deg,#0284c7,#075985)","#38bdf8","#fff",keyRow);
var bKeyLbl=makeBigBtn("♮","原曲キー (±0)","#09090b","#fde047","#fde047",keyRow);
var bKeyUp=makeBigBtn("♯","キー上げ (+1)","linear-gradient(180deg,#e11d48,#9f1239)","#fda4af","#fff",keyRow);

var volCard=el("div","background:rgba(24,24,27,0.95);border:2px solid #52525b;border-radius:16px;padding:16px;",null,midGrid);
var volHead=el("div","display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;",null,volCard);
el("span","font-size:15px;font-weight:900;color:#4ade80;","🔊 TV伴奏ミュージック音量",volHead);
var volValLbl=el("span","font-size:18px;font-weight:900;color:#4ade80;","100%",volHead);
var volRow=el("div","display:grid;grid-template-columns:1fr 1fr;gap:10px;",null,volCard);
var bVolDown=makeBigBtn("🔉","音量を下げる (-10)","linear-gradient(180deg,#27272a,#18181b)","#4ade80","#4ade80",volRow);
var bVolUp=makeBigBtn("🔊","音量を上げる (+10)","linear-gradient(180deg,#27272a,#18181b)","#4ade80","#4ade80",volRow);
// 3. システム設定＆全端末マイクテストモニターカード
var sysCard=el("div","background:rgba(24,24,27,0.95);border:2px solid #52525b;border-radius:16px;padding:16px;margin-bottom:16px;",null,root);
el("div","font-size:15px;font-weight:900;color:#e2e8f0;margin-bottom:12px;","⚙️ 採点・解析・テストモニター設定",sysCard);
var sysGrid=el("div","display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-bottom:12px;",null,sysCard);
var curScoring=true,curSynth="auto",curVol=100,curKey=0,isSeeking=false;
var bAdminScore=makeBigBtn("🎤","精密採点機能: ON","linear-gradient(180deg,#422006,#18181b)","#fde047","#fde047",sysGrid);
var bVoc=makeBigBtn("🧬","解析エンジン: 自動","linear-gradient(180deg,#134e4a,#18181b)","#2dd4bf","#99f6e4",sysGrid);
// マイクテストモニター専用バー
var admMicMon=false,admMicVol=0.85,admRtcPeers={},admRtcAudios={};
var admPcmCtx=null,admPcmNode=null,admPcmRings={},admPcmPrimed={},admActiveWiredMics={};
function initAdmPcmNode(){
  if(admPcmNode)return;
  var AC=window.AudioContext||window.webkitAudioContext;
  if(!admPcmCtx||admPcmCtx.state==="closed")admPcmCtx=new AC();
  admPcmNode=admPcmCtx.createScriptProcessor(4096,1,1);
  admPcmNode.onaudioprocess=function(ev){
    var out=ev.outputBuffer.getChannelData(0);
    out.fill(0);
    if(!admMicMon)return;
    var ratio=(admPcmCtx.sampleRate||48000)/16000;
    Object.keys(admPcmRings).forEach(function(p){
      var q=admPcmRings[p];
      if(!q||q.length===0){admPcmPrimed[p]=false;return;}
      if(!admPcmPrimed[p]){
        if(q.length<3200)return;
        admPcmPrimed[p]=true;
      }
      var need=Math.ceil(out.length/ratio)+2;
      if(q.length<need){admPcmPrimed[p]=false;return;}
      for(var i=0;i<out.length;i++){
        var pos=i/ratio,idx=Math.floor(pos),frac=pos-idx;
        var s0=q[idx]||0,s1=q[idx+1]||s0;
        out[i]+=(s0+(s1-s0)*frac)*admMicVol;
      }
      var consumed=Math.floor(out.length/ratio);
      q.splice(0,consumed);
      if(q.length>9600)q.splice(0,q.length-4000);
    });
  };
  admPcmNode.connect(admPcmCtx.destination);
}
function playAdminPcm(d){
  if(!admMicMon||!d||!d.pcm)return;
  try{
    initAdmPcmNode();
    if(admPcmCtx.state==="suspended")admPcmCtx.resume().catch(function(){});
    var bin=atob(d.pcm),len=bin.length>>1,p=d.player||"MIC1";
    if(!admPcmRings[p])admPcmRings[p]=[];
    var q=admPcmRings[p];
    for(var i=0;i<len;i++){
      var lo=bin.charCodeAt(i*2),hi=bin.charCodeAt(i*2+1);
      var v=(hi<<8)|lo;if(v>=32768)v-=65536;
      q.push(v/32768);
    }
    var isNew=!admActiveWiredMics[p];
    admActiveWiredMics[p]=Date.now();
    if(isNew)syncAdmMonUI();
  }catch(e){}
}
var monBox=el("div","display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;background:#09090b;border:2px solid #f59e0b;border-radius:12px;padding:12px 16px;",null,sysCard);
var bAdmMon=el("button","padding:12px 20px;border-radius:10px;border:2px solid #f59e0b;background:#292524;color:#fde047;font-weight:900;font-size:15px;cursor:pointer;","🧪 マイクテストモニター: OFF",monBox);
var monVolWrap=el("div","display:flex;align-items:center;gap:12px;flex:1;min-width:220px;",null,monBox);
var monVolLbl=el("span","font-size:14px;color:#fde047;font-weight:bold;white-space:nowrap;","モニター音量: 85%",monVolWrap);
var monVolSl=el("input","flex:1;cursor:pointer;accent-color:#fde047;",null,monVolWrap);monVolSl.type="range";monVolSl.min=0;monVolSl.max=100;monVolSl.value=85;

// 4. 予約キュー管理カード
var qCard=el("div","background:rgba(24,24,27,0.95);border:2px solid #52525b;border-radius:16px;padding:18px 20px;",null,root);
var qHead=el("div","display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;",null,qCard);
var qTitleLbl=el("div","font-size:18px;font-weight:900;color:#fde047;","📋 現在の予約キュー一覧（0曲）",qHead);
var qBtnGrp=el("div","display:flex;gap:8px;flex-wrap:wrap;",null,qHead);var bAuthReset=el("button","padding:10px 16px;border-radius:10px;border:2px solid #f59e0b;background:#92400e;color:#fde047;font-weight:900;font-size:14px;cursor:pointer;","🔒 全スマホ強制ログアウト（QR更新）",qBtnGrp);bAuthReset.onclick=function(){if(!confirm("接続中の全スマホをログアウトさせ、TV画面のQRコードを新しいものに更新しますか？"))return;fetch("/api/auth/reset",{method:"POST"}).then(function(){alert("全スマホを強制ログアウトし、TV画面のQRコードを更新しました！");});};var bClear=el("button","padding:10px 18px;border-radius:10px;border:2px solid #ef4444;background:#7f1d1d;color:#fff;font-weight:900;font-size:14px;cursor:pointer;","🗑 予約をすべて削除",qBtnGrp);
var qList=el("div",null,"予約曲はありません",qCard);

var ws;
function sendWS(o){if(o&&o.type==="CONTROL"){fetch("/api/control",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(o)}).catch(function(){});return;}if(ws&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(o));}
function fmtSec(s){s=Math.max(0,Math.floor(s||0));var m=Math.floor(s/60),sec=s%60;return(m<10?"0":"")+m+":"+(sec<10?"0":"")+sec;}
var seekLockUntil=0,lastTimeSyncAt=0,lastSeekCommitAt=0;
function startSeek(){isSeeking=true;}
function commitSeek(){
  var now=Date.now();
  if(now-lastSeekCommitAt<300)return;
  lastSeekCommitAt=now;
  var t=Number(seekSl.value)||0;
  timeCurLbl.textContent=fmtSec(t);
  seekLockUntil=now+2500;
  isSeeking=false;
  fetch("/api/seek",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({time:t})}).catch(function(){});
}
seekSl.addEventListener("pointerdown",startSeek);
seekSl.addEventListener("mousedown",startSeek);
seekSl.addEventListener("touchstart",startSeek,{passive:true});
seekSl.oninput=function(){
  isSeeking=true;
  timeCurLbl.textContent=fmtSec(Number(seekSl.value));
};
seekSl.onchange=commitSeek;
seekSl.addEventListener("pointerup",commitSeek);
seekSl.addEventListener("mouseup",commitSeek);
seekSl.addEventListener("touchend",commitSeek);

function syncAdmMonUI(){
  var nowT=Date.now();var wiredList=Object.keys(admActiveWiredMics).filter(function(p){return nowT-admActiveWiredMics[p]<4000;});var activeList=Object.keys(admRtcPeers).concat(wiredList).join(", ");
  bAdmMon.textContent="🧪 マイクテストモニター: "+(admMicMon?("ON ["+(activeList||"端末待機中")+"]"):"OFF");
  bAdmMon.style.borderColor=admMicMon?"#4ade80":"#f59e0b";
  bAdmMon.style.background=admMicMon?"#14532d":"#292524";
  bAdmMon.style.color=admMicMon?"#fff":"#fde047";
  Object.keys(admRtcAudios).forEach(function(p){
    var a=admRtcAudios[p];
    if(a){a.muted=false;a.volume=admMicVol;if(admMicMon)a.play().catch(function(){});}
  });
}
monVolSl.oninput=function(){
  var v=Number(monVolSl.value);admMicVol=v/100;monVolLbl.textContent="モニター音量: "+v+"%";
  Object.keys(admRtcAudios).forEach(function(p){if(admRtcAudios[p])admRtcAudios[p].volume=admMicVol;});sendWS({type:"CONTROL",micVolume:v});
};
bAdmMon.onclick=function(){
  admMicMon=!admMicMon;
  if(admMicMon){syncAdmMonUI();sendWS({type:"RTC_REQ"});sendWS({type:"ADM_REQ"});sendWS({type:"MIC_TEST_MONITOR",enabled:true});sendWS({type:"CONTROL",micEnabled:true,micVolume:Math.round(admMicVol*100)});}
  else{
    Object.keys(admRtcPeers).forEach(function(p){try{admRtcPeers[p].close();}catch(e){}delete admRtcPeers[p];});
    Object.keys(admRtcAudios).forEach(function(p){if(admRtcAudios[p])admRtcAudios[p].srcObject=null;});admActiveWiredMics={};admPcmRings={};admPcmPrimed={};sendWS({type:"MIC_TEST_MONITOR",enabled:false});sendWS({type:"CONTROL",micEnabled:false});
    syncAdmMonUI();
  }
};
async function handleAdminRtcOffer(player,offer){
  if(!admMicMon)return;
  try{
    if(admRtcPeers[player]){try{admRtcPeers[player].close();}catch(e){}}
    var pc=new RTCPeerConnection({iceServers:new Array()});
    pc._iceQ=new Array();pc._ready=false;admRtcPeers[player]=pc;syncAdmMonUI();
    pc.ontrack=function(ev){
      var ms=(ev.streams&&ev.streams.length)?ev.streams.at(0):new MediaStream(new Array(ev.track));
      var au=admRtcAudios[player];
      if(!au){au=document.createElement("audio");au.autoplay=true;au.playsInline=true;document.body.appendChild(au);admRtcAudios[player]=au;}
      au.srcObject=ms;au.muted=false;au.volume=admMicVol;
      au.play().then(function(){syncAdmMonUI();}).catch(function(){});
    };
    pc.onicecandidate=function(ev){if(ev.candidate)sendWS({type:"ADM_ICE",target:"PHONE",player:player,candidate:ev.candidate});};
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    pc._ready=true;
    while(pc._iceQ.length){await pc.addIceCandidate(new RTCIceCandidate(pc._iceQ.shift())).catch(function(){});}
    var ans=await pc.createAnswer();
    await pc.setLocalDescription(ans);
    sendWS({type:"ADM_ANSWER",player:player,answer:ans});
  }catch(e){}
}

bRestart.onclick=function(){sendWS({type:"CONTROL",cmd:"RESTART"});};
bPause.onclick=function(){sendWS({type:"CONTROL",cmd:"TOGGLE_PAUSE"});};
bNext.onclick=function(){fetch("/api/next",{method:"POST"});};
bStop.onclick=function(){sendWS({type:"CONTROL",cmd:"STOP"});};
bKeyDown.onclick=function(){sendWS({type:"CONTROL",keyShift:curKey-1});};
bKeyLbl.onclick=function(){sendWS({type:"CONTROL",keyShift:0});};
bKeyUp.onclick=function(){sendWS({type:"CONTROL",keyShift:curKey+1});};
bVolDown.onclick=function(){sendWS({type:"CONTROL",volume:Math.max(0,curVol-10)});};
bVolUp.onclick=function(){sendWS({type:"CONTROL",volume:Math.min(100,curVol+10)});};
bAdminScore.onclick=function(){sendWS({type:"CONTROL",scoring:!curScoring});};
function normSynth(v){return(v===true||v==="vocaloid")?"vocaloid":((v===false||v==="normal")?"normal":"auto");}function syncVocUI(){var m=normSynth(curSynth),lb=bVoc.querySelectorAll("span").item(1);if(m==="vocaloid"){if(lb)lb.textContent="解析: ボカロ高音域";bVoc.style.borderColor="#e879f9";bVoc.style.background="linear-gradient(180deg,#581c87,#18181b)";bVoc.style.color="#f5d0fe";}else if(m==="normal"){if(lb)lb.textContent="解析: 通常ボーカル";bVoc.style.borderColor="#38bdf8";bVoc.style.background="linear-gradient(180deg,#0c4a6e,#18181b)";bVoc.style.color="#bae6fd";}else{if(lb)lb.textContent="解析エンジン: 自動";bVoc.style.borderColor="#2dd4bf";bVoc.style.background="linear-gradient(180deg,#134e4a,#18181b)";bVoc.style.color="#99f6e4";}}bVoc.onclick=function(){var m=normSynth(curSynth);curSynth=(m==="auto")?"normal":((m==="normal")?"vocaloid":"auto");syncVocUI();sendWS({type:"CONTROL",cmd:"SET_SYNTH",value:curSynth});};
bClear.onclick=function(){if(confirm("すべての予約を削除しますか？"))fetch("/api/queue",{method:"DELETE"});};

function renderQueue(q){
  qList.innerHTML="";
  var arr=q||new Array();
  qTitleLbl.textContent="📋 現在の予約キュー一覧（"+arr.length+"曲）";
  if(!arr.length){qList.innerHTML="<div style='padding:16px;text-align:center;color:#94a3b8;font-size:15px;'>現在予約されている曲はありません</div>";return;}
  arr.forEach(function(item,idx){
    var row=el("div","display:flex;justify-content:space-between;align-items:center;gap:12px;background:#09090b;border:1px solid #3f3f46;border-left:6px solid #f59e0b;border-radius:12px;padding:12px 16px;margin-bottom:10px;",null,qList);
    var left=el("div","display:flex;align-items:center;gap:14px;flex:1;min-width:0;",null,row);
    el("span","background:#f59e0b;color:#09090b;font-weight:900;font-size:16px;padding:4px 11px;border-radius:8px;flex-shrink:0;",String(idx+1),left);
    var info=el("div","min-width:0;",null,left);
    el("div","font-weight:900;font-size:17px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;",item.title,info);
    el("div","font-size:13px;color:#94a3b8;margin-top:2px;",item.artist+"  ／  予約: "+item.reservedBy,info);
    var del=el("button","padding:10px 18px;border-radius:10px;border:2px solid #fca5a5;background:#9f1239;color:#fff;font-weight:900;font-size:14px;cursor:pointer;flex-shrink:0;","削除",row);
    del.onclick=function(){fetch("/api/queue/"+item.uid,{method:"DELETE"});};
  });
}

function connectWS(){
  var proto=location.protocol==="https:"?"wss:":"ws:";
  ws=new WebSocket(proto+"//"+location.host);
  ws.onopen=function(){wsBadge.textContent="● 接続済";wsBadge.style.color="#4ade80";wsBadge.style.borderColor="#4ade80";};
  ws.onmessage=function(ev){
    var d=JSON.parse(ev.data);if(d.type==="TIME_UPDATE"){if(Date.now()-lastTimeSyncAt<1500)return;var dur=Math.floor(d.duration||0),cur=Math.floor(d.current||0);if(dur>0){seekSl.max=dur;timeDurLbl.textContent=fmtSec(dur);}if(!isSeeking&&Date.now()>seekLockUntil){seekSl.value=cur;timeCurLbl.textContent=fmtSec(cur);}}
    if(d.type==="ADM_OFFER"&&d.player&&d.offer){handleAdminRtcOffer(d.player,d.offer);}
    else if(d.type==="ADM_ICE"&&d.target==="ADMIN"&&d.player&&admRtcPeers[d.player]&&d.candidate){
      var apc=admRtcPeers[d.player];
      if(apc._ready)apc.addIceCandidate(new RTCIceCandidate(d.candidate)).catch(function(){});
      else apc._iceQ.push(d.candidate);
    }else if(d.type==="ADM_STOP"&&d.player){
      if(admRtcPeers[d.player]){try{admRtcPeers[d.player].close();}catch(e){}delete admRtcPeers[d.player];}
      if(admRtcAudios[d.player])admRtcAudios[d.player].srcObject=null;
      syncAdmMonUI();
    }else if(d.type==="TIME_SYNC"&&d.playTime){lastTimeSyncAt=Date.now();
      var cur=d.playTime.current||0,dur=d.playTime.duration||0;
      if(dur>0){seekSl.max=Math.floor(dur);timeDurLbl.textContent=fmtSec(dur);}
      lastTimeSyncAt=Date.now();if(!isSeeking&&Date.now()>seekLockUntil){seekSl.value=Math.floor(cur);timeCurLbl.textContent=fmtSec(cur);}
    }else if(d.type==="SYNTH_SYNC"){
      curSynth=!!d.isSynth;
      bVoc.children.item(1).textContent="ボカロ解析: "+(curSynth?"ON":"OFF");
      bVoc.style.borderColor=curSynth?"#4ade80":"#64748b";
      bVoc.style.color=curSynth?"#4ade80":"#cbd5e1";
    }else if(d.type==="STATE"){
      if(typeof d.synthVocal==="boolean"||typeof d.synthVocal==="string"){curSynth=normSynth(d.synthVocal);syncVocUI();}if(typeof d.scoringEnabled==="boolean"){
        curScoring=d.scoringEnabled;
        bAdminScore.children.item(1).textContent="精密採点機能: "+(curScoring?"ON":"OFF");
        bAdminScore.style.borderColor=curScoring?"#fde047":"#71717a";
        bAdminScore.style.color=curScoring?"#fde047":"#a8a29e";
      }
      if(typeof d.volume==="number"){curVol=d.volume;volValLbl.textContent=curVol+"%";}
      curKey=d.keyShift||0;
      bKeyLbl.children.item(1).textContent=curKey===0?"原曲キー (±0)":(curKey>0?"キー +"+curKey:"キー "+curKey);
      if(d.currentSong){
        nowLbl.textContent="♪ "+d.currentSong.title+"（"+d.currentSong.artist+"）";
        resByLbl.textContent="予約者: "+d.currentSong.reservedBy;
      }else{
        nowLbl.textContent="♪ 待機中（スマモクから選曲してください）";
        resByLbl.textContent="予約者: ---";
      }
      renderQueue(d.queue||new Array());
    }
  };
  ws.onclose=function(){wsBadge.textContent="再接続中...";wsBadge.style.color="#f59e0b";wsBadge.style.borderColor="#f59e0b";setTimeout(connectWS,1000);};
}
var dbCard=el("div","background:rgba(24,24,27,0.95);border:2px solid #0284c7;border-radius:16px;padding:16px;margin-top:16px;",null,root);
el("div","font-size:15px;font-weight:900;color:#7dd3fc;margin-bottom:6px;","🏆 ランキング・採点履歴データ管理（永続保存）",dbCard);
var dbStat=el("div","font-size:12px;color:#cbd5e1;margin-bottom:12px;font-weight:bold;","📊 データ件数を確認中...",dbCard);
function refreshDbStat(){fetch("/api/scores").then(function(r){return r.json();}).then(function(d){var tot=(d&&d.recent)?d.recent.length:0,td=(d&&d.todayTop)?d.todayTop.length:0,sg=(d&&d.songRankings)?d.songRankings.length:0;dbStat.textContent="📊 本日の歌唱記録: "+td+"件 ／ 登録楽曲数: "+sg+"曲（直近履歴 "+tot+"件保持中）";}).catch(function(){dbStat.textContent="📊 データ件数の取得に失敗しました";});}
refreshDbStat();
var dbGrid=el("div","display:grid;grid-template-columns:repeat(2,1fr);gap:10px;",null,dbCard);
var bDbExp=makeBigBtn("💾","バックアップ保存 (JSON)","linear-gradient(180deg,#0c4a6e,#18181b)","#38bdf8","#bae6fd",dbGrid);
var bDbImp=makeBigBtn("📂","バックアップ復元 (読込)","linear-gradient(180deg,#134e4a,#18181b)","#2dd4bf","#99f6e4",dbGrid);
var bDbRstToday=makeBigBtn("🧹","本日の順位のみリセット","linear-gradient(180deg,#78350f,#18181b)","#f59e0b","#fde68a",dbGrid);
var bDbRstAll=makeBigBtn("🗑️","全ランキング完全初期化","linear-gradient(180deg,#7f1d1d,#18181b)","#ef4444","#fecaca",dbGrid);
var dbFileIn=document.createElement("input");dbFileIn.type="file";dbFileIn.accept=".json,application/json";dbFileIn.style.display="none";document.body.appendChild(dbFileIn);
bDbExp.onclick=function(){window.location.href="/api/scores/export";};
bDbImp.onclick=function(){dbFileIn.value="";dbFileIn.click();};
dbFileIn.onchange=function(){var f=dbFileIn.files&&dbFileIn.files[0];if(!f)return;var rd=new FileReader();rd.onload=function(){try{var obj=JSON.parse(rd.result);if(!obj||!Array.isArray(obj.history)){alert("無効なバックアップファイルです");return;}if(!confirm("バックアップ（"+obj.history.length+"件）を復元して現在のデータを上書きしますか？"))return;fetch("/api/scores/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(obj)}).then(function(r){if(!r.ok)throw new Error();return r.json();}).then(function(d){alert("✅ "+d.count+"件のデータを復元しました！");refreshDbStat();}).catch(function(){alert("❌ 復元に失敗しました（管理者セッション切れの場合は再ログインしてください）");});}catch(e){alert("JSONの読み込みに失敗しました");}};rd.readAsText(f);};
bDbRstToday.onclick=function(){if(!confirm("【確認】本日のランキング記録のみをリセットしますか？\n（※ 曲別の歴代ハイスコアは残ります）"))return;fetch("/api/scores?mode=today",{method:"DELETE"}).then(function(r){if(!r.ok)throw new Error();alert("✅ 本日のランキングをリセットしました！");refreshDbStat();}).catch(function(){alert("❌ リセットに失敗しました（再ログインしてください）");});};
bDbRstAll.onclick=function(){if(!confirm("【警告】これまでの「歴代ハイスコア」「本日のランキング」「全履歴」をすべて完全に削除しますか？"))return;if(!confirm("本当によろしいですか？この操作は取り消せません。"))return;fetch("/api/scores?mode=all",{method:"DELETE"}).then(function(r){if(!r.ok)throw new Error();alert("✅ 全ランキング・履歴データを完全に初期化しました！");refreshDbStat();}).catch(function(){alert("❌ 初期化に失敗しました（再ログインしてください）");});};

connectWS();
})();