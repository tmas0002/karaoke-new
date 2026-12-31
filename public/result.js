(function(){
var bgmT=null,autoT=null,bgmC=null,bgmM=null,animF=null;
window.stopResultBgm=function(){
  if(bgmT){clearInterval(bgmT);bgmT=null;}
  if(autoT){clearInterval(autoT);autoT=null;}
  if(animF){cancelAnimationFrame(animF);animF=null;}
  if(bgmM){try{bgmM.disconnect();}catch(e){}bgmM=null;}
};
function playFanfare(hi){
  window.stopResultBgm();
  try{
    var AC=window.AudioContext||window.webkitAudioContext;
    if(!window._sharedTvActx||window._sharedTvActx.state==="closed"){window._sharedTvActx=new AC();}
    bgmC=window._sharedTvActx;
    var fire=function(){
      if(!bgmC||bgmC.state==="closed")return;
      var m=bgmC.createGain();m.gain.value=0.22;m.connect(bgmC.destination);bgmM=m;
      var now=bgmC.currentTime;
      var notes=hi?new Array({f:523.25,t:0,d:0.13},{f:659.25,t:0.12,d:0.13},{f:783.99,t:0.24,d:0.15},{f:1046.5,t:0.39,d:0.75}):new Array({f:440,t:0,d:0.14},{f:554.37,t:0.14,d:0.14},{f:659.25,t:0.28,d:0.6});
      notes.forEach(function(n){var o=bgmC.createOscillator(),g=bgmC.createGain();o.type="triangle";o.frequency.setValueAtTime(n.f,now+n.t);g.gain.setValueAtTime(0.001,now+n.t);g.gain.linearRampToValueAtTime(0.55,now+n.t+0.03);g.gain.exponentialRampToValueAtTime(0.001,now+n.t+n.d);o.connect(g);g.connect(m);o.start(now+n.t);o.stop(now+n.t+n.d+0.02);});
      var ch=new Array(new Array(349.23,440,523.25,659.25),new Array(329.63,392,493.88,587.33),new Array(293.66,349.23,440,523.25),new Array(392,493.88,587.33,698.46)),st=0;
      function pc(){if(!bgmM||!bgmC||bgmC.state==="closed")return;var t0=bgmC.currentTime;ch.at(st%ch.length).forEach(function(fq){var o=bgmC.createOscillator(),g=bgmC.createGain();o.type="sine";o.frequency.setValueAtTime(fq,t0);g.gain.setValueAtTime(0.001,t0);g.gain.linearRampToValueAtTime(0.18,t0+0.15);g.gain.exponentialRampToValueAtTime(0.001,t0+1.45);o.connect(g);g.connect(bgmM);o.start(t0);o.stop(t0+1.5);});st++;}
      setTimeout(pc,650);bgmT=setInterval(pc,1550);
    };
    if(bgmC.state==="suspended"){bgmC.resume().then(fire).catch(fire);}else{fire();}
  }catch(e){}
}
function drawRadar(cv,d,col){
  var ctx=cv.getContext("2d"),W=cv.width,H=cv.height,cx=W/2,cy=H/2,R=Math.min(W,H)*0.34;
  ctx.clearRect(0,0,W,H);
  var vals=new Array(d.pPct,d.sPct,d.ePct,d.rPct,d.lPct),lbls=new Array("音程","安定性","表現力","リズム","ロング");
  for(var lv=1;lv<=4;lv++){ctx.beginPath();for(var i=0;i<5;i++){var a=-Math.PI/2+(Math.PI*2/5)*i,r=R*(lv/4),x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.closePath();ctx.strokeStyle="rgba(255,255,255,0.16)";ctx.lineWidth=1;ctx.stroke();}
  ctx.beginPath();
  for(var i=0;i<5;i++){var a=-Math.PI/2+(Math.PI*2/5)*i,v=Math.max(0.15,Math.min(1,vals.at(i)/100)),x=cx+Math.cos(a)*R*v,y=cy+Math.sin(a)*R*v;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
  ctx.closePath();ctx.fillStyle="rgba(250,204,21,0.28)";ctx.fill();ctx.strokeStyle=col||"#fde047";ctx.lineWidth=2.5;ctx.stroke();
  ctx.font="bold 11px sans-serif";ctx.fillStyle="#e2e8f0";ctx.textAlign="center";ctx.textBaseline="middle";
  for(var i=0;i<5;i++){var a=-Math.PI/2+(Math.PI*2/5)*i;ctx.fillText(lbls.at(i),cx+Math.cos(a)*(R+18),cy+Math.sin(a)*(R+18));}
}
window.renderDeluxeResult=function(res,meta){
  var old=document.getElementById("kResOv");if(old)old.remove();
  var top=res.at(0),hi=(top.sc>=85);
  var ov=document.createElement("div");ov.id="kResOv";
  ov.style.cssText="position:fixed;inset:0;background:radial-gradient(circle at center,rgba(30,27,75,0.96) 0%,rgba(9,9,11,0.98) 85%);display:flex;align-items:center;justify-content:center;z-index:9999;padding:12px;";
  document.body.appendChild(ov);

  var cf=document.createElement("canvas");cf.width=960;cf.height=540;
  cf.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;";
  ov.appendChild(cf);
  var cctx=cf.getContext("2d"),pts=new Array();
  for(var i=0;i<(hi?70:25);i++)pts.push({x:Math.random()*960,y:Math.random()*540-540,vy:1.8+Math.random()*2.5,vx:(Math.random()-0.5)*1.5,sz:4+Math.random()*5,c:new Array("#fde047","#38bdf8","#fb7185","#4ade80","#c084fc").at(i%5)});
  function loopCf(){cctx.clearRect(0,0,960,540);pts.forEach(function(p){p.y+=p.vy;p.x+=p.vx;if(p.y>540)p.y=-10;cctx.fillStyle=p.c;cctx.fillRect(p.x,p.y,p.sz,p.sz*0.6);});animF=requestAnimationFrame(loopCf);}
  loopCf();

  var card=document.createElement("div");
  card.style.cssText="position:relative;z-index:2;background:linear-gradient(180deg,#18181b,#09090b);border:3px solid #f59e0b;border-radius:22px;padding:18px 26px;width:94vw;max-width:860px;max-height:92vh;overflow-y:auto;box-shadow:0 12px 40px rgba(0,0,0,0.85);text-align:center;";
  ov.appendChild(card);

  var hd=document.createElement("div");hd.style.cssText="color:#fde047;font-weight:900;font-size:23px;letter-spacing:2px;margin-bottom:12px;text-shadow:0 2px 10px rgba(245,158,11,0.5);";
  hd.textContent="★ 精密採点AI 結果発表 ★";card.appendChild(hd);

  res.forEach(function(r,idx){
    var bx=document.createElement("div");
    bx.style.cssText="background:rgba(15,23,42,0.85);border:2px solid "+r.col+";border-left:10px solid "+r.col+";border-radius:16px;padding:12px 16px;margin-bottom:10px;display:grid;grid-template-columns:1fr 165px;gap:12px;align-items:center;text-align:left;";
    card.appendChild(bx);

    var left=document.createElement("div");bx.appendChild(left);
    var tr=document.createElement("div");tr.style.cssText="display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid rgba(255,255,255,0.12);padding-bottom:6px;margin-bottom:8px;";left.appendChild(tr);
    var rkWrap=document.createElement("div");rkWrap.style.cssText="display:flex;align-items:center;gap:8px;flex-wrap:wrap;";tr.appendChild(rkWrap);var rk=document.createElement("span");rk.style.cssText="font-weight:900;font-size:20px;color:"+r.col+";";rk.textContent=(idx===0?"👑 1位  ":(idx+1)+"位  ")+r.p;rkWrap.appendChild(rk);var bdBox=document.createElement("span");bdBox.setAttribute("data-badge-player",r.p);bdBox.style.cssText="display:inline-flex;gap:5px;flex-wrap:wrap;";rkWrap.appendChild(bdBox);
    var scEl=document.createElement("span");scEl.style.cssText="font-weight:900;font-size:36px;color:#fde047;text-shadow:0 0 14px rgba(253,224,71,0.5);";scEl.textContent="0.000 点";tr.appendChild(scEl);

    var stT=Date.now(),dur=1100;
    function tickSc(){var p=Math.min(1,(Date.now()-stT)/dur),e=1-Math.pow(1-p,3);scEl.textContent=(r.sc*e).toFixed(3)+" 点";if(p<1)requestAnimationFrame(tickSc);}
    tickSc();

    var gr=document.createElement("div");gr.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;margin-bottom:8px;";left.appendChild(gr);
    new Array({l:"🎯 音程正確率",v:r.d.pPct,c:"#38bdf8"},{l:"📏 安定性",v:r.d.sPct,c:"#4ade80"},{l:"✨ 表現力",v:r.d.ePct,c:"#facc15"},{l:"🥁 リズム",v:r.d.rPct,c:"#fb7185"},{l:"🎵 ロングトーン",v:r.d.lPct,c:"#c084fc"}).forEach(function(m){
      var it=document.createElement("div");gr.appendChild(it);
      var mt=document.createElement("div");mt.style.cssText="display:flex;justify-content:space-between;font-size:11px;font-weight:bold;margin-bottom:2px;";it.appendChild(mt);
      var s1=document.createElement("span");s1.style.color="#e2e8f0";s1.textContent=m.l;mt.appendChild(s1);
      var s2=document.createElement("span");s2.style.color=m.c;s2.textContent=m.v+"%";mt.appendChild(s2);
      var bb=document.createElement("div");bb.style.cssText="width:100%;height:6px;background:#1e293b;border-radius:4px;overflow:hidden;";it.appendChild(bb);
      var bf=document.createElement("div");bf.style.cssText="width:"+Math.min(100,Math.max(5,m.v))+"%;height:100%;background:"+m.c+";";bb.appendChild(bf);
    });

    var tc=document.createElement("div");tc.style.cssText="display:flex;flex-wrap:wrap;gap:10px;background:#09090b;padding:6px 10px;border-radius:8px;font-size:12px;font-weight:bold;";left.appendChild(tc);
    var bVal=(typeof r.d.bonus==="number")?r.d.bonus:0,baseVal=(typeof r.d.baseTotal==="number")?r.d.baseTotal:Math.max(0,r.sc-bVal);new Array({t:"〜 ビブラート: "+r.d.vib+"回",c:"#38bdf8"},{t:"↗ しゃくり: "+r.d.sha+"回",c:"#4ade80"},{t:"🎶 こぶし: "+r.d.kob+"回",c:"#facc15"},{t:"↘ フォール: "+(r.d.fall||0)+"回",c:"#fb7185"},{t:"✨ 技法加点: +"+bVal.toFixed(2)+"点（素点 "+baseVal.toFixed(3)+"点）",c:"#fde047"}).forEach(function(x){
      var sp=document.createElement("span");sp.style.color=x.c;sp.textContent=x.t;tc.appendChild(sp);
    });

    var rcv=document.createElement("canvas");rcv.width=165;rcv.height=165;bx.appendChild(rcv);
    drawRadar(rcv,r.d,r.col);
  });

  if(meta&&typeof meta.duetSync==="number"){var dBox=document.createElement("div");dBox.style.cssText="margin:6px auto 4px;padding:7px 18px;border-radius:999px;background:linear-gradient(90deg,rgba(56,189,248,0.22),rgba(244,114,182,0.22));border:1.5px solid #f472b6;color:#fbcfe8;font-size:15px;font-weight:900;display:inline-block;";dBox.textContent="💞 デュエット相性度: "+meta.duetSync+"%（2人のハーモニーシンクロ率）";card.appendChild(dBox);} var adv=document.createElement("div");adv.style.cssText="margin-top:6px;font-size:15px;color:#38bdf8;font-weight:bold;";
  adv.textContent=top.sc>=95?"🏆 圧巻のパーフェクト級！素晴らしい歌声です！":(top.sc>=90?"🌟 90点突破おめでとう！高水準の仕上がりです！":"ナイス歌唱！次は90点超えを目指そう！");
  card.appendChild(adv);

  var sec=10,btn=document.createElement("button");
  btn.style.cssText="margin-top:12px;padding:10px 30px;border-radius:999px;border:none;background:linear-gradient(90deg,#f59e0b,#d97706);color:#09090b;font-weight:900;cursor:pointer;font-size:14px;";
  btn.textContent="次の曲へ（あと "+sec+"秒で自動終了）";card.appendChild(btn);
  btn.onclick=function(){if(window.closeResultAndNext)window.closeResultAndNext();};

try{
    var sMeta=meta||window._lastResultSong||{};
    fetch("/api/scores",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({songId:sMeta.id||"",title:sMeta.title||"",artist:sMeta.artist||"",results:res})}).then(function(r){return r.json();}).then(function(d){
      if(!d||!d.badges)return;
      Object.keys(d.badges).forEach(function(pl){
        var bInfo=d.badges[pl],box=card.querySelector('[data-badge-player="'+pl+'"]');
        if(!box)return;
        if(bInfo.isAllTimeBest){var b1=document.createElement("span");b1.style.cssText="background:linear-gradient(90deg,#ef4444,#f59e0b);color:#fff;font-size:11px;font-weight:900;padding:2px 9px;border-radius:999px;box-shadow:0 0 10px rgba(245,158,11,0.7);";b1.textContent="🎉 歴代1位更新！";box.appendChild(b1);}
        if(bInfo.isTodayBest){var b2=document.createElement("span");b2.style.cssText="background:linear-gradient(90deg,#0284c7,#38bdf8);color:#fff;font-size:11px;font-weight:900;padding:2px 9px;border-radius:999px;box-shadow:0 0 10px rgba(56,189,248,0.7);";b2.textContent="👑 本日第1位！";box.appendChild(b2);}
      });
    }).catch(function(){});
  }catch(e){}
  playFanfare(hi);
  autoT=setInterval(function(){sec--;if(sec<=0){if(window.closeResultAndNext)window.closeResultAndNext();}else btn.textContent="次の曲へ（あと "+sec+"秒で自動終了）";},1000);
};
})();