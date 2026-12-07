// ──────────── REKONCILIÁCIA ZOSTATKOV ────────────
function _reconResHTML(bankId,diff,ok,date){
  const dt=date?(' · '+new Date(date).toLocaleDateString('sk')):'';
  if(ok) return `<span style="color:var(--grn)">✓ Sedí${dt}</span>`;
  const sign=diff>0?'+':'−';
  return `<span style="color:var(--red)">Rozdiel: ${sign}${fabs(diff)}${dt}</span> <button class="btn" onclick="_reconcileAdjust('${bankId}')" style="font-size:10px;padding:3px 9px;margin-left:6px;color:#d98a2b;border-color:#d98a2b">Dorovnať transakciou</button><div style="color:var(--mu);font-size:10px;margin-top:4px">${diff>0?'Skutočný je vyšší → asi chýba príjem.':'Skutočný je nižší → asi chýba výdavok.'}</div>`;
}
function _renderReconciliation(){
  const host=document.getElementById('reconcile-sec'); if(!host)return;
  let html='<div style="border-top:1px solid var(--bd);padding-top:14px"><div class="mt" style="font-size:13px;margin-bottom:4px">🧮 Kontrola zostatkov</div><div style="font-size:11px;color:var(--mu);margin-bottom:12px;line-height:1.5">Zadaj skutočný zostatok z banky a over, či sedí s vypočítaným (počiatočný + transakcie). Ak nesedí, niečo chýba alebo prebýva.</div>';
  allAccounts().forEach(a=>{
    const expected=accountBalance(a.id);
    const rec=reconciliations[a.id]; const hasRec=rec&&typeof rec.balance==='number';
    const diff=hasRec?(rec.balance-expected):null; const ok=hasRec&&Math.abs(diff)<0.005;
    html+=`<div style="padding:10px;border:1px solid var(--bd);border-radius:8px;margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <b style="font-size:13px">${esc(a.name)}</b>
        <span style="font-size:11px;color:var(--mu)">vypočítaný: <b style="font-family:var(--M);color:var(--txt)">${fe(expected)}</b></span>
      </div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <input type="number" step="0.01" id="rec-in-${a.id}" value="${hasRec?rec.balance:''}" placeholder="skutočný zostatok z banky" style="flex:1;min-width:130px;padding:6px" onkeydown="if(event.key==='Enter')_reconcileCheck('${a.id}')">
        <button class="btn" onclick="_reconcileCheck('${a.id}')" style="font-size:11px;padding:6px 12px;color:var(--acc);border-color:var(--acc)">Skontrolovať</button>
      </div>
      <div id="rec-res-${a.id}" style="margin-top:7px;font-size:11px">${hasRec?_reconResHTML(a.id,diff,ok,rec.date):''}</div>
    </div>`;
  });
  html+='</div>';
  host.innerHTML=html;
}
function _reconcileCheck(bankId){
  const inp=document.getElementById('rec-in-'+bankId); if(!inp)return;
  const raw=(inp.value||'').trim(); if(raw===''){ alert('Zadaj skutočný zostatok.'); return; }
  const actual=parseFloat(raw.replace(',','.')); if(isNaN(actual)){ alert('Neplatné číslo.'); return; }
  const expected=accountBalance(bankId);
  reconciliations[bankId]={balance:actual, date:new Date().toISOString()};
  saveD();
  const diff=actual-expected, ok=Math.abs(diff)<0.005;
  const res=document.getElementById('rec-res-'+bankId);
  if(res) res.innerHTML=_reconResHTML(bankId,diff,ok,reconciliations[bankId].date);
}
function _reconcileAdjust(bankId){
  const rec=reconciliations[bankId]; if(!rec||typeof rec.balance!=='number')return;
  const expected=accountBalance(bankId), diff=Math.round((rec.balance-expected)*100)/100;
  if(Math.abs(diff)<0.005){ alert('Zostatok už sedí.'); return; }
  const a=allAccounts().find(x=>x.id===bankId);
  if(!confirm('Pridať vyrovnávaciu transakciu '+(diff>0?'+':'−')+fabs(diff)+' na účet „'+(a?a.name:bankId)+'"?\n\nDorovná vypočítaný zostatok na skutočný. Bude vylúčená z analýzy (nie je reálny výdavok/príjem) — neskôr ju môžeš upraviť a zaradiť.')) return;
  TX.push({ id:'tx_'+Math.random().toString(36).slice(2), date:new Date(), amount:diff, source:'account', bank:bankId, merchant:'Korekcia zostatku (rekonciliácia)', category:'ostatne', excluded:true, reconAdjust:true });
  saveD();
  _renderReconciliation();
  try{ updateFilters(); }catch(e){}
  try{ if(document.getElementById('pg-transactions')?.classList.contains('on')) renderTx(); }catch(e){}
  try{ if(typeof updateBkInfo==='function') updateBkInfo(); }catch(e){}
}
function _renderAccountsList(){
  const host=document.getElementById('acc-list'); if(!host)return;
  host.innerHTML=allAccounts().map(a=>{
    const bal=accountBalance(a.id);
    const cnt=TX.filter(t=>txBank(t)===a.id).length;
    return `<div style="display:flex;align-items:center;gap:10px;padding:9px 10px;border:1px solid var(--bd);border-radius:8px;margin-bottom:6px;background:var(--s2)">
      <div style="flex:1;min-width:0">
        <div style="font-weight:600;font-size:13px">${esc(a.name)}${a.primary?' <span style="font-size:9px;color:var(--acc);border:1px solid var(--acc);border-radius:3px;padding:1px 5px;margin-left:2px">primárny</span>':''}</div>
        <div style="font-size:10px;color:var(--mu)">${esc(a.purpose||'')}${a.bankType?` · ${({b365:'365.bank',revolut:'Revolut',slsp:'Slsp',generic:'CSV'})[a.bankType]||a.bankType}`:''}${cnt?` · ${cnt} tx`:''}</div>
      </div>
      <div style="font-family:var(--M);font-size:13px;font-weight:700;color:${bal>=0?'var(--grn)':'var(--red)'};white-space:nowrap">${fe(bal)}</div>
      ${a.primary?'':`<div style="display:flex;gap:4px;flex-shrink:0">
        ${a.bankType==='slsp'?`<button class="btn" onclick="openBettingBook('${a.id}')" style="padding:3px 8px;font-size:11px;color:var(--acc2);border-color:var(--acc2)" title="Stávková kniha (P/L)">📊</button>`:''}
        <button class="btn" onclick="_accImportClick('${a.id}')" style="padding:3px 8px;font-size:11px;color:var(--acc);border-color:var(--acc)" title="Importovať výpis">📥</button>
        ${cnt?`<button class="btn" onclick="_accClearTxs('${a.id}')" style="padding:3px 8px;font-size:11px;color:#d98a2b;border-color:#d98a2b" title="Vymazať transakcie účtu (pre čistý preimport)">🧹</button>`:''}
        <button class="btn" onclick="_accShowForm('${a.id}')" style="padding:3px 8px;font-size:11px" title="Upraviť">✎</button>
        <button class="btn" onclick="_accRemove('${a.id}')" style="padding:3px 8px;font-size:11px;color:var(--red);border-color:var(--red)" title="Zmazať">🗑</button>
      </div>`}
    </div>`;
  }).join('');
}
function _accShowForm(id){
  _accEditId=id||null;
  const a=id?accounts.find(x=>x.id===id):null;
  document.getElementById('acc-name').value=a?.name||'';
  document.getElementById('acc-purpose').value=a?.purpose||'';
  document.getElementById('acc-banktype').value=a?.bankType||'';
  document.getElementById('acc-ob').value=(a&&a.openingBalance)?a.openingBalance:'';
  document.getElementById('acc-form-title').textContent=a?'Upraviť účet':'Nový sekundárny účet';
  document.getElementById('acc-form').style.display='';
  document.getElementById('acc-add-btn').style.display='none';
}
function _accCancelForm(){ document.getElementById('acc-form').style.display='none'; document.getElementById('acc-add-btn').style.display=''; _accEditId=null; }
// Vymaže všetky transakcie sekundárneho účtu (pre čistý preimport, napr. oprava poplatkov/kategórií)
function _accClearTxs(accountId){
  const a=accounts.find(x=>x.id===accountId); if(!a)return;
  const list=TX.filter(t=>txBank(t)===accountId);
  if(!list.length){ alert('Tento účet nemá žiadne transakcie.'); return; }
  if(!confirm('Vymazať VŠETKY transakcie účtu „'+a.name+'" ('+list.length+')?\n\nToto sa nedá vrátiť. Potom môžeš výpis naimportovať nanovo (napr. kvôli oprave poplatkov či kategórií).')) return;
  // odpoj párové presuny – prežívajúcej nohe (napr. Tatra) zruš väzbu + vylúčenie
  list.forEach(t=>{ if(t.transferPair){ const p=TX.find(x=>x.id===t.transferPair); if(p && txBank(p)!==accountId){ delete p.transferPair; p.excluded=false; } } });
  TX=TX.filter(t=>txBank(t)!==accountId);
  saveD();
  _renderAccountsList();
  try{ updateFilters(); }catch(e){}
  try{ if(document.getElementById('pg-transactions')?.classList.contains('on')) renderTx(); }catch(e){}
  try{ if(typeof updateBkInfo==='function') updateBkInfo(); }catch(e){}
  try{ _renderAnScopeTabs('dash-scope-tabs'); _renderAnScopeTabs('an-scope-tabs'); }catch(e){}
  alert('Hotovo — vymazaných '+list.length+' transakcií účtu „'+a.name+'".\nTeraz importni výpis nanovo cez 📥.');
}

// ──────────── SLSP STÁVKOVÁ KNIHA (P/L) ────────────
function _slspStats(accountId){
  const bet=TX.filter(t=>txBank(t)===accountId && !t.transferPair); // stávkové pohyby (bez interného dofinancovania)
  let dep=0, wd=0; const mo={};
  bet.forEach(t=>{
    const a=t.amount||0; const d=eDate(t)||t.date;
    const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    (mo[key]=mo[key]||{dep:0,wd:0});
    if(a<0){ dep+=-a; mo[key].dep+=-a; } else { wd+=a; mo[key].wd+=a; }
  });
  const funding=TX.filter(t=>txBank(t)===accountId && t.transferPair && (t.amount||0)>0).reduce((s,t)=>s+t.amount,0);
  return { dep, wd, net:wd-dep, mo, funding, bal:accountBalance(accountId), count:bet.length };
}
function openBettingBook(accountId){ _renderBettingBook(accountId); document.getElementById('m-betting').classList.add('on'); }

