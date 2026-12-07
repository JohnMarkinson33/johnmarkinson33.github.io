// ── PINNED TOOLTIP HELPER ───────────────────────────────────────────────────
// Wraps any canvas with: hover shows tip, click pins it, click again unpins.
// redrawFn(hovIdx) — called with hit index (-1 = no hover)
// hitFn(e) → index of hovered element, or -1
// tipFn(idx) → HTML string for tooltip, or null if nothing to show
// opts: {tipEl, positionFn(e,rect)→{left,top}, borderColor(idx)}
function makePinnable(cv, {tipEl, redrawFn, hitFn, tipFn, positionFn, borderColorFn}){
  let pinned=false, pinnedIdx=-1;
  function update(e, tryPin=false){
    const idx=hitFn(e);
    if(tryPin){ pinned=(idx>=0); pinnedIdx=idx; }
    if(pinned && !tryPin) return;
    redrawFn(idx);
    if(!tipEl) return;
    if(idx<0){ if(!pinned){tipEl.style.display='none'; tipEl.style.border='';} return; }
    const html=tipFn(idx); if(!html){ if(!pinned)tipEl.style.display='none'; return; }
    tipEl.innerHTML=html; tipEl.style.display='block';
    if(positionFn){ const pos=positionFn(e,cv.getBoundingClientRect()); tipEl.style.left=pos.left+'px'; tipEl.style.top=pos.top+'px'; }
    tipEl.style.border=pinned&&borderColorFn?'1px solid '+borderColorFn(idx):'1px solid var(--bd)';
  }
  cv.onmousemove=e=>{ if(!pinned) update(e); };
  cv.onmouseleave=e=>{ if(!pinned){ redrawFn(-1); if(tipEl){tipEl.style.display='none'; tipEl.style.border='';} } };
  cv.onclick=e=>{ if(pinned){ pinned=false; pinnedIdx=-1; redrawFn(-1); if(tipEl){tipEl.style.display='none'; tipEl.style.border='';} } else { update(e,true); } };
  cv.ontouchstart=e=>{ e.preventDefault(); if(pinned){ pinned=false; pinnedIdx=-1; redrawFn(-1); if(tipEl){tipEl.style.display='none'; tipEl.style.border='';} } else { update(e,true); } };
  return { unpin: ()=>{ pinned=false; pinnedIdx=-1; } };
}

function setCatPeriod(p,btn){
  catPeriod=p;
  _chipSel(btn); rCatChart();
}
function setTopMPeriod(p,btn){
  topMPeriod=p;
  _chipSel(btn); rTopM();
}
function getCatPTx(){
  const now=new Date(); let cut=new Date();
  if(catPeriod==='7d'){ cut.setDate(now.getDate()-7); }
  else if(catPeriod==='month'){ cut=new Date(now.getFullYear(),now.getMonth(),1); }
  else if(catPeriod==='quarter'){ cut.setMonth(now.getMonth()-3); }
  else if(catPeriod==='year'){ cut.setFullYear(now.getFullYear()-1); }
  else return TX.filter(t=>!isCCRepayment(t)&&!t.excluded&&_inAnScope(t));
  return TX.filter(t=>eDate(t)>=cut&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t));
}
function getTopMPTx(){
  const now=new Date(); let cut=new Date();
  if(topMPeriod==='7d'){ cut.setDate(now.getDate()-7); }
  else if(topMPeriod==='month'){ cut=new Date(now.getFullYear(),now.getMonth(),1); }
  else if(topMPeriod==='quarter'){ cut.setMonth(now.getMonth()-3); }
  else if(topMPeriod==='year'){ cut.setFullYear(now.getFullYear()-1); }
  else return TX.filter(t=>!isCCRepayment(t)&&!t.excluded&&_inAnScope(t));
  return TX.filter(t=>eDate(t)>=cut&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t));
}
// v185: kategórie Dashboardu ako poradie .rank (žiadne koláče — rovnako ako Analýza v172).
// Výpočet nezmenený: spotreba cez getTxCatAmounts, bez kategórií „nie spotreba".
function rCatChart(){
  const el=document.getElementById('c-cat-rank');if(!el)return;
  const txs=getCatPTx().filter(t=>t.amount<0&&!isCCRepayment(t));
  const bc={};txs.forEach(t=>{getTxCatAmounts(t).forEach(({category,amount})=>{if(amount<0&&!isNotSpendCat(category))bc[category||'__none']=(bc[category||'__none']||0)+Math.abs(amount);});});
  const total=Object.values(bc).reduce((s,v)=>s+v,0);
  if(!total){ el.innerHTML='<div class="rank-empty">Žiadne výdavky v tomto období.</div>'; return; }
  const ent=Object.entries(bc).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const CAT=getCAT(); const max=ent[0][1];
  el.innerHTML='<div class="rank-sub cat-rank-sub">spotreba spolu <span class="rank-a">'+fabs(total)+'</span></div><div class="rank">'+ent.map(([cid,val])=>{
    const cat=cid==='__none'?{c:'#4a6070',l:'Nezaradené'}:(CAT[cid]||{c:'#555',l:cid}); const p=val/total*100;
    return `<div class="rank-row rank-static"><span class="rank-n"><span class="rank-dot" style="background:${cat.c}"></span><span>${esc(cat.l)}</span></span><span class="rank-bar"><i style="width:${(val/max*100).toFixed(1)}%;background:${cat.c}"></i></span><span class="rank-a">${fabs(val)}</span><span class="rank-p">${p<1?p.toFixed(1):p.toFixed(0)} %</span></div>`;
  }).join('')+'</div>';
}
function rTopM(){
  const txs=getTopMPTx().filter(t=>t.amount<0&&t.merchant);
  const bm={};txs.forEach(t=>{const k=(t.merchantOverride||t.merchant||'').substring(0,26).trim();bm[k]=(bm[k]||0)+Math.abs(txMyAmount(t));});
  const top=Object.entries(bm).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const mx=top[0]?.[1]||1;
  // v185: poradie .rank ako v Analýze (predtým tenké pruhy pod textom)
  const el=document.getElementById('top-m'); if(!el) return;
  el.innerHTML=top.length?'<div class="rank">'+top.map(([n,v])=>`<div class="rank-row rank-static">
      <span class="rank-n"><span>${esc(n||'—')}</span></span>
      <span class="rank-bar"><i style="width:${(v/mx*100).toFixed(1)}%;background:var(--acc2)"></i></span>
      <span class="rank-a">${fabs(v)}</span><span></span>
    </div>`).join('')+'</div>':'<div class="rank-empty">Žiadne výdavky v tomto období.</div>';
}
function rCycSec(){
  const ccTx=TX.filter(t=>t.source==='credit_card');
  if(!ccTx.length){document.getElementById('cc-sec').style.display='none';return;}
  document.getElementById('cc-sec').style.display='block';
  const months=[...new Set(ccTx.map(t=>cycMKey(t)).filter(Boolean))].sort().reverse();
  const sel=document.getElementById('cy-sel');
  const prev=sel.value;
  sel.innerHTML=months.map(m=>`<option value="${m}">${m}</option>`).join('');
  if(prev&&months.includes(prev))sel.value=prev;
  renderCycle();
}

function moveCycle(dir){
  const opts=[...document.getElementById('cy-sel').options].map(o=>o.value);
  const cur=document.getElementById('cy-sel').value;
  const ni=opts.indexOf(cur)+dir;
  if(ni>=0&&ni<opts.length){document.getElementById('cy-sel').value=opts[ni];renderCycle();}
}

let _cyNonSplatky=[];

function toggleCyTxList(forceRefresh=false){
  const el=document.getElementById('cy-txlist');if(!el)return;
  if(!forceRefresh&&el.style.display!=='none'&&el.style.display!==''){el.style.display='none';return;}
  const CAT=getCAT();
  // Sort by date, newest first (uses same date as displayed: dateOverride||date, fallback cycDate)
  const sortD=t=>(eDate(t)||cycDate(t)||new Date(0)).getTime();
  const sorted=[..._cyNonSplatky].sort((a,b)=>sortD(b)-sortD(a));
  const grossD=_cyNonSplatky.filter(t=>t.amount<0).reduce((s,t)=>s+Math.abs(t.amount),0);
  const refD=_cyNonSplatky.filter(t=>t.amount>0).reduce((s,t)=>s+t.amount,0);
  // v180: zoznam ako drilldown Analýzy (.drow), súčty ako .drill-sum
  el.innerHTML=`<div class="card-hd">
    <span class="rank-sub">Čerpanie · <span class="chip-n">${sorted.length}</span> transakcií</span>
    <button class="chip" onclick="document.getElementById('cy-txlist').style.display='none'">✕ Skryť</button>
  </div><div class="drill-list">`+sorted.map(tx=>{
    const cat=tx.category?CAT[tx.category]:null;
    const d=tx.dateOverride||tx.date;
    return`<div class="drow" onclick="openDet('${tx.id}')">
      <div class="drow-main">
        <span class="drow-date">${d?fd(d):''}</span>
        <span class="drow-name">${esc(tx.merchantOverride||tx.merchant||tx.description||'—')}${cat?`<span class="tx-badge" style="--c:${cat.c}">${esc(cat.l)}</span>`:''}</span>
      </div>
      <span class="drow-amt ${tx.amount>0?'pos':'neg'}">${tx.amount>0?'+':''}${fabs(tx.amount)}</span>
    </div>`;
  }).join('')+`</div><div class="drill-sum cy-sum">
    <div class="cy-sum-row"><span>Hrubé čerpanie</span><span class="neg">${fabs(grossD)}</span></div>
    ${refD>0?`<div class="cy-sum-row"><span>Refundy / vrátky</span><span class="pos">−${fabs(refD)}</span></div>`:''}
    <div class="drill-sum-total"><span>Čisté čerpanie</span><span>${fabs(grossD-refD)}</span></div>
  </div>`;
  el.style.display='block';
}

// v169: jediný výpočet čerpania cyklu kreditky (predtým len inline v renderCycle).
// Splátky = príznak isSplatka alebo popis „Vaša platba"; čerpanie = zvyšok, ČISTÉ (v163).
function ccCycleStats(cyc){
  const splatkyTx=cyc.filter(t=>t.isSplatka||(t.description||'').includes('Vaša platba'));
  const splatky=splatkyTx.reduce((s,t)=>s+Math.abs(t.amount),0);
  const nonSplatky=cyc.filter(t=>!splatkyTx.includes(t));
  const debits=nonSplatky.filter(t=>t.amount<0).reduce((s,t)=>s+Math.abs(t.amount),0);
  const refunds=nonSplatky.filter(t=>t.amount>0).reduce((s,t)=>s+t.amount,0);
  return {splatkyTx,splatky,nonSplatky,debits,refunds,cerpNet:debits-refunds};
}
function renderCycle(){
  const ccTx=TX.filter(t=>t.source==='credit_card');
  const mon=document.getElementById('cy-sel')?.value; if(!mon)return;
  const [yr,mo]=mon.split('-');
  const cyc=ccTx.filter(t=>cycMKey(t)===mon);

  const {splatkyTx,splatky,nonSplatky,debits,refunds,cerpNet}=ccCycleStats(cyc);
  _cyNonSplatky=nonSplatky;
  const el=document.getElementById('cy-txlist');if(el)el.style.display='none';

  const lim=parseFloat(document.getElementById('cc-lim')?.value)||0;
  // Dlaždica Čerpanie ukazuje ČISTÉ čerpanie (v163) — refundy sa reálne vracajú na kartu,
  // takže hrubé číslo nadhodnocovalo, koľko ma karta naozaj stála.
  // Limit ostáva na HRUBOM čerpaní, aby sedel s internet bankingom; hrubá suma sa preto
  // drží viditeľná v podnadpise dlaždice, nech sa dá dopočítať.
  const pct=lim?Math.min(100,(debits/lim*100)):0;
  const col=pct>90?'var(--red)':pct>70?'var(--acc2)':'var(--acc3)';
  const pend2=cyc.filter(t=>!t.isSettled).length;

  document.getElementById('cy-stats').innerHTML=`
    <div class="sc r cy-open" onclick="toggleCyTxList()" title="Zobraziť transakcie">
      <div class="sc-l">Čerpanie ▾</div>
      <div class="sc-v neg">${fabs(cerpNet)}</div>
      <div class="sc-s">${nonSplatky.length} txn${pend2?`, ${pend2} čaká`:''}${refunds>0?` · hrubé ${fabs(debits)}`:''}</div>
    </div>
    <div class="sc g">
      <div class="sc-l">Splátky</div>
      <div class="sc-v pos">${fabs(splatky)}</div>
      <div class="sc-s">${splatkyTx.length} platieb</div>
    </div>
    <div class="sc b">
      <div class="sc-l">Limit ${lim?`(${pct.toFixed(0)}%)`:'(nastav)'}</div>
      <div class="sc-v b">${lim?fabs(Math.max(0,lim-debits)):'—'}</div>
      ${lim?`<div class="cy-bar"><div style="width:${pct}%;background:${col}"></div></div>`:`<div class="sc-s">zostatok limitu</div>`}
    </div>`;
  // Interactive bar chart for all days in cycle
  const cycDays=[];
  const lastDay=new Date(+yr,+mo,0).getDate();
  for(let d=1;d<=lastDay;d++) cycDays.push(String(d).padStart(2,'0'));
  const dayTotals={};
  cycDays.forEach(d=>dayTotals[d]=0);
  // Use transaction date for bar placement (not processing date)
  // Fall back to cycDate only if transaction date is outside the cycle month
  nonSplatky.forEach(t=>{
    const txD=eDate(t)||cycDate(t);
    const inCycleMo=txD&&txD.getMonth()+1===+mo&&txD.getFullYear()===+yr;
    const useD=inCycleMo?txD:cycDate(t);
    if(!useD)return;
    const d=String(useD.getDate()).padStart(2,'0');
    if(dayTotals[d]===undefined) return;
    if(t.amount<0) dayTotals[d]+=Math.abs(t.amount);
    else dayTotals[d]-=t.amount;
    if(dayTotals[d]<0) dayTotals[d]=0;
  });
  const cv2=document.getElementById('c-cy');if(!cv2)return;
  const tip2=document.getElementById('c-cy-tip');
  const ctx2=cv2.getContext('2d');
  cv2.style.width=''; // v185: uvoľniť šírku zamknutú predošlým (skrytým) vykreslením
  const W2=cv2.offsetWidth||600,H2=130;
  cv2.width=W2*devicePixelRatio;cv2.height=H2*devicePixelRatio;cv2.style.width=W2+'px';cv2.style.height=H2+'px';
  ctx2.scale(devicePixelRatio,devicePixelRatio);
  const mx2=Math.max(...Object.values(dayTotals),1);
  const pd2={l:48,r:8,t:8,b:22};
  const cW2=W2-pd2.l-pd2.r,cH2=H2-pd2.t-pd2.b;
  const bW2=Math.max(2,cW2/lastDay-1.5);
  const xOf2=i=>pd2.l+(i/lastDay)*cW2+(cW2/lastDay-bW2)/2;
  const _lt=()=>document.body.classList.contains('light'); // v180: graf cyklu podľa témy ako stav účtu
  function drawCy(hovIdx=-1){
    ctx2.clearRect(0,0,W2,H2);
    for(let gi=0;gi<=4;gi++){
      const y=pd2.t+cH2-(cH2*gi/4);ctx2.strokeStyle=_lt()?'#d0d8e0':'#1c2733';ctx2.lineWidth=.5;
      ctx2.beginPath();ctx2.moveTo(pd2.l,y);ctx2.lineTo(W2-pd2.r,y);ctx2.stroke();
      ctx2.fillStyle=_lt()?'#5a7a95':'#7a9ab5';ctx2.font=`9px 'DM Mono',monospace`;ctx2.textAlign='right';
      ctx2.fillText((mx2*gi/4).toFixed(0)+'€',pd2.l-3,y+3);
    }
    cycDays.forEach((d,i)=>{
      const v=dayTotals[d];if(!v)return;
      const bH2=(v/mx2)*cH2,x=xOf2(i);const isHov=i===hovIdx;
      const gr=ctx2.createLinearGradient(0,pd2.t+cH2-bH2,0,pd2.t+cH2);
      gr.addColorStop(0,'#60c8f0'+(isHov?'ff':'bb'));gr.addColorStop(1,'#60c8f022');
      ctx2.fillStyle=gr;ctx2.fillRect(x,pd2.t+cH2-bH2,bW2,bH2);
      if(isHov){ctx2.strokeStyle='#60c8f0';ctx2.lineWidth=1;ctx2.strokeRect(x,pd2.t+cH2-bH2,bW2,bH2);}
    });
    const step=Math.max(1,Math.ceil(lastDay/10));
    cycDays.forEach((d,i)=>{if(i%step===0){ctx2.fillStyle=_lt()?'#5a7a95':'#7a9ab5';ctx2.font=`8px 'DM Mono',monospace`;ctx2.textAlign='center';ctx2.fillText(+d,xOf2(i)+bW2/2,H2-4);}});
  }
  drawCy();
  let _rect2=null;
  makePinnable(cv2, {
    tipEl: tip2,
    redrawFn: idx => drawCy(idx),
    hitFn: e => {
      if(!_rect2)_rect2=cv2.getBoundingClientRect();
      const mx=((e.clientX||e.touches?.[0]?.clientX||0)-_rect2.left)/_rect2.width*W2;
      let best=-1,bestD=Infinity;
      cycDays.forEach((_,i)=>{const cx3=xOf2(i)+bW2/2;const d=Math.abs(mx-cx3);if(d<bestD){bestD=d;best=i;}});
      return bestD<bW2*2.5?best:-1;
    },
    tipFn: idx => { if(idx<0)return null; const v=dayTotals[cycDays[idx]]; const[yr,m]=mon.split('-'); return `<strong>${+cycDays[idx]}.${+m}.${yr}</strong><br><span style="color:#60c8f0">${fabs(v)}</span>`; },
    positionFn: (e,rect) => { _rect2=rect; return { left: Math.min((e.clientX||0)-rect.left+12,W2-120), top: 4 }; },
    borderColorFn: ()=>'#60c8f0',
  });
}

