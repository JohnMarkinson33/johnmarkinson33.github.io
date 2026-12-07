// ==================== DASHBOARD ====================
function getPTx() {
  const now=new Date(), cut=new Date();
  if (period==='week') cut.setDate(now.getDate()-7);
  else if (period==='month') cut.setMonth(now.getMonth()-1);
  else if (period==='quarter') cut.setMonth(now.getMonth()-3);
  else if (period==='year') cut.setFullYear(now.getFullYear()-1);
  else return TX.filter(t=>!isCCRepayment(t)&&!t.excluded&&_inAnScope(t));
  return TX.filter(t=>eDate(t)>=cut&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t));
}
// v185: čipy — vybraté = .sel, len v rámci vlastnej skupiny (predtým .pb zhasínal výber aj v ostatných kartách)
function _chipSel(btn){ btn.parentElement.querySelectorAll('.chip').forEach(b=>b.classList.toggle('sel',b===btn)); }
function setPeriod(p,btn) { period=p; _chipSel(btn); rTimeChart(); }

function rDash() {
  _renderAnScopeTabs('dash-scope-tabs');
  if (!TX.length) return;
  const now=new Date(), nm=now.getMonth(), ny=now.getFullYear();
  const thisM = TX.filter(t=>t.date&&eDate(t).getMonth()===nm&&eDate(t).getFullYear()===ny&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t));
  const lastM = TX.filter(t=>{if(!t.date)return false;if(isCCRepayment(t))return false;if(t.excluded)return false;if(!_inAnScope(t))return false;const d=new Date(ny,nm-1,1);return eDate(t).getMonth()===d.getMonth()&&eDate(t).getFullYear()===d.getFullYear();});
  const inc=thisM.filter(t=>t.amount>0).reduce((s,t)=>s+txMyAmount(t),0);
  // v165: „Výdavky" = SPOTREBA. Sporenie/investície idú do `expSaved` (odložené),
  // nie do výdavkov — porovnanie s minulým mesiacom je tiež spotreba vs. spotreba.
  const expP=sumSpendParts(thisM.filter(t=>t.amount<0));
  const exp=expP.spend, expSaved=expP.saved;
  const lexp=sumSpendParts(lastM.filter(t=>t.amount<0)).spend;
  const diff=lexp?((exp-lexp)/Math.abs(lexp)*100):0;
  const accB=_scopeBalance();
  const ccTx=TX.filter(t=>t.source==='credit_card');
  const ccNow=ccTx.filter(t=>cycDate(t).getMonth()===nm&&cycDate(t).getFullYear()===ny);
  const ccSpent=ccNow.filter(t=>t.amount<0).reduce((s,t)=>s+Math.abs(t.amount),0);

  const invCats=getCatD().filter(c=>c.isInvestment).map(c=>c.id);
  // B10: split-aware – investičná časť aj zo splitov
  const _invShare=t=>getTxCatAmounts(t).filter(p=>invCats.includes(p.category)).reduce((s,p)=>s+p.amount,0);
  const invTxAll=TX.filter(t=>t.date&&Math.abs(_invShare(t))>0.005);
  // invBalance: total invested (outflows are negative amounts = money leaving account to investment)
  // Show absolute value — positive = net invested/saved
  const invNet=invTxAll.reduce((s,t)=>s+_invShare(t),0);
  const invDisplay=Math.abs(invNet); // always positive for display
  const invThisM=thisM.reduce((s,t)=>s+Math.abs(_invShare(t)),0);
  const hasInv=invCats.length>0;
  document.getElementById('sr').innerHTML=`
    <div class="sc g"><div class="sc-l">Príjmy / mesiac</div><div class="sc-v pos">${fabs(inc)}</div><div class="sc-s">${thisM.filter(t=>t.amount>0).length} platieb</div></div>
    <div class="sc r" onclick="dashDrillMonth()" style="cursor:pointer" title="Rozpad podľa kategórií v Analýze">
      <div class="sc-l">Výdavky / mesiac</div>
      <div class="sc-v neg">${fabs(Math.abs(exp))}</div>
      <div class="sc-s">vs minulý ${diff>=0?'+':''}${diff.toFixed(0)}%</div>
      ${expSaved>0.005?`<div class="sc-s" style="color:var(--pur)">+ odložené <span style="white-space:nowrap">${fabs(expSaved)}</span></div>`:''}
    </div>
    <div class="sc ${accB>=0?'g':'r'}">
      <div class="sc-l">Stav účtu</div>
      <div class="sc-v ${accB>=0?'pos':'neg'}">${fe(accB)}</div>
      <div class="sc-s">${openingBalance?'vrátane počiat.':'súhrn pohybov'}</div>
      ${!openingBalance?`<input class="sc-in" type="number" placeholder="+ počiatočný zostatok" onchange="openingBalance=parseFloat(this.value)||0;rDash();saveD()">`:``}
    </div>
    <div class="sc b"><div class="sc-l">Kreditka — ${nm+1}/${ny}</div><div class="sc-v" style="color:var(--acc3)">${fabs(ccSpent)}</div><div class="sc-s">${ccNow.filter(t=>t.amount<0).length} txn</div></div>
    ${hasInv?`<div class="sc p"><div class="sc-l">Investície / Sporenie</div><div class="sc-v" style="color:var(--pur)">${fabs(invDisplay)}</div><div class="sc-s">tento mesiac: ${fabs(invThisM)}</div></div>`:`<div class="sc y"><div class="sc-l">Celkovo</div><div class="sc-v" style="color:var(--acc2)">${TX.length}</div><div class="sc-s">transakcií</div></div>`}
  `;
  rTimeChart(); rCatChart(); rTopM(); rCycSec(); rBalanceChart(); renderForecast(); renderUpcoming(); renderProjection();
}

// ── CASHFLOW FORECAST (6b) — koľko zostane do konca mesiaca ──
function renderForecast(){
  const box=document.getElementById('dash-forecast'); if(!box) return;
  if(!TX.length){ box.innerHTML=''; return; }
  const now=new Date(), nm=now.getMonth(), ny=now.getFullYear(), today=now.getDate();
  const daysInMonth=new Date(ny,nm+1,0).getDate();
  const daysLeft=Math.max(0,daysInMonth-today);
  const accB=_scopeBalance();
  const mk=ny+'-'+String(nm+1).padStart(2,'0');
  // pravidelné platby tento mesiac, ktoré ešte NEPRIŠLI (deň > dnes, nenapárované)
  let upExp=0,upInc=0,upExpN=0,upIncN=0;
  recurDefs.filter(r=>r.active&&(!r.startMonth||r.startMonth<=mk)&&(!r.endMonth||r.endMonth>=mk)&&isPaymentMonth(r,ny,nm+1)).forEach(r=>{
    const day=r.dayOfMonth||daysInMonth;
    if(day<=today) return;                 // už mal prísť (alebo dnes) → predpokladáme, že je v zostatku
    if(recurMonthTx(r,ny,nm+1).txs.length) return;    // už napárovaný (ručne aj automaticky) → už v zostatku
    if(r.isIncome){ upInc+=r.amount; upIncN++; } else { upExp+=r.amount; upExpN++; }
  });
  // odhad zostávajúcich flexibilných výdavkov = súčet kladných zvyškov flex limitov
  const flexLims=budgetLimits.filter(l=>l.type==='monthly'&&l.flexType==='flexible');
  let flexRem=0;
  flexLims.forEach(l=>{ const rem=(l.amount||0)-_catMonthSpent(l.catId,ny,nm+1); if(rem>0) flexRem+=rem; });
  const hasFlexBudget=flexLims.length>0;
  const projected=accB+upInc-upExp-flexRem;
  const dLbl=daysLeft===1?'deň':(daysLeft>=2&&daysLeft<=4?'dni':'dní');
  const row=(lbl,val,cls,sub)=>`<div style="display:flex;justify-content:space-between;align-items:baseline;padding:var(--sp-1) 0;font-size:var(--fs-md)">
    <span style="color:var(--mu)">${lbl}${sub?` <span style="font-size:var(--fs-xs)">· ${sub}</span>`:''}</span>
    <span style="font-family:var(--M);font-weight:600;${cls||''}">${val}</span></div>`;
  box.innerHTML=`<div class="cs" style="margin-bottom:var(--sp-4)">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:var(--sp-3);flex-wrap:wrap;gap:var(--sp-2)">
      <div class="st" style="margin:0">PREDPOVEĎ — koniec ${nm+1}/${ny}</div>
      <span style="font-size:var(--fs-xs);color:var(--mu)">zostáva ${daysLeft} ${dLbl}</span>
    </div>
    ${row('Aktuálny zostatok účtu',fe(accB),accB>=0?'':'color:var(--red)')}
    ${upInc>0?row('+ očakávané príjmy',fabs(upInc),'color:var(--grn)',upIncN+'× pravidelné'):''}
    ${upExp>0?row('− isté výdavky',fabs(upExp),'color:var(--red)',upExpN+'× pravidelné'):''}
    ${hasFlexBudget?row('− odhad flexibilných',fabs(flexRem),'color:var(--acc2)','zvyšok rozpočtu'):''}
    <div style="border-top:1px solid var(--bd);margin-top:var(--sp-2);padding-top:var(--sp-2);display:flex;justify-content:space-between;align-items:baseline">
      <span style="font-weight:700;font-size:var(--fs-md)">Projektovaný zostatok</span>
      <span style="font-family:var(--M);font-weight:700;font-size:var(--fs-lg);color:${projected>=0?'var(--grn)':'var(--red)'}">${fe(projected)}</span>
    </div>
    ${(!hasFlexBudget&&upExp===0&&upInc===0)?'<div style="font-size:var(--fs-xs);color:var(--mu);margin-top:var(--sp-2)">Pre presnejšiu predpoveď pridaj pravidelné platby (aj výplatu) alebo nastav rozpočet kategórií.</div>':(projected<0?'<div style="font-size:var(--fs-xs);color:var(--red);margin-top:var(--sp-2)">⚠ Pri tejto projekcii môžeš ísť pred koncom mesiaca do mínusu.</div>':'')}
  </div>`;
}

// ── NADCHÁDZAJÚCE PLATBY (6c) — čo a kedy príde ──
function getUpcomingPayments(daysAhead){
  const now=new Date(); now.setHours(0,0,0,0);
  const end=new Date(now); end.setDate(end.getDate()+daysAhead);
  const out=[];
  (recurDefs||[]).filter(r=>r.active).forEach(r=>{
    if(r.frequency==='weekly'){
      const kw=(r.keyword||'').toLowerCase(); if(!kw) return;
      const matched=(TX||[]).filter(t=>(t.merchantOverride||t.merchant||'').toLowerCase().indexOf(kw)>=0).sort((a,b)=>eDate(b)-eDate(a));
      if(!matched.length) return;
      let dt=new Date(eDate(matched[0])); dt.setHours(0,0,0,0);
      while(dt<now){ dt.setDate(dt.getDate()+7); }
      while(dt<=end){ out.push({rec:r,date:new Date(dt),isIncome:!!r.isIncome,amount:r.amount}); dt.setDate(dt.getDate()+7); }
      return;
    }
    let d=new Date(now.getFullYear(), now.getMonth(), 1);
    for(let i=0;i<4;i++){
      const y=d.getFullYear(), mo=d.getMonth()+1;
      const mk=y+'-'+String(mo).padStart(2,'0');
      const inWindow=(!r.startMonth||r.startMonth<=mk)&&(!r.endMonth||r.endMonth>=mk);
      if(inWindow&&isPaymentMonth(r,y,mo)){
        const dim=new Date(y,mo,0).getDate();
        const dt=new Date(y,mo-1,Math.min(r.dayOfMonth||1,dim)); dt.setHours(0,0,0,0);
        if(dt>=now&&dt<=end&&!recurMonthTx(r,y,mo).txs.length) out.push({rec:r,date:dt,isIncome:!!r.isIncome,amount:r.amount});
      }
      d.setMonth(d.getMonth()+1);
    }
  });
  return out.sort((a,b)=>a.date-b.date);
}
function _daysUntilLabel(dt){
  const now=new Date(); now.setHours(0,0,0,0);
  const d=Math.round((dt-now)/86400000);
  if(d<=0) return 'dnes';
  if(d===1) return 'zajtra';
  if(d>=2&&d<=4) return 'o '+d+' dni';
  return 'o '+d+' dní';
}
function renderUpcoming(){
  const box=document.getElementById('dash-upcoming'); if(!box) return;
  if(!TX.length){ box.innerHTML=''; return; }
  const items=getUpcomingPayments(45);
  if(!items.length){ box.innerHTML=''; return; }
  const shown=items.slice(0,10);
  box.innerHTML=`<div class="cs" style="margin-bottom:var(--sp-4)">
    <div class="st" style="margin:0 0 var(--sp-3)">NADCHÁDZAJÚCE PLATBY</div>
    ${shown.map(it=>{
      const dstr=it.date.getDate()+'.'+(it.date.getMonth()+1)+'.';
      return `<div style="display:flex;align-items:center;gap:var(--sp-3);padding:var(--sp-2) 0;border-top:1px solid var(--bd);font-size:var(--fs-md)">
        <span style="font-size:var(--fs-md);flex-shrink:0">${it.isIncome?'⬆️':'⬇️'}</span>
        <div style="width:84px;flex-shrink:0">
          <div style="font-weight:600">${dstr}</div>
          <div style="font-size:var(--fs-xs);color:var(--mu)">${_daysUntilLabel(it.date)}</div>
        </div>
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.rec.name||it.rec.keyword||'—')}</span>
        <span style="font-family:var(--M);font-weight:600;flex-shrink:0;color:${it.isIncome?'var(--grn)':'var(--red)'}">${it.isIncome?'+':'−'}${fabs(it.amount)}</span>
      </div>`;
    }).join('')}
    ${items.length>shown.length?`<div style="font-size:var(--fs-xs);color:var(--mu);margin-top:var(--sp-2);text-align:center">… a ďalšie (${items.length-shown.length})</div>`:''}
  </div>`;
}

// ── VIACMESAČNÁ PROJEKCIA ZOSTATKU (6b-2) ──
let projMonths=6, projFlex=true;
function _flexSpentInMonth(y, moIdx){
  const txs=anTx({year:y, month:moIdx});
  const totalExp=txs.filter(t=>t.amount<0&&t.source==='account'&&!isCCRepayment(t)).reduce((s,t)=>s+Math.abs(txMyAmount(t)),0);
  const mk=y+'-'+String(moIdx+1).padStart(2,'0');
  const recExp=(recurDefs||[]).filter(r=>r.active&&!r.isIncome&&(!r.startMonth||r.startMonth<=mk)&&(!r.endMonth||r.endMonth>=mk)&&isPaymentMonth(r,y,moIdx+1)).reduce((s,r)=>s+r.amount,0);
  return Math.max(0, totalExp-recExp);
}
function _avgFlexEstimate(){
  const now=new Date(); let sum=0,n=0;
  for(let i=1;i<=3;i++){ const d=new Date(now.getFullYear(), now.getMonth()-i, 1); sum+=_flexSpentInMonth(d.getFullYear(), d.getMonth()); n++; }
  return n?sum/n:0;
}
function getCashflowProjection(months, includeFlex){
  const now=new Date(), nm=now.getMonth(), ny=now.getFullYear(), today=now.getDate();
  let balance=_scopeBalance();
  const flexLims=budgetLimits.filter(l=>l.type==='monthly'&&l.flexType==='flexible');
  const hasFlexBudget=flexLims.length>0;
  const avgFlex=hasFlexBudget?0:_avgFlexEstimate();
  const out=[];
  for(let i=0;i<months;i++){
    const d=new Date(ny,nm+i,1), y=d.getFullYear(), mo=d.getMonth()+1, moIdx=d.getMonth();
    const dim=new Date(y,mo,0).getDate(), mk=y+'-'+String(mo).padStart(2,'0');
    let inc=0,exp=0,flex=0;
    (recurDefs||[]).filter(r=>r.active&&(!r.startMonth||r.startMonth<=mk)&&(!r.endMonth||r.endMonth>=mk)&&isPaymentMonth(r,y,mo)).forEach(r=>{
      const day=r.dayOfMonth||dim;
      if(i===0){ if(day<=today) return; if(recurMonthTx(r,y,mo).txs.length) return; }
      if(r.isIncome) inc+=r.amount; else exp+=r.amount;
    });
    if(includeFlex){
      if(hasFlexBudget){
        if(i===0){ flexLims.forEach(l=>{ const rem=(l.amount||0)-_catMonthSpent(l.catId,y,mo); if(rem>0) flex+=rem; }); }
        else flex=flexLims.reduce((s,l)=>s+(l.amount||0),0);
      } else {
        flex=(i===0)?Math.max(0, avgFlex-_flexSpentInMonth(y,moIdx)):avgFlex;
      }
    }
    balance=balance+inc-exp-flex;
    out.push({year:y,month:mo,label:mo+'/'+String(y).slice(2),inc,exp,flex,endBalance:balance,isNow:i===0});
  }
  return out;
}
function setProjMonths(m){ projMonths=m; renderProjection(); }
function toggleProjFlex(){ projFlex=!projFlex; renderProjection(); }
function renderProjection(){
  const box=document.getElementById('dash-projection'); if(!box) return;
  if(!TX.length){ box.innerHTML=''; return; }
  const hasFlexBudget=budgetLimits.some(l=>l.type==='monthly'&&l.flexType==='flexible');
  const flexSrc=hasFlexBudget?'z rozpočtu':'z priemeru posl. 3 mes.';
  box.innerHTML=`<div class="cs" style="margin-bottom:var(--sp-4)">
    <div class="card-hd">
      <div class="st">PROJEKCIA ZOSTATKU</div>
      <span class="filter-chips">
        <button class="chip${projMonths===3?' sel':''}" onclick="setProjMonths(3)">3 mes.</button>
        <button class="chip${projMonths===6?' sel':''}" onclick="setProjMonths(6)">6 mes.</button>
        <button class="chip${projMonths===12?' sel':''}" onclick="setProjMonths(12)">12 mes.</button>
      </span>
    </div>
    <label style="display:inline-flex;align-items:center;gap:var(--sp-2);font-size:var(--fs-sm);color:var(--mu);margin-bottom:var(--sp-2);cursor:pointer">
      <input type="checkbox" ${projFlex?'checked':''} onchange="toggleProjFlex()" style="cursor:pointer;accent-color:var(--acc)">
      počítať s odhadom flexibilných výdavkov${projFlex?' ('+flexSrc+')':''}
    </label>
    <div style="position:relative">
      <canvas id="c-proj" height="190"></canvas>
      <div id="c-proj-tip" class="ctip"></div>
    </div>
    <div style="font-size:var(--fs-xs);color:var(--mu);margin-top:var(--sp-2)">Štart = aktuálny zostatok. Každý mesiac = pravidelné príjmy − pravidelné výdavky${projFlex?' − odhad flexibilných':''}. Kvartálne/ročné platby sa prejavia v mesiaci, keď padnú.</div>
  </div>`;
  _drawProjection(getCashflowProjection(projMonths, projFlex));
}
function _drawProjection(data){
  const cv=document.getElementById('c-proj'); if(!cv||!data.length) return;
  const tip=document.getElementById('c-proj-tip');
  const ctx=cv.getContext('2d');
  cv.style.width=''; // v185: uvoľniť šírku zamknutú predošlým (skrytým) vykreslením
  const W=cv.offsetWidth||700, H=190, dpr=window.devicePixelRatio||1;
  cv.width=W*dpr; cv.height=H*dpr; cv.style.width=W+'px'; cv.style.height=H+'px';
  ctx.scale(dpr,dpr);
  const vals=data.map(d=>d.endBalance);
  const maxV=Math.max(...vals,0), minV=Math.min(...vals,0), range=(maxV-minV)||1;
  const pd={l:56,r:14,t:14,b:24}, cW=W-pd.l-pd.r, cH=H-pd.t-pd.b;
  const xOf=i=>pd.l+(data.length===1?cW/2:(i/(data.length-1))*cW);
  const yOf=v=>pd.t+cH-((v-minV)/range)*cH;
  const isLight=document.body.classList.contains('light');
  const grd='#5bc17c', red='#d06868', mix='#d8a85e';
  function draw(hovIdx=-1){
    ctx.clearRect(0,0,W,H);
    for(let i=0;i<=4;i++){
      const v=minV+(range*i/4), y=yOf(v);
      ctx.strokeStyle=isLight?'#d0d8e0':'#1c2733'; ctx.lineWidth=.5;
      ctx.beginPath(); ctx.moveTo(pd.l,y); ctx.lineTo(W-pd.r,y); ctx.stroke();
      ctx.fillStyle=isLight?'#5a7a95':'#7a9ab5'; ctx.font="9px 'DM Mono',monospace"; ctx.textAlign='right';
      ctx.fillText(v.toFixed(0)+'€', pd.l-4, y+3);
    }
    if(minV<0&&maxV>0){ const y0=yOf(0); ctx.strokeStyle=isLight?'rgba(176,48,48,.5)':'rgba(208,104,104,.5)'; ctx.lineWidth=1; ctx.setLineDash([3,3]); ctx.beginPath(); ctx.moveTo(pd.l,y0); ctx.lineTo(W-pd.r,y0); ctx.stroke(); ctx.setLineDash([]); }
    for(let i=0;i<data.length-1;i++){
      const col=(vals[i]>=0&&vals[i+1]>=0)?grd:(vals[i]<0&&vals[i+1]<0)?red:mix;
      ctx.strokeStyle=col; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(xOf(i),yOf(vals[i])); ctx.lineTo(xOf(i+1),yOf(vals[i+1])); ctx.stroke();
    }
    data.forEach((d,i)=>{
      const x=xOf(i),y=yOf(vals[i]), col=vals[i]>=0?grd:red;
      ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x,y,i===hovIdx?5:3.5,0,Math.PI*2); ctx.fill();
      if(i===hovIdx){ ctx.strokeStyle=isLight?'#fff':'#0a0f14'; ctx.lineWidth=1.5; ctx.stroke(); }
    });
    data.forEach((d,i)=>{ ctx.fillStyle=isLight?'#5a7a95':'#7a9ab5'; ctx.font="8px 'DM Mono',monospace"; ctx.textAlign='center'; ctx.fillText(d.label, xOf(i), H-4); });
  }
  draw();
  makePinnable(cv, {
    tipEl:tip, redrawFn:draw,
    hitFn:e=>{ const rect=cv.getBoundingClientRect(); const mx=((e.clientX||e.touches?.[0]?.clientX||0)-rect.left)/rect.width*W; let best=-1,bd=Infinity; data.forEach((_,i)=>{const dd=Math.abs(mx-xOf(i)); if(dd<bd){bd=dd;best=i;}}); return bd<40?best:-1; },
    tipFn:idx=>{ if(idx<0)return null; const d=data[idx];
      return `<strong>${d.label}${d.isNow?' (teraz)':''}</strong><br>`
        +(d.inc>0?`<span style="color:var(--grn)">+ príjmy ${fabs(d.inc)}</span><br>`:'')
        +(d.exp>0?`<span style="color:var(--red)">− pravidelné ${fabs(d.exp)}</span><br>`:'')
        +(d.flex>0?`<span style="color:var(--acc2)">− flex ${fabs(d.flex)}</span><br>`:'')
        +`<span style="color:${d.endBalance>=0?'var(--grn)':'var(--red)'};font-weight:700">koniec: ${fe(d.endBalance)}</span>`;
    },
    positionFn:(e,rect)=>({left:Math.min((e.clientX||0)-rect.left+12,W-160),top:8}),
    borderColorFn:idx=>data[idx]&&data[idx].endBalance>=0?grd:red,
  });
}

