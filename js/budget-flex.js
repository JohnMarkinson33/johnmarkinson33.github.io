// ROLLOVER (4b): čisté výdavky kategórie (vrátane podkategórií) v danom mesiaci
function _catMonthSpent(catId, yr, mo){ // mo 1-indexed
  const txs=anTx({year:yr,month:mo-1});
  const ids=new Set([catId,...getSubcatIds(catId)]);
  let spent=0;
  txs.forEach(t=>{ if(t.amount>=0) return;
    getTxCatAmounts(t).forEach(({category,amount})=>{
      if(amount<0 && ids.has(category||'__none')) spent+=Math.abs(amount);
    });
  });
  return spent;
}
// Nazbieraný zostatok z minulých mesiacov (od rolloverStart po cieľový mesiac − 1).
// Záporný = prenesený dlh (rozhodnutie 2a). Počíta sa za behu z histórie, nikde sa neukladá.
// Presuny rozpočtu pre kategóriu v danom mesiaci (do/z kategórie aj do cieľa)
function _movesForCat(catId, mon){
  let mIn=0, mOut=0;
  (budgetMoves||[]).forEach(m=>{ if(m.month!==mon) return; if(m.to===catId) mIn+=m.amount; if(m.from===catId) mOut+=m.amount; });
  return {in:mIn, out:mOut};
}
function _rolloverCarry(limitObj, yr, mo){ // mo 1-indexed (cieľový mesiac)
  if(!limitObj.rollover) return 0;
  const start=limitObj.rolloverStart||(yr+'-01');
  let [cy,cm]=start.split('-').map(Number);
  if(!cy||!cm) return 0;
  let carry=0, guard=0;
  while((cy<yr||(cy===yr&&cm<mo)) && guard++<240){
    const monKey=cy+'-'+String(cm).padStart(2,'0');
    const mv=_movesForCat(limitObj.catId, monKey);
    // nevyčerpaný zostatok mesiaca = limit + presunuté dnu − presunuté von − minuté
    carry += (limitObj.amount + mv.in - mv.out - _catMonthSpent(limitObj.catId, cy, cm));
    cm++; if(cm>12){cm=1;cy++;}
  }
  return carry;
}

function renderFlexBudget(){
  const bgMon=document.getElementById('bg-mon')?.value;
  if(!bgMon){
    const g=document.getElementById('bg-flex-grid');
    const n=(typeof TX!=="undefined")?TX.length:0;
    const proto=(location.protocol||'');
    const hostHint=(proto==='content:'||proto==='file:')?'<br><br><span style="color:var(--red)">⚠ Appka beží z '+proto+' — localStorage nemusí byť dostupný. Nahraj súbor na HTTPS (Netlify Drop / GitHub Pages) a otvor cez https://…</span>':'';
    if(g) g.innerHTML='<div style="color:var(--mu);font-size:var(--fs-md);padding:var(--sp-5) var(--sp-2);text-align:center;line-height:1.7">Žiadne dáta pre Budget.<br><span style="font-size:var(--fs-xs)">načítaných transakcií: '+n+'</span>'+(n>0?'<br>(transakcie sú, ale chýba mesiac — daj vedieť)':'<br>Naimportuj transakcie v záložke Import.')+hostHint+'</div>';
    const bar=document.getElementById('bg-flex-bar'); if(bar) bar.innerHTML='';
    return;
  }
  const [yr,mo]=bgMon.split('-').map(Number);
  const now=new Date();
  const isCurrentMonth=bgMon===mKey(now);
  const txs=anTx({year:yr,month:mo-1}); // B10: budget teraz rešpektuje aj vylúčené tagy (jednotná sémantika s pivotom)
  const CAT=getCAT();

  // --- Income for this month ---
  const monthInc=txs.filter(t=>t.amount>0&&!isSplatka(t)).reduce((s,t)=>s+txMyAmount(t),0);

  // --- FIXED: from recurDefs ---
  const bgMonKey=String(yr)+'-'+String(mo).padStart(2,'0');
  const fixedItems=recurDefs.filter(r=>r.active&&!r.isIncome
    &&(!r.startMonth||r.startMonth<=bgMonKey)
    &&(!r.endMonth||r.endMonth>=bgMonKey)
  ).map(rec=>{
    const inPayMonth=isPaymentMonth(rec,yr,mo);
    const rm=recurMonthTx(rec,yr,mo); // v176: jeden algoritmus párovania
    const matchTx=rm.txs[0]||null;
    const isPaid=rm.paid;
    const actualAmt=rm.txs.length?rm.sum:null;
    const mesEq=calcHistoricalMesEq(rec);
    const cat=rec.category?CAT[rec.category]:null;
    return{rec,isPaid,inPayMonth,lastTx:matchTx,txIds:rm.txs.map(t=>t.id),mesEq,actualAmt,cat};
  });
  // Paid: actual tx amount; Unpaid: rec.amount (expected) or mesEq if amount=0
  // Q/Y: always amortized mesEq; Monthly: actual or expected
  const fixedTotal=fixedItems.reduce((s,x)=>{
    const isAm=x.rec.frequency==='quarterly'||x.rec.frequency==='yearly';
    if(isAm) return s+x.mesEq;
    return s+(x.isPaid&&x.actualAmt?x.actualAmt:(x.rec.amount>0?x.rec.amount:x.mesEq));
  },0);

  // --- FLEXIBLE: budgetLimits with type flexible (monthly) ---
  const catd=getCatD().filter(c=>c.id!=='sporenie');
  // Exclude from flex spending any tx already matched as a fixed recurring item
  const fixedTxIds=new Set(fixedItems.flatMap(x=>x.txIds));
  const bc={};
  txs.filter(t=>t.amount<0&&!fixedTxIds.has(t.id)).forEach(t=>{
    getTxCatAmounts(t).forEach(({category,amount})=>{
      if(amount<0) bc[category||'__none']=(bc[category||'__none']||0)+Math.abs(amount);
    });
  });
  // 4a-2: Uncategorized bucket — výdavky bez kategórie (mimo rozpočtu, nie CC/vrátky/splity)
  const uncatTxs=txs.filter(t=>t.amount<0&&isGenuinelyUncat(t)&&!fixedTxIds.has(t.id)&&Math.abs(txMyAmount(t))>0.005);
  const uncatSpent=uncatTxs.reduce((s,t)=>s+Math.abs(txMyAmount(t)),0);
  const uncatN=uncatTxs.length;
  const flexItems=budgetLimits.filter(l=>l.type==='monthly'&&l.flexType!=='irregular').map(l=>{
    const cat=catd.find(c=>c.id===l.catId);
    if(!cat) return null;
    const spent=(bc[l.catId]||0)+getSubcatIds(l.catId).reduce((s,sid)=>s+(bc[sid]||0),0);
    // Detect conflict: subcat also has its own limit
    const conflictSubs=getSubcatIds(l.catId).filter(sid=>budgetLimits.some(bl=>bl.catId===sid&&bl.type==='monthly'&&bl.flexType!=='irregular')); // B7: precedencia &&/|| označovala konflikt vždy
    const mv=_movesForCat(l.catId,bgMon);
    const rollActive=!!l.rollover && (!l.rolloverEnd || bgMon<=l.rolloverEnd); // ukončenie: po rolloverEnd už neaktívny
    return{cat,limit:l.amount,spent,conflict:conflictSubs.length>0,rollover:rollActive,carry:rollActive?_rolloverCarry(l,yr,mo):0,movedIn:mv.in,movedOut:mv.out};
  }).filter(Boolean);
  const flexTotal=flexItems.reduce((s,x)=>s+x.spent,0);
  const flexLimitTotal=flexItems.reduce((s,x)=>s+x.limit,0);

  // --- IRREGULAR: yearly budgets ---
  const irregItems=budgetLimits.filter(l=>l.type==='yearly'||l.flexType==='irregular').map(l=>{
    const cat=catd.find(c=>c.id===l.catId);
    if(!cat) return null;
    const yearlySpent=TX.filter(t=>t.date&&eDate(t).getFullYear()===yr&&t.amount<0&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t))
      .reduce((s,t)=>s+getTxCatAmounts(t).filter(({category,amount})=>(category===l.catId||getCatParentId(category)===l.catId)&&amount<0).reduce((ss,{amount})=>ss+Math.abs(amount),0),0);
    return{cat,limit:l.amount,spent:yearlySpent,mesEq:l.amount/12};
  }).filter(Boolean);

  const totalBudgeted=fixedTotal+flexLimitTotal;
  // Irregular: sum current-month spending for irreg categories
  const irregMonthSpent=irregItems.reduce((s,x)=>{
    const mspent=txs.filter(t=>t.amount<0).reduce((ss,t)=>ss+getTxCatAmounts(t)
      .filter(({category,amount})=>(category===x.cat.id||getCatParentId(category)===x.cat.id)&&amount<0) // B8: aj subkategórie (zhodne s yearlySpent)
      .reduce((sss,{amount})=>sss+Math.abs(amount),0),0);
    return s+mspent;
  },0);
  // Planned vs Actual totals for the summary bar (consistent per mode)
  const plannedFixed=fixedItems.reduce((s,x)=>{
    const isAm=x.rec.frequency==='quarterly'||x.rec.frequency==='yearly';
    return s+(isAm?x.mesEq:(x.rec.amount>0?x.rec.amount:x.mesEq));
  },0);
  const actualFixed=fixedItems.reduce((s,x)=>s+(x.isPaid&&x.actualAmt?x.actualAmt:0),0);
  const plannedIrreg=irregItems.reduce((s,x)=>s+(x.mesEq||0),0);
  const remainder=monthInc-fixedTotal-flexTotal-irregMonthSpent;

  // ── v165: PRIZNANIE POKRYTIA ────────────────────────────────────────────
  // Budget nie je súčet transakcií — fixné berie z recurDefs, flexibilné z limitov.
  // Namiesto konkurenčného čísla povie, akú časť skutočnej spotreby plán vôbec pokrýva.
  // „Mimo rozpočtu" = spotreba v kategóriách bez limitu a bez pravidelnej platby.
  const monthParts=sumSpendParts(txs.filter(t=>t.amount<0));
  const monthSpend=monthParts.spend;
  const _limitCats=new Set(flexItems.flatMap(x=>[x.cat.id,...getSubcatIds(x.cat.id)]));
  const _irregCats=new Set(irregItems.flatMap(x=>[x.cat.id,...getSubcatIds(x.cat.id)]));
  const outsideByCat={};
  txs.filter(t=>t.amount<0&&!fixedTxIds.has(t.id)).forEach(t=>{
    getTxCatAmounts(t).forEach(({category,amount})=>{
      if(!(amount<0)||!category||isNotSpendCat(category)) return;
      if(_limitCats.has(category)||_irregCats.has(category)) return;
      outsideByCat[category]=(outsideByCat[category]||0)+Math.abs(amount);
    });
  });
  const outsideSpend=Object.values(outsideByCat).reduce((s,v)=>s+v,0);
  const coveredSpend=Math.max(0,monthSpend-outsideSpend-uncatSpent);

  // --- Summary bar ---
  const bar=document.getElementById('bg-flex-bar');
  if(bar){
    const chip=(label,val,cls)=>`<div style="display:flex;flex-direction:column;align-items:center;padding:var(--sp-2) var(--sp-3);border-right:1px solid var(--bd)">
      <div style="font-size:var(--fs-xs);color:var(--mu);letter-spacing:.5px;text-transform:uppercase;margin-bottom:calc(var(--sp-1)/2);white-space:nowrap">${label}</div>
      <div style="font-size:var(--fs-md);font-weight:700;font-family:var(--M);color:${cls};white-space:nowrap">${val}</div>
    </div>`;
    const planned=bgFlexView==='planned';
    // Consistent per mode: Plán = expected fixed + flexible LIMITS + irregular mesEq · Reálne = paid fixed + spent flexible + spent irregular
    const fFix=planned?plannedFixed:actualFixed;
    const fFlex=planned?flexLimitTotal:flexTotal;
    const fIrr=planned?plannedIrreg:irregMonthSpent;
    const fRem=monthInc-fFix-fFlex-fIrr;
    const savingsRate=monthInc>0?Math.round((1-(fFix+fFlex+fIrr)/monthInc)*100):0;
    const op=t=>`<div style="padding:var(--sp-1) var(--sp-1);color:var(--mu);font-size:var(--fs-md);display:flex;align-items:center">${t}</div>`;
    bar.innerHTML=
      `<div style="width:100%;text-align:center;font-size:var(--fs-xs);color:var(--mu);letter-spacing:.5px;text-transform:uppercase;margin-bottom:var(--sp-1)">${planned?'Plánovaný rozpočet (limity + očakávané)':'Reálny stav (skutočne minuté)'}</div>`+
      chip('Príjmy','+'+fabs(monthInc),'var(--grn)')+op('−')+
      chip(planned?'Fixné (plán)':'Fixné',fabs(fFix),'#e05c5c')+op('−')+
      chip(planned?'Flexible (limit)':'Flexible',fabs(fFlex),'#4a9fd4')+
      (fIrr>0?op('−')+chip('Nepravid.',fabs(fIrr),'#50c8a0'):'')+
      op('=')+
      chip('Zostatok',fabs(Math.abs(fRem)),fRem>=0?'var(--grn)':'var(--red)')+
      (monthInc>0?`<div style="display:flex;flex-direction:column;align-items:center;padding:var(--sp-2) var(--sp-3)"><div style="font-size:var(--fs-xs);color:var(--mu);text-transform:uppercase;margin-bottom:calc(var(--sp-1)/2)">Úspora</div><div style="font-size:var(--fs-md);font-weight:700;font-family:var(--M);color:${savingsRate>=20?'var(--grn)':savingsRate>=10?'var(--acc)':'var(--red)'}">${savingsRate}%</div></div>`:'');
    // v165: Budget hovorí, akú časť spotreby plán pokrýva — nie je to konkurenčný súčet výdavkov
    bar.innerHTML+=`<div style="width:100%;text-align:center;font-size:var(--fs-xs);color:var(--mu);margin-top:var(--sp-2);line-height:1.6;border-top:1px solid var(--bd);padding-top:var(--sp-2)">
      Rozpočtom pokryté <strong style="color:var(--txt);font-family:var(--M)">${fabs(coveredSpend)}</strong> z <strong style="color:var(--txt);font-family:var(--M)">${fabs(monthSpend)}</strong> spotreby
      ${outsideSpend>0.005?` · <span style="color:#e0a03c">mimo rozpočtu ${fabs(outsideSpend)}</span>`:''}
      ${uncatSpent>0.005?` · <span style="color:#e0a03c">nezaradené ${fabs(uncatSpent)}</span>`:''}
      ${monthParts.saved>0.005?` · <span style="color:var(--pur)">odložené ${fabs(monthParts.saved)}</span>`:''}
      <br><span style="font-size:var(--fs-xs)">Budget je plán, nie súčet transakcií: fixné sa berú z pravidelných platieb, flexibilné z limitov kategórií.</span>
    </div>`;
  }

  // --- Render sections ---
  const grid=document.getElementById('bg-flex-grid'); if(!grid) return;

  const secHdr=(title,sub)=>`<div style="font-size:var(--fs-xs);font-weight:700;color:var(--mu);letter-spacing:.8px;text-transform:uppercase;padding:var(--sp-3) 0 var(--sp-2);border-bottom:1px solid var(--bd);margin-bottom:var(--sp-2);display:flex;justify-content:space-between"><span>${title}</span><span style="font-weight:400;font-size:var(--fs-xs)">${sub||''}</span></div>`;

  // BUDGET vs ACTUAL — porovnanie plán vs skutočnosť (nezávislé od prepínača)
  const _bvaPlan=plannedFixed+flexLimitTotal+plannedIrreg;
  const _bvaAct=actualFixed+flexTotal+irregMonthSpent;
  const _bvaDiff=_bvaPlan-_bvaAct; // + = pod plánom (ušetril), − = nad plánom
  const _bvaRow=(lbl,pl,ac,bold)=>{
    const d=pl-ac;
    return `<div style="display:flex;font-size:var(--fs-sm);padding:${bold?'var(--sp-2) 0 0':'var(--sp-1) 0'};${bold?'margin-top:var(--sp-1);border-top:1px solid var(--bd);font-weight:700':''}">
      <span style="flex:1;${bold?'':'color:var(--mu)'}">${lbl}</span>
      <span style="min-width:6.5em;padding-left:var(--sp-2);text-align:right;white-space:nowrap;font-family:var(--M)">${fabs(pl)}</span>
      <span style="min-width:6.5em;padding-left:var(--sp-2);text-align:right;white-space:nowrap;font-family:var(--M)">${fabs(ac)}</span>
      <span style="min-width:7em;padding-left:var(--sp-2);text-align:right;white-space:nowrap;font-family:var(--M);font-weight:600;color:${d>=-0.005?'var(--grn)':'var(--red)'}">${d>=-0.005?'+':'−'}${fabs(Math.abs(d))}</span>
    </div>`;
  };
  let html=`<div style="background:var(--s2);border:1px solid var(--bd);border-radius:var(--r-2);padding:var(--sp-3) var(--sp-3);margin-bottom:var(--sp-4)">
    <div style="font-size:var(--fs-xs);font-weight:700;color:var(--mu);letter-spacing:.8px;text-transform:uppercase;margin-bottom:var(--sp-2)">📊 Plán vs Skutočnosť — ${bgMon}</div>
    <div style="display:flex;font-size:var(--fs-xs);color:var(--mu);text-transform:uppercase;letter-spacing:.5px;padding-bottom:var(--sp-1);border-bottom:1px solid var(--bd)">
      <span style="flex:1"></span><span style="min-width:6.5em;padding-left:var(--sp-2);text-align:right;white-space:nowrap">Plán</span><span style="min-width:6.5em;padding-left:var(--sp-2);text-align:right;white-space:nowrap">Skutočn.</span><span style="min-width:7em;padding-left:var(--sp-2);text-align:right;white-space:nowrap">Rozdiel</span>
    </div>
    ${_bvaRow('Fixné',plannedFixed,actualFixed)}
    ${_bvaRow('Flexible',flexLimitTotal,flexTotal)}
    ${(plannedIrreg>0||irregMonthSpent>0)?_bvaRow('Nepravidelné',plannedIrreg,irregMonthSpent):''}
    ${_bvaRow('SPOLU',_bvaPlan,_bvaAct,true)}
    <div style="font-size:var(--fs-xs);color:${_bvaDiff>=-0.005?'var(--grn)':'var(--red)'};margin-top:var(--sp-2)">${_bvaDiff>=-0.005?'✓ Si '+fabs(_bvaDiff)+' pod plánom':'⚠ Prekročil si plán o '+fabs(Math.abs(_bvaDiff))}</div>
  </div>`;
  // FIXED SECTION
  html+=secHdr('🔒 Fixné',fabs(fixedTotal)+'/mes');
  if(fixedItems.length===0) html+=`<div style="color:var(--mu);font-size:var(--fs-sm);padding:var(--sp-2) 0">Žiadne definície. Pridaj ich v záložke Prehľady → Pravidelné platby.</div>`;
  fixedItems.forEach(({rec,isPaid,inPayMonth,lastTx,mesEq,actualAmt,cat})=>{
    const d=lastTx?fd(eDate(lastTx)||lastTx.date):'';
    const isAmort=rec.frequency==='quarterly'||rec.frequency==='yearly';
    // Q/Y: always amortized mesEq; monthly: actual or expected
    const dispAmt=isAmort?fabs(mesEq||0):(isPaid&&actualAmt?fabs(actualAmt):(rec.amount>0?fabs(rec.amount):fabs(mesEq)));
    const dispColor=isPaid?'var(--grn)':inPayMonth?'var(--txt)':'var(--mu)';
    let statusIcon,statusText,clickAttr;
    if(isAmort&&!inPayMonth){
      const next=nextPaymentMonth(rec,yr,mo);
      const nextStr=next?MO_NAMES[next.mo-1]+' '+next.yr:'—';
      statusIcon='📅';
      statusText='Ďalšia platba: '+nextStr;
      clickAttr=`onclick="openRecurEdit('${rec.id}')" style="cursor:pointer"`;
    } else if(isPaid){
      statusIcon='✅';
      const actNote=actualAmt&&isAmort?' · zaplatené '+fabs(actualAmt):'';
      statusText='Zaplatené '+d+actNote+' · <span style="color:var(--acc2)">⧉ otvoriť</span>';
      clickAttr=lastTx?`onclick="openDet('${lastTx.id}')" style="cursor:pointer"`:'';
    } else {
      statusIcon='⏳';
      statusText='Čakáme'+(rec.dayOfMonth?' (~'+rec.dayOfMonth+'.)':'');
      clickAttr=`onclick="recurEditMonth('${rec.id}',${yr},${mo})" style="cursor:pointer"`;
    }
    html+=`<div style="display:flex;align-items:center;gap:var(--sp-3);padding:var(--sp-2) var(--sp-3);background:var(--s2);border-radius:var(--r-2);margin-bottom:var(--sp-2)">
      <span style="font-size:var(--fs-lg);flex-shrink:0">${statusIcon}</span>
      <div style="flex:1;min-width:0" ${clickAttr}>
        <div style="font-size:var(--fs-md);font-weight:600">${rec.name}${cat?` <span style="color:${cat.c};font-size:var(--fs-xs)">${cat.l}</span>`:''}</div>
        <div style="font-size:var(--fs-xs);color:var(--mu)">${statusText}</div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font-family:var(--M);font-weight:700;font-size:var(--fs-md);color:${dispColor}">${dispAmt}</div>
        ${isAmort&&actualAmt?`<div style="font-size:var(--fs-xs);color:var(--mu)">${fabs(actualAmt)} celkom</div>`:''}
      </div>
    </div>`;
  });

  // FLEXIBLE SECTION
  html+=secHdr('📊 Flexible',fabs(flexTotal)+' / '+fabs(flexLimitTotal));
  if(flexItems.length===0) html+=`<div style="color:var(--mu);font-size:var(--fs-sm);padding:var(--sp-2) 0">Nastav mesačné limity v Klasickom zobrazení.</div>`;
  flexItems.sort((a,b)=>(b.spent/b.limit)-(a.spent/a.limit)).forEach(({cat,limit,spent,conflict,rollover,carry,movedIn,movedOut})=>{
    const movedNet=(movedIn||0)-(movedOut||0);
    const avail=limit+(rollover?carry:0)+movedNet;     // dostupné: limit + prenesené + presun
    const pct=avail>0?Math.min(100,spent/avail*100):(spent>0?100:0);
    const rawPct=avail>0?spent/avail*100:0;
    const col=rawPct>=100?'#e05c5c':rawPct>=80?'#f0a040':cat.c;
    const remaining=avail-spent;
    const overspent=remaining<-0.005;
    const remCol=overspent?'#e05c5c':rawPct>=80?'#f0a040':'var(--grn)';
    const parts=[];
    if(rollover) parts.push(`prenesené ${carry>=0?'+':'−'}${fabs(Math.abs(carry))}`);
    if(Math.abs(movedNet)>0.005) parts.push(`presunuté ${movedNet>=0?'+':'−'}${fabs(Math.abs(movedNet))}`);
    const infoStr=parts.length?parts.concat([`limit ${fabs(limit)}`,`minuté ${fabs(spent)}`]).join(' · '):`minuté ${fabs(spent)} z ${fabs(limit)}`;
    const canSweep=rollover&&remaining>0.005&&(goals||[]).length>0;
    const sweepBtn=canSweep?`<button class="btn" onclick="event.stopPropagation();openMoveMoney('${cat.id}',${remaining.toFixed(2)})" style="font-size:var(--fs-xs);padding:calc(var(--sp-1)/2) var(--sp-2)" title="Presunúť celý prebytok (${fabs(remaining)}) do cieľa">→ celý prebytok do cieľa</button>`:'';
    html+=`<div style="margin-bottom:var(--sp-3);cursor:pointer" onclick="openBudgetDrill('${cat.id}','${cat.l}','${bgMon}',false)">
      <div style="display:flex;justify-content:space-between;margin-bottom:var(--sp-1);font-size:var(--fs-sm)">
        <span style="color:${cat.c};font-weight:600">${rollover?'<span title="Rollover — prenáša zostatok" style="color:var(--acc2)">↻</span> ':''}${Math.abs(movedNet)>0.005?'<span title="Presun rozpočtu tento mesiac" style="color:var(--acc2)">↔</span> ':''}■ ${cat.l}${conflict?'<span title="Podkategória má vlastný limit — možné dvojité počítanie" style="font-size:var(--fs-xs);color:var(--acc2);cursor:help;margin-left:var(--sp-1)">⚠</span>':''}</span>
        <span style="font-family:var(--M);font-weight:700;color:${remCol};white-space:nowrap">${overspent?'prekročené o '+fabs(Math.abs(remaining)):'zostáva '+fabs(remaining)}</span>
      </div>
      <div style="height:6px;background:var(--s2);border-radius:var(--r-1);overflow:hidden">
        <div style="height:100%;width:${pct}%;background:${col};border-radius:var(--r-1);transition:width .3s"></div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:calc(var(--sp-1)/2);gap:var(--sp-2)">
        <span>${sweepBtn}</span>
        <span style="font-size:var(--fs-xs);color:var(--mu);text-align:right">${infoStr}</span>
      </div>
    </div>`;
  });

  // IRREGULAR SECTION
  if(irregItems.length){
    html+=secHdr('📅 Nepravidelné','ročný budget');
    irregItems.forEach(({cat,limit,spent,mesEq})=>{
      const pct=limit>0?Math.min(100,spent/limit*100):0;
      const rawPct=limit>0?spent/limit*100:0;
      const col=rawPct>=100?'#e05c5c':rawPct>=80?'#f0a040':cat.c;
      const remaining=limit-spent;                     // 4a: koľko ešte z ročného budgetu
      const overspent=remaining<-0.005;
      const remCol=overspent?'#e05c5c':rawPct>=80?'#f0a040':'var(--grn)';
      html+=`<div style="margin-bottom:var(--sp-3);cursor:pointer" onclick="openBudgetDrill('${cat.id}','${cat.l}','${yr}',true)">
        <div style="display:flex;justify-content:space-between;margin-bottom:var(--sp-1);font-size:var(--fs-sm)">
          <span style="color:${cat.c};font-weight:600">■ ${cat.l}</span>
          <span style="font-family:var(--M);font-weight:700;color:${remCol};white-space:nowrap">${overspent?'prekročené o '+fabs(Math.abs(remaining)):'zostáva '+fabs(remaining)}</span>
        </div>
        <div style="height:6px;background:var(--s2);border-radius:var(--r-1);overflow:hidden">
          <div style="height:100%;width:${pct}%;background:${col};border-radius:var(--r-1)"></div>
        </div>
        <div style="font-size:var(--fs-xs);color:var(--mu);margin-top:calc(var(--sp-1)/2);display:flex;justify-content:space-between">
          <span>≈ ${fabs(mesEq)}/mes</span><span>minuté ${fabs(spent)} z ${fabs(limit)} ročne</span>
        </div>
      </div>`;
    });
  }

  // MOVING MONEY — prehľad presunov tento mesiac (grafický tok z → do)
  const monthMoves=(budgetMoves||[]).filter(m=>m.month===bgMon);
  if(monthMoves.length){
    html+=secHdr('↔ Presuny rozpočtu','tento mesiac');
    monthMoves.forEach(m=>{
      const cf=CAT[m.from];
      const toGoal=(typeof m.to==='string'&&m.to.indexOf('goal:')===0)?(goals||[]).find(x=>x.id===m.to.slice(5)):null;
      const ct=toGoal?null:CAT[m.to];
      const toHtml=toGoal
        ? `<span style="display:inline-flex;align-items:center;gap:var(--sp-1)">🎯 <span style="color:${toGoal.color||'var(--acc)'}">${esc(toGoal.name)}</span></span>`
        : `<span style="display:inline-flex;align-items:center;gap:var(--sp-1)"><span style="color:${ct?.c||'var(--mu)'}">■</span>${esc(ct?.l||m.to)}</span>`;
      html+=`<div style="display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) var(--sp-3);background:var(--s2);border:1px solid var(--bd);border-radius:var(--r-2);margin-bottom:var(--sp-1);font-size:var(--fs-sm)">
        <span style="flex:1;display:flex;align-items:center;gap:var(--sp-1);min-width:0;flex-wrap:wrap">
          <span style="display:inline-flex;align-items:center;gap:var(--sp-1)"><span style="color:${cf?.c||'var(--mu)'}">■</span>${esc(cf?.l||m.from)}</span>
          <span style="color:var(--acc2);font-size:var(--fs-md);font-weight:700">→</span>
          ${toHtml}
        </span>
        <span style="font-family:var(--M);font-weight:700;color:var(--acc2);flex-shrink:0">${fabs(m.amount)}</span>
        <button class="btn danger" onclick="event.stopPropagation();deleteMoveMoney('${escA(m.id)}')" style="padding:calc(var(--sp-1)/2) var(--sp-2);font-size:var(--fs-xs);flex-shrink:0" title="Zrušiť presun">✕</button>
      </div>`;
    });
  }

  // UNCATEGORIZED BUCKET (4a-2) — nezaradené výdavky nech "neutekajú" z prehľadu
  if(uncatN>0){
    const uw=uncatN===1?'výdavok':(uncatN<5?'výdavky':'výdavkov');
    html+=secHdr('❓ Nezaradené','mimo rozpočtu');
    html+=`<div style="display:flex;align-items:center;gap:var(--sp-3);padding:var(--sp-2) var(--sp-3);background:rgba(224,160,60,.1);border:1px solid rgba(224,160,60,.35);border-radius:var(--r-2);margin-bottom:var(--sp-2);cursor:pointer" onclick="go('transactions');setTimeout(filterUncat,60)" title="Klikni pre zobrazenie a zaradenie">
      <span style="font-size:var(--fs-lg);flex-shrink:0">⚠</span>
      <div style="flex:1;min-width:0">
        <div style="font-size:var(--fs-md);font-weight:600;color:#e0a03c">${uncatN} ${uw} bez kategórie</div>
        <div style="font-size:var(--fs-xs);color:var(--mu)">nie sú v žiadnom rozpočte — klikni pre zaradenie</div>
      </div>
      <div style="text-align:right;flex-shrink:0;font-family:var(--M);font-weight:700;font-size:var(--fs-md);color:#e0a03c">${fabs(uncatSpent)}</div>
    </div>`;
  }

  // MIMO ROZPOČTU (v165) — zaradená spotreba v kategóriách bez limitu a bez pravidelnej platby
  if(outsideSpend>0.005){
    const _ocs=Object.entries(outsideByCat).sort((x,y)=>y[1]-x[1]);
    html+=secHdr('↗ Mimo rozpočtu','spotreba bez limitu');
    html+=`<div style="padding:var(--sp-2) var(--sp-3);background:var(--s2);border:1px solid var(--bd);border-radius:var(--r-2);margin-bottom:var(--sp-2)">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:var(--sp-2)">
        <span style="font-size:var(--fs-sm);color:var(--mu)">${_ocs.length} kategóri${_ocs.length===1?'a':_ocs.length<5?'e':'í'} bez limitu</span>
        <span style="font-family:var(--M);font-weight:700;font-size:var(--fs-md);color:#e0a03c">${fabs(outsideSpend)}</span>
      </div>
      ${_ocs.map(([cid,v])=>`<div style="display:flex;justify-content:space-between;align-items:center;font-size:var(--fs-sm);padding:var(--sp-1) 0;cursor:pointer" onclick="openBudgetDrill('${escA(cid)}','${escA(CAT[cid]?.l||cid)}','${bgMon}',false)" title="Zobraziť transakcie a nastaviť limit">
        <span style="display:inline-flex;align-items:center;gap:var(--sp-1);min-width:0"><span style="color:${CAT[cid]?.c||'var(--mu)'}">■</span>${esc(CAT[cid]?.l||cid)}</span>
        <span style="font-family:var(--M);color:var(--mu)">${fabs(v)}</span>
      </div>`).join('')}
    </div>`;
  }

  // CHARTS section
  html+=`<div style="margin-top:var(--sp-5)">
    <div style="display:flex;align-items:center;justify-content:space-between;padding:var(--sp-3) 0 var(--sp-3);border-bottom:1px solid var(--bd);margin-bottom:var(--sp-3)">
      <span style="font-size:var(--fs-xs);font-weight:700;color:var(--mu);letter-spacing:.8px;text-transform:uppercase">📊 Trendy</span>
      <div style="display:flex;gap:var(--sp-1)" id="bg-chart-filters">
        <button onclick="setBgChartFilter(3,this)" class="btn" style="font-size:var(--fs-xs);padding:var(--sp-1) var(--sp-2)">3 mes.</button>
        <button onclick="setBgChartFilter(6,this)" class="btn" style="font-size:var(--fs-xs);padding:var(--sp-1) var(--sp-2)">6 mes.</button>
        <button onclick="setBgChartFilter(12,this)" class="btn" style="font-size:var(--fs-xs);padding:var(--sp-1) var(--sp-2)">12 mes.</button>
        <button onclick="setBgChartFilter(0,this)" class="btn" style="font-size:var(--fs-xs);padding:var(--sp-1) var(--sp-2)">Všetko</button>
      </div>
    </div>
    <div style="position:relative">
      <canvas id="bg-chart-overview" height="170" style="width:100%;display:block;margin-bottom:var(--sp-1)"></canvas>
      <div id="bg-chart-tooltip" class="ctip"></div>
    </div>
    <div id="bg-chart-legend-a" style="display:flex;flex-wrap:wrap;gap:var(--sp-2);margin-bottom:var(--sp-4);font-size:var(--fs-xs);padding:var(--sp-1) 0"></div>
    <canvas id="bg-chart-cats" height="140" style="width:100%;display:block;margin-bottom:var(--sp-1)"></canvas>
    <div id="bg-chart-legend-b" style="display:flex;flex-wrap:wrap;gap:var(--sp-2);font-size:var(--fs-xs);padding:var(--sp-1) 0"></div>
  </div>`;

  grid.innerHTML=html;

  // Set default filter active state
  const filterBtns=document.querySelectorAll('#bg-chart-filters button');
  filterBtns.forEach(b=>b.style.background='');
  if(filterBtns[1]) { filterBtns[1].style.background='var(--acc)'; filterBtns[1].style.color='#111'; }

  setTimeout(()=>renderBudgetCharts(yr,mo,6,flexItems,irregItems,fixedTotal),0);
}

let _bgChartN=6, _bgChartYr, _bgChartMo, _bgChartFlex, _bgChartIrreg, _bgChartFixed;
function setBgChartFilter(n, btn){
  _bgChartN=n;
  document.querySelectorAll('#bg-chart-filters button').forEach(b=>{b.style.background='';b.style.color='';});
  btn.style.background='var(--acc)'; btn.style.color='#111';
  renderBudgetCharts(_bgChartYr,_bgChartMo,n,_bgChartFlex,_bgChartIrreg,_bgChartFixed);
}

function renderBudgetCharts(yr, mo, numMonths, flexItems, irregItems, fixedTotal){
  _bgChartYr=yr; _bgChartMo=mo; _bgChartFlex=flexItems; _bgChartIrreg=irregItems; _bgChartFixed=fixedTotal;
  const cs=getComputedStyle(document.documentElement);
  const isDark=!document.body.classList.contains('light');

  // Colors
  const CLR={
    fixed:   '#e05c5c',
    flex:    '#4a9fd4',
    irreg:   '#50c8a0',
    other:   isDark?'#4a6070':'#9ab0c0',
    income:  '#5dd48a',
    txt:     cs.getPropertyValue('--txt').trim()||'#d0dce8',
    mu:      cs.getPropertyValue('--mu').trim()||'#6a8399',
    bd:      cs.getPropertyValue('--bd').trim()||'#2a3e52',
    bg:      cs.getPropertyValue('--s2').trim()||'#1a2c3a',
  };

  // Prepare months
  const allMonths=[];
  const seen=new Set();
  TX.forEach(t=>{const d=eDate(t)||t.date;if(!d)return;const k=d.getFullYear()+'-'+(d.getMonth()+1);seen.add(k);});
  seen.forEach(k=>{const[y,m]=k.split('-').map(Number);allMonths.push({yr:y,mo:m});});
  allMonths.sort((a,b)=>a.yr!==b.yr?a.yr-b.yr:a.mo-b.mo);

  let months;
  if(!numMonths||numMonths===0){
    months=allMonths;
  } else {
    // Last numMonths ending at yr/mo
    const endIdx=allMonths.findIndex(m=>m.yr===yr&&m.mo===mo);
    const end=endIdx>=0?endIdx:allMonths.length-1;
    months=allMonths.slice(Math.max(0,end-numMonths+1),end+1);
    // Fill forward if needed
    if(months.length<numMonths){
      const arr=[];
      for(let i=numMonths-1;i>=0;i--){
        const d=new Date(yr,mo-1-i,1);
        arr.push({yr:d.getFullYear(),mo:d.getMonth()+1});
      }
      months=arr;
    }
  }

  const flexCatIds=new Set(flexItems.map(x=>x.cat.id));
  const irregCatIds=new Set(irregItems.map(x=>x.cat.id));

  // Compute per-month data
  const mdata=months.map(({yr:myr,mo:mmo})=>{
    const mk=myr+'-'+String(mmo).padStart(2,'0');
    const mtxs=anTx({year:myr,month:mmo-1});
    const income=mtxs.filter(t=>t.amount>0).reduce((s,t)=>s+Math.abs(txMyAmount(t)),0);
    let flexSpend=0,irregSpend=0,otherSpend=0;
    const fixedRecs=recurDefs.filter(r=>r.active&&!r.isIncome&&(!r.startMonth||r.startMonth<=mk)&&(!r.endMonth||r.endMonth>=mk));
    const fixedMesEq=fixedRecs.reduce((s,r)=>s+calcHistoricalMesEq(r,myr,mmo),0);
    const fixedTxIdsM=new Set(fixedRecs.flatMap(r=>recurMonthTx(r,myr,mmo).txs.map(t=>t.id)));
    mtxs.filter(t=>t.amount<0&&!fixedTxIdsM.has(t.id)).forEach(t=>{
      getTxCatAmounts(t).forEach(({category,amount})=>{
        if(amount>=0) return;
        const abs=Math.abs(amount);
        if(flexCatIds.has(category)) flexSpend+=abs;
        else if(irregCatIds.has(category)) irregSpend+=abs;
        else otherSpend+=abs;
      });
    });
    const lbl=MO_NAMES[mmo-1].slice(0,3)+' '+String(myr).slice(2);
    return{label:lbl,income,fixed:fixedMesEq,flexSpend,irregSpend,otherSpend};
  });

  // ── CHART A: Stacked bar + income line ───────────────────────────
  const cvA=document.getElementById('bg-chart-overview'); if(!cvA) return;
  cvA.width=cvA.offsetWidth||cvA.parentElement?.offsetWidth||340;
  const W=cvA.width, H=cvA.height;
  const ctx=cvA.getContext('2d');
  ctx.clearRect(0,0,W,H);

  const pL=42,pR=10,pT=16,pB=28;
  const cW=W-pL-pR, cH=H-pT-pB;
  const n=mdata.length;
  const barW=Math.max(8,Math.floor(cW/n*0.55));
  const step=cW/n;
  const toX=i=>pL+step*i+step/2;

  const maxVal=Math.max(...mdata.map(d=>Math.max(d.income,d.fixed+d.flexSpend+d.irregSpend+d.otherSpend)))*1.12||100;
  const toY=v=>pT+cH*(1-Math.min(v/maxVal,1));

  // Grid lines
  const gridTicks=4;
  for(let g=1;g<=gridTicks;g++){
    const v=maxVal*g/gridTicks, y=toY(v);
    ctx.strokeStyle=CLR.bd; ctx.lineWidth=.5;
    ctx.beginPath(); ctx.moveTo(pL,y); ctx.lineTo(W-pR,y); ctx.stroke();
    ctx.fillStyle=CLR.mu; ctx.font='9px sans-serif'; ctx.textAlign='right';
    ctx.fillText(v>=1000?Math.round(v/100)/10+'k':Math.round(v)+'€',pL-3,y+3);
  }

  // Stacked bars
  const barSegs=[
    {key:'otherSpend',c:CLR.other},
    {key:'irregSpend',c:CLR.irreg},
    {key:'flexSpend', c:CLR.flex},
    {key:'fixed',     c:CLR.fixed},
  ];
  // Store bar positions for tooltip
  const barHitmap=mdata.map((d,i)=>{
    const x=toX(i)-barW/2;
    let yBase=pT+cH;
    const segs={};
    barSegs.forEach(({key,c})=>{
      const v=d[key]||0; if(!v) return;
      const h=cH*v/maxVal;
      ctx.fillStyle=c;
      ctx.fillRect(x,yBase-h,barW,h);
      segs[key]={y:yBase-h,h,v};
      yBase-=h;
    });
    return{x,barW,d,segs};
  });

  // Income line
  ctx.beginPath(); ctx.strokeStyle=CLR.income; ctx.lineWidth=2;
  mdata.forEach((d,i)=>{ const x=toX(i),y=toY(d.income); i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); });
  ctx.stroke();
  mdata.forEach((d,i)=>{
    const x=toX(i),y=toY(d.income);
    ctx.beginPath(); ctx.arc(x,y,3.5,0,Math.PI*2); ctx.fillStyle=CLR.income; ctx.fill();
  });

  // X labels
  ctx.fillStyle=CLR.mu; ctx.font='9px sans-serif'; ctx.textAlign='center';
  mdata.forEach((d,i)=>{ if(n<=12||i%Math.ceil(n/8)===0) ctx.fillText(d.label,toX(i),H-8); });

  // Legend A
  const legA=document.getElementById('bg-chart-legend-a');
  if(legA) legA.innerHTML=[
    [CLR.fixed,'Fixné'],
    [CLR.flex,'Flexible'],
    [CLR.irreg,'Nepravidelné'],
    [CLR.other,'Iné výdavky'],
    [CLR.income,'Príjmy'],
  ].map(([c,l])=>`<span style="display:flex;align-items:center;gap:var(--sp-1);color:var(--mu)"><span style="width:10px;height:10px;border-radius:var(--r-1);background:${c};flex-shrink:0;display:inline-block"></span>${l}</span>`).join('');

  // Click/touch tooltip for chart A
  const tooltip=document.getElementById('bg-chart-tooltip');
  const showTooltip=(e)=>{
    const rect=cvA.getBoundingClientRect();
    const cx=(e.clientX??e.touches?.[0]?.clientX)-rect.left;
    // Find closest bar
    let best=null,bestDist=999;
    barHitmap.forEach((hit,i)=>{
      const dist=Math.abs(cx-toX(i));
      if(dist<bestDist){bestDist=dist;best={hit,i};}
    });
    if(!best||bestDist>step/2+barW) return;
    const {d}=best.hit;
    const total=d.fixed+d.flexSpend+d.irregSpend+d.otherSpend;
    tooltip.style.display='block';
    tooltip.innerHTML=`<div style="font-weight:700;margin-bottom:var(--sp-1);color:var(--txt)">${d.label}</div>`+
      `<div style="display:flex;justify-content:space-between;gap:var(--sp-3);color:${CLR.income}"><span>Príjmy</span><span>+${fabs(d.income)}</span></div>`+
      `<div style="display:flex;justify-content:space-between;gap:var(--sp-3);color:${CLR.fixed}"><span>Fixné</span><span>${fabs(d.fixed)}</span></div>`+
      `<div style="display:flex;justify-content:space-between;gap:var(--sp-3);color:${CLR.flex}"><span>Flexible</span><span>${fabs(d.flexSpend)}</span></div>`+
      `<div style="display:flex;justify-content:space-between;gap:var(--sp-3);color:${CLR.irreg}"><span>Nepravid.</span><span>${fabs(d.irregSpend)}</span></div>`+
      (d.otherSpend?`<div style="display:flex;justify-content:space-between;gap:var(--sp-3);color:${CLR.other}"><span>Iné</span><span>${fabs(d.otherSpend)}</span></div>`:'') +
      `<div style="border-top:1px solid var(--bd);margin-top:var(--sp-1);padding-top:var(--sp-1);display:flex;justify-content:space-between;gap:var(--sp-3);color:var(--txt)"><span>Celkom výd.</span><span>${fabs(total)}</span></div>`;
    // Position
    const tipW=150;
    const bx=best.hit.x+cvA.offsetLeft;
    const left=bx+barW+6;
    tooltip.style.left=(left+tipW>cvA.offsetWidth?bx-tipW-6:left)+'px';
    tooltip.style.top=(pT)+'px';
  };
  cvA.onclick=showTooltip;
  cvA.ontouchstart=showTooltip;
  document.addEventListener('click',(e)=>{if(e.target!==cvA)tooltip.style.display='none';},{once:false,capture:false});

  // ── CHART B: Flex categories trend ───────────────────────────────
  const cvB=document.getElementById('bg-chart-cats'); if(!cvB) return;
  cvB.width=cvA.width;
  const Wb=cvB.width, Hb=cvB.height;
  const ctxB=cvB.getContext('2d');
  ctxB.clearRect(0,0,Wb,Hb);

  if(!flexItems.length){ ctxB.fillStyle=CLR.mu; ctxB.font='11px sans-serif'; ctxB.textAlign='center'; ctxB.fillText('Žiadne flex kategórie',Wb/2,Hb/2); return; }

  const catSpends=months.map(({yr:myr,mo:mmo})=>{
    const fixedTxIdsM2=new Set(recurDefs.filter(r=>r.active).flatMap(r=>recurMonthTx(r,myr,mmo).txs.map(t=>t.id)));
    const mtxs=anTx({year:myr,month:mmo-1});
    const s={};
    mtxs.filter(t=>t.amount<0&&!fixedTxIdsM2.has(t.id)).forEach(t=>{
      getTxCatAmounts(t).forEach(({category,amount})=>{if(amount<0&&flexCatIds.has(category))s[category]=(s[category]||0)+Math.abs(amount);});
    });
    return s;
  });

  const pLb=42,pRb=10,pTb=12,pBb=24;
  const cWb=Wb-pLb-pRb, cHb=Hb-pTb-pBb;
  const nb=months.length;
  const stepB=nb>1?cWb/(nb-1):cWb;
  const toXb=i=>pLb+(nb>1?stepB*i:cWb/2);

  const maxCat=Math.max(...flexItems.map(x=>Math.max(...catSpends.map(s=>s[x.cat.id]||0))))*1.15||1;
  const toYb=v=>pTb+cHb*(1-Math.min(v/maxCat,1));

  // Grid
  [.5,1].forEach(f=>{
    const y=toYb(maxCat*f);
    ctxB.strokeStyle=CLR.bd; ctxB.lineWidth=.5;
    ctxB.beginPath(); ctxB.moveTo(pLb,y); ctxB.lineTo(Wb-pRb,y); ctxB.stroke();
    ctxB.fillStyle=CLR.mu; ctxB.font='9px sans-serif'; ctxB.textAlign='right';
    ctxB.fillText(maxCat*f>=1000?Math.round(maxCat*f/100)/10+'k':Math.round(maxCat*f)+'€',pLb-2,y+3);
  });

  // Store line hit data for tooltip B
  const lineHitmapB=flexItems.slice(0,8).map(({cat,limit})=>{
    const pts=catSpends.map((s,i)=>({x:toXb(i),y:toYb(s[cat.id]||0),v:s[cat.id]||0}));
    ctxB.beginPath(); ctxB.strokeStyle=cat.c; ctxB.lineWidth=2;
    pts.forEach((p,i)=>i===0?ctxB.moveTo(p.x,p.y):ctxB.lineTo(p.x,p.y));
    ctxB.stroke();
    pts.forEach(p=>{ctxB.beginPath();ctxB.arc(p.x,p.y,3,0,Math.PI*2);ctxB.fillStyle=cat.c;ctxB.fill();});
    // Limit line (dashed)
    if(limit){
      const ly=toYb(limit);
      ctxB.save(); ctxB.setLineDash([3,3]); ctxB.strokeStyle=cat.c+'66'; ctxB.lineWidth=1;
      ctxB.beginPath(); ctxB.moveTo(pLb,ly); ctxB.lineTo(Wb-pRb,ly); ctxB.stroke(); ctxB.restore();
    }
    return{cat,limit,pts};
  });

  // X labels
  ctxB.fillStyle=CLR.mu; ctxB.font='9px sans-serif'; ctxB.textAlign='center';
  months.forEach((m,i)=>{ if(nb<=12||i%Math.ceil(nb/8)===0) ctxB.fillText(MO_NAMES[m.mo-1].slice(0,3),toXb(i),Hb-6); });

  // Legend B
  const legB=document.getElementById('bg-chart-legend-b');
  if(legB) legB.innerHTML=flexItems.slice(0,8).map(({cat})=>`<span style="display:flex;align-items:center;gap:var(--sp-1);color:var(--mu)"><span style="width:10px;height:2px;border-radius:var(--r-1);background:${cat.c};display:inline-block"></span><span style="color:${cat.c}">${cat.l}</span></span>`).join('');

  // Tooltip for chart B
  cvB.onclick=(e)=>{
    const rect=cvB.getBoundingClientRect();
    const cx=e.clientX-rect.left;
    // Find closest month
    let bestI=0,bestD=9999;
    months.forEach((_,i)=>{const d=Math.abs(cx-toXb(i));if(d<bestD){bestD=d;bestI=i;}});
    if(bestD>stepB/2+12) return;
    const tip=document.getElementById('bg-chart-tooltip');
    if(!tip) return;
    tip.style.display='block';
    const lbl=mdata[bestI]?.label||months[bestI].mo+'/'+months[bestI].yr;
    tip.innerHTML=`<div style="font-weight:700;margin-bottom:var(--sp-1);color:var(--txt)">${lbl} — Flex</div>`+
      lineHitmapB.map(({cat,limit,pts})=>{
        const v=pts[bestI]?.v||0;
        const over=limit&&v>limit?` <span style="color:var(--red)">+${fabs(v-limit)}</span>`:'';
        return `<div style="display:flex;justify-content:space-between;gap:var(--sp-3);color:${cat.c}"><span>${cat.l}</span><span>${fabs(v)}${over}</span></div>`;
      }).join('');
    const left=toXb(bestI)+cvB.offsetLeft+8;
    tip.style.left=(left+160>cvB.offsetWidth?toXb(bestI)+cvB.offsetLeft-168:left)+'px';
    tip.style.top='10px';
  };
}

function ensureBudgetMonths(){
  // Populate bg-mon / bg-yr from TX if empty (decoupled from Transactions tab visit)
  const bgMon=document.getElementById('bg-mon');
  if(bgMon && bgMon.options.length===0){
    const months=[...new Set(TX.map(t=>mKey(eDate(t))).filter(Boolean))].sort().reverse();
    bgMon.innerHTML=months.map(m=>`<option value="${m}">${m}</option>`).join('');
    if(months.length) bgMon.value=months[0];
  }
  const bgYr=document.getElementById('bg-yr');
  if(bgYr && bgYr.options.length===0){
    const years=[...new Set(TX.map(t=>eDate(t)?.getFullYear()).filter(Boolean))].sort().reverse();
    bgYr.innerHTML=years.map(y=>`<option value="${y}">${y}</option>`).join('');
    if(years.length) bgYr.value=years[0];
  }
}
function renderBudget(){
  try{ _renderBudgetCore(); }
  catch(e){
    console.error('renderBudget',e);
    const g=document.getElementById('bg-flex-grid');
    const cg=document.getElementById('bg-grid');
    const target=g||cg;
    if(target){ target.style.display='block';
      target.innerHTML='<div style="color:var(--red);font-size:var(--fs-md);padding:var(--sp-5);text-align:center;line-height:1.7">⚠ Chyba pri vykreslení Budgetu:<br><b>'+(e&&e.message||e)+'</b><br><span style="color:var(--mu);font-size:var(--fs-xs)">transakcií: '+(typeof TX!=="undefined"?TX.length:"?")+'</span></div>';
    }
  }
}
function bgMonStep(dir){ // dir=-1 predchádzajúci, +1 nasledujúci mesiac
  const s=document.getElementById('bg-mon'); if(!s||!s.value) return;
  let [y,m]=s.value.split('-').map(Number);
  m+=dir; if(m<1){m=12;y--;} if(m>12){m=1;y++;}
  const key=y+'-'+String(m).padStart(2,'0');
  if(!Array.from(s.options).some(o=>o.value===key)){ // mesiac bez transakcií — pridaj ho (zoradene zostupne)
    const opt=document.createElement('option'); opt.value=key; opt.textContent=key;
    const after=Array.from(s.options).find(o=>o.value<key);
    if(after) s.insertBefore(opt, after); else s.appendChild(opt);
  }
  s.value=key; renderBudget();
}
function _renderBudgetCore(){
  ensureBudgetMonths();
  // Flex vs Classic mode
  const flexGrid=document.getElementById('bg-flex-grid');
  const classGrid=document.getElementById('bg-grid');
  const flexSummary=document.getElementById('bg-flex-summary');
  const bgViewSel=document.getElementById('bg-view');
  const fvToggle=document.getElementById('bg-flex-view-toggle');
  if(bgMode==='flex'){
    if(flexGrid) flexGrid.style.display='block';
    if(classGrid) classGrid.style.display='none';
    if(flexSummary) flexSummary.style.display='block';
    if(bgViewSel) bgViewSel.style.display='none';
    if(fvToggle) fvToggle.style.display='';
    const nav=document.getElementById('bg-mon-nav'); if(nav) nav.style.display='inline-flex';
  } else {
    if(flexGrid) flexGrid.style.display='none';
    if(classGrid) classGrid.style.display='grid';
    if(flexSummary) flexSummary.style.display='none';
    if(bgViewSel) bgViewSel.style.display='';
    if(fvToggle) fvToggle.style.display='none';
  }
  if(bgMode==='flex'){
    try{ renderFlexBudget(); }
    catch(e){
      console.error('renderFlexBudget',e);
      const g=document.getElementById('bg-flex-grid');
      if(g) g.innerHTML='<div style="color:var(--red);font-size:var(--fs-sm);padding:var(--sp-5);text-align:center">Chyba pri vykreslení Flex budgetu: '+esc(String(e.message||e))+'</div>';
    }
    return;
  }

  const view=document.getElementById('bg-view')?.value||'monthly';
  const bgMon=document.getElementById('bg-mon');
  const bgYr=document.getElementById('bg-yr');
  const bgMonNav=document.getElementById('bg-mon-nav');
  if(bgMonNav) bgMonNav.style.display=view==='monthly'?'inline-flex':'none';
  if(bgYr)  bgYr.style.display=view==='yearly'?'':'none';
  const catd=getCatD().filter(c=>c.id!=='sporenie');
  let txs,periodLabel;
  const now=new Date();

  if(view==='yearly'){
    const yr=parseInt(bgYr?.value)||now.getFullYear();
    txs=anTx({year:yr}).filter(t=>t.amount<0);
    periodLabel=String(yr);
  } else {
    const mon=bgMon?.value; if(!mon)return;
    const [yr,mo]=mon.split('-').map(Number);
    txs=anTx({year:yr,month:mo-1}).filter(t=>t.amount<0);
    periodLabel=mon;
  }
  // B10: splity rozpočítané per kategória (getTxCatAmounts), nie celá suma do t.category
  const bc={}; txs.forEach(t=>{ getTxCatAmounts(t).forEach(p=>{ const v=Math.abs(p.amount||0); if(v>0){ const k=p.category||'__none'; bc[k]=(bc[k]||0)+v; } }); });
  const limitType=view==='yearly'?'yearly':'monthly';
  const isCurrentMonth=view==='monthly'&&bgMon?.value===mKey(now);

  document.getElementById('bg-grid').innerHTML=catd.map(cat=>{
    const sp=bc[cat.id]||0;
    const bg=getLimitForCat(cat.id,limitType);
    const rawPct=bg?(sp/bg*100):0;
    const pct=Math.min(100,rawPct);
    const over=rawPct>100;
    const ringCol=rawPct>=100?'#e05c5c':rawPct>=80?'#f0a040':rawPct>=50?cat.c:'#2d4a63';
    const r=52,stroke=10,circ=2*Math.PI*r;
    const dash=circ*(pct/100);

    // Analytics — pass selected month so YoY/sparkline is relative to it
    const an=view==='monthly'?getBudgetAnalytics(cat.id, bgMon?.value):null;

    // Trend arrow
    let trendEl='';
    if(an&&an.trend!==null){
      const up=an.trend>0;
      const col=up?'#e05c5c':'#5bc17c';
      trendEl=`<span style="color:${col};font-size:var(--fs-sm)">${up?'↑':'↓'} ${Math.abs(an.trend).toFixed(0)}%</span>`;
    }

    // Sparkline (6-month mini chart ending at selected month)
    const spark=an?sparklineSVG(an.monthlySpend,cat.c):'';

    // Prediction — only for actual current month, no "remaining days"
    let predEl='';
    if(an&&an.isActualCurrentMonth&&an.dayOfMonth>2&&an.predicted>0){
      const predPct=bg?(an.predicted/bg*100):0;
      const predCol=predPct>=100?'#e05c5c':predPct>=80?'#f0a040':'#7a9ab5';
      predEl=`<div style="font-size:var(--fs-xs);color:${predCol};margin-top:calc(var(--sp-1)/2)" title="Predikcia do konca mesiaca (4M priem.)">📈 ~${fabs(an.predicted)}${bg?` (${predPct.toFixed(0)}% limitu)`:''}</div>`;
    }

    // YoY — simple format: 💚 Ušetril X € YoY
    let yoyEl='';
    if(an&&an.yoyDiff!==null&&an.lastYearSpend>0){
      const saved=an.yoyDiff>=0;
      yoyEl=`<div style="font-size:var(--fs-xs);color:${saved?'#5bc17c':'#e05c5c'};margin-top:calc(var(--sp-1)/2)" title="vs rovnaký mesiac minulého roka (${an.lastYearMon}): ${fabs(an.lastYearSpend)}">
        ${saved?'💚':'📉'} ${saved?'Ušetril':'+výdaj'} ${fabs(Math.abs(an.yoyDiff))} YoY
      </div>`;
    }

    // Yearly progress bar (if yearly limit set)
    let yearlyEl='';
    if(view==='monthly'&&an){
      const yl=an.yearlyLimit;
      if(yl>0){
        const yPct=Math.min(100,(an.yearlySpend/yl*100));
        const yCol=yPct>=100?'#e05c5c':yPct>=75?'#f0a040':cat.c;
        yearlyEl=`<div style="margin-top:var(--sp-2)">
          <div style="font-size:var(--fs-xs);color:var(--mu);margin-bottom:var(--sp-1)">Ročný: ${fabs(an.yearlySpend)} / ${fabs(yl)} (${yPct.toFixed(0)}%)</div>
          <div style="height:3px;background:#1c2733;border-radius:var(--r-1)">
            <div style="height:100%;width:${yPct}%;background:${yCol};border-radius:var(--r-1);transition:width .5s"></div>
          </div>
        </div>`;
      }
    }

    const svgRing=`<svg class="bg-ring" width="124" height="124" viewBox="0 0 124 124">
      <circle cx="62" cy="62" r="${r}" fill="none" stroke="${document.body.classList.contains('light')?'#dce3ea':'#1c2733'}" stroke-width="${stroke}"/>
      <circle cx="62" cy="62" r="${r}" fill="none" stroke="${ringCol}" stroke-width="${stroke}"
        stroke-dasharray="${over?circ:dash} ${over?0:circ-dash}"
        stroke-dashoffset="${circ/4}" stroke-linecap="round"
        style="transition:stroke-dasharray .6s"/>
      ${over?`<circle cx="62" cy="62" r="${r}" fill="none" stroke="${ringCol}33" stroke-width="${stroke}" stroke-dasharray="${circ}" stroke-dashoffset="${circ/4}"/>`:''}
      <text x="62" y="55" text-anchor="middle" font-family="Syne,sans-serif" font-weight="700" font-size="12" fill="${over?'#e05c5c':document.body.classList.contains('light')?'#1a2a38':'#cdd9e5'}">${fabs(sp)}</text>
      <text x="62" y="67" text-anchor="middle" font-family="DM Mono,monospace" font-size="8" fill="${document.body.classList.contains('light')?'#6b8299':'#7a9ab5'}">${bg?fabs(bg)+' limit':'bez limitu'}</text>
      <text x="62" y="80" text-anchor="middle" font-family="DM Mono,monospace" font-size="10" fill="${ringCol}" font-weight="700">${bg?(over?'⚠ +'+((rawPct-100).toFixed(0))+'%':pct.toFixed(0)+'%'):'—'}</text>
    </svg>`;

    return`<div class="bg-c" onclick="openBudgetDrill('${cat.id}','${cat.l}','${periodLabel}',${view==='yearly'?1:0})">
      ${svgRing}
      ${spark}
      <div style="font-family:var(--H);font-size:var(--fs-sm);color:${cat.c};margin-top:var(--sp-2);margin-bottom:var(--sp-1)">■ ${cat.l}</div>
      <div style="display:flex;gap:var(--sp-2);justify-content:center;align-items:center;flex-wrap:wrap;min-height:16px">
        ${trendEl}
      </div>
      ${predEl}${yoyEl}${yearlyEl}
    </div>`;
  }).join('');
}


let _drillCatId=null, _drillIsYearly=false;

function openBudgetDrill(catId,catLabel,period,isYearly){
  _drillCatId=catId; _drillIsYearly=!!isYearly;
  let txs;
  const _bdrCatIds=new Set([catId,...getSubcatIds(catId)]);
  if(isYearly){
    const yr=parseInt(period);
    txs=anTx({year:yr}).filter(t=>t.amount<0&&getTxCatAmounts(t).some(p=>_bdrCatIds.has(p.category)&&Math.abs(p.amount)>0));
  } else {
    const [yr,mo]=period.split('-').map(Number);
    txs=anTx({year:yr,month:mo-1}).filter(t=>t.amount<0&&getTxCatAmounts(t).some(p=>_bdrCatIds.has(p.category)&&Math.abs(p.amount)>0));
  }
  txs=txs.sort((a,b)=>eDate(b)-eDate(a));
  // B10: pri splitoch rátaj len podiel patriaci tejto kategórii
  const _bdrShare=t=>Math.abs(getTxCatAmounts(t).filter(p=>_bdrCatIds.has(p.category)).reduce((s,p)=>s+p.amount,0));
  const total=txs.reduce((s,t)=>s+_bdrShare(t),0);
  const cat=getCAT()[catId]||{c:'var(--acc)',l:catLabel};
  document.getElementById('bdr-title').innerHTML=`<span style="color:${cat.c}">■</span> ${catLabel} — ${period}`;

  // Populate limit editor
  const limitType=isYearly?'yearly':'monthly';
  const existingLimit=budgetLimits.find(l=>l.catId===catId&&l.type===limitType);
  const ltSel=document.getElementById('bdr-limit-type');
  const ltVal=document.getElementById('bdr-limit-val');
  const ltInfo=document.getElementById('bdr-limit-info');
  const ltFlex=document.getElementById('bdr-flex-type');
  if(ltSel) ltSel.value=limitType;
  if(ltFlex) ltFlex.value=existingLimit?.flexType||'flexible';
  if(ltVal) ltVal.value=existingLimit?.amount||'';
  // Rollover (4b)
  const ltRoll=document.getElementById('bdr-rollover');
  const ltRollStart=document.getElementById('bdr-rollover-start');
  const ltRollWrap=document.getElementById('bdr-rollover-start-wrap');
  const ltRollRow=document.getElementById('bdr-rollover-row');
  if(ltRoll) ltRoll.checked=!!existingLimit?.rollover;
  if(ltRollStart) ltRollStart.value=existingLimit?.rolloverStart||(period&&period.includes('-')?period:''); // default = zobrazený mesiac (od zapnutia)
  const ltRollEnd=document.getElementById('bdr-rollover-end');
  if(ltRollEnd) ltRollEnd.value=existingLimit?.rolloverEnd||'';
  if(ltRollWrap) ltRollWrap.style.display=existingLimit?.rollover?'inline-flex':'none';
  // v155: presun prebytku do cieľa/kategórie priamo z detailu rozpočtu (vedľa rolloveru)
  const _mvRow=document.getElementById('bdr-move-row'), _mvBtn=document.getElementById('bdr-move-btn');
  if(_mvRow&&_mvBtn){
    const _avail=!isYearly?_catAvailForMove(catId, period):null;
    if(_avail!==null&&_avail>0.005){
      _mvRow.style.display='';
      _mvBtn.textContent='🎯 Presunúť prebytok ('+fabs(_avail)+') do cieľa / inej kategórie';
      _mvBtn.onclick=function(){ cm('m-budget-drill'); openMoveMoney(catId, Math.round(_avail*100)/100); };
    } else _mvRow.style.display='none';
  }
  if(ltRollRow) ltRollRow.style.display=limitType==='monthly'?'flex':'none'; // rollover len pre mesačné/flexible
  if(ltInfo){
    if(existingLimit) ltInfo.textContent=existingLimit.amount?`Aktuálny limit: ${fabs(existingLimit.amount)} (${limitType==='monthly'?'mesačný':'ročný'})`:'Kategória sledovaná (bez limitu)';
    else ltInfo.textContent='Žiadna sekcia — vyber sekciu a ulož';
  }

  document.getElementById('bdr-stats').innerHTML=`
    <div class="sc r" style="margin:0"><div class="sc-l">Výdavky</div><div class="sc-v neg">${fabs(total)}</div></div>
    <div class="sc y" style="margin:0"><div class="sc-l">Počet txn</div><div class="sc-v y">${txs.length}</div></div>
    <div class="sc b" style="margin:0"><div class="sc-l">Priemer/txn</div><div class="sc-v b">${txs.length?fabs(total/txs.length):'—'}</div></div>`;
  document.getElementById('bdr-body').innerHTML=txs.map(tx=>`<tr style="cursor:pointer" onclick="cm('m-budget-drill');openDet('${tx.id}')">
    <td class="td">${fd(tx.dateOverride||tx.date)}</td>
    <td class="tm">${esc(tx.merchantOverride||tx.merchant||'—')}</td>
    <td class="ts">${esc(tx.description||tx.info||tx.place||'—')}</td>
    <td class="ta neg">${tx.amount.toFixed(2).replace('.',',')} €</td>
  </tr>`).join('');
  document.getElementById('m-budget-drill').classList.add('on');
}

function saveDrillLimit(){
  if(!_drillCatId)return;
  const type=document.getElementById('bdr-limit-type')?.value||'monthly';
  const flexType=document.getElementById('bdr-flex-type')?.value||'flexible';
  const rawVal=document.getElementById('bdr-limit-val')?.value;
  const amount=rawVal===''||rawVal===null?null:parseFloat(rawVal)||0;
  // Rollover len pre mesačné flexible
  const rollover=type==='monthly'&&flexType==='flexible'&&!!document.getElementById('bdr-rollover')?.checked;
  const rolloverStart=rollover?(document.getElementById('bdr-rollover-start')?.value||null):null;
  const rolloverEnd=rollover?(document.getElementById('bdr-rollover-end')?.value||null):null;
  const existing=budgetLimits.findIndex(l=>l.catId===_drillCatId&&l.type===type);
  if(existing>=0){budgetLimits[existing].amount=amount;budgetLimits[existing].flexType=flexType;budgetLimits[existing].rollover=rollover;budgetLimits[existing].rolloverStart=rolloverStart;budgetLimits[existing].rolloverEnd=rolloverEnd;}
  else budgetLimits.push({id:'bl_'+Math.random().toString(36).slice(2),catId:_drillCatId,type,amount,flexType,rollover,rolloverStart,rolloverEnd});
  const ltInfo=document.getElementById('bdr-limit-info');
  if(ltInfo) ltInfo.textContent=amount?`✓ Uložené: ${fabs(amount)} (${type==='monthly'?'mesačný':'ročný'})${rollover?' · ↻ rollover':''}`:'✓ Kategória zaradená (bez limitu)';
  saveD(); renderBudget();
}

function saveFlexLimitInline(catId, type, flexType, val){
  const amount=val===''||val===null?null:parseFloat(val)||0;
  const existing=budgetLimits.findIndex(l=>l.catId===catId&&l.type===type);
  if(existing>=0){budgetLimits[existing].amount=amount;budgetLimits[existing].flexType=flexType;}
  else budgetLimits.push({id:'bl_'+Math.random().toString(36).slice(2),catId,type,amount,flexType});
  saveD(); renderBudget();
}

// ── Moving money between categories (4b) ──
function openMoveMoney(prefillFrom, prefillAmount){
  const bgMon=document.getElementById('bg-mon')?.value;
  if(!bgMon){ alert('Najprv vyber mesiac.'); return; }
  const cats=budgetLimits.filter(l=>l.type==='monthly'&&l.flexType!=='irregular').map(l=>getCAT()[l.catId]).filter(Boolean);
  if(cats.length<1){ alert('Na presun potrebuješ aspoň jednu kategóriu s mesačným limitom.'); return; }
  const hasGoals=(goals||[]).length>0;
  if(cats.length<2&&!hasGoals){ alert('Na presun potrebuješ aspoň 2 kategórie — alebo kategóriu a cieľ.'); return; }
  const catOpts=cats.map(c=>`<option value="${escA(c.id)}">${esc(c.l)}</option>`).join('');
  const goalOpts=(goals||[]).map(g=>`<option value="goal:${escA(g.id)}">🎯 ${esc(g.name)}</option>`).join('');
  const fromS=document.getElementById('mv-from'), toS=document.getElementById('mv-to');
  fromS.innerHTML=catOpts; // z = len kategórie
  toS.innerHTML=catOpts+(goalOpts?`<optgroup label="Ciele">${goalOpts}</optgroup>`:''); // do = kategórie + ciele
  if(toS.options.length>1) toS.selectedIndex=1;
  if(prefillFrom){ // rýchly presun prebytku kategórie do cieľa
    fromS.value=prefillFrom;
    const goalOpt=Array.from(toS.options).find(o=>o.value.indexOf('goal:')===0);
    if(goalOpt) toS.value=goalOpt.value;
  }
  document.getElementById('mv-month-info').textContent='Mesiac '+bgMon+' — presun upraví dostupný rozpočet kategórie (a ak je cieľom cieľ, pripíše doň) len v tomto mesiaci.';
  document.getElementById('mv-amount').value=(prefillAmount&&prefillAmount>0)?prefillAmount.toFixed(2):'';
  fromS.onchange=_mvUpdateAvail; _mvUpdateAvail();
  _renderMoveList(bgMon);
  document.getElementById('m-move-money').classList.add('on');
}
function _mvToLabel(to){
  const CAT=getCAT();
  if(typeof to==='string'&&to.indexOf('goal:')===0){ const g=(goals||[]).find(x=>x.id===to.slice(5)); return '🎯 '+esc(g?.name||'cieľ'); }
  return esc(CAT[to]?.l||to);
}
function _renderMoveList(bgMon){
  const list=document.getElementById('mv-list'); if(!list) return;
  const moves=(budgetMoves||[]).filter(m=>m.month===bgMon);
  if(!moves.length){ list.innerHTML='<div style="font-size:10px;color:var(--mu);text-align:center;padding:10px">Žiadne presuny v tomto mesiaci</div>'; return; }
  const CAT=getCAT();
  list.innerHTML='<div style="font-size:10px;color:var(--mu);margin:12px 0 4px;text-transform:uppercase;letter-spacing:1px">Presuny tento mesiac</div>'+
    moves.map(m=>`<div style="display:flex;align-items:center;gap:8px;padding:6px 0;font-size:11px;border-top:1px solid var(--bd)">
      <span style="flex:1;min-width:0">${esc(CAT[m.from]?.l||m.from)} <span style="color:var(--acc2)">→</span> ${_mvToLabel(m.to)}</span>
      <span style="font-family:var(--M);font-weight:600;flex-shrink:0">${fabs(m.amount)}</span>
      <button class="btn danger" onclick="deleteMoveMoney('${escA(m.id)}')" style="padding:2px 8px;font-size:10px;flex-shrink:0">✕</button>
    </div>`).join('');
}
// Dostupný prebytok kategórie v mesiaci = limit + rollover + presuny dnu − presuny von − minuté
function _catAvailForMove(catId, mon){
  const l=(budgetLimits||[]).find(x=>x.catId===catId && x.type==='monthly');
  if(!l) return null; // bez mesačného limitu prebytok nedefinovaný
  const [yr,mo]=mon.split('-').map(Number); if(!yr||!mo) return null;
  const txs=anTx({year:yr, month:mo-1}).filter(t=>t.amount<0);
  const bc={}; txs.forEach(t=>{ getTxCatAmounts(t).forEach(p=>{ const v=Math.abs(p.amount||0); if(v>0){ const k=p.category||'__none'; bc[k]=(bc[k]||0)+v; } }); });
  const spent=(bc[catId]||0)+getSubcatIds(catId).reduce((s,sid)=>s+(bc[sid]||0),0);
  const mv=_movesForCat(catId, mon);
  const carry=l.rollover?_rolloverCarry(l, yr, mo):0;
  return Math.round((l.amount + carry + mv.in - mv.out - spent)*100)/100;
}
function _mvUpdateAvail(){
  const el=document.getElementById('mv-avail'); if(!el) return;
  const bgMon=document.getElementById('bg-mon')?.value, from=document.getElementById('mv-from')?.value;
  if(!bgMon||!from){ el.textContent=''; return; }
  const avail=_catAvailForMove(from, bgMon);
  if(avail===null){ el.innerHTML='<span style="color:var(--mu)">Kategória nemá mesačný limit — prebytok sa nedá určiť.</span>'; return; }
  el.innerHTML='Dostupný prebytok: <b style="font-family:var(--M);color:'+(avail>0.005?'var(--grn)':'var(--red)')+'">'+(avail>=0?'':'−')+fabs(avail)+'</b>'+(avail<=0.005?' — nie je čo presúvať':'');
}
function saveMoveMoney(){
  const bgMon=document.getElementById('bg-mon')?.value; if(!bgMon) return;
  const from=document.getElementById('mv-from').value;
  const to=document.getElementById('mv-to').value;
  const amount=parseFloat(document.getElementById('mv-amount').value)||0;
  if(!from||!to){ alert('Vyber zdroj aj cieľ presunu.'); return; }
  if(from===to){ alert('Vyber dve rôzne destinácie.'); return; }
  if(amount<=0){ alert('Zadaj kladnú sumu.'); return; }
  const avail=_catAvailForMove(from, bgMon);
  if(avail!==null && amount>avail+0.005){
    alert('V kategórii ostáva len '+(avail>0?fabs(avail):'0 €')+' — nedá sa presunúť viac, než reálne zostalo.');
    return;
  }
  budgetMoves.push({id:'mv_'+Math.random().toString(36).slice(2),from,to,amount,month:bgMon});
  saveD(); _renderMoveList(bgMon); document.getElementById('mv-amount').value=''; renderBudget(); if(typeof renderGoals==='function') renderGoals();
}
function deleteMoveMoney(id){
  budgetMoves=(budgetMoves||[]).filter(m=>m.id!==id);
  const bgMon=document.getElementById('bg-mon')?.value;
  saveD(); _renderMoveList(bgMon); renderBudget(); if(typeof renderGoals==='function') renderGoals();
}

function removeDrillLimit(){
  if(!_drillCatId)return;
  const type=document.getElementById('bdr-limit-type')?.value||'monthly';
  budgetLimits=budgetLimits.filter(l=>!(l.catId===_drillCatId&&l.type===type));
  const ltVal=document.getElementById('bdr-limit-val');
  const ltInfo=document.getElementById('bdr-limit-info');
  if(ltVal) ltVal.value='';
  if(ltInfo) ltInfo.textContent='Limit zmazaný';
  saveD(); renderBudget();
}

