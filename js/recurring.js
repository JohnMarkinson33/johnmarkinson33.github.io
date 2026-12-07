// ===================== RECURRING DEFS =====================

let _editingRecurId=null;

function isSplatka(t){return !!(t.isSplatka);}

function recMonthlyEq(rec){
  if(rec.frequency==='monthly') return rec.amount;
  if(rec.frequency==='quarterly') return rec.amount/3;
  if(rec.frequency==='yearly') return rec.amount/12;
  if(rec.frequency==='weekly') return rec.amount*4.333;
  return rec.amount;
}

// v176: JEDINÝ zdroj „ktoré transakcie patria definícii v mesiaci" (mo = 1–12).
// Používa ho Rozpočet, stránka Pravidelné platby, nadchádzajúce platby, projekcia aj grafy Rozpočtu.
// Ručné zásahy žijú v recurMarks pod kľúčom _rmK(rec.id,yr,mo):
//   blocks = „žiadna platba" · pins/incl = ručne priradené · excl = ručne odobrané z automatiky.
function _recurCands(rec,yr,mo,wide){
  // jedna platba: ±10 dní okolo mesiaca (platba môže prísť skôr/neskôr); týždenná: presne kalendárny mesiac
  const from=wide?new Date(yr,mo-1,-9):new Date(yr,mo-1,1), to=wide?new Date(yr,mo,10,23,59,59):new Date(yr,mo,0,23,59,59);
  const kw=(rec.keyword||rec.name||'').toLowerCase();
  return TX.filter(t=>{
    if(t.excluded||isCCRepayment(t)) return false;
    if(rec.isIncome?!(t.amount>0):!(t.amount<0)) return false; // v176: aj príjmové definície
    const d=eDate(t); if(!d||d<from||d>to) return false;
    const mer=(t.merchantOverride||t.merchant||t.description||t.info||'').toLowerCase();
    if(!mer.includes(kw)) return false;
    if(rec.amount>0&&Math.abs(Math.abs(t.amount)-rec.amount)/rec.amount>0.30) return false;
    return true;
  });
}
function recurMonthTx(rec,yr,mo){
  const k=_rmK(rec.id,yr,mo), weekly=rec.frequency==='weekly', inPay=isPaymentMonth(rec,yr,mo);
  const blocked=!!recurMarks.blocks[k];
  const manual=[recurMarks.pins[k],...(recurMarks.incl[k]||[])].filter(Boolean)
    .map(id=>TX.find(t=>t.id===id)).filter(Boolean);
  const excl=new Set(recurMarks.excl[k]||[]);
  let txs=[];
  if(!blocked){
    let auto=[];
    // jedna platba: ručné priradenie nahrádza automatiku; týždenná: ručné sa pridáva k automatike
    if(inPay&&(weekly||!manual.length)){
      auto=_recurCands(rec,yr,mo,!weekly).filter(t=>!excl.has(t.id));
      if(!weekly){
        const exp=new Date(yr,mo-1,rec.dayOfMonth||15).getTime(); // najbližšia k očakávanému dňu
        auto=auto.sort((a,b)=>Math.abs(eDate(a)-exp)-Math.abs(eDate(b)-exp)).slice(0,1);
      }
    }
    txs=[...manual,...auto.filter(t=>!manual.some(m=>m.id===t.id))].sort((a,b)=>eDate(a)-eDate(b));
  }
  const expected=weekly?Math.round(new Date(yr,mo,0).getDate()/7):1;
  return {txs, sum:txs.reduce((a,t)=>a+Math.abs(t.amount),0), blocked, inPay, expected,
    paid:inPay&&!blocked&&txs.length>=expected, manual:new Set(manual.map(t=>t.id)),
    touched:!!(blocked||manual.length||excl.size)};
}
// ── Jeden panel „Upraviť mesiac" (nahrádza 4 staré zásahy) ──
let _rmRecId=null, _rmYr=null, _rmMo=null;
function recurEditMonth(recId,yr,mo){
  _rmRecId=recId; _rmYr=yr; _rmMo=mo;
  const rec=recurDefs.find(r=>r.id===recId); if(!rec) return;
  const weekly=rec.frequency==='weekly', m=recurMonthTx(rec,yr,mo), on=new Set(m.txs.map(t=>t.id));
  const from=new Date(yr,mo-1,-9), to=new Date(yr,mo,10,23,59,59);
  const cands=TX.filter(t=>{const d=eDate(t); return d&&d>=from&&d<=to&&!isCCRepayment(t)&&(rec.isIncome?t.amount>0:t.amount<0);})
    .sort((a,b)=>((on.has(a.id)?0:1)-(on.has(b.id)?0:1))||(eDate(b)-eDate(a)));
  document.getElementById('rm-title').textContent=rec.name+' · '+MO_NAMES[mo-1]+' '+yr;
  document.getElementById('rm-hint').innerHTML=(m.blocked?'<b>Označené „žiadna platba".</b> Výber transakcie to zruší. ':'')
    +(weekly?'Zaškrtni všetky platby tohto mesiaca.':'Vyber platbu tohto mesiaca — jedna nahradí druhú.')
    +(m.touched?' Mesiac je upravený ručne.':' Teraz rozhoduje automatika.');
  document.getElementById('rm-list').innerHTML=cands.length?cands.map(t=>{
    const sel=on.has(t.id), how=sel?(m.manual.has(t.id)?'ručne':'automaticky'):'';
    return `<div class="rm-row" onclick="recurToggleMonthTx('${escA(t.id)}')" style="display:flex;justify-content:space-between;align-items:baseline;gap:var(--sp-3);cursor:pointer;font-size:var(--fs-md);border-bottom:1px solid var(--bd-soft);padding:var(--sp-2) var(--sp-3)${sel?';background:color-mix(in srgb,var(--acc) 10%,transparent)':''}">
      <span>${sel?'☑':'☐'} <span style="font-family:var(--M)">${fd(eDate(t))}</span> ${esc(eMerchant(t))}${how?` <span style="color:var(--mu);font-size:var(--fs-xs)">${how}</span>`:''}</span>
      <span style="font-family:var(--M);white-space:nowrap">${fabs(t.amount)}</span></div>`;}).join('')
    :'<div style="padding:var(--sp-5);text-align:center;color:var(--mu)">V tomto mesiaci (±10 dní) nie sú vhodné transakcie.</div>';
  document.getElementById('m-recur-match').classList.add('on');
}
function recurToggleMonthTx(txId){
  const rec=recurDefs.find(r=>r.id===_rmRecId); if(!rec) return;
  const k=_rmK(rec.id,_rmYr,_rmMo), m=recurMonthTx(rec,_rmYr,_rmMo), isOn=m.txs.some(t=>t.id===txId);
  const incl=new Set(recurMarks.incl[k]||[]), excl=new Set(recurMarks.excl[k]||[]);
  delete recurMarks.blocks[k];
  if(rec.frequency==='weekly'){
    if(isOn){ incl.delete(txId); if(recurMarks.pins[k]===txId) delete recurMarks.pins[k]; if(!m.manual.has(txId)) excl.add(txId); }
    else { excl.delete(txId); incl.add(txId); }
  } else if(isOn){ // odobrať jedinú platbu
    if(m.manual.has(txId)){ delete recurMarks.pins[k]; incl.delete(txId); } else excl.add(txId);
  } else { recurMarks.pins[k]=txId; incl.clear(); excl.delete(txId); }
  if(incl.size) recurMarks.incl[k]=[...incl]; else delete recurMarks.incl[k];
  if(excl.size) recurMarks.excl[k]=[...excl]; else delete recurMarks.excl[k];
  saveD(); recurEditMonth(rec.id,_rmYr,_rmMo); _recurRerender();
}
function recurMonthNone(){ // „žiadna platba" — zruší aj ručné výbery
  const k=_rmK(_rmRecId,_rmYr,_rmMo);
  delete recurMarks.pins[k]; delete recurMarks.incl[k]; delete recurMarks.excl[k]; recurMarks.blocks[k]=1;
  saveD(); cm('m-recur-match'); _recurRerender();
}
function recurMonthAuto(){ // vrátiť mesiac automatike
  const k=_rmK(_rmRecId,_rmYr,_rmMo);
  delete recurMarks.pins[k]; delete recurMarks.incl[k]; delete recurMarks.excl[k]; delete recurMarks.blocks[k];
  saveD(); recurEditMonth(_rmRecId,_rmYr,_rmMo); _recurRerender();
}
function _recurRerender(){ try{ renderRecurring(); }catch(e){} try{ renderBudget(); }catch(e){} }

// Vytvor pravidelnú platbu predvyplnenú z aktuálnej transakcie (z detailu) — bez preťaženia detailu
function markRecurringFromTx(){
  const tx=TX.find(t=>t.id===detId); if(!tx){alert('Transakcia sa nenašla');return;}
  cm('m-det');
  openRecurEdit(null);                 // otvor plný recur-edit modal s defaultmi
  const name=tx.merchantOverride||tx.merchant||tx.description||tx.info||'';
  const set=(id,v)=>{const el=document.getElementById(id); if(el!=null&&v!=null) el.value=v;};
  set('re-name', name);
  set('re-kw', (name||'').toLowerCase().slice(0,40));
  set('re-amt', Math.abs(tx.amount).toFixed(2));
  const dir=document.getElementById('re-dir'); if(dir) dir.value=tx.amount>=0?'income':'expense';
  const d=eDate(tx); if(d) set('re-day', String(d.getDate()));
  const catSel=document.getElementById('re-cat'); if(catSel && tx.category){ catSel.value=tx.category; }
  setTimeout(()=>{const n=document.getElementById('re-name'); if(n){n.focus();n.select();}},120);
}

function openRecurEdit(id){
  _editingRecurId=id;
  const r=id?recurDefs.find(r=>r.id===id):null;
  document.getElementById('re-title').textContent=r?'Upraviť platbu':'Nová pravidelná platba';
  document.getElementById('re-name').value=r?.name||'';
  document.getElementById('re-kw').value=r?.keyword||'';
  document.getElementById('re-amt').value=r?.amount||'';
  document.getElementById('re-freq').value=r?.frequency||'monthly';
  const dirEl=document.getElementById('re-dir'); if(dirEl) dirEl.value=r?.isIncome?'income':'expense';
  document.getElementById('re-day').value=r?.dayOfMonth||'';
  document.getElementById('re-note').value=r?.note||'';
  const catSel=document.getElementById('re-cat');
  catSel.innerHTML='<option value="">— bez kategórie</option>'+getCatD().map(c=>`<option value="${c.id}"${r?.category===c.id?' selected':''}>${c.l}</option>`).join('');
  const freqEl2=document.getElementById('re-freq');
  const refWrap=document.getElementById('re-refmonth-wrap');
  const refSel=document.getElementById('re-refmonth');
  const updateRefVis=()=>{if(refWrap) refWrap.style.display=['quarterly','yearly'].includes(freqEl2?.value)?'block':'none';const lbl=document.getElementById('re-amt-lbl');if(lbl){const fl=freqEl2?.value;lbl.textContent=fl==='quarterly'?'Suma za kvartál (€)':fl==='yearly'?'Suma za rok (€)':fl==='weekly'?'Suma za týždeň (€)':'Suma za mesiac (€)';}};
  if(freqEl2) freqEl2.addEventListener('change',updateRefVis);
  updateRefVis();
  if(refSel) refSel.value=r?.refMonth!==undefined?String(r.refMonth):'';
  document.getElementById('re-start').value=r?.startMonth||'';
  document.getElementById('re-end').value=r?.endMonth||'';
  document.getElementById('m-recur-edit').classList.add('on');
  setTimeout(()=>document.getElementById('re-name').focus(),80);
}

function saveRecurEdit(){
  const name=(document.getElementById('re-name').value||'').trim();
  const keyword=(document.getElementById('re-kw').value||'').trim();
  const amount=parseFloat(document.getElementById('re-amt').value)||0;
  if(!name){alert('Zadaj názov');return;}
  const rec={
    id:_editingRecurId||('rec_'+Math.random().toString(36).slice(2)),
    name, keyword:keyword||name.toLowerCase(),
    amount, frequency:document.getElementById('re-freq').value,
    isIncome:document.getElementById('re-dir')?.value==='income',
    dayOfMonth:parseInt(document.getElementById('re-day').value)||null,
    category:document.getElementById('re-cat').value||null,
    note:document.getElementById('re-note').value||null,
    refMonth:(()=>{const v=document.getElementById('re-refmonth')?.value;return(v!==''&&v!==null&&v!==undefined)?parseInt(v):undefined;})(),
    startMonth:document.getElementById('re-start').value||undefined,
    endMonth:document.getElementById('re-end').value||undefined,
    active:true
  };
  if(_editingRecurId){
    const idx=recurDefs.findIndex(r=>r.id===_editingRecurId);
    if(idx>=0) recurDefs[idx]=rec;
  } else {
    recurDefs.push(rec);
  }
  saveD(); cm('m-recur-edit'); renderRecurring(); renderBudget();
}

function deleteRecur(id){
  if(!confirm('Zmazať túto pravidelná platbu?')) return;
  recurDefs=recurDefs.filter(r=>r.id!==id);
  saveD(); renderRecurring(); renderBudget();
}

function initRecurMonSel(){
  const sel=document.getElementById('recur-mon-sel'); if(!sel) return;
  const now=new Date();
  const opts=[];
  for(let i=0;i<12;i++){
    const d=new Date(now.getFullYear(),now.getMonth()-i,1);
    const val=mKey(d);
    const lbl=d.toLocaleDateString('sk',{month:'long',year:'numeric'});
    opts.push(`<option value="${val}"${i===0?' selected':''}>${lbl}</option>`);
  }
  sel.innerHTML=opts.join('');
}

// Preklik mesiacov v Pravidelných platbách (◄ staršie / ► novšie); options sú zoradené najnovšie→najstaršie
function recurMonStep(dir){
  const sel=document.getElementById('recur-mon-sel'); if(!sel||!sel.options.length) return;
  let i=sel.selectedIndex; if(i<0) i=0;
  let ni = i - dir;                       // dir=-1 (◄ staršie) → index+1 ; dir=+1 (► novšie) → index-1
  if(ni<0) ni=0; if(ni>sel.options.length-1) ni=sel.options.length-1;
  if(ni!==i){ sel.selectedIndex=ni; renderRecurring(); }
}

// ===== RECURRING HELPERS =====

function detectRefMonth(rec){
  const kw=(rec.keyword||'').toLowerCase();
  const months={};
  TX.filter(t=>t.amount<0).forEach(t=>{
    const mer=(t.merchantOverride||t.merchant||t.description||t.info||'').toLowerCase();
    if(!kw||mer.includes(kw)){const d=eDate(t)||t.date;if(d) months[d.getMonth()]=(months[d.getMonth()]||0)+1;}
  });
  const entries=Object.entries(months).sort((a,b)=>b[1]-a[1]);
  return entries.length?parseInt(entries[0][0]):undefined;
}
function getRefMonth(rec){return rec.refMonth!==undefined?rec.refMonth:detectRefMonth(rec);}
function isPaymentMonth(rec,yr,mo){
  if(rec.frequency==='monthly'||rec.frequency==='weekly') return true;
  const ref=getRefMonth(rec); if(ref===undefined) return true;
  const moIdx=mo-1;
  if(rec.frequency==='yearly') return moIdx===ref;
  if(rec.frequency==='quarterly') return ((moIdx-ref+12)%12)%3===0;
  return true;
}
function nextPaymentMonth(rec,yr,mo){
  const ref=getRefMonth(rec); if(ref===undefined) return null;
  const step=rec.frequency==='quarterly'?3:12;
  for(let i=1;i<=step;i++){
    const nm=mo-1+i; const nMo=nm%12; const nYr=yr+Math.floor(nm/12);
    if(rec.frequency==='yearly'&&nMo===ref) return{yr:nYr,mo:nMo+1};
    if(rec.frequency==='quarterly'&&((nMo-ref+12)%12)%3===0) return{yr:nYr,mo:nMo+1};
  }
  return null;
}
const MO_NAMES=['január','február','marec','apríl','máj','jún','júl','august','september','október','november','december'];


function calcHistoricalMesEq(rec){
  // When amount is explicitly set → use it directly (reliable, user-defined)
  // Historical average only for amount=0 (variable/unknown costs)
  if(rec.amount>0) return recMonthlyEq(rec);

  // amount=0: estimate from historical transactions
  const kw=(rec.keyword||'').toLowerCase();
  if(!kw) return 0;
  const txs=TX.filter(t=>{
    if(t.amount>=0) return false;
    const mer=(t.merchantOverride||t.merchant||t.description||t.info||'').toLowerCase();
    return mer.includes(kw);
  });
  if(!txs.length) return 0;
  if(rec.frequency==='monthly'||rec.frequency==='weekly'){
    const byMonth={};
    txs.forEach(t=>{const k=mKey(eDate(t)||t.date);byMonth[k]=(byMonth[k]||0)+Math.abs(t.amount);});
    const vals=Object.values(byMonth);
    return vals.reduce((s,v)=>s+v,0)/vals.length;
  }
  if(rec.frequency==='quarterly'){
    const byQ={};
    txs.forEach(t=>{
      const d=eDate(t)||t.date; if(!d) return;
      const q=d.getFullYear()+'-Q'+Math.ceil((d.getMonth()+1)/3);
      byQ[q]=(byQ[q]||0)+Math.abs(t.amount);
    });
    const vals=Object.values(byQ);
    return vals.length?vals.reduce((s,v)=>s+v,0)/vals.length/3:0;
  }
  if(rec.frequency==='yearly'){
    const byY={};
    txs.forEach(t=>{const d=eDate(t)||t.date;if(!d) return;byY[d.getFullYear()]=(byY[d.getFullYear()]||0)+Math.abs(t.amount);});
    const vals=Object.values(byY);
    return vals.length?vals.reduce((s,v)=>s+v,0)/vals.length/12:0;
  }
  return 0;
}

// ── RECURRING AUTO-DETEKCIA (6a) — len navrhuje, používateľ má plnú kontrolu ──
function _recurKey(merchant){
  // prvé 2 významné slová (dĺžka >1), lowercase — zoskupí Netflix, Google One, nájom…
  const words=(merchant||'').toLowerCase().replace(/[^\wáäčďéíĺľňóôŕšťúýž ]/g,' ').split(/\s+/).filter(w=>w.length>1);
  return words.slice(0,2).join(' ');
}
function detectRecurring(){
  const groups={};
  (TX||[]).forEach(t=>{
    if(isCCRepayment&&isCCRepayment(t)) return;
    if(t.excluded) return;
    const key=_recurKey(t.merchantOverride||t.merchant||'');
    if(!key) return;
    (groups[key]=groups[key]||[]).push(t);
  });
  const out=[];
  Object.entries(groups).forEach(([key,txs])=>{
    if(txs.length<3) return; // min 3 výskyty
    txs.sort((a,b)=>eDate(a)-eDate(b));
    const gaps=[];
    for(let i=1;i<txs.length;i++) gaps.push((eDate(txs[i])-eDate(txs[i-1]))/86400000);
    const avgGap=gaps.reduce((a,b)=>a+b,0)/gaps.length;
    let freq=null;
    if(avgGap>=6&&avgGap<=8.5) freq='weekly';
    else if(avgGap>=25&&avgGap<=35) freq='monthly';
    else if(avgGap>=84&&avgGap<=98) freq='quarterly';
    else if(avgGap>=350&&avgGap<=380) freq='yearly';
    if(!freq) return;
    const gapStd=Math.sqrt(gaps.reduce((s,g)=>s+(g-avgGap)**2,0)/gaps.length);
    if(gapStd>avgGap*0.4) return; // interval príliš rozkolísaný
    const amts=txs.map(t=>Math.abs(t.amount));
    const avgAmt=amts.reduce((a,b)=>a+b,0)/amts.length;
    if(avgAmt<0.5) return;
    const inRange=amts.filter(a=>Math.abs(a-avgAmt)<=avgAmt*0.15).length;
    if(inRange<txs.length*0.6) return; // sumy príliš rozkolísané (±15 %)
    const days=txs.map(t=>eDate(t).getDate()).sort((a,b)=>a-b);
    const last=txs[txs.length-1];
    const isIncome=txs.filter(t=>t.amount>0).length>txs.length/2;
    out.push({key, merchant:(last.merchantOverride||last.merchant||''), amount:Math.round(avgAmt*100)/100, frequency:freq, dayOfMonth:days[Math.floor(days.length/2)], count:txs.length, category:last.category||null, isIncome, lastTs:eDate(last).getTime()});
  });
  return out.sort((a,b)=>b.count-a.count);
}
function getRecurringSuggestions(){
  return detectRecurring().filter(c=>{
    if((recurIgnored||[]).includes(c.key)) return false;
    // už pokryté existujúcou pravidelnou platbou?
    const covered=recurDefs.some(r=>{
      const rk=_recurKey(r.keyword||r.name||'');
      return rk && (rk===c.key || c.key.indexOf(rk)===0 || rk.indexOf(c.key)===0);
    });
    return !covered;
  });
}
function renderRecurSuggestions(){
  const box=document.getElementById('recur-suggestions'); if(!box) return;
  const sugg=getRecurringSuggestions();
  if(!sugg.length){ box.innerHTML=''; box.style.display='none'; return; }
  box.style.display='block';
  const freqLbl={monthly:'mesačne',quarterly:'štvrťročne',yearly:'ročne',weekly:'týždenne'};
  box.innerHTML=`<div style="background:rgba(74,159,212,.08);border:1px solid rgba(74,159,212,.3);border-radius:var(--r-2);padding:var(--sp-3) var(--sp-4);margin-bottom:var(--sp-4)">
    <div style="font-size:var(--fs-md);font-weight:700;margin-bottom:var(--sp-1)">🔍 Navrhované pravidelné platby (${sugg.length})</div>
    <div style="font-size:var(--fs-xs);color:var(--mu);margin-bottom:var(--sp-3)">Našiel som ich v histórii. <b>Nič sa nepridá automaticky</b> — ty rozhoduješ, čo pridať.</div>
    ${sugg.slice(0,12).map(c=>`<div style="display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) 0;border-top:1px solid var(--bd);font-size:var(--fs-sm)">
      <div style="flex:1;min-width:0">
        <div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.merchant)}</div>
        <div style="font-size:var(--fs-xs);color:var(--mu)">${fabs(c.amount)} · ${freqLbl[c.frequency]||c.frequency}${c.dayOfMonth?' · ~'+c.dayOfMonth+'. deň':''} · ${c.count}× v histórii${c.isIncome?' · príjem':''}</div>
      </div>
      <button class="btn prim" onclick="addRecurFromSuggestion('${escA(c.key)}')" style="font-size:var(--fs-xs);padding:var(--sp-1) var(--sp-3);flex-shrink:0">+ Pridať</button>
      <button class="btn" onclick="ignoreRecurSuggestion('${escA(c.key)}')" style="font-size:var(--fs-xs);padding:var(--sp-1) var(--sp-2);flex-shrink:0" title="Skryť tento návrh">Ignorovať</button>
    </div>`).join('')}
  </div>`;
}
function addRecurFromSuggestion(key){
  const c=detectRecurring().find(x=>x.key===key); if(!c) return;
  openRecurEdit(null);
  setTimeout(()=>{
    const set=(id,v)=>{const el=document.getElementById(id); if(el) el.value=v;};
    set('re-name',c.merchant); set('re-kw',c.key); set('re-amt',c.amount);
    set('re-freq',c.frequency); set('re-day',c.dayOfMonth||'');
    const dir=document.getElementById('re-dir'); if(dir) dir.value=c.isIncome?'income':'expense';
    if(c.category){ const cs=document.getElementById('re-cat'); if(cs) cs.value=c.category; }
    const fe=document.getElementById('re-freq'); if(fe) fe.dispatchEvent(new Event('change'));
  },120);
}
function ignoreRecurSuggestion(key){
  if(!Array.isArray(recurIgnored)) recurIgnored=[];
  if(!recurIgnored.includes(key)) recurIgnored.push(key);
  saveD(); renderRecurSuggestions();
}
function restoreRecurSuggestions(){ recurIgnored=[]; saveD(); renderRecurSuggestions(); }

function renderRecurring(){
  const selEl=document.getElementById('recur-mon-sel');
  const savedVal=selEl?.value;
  initRecurMonSel();
  if(savedVal&&selEl) selEl.value=savedVal;
  const selVal=document.getElementById('recur-mon-sel')?.value; if(!selVal) return;
  const [yr,mo]=selVal.split('-').map(Number);
  const CAT=getCAT();
  const freqLbl={monthly:'mesačne',quarterly:'štvrťročne',yearly:'ročne',weekly:'týždenne'};
  const statusEl=document.getElementById('recur-status'); if(!statusEl) return;
  renderRecurSuggestions();

  if(!recurDefs.length){
    statusEl.innerHTML='<div style="text-align:center;padding:var(--sp-5);color:var(--mu)">Žiadne pravidelné platby. Klikni "+ Pridať".</div>';
    const footer=document.getElementById('recur-footer'); if(footer) footer.style.display='none';
    const listEl=document.getElementById('recur-list'); if(listEl) listEl.innerHTML=''; return;
  }

  let paid=0,pending=0,totalMes=0;
  const curMonKey=String(yr)+'-'+String(mo).padStart(2,'0');
  const cards=recurDefs.filter(r=>r.active
    &&(!r.startMonth||r.startMonth<=curMonKey)
    &&(!r.endMonth||r.endMonth>=curMonKey)
  ).map(rec=>{
    const mesEq=calcHistoricalMesEq(rec); // historical avg, falls back to rec.amount/period
    const cat=rec.category?CAT[rec.category]:null;
    const catBadge=cat?`<span style="font-size:var(--fs-xs);color:${cat.c};flex-shrink:0;white-space:nowrap">${esc(cat.l)}</span>`:'';
    const rm=recurMonthTx(rec,yr,mo); // v176: jeden algoritmus párovania
    const isBlocked=rm.blocked;
    const editBtn=`<button onclick="recurEditMonth('${rec.id}',${yr},${mo})" style="font-size:var(--fs-xs);padding:calc(var(--sp-1)/2) var(--sp-2);background:transparent;border:1px solid var(--bd);border-radius:var(--r-1);color:var(--acc2);cursor:pointer;flex-shrink:0" title="Ktoré transakcie patria k tomuto mesiacu">✎ upraviť</button>`;

    // WEEKLY: per-occurrence management
    if(rec.frequency==='weekly'){
      if(isBlocked){
        pending++;totalMes+=mesEq;
        return`<div style="display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) var(--sp-3);border-bottom:1px solid var(--bd);opacity:.7"><span style="font-size:var(--fs-lg)">⏳</span><div style="flex:1"><div style="font-size:var(--fs-md);font-weight:600">${esc(rec.name)} <span style="font-size:var(--fs-xs);color:var(--mu)">týžd.</span></div><div style="font-size:var(--fs-xs);color:var(--mu)">Bez priradenia</div></div>${catBadge}<button onclick="recurEditMonth('${rec.id}',${yr},${mo})" style="font-size:var(--fs-xs);padding:calc(var(--sp-1)/2) var(--sp-2);background:transparent;border:1px solid var(--bd);border-radius:var(--r-1);color:var(--mu);cursor:pointer" title="Obnoviť auto-matching">↺ obnoviť</button></div>`;
      }
      const allShown=rm.txs;
      const actualSpend=allShown.reduce((s,t)=>s+Math.abs(t.amount),0);
      const daysInMonth=new Date(yr,mo,0).getDate();
      const expectedCount=rm.expected;
      const gotCount=allShown.length;
      totalMes+=actualSpend>0?actualSpend:mesEq;
      if(gotCount>=expectedCount) paid++; else pending++;
      const rows=allShown.map(t=>{
        const isManual=rm.manual.has(t.id);
        return`<div style="display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-1) var(--sp-3) var(--sp-1) var(--sp-6);border-top:1px solid var(--bd);font-size:var(--fs-sm);color:var(--mu)">
          <span style="flex:1;cursor:pointer" onclick="openDet('${t.id}')">${fd(eDate(t)||t.date)}: ${esc((t.merchantOverride||t.merchant||'—').slice(0,30))}${isManual?' <span style="font-size:var(--fs-xs);color:var(--acc2)">ručne</span>':''}</span>
          <span style="font-family:var(--M);color:var(--txt)">−${fabs(Math.abs(t.amount))}</span>
        </div>`;
      }).join('');
      const addBtn=editBtn;
      const clearBtn='';
      return`<div style="border-bottom:1px solid var(--bd)"><div style="display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) var(--sp-3)"><span style="font-size:var(--fs-lg);flex-shrink:0">${gotCount>=expectedCount?'✅':'⏳'}</span><div style="flex:1;min-width:0"><div style="font-size:var(--fs-md);font-weight:600">${esc(rec.name)} <span style="font-size:var(--fs-xs);color:var(--mu);font-weight:400">týžd. · ${fabs(mesEq)}/mes</span></div><div style="font-size:var(--fs-xs);color:var(--mu)">${gotCount}/${expectedCount} platieb · ${fabs(actualSpend)} minutých</div></div>${catBadge}${addBtn}${clearBtn}<span style="font-family:var(--M);font-weight:700;font-size:var(--fs-md);flex-shrink:0">${fabs(actualSpend>0?actualSpend:rec.amount)}</span></div>${rows}</div>`;
    }

    // OFF-MONTH for quarterly/yearly — same visual as active, but 📅 status
    if(!isPaymentMonth(rec,yr,mo)){
      totalMes+=mesEq;
      const next=nextPaymentMonth(rec,yr,mo);
      const nextStr=next?MO_NAMES[next.mo-1]+' '+next.yr:'—';
      const mesEqLabel=mesEq>0?fabs(mesEq):'<span style="color:var(--acc);font-size:var(--fs-xs)">⚠ nastav sumu</span>';
      const pinBtnOff=editBtn;
      return`<div style="display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) var(--sp-3);border-bottom:1px solid var(--bd)"><span style="font-size:var(--fs-lg);flex-shrink:0">📅</span><div style="flex:1;min-width:0"><div style="font-size:var(--fs-md);font-weight:600">${esc(rec.name)} <span style="font-size:var(--fs-xs);color:var(--mu);font-weight:400">${freqLbl[rec.frequency]||''}</span></div><div style="font-size:var(--fs-xs);color:var(--mu)">Ďalšia platba: ${nextStr}</div></div>${catBadge}${pinBtnOff}<span style="font-family:var(--M);font-size:var(--fs-md);font-weight:600;flex-shrink:0;min-width:48px;text-align:right;color:var(--mu)">${mesEqLabel}</span></div>`;
    }

    // ACTIVE payment month (monthly + correct Q/Y month)
    const matchTx=rm.txs[0]||null;
    const isPaid=rm.paid;
    const actualAmt=rm.txs.length?rm.sum:null;
    const isAmortized=rec.frequency==='quarterly'||rec.frequency==='yearly';
    // Q/Y: always amortized (amount/period) regardless of payment month
    // Monthly: paid→actual, pending→rec.amount
    const pendingAmt=rec.amount>0?rec.amount:mesEq;
    if(isAmortized) totalMes+=mesEq;
    else totalMes+=isPaid&&actualAmt?actualAmt:pendingAmt;
    if(isPaid) paid++; else pending++;
    const d=matchTx?fd(eDate(matchTx)||matchTx.date):'';
    const pinNote=rm.manual.size?' · ručne':'';
    // For Q/Y: show amortized on right, actual payment as clickable button
    const displayAmt=isAmortized?fabs(mesEq):(isPaid&&actualAmt?fabs(actualAmt):fabs(rec.amount>0?rec.amount:mesEq));
    const freqNote=isAmortized?` <span style="font-size:var(--fs-xs);color:var(--mu)">${freqLbl[rec.frequency]||''}</span>`:'';
    const paidSubNote=isPaid&&actualAmt&&isAmortized?` · zaplatené ${fabs(actualAmt)}`:'';
    const txBtn=matchTx?`<button onclick="event.stopPropagation();openDet('${matchTx.id}')" style="font-size:var(--fs-xs);padding:calc(var(--sp-1)/2) var(--sp-2);background:transparent;border:1px solid var(--bd);border-radius:var(--r-1);color:var(--acc2);cursor:pointer;flex-shrink:0;white-space:nowrap">⧉ ${fabs(actualAmt)}</button>`:'';
    const pinBtn=editBtn;
    return`<div style="display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) var(--sp-3);border-bottom:1px solid var(--bd)"><span style="font-size:var(--fs-lg);flex-shrink:0;cursor:${matchTx?'pointer':'default'}" onclick="${matchTx?`openDet('${matchTx.id}')`:''}">${isPaid?'✅':'⏳'}</span><div style="flex:1;min-width:0"><div style="font-size:var(--fs-md);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(rec.name)}${freqNote}</div><div style="font-size:var(--fs-xs);color:var(--mu)">${isPaid?'Zaplatené '+d+pinNote+paidSubNote:(isBlocked?'Bez priradenia':'Čakáme'+(rec.dayOfMonth?' (~'+rec.dayOfMonth+'.)':''))}</div></div>${catBadge}${txBtn}${pinBtn}<span style="font-family:var(--M);font-size:var(--fs-md);font-weight:600;flex-shrink:0;min-width:48px;text-align:right;color:var(--txt)">${displayAmt}</span></div>`;
  }).join('');

  statusEl.innerHTML=`<div style="border:1px solid var(--bd);border-radius:var(--r-2);overflow:hidden;margin-bottom:var(--sp-2)"><div style="display:flex;gap:var(--sp-3);padding:var(--sp-2) var(--sp-3);background:var(--s2);font-size:var(--fs-xs);color:var(--mu);flex-wrap:wrap"><span>✅ Zaplatené: <strong style="color:var(--grn)">${paid}</strong></span><span>⏳ Čakáme: <strong style="color:var(--acc)">${pending}</strong></span></div>${cards}</div>`;
  const footer=document.getElementById('recur-footer'); const totMes=document.getElementById('recur-total-mes'); const totDay=document.getElementById('recur-total-day');
  if(footer) footer.style.display='';
  const fmt=n=>Math.abs(n).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,' ');
  if(totMes) totMes.textContent=fmt(totalMes)+' €/mes';
  if(totDay) totDay.textContent=fmt(totalMes/30.44)+' €/deň · '+fmt(totalMes*12)+' €/rok';
  const listEl=document.getElementById('recur-list'); if(!listEl) return;
  listEl.innerHTML=`<div style="font-size:var(--fs-xs);color:var(--mu);margin-bottom:var(--sp-2);font-weight:600;letter-spacing:.5px">VŠETKY DEFINÍCIE</div>`+recurDefs.map(rec=>{
    const cat=rec.category?CAT[rec.category]:null; const mesEq=calcHistoricalMesEq(rec);
    const ref=getRefMonth(rec);
    const refNote=(rec.frequency==='quarterly'||rec.frequency==='yearly')&&ref!==undefined?' · ref: '+MO_NAMES[ref]:'';
    // Status badge based on startMonth/endMonth vs current yr/mo
    const curMK=String(yr)+'-'+String(mo).padStart(2,'0');
    const isExpired=rec.endMonth&&rec.endMonth<curMK;
    const isFuture=rec.startMonth&&rec.startMonth>curMK;
    const statusBadge=isExpired
      ?`<span style="font-size:var(--fs-xs);padding:calc(var(--sp-1)/2) var(--sp-1);border-radius:var(--r-1);background:#e05c5c0d;color:#e05c5c;border:1px solid #e05c5c55;flex-shrink:0">skončená</span>`
      :isFuture
      ?`<span style="font-size:var(--fs-xs);padding:calc(var(--sp-1)/2) var(--sp-1);border-radius:var(--r-1);background:var(--s2);color:var(--mu);border:1px solid var(--bd);flex-shrink:0">od ${rec.startMonth}</span>`
      :'';
    const rowOpacity=isExpired||isFuture?'opacity:.5;':'';
    return`<div style="display:flex;align-items:center;gap:var(--sp-2);padding:var(--sp-2) 0;border-bottom:1px solid var(--bd);flex-wrap:wrap;${rowOpacity}"><div style="flex:1;min-width:120px"><div style="font-size:var(--fs-sm);font-weight:600">${esc(rec.name)}</div><div style="font-size:var(--fs-xs);color:var(--mu)">${rec.keyword||''}${rec.dayOfMonth?' · ~'+rec.dayOfMonth+'. každý mesiac':''}${refNote}${rec.startMonth||rec.endMonth?' · '+[rec.startMonth?'od '+rec.startMonth:'',rec.endMonth?'do '+rec.endMonth:''].filter(Boolean).join(' '):''}</div></div>${statusBadge}<span style="font-size:var(--fs-xs);color:var(--mu)">${{monthly:'mes.',quarterly:'štvrťr.',yearly:'ročne',weekly:'týžd.'}[rec.frequency]||''}</span>${cat?`<span style="font-size:var(--fs-xs);color:${cat.c}">${cat.l}</span>`:''}<span style="font-family:var(--M);font-size:var(--fs-sm);color:${isExpired?'var(--mu)':'var(--red)'};font-weight:600">${fabs(rec.amount)}</span>${rec.frequency!=='monthly'?`<span style="font-size:var(--fs-xs);color:var(--mu)">(${fabs(mesEq)}/mes)</span>`:''}<button class="btn" style="padding:calc(var(--sp-1)/2) var(--sp-2);font-size:var(--fs-xs)" onclick="openRecurEdit('${rec.id}')">✎</button><button class="btn danger" style="padding:calc(var(--sp-1)/2) var(--sp-2);font-size:var(--fs-xs)" onclick="deleteRecur('${rec.id}')">✕</button></div>`;
  }).join('');
}

function normMerchant(s){
  return(s||'').toLowerCase().replace(/\s+/g,' ').trim().slice(0,25);
}

