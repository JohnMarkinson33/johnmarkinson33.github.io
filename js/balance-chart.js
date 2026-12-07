// ==================== STAV ÚČTU CHART ====================
let balPeriod = '1m';

function setBalPeriod(p, btn) {
  balPeriod = p;
  // v180: čipy — vybrané obdobie = .sel (.on by znamenalo „vylúčené")
  document.querySelectorAll('#bal-chips .chip').forEach(b => b.classList.toggle('sel', b.id==='bal-'+p));
  rBalanceChart();
}

function rBalanceChart() {
  const sec = document.getElementById('balance-sec');
  const accTx = TX.filter(t => t.source === 'account' && _inAnScope(t) && eDate(t)).sort((a,b)=>eDate(a)-eDate(b));
  if (!accTx.length) { if(sec) sec.style.display='none'; return; }
  if(sec) sec.style.display='block';
  const now = new Date();
  const cut = new Date();
  if (balPeriod==='7d')  cut.setDate(now.getDate()-6);  // 7 days incl. today
  else if (balPeriod==='1m')  cut.setFullYear(now.getFullYear(),now.getMonth(),1);
  else if (balPeriod==='4m')  cut.setMonth(now.getMonth()-4);
  else if (balPeriod==='1y')  cut.setFullYear(now.getFullYear()-1);
  else {
    const earliest=accTx[0]?eDate(accTx[0]):null;
    cut.setTime(earliest?new Date(earliest.getFullYear(),earliest.getMonth(),1).getTime():new Date(2000,0,1).getTime());
  }

  // Balance chart uses day mode for 7D+1M, week for 4M, month for 1Y+all
  const balMode = (balPeriod==='7d'||balPeriod==='1m') ? 'day'
                : (balPeriod==='4m') ? 'week'
                : 'month';

  // Build keys for the chosen mode
  const weekOf=d=>{const dd=new Date(d);const day=dd.getDay()||7;dd.setDate(dd.getDate()-day+1);return localDateKey(dd);};
  let keys=[], getKey, labelKey;
  if(balMode==='day'){
    const s=new Set();const d=new Date(cut);
    while(d<=now){s.add(localDateKey(d));d.setDate(d.getDate()+1);}
    accTx.filter(t=>eDate(t)>=cut).forEach(t=>s.add(localDateKey(eDate(t))));
    keys=[...s].sort();
    getKey=t=>localDateKey(eDate(t));
    labelKey=k=>{const[,m,dd]=k.split('-');return`${+dd}.${+m}.`;};
  } else if(balMode==='week'){
    const s=new Set();const d=new Date(cut);
    while(d<=now){s.add(weekOf(d));d.setDate(d.getDate()+7);}
    accTx.filter(t=>eDate(t)>=cut).forEach(t=>s.add(weekOf(eDate(t))));
    keys=[...s].sort();
    getKey=t=>weekOf(eDate(t));
    labelKey=k=>{const[,m,dd]=k.split('-');return`${+dd}.${+m}.`;};
  } else {
    const s=new Set();const d=new Date(cut);
    while(d<=now){s.add(mKey(d));d.setMonth(d.getMonth()+1);}
    accTx.filter(t=>eDate(t)>=cut).forEach(t=>s.add(mKey(eDate(t))));
    keys=[...s].sort();
    getKey=t=>mKey(eDate(t));
    labelKey=k=>{const[yr,m]=k.split('-');return`${+m}.${yr}`;};
  }

  if(!keys.length){ if(sec) sec.style.display='none'; return; }
  let runBal = _scopeOpening();
  accTx.filter(t=>eDate(t)<cut).forEach(t=>runBal+=t.amount);
  const daily={};
  accTx.filter(t=>eDate(t)>=cut).forEach(t=>{const k=getKey(t);if(k)daily[k]=(daily[k]||0)+t.amount;});
  const balPts=[]; let bal=runBal;
  keys.forEach(k=>{bal+=(daily[k]||0);balPts.push({k,bal});});

  const cv=document.getElementById('c-balance'); if(!cv)return;
  const tip=document.getElementById('bal-tooltip');
  const ctx=cv.getContext('2d');
  cv.style.width=''; // v185: uvoľniť šírku zamknutú predošlým (skrytým) vykreslením
  const W=cv.offsetWidth||700, H=180;
  cv.width=W*devicePixelRatio; cv.height=H*devicePixelRatio;
  cv.style.width=W+'px'; cv.style.height=H+'px';
  ctx.scale(devicePixelRatio,devicePixelRatio);
  const minV=Math.min(...balPts.map(p=>p.bal)), maxV=Math.max(...balPts.map(p=>p.bal),minV+1);
  const pad={l:64,r:14,t:14,b:26};
  const cW=W-pad.l-pad.r, cH=H-pad.t-pad.b;
  const xOf=i=>pad.l+(i/(balPts.length-1||1))*cW;
  const yOf=v=>pad.t+cH-((v-minV)/(maxV-minV))*cH;
  const isLight=()=>document.body.classList.contains('light');

  const balStep=Math.max(1,Math.ceil(balPts.length/Math.max(1,Math.floor(cW/44))));

  function draw(hovIdx=-1){
    ctx.clearRect(0,0,W,H);
    for(let i=0;i<=4;i++){
      const y=pad.t+cH-(cH*i/4),v=minV+(maxV-minV)*i/4;
      ctx.strokeStyle=isLight()?'#d0d8e0':'#1c2733';ctx.lineWidth=.5;
      ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(W-pad.r,y);ctx.stroke();
      ctx.fillStyle=isLight()?'#5a7a95':'#7a9ab5';ctx.font=`9px 'DM Mono',monospace`;ctx.textAlign='right';
      ctx.fillText(v.toFixed(0)+'€',pad.l-4,y+3);
    }
    if(minV<0&&maxV>0){
      const zy=yOf(0);ctx.strokeStyle='rgba(224,92,92,.4)';ctx.lineWidth=1;ctx.setLineDash([4,4]);
      ctx.beginPath();ctx.moveTo(pad.l,zy);ctx.lineTo(W-pad.r,zy);ctx.stroke();ctx.setLineDash([]);
    }
    // Line only, no area fill
    ctx.beginPath();ctx.strokeStyle='#5bc17c';ctx.lineWidth=2;ctx.lineJoin='round';
    balPts.forEach((p,i)=>i===0?ctx.moveTo(xOf(i),yOf(p.bal)):ctx.lineTo(xOf(i),yOf(p.bal)));
    ctx.stroke();
    // Hover dot only
    if(hovIdx>=0){
      const p=balPts[hovIdx];
      ctx.beginPath();ctx.arc(xOf(hovIdx),yOf(p.bal),5,0,Math.PI*2);
      ctx.fillStyle='#5bc17c';ctx.fill();
      ctx.strokeStyle=isLight()?'rgba(255,255,255,.8)':'rgba(13,17,23,.8)';ctx.lineWidth=1.5;ctx.stroke();
      const x=xOf(hovIdx);ctx.save();ctx.strokeStyle='rgba(91,193,124,.3)';ctx.lineWidth=1;ctx.setLineDash([3,3]);
      ctx.beginPath();ctx.moveTo(x,pad.t);ctx.lineTo(x,pad.t+cH);ctx.stroke();ctx.setLineDash([]);ctx.restore();
    }
    // X-axis labels
    balPts.forEach((p,i)=>{if(i%balStep===0){ctx.fillStyle=isLight()?'#5a7a95':'#7a9ab5';ctx.font=`8px 'DM Mono',monospace`;ctx.textAlign='center';ctx.fillText(labelKey(p.k),xOf(i),H-4);}});
  }

  draw();
  makePinnable(cv, {
    tipEl: tip,
    redrawFn: idx => draw(idx),
    hitFn: e => {
      const rect=cv.getBoundingClientRect();
      const mx=((e.clientX||e.touches?.[0]?.clientX||0)-rect.left)/rect.width*W;
      let best=-1,bestD=Infinity;
      balPts.forEach((_,i)=>{const d=Math.abs(xOf(i)-mx);if(d<bestD){bestD=d;best=i;}});
      return bestD<cW/balPts.length*1.5?best:-1;
    },
    tipFn: idx => {
      const p=balPts[idx]; if(!p)return null;
      // Day mode: show full DD.MM.YYYY; week: DD.MM.–DD.MM.; month: MM.YYYY
      let dateStr=labelKey(p.k);
      if(balMode==='day'){const[yr,m,dd]=p.k.split('-');dateStr=`${+dd}.${+m}.${yr}`;}
      else if(balMode==='week'){
        const ws=new Date(p.k);const we=new Date(ws);we.setDate(ws.getDate()+6);
        dateStr=`${ws.getDate()}.${ws.getMonth()+1}. – ${we.getDate()}.${we.getMonth()+1}.`;
      }
      return `<strong>${dateStr}</strong><br><span style="color:${p.bal>=0?'var(--grn)':'var(--red)'}">${fe(p.bal)}</span>`;
    },
    positionFn: (e,rect) => ({ left: Math.min((e.clientX||0)-rect.left+12,W-130), top: 8 }),
    borderColorFn: idx => balPts[idx]?.bal>=0?'var(--grn)':'var(--red)',
  });
}
