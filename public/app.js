try{if(location.pathname!=="/")history.replaceState(null,"","/");}catch(e){}

(function(){
function el(t,css,txt,p){var d=document.createElement(t);if(css)d.style.cssText=css;if(txt!=null)d.textContent=txt;if(p)p.appendChild(d);return d;}
var st=document.createElement("style");st.textContent="*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;} body{margin:0;background:#09090b;color:#fff;font-family:sans-serif;} button:active{transform:translateY(2px);filter:brightness(0.9);}";document.head.appendChild(st);
var uiAudioCtx=null;
function playUiBeep(type){
  try{
    if(!uiAudioCtx||uiAudioCtx.state==="closed"){var AC=window.AudioContext||window.webkitAudioContext;uiAudioCtx=new AC();}
    var fire=function(){
      try{
        var now=uiAudioCtx.currentTime,osc=uiAudioCtx.createOscillator(),gain=uiAudioCtx.createGain();
        osc.connect(gain);gain.connect(uiAudioCtx.destination);
        if(type==="ok"){osc.type="sine";osc.frequency.setValueAtTime(1046.5,now);osc.frequency.setValueAtTime(1318.5,now+0.06);gain.gain.setValueAtTime(0.22,now);gain.gain.exponentialRampToValueAtTime(0.001,now+0.18);osc.start(now);osc.stop(now+0.18);}
        else if(type==="cancel"){osc.type="triangle";osc.frequency.setValueAtTime(440,now);osc.frequency.exponentialRampToValueAtTime(280,now+0.1);gain.gain.setValueAtTime(0.22,now);gain.gain.exponentialRampToValueAtTime(0.001,now+0.11);osc.start(now);osc.stop(now+0.11);}
        else{osc.type="sine";osc.frequency.setValueAtTime(1180,now);gain.gain.setValueAtTime(0.18,now);gain.gain.exponentialRampToValueAtTime(0.001,now+0.07);osc.start(now);osc.stop(now+0.07);}
      }catch(e){}
    };
    if(uiAudioCtx.state==="suspended"){uiAudioCtx.resume().then(fire).catch(function(){});}
    else{fire();}
  }catch(e){}
}
var lastBeepTs=0;
function handleBtnSound(e){
  var b=e.target&&e.target.closest("button");if(!b)return;
  var nowMs=Date.now();if(nowMs-lastBeepTs<90)return;lastBeepTs=nowMs;
  var txt=b.textContent||"";
  if(/予約|スタート|次の曲/.test(txt))playUiBeep("ok");
  else if(/取消|中止|消去/.test(txt))playUiBeep("cancel");
  else playUiBeep("tap");
}
document.addEventListener("pointerdown",handleBtnSound,true);
document.addEventListener("touchstart",handleBtnSound,{capture:true,passive:true});
document.addEventListener("click",handleBtnSound,true);
var SLOTS=new Array("1P","2P","3P","4P","5P"),COLORS={"1P":"#38bdf8","2P":"#fb7185","3P":"#4ade80","4P":"#facc15","5P":"#c084fc"};
var NOTES=new Array("ド(C)","ド#(C#)","レ(D)","レ#(D#)","ミ(E)","ファ(F)","ファ#(F#)","ソ(G)","ソ#(G#)","ラ(A)","ラ#(A#)","シ(B)");
var curP=localStorage.getItem("kp_slot")||"1P",keyShift=0,curVol=100,appScoring=true,appMicEnabled=false,appMicVol=80,appCurSec=0,appSynth=false,echoWet=0.35,echoDelaySec=0.22;
var active=false,panelOpen=false,ws,audioCtx,stream,workletNode,wakeLock=null;
var root=document.getElementById("app");if(!root){root=el("div",null,null,document.body);root.id="app";}
root.style.cssText="max-width:680px;margin:0 auto;min-height:100vh;background:linear-gradient(180deg,#1e1b4b 0%,#0f172a 45%,#09090b 100%);border-left:4px solid #78716c;border-right:4px solid #78716c;padding-bottom:175px;position:relative;";
var bezelTop=el("div","background:linear-gradient(180deg,#52525b,#27272a 45%,#18181b);border-bottom:2px solid #f59e0b;padding:8px 14px;display:flex;justify-content:space-between;align-items:center;position:sticky;top:0;z-index:60;",null,root);
var brand=el("div","display:flex;align-items:center;gap:8px;",null,bezelTop);
el("span","background:linear-gradient(180deg,#ef4444,#991b1b);border:1px solid #fca5a5;color:#fff;font-weight:900;font-size:11px;padding:2px 6px;border-radius:4px;","OASYS",brand);
el("span","color:#fde047;font-weight:900;font-size:16px;","スマモク",brand);
var rightTop=el("div","display:flex;align-items:center;gap:6px;",null,bezelTop);var bLogout=el("button","padding:4px 9px;border-radius:999px;border:1px solid #f87171;background:#7f1d1d;color:#fecaca;font-weight:900;font-size:11px;cursor:pointer;","🚪 退室",rightTop);bLogout.onclick=function(){if(!confirm("リモコンから退室（ログアウト）しますか？"))return;fetch("/api/auth/logout",{method:"POST"}).then(function(){location.reload();});};var topPartBadge=el("button","padding:4px 10px;border-radius:999px;border:2px solid #38bdf8;background:#09090b;color:#38bdf8;font-weight:900;font-size:12px;cursor:pointer;","担当: "+curP,rightTop);
var ledBar=el("div","background:#050507;border-bottom:2px solid #3f3f46;padding:7px 14px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;",null,root);
var ledCur=el("div","color:#4ade80;font-weight:bold;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;","♪ 演奏中: 待機中",ledBar);
var ledNxt=el("div","color:#fde047;font-weight:bold;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:44%;","次: なし",ledBar);
var resBanner=el("div","display:none;background:linear-gradient(90deg,#f59e0b,#d97706);color:#09090b;padding:10px 14px;font-weight:900;font-size:14px;justify-content:space-between;align-items:center;",null,root);
el("span",null,"🏆 TVで採点結果を表示中！",resBanner);
var resNextBtn=el("button","background:#09090b;color:#fde047;border:1px solid #fde047;border-radius:8px;padding:6px 14px;font-weight:900;cursor:pointer;","次の曲へ ▶",resBanner);
resNextBtn.onclick=function(){resBanner.style.display="none";sendWS({type:"CONTROL",cmd:"CLOSE_RESULT"});};
var navGrid=el("div","display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:10px 10px 6px;",null,root);
function makeTile(title,sub,grad,border){var b=el("button","background:"+grad+";border:2px solid "+border+";border-radius:10px;padding:8px 4px;color:#fff;cursor:pointer;box-shadow:0 3px 0 rgba(0,0,0,0.7);text-align:center;",null,navGrid);el("div","font-size:13px;font-weight:900;",title,b);el("div","font-size:9px;color:#fef08a;margin-top:2px;font-weight:bold;",sub,b);return b;}
var tSearch=makeTile("🎤 検索","曲名・歌手名","linear-gradient(180deg,#dc2626,#7f1d1d)","#fca5a5"),tPlay=makeTile("📂 リスト","プレイリスト","linear-gradient(180deg,#d97706,#78350f)","#fde047"),tFav=makeTile("⭐ 気に入り","My十八番","linear-gradient(180deg,#ca8a04,#713f12)","#fef08a"),tHist=makeTile("🕒 履歴","最近歌った曲","linear-gradient(180deg,#7c3aed,#4c1d95)","#ddd6fe"),tRank=makeTile("🏆 順位","歴代・本日","linear-gradient(180deg,#db2777,#831843)","#fbcfe8"),tQueue=makeTile("📋 予約","予約: 0曲","linear-gradient(180deg,#0284c7,#0c4a6e)","#7dd3fc"),tMic=makeTile("🎛️ マイク・TV操作","パート・音量・設定","linear-gradient(180deg,#059669,#064e3b)","#6ee7b7");tMic.style.gridColumn="span 2";
var vSearch=el("div","padding:8px 12px;",null,root);
var sBox=el("div","background:rgba(15,23,42,0.9);border:2px solid #f59e0b;border-radius:12px;padding:8px;display:flex;gap:6px;margin-bottom:10px;",null,vSearch);
var qIn=el("input","flex:1;padding:10px 12px;border-radius:8px;border:1px solid #52525b;background:#09090b;color:#fff;font-size:15px;font-weight:bold;",null,sBox);qIn.placeholder="曲名・歌手名を入力...";
var qClr=el("button","padding:0 10px;border-radius:8px;border:1px solid #71717a;background:#27272a;color:#d4d4d8;font-weight:bold;cursor:pointer;","消去",sBox);
var qBtn=el("button","padding:0 16px;border-radius:8px;border:1px solid #fde047;background:linear-gradient(180deg,#f59e0b,#b45309);color:#09090b;font-weight:900;font-size:14px;cursor:pointer;","検索",sBox);
var songList=el("div",null,"楽曲を読み込み中...",vSearch);
var vPlay=el("div","padding:8px 12px;display:none;",null,root),plList=el("div",null,"プレイリスト読込中...",vPlay);var vFav=el("div","padding:8px 12px;display:none;",null,root),favList=el("div",null,"お気に入りはありません",vFav);var vHist=el("div","padding:8px 12px;display:none;",null,root),histList=el("div",null,"演奏履歴はありません",vHist);var vRank=el("div","padding:8px 12px;display:none;",null,root),rankList=el("div",null,"ランキング読込中...",vRank);
var vQueue=el("div","padding:8px 12px;display:none;",null,root),curBox=el("div","margin-bottom:12px;",null,vQueue),qList=el("div",null,null,vQueue);

var panel=el("div","position:fixed;top:48px;bottom:164px;right:8px;left:8px;max-width:460px;margin:0 auto;overflow-y:auto;-webkit-overflow-scrolling:touch;background:linear-gradient(180deg,#27272a,#09090b);border:3px solid #f59e0b;border-radius:16px;padding:14px;z-index:150;display:none;box-shadow:0 12px 40px rgba(0,0,0,0.95);",null,root);
var pHead=el("div","display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;border-bottom:1px solid #44403c;padding-bottom:6px;",null,panel);
el("span","color:#fde047;font-weight:900;font-size:14px;","★ マイク・TV操作設定",pHead);
var pClose=el("button","background:#ef4444;border:none;color:#fff;border-radius:6px;padding:4px 10px;font-weight:bold;cursor:pointer;","閉じる",pHead);

var slotGrid=el("div","display:grid;grid-template-columns:repeat(5,1fr);gap:5px;margin-bottom:8px;",null,panel),slotBtns={};
SLOTS.forEach(function(p){var b=el("button","padding:7px 0;border-radius:8px;border:2px solid #57534e;background:#18181b;color:#fff;font-weight:900;font-size:13px;cursor:pointer;",p,slotGrid);b.onclick=function(){curP=p;syncSlot();};slotBtns[p]=b;});
var vBg=el("div","width:100%;height:12px;background:#09090b;border-radius:6px;overflow:hidden;margin-bottom:6px;border:1px solid #52525b;",null,panel);
var vFill=el("div","width:0%;height:100%;background:linear-gradient(90deg,#22c55e,#facc15,#ef4444);",null,vBg);
var detRow=el("div","display:flex;justify-content:space-between;background:#09090b;padding:6px 10px;border-radius:8px;margin-bottom:8px;border:1px solid #3f3f46;font-size:12px;",null,panel);
var detNote=el("span","color:#fde047;font-weight:900;","検出音程: --",detRow),detHz=el("span","color:#38bdf8;font-weight:bold;","0 Hz",detRow);

var micOutBox=el("div","display:none;background:#09090b;padding:8px 10px;border-radius:8px;border:1px solid #4ade80;margin-bottom:8px;",null,panel);
var micOutTop=el("div","display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;",null,micOutBox);
var micVolLbl=el("span","font-size:12px;font-weight:bold;color:#4ade80;","🧪 テスト出力音量: 80%",micOutTop);
var bAppMicOut=el("button","padding:4px 10px;border-radius:6px;border:1px solid #4ade80;background:#14532d;color:#fff;font-weight:900;font-size:11px;cursor:pointer;","🧪 テスト出力: ON",micOutTop);
bAppMicOut.onclick=function(){sendWS({type:"CONTROL",micEnabled:!appMicEnabled});};
var micVolSl=el("input","width:100%;cursor:pointer;accent-color:#4ade80;",null,micOutBox);micVolSl.type="range";micVolSl.min=0;micVolSl.max=100;micVolSl.value=80;
micVolSl.oninput=function(){var v=Number(micVolSl.value);micVolLbl.textContent="🧪 テスト出力音量: "+v+"%";sendWS({type:"CONTROL",micVolume:v});};

var echoBox=el("div","display:none;background:#09090b;padding:8px 10px;border-radius:8px;border:1px solid #38bdf8;margin-bottom:8px;",null,panel);
var echoTop=el("div","display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;",null,echoBox);
var echoLbl=el("span","font-size:12px;font-weight:bold;color:#38bdf8;","✨ カラオケエコー: 35%",echoTop);
var echoTypeBtn=el("button","padding:3px 8px;border-radius:6px;border:1px solid #38bdf8;background:#0c4a6e;color:#fff;font-size:11px;font-weight:bold;cursor:pointer;","残響: 標準",echoTop);
var echoSl=el("input","width:100%;cursor:pointer;accent-color:#38bdf8;",null,echoBox);echoSl.type="range";echoSl.min=0;echoSl.max=100;echoSl.value=35;
var echoPresets=el("div","display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-top:5px;",null,echoBox);
function applyEchoParams(){
  var pct=Math.round(echoWet*100);
  echoSl.value=pct;
  echoLbl.textContent=pct===0?"✨ カラオケエコー: OFF":"✨ カラオケエコー: "+pct+"%";
  if(wEchoWet)wEchoWet.gain.value=echoWet*0.8;
  if(wEchoFb)wEchoFb.gain.value=Math.min(0.60,0.15+echoWet*0.42);
  if(wEchoDelay)wEchoDelay.delayTime.value=echoDelaySec;
  if(rtcPc&&stream&&wRtcStream){
    var sender=rtcPc.getSenders().find(function(s){return s.track&&s.track.kind==="audio";});
    var targetTrack=(pct===0)?stream.getAudioTracks().at(0):wRtcStream.getAudioTracks().at(0);
    if(sender&&targetTrack&&sender.track!==targetTrack)sender.replaceTrack(targetTrack).catch(function(){});
  }
}
echoSl.oninput=function(){echoWet=Number(echoSl.value)/100;applyEchoParams();};
new Array({l:"OFF",v:0},{l:"弱",v:0.2},{l:"標準",v:0.35},{l:"強",v:0.65}).forEach(function(pr){var b=el("button","padding:5px 0;border-radius:6px;border:1px solid #52525b;background:#27272a;color:#fff;font-size:11px;font-weight:bold;cursor:pointer;",pr.l,echoPresets);b.onclick=function(){echoWet=pr.v;applyEchoParams();};});
var echoModes=new Array({n:"ショート",d:0.15},{n:"標準",d:0.22},{n:"ホール",d:0.32}),echoModeIdx=1;
echoTypeBtn.onclick=function(){echoModeIdx=(echoModeIdx+1)%3;echoDelaySec=echoModes.at(echoModeIdx).d;echoTypeBtn.textContent="残響: "+echoModes.at(echoModeIdx).n;applyEchoParams();};

var tvBtnGrid=el("div","display:grid;grid-template-columns:1fr 1fr;gap:6px;",null,panel);
var rbCss="padding:8px 4px;border-radius:8px;border:1px solid #64748b;background:#1e293b;color:#fff;font-weight:bold;font-size:11px;cursor:pointer;";
var bTvQr=el("button",rbCss,"📱 TVのQR表示切替",tvBtnGrid),bTvNext=el("button",rbCss,"⏭️ 次の曲へスキップ",tvBtnGrid),bTvBack=el("button",rbCss,"⏪ 10秒戻す",tvBtnGrid),bTvFwd=el("button",rbCss,"⏩ 10秒進める",tvBtnGrid),bTvVoc=el("button",rbCss+"grid-column:1/3;border-color:#4ade80;color:#4ade80;","🤖 ボカロ解析モード: OFF",tvBtnGrid);
bTvQr.onclick=function(){sendWS({type:"CONTROL",cmd:"TOGGLE_QR"});};bTvNext.onclick=function(){if(confirm("次の曲へ進みますか？"))fetch("/api/next",{method:"POST"});};bTvBack.onclick=function(){sendWS({type:"CONTROL",seek:Math.max(0,appCurSec-10)});};bTvFwd.onclick=function(){sendWS({type:"CONTROL",seek:appCurSec+10});};bTvVoc.onclick=function(){sendWS({type:"CONTROL",cmd:"SET_SYNTH",value:!appSynth});};
function getFavSongs(){try{return JSON.parse(localStorage.getItem("kp_fav_songs")||"[]");}catch(e){return [];}}
function saveFavSongs(a){try{localStorage.setItem("kp_fav_songs",JSON.stringify(a));}catch(e){}}
function isFavSong(id){return getFavSongs().some(function(x){return x.id===id;});}
function toggleFavSong(s){var a=getFavSongs(),ix=a.findIndex(function(x){return x.id===s.id;});if(ix>=0)a.splice(ix,1);else a.unshift({id:s.id,title:s.title,artist:s.artist,album:s.album,duration:s.duration});saveFavSongs(a);renderFavs();}
function getHistSongs(){try{return JSON.parse(localStorage.getItem("kp_hist_songs")||"[]");}catch(e){return [];}}
function addHistSong(s){try{var a=getHistSongs().filter(function(x){return x.id!==s.id;});a.unshift({id:s.id,title:s.title,artist:s.artist,album:s.album,duration:s.duration,ts:Date.now()});if(a.length>50)a=a.slice(0,50);localStorage.setItem("kp_hist_songs",JSON.stringify(a));}catch(e){}}
function renderFavs(){favList.innerHTML="";var a=getFavSongs();el("div","font-size:14px;font-weight:900;color:#fde047;margin-bottom:8px;","⭐ お気に入り曲（"+a.length+"曲）",favList);if(!a.length){el("div","color:#94a3b8;font-size:13px;padding:12px;","曲詳細の「☆ お気に入り登録」から追加できます",favList);return;}a.forEach(function(s){makeSongCard(s,favList);});}
function renderHists(){histList.innerHTML="";var a=getHistSongs(),hd=el("div","display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;",null,histList);el("div","font-size:14px;font-weight:900;color:#ddd6fe;","🕒 最近予約した履歴（"+a.length+"曲）",hd);if(a.length){var c=el("button","padding:4px 10px;border-radius:6px;border:1px solid #64748b;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:bold;cursor:pointer;","履歴消去",hd);c.onclick=function(){if(confirm("履歴を消去しますか？")){localStorage.removeItem("kp_hist_songs");renderHists();}};}if(!a.length){el("div","color:#94a3b8;font-size:13px;padding:12px;","まだ予約履歴がありません",histList);return;}a.forEach(function(s){makeSongCard(s,histList);});}
function loadRankings(){rankList.textContent="読込中...";fetch("/api/scores").then(function(r){return r.json();}).then(function(d){rankList.innerHTML="";el("div","font-size:15px;font-weight:900;color:#fde047;margin-bottom:8px;","👑 本日のランキング（最高・平均）",rankList);var pa=(d&&d.todayPlayers)||[];if(!pa.length){el("div","color:#94a3b8;font-size:12px;margin-bottom:12px;","本日の記録はまだありません",rankList);}else{pa.forEach(function(p,i){var rw=el("div","background:rgba(15,23,42,0.9);border:1.5px solid "+(i===0?"#fde047":"#475569")+";border-radius:10px;padding:8px 12px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;",null,rankList);el("div","font-weight:900;font-size:14px;color:#fff;",(i===0?"👑 1位 ":((i+1)+"位 "))+p.player+"（"+p.count+"曲）",rw);el("div","font-size:12px;font-weight:bold;color:#38bdf8;","最高 "+Number(p.max).toFixed(3)+" / 平均 "+Number(p.avg).toFixed(2),rw);});}el("div","font-size:15px;font-weight:900;color:#f472b6;margin:12px 0 8px;","🎵 曲別・歴代TOP3ハイスコア",rankList);var sa=(d&&d.songRankings)||[];if(!sa.length){el("div","color:#94a3b8;font-size:12px;","歴代記録はまだありません",rankList);}else{sa.forEach(function(sg){var bx=el("div","background:#1e293b;border:1px solid #475569;border-left:4px solid #f472b6;border-radius:10px;padding:9px 11px;margin-bottom:8px;",null,rankList);el("div","font-size:14px;font-weight:900;color:#fff;margin-bottom:4px;",sg.title+" / "+(sg.artist||""),bx);(sg.top||[]).forEach(function(t,ti){el("div","font-size:12px;color:"+(ti===0?"#fde047":"#cbd5e1")+";font-weight:"+(ti===0?"900":"bold")+";",(ti+1)+"位: "+t.player+" — "+Number(t.score).toFixed(3)+"点（"+(t.date||"")+"）",bx);});});}}).catch(function(){rankList.textContent="取得エラー";});}
function setTab(idx){var tiles=new Array(tSearch,tPlay,tFav,tHist,tRank,tQueue);tiles.forEach(function(b,i){b.style.outline=(i===idx)?"3px solid #fde047":"none";});vSearch.style.display=idx===0?"block":"none";vPlay.style.display=idx===1?"block":"none";vFav.style.display=idx===2?"block":"none";vHist.style.display=idx===3?"block":"none";vRank.style.display=idx===4?"block":"none";vQueue.style.display=idx===5?"block":"none";if(idx===1)loadPlaylists();if(idx===2)renderFavs();if(idx===3)renderHists();if(idx===4)loadRankings();sendWS({type:"UI_SYNC",action:"TAB",value:idx,player:curP});}
setTab(0);tSearch.onclick=function(){setTab(0);};tPlay.onclick=function(){setTab(1);};tFav.onclick=function(){setTab(2);};tHist.onclick=function(){setTab(3);};tRank.onclick=function(){setTab(4);};tQueue.onclick=function(){setTab(5);};qClr.onclick=function(){qIn.value="";loadSongs("");};
tMic.onclick=function(){panelOpen=!panelOpen;panel.style.display=panelOpen?"block":"none";if(!ws||ws.readyState!==WebSocket.OPEN)connectWS();if(panelOpen&&!active)startMic();};pClose.onclick=function(){panelOpen=false;panel.style.display="none";};

var dock=el("div","position:fixed;bottom:0;left:50%;transform:translateX(-50%);width:100%;max-width:680px;background:linear-gradient(180deg,#3f3f46,#18181b 25%,#09090b);border-top:3px solid #f59e0b;border-radius:18px 18px 0 0;padding:8px 10px 10px;z-index:100;",null,root);
var rSe=el("div","display:grid;grid-template-columns:1.35fr 1fr 1fr 1fr;gap:4px;margin-bottom:6px;",null,dock);
var bSkipIntro=el("button","background:linear-gradient(90deg,#0284c7,#2563eb);border:1px solid #7dd3fc;color:#fff;border-radius:7px;font-size:10px;font-weight:900;padding:5px 2px;cursor:pointer;","⏩ 歌い出しへ",rSe);
var bSeClap=el("button","background:#27272a;border:1px solid #fde047;color:#fde047;border-radius:7px;font-size:10px;font-weight:900;padding:5px 2px;cursor:pointer;","👏 拍手",rSe);
var bSeTamb=el("button","background:#27272a;border:1px solid #38bdf8;color:#38bdf8;border-radius:7px;font-size:10px;font-weight:900;padding:5px 2px;cursor:pointer;","🥁 タンバリン",rSe);
var bSeFan=el("button","background:#27272a;border:1px solid #f472b6;color:#f472b6;border-radius:7px;font-size:10px;font-weight:900;padding:5px 2px;cursor:pointer;","🎉 ファンファーレ",rSe);
bSkipIntro.onclick=function(){sendWS({type:"CONTROL",cmd:"SKIP_INTRO"});};
bSeClap.onclick=function(){sendWS({type:"CONTROL",cmd:"PLAY_SE",value:"clap"});};
bSeTamb.onclick=function(){sendWS({type:"CONTROL",cmd:"PLAY_SE",value:"tamb"});};
bSeFan.onclick=function(){sendWS({type:"CONTROL",cmd:"PLAY_SE",value:"fanfare"});};
var r1=el("div","display:grid;grid-template-columns:1.35fr 0.8fr 1.15fr 0.85fr 0.85fr 0.9fr;gap:4px;margin-bottom:6px;",null,dock);
var kCtrl=el("div","background:#09090b;border:1px solid #71717a;border-radius:8px;display:flex;align-items:center;justify-content:space-between;padding:2px 3px;",null,r1);
var kDown=el("button","background:#0284c7;border:none;color:#fff;font-weight:900;width:24px;height:28px;border-radius:5px;cursor:pointer;","♭",kCtrl);
var kVal=el("span","font-size:11px;font-weight:900;color:#fde047;","±0",kCtrl);
var kUp=el("button","background:#e11d48;border:none;color:#fff;font-weight:900;width:24px;height:28px;border-radius:5px;cursor:pointer;","♯",kCtrl);
var hBtn="background:#27272a;border:1px solid #a1a1aa;color:#fff;border-radius:8px;font-size:10px;font-weight:900;padding:4px 2px;cursor:pointer;";
var kReset=el("button",hBtn,"♮ 原曲",r1);
var vCtrl=el("div","background:#09090b;border:1px solid #71717a;border-radius:8px;display:flex;align-items:center;justify-content:space-between;padding:2px 3px;",null,r1);
var vDown=el("button","background:#27272a;border:none;color:#4ade80;font-weight:900;width:24px;height:28px;border-radius:5px;cursor:pointer;","🔉",vCtrl);
var vVal=el("span","font-size:10px;font-weight:bold;color:#4ade80;","100",vCtrl);
var vUp=el("button","background:#27272a;border:none;color:#4ade80;font-weight:900;width:24px;height:28px;border-radius:5px;cursor:pointer;","🔊",vCtrl);
var cRestart=el("button",hBtn,"⏮ 頭出し",r1),cPause=el("button",hBtn,"⏯ 停止",r1),cStop=el("button","background:#dc2626;border:1px solid #fca5a5;color:#fff;border-radius:8px;font-size:10px;font-weight:900;padding:4px 2px;cursor:pointer;","⏹ 中止",r1);

var r2=el("div","display:flex;gap:6px;align-items:center;",null,dock);
var slotBtn=el("button","padding:10px 12px;border-radius:10px;border:2px solid #38bdf8;background:#09090b;color:#38bdf8;font-weight:900;font-size:14px;cursor:pointer;",curP,r2);
var appGuide=true,appSynthMode="auto",bScoreMain=el("button","padding:10px 7px;border-radius:10px;border:2px solid #fde047;background:#18181b;color:#fde047;font-weight:900;font-size:11px;cursor:pointer;white-space:nowrap;","🎤 採点: ON",r2);var bGuideMain=el("button","padding:10px 7px;border-radius:10px;border:2px solid #38bdf8;background:#18181b;color:#38bdf8;font-weight:900;font-size:11px;cursor:pointer;white-space:nowrap;","🎼 バー: ON",r2);var bSynthMain=el("button","padding:10px 7px;border-radius:10px;border:2px solid #2dd4bf;background:#134e4a;color:#99f6e4;font-weight:900;font-size:11px;cursor:pointer;white-space:nowrap;","🧬 解析: 自動",r2);function cycleAppSynth(){var nxt=(appSynthMode==="auto")?"normal":((appSynthMode==="normal")?"vocaloid":"auto");sendWS({type:"CONTROL",cmd:"SET_SYNTH",value:nxt});}function syncAppSynthUI(v){appSynthMode=(v===true||v==="vocaloid")?"vocaloid":((v===false||v==="normal")?"normal":"auto");if(appSynthMode==="vocaloid"){bSynthMain.textContent="🧬 解析: ボカロ";bSynthMain.style.borderColor="#e879f9";bSynthMain.style.background="#581c87";bSynthMain.style.color="#f5d0fe";}else if(appSynthMode==="normal"){bSynthMain.textContent="🧬 解析: 通常";bSynthMain.style.borderColor="#38bdf8";bSynthMain.style.background="#0c4a6e";bSynthMain.style.color="#bae6fd";}else{bSynthMain.textContent="🧬 解析: 自動";bSynthMain.style.borderColor="#2dd4bf";bSynthMain.style.background="#134e4a";bSynthMain.style.color="#99f6e4";}if(typeof bTvVoc!=="undefined"&&bTvVoc)bTvVoc.textContent="🧬 解析モード: "+(appSynthMode==="vocaloid"?"ボカロ高音域":(appSynthMode==="normal"?"通常ボーカル":"自動"));}bSynthMain.onclick=cycleAppSynth;bGuideMain.onclick=function(){sendWS({type:"CONTROL",guideVisible:!appGuide});};
bScoreMain.onclick=function(){sendWS({type:"CONTROL",scoring:!appScoring});};
var micBtn=el("button","flex:1;padding:11px;border-radius:10px;border:2px solid #fca5a5;background:linear-gradient(180deg,#ef4444,#991b1b);color:#fff;font-weight:900;font-size:14px;cursor:pointer;","🎤 "+curP+" 歌唱スタート",r2);

function syncSlot(){if(SLOTS.indexOf(curP)===-1)curP="1P";localStorage.setItem("kp_slot",curP);slotBtn.textContent=curP;slotBtn.style.borderColor=COLORS[curP];slotBtn.style.color=COLORS[curP];topPartBadge.textContent="担当: "+curP;topPartBadge.style.borderColor=COLORS[curP];topPartBadge.style.color=COLORS[curP];micBtn.textContent=active?("● "+curP+" 音声＆採点送信中"):("🎤 "+curP+" 歌唱スタート");micBtn.style.background=active?"linear-gradient(180deg,#22c55e,#15803d)":"linear-gradient(180deg,#ef4444,#991b1b)";SLOTS.forEach(function(p){slotBtns[p].style.background=p===curP?COLORS[p]:"#18181b";slotBtns[p].style.color=p===curP?"#09090b":"#a8a29e";});}
syncSlot();

function connectWS(){var proto=location.protocol==="https:"?"wss:":"ws:";ws=new WebSocket(proto+"//"+location.host);ws.onmessage=function(ev){var d=JSON.parse(ev.data);    if(d.type==="RTC_REQ"&&active&&(wRtcStream||stream)){startRtcSend(wRtcStream||stream);}
        
    if(d.type==="ADM_ANSWER"&&d.player===curP&&admRtcPc){admRtcPc.setRemoteDescription(new RTCSessionDescription(d.answer)).catch(function(){});}
    if(d.type==="ADM_ICE"&&d.target==="PHONE"&&d.player===curP&&admRtcPc&&d.candidate){admRtcPc.addIceCandidate(new RTCIceCandidate(d.candidate)).catch(function(){});}
    if(d.type==="RTC_ANSWER"&&d.player===curP&&rtcPc){rtcPc.setRemoteDescription(new RTCSessionDescription(d.answer)).catch(function(){});}if(d.type==="RTC_ICE"&&d.target==="PHONE"&&d.player===curP&&rtcPc&&d.candidate){rtcPc.addIceCandidate(new RTCIceCandidate(d.candidate)).catch(function(){});}if(d.type==="UI_SYNC"){if(d.action==="RESULT_OPEN")resBanner.style.display="flex";if(d.action==="RESULT_CLOSE")resBanner.style.display="none";}if(d.type==="TIME_SYNC"&&d.playTime){appCurSec=d.playTime.current||0;}if(d.type==="SYNTH_SYNC"){appSynth=!!d.isSynth;bTvVoc.textContent="🤖 ボカロ解析モード: "+(appSynth?"ON":"OFF");}if(d.type==="FORCE_LOGOUT"){location.reload();return;}if(d.type==="STATE"){if(typeof d.scoringEnabled==="boolean"){appScoring=d.scoringEnabled;bScoreMain.textContent="🎤 採点: "+(appScoring?"ON":"OFF");bScoreMain.style.borderColor=appScoring?"#fde047":"#71717a";bScoreMain.style.color=appScoring?"#fde047":"#a8a29e";}if(typeof d.synthVocal==="boolean"||typeof d.synthVocal==="string"){syncAppSynthUI(d.synthVocal);}if(typeof d.guideVisible==="boolean"){appGuide=d.guideVisible;bGuideMain.textContent="🎼 バー: "+(appGuide?"ON":"OFF");bGuideMain.style.borderColor=appGuide?"#38bdf8":"#71717a";bGuideMain.style.color=appGuide?"#38bdf8":"#a8a29e";}if(typeof d.micEnabled==="boolean"){appMicEnabled=d.micEnabled;bAppMicOut.textContent="🧪 テスト出力: "+(appMicEnabled?"ON":"OFF");bAppMicOut.style.background=appMicEnabled?"#14532d":"#27272a";}if(typeof d.micVolume==="number"){appMicVol=d.micVolume;micVolSl.value=appMicVol;micVolLbl.textContent="🧪 テスト出力音量: "+appMicVol+"%";}if(typeof d.volume==="number"){curVol=d.volume;vVal.textContent=curVol;}keyShift=d.keyShift||0;kVal.textContent=keyShift===0?"±0":(keyShift>0?"+"+keyShift:""+keyShift);ledCur.textContent=d.currentSong?("♪ 演奏中: "+d.currentSong.title):"♪ 演奏中: 待機中";var qArr=d.queue||new Array();ledNxt.textContent=qArr.length?("次: "+qArr.at(0).title):"次: なし";tQueue.children.item(1).textContent="予約: "+qArr.length+"曲";renderQueue(d.currentSong,qArr);}};ws.onclose=function(){setTimeout(connectWS,1000);};}
connectWS();function sendWS(o){if(o&&o.type==="CONTROL"){fetch("/api/control",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(o)}).catch(function(){});return;}if(ws&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(o));}
var detailModal=el("div","display:none;position:fixed;inset:0;z-index:9999;background:rgba(2,6,23,0.88);backdrop-filter:blur(5px);align-items:center;justify-content:center;padding:12px;overflow-y:auto;",null,document.body);
var dmBox=el("div","width:100%;max-width:460px;max-height:92vh;overflow-y:auto;background:linear-gradient(180deg,#1e293b,#0f172a);border:2px solid #f59e0b;border-radius:18px;padding:16px;color:#fff;",null,detailModal);
el("div","display:inline-block;background:#f59e0b;color:#09090b;font-size:11px;font-weight:900;padding:3px 10px;border-radius:999px;margin-bottom:8px;","🎵 楽曲詳細・デンモク予約設定",dmBox);
var dmTitle=el("div","font-size:19px;font-weight:900;color:#fff;line-height:1.35;margin-bottom:4px;word-break:break-word;","",dmBox);
var dmArtist=el("div","font-size:13px;font-weight:bold;color:#fde047;margin-bottom:2px;","",dmBox);
var dmAlbum=el("div","font-size:12px;color:#cbd5e1;margin-bottom:8px;","",dmBox);
var dmMetaRow=el("div","display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;",null,dmBox);
var dmDur=el("span","background:#0f172a;border:1px solid #475569;color:#e2e8f0;font-size:11px;font-weight:bold;padding:3px 8px;border-radius:6px;","",dmMetaRow);
var dmLyrType=el("span","background:#0f172a;border:1px solid #38bdf8;color:#7dd3fc;font-size:11px;font-weight:bold;padding:3px 8px;border-radius:6px;","",dmMetaRow);
var dmIntroWrap=el("div","background:rgba(9,9,11,0.78);border:1px solid #334155;border-radius:10px;padding:8px 10px;margin-bottom:12px;",null,dmBox);
el("div","font-size:11px;font-weight:900;color:#93c5fd;margin-bottom:3px;","🎤 歌い出し歌詞（3行プレビュー）",dmIntroWrap);
var dmIntroTxt=el("div","font-size:12px;line-height:1.55;color:#f8fafc;white-space:pre-line;min-height:38px;","読込中...",dmIntroWrap);
var dmOptBox=el("div","background:rgba(15,23,42,0.9);border:1px solid #334155;border-radius:12px;padding:10px;margin-bottom:12px;display:flex;flex-direction:column;gap:9px;",null,dmBox);
function mkOptRow(lbl){var r=el("div","display:flex;flex-direction:column;gap:4px;",null,dmOptBox);el("div","font-size:11px;font-weight:900;color:#cbd5e1;",lbl,r);return el("div","display:flex;flex-wrap:wrap;gap:5px;",null,r);}
var ALL_SLOTS=["MIC1","MIC2","1P","2P","3P","4P","5P"],SLOT_COL={MIC1:"#f59e0b",MIC2:"#06b6d4","1P":"#3b82f6","2P":"#f43f5e","3P":"#22c55e","4P":"#eab308","5P":"#a855f7"};
var dmWhoRow=mkOptRow("👤 予約者"),dmScoreRow=mkOptRow("🏆 採点設定"),dmKeyRow=mkOptRow("🎹 キー設定"),dmSynthRow=mkOptRow("🎶 音源タイプ"),dmGuideRow=mkOptRow("🎼 音程バー"),dmLyrFmtRow=mkOptRow("📝 歌詞ファイル");
var dmState={reservedBy:curP||"1P",scoring:true,keyMode:"manual",keyShift:0,synthVocal:"auto",guideVisible:true,lyricFormat:"auto"};
try{var sv=JSON.parse(localStorage.getItem("kp_denmoku_prefs")||"null");if(sv){if(typeof sv.synthVocal==="boolean")sv.synthVocal=sv.synthVocal?"vocaloid":"auto";Object.assign(dmState,sv);}}catch(e){}
function saveDmPrefs(){try{localStorage.setItem("kp_denmoku_prefs",JSON.stringify(dmState));}catch(e){}}
var dmWhoBtns={},dmScoreBtns={},dmSynthBtns={},dmGuideBtns={},dmLyrFmtBtns={};[{k:"auto",t:"自動"},{k:"elrc",t:"ELRC"},{k:"lrc",t:"LRC"}].forEach(function(o){var b=el("button","flex:1;padding:7px;border-radius:8px;border:1px solid #334155;font-size:11px;font-weight:900;cursor:pointer;",o.t,dmLyrFmtRow);b.onclick=function(){dmState.lyricFormat=o.k;saveDmPrefs();refreshDmUI();if(window._curDetailSong)loadModalLyrics(window._curDetailSong);};dmLyrFmtBtns[o.k]=b;});
function styleChip(b,on,c){b.style.background=on?(c||"#0284c7"):"#0f172a";b.style.color=on?(c==="#f59e0b"||c==="#eab308"?"#09090b":"#fff"):"#94a3b8";b.style.borderColor=on?(c||"#38bdf8"):"#334155";}
ALL_SLOTS.forEach(function(sl){var b=el("button","padding:6px 9px;border-radius:8px;border:1px solid #334155;font-size:12px;font-weight:900;cursor:pointer;",sl,dmWhoRow);b.onclick=function(){dmState.reservedBy=sl;saveDmPrefs();refreshDmUI();};dmWhoBtns[sl]=b;});
[{k:true,t:"採点 ON"},{k:false,t:"採点 OFF"}].forEach(function(o){var b=el("button","flex:1;padding:7px;border-radius:8px;border:1px solid #334155;font-size:12px;font-weight:900;cursor:pointer;",o.t,dmScoreRow);b.onclick=function(){dmState.scoring=o.k;saveDmPrefs();refreshDmUI();};dmScoreBtns[String(o.k)]=b;});
var bKeyAuto=el("button","padding:7px 9px;border-radius:8px;border:1px solid #334155;font-size:12px;font-weight:900;cursor:pointer;","自動",dmKeyRow);
var bKeyDown=el("button","padding:7px 10px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-size:13px;font-weight:900;cursor:pointer;","♭-1",dmKeyRow);
var dmKeyLbl=el("span","padding:7px 9px;border-radius:8px;background:#09090b;border:1px solid #475569;color:#fde047;font-size:12px;font-weight:900;min-width:50px;text-align:center;","±0",dmKeyRow);
var bKeyUp=el("button","padding:7px 10px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-size:13px;font-weight:900;cursor:pointer;","♯+1",dmKeyRow);
var bKeyZero=el("button","padding:7px 8px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#cbd5e1;font-size:11px;font-weight:bold;cursor:pointer;","戻す",dmKeyRow);
bKeyAuto.onclick=function(){dmState.keyMode=(dmState.keyMode==="auto"?"manual":"auto");saveDmPrefs();refreshDmUI();};
bKeyDown.onclick=function(){dmState.keyMode="manual";dmState.keyShift=Math.max(-7,dmState.keyShift-1);saveDmPrefs();refreshDmUI();};
bKeyUp.onclick=function(){dmState.keyMode="manual";dmState.keyShift=Math.min(7,dmState.keyShift+1);saveDmPrefs();refreshDmUI();};
bKeyZero.onclick=function(){dmState.keyMode="manual";dmState.keyShift=0;saveDmPrefs();refreshDmUI();};
[{k:"auto",t:"自動"},{k:"normal",t:"通常カラオケ"},{k:"vocaloid",t:"ガイド／ボカロ"}].forEach(function(o){var b=el("button","flex:1;padding:7px;border-radius:8px;border:1px solid #334155;font-size:11px;font-weight:900;cursor:pointer;",o.t,dmSynthRow);b.onclick=function(){dmState.synthVocal=o.k;saveDmPrefs();refreshDmUI();};dmSynthBtns[o.k]=b;});
[{k:true,t:"表示"},{k:false,t:"非表示"}].forEach(function(o){var b=el("button","flex:1;padding:7px;border-radius:8px;border:1px solid #334155;font-size:12px;font-weight:900;cursor:pointer;",o.t,dmGuideRow);b.onclick=function(){dmState.guideVisible=o.k;saveDmPrefs();refreshDmUI();};dmGuideBtns[String(o.k)]=b;});
function refreshDmUI(){ALL_SLOTS.forEach(function(sl){styleChip(dmWhoBtns[sl],dmState.reservedBy===sl,SLOT_COL[sl]);});styleChip(dmScoreBtns["true"],dmState.scoring===true,"#16a34a");styleChip(dmScoreBtns["false"],dmState.scoring===false,"#dc2626");var isA=(dmState.keyMode==="auto");styleChip(bKeyAuto,isA,"#d97706");dmKeyLbl.textContent=isA?"自動設定":(dmState.keyShift===0?"±0":(dmState.keyShift>0?"+"+dmState.keyShift:String(dmState.keyShift)));var svMode=(dmState.synthVocal===true)?"vocaloid":((dmState.synthVocal===false||!dmState.synthVocal)?"auto":dmState.synthVocal);styleChip(dmSynthBtns["auto"],svMode==="auto","#0d9488");styleChip(dmSynthBtns["normal"],svMode==="normal","#0284c7");styleChip(dmSynthBtns["vocaloid"],svMode==="vocaloid","#9333ea");styleChip(dmGuideBtns["true"],dmState.guideVisible===true,"#0284c7");styleChip(dmGuideBtns["false"],dmState.guideVisible===false,"#475569");["auto","elrc","lrc"].forEach(function(k){if(dmLyrFmtBtns[k])styleChip(dmLyrFmtBtns[k],(dmState.lyricFormat||"auto")===k,"#0d9488");});dmResBtn.textContent="🎤 予約する ("+dmState.reservedBy+")";dmPriBtn.textContent="⚡ 割込予約 ("+dmState.reservedBy+")";}
var dmActRow=el("div","display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;",null,dmBox);
var dmResBtn=el("button","padding:12px;border-radius:10px;border:none;background:linear-gradient(180deg,#0284c7,#0369a1);color:#fff;font-weight:900;font-size:14px;cursor:pointer;","🎤 予約する",dmActRow);
var dmPriBtn=el("button","padding:12px;border-radius:10px;border:none;background:linear-gradient(180deg,#e11d48,#be123c);color:#fff;font-weight:900;font-size:14px;cursor:pointer;","⚡ 割込予約",dmActRow);
var dmCloseBtn=el("button","width:100%;padding:10px;border-radius:10px;border:1px solid #475569;background:#1e293b;color:#cbd5e1;font-weight:bold;font-size:13px;cursor:pointer;","✕ 閉じる",dmBox);
dmCloseBtn.onclick=function(){detailModal.style.display="none";};detailModal.onclick=function(e){if(e.target===detailModal)detailModal.style.display="none";};
function sendSongReserve(song,pri,opts){var o=opts||dmState,p={song:song,priority:!!pri,reservedBy:o.reservedBy||curP||"1P",scoring:o.scoring!==false,keyMode:o.keyMode||"manual",keyShift:o.keyMode==="auto"?0:(Number(o.keyShift)||0),synthVocal:(o.synthVocal===true)?"vocaloid":((o.synthVocal===false||!o.synthVocal)?"auto":o.synthVocal),guideVisible:o.guideVisible!==false,lyricFormat:o.lyricFormat||"auto"};fetch("/api/queue",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)}).then(function(){alert((pri?"【割り込み予約】":"【予約完了】")+"\n"+song.title+"（担当: "+p.reservedBy+"）");});}
function loadModalLyrics(s){var pref=encodeURIComponent(dmState.lyricFormat||"auto");fetch("/api/lyrics/"+s.id+"?prefer="+pref).then(function(r){return r.json();}).then(function(d){var raw=(d&&d.raw)||"";if(!raw.trim()){dmLyrType.textContent="📄 歌詞データなし";dmIntroTxt.textContent="（歌詞データ未登録）";return;}var isElrc=/<\d+:\d+(?:[.:]\d+)?>/.test(raw);var both=(d&&d.hasElrc&&d.hasLrc)?" 【ELRC/LRC両方あり】":"";dmLyrType.textContent=(isElrc?"🎤 1文字ワイプ (ELRC)":"📄 1行色付け (LRC)")+both;var lines=raw.split(/\r?\n/),intro=[];for(var i=0;i<lines.length&&intro.length<3;i++){var m=lines[i].match(/^\[\d+:\d+(?:\.\d+)?\](.*)$/);if(!m)continue;var txt=m[1].replace(/^[MF]:/i,"").replace(/<\d+:\d+(?:[.:]\d+)?>/g,"").trim();if(txt)intro.push(txt);}dmIntroTxt.textContent=intro.length?intro.join("\n"):"（歌い出し歌詞なし）";}).catch(function(){dmLyrType.textContent="🎵 歌詞取得エラー";dmIntroTxt.textContent="（歌詞取得失敗）";});}
var dmFavBtn=el("button","width:100%;padding:8px;border-radius:9px;border:1.5px solid #fde047;background:#1e293b;color:#fde047;font-weight:900;font-size:12px;cursor:pointer;margin-bottom:10px;","☆ お気に入りに追加",dmBox);function updDmFavBtn(s){var on=isFavSong(s.id);dmFavBtn.textContent=on?"★ お気に入り登録済（タップで解除）":"☆ お気に入りに追加";dmFavBtn.style.background=on?"#713f12":"#1e293b";}function openSongDetail(s){dmTitle.textContent=s.title||"無題";dmArtist.textContent="🎤 "+(s.artist||"不明なアーティスト");dmAlbum.textContent="💿 アルバム: "+(s.album||"情報なし");var sec=Number(s.duration)||0,mm=String(Math.floor(sec/60)).padStart(2,"0"),ss=String(sec%60).padStart(2,"0");dmDur.textContent="⏱ 再生時間: "+(sec>0?(mm+":"+ss):"--:--");dmLyrType.textContent="⏳ 歌詞確認中...";dmIntroTxt.textContent="歌詞を取得しています...";updDmFavBtn(s);dmFavBtn.onclick=function(){toggleFavSong(s);updDmFavBtn(s);};refreshDmUI();dmResBtn.onclick=function(){saveDmPrefs();addHistSong(s);detailModal.style.display="none";sendSongReserve(s,false,dmState);};dmPriBtn.onclick=function(){saveDmPrefs();addHistSong(s);detailModal.style.display="none";sendSongReserve(s,true,dmState);};window._curDetailSong=s;detailModal.style.display="flex";loadModalLyrics(s);}
function makeSongCard(s,parent){var card=el("div","background:#1e293b;border:1px solid #475569;border-left:5px solid #f59e0b;border-radius:10px;padding:11px 12px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:10px;cursor:pointer;",null,parent);card.onclick=function(){openSongDetail(s);};var left=el("div","flex:1;min-width:0;",null,card);el("div","font-size:15px;font-weight:900;color:#fff;line-height:1.35;word-break:break-word;white-space:normal;",s.title||"無題",left);el("div","font-size:12px;font-weight:bold;color:#fde047;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;",s.artist||"不明なアーティスト",left);if(s.album){el("div","font-size:11px;color:#94a3b8;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;","💿 "+s.album,left);}var goBtn=el("button","padding:10px 11px;border-radius:9px;border:1px solid #f59e0b;background:linear-gradient(180deg,#d97706,#b45309);color:#fff;font-weight:900;font-size:11px;line-height:1.25;cursor:pointer;flex-shrink:0;text-align:center;","詳細確認・\n予約はこちら ＞",card);goBtn.onclick=function(e){e.stopPropagation();openSongDetail(s);};}
function loadSongs(q){if(q)sendWS({type:"UI_SYNC",action:"SEARCH",value:q,player:curP});songList.textContent="検索中...";fetch("/api/songs?q="+encodeURIComponent(q||"")).then(function(r){return r.json();}).then(function(d){songList.innerHTML="";var arr=d.items||new Array();if(!arr.length){songList.textContent="曲が見つかりませんでした";return;}arr.forEach(function(s){makeSongCard(s,songList);});}).catch(function(){songList.textContent="Jellyfin接続エラー";});}
function loadPlaylists(){plList.textContent="読込中...";fetch("/api/playlists").then(function(r){return r.json();}).then(function(d){plList.innerHTML="";var arr=d.items||[];if(!arr.length){plList.textContent="プレイリストがありません";return;}arr.forEach(function(pl){var box=el("div","background:rgba(15,23,42,0.95);border:2px solid #d97706;border-radius:12px;padding:12px;margin-bottom:10px;",null,plList);var head=el("div","display:flex;justify-content:space-between;align-items:center;gap:8px;",null,box);var title=el("div","font-size:15px;font-weight:900;color:#fde047;cursor:pointer;flex:1;min-width:0;line-height:1.35;word-break:break-word;white-space:normal;","📂 "+pl.title+" ("+pl.count+"曲)",head);var openBtn=el("button","padding:8px 12px;border-radius:8px;border:1px solid #7dd3fc;background:#0284c7;color:#fff;font-weight:900;font-size:12px;cursor:pointer;flex-shrink:0;","▼ 曲一覧",head);var sub=el("div","margin-top:10px;display:none;",null,box);function toggleList(){if(sub.style.display==="block"){sub.style.display="none";openBtn.textContent="▼ 曲一覧";return;}sub.style.display="block";openBtn.textContent="▲ 閉じる";sub.textContent="読込中...";fetch("/api/playlists/"+pl.id).then(function(r){return r.json();}).then(function(pd){sub.innerHTML="";var items=pd.items||[];if(!items.length){sub.textContent="曲がありません";return;}items.forEach(function(s){makeSongCard(s,sub);});});}title.onclick=toggleList;openBtn.onclick=toggleList;});}).catch(function(){plList.textContent="プレイリスト取得エラー";});}
function reserve(song,priority){sendSongReserve(song,priority,dmState);}
qBtn.onclick=function(){loadSongs(qIn.value);};qIn.onkeydown=function(e){if(e.key==="Enter")loadSongs(this.value);};loadSongs("");
function renderQueue(cur,q){curBox.innerHTML="";if(cur){var c=el("div","background:#09090b;border:2px solid #fde047;border-radius:10px;padding:11px 12px;",null,curBox);el("div","font-size:11px;color:#fde047;font-weight:900;","♪ ただいま演奏中（予約: "+cur.reservedBy+"）",c);el("div","font-size:16px;font-weight:900;color:#fff;margin-top:2px;",cur.title,c);}qList.innerHTML="";if(!q.length){qList.textContent="予約曲はありません";return;}q.forEach(function(item,idx){var row=el("div","background:#1e293b;border:1px solid #475569;border-radius:10px;padding:10px 12px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;",null,qList);var info=el("div",null,null,row);el("div","font-size:15px;font-weight:bold;color:#fff;",(idx+1)+". "+item.title,info);var kTxt=(item.keyShift>0?"+"+item.keyShift:(item.keyShift<0?String(item.keyShift):"原曲")),sTxt=(item.scoring===false?"採点OFF":"採点ON");el("div","font-size:12px;color:#94a3b8;",item.artist+"（"+item.reservedBy+" / "+sTxt+" / キー:"+kTxt+"）",info);var del=el("button","padding:8px 11px;border-radius:8px;border:1px solid #fda4af;background:#9f1239;color:#fff;font-weight:bold;font-size:12px;cursor:pointer;","取消",row);del.onclick=function(){fetch("/api/queue/"+item.uid,{method:"DELETE"});};});}

kDown.onclick=function(){sendWS({type:"CONTROL",keyShift:keyShift-1});};kUp.onclick=function(){sendWS({type:"CONTROL",keyShift:keyShift+1});};kReset.onclick=function(){sendWS({type:"CONTROL",keyShift:0});};
vDown.onclick=function(){sendWS({type:"CONTROL",volume:Math.max(0,curVol-10)});};vUp.onclick=function(){sendWS({type:"CONTROL",volume:Math.min(100,curVol+10)});};
cRestart.onclick=function(){if(confirm("最初から歌い直しますか？"))sendWS({type:"CONTROL",cmd:"RESTART"});};cPause.onclick=function(){sendWS({type:"CONTROL",cmd:"TOGGLE_PAUSE"});};cStop.onclick=function(){if(confirm("演奏を中止しますか？"))sendWS({type:"CONTROL",cmd:"STOP"});};
slotBtn.onclick=function(){curP=SLOTS.at((SLOTS.indexOf(curP)+1)%5);syncSlot();};topPartBadge.onclick=function(){curP=SLOTS.at((SLOTS.indexOf(curP)+1)%5);syncSlot();};
micBtn.onclick=function(){if(active)stopMic();else startMic();};
var echoBuf=new Float32Array(24000),echoIdx=0;
function detectPitchYIN(buf,sr,prevMidi){
  var N=buf.length,rms=0;for(var i=0;i<N;i++){var v=buf.at(i);rms+=v*v;}rms=Math.sqrt(rms/N);
  var gateThresh=(prevMidi!==null)?0.0058:0.0088;if(rms<gateThresh)return{freq:-1,rms:rms};
  var half=Math.floor(N/2),yin=new Float32Array(half);
  for(var tau=1;tau<half;tau++){var sum=0;for(var i=0;i<half;i++){var d=buf.at(i)-buf.at(i+tau);sum+=d*d;}yin[tau]=sum;}
  yin[0]=1;var runSum=0;
  for(var tau=1;tau<half;tau++){runSum+=yin[tau];yin[tau]=runSum>0?(yin[tau]*tau/runSum):1;}
  var minTau=Math.max(2,Math.floor(sr/1150)),maxTau=Math.min(half-2,Math.floor(sr/95)),tauEst=-1;
  for(var tau=minTau;tau<maxTau;tau++){
    if(yin[tau]<0.21){
      while(tau+1<maxTau&&yin[tau+1]<yin[tau])tau++;
      tauEst=tau;break;
    }
  }
  if(tauEst===-1)return{freq:-1,rms:rms};
  var betterTau=tauEst;
  if(tauEst>0&&tauEst<half-1){var s0=yin[tauEst-1],s1=yin[tauEst],s2=yin[tauEst+1],denom=2*(2*s1-s2-s0);if(denom!==0)betterTau=tauEst+(s2-s0)/denom;}
  var freq=sr/betterTau;
  if(freq<95||freq>1150)return{freq:-1,rms:rms};
  if(prevMidi!==null&&freq>0){var m=69+12*Math.log2(freq/440);if(Math.abs((m-12)-prevMidi)<1.5)freq=freq/2;else if(Math.abs((m+12)-prevMidi)<1.5)freq=freq*2;}
  return{freq:freq,rms:rms};
}
var lastValidMidi=null,lastValidTs=0,lastSentTs=0,midiHist=new Array();
function processAudioFrame(buf,sr){
  if(!active)return;
  var now=Date.now();
  if(now-lastSentTs<35)return;lastSentTs=now;
  var r=detectPitchYIN(buf,sr,lastValidMidi);
  var rawMidi=r.freq>0?69+12*Math.log2(r.freq/440):null;
  if(rawMidi!==null){
    if((now-lastValidTs)>280)midiHist=new Array();
    if(lastValidMidi!==null&&(now-lastValidTs)<280){while(rawMidi-lastValidMidi>7.5)rawMidi-=12;while(lastValidMidi-rawMidi>7.5)rawMidi+=12;}
    midiHist.push(rawMidi);if(midiHist.length>3)midiHist.shift();
    var sorted=midiHist.slice().sort(function(a,b){return a-b;}),med=sorted.at(Math.floor(sorted.length/2));
    if(lastValidMidi!==null&&(now-lastValidTs)<280){var diff=med-lastValidMidi;rawMidi=Math.abs(diff)<0.25?lastValidMidi:(lastValidMidi*0.3+med*0.7);}else rawMidi=med;
    lastValidMidi=rawMidi;lastValidTs=now;
  }else if(lastValidMidi!==null&&(now-lastValidTs)<140&&r.rms>0.0062){rawMidi=lastValidMidi;}else{rawMidi=null;if((now-lastValidTs)>=220){lastValidMidi=null;midiHist=new Array();}}
  if(panelOpen){vFill.style.width=Math.min(100,Math.round(r.rms*650))+"%";var noteStr="--";if(rawMidi!==null){var rd=Math.round(rawMidi);noteStr=NOTES.at(((rd%12)+12)%12)+(Math.floor(rd/12)-1);}detNote.textContent="検出音程: "+noteStr;detHz.textContent=r.freq>0?(Math.round(r.freq)+" Hz"):"0 Hz";}
  sendWS({type:"PITCH",player:curP,midi:rawMidi,rms:r.rms});
}
var admRtcPc=null;
async function startAdmSend(outStream){
  try{
    if(admRtcPc){try{admRtcPc.close();}catch(e){}}
    admRtcPc=new RTCPeerConnection({iceServers:new Array()});
    outStream.getAudioTracks().forEach(function(tr){tr.enabled=true;admRtcPc.addTrack(tr,outStream);});
    admRtcPc.onicecandidate=function(ev){if(ev.candidate)sendWS({type:"ADM_ICE",target:"ADMIN",player:curP,candidate:ev.candidate});};
    var offer=await admRtcPc.createOffer({offerToReceiveAudio:false});
    await admRtcPc.setLocalDescription(offer);
    sendWS({type:"ADM_OFFER",player:curP,offer:offer});
  }catch(e){}
}
var rtcPc=null,wRtcStream=null,wEchoDelay=null,wEchoFb=null,wEchoWet=null;
async function startRtcSend(outStream){
  try{
    if(rtcPc){try{rtcPc.close();}catch(e){}}
    rtcPc=new RTCPeerConnection({iceServers:new Array()});
    outStream.getAudioTracks().forEach(function(tr){tr.enabled=true;rtcPc.addTrack(tr,outStream);});
    rtcPc.onicecandidate=function(ev){if(ev.candidate)sendWS({type:"RTC_ICE",target:"TV",player:curP,candidate:ev.candidate});};
    var offer=await rtcPc.createOffer({offerToReceiveAudio:false});
    if(offer&&offer.sdp)offer.sdp=offer.sdp.replace(/useinbandfec=1/g,"useinbandfec=1;stereo=0;sprop-stereo=0;usedtx=0;maxaveragebitrate=128000;cbr=1");await rtcPc.setLocalDescription(offer);
    sendWS({type:"RTC_OFFER",player:curP,offer:offer});
  }catch(e){}
}
function startMic(){
  if(active)return;
  navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:true,sampleRate:48000,channelCount:1}}).catch(function(){return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:true}});}).then(async function(s){
    stream=s;if(navigator.wakeLock)navigator.wakeLock.request("screen").then(function(wl){wakeLock=wl;}).catch(function(){});
    var AC=window.AudioContext||window.webkitAudioContext;try{audioCtx=new AC({latencyHint:"interactive"});}catch(e){audioCtx=new AC();}if(audioCtx.state==="suspended")await audioCtx.resume();
    var rawSrc=audioCtx.createMediaStreamSource(stream);
    var hp=audioCtx.createBiquadFilter();hp.type="highpass";hp.frequency.value=85;
    rawSrc.connect(hp);

    // 48kHz高音質カラオケエコー回路（TV出力用）
    var rtcDest=audioCtx.createMediaStreamDestination();
    var dryG=audioCtx.createGain();dryG.gain.value=1.0;
    wEchoDelay=audioCtx.createDelay(1.0);wEchoDelay.delayTime.value=echoDelaySec;
    wEchoFb=audioCtx.createGain();wEchoFb.gain.value=Math.min(0.60,0.15+echoWet*0.42);
    var lp=audioCtx.createBiquadFilter();lp.type="lowpass";lp.frequency.value=3200;
    wEchoWet=audioCtx.createGain();wEchoWet.gain.value=echoWet*0.8;
    var eq=audioCtx.createBiquadFilter();eq.type="peaking";eq.frequency.value=3200;eq.Q.value=1.2;eq.gain.value=3.5;
    var comp=audioCtx.createDynamicsCompressor();comp.threshold.value=-16;comp.knee.value=12;comp.ratio.value=4;comp.attack.value=0.005;comp.release.value=0.12;
    hp.connect(eq);eq.connect(comp);
    comp.connect(dryG);dryG.connect(rtcDest);
    comp.connect(wEchoDelay);wEchoDelay.connect(lp);lp.connect(wEchoFb);wEchoFb.connect(wEchoDelay);
    lp.connect(wEchoWet);wEchoWet.connect(rtcDest);
    wRtcStream=rtcDest.stream;startRtcSend(wRtcStream);

    active=true;syncSlot();
    var sp=audioCtx.createScriptProcessor(2048,1,1);
    var muteSink=audioCtx.createGain();muteSink.gain.value=0;
    function sendPcmFrame(buf,sr){if(!ws||ws.readyState!==1||!active||!stream)return;var step=Math.max(1,Math.round(sr/16000)),n=Math.floor(buf.length/step);if(n<8)return;var out=new Int16Array(n+1);out[0]=Math.round(sr/step);for(var i=0;i<n;i++){var sum=0,cnt=0;for(var k=0;k<step;k++){var idx=i*step+k;if(idx<buf.length){sum+=buf.subarray(idx,idx+1)[0];cnt++;}}var v=Math.max(-1,Math.min(1,(cnt>0?sum/cnt:0)*1.35));out[i+1]=v<0?v*32768:v*32767;}ws.send(out.buffer);}
    sp.onaudioprocess=function(ev){var ch=ev.inputBuffer.getChannelData(0);processAudioFrame(ch,audioCtx.sampleRate);};
    eq.connect(sp);sp.connect(muteSink);muteSink.connect(audioCtx.destination);workletNode=sp;
  }).catch(function(){alert("マイク許可が必要です（HTTPS経由で開いてください）");});
}
function stopMic(){
  active=false;
  if(rtcPc){try{rtcPc.close();}catch(e){}rtcPc=null;}
  sendWS({type:"RTC_STOP",player:curP});if(admRtcPc){try{admRtcPc.close();}catch(e){}admRtcPc=null;}sendWS({type:"ADM_STOP",player:curP});
  if(workletNode){try{workletNode.onaudioprocess=null;workletNode.disconnect();}catch(e){}workletNode=null;}
  if(wakeLock){wakeLock.release().catch(function(){});wakeLock=null;}
  if(stream)stream.getTracks().forEach(function(t){t.stop();});
  syncSlot();vFill.style.width="0%";
}
setInterval(function(){
  if(!active)return;
  if(audioCtx&&audioCtx.state!=="running"){audioCtx.resume().catch(function(){});}
  if(navigator.wakeLock&&!wakeLock){navigator.wakeLock.request("screen").then(function(wl){wakeLock=wl;}).catch(function(){});}
  var tr=stream&&stream.getAudioTracks().at(0);
  if(!tr||tr.readyState==="ended"||tr.muted){
    active=false;
    if(workletNode){try{workletNode.onaudioprocess=null;workletNode.disconnect();}catch(e){}workletNode=null;}
    startMic();
    return;
  }
  if(!rtcPc||rtcPc.connectionState==="failed"||rtcPc.connectionState==="disconnected"||rtcPc.connectionState==="closed"){
    startRtcSend(stream);
  }
},2000);
})();

