// ==================== PREHĽADY ====================
function initPrehlady(){
  try{
    const months=[...new Set(TX.map(t=>{const d=eDate(t);return d?mKey(d):null;}).filter(Boolean))].sort().reverse();
    const opts=months.map(m=>`<option value="${m}">${m}</option>`).join('');
    const ca=document.getElementById('cmp-a');
    const cb=document.getElementById('cmp-b');
    if(ca){ca.innerHTML=opts;if(months.length>0)ca.value=months[0];}
    if(cb){cb.innerHTML=opts;if(months.length>1)cb.value=months[1];}
  }catch(e){console.error('initPrehlady setup',e);}
  // Each section isolated: one failing part must not blank the whole tab
  try{renderComparison();}catch(e){console.error('renderComparison',e);}
  try{renderSavings();}catch(e){console.error('renderSavings',e);}
  try{initRecurMonSel(); renderRecurring();}catch(e){
    console.error('renderRecurring',e);
    const rl=document.getElementById('recur-status');
    if(rl) rl.innerHTML='<div style="color:var(--red);font-size:11px;padding:12px">Chyba pravidelných platieb: '+(e.message||e)+'</div>';
  }
}

// COMPARISON
function renderComparison(){
  const ma=document.getElementById('cmp-a')?.value;
  const mb=document.getElementById('cmp-b')?.value;
  if(!ma||!mb)return;
  // v153 audit: cez anTx (scope účtu, vylúčené, splátky KK, vylúčené tagy) + môj podiel — konzistentné s pivotom
  const _cmpBase=anTx({});
  const txA=_cmpBase.filter(t=>mKey(eDate(t))===ma);
  const txB=_cmpBase.filter(t=>mKey(eDate(t))===mb);
  // v165: porovnávame SPOTREBU, nie spotrebu+odložené (graf pod tým už sporenie vynechával)
  const pA=sumSpendParts(txA.filter(t=>t.amount<0)), pB=sumSpendParts(txB.filter(t=>t.amount<0));
  const expA=pA.spend, expB=pB.spend;
  const diff=expA-expB;
  const diffPct=expB?((diff/expB)*100):0;
  document.getElementById('cmp-stats').innerHTML=`
    <div class="sc r" style="margin:0"><div class="sc-l">Spotreba ${ma}</div><div class="sc-v neg">${fabs(expA)}</div><div class="sc-s">${txA.filter(t=>t.amount<0).length} txn</div>${pA.saved>0.005?`<div class="sc-s" style="color:var(--pur)">+ odložené <span style="white-space:nowrap">${fabs(pA.saved)}</span></div>`:''}</div>
    <div class="sc ${diff<=0?'g':'r'}" style="margin:0"><div class="sc-l">Rozdiel</div><div class="sc-v ${diff<=0?'pos':'neg'}">${diff<=0?'−':'+'} ${fabs(Math.abs(diff))}</div><div class="sc-s">${diffPct>=0?'+':''}${diffPct.toFixed(0)}%</div></div>
    <div class="sc r" style="margin:0"><div class="sc-l">Spotreba ${mb}</div><div class="sc-v neg">${fabs(expB)}</div><div class="sc-s">${txB.filter(t=>t.amount<0).length} txn</div>${pB.saved>0.005?`<div class="sc-s" style="color:var(--pur)">+ odložené <span style="white-space:nowrap">${fabs(pB.saved)}</span></div>`:''}</div>`;
  // v165: + pseudo-kategória Nezaradené, nech sa výdavky bez kategórie neschovajú
  const catd=getCatD().filter(c=>!isNotSpendCat(c.id)).concat([{id:'__none',l:'Nezaradené',c:'#8a97a5'}]);
  const bcA={},bcB={};
  txA.forEach(t=>{getTxCatAmounts(t).forEach(({category,amount})=>{if(amount<0&&!isNotSpendCat(category)){const root=getCatRootId(category)||'__none';bcA[root]=(bcA[root]||0)+Math.abs(amount);}});});
  txB.forEach(t=>{getTxCatAmounts(t).forEach(({category,amount})=>{if(amount<0&&!isNotSpendCat(category)){const root=getCatRootId(category)||'__none';bcB[root]=(bcB[root]||0)+Math.abs(amount);}});});
  // Only show root categories (subcats aggregated)
  const activeCats=catd.filter(c=>!c.parentId&&(bcA[c.id]||0)+(bcB[c.id]||0)>0);
  const maxV=Math.max(...activeCats.flatMap(c=>[bcA[c.id]||0,bcB[c.id]||0]),1);
  const cv=document.getElementById('cmp-chart');if(!cv)return;
  const tip=document.getElementById('cmp-tip');
  const ctx=cv.getContext('2d');
  const W=cv.offsetWidth||700,H=180;
  cv.width=W*devicePixelRatio;cv.height=H*devicePixelRatio;cv.style.width=W+'px';cv.style.height=H+'px';
  ctx.scale(devicePixelRatio,devicePixelRatio);
  const n=activeCats.length;if(!n)return;
  const pd={l:10,r:10,t:10,b:50};
  const cW=W-pd.l-pd.r,cH=H-pd.t-pd.b;
  const grpW=cW/n,bW=Math.min(16,grpW/3);
  function draw(hovIdx=-1){
    ctx.clearRect(0,0,W,H);
    activeCats.forEach((cat,i)=>{
      const x=pd.l+i*grpW+grpW/2;
      const vA=bcA[cat.id]||0,vB=bcB[cat.id]||0;
      const isHov=i===hovIdx;
      const hA=(vA/maxV)*cH,hB=(vB/maxV)*cH;
      ctx.fillStyle=cat.c+(isHov?'ff':'99');ctx.fillRect(x-bW-2,pd.t+cH-hA,bW,hA);
      ctx.fillStyle=cat.c+(isHov?'88':'44');ctx.fillRect(x+2,pd.t+cH-hB,bW,hB);
      if(isHov){
        ctx.strokeStyle=cat.c;ctx.lineWidth=1;
        ctx.strokeRect(x-bW-2,pd.t+cH-hA,bW,hA);
        ctx.strokeRect(x+2,pd.t+cH-hB,bW,hB);
      }
      ctx.fillStyle=document.body.classList.contains('light')?'#5a7a95':'#7a9ab5';ctx.font=`8px 'DM Mono',monospace`;ctx.textAlign='center';
      ctx.fillText(cat.l.slice(0,7),x,H-5);
    });
    ctx.fillStyle='#5ea8d8';ctx.font=`9px 'DM Mono',monospace`;ctx.textAlign='left';
    ctx.fillRect(pd.l,H-22,10,8);ctx.fillStyle='#7a9ab5';ctx.fillText(ma,pd.l+13,H-14);
    ctx.fillStyle='#2a4a60';ctx.fillRect(pd.l+60,H-22,10,8);ctx.fillStyle='#7a9ab5';ctx.fillText(mb,pd.l+73,H-14);
  }
  draw();
  makePinnable(cv, {
    tipEl: tip,
    redrawFn: idx => draw(idx),
    hitFn: e => {
      const rect=cv.getBoundingClientRect();
      const mx=((e.clientX||e.touches?.[0]?.clientX||0)-rect.left)/rect.width*W;
      let best=-1,bestD=Infinity;
      activeCats.forEach((_,i)=>{const x=pd.l+i*(cW/n)+cW/n/2;const d=Math.abs(mx-x);if(d<bestD){bestD=d;best=i;}});
      return bestD<(cW/n)*0.6?best:-1;
    },
    tipFn: idx => {
      if(idx<0) return null;
      const cat=activeCats[idx],vA=bcA[cat.id]||0,vB=bcB[cat.id]||0,diff2=vA-vB;
      return `<strong style="color:${cat.c}">${cat.l}</strong><br>${ma}: <strong>${fabs(vA)}</strong><br>${mb}: <strong>${fabs(vB)}</strong><br><span style="color:${diff2<=0?'var(--grn)':'var(--red)'}">Rozdiel: ${diff2>=0?'+':''}${fe(diff2)}</span>`;
    },
    positionFn: (e,rect) => ({ left: Math.min((e.clientX||0)-rect.left+12,W-160), top: 8 }),
    borderColorFn: idx => activeCats[idx]?.c,
  });
}

// Preklik mesiacov pri "Príjmy vs Výdavky" (◄ ►); s rollom roka ak je zvolený konkrétny rok
function renderSavings(){
  const _ts=_anTrendSel(); // v175: obdobie Analýzy
  const selYear=_ts.year, selMonth=_ts.mon;
  // B4: kanonický filter — eDate, bez splátok KK, excluded a vylúčených tagov; sumy cez txMyAmount
  let baseTx=anTx(selYear?{year:+selYear}:{});
  if(_ts.range) baseTx=baseTx.filter(t=>_inRng(t,_ts.range));
  const months=[...new Set(baseTx.map(t=>mKey(eDate(t))).filter(Boolean))].sort();
  // If month selected → show days of that month
  let data,labelFn,useDaily=false;
  if(selYear&&selMonth!==null){
    useDaily=true;
    const yr=+selYear,mo=selMonth;
    const dim=new Date(yr,mo+1,0).getDate();
    data=Array.from({length:dim},(_,i)=>{
      const d=String(i+1).padStart(2,'0');
      const dayTx=baseTx.filter(t=>{const d=eDate(t);return d.getMonth()===mo&&d.getDate()===i+1;});
      const inc=dayTx.filter(t=>t.amount>0).reduce((s,t)=>s+txMyAmount(t),0);
      // v165: miera úspor meria príjem mínus SPOTREBU — odložené je úspora, nie výdavok
      const pp=sumSpendParts(dayTx.filter(t=>t.amount<0));
      const exp=pp.spend;
      return{m:yr+'-'+String(mo+1).padStart(2,'0')+'-'+d,inc,exp,saved:inc-exp,odl:pp.saved,label:d+'.'};
    });
  } else {
    data=months.map(m=>{
      const mTx=baseTx.filter(t=>mKey(eDate(t))===m);
      const inc=mTx.filter(t=>t.amount>0).reduce((s,t)=>s+txMyAmount(t),0);
      const pp=sumSpendParts(mTx.filter(t=>t.amount<0));
      const exp=pp.spend;
      return{m,inc,exp,saved:inc-exp,odl:pp.saved,label:m.slice(5)};
    });
  }
  if(!data.length)return;
  const prevMap={};data.forEach((d,i)=>{if(i>0)prevMap[d.m]={inc:data[i-1].inc,exp:data[i-1].exp,saved:data[i-1].saved};});
  // Outlier-cap
  const allV=data.flatMap(d=>[d.inc,d.exp]).filter(v=>v>0).sort((a,b)=>a-b);
  const p95=allV[Math.floor(allV.length*0.95)]||1;
  const maxV=Math.max(p95*1.3,1);
  const avgRate=data.filter(d=>d.inc>0).reduce((s,d)=>s+d.saved/d.inc*100,0)/Math.max(data.filter(d=>d.inc>0).length,1);
  const avgSaved=data.reduce((s,d)=>s+d.saved,0)/Math.max(data.length,1);
  const totalInc=data.reduce((s,d)=>s+d.inc,0);
  const totalExp=data.reduce((s,d)=>s+d.exp,0);
  const totalOdl=data.reduce((s,d)=>s+(d.odl||0),0);
  const totalSaved=totalInc-totalExp;
  const period=useDaily?data.length+' dní':data.length+' mes.';
  document.getElementById('sv-stats').innerHTML=`
    <div class="sc g" style="margin:0"><div class="sc-l">Celkové príjmy</div><div class="sc-v pos">${fabs(totalInc)}</div></div>
    <div class="sc r" style="margin:0"><div class="sc-l">Celková spotreba</div><div class="sc-v neg">${fabs(totalExp)}</div>${totalOdl>0.005?`<div class="sc-s" style="color:var(--pur)">+ odložené <span style="white-space:nowrap">${fabs(totalOdl)}</span></div>`:''}</div>
    <div class="sc ${totalSaved>=0?'g':'r'}" style="margin:0"><div class="sc-l">Celková úspora</div><div class="sc-v ${totalSaved>=0?'pos':'neg'}">${totalSaved>=0?'+':''}${fabs(Math.abs(totalSaved))}</div><div class="sc-s">za ${period}</div>${totalOdl>0.005?`<div class="sc-s" style="color:var(--pur)">z toho <span style="white-space:nowrap">odložené ${fabs(totalOdl)}</span></div>`:''}</div>
    <div class="sc ${avgRate>=0?'g':'r'}" style="margin:0"><div class="sc-l">Priem. úspora / mes.</div><div class="sc-v ${avgRate>=0?'pos':'neg'}">${fe(avgSaved)}</div><div class="sc-s">${avgRate.toFixed(1)}% savings rate</div></div>`;
  const cv=document.getElementById('sv-chart');if(!cv)return;
  const tip=document.getElementById('sv-tip');
  const ctx=cv.getContext('2d');
  const W=cv.offsetWidth||700,H=200;
  cv.width=W*devicePixelRatio;cv.height=H*devicePixelRatio;cv.style.width=W+'px';cv.style.height=H+'px';
  ctx.scale(devicePixelRatio,devicePixelRatio);
  const pd={l:56,r:14,t:14,b:28};
  const cW=W-pd.l-pd.r,cH=H-pd.t-pd.b;
  const bW=Math.max(3,cW/data.length/3-2);
  function draw(hovIdx=-1){
    ctx.clearRect(0,0,W,H);
    ctx.strokeStyle=document.body.classList.contains('light')?'#d0d8e0':'#1c2733';ctx.lineWidth=.5;
    for(let i=0;i<=4;i++){
      const y=pd.t+cH-(cH*i/4);ctx.beginPath();ctx.moveTo(pd.l,y);ctx.lineTo(W-pd.r,y);ctx.stroke();
      ctx.fillStyle=document.body.classList.contains('light')?'#5a7a95':'#7a9ab5';ctx.font=`9px 'DM Mono',monospace`;ctx.textAlign='right';
      ctx.fillText((maxV*i/4).toFixed(0)+'€',pd.l-4,y+3);
    }
    const step=Math.max(1,Math.ceil(data.length/8));
    data.forEach((d,i)=>{
      const x=pd.l+(i/data.length)*cW+(cW/data.length)/2;
      const isHov=i===hovIdx;
      const hI=(d.inc/maxV)*cH,hE=(d.exp/maxV)*cH;
      ctx.fillStyle='#5bc17c'+(isHov?'cc':'66');ctx.fillRect(x-bW-1,pd.t+cH-hI,bW,hI);
      ctx.fillStyle='#e05c5c'+(isHov?'cc':'66');ctx.fillRect(x+1,pd.t+cH-hE,bW,hE);
      if(i%step===0){ctx.fillStyle=document.body.classList.contains('light')?'#5a7a95':'#7a9ab5';ctx.font=`8px 'DM Mono',monospace`;ctx.textAlign='center';ctx.fillText(d.label,x,H-4);}
      if(isHov){
        ctx.strokeStyle='rgba(200,240,96,.3)';ctx.lineWidth=1;ctx.setLineDash([3,3]);
        ctx.beginPath();ctx.moveTo(x,pd.t);ctx.lineTo(x,pd.t+cH);ctx.stroke();ctx.setLineDash([]);
      }
    });
    // Savings rate line
    ctx.beginPath();ctx.strokeStyle='rgba(200,240,96,.6)';ctx.lineWidth=1.5;ctx.setLineDash([3,3]);
    let first=true;
    data.forEach((d,i)=>{
      if(d.inc<=0)return;
      const x=pd.l+(i/data.length)*cW+(cW/data.length)/2;
      const rate=Math.max(0,Math.min(100,d.saved/d.inc*100));
      const y=pd.t+cH-(rate/100)*cH;
      first?ctx.moveTo(x,y):ctx.lineTo(x,y);first=false;
    });
    ctx.stroke();ctx.setLineDash([]);
  }
  draw();
  function hitIdx(clientX,rect){
    const mx=(clientX-rect.left)/rect.width*W;
    let best=-1,bestD=Infinity;
    data.forEach((_,i)=>{const x=pd.l+(i/data.length)*cW+(cW/data.length)/2;const d=Math.abs(mx-x);if(d<bestD){bestD=d;best=i;}});
    return bestD<(cW/data.length)*0.7?best:-1;
  }
  makePinnable(cv, {
    tipEl: tip,
    redrawFn: idx => draw(idx),
    hitFn: e => hitIdx((e.clientX||e.touches?.[0]?.clientX||0), cv.getBoundingClientRect()),
    tipFn: idx => {
      if(idx<0) return null;
      const d=data[idx],prev=prevMap[d.m];
      const pct=(v,p)=>p&&p>0?` (${v>=p?'+':''}${((v-p)/p*100).toFixed(0)}%)`:' (—)';
      const rate=d.inc>0?(d.saved/d.inc*100).toFixed(1)+'%':'—';
      return `<strong>${d.label||d.m}</strong><br>`+
        `<span style="color:var(--grn)">↑ Príjmy: ${fabs(d.inc)}${pct(d.inc,prev?.inc)}</span><br>`+
        `<span style="color:var(--red)">↓ Spotreba: ${fabs(d.exp)}${pct(d.exp,prev?.exp)}</span><br>`+
        (d.odl>0.005?`<span style="color:var(--pur)">⤓ Odložené: ${fabs(d.odl)}</span><br>`:'')+
        `<span style="color:#c8f060">✦ Savings: ${rate}</span>`;
    },
    positionFn: (e,rect) => ({ left: Math.min((e.clientX||0)-rect.left+14,W-160), top: pd.t+4 }),
    borderColorFn: ()=>'#c8f060',
  });
}

let recurPeriodMonths=3;
let manualRecurring=[];

