// ── period helpers ─────────────────────────────────────────────────────────
function getPeriodKeys(txs, period){
  const now=new Date();
  let cut=new Date(),mode;
  if(period==='week'||period==='7d'){cut.setDate(now.getDate()-6);mode='day';} // 6 days back = today + 6 = 7 days total
  else if(period==='month'||period==='1m'){cut=new Date(now.getFullYear(),now.getMonth(),1);mode='week';}  // weekly bars for 1M
  else if(period==='quarter'||period==='3m'){cut.setMonth(now.getMonth()-3);mode='week';}
  else if(period==='year'||period==='1y'){cut=new Date(now.getFullYear(),0,1);mode='month';}
  else{
    // 'all': use actual earliest transaction date, bucket by month
    const dates=txs.map(t=>eDate(t)).filter(Boolean).sort((a,b)=>a-b);
    cut=dates.length?new Date(dates[0].getFullYear(),dates[0].getMonth(),1):new Date(now.getFullYear()-1,0,1);
    mode='month';
  }
  const weekOf=d=>{const dd=new Date(d);const day=dd.getDay()||7;dd.setDate(dd.getDate()-day+1);return localDateKey(dd);};
  const qOf=d=>{const q=Math.floor(d.getMonth()/3);return d.getFullYear()+'-Q'+(q+1);};
  let keys=[],getKey,labelKey;
  const inRange=txs.filter(t=>eDate(t)&&eDate(t)>=cut);
  if(mode==='day'){
    const s=new Set();inRange.forEach(t=>s.add(localDateKey(eDate(t))));
    const d=new Date(cut);
    while(d<=now){s.add(localDateKey(d));d.setDate(d.getDate()+1);}
    keys=[...s].sort();
    getKey=t=>localDateKey(eDate(t));
    // European format: DD.MM
    labelKey=k=>{const[,m,dd]=k.split('-');return`${+dd}.${+m}.`;};
  } else if(mode==='week'){
    const s=new Set();inRange.forEach(t=>s.add(weekOf(eDate(t))));
    const d=new Date(cut);
    while(d<=now){s.add(weekOf(d));d.setDate(d.getDate()+7);}
    keys=[...s].sort();getKey=t=>weekOf(eDate(t));
    // European format: DD.MM (start of week)
    labelKey=k=>{const[,m,dd]=k.split('-');return`${+dd}.${+m}.`;};
  } else if(mode==='month'){
    const s=new Set();inRange.forEach(t=>s.add(mKey(eDate(t))));
    const d=new Date(cut);
    while(d<=now){s.add(mKey(d));d.setMonth(d.getMonth()+1);}
    keys=[...s].sort();getKey=t=>mKey(eDate(t));
    // European format: MM.YYYY (full year for "all") or just MM.YY
    labelKey=k=>{const[yr,m]=k.split('-');return`${+m}.${yr.slice(2)}`;};
  } else {
    const s=new Set();inRange.forEach(t=>s.add(qOf(eDate(t))));
    const d=new Date(cut);
    while(d<=now){s.add(qOf(d));d.setMonth(d.getMonth()+3);}
    keys=[...s].sort();getKey=t=>qOf(eDate(t));
    labelKey=k=>k;
  }
  return{keys,getKey,labelKey,inRange,mode};
}

function drawInteractiveBars(canvasId,tooltipId,period,txsAll,col,height,getVal){
  const cv=document.getElementById(canvasId);if(!cv)return;
  const tip=document.getElementById(tooltipId);
  const{keys,getKey,labelKey,mode}=getPeriodKeys(txsAll,period);
  const g={};keys.forEach(k=>g[k]=0);
  txsAll.forEach(t=>{const k=getKey(t);if(g[k]!==undefined)g[k]+=getVal(t);});
  const vals=keys.map(k=>g[k]);
  const ctx=cv.getContext('2d');
  cv.style.width=''; // v185: uvoľniť šírku zamknutú predošlým (skrytým) vykreslením
  const W=cv.offsetWidth||700,H=height||180;
  cv.width=W*devicePixelRatio;cv.height=H*devicePixelRatio;cv.style.width=W+'px';cv.style.height=H+'px';
  ctx.scale(devicePixelRatio,devicePixelRatio);ctx.clearRect(0,0,W,H);
  const mx=Math.max(...vals,1);
  const pd={l:54,r:12,t:12,b:24};
  const cW=W-pd.l-pd.r,cH=H-pd.t-pd.b;
  const bW=Math.max(2,cW/Math.max(keys.length,1)-2);
  const xOf=i=>pd.l+(i/keys.length)*cW+(cW/keys.length-bW)/2;
  function draw(hovIdx=-1){
    ctx.clearRect(0,0,W,H);
    for(let i=0;i<=4;i++){
      const y=pd.t+cH-(cH*i/4);ctx.strokeStyle=document.body.classList.contains('light')?'#d0d8e0':'#1c2733';ctx.lineWidth=.5;
      ctx.beginPath();ctx.moveTo(pd.l,y);ctx.lineTo(W-pd.r,y);ctx.stroke();
      ctx.fillStyle=document.body.classList.contains('light')?'#5a7a95':'#7a9ab5';ctx.font=`9px 'DM Mono',monospace`;ctx.textAlign='right';
      ctx.fillText((mx*i/4).toFixed(0)+'€',pd.l-4,y+3);
    }
    keys.forEach((k,i)=>{
      const v=vals[i];if(!v)return;
      const x=xOf(i),bH=(v/mx)*cH,isHov=i===hovIdx;
      const gr=ctx.createLinearGradient(0,pd.t+cH-bH,0,pd.t+cH);
      gr.addColorStop(0,col+(isHov?'ff':'bb'));gr.addColorStop(1,col+'22');
      ctx.fillStyle=gr;ctx.fillRect(x,pd.t+cH-bH,bW,bH);
      if(isHov){ctx.strokeStyle=col;ctx.lineWidth=1;ctx.strokeRect(x,pd.t+cH-bH,bW,bH);}
    });
    const step=Math.max(1,Math.ceil(keys.length/9));
    keys.forEach((k,i)=>{if(i%step===0){ctx.fillStyle=document.body.classList.contains('light')?'#5a7a95':'#7a9ab5';ctx.font=`8px 'DM Mono',monospace`;ctx.textAlign='center';ctx.fillText(labelKey(k),xOf(i)+bW/2,H-4);}});
  }
  draw();
  const step=Math.max(1,Math.ceil(keys.length/Math.max(1,Math.floor(cW/38))));
  makePinnable(cv, {
    tipEl: tip,
    redrawFn: idx => {
      draw(idx);
      // x-axis labels
      ctx.fillStyle=document.body.classList.contains('light')?'#5a7a95':'#7a9ab5';
      ctx.font=`8px 'DM Mono',monospace`;ctx.textAlign='center';
      keys.forEach((k,i)=>{if(i%step===0)ctx.fillText(labelKey(k),xOf(i)+bW/2,H-4);});
    },
    hitFn: e => {
      const rect=cv.getBoundingClientRect();
      const mx=((e.clientX||e.touches?.[0]?.clientX||0)-rect.left)/rect.width*W;
      let best=-1,bestD=Infinity;
      keys.forEach((_,i)=>{const cx2=xOf(i)+bW/2;const d=Math.abs(mx-cx2);if(d<bestD){bestD=d;best=i;}});
      return bestD<bW*2.5?best:-1;
    },
    tipFn: idx => {
      if(idx<0)return null;
      let label=labelKey(keys[idx]);
      // Week mode: show "DD.MM – DD.MM" range
      if(mode==='week'){
        const ws=new Date(keys[idx]);
        const we=new Date(ws);we.setDate(ws.getDate()+6);
        label=`${ws.getDate()}.${ws.getMonth()+1}. – ${we.getDate()}.${we.getMonth()+1}.`;
      }
      // Month mode for "all": show full "MM.YYYY"
      if(mode==='month'){
        const[yr,m]=keys[idx].split('-');
        label=`${+m}.${yr}`;
      }
      return `<strong>${label}</strong><br><span style="color:${col}">${fabs(vals[idx])}</span>`;
    },
    positionFn: (e,rect) => ({ left: Math.min((e.clientX||0)-rect.left+12,W-130), top: 8 }),
    borderColorFn: ()=>col,
  });
  // Initial draw with x-axis labels
  ctx.fillStyle=document.body.classList.contains('light')?'#5a7a95':'#7a9ab5';
  ctx.font=`8px 'DM Mono',monospace`;ctx.textAlign='center';
  keys.forEach((k,i)=>{if(i%step===0)ctx.fillText(labelKey(k),xOf(i)+bW/2,H-4);});
}

function rTimeChart(){
  const expTx=anTx().filter(t=>t.amount<0);
  drawInteractiveBars('c-time','c-time-tip',period,expTx,'#5ea8d8',160,t=>txSpendParts(t).spend); // v174: bez odloženého
}

let catPeriod='month', topMPeriod='month';

