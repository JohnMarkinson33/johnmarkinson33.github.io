// ── SUBCATEGORY HELPERS ─────────────────────────────────────────────────
function getSubcatIds(parentId){return getCatD().filter(c=>c.parentId===parentId).map(c=>c.id);}
function getCatParentId(catId){return getCAT()[catId]?.parentId||null;}
function getCatRootId(catId){const p=getCatParentId(catId);return p||catId;}
function isSubcat(catId){return !!getCAT()[catId]?.parentId;}
function getRootCats(){return getCatD().filter(c=>!c.parentId);}
function buildCatSelectHtml(selectedId,includeEmpty=true){
  const catd=getCatD(),roots=catd.filter(c=>!c.parentId);
  let h=includeEmpty?`<option value="" ${!selectedId?'selected':''} style="color:var(--mu)">— Nezaradené</option>`:'';
  roots.forEach(r=>{
    const subs=catd.filter(c=>c.parentId===r.id);
    if(subs.length){
      h+=`<optgroup label="${r.l}">`;
      h+=`<option value="${r.id}"${selectedId===r.id?' selected':''}>${r.l}</option>`;
      subs.forEach(s=>h+=`<option value="${s.id}"${selectedId===s.id?' selected':''}>↳ ${s.l}</option>`);
      h+=`</optgroup>`;
    }else{h+=`<option value="${r.id}"${selectedId===r.id?' selected':''}>${r.l}</option>`;}
  });
  return h;
}
function togglePivotParent(id){
  if(_pivotExpandedParents.has(id))_pivotExpandedParents.delete(id);else _pivotExpandedParents.add(id);
  renderPivot();
}
function _drillExpandParent(id,label,view){
  _pivotExpandedParents.add(id);
  renderPivot();
  drillCat(id,label,view);
}
function startColResize(e,colId){
  e.preventDefault(); e.stopPropagation();
  _crCol=colId; _crX=(e.touches?e.touches[0].clientX:e.clientX);
  const th=document.querySelector(`#tx-hd th[data-col="${colId}"]`);
  _crW=th?th.offsetWidth:120;
  document.addEventListener('pointermove',_doColResize);
  document.addEventListener('pointerup',_endColResize);
  document.addEventListener('pointercancel',_endColResize);
}
function _doColResize(e){
  if(!_crCol)return;
  const cx=(e.touches?e.touches[0].clientX:e.clientX);
  const newW=Math.max(40,_crW+(cx-_crX));
  colWidths[_crCol]=newW;
  const th=document.querySelector(`#tx-hd th[data-col="${_crCol}"]`);
  if(th) th.style.width=newW+'px';
}
function _endColResize(){
  if(_crCol) Store.set('colWidths',colWidths);
  _crCol=null;
  document.removeEventListener('pointermove',_doColResize);
  document.removeEventListener('pointerup',_endColResize);
  document.removeEventListener('pointercancel',_endColResize);
}
function isCCRepayment(t){
  if(t.isSplatka) return true;
  if(t.source !== 'account') return false;
  const m=(t.merchant||t.merchantOverride||'').toLowerCase();
  const info=(t.info||t.description||'').toLowerCase();
  return m.includes('tatra banka') && (info.includes('uhrada') || info.includes('kredit'));
}

function mKey(d) { return d ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}` : ''; }
// Effective date/merchant helpers — always use overrides if set
function eDate(t){ return t.dateOverride||t.date; }
function getDebtLinks(tx){
  if(tx.debtLinks?.length) return tx.debtLinks;
  if(tx.debtLink) return [tx.debtLink];
  return [];
}
function isDebtLink(tx){ return getDebtLinks(tx).length>0; }
// 1c: "skutočne nezaradené" = bez kategórie, nerozdelené na splity, NIE vrátka viazaná na
// pohľadávku (tie sú zámerne bez kategórie), nie CC splátka a nie zámerne vylúčené.
function isGenuinelyUncat(t){
  return !t.category
    && !(t.splits&&t.splits.length)
    && !isDebtLink(t)
    && !isCCRepayment(t)
    && !t.excluded;
}
function uncatCount(){ return TX.filter(isGenuinelyUncat).length; }
function updateUncatBadge(){
  const el=document.getElementById('uncat-badge'); if(!el) return;
  const n=uncatCount();
  if(n>0){ el.style.display=''; el.textContent='⚠ '+n+(n===1?' nezaradená':(n<5?' nezaradené':' nezaradených')); }
  else { el.style.display='none'; }
}
function filterUncat(){
  const el=document.getElementById('f-cat'); if(el) el.value='__null';
  renderTx();
}
function debtLinkAmount(tx){
  return getDebtLinks(tx).reduce((s,l)=>s+(typeof l.amount==='number'?l.amount:tx.amount),0);
}

// Cache: expTxId → total actually returned (sum of debtLinkAmounts)
let _returnMap = null;
function getReturnMap(){
  if(_returnMap) return _returnMap;
  _returnMap={};
  TX.forEach(t=>{
    if(t.amount<=0) return;
    getDebtLinks(t).forEach(l=>{
      if(!l.expTxId) return;
      _returnMap[l.expTxId]=(_returnMap[l.expTxId]||0)+(typeof l.amount==='number'?l.amount:t.amount);
    });
  });
  return _returnMap;
}

// ── VLASTNÝ ÚČET (neminuté) ─────────────────────────────────────────────
// Vrátka označená selfRefund = neminutá časť poslaná späť na vlastný účet.
// Znižuje kategorizovaný výdavok (NErozdeľuje sa proporcionálne ako reimbursement od osôb).
let _selfRefundMap=null;
function getSelfRefundMap(){
  if(_selfRefundMap) return _selfRefundMap;
  _selfRefundMap={};
  TX.forEach(t=>{
    if(t.amount<=0) return;
    getDebtLinks(t).forEach(l=>{
      if(!l.expTxId||!l.selfRefund) return;
      _selfRefundMap[l.expTxId]=(_selfRefundMap[l.expTxId]||0)+(typeof l.amount==='number'?l.amount:t.amount);
    });
  });
  return _selfRefundMap;
}
function selfRefundTotal(tx){ return tx?(getSelfRefundMap()[tx.id]||0):0; }

function txMyAmount(tx){
  // DebtLink income: only remainder beyond linked amount counts as regular income
  if(isDebtLink(tx)){
    return Math.max(0, tx.amount-debtLinkAmount(tx));
  }
  // Model A — Shared expense: môj podiel = plná − podiely OSTATNÝCH − neminuté.
  // (Nezávisí od prijatých vrátok; tie slúžia len na evidenciu vyrovnania v Pohľadávkach.)
  if(tx.shared?.people?.length){
    const others=tx.shared.people.reduce((s,p)=>s+(p.amount||0),0);
    const sr=selfRefundTotal(tx);
    return -Math.max(0, Math.abs(tx.amount)-others-sr);
  }
  // Non-shared výdavok s vrátkou na vlastný účet (neminuté): odráta self-refund.
  if(tx.amount<0){
    const sr=selfRefundTotal(tx);
    if(sr>0) return -Math.max(0, Math.abs(tx.amount)-sr);
  }
  return tx.amount;
}
