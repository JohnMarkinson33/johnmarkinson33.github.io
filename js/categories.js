// ==================== CUSTOM CATEGORIES ====================
// ── Stav: rozbalenie (list), hľadanie, view-mód, otvorený panel ──
let _catRulesExpanded=new Set();
let _crSearch='';
let _crView=(()=>{try{return localStorage.getItem('fintb_crView')||'list';}catch(e){return 'list';}})();
let _crPanelCat=null;
const _CR_FIELD_LBL={any:'kdekoľvek',merchant:'obchodník',place:'miesto',description:'popis',info:'info príjemcu',iban:'IBAN',vs:'VS',ref:'referencia'};
const _CR_AMT_LBL={lt:'<',gt:'>',eq:'='};
function _plSk(n,one,few,many){ n=Math.abs(n); if(n===1)return one; if(n>=2&&n<=4)return few; return many; }

// Pravidlá smerujúce do kategórie alebo jej podkategórií (so zachovaním globálneho indexu = precedencia)
function _rulesForCat(rootId){
  const set=new Set([rootId,...getSubcatIds(rootId)]);
  const out=[]; rules.forEach((r,i)=>{ if(set.has(r.category)) out.push({r,gi:i}); }); return out;
}
function _orphanRules(){
  const CAT=getCAT(); const out=[];
  rules.forEach((r,i)=>{ if(!r.category||!CAT[r.category]) out.push({r,gi:i}); }); return out;
}
function _txCountForCat(rootId){
  const set=new Set([rootId,...getSubcatIds(rootId)]);
  let n=0; for(const t of TX){ if(set.has(t.category)) n++; } return n;
}
function _crHL(s,q){ s=esc(s); if(!q) return s;
  try{ const re=new RegExp('('+q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','ig'); return s.replace(re,'<span class="cr-hl">$1</span>'); }catch(e){ return s; }
}
function _crRuleRow(r,gi,homeCatId,CAT,q){
  const tgt=CAT[r.category];
  const tgtLabel=(r.category&&r.category!==homeCatId)?`<span class="cr-rtag" style="color:${tgt?tgt.c:'var(--mu)'}">↳ ${esc(tgt?tgt.l:r.category)}</span>`:'';
  const amtStr=(r.amtOp&&r.amtVal)?`<span class="cr-ramt">${_CR_AMT_LBL[r.amtOp]||''} ${fabs(r.amtVal)}</span>`:'';
  const sp=r.isSplatka?`<span class="cr-rsp" title="Splátka kreditnej karty">KK</span>`:'';
  return `<div class="cr-rule">
      <span class="cr-rnum" title="globálna precedencia">#${gi+1}</span>
      <span class="cr-rkw">${_crHL(r.keyword,q)}</span>
      <span class="cr-rfield">${_CR_FIELD_LBL[r.field]||r.field||''}</span>
      ${amtStr}${tgtLabel}${sp}
      <span class="cr-ractions">
        <button class="cr-x" onclick="event.stopPropagation();moveRule('${r.id}',-1)" title="Vyššia precedencia">↑</button>
        <button class="cr-x" onclick="event.stopPropagation();moveRule('${r.id}',1)" title="Nižšia precedencia">↓</button>
        <button class="cr-x" onclick="event.stopPropagation();openRuleEdit('${r.id}')" title="Upraviť">✎</button>
        <button class="cr-x cr-del" onclick="event.stopPropagation();deleteRule('${r.id}')" title="Zmazať">✕</button>
      </span>
    </div>`;
}
function _crSubChips(subs){
  return `<div class="cr-subs">`+subs.map(s=>`<span class="cr-sub">
      <span class="cr-dot" style="background:${s.c}" onclick="event.stopPropagation();openCatEditModal(null,'${s.id}')" title="Upraviť"></span>
      ${s.emoji?`<span class="cr-emo">${esc(s.emoji)}</span>`:''}${esc(s.l)}
      <button class="cr-x" onclick="event.stopPropagation();openCatEditModal(null,'${s.id}')" title="Upraviť">✎</button>
      <button class="cr-x cr-del" onclick="event.stopPropagation();deleteCat('${s.id}')" title="Zmazať">✕</button>
    </span>`).join('')+`</div>`;
}

// ── LIST (accordion) riadok ──
function _crListRow(cat,catd,CAT,q){
  const subs=catd.filter(c=>c.parentId===cat.id);
  const allRules=_rulesForCat(cat.id);
  const matchKw=r=> !q || (r.keyword||'').toLowerCase().includes(q);
  const nameHit = q? cat.l.toLowerCase().includes(q) : true;
  const shown = q? allRules.filter(x=>matchKw(x.r)) : allRules;
  if(q && shown.length===0 && !nameHit) return '';
  const expanded = q ? true : _catRulesExpanded.has(cat.id);
  const emoji=cat.emoji?`<span class="cr-emo">${esc(cat.emoji)}</span>`:'';
  const inv=cat.isInvestment?`<span title="investičná" style="font-size:9px;color:var(--grn);margin-left:3px">💹</span>`:'';
  const txc=_txCountForCat(cat.id);
  const cntLabel=q?`(${shown.length}/${allRules.length})`:`(${allRules.length})`;
  const ruleRows=shown.length? shown.map(x=>_crRuleRow(x.r,x.gi,cat.id,CAT,q)).join('') : `<div class="cr-norules">Žiadne pravidlá pre túto kategóriu.</div>`;
  return `<div class="crl-row${expanded?' on':''}">
    <div class="crl-head" onclick="toggleCatRules('${cat.id}')">
      <span class="crl-caret">${expanded?'▾':'▸'}</span>
      <span class="cr-dot cr-dot-lg" style="background:${cat.c}" onclick="event.stopPropagation();openCatEditModal(null,'${cat.id}')" title="Upraviť farbu"></span>
      <span class="crl-name">${emoji}${esc(cat.l)}${inv}</span>
      <span class="crl-badges">
        <span class="crl-badge crl-badge-rules" title="počet pravidiel">${allRules.length} ♢</span>
        ${txc?`<span class="crl-badge crl-badge-tx" title="transakcií — klikni pre filter" onclick="event.stopPropagation();filterByCat('${cat.id}')">${txc}×</span>`:''}
      </span>
      <span class="crl-actions">
        <button class="cr-x cr-add" onclick="event.stopPropagation();openCatEditModal(null,null,'${cat.id}')" title="Pridať podkategóriu">+</button>
        <button class="cr-x" onclick="event.stopPropagation();openCatEditModal(null,'${cat.id}')" title="Upraviť">✎</button>
        <button class="cr-x cr-del" onclick="event.stopPropagation();deleteCat('${cat.id}')" title="Zmazať">✕</button>
      </span>
    </div>
    <div class="crl-body${expanded?' on':''}" id="crb-${cat.id}">
      ${subs.length?`<span class="crl-lbl">Podkategórie</span>${_crSubChips(subs)}`:''}
      <div class="crl-lbl-row"><span class="crl-lbl">Pravidlá ${cntLabel}</span><button class="cr-addrule" onclick="event.stopPropagation();openRuleAdd('${cat.id}')">+ pravidlo</button></div>
      ${ruleRows}
    </div>
  </div>`;
}
function _crOrphanListRow(q,CAT){
  const matchKw=r=> !q || (r.keyword||'').toLowerCase().includes(q);
  const orphans=_orphanRules().filter(x=>matchKw(x.r));
  if(!orphans.length) return '';
  const expanded = q ? true : _catRulesExpanded.has('__orphan__');
  return `<div class="crl-row cr-orphan${expanded?' on':''}">
    <div class="crl-head" onclick="toggleCatRules('__orphan__')">
      <span class="crl-caret">${expanded?'▾':'▸'}</span>
      <span class="cr-dot cr-dot-lg" style="background:var(--red)"></span>
      <span class="crl-name">⚠ Pravidlá bez platnej kategórie</span>
      <span class="crl-badges"><span class="crl-badge" style="color:var(--red);border-color:var(--red)">${orphans.length}</span></span>
    </div>
    <div class="crl-body${expanded?' on':''}" id="crb-__orphan__">
      <div class="crl-lbl-row"><span class="crl-lbl">Oprav cez ✎ alebo zmaž</span></div>
      ${orphans.map(x=>_crRuleRow(x.r,x.gi,'__orphan__',CAT,q)).join('')}
    </div>
  </div>`;
}

// ── GRID dlaždica ──
function _crGridCard(cat){
  const allRules=_rulesForCat(cat.id);
  const txc=_txCountForCat(cat.id);
  const emoji=cat.emoji?`<span class="crg-emoji">${esc(cat.emoji)}</span>`:'';
  const inv=cat.isInvestment?'💹':'';
  return `<div class="crg-card" onclick="openCrPanel('${cat.id}')" title="Otvoriť detail">
    <div class="crg-top"><span class="crg-dot" style="background:${cat.c}"></span>${emoji}</div>
    <div class="crg-name">${esc(cat.l)} ${inv}</div>
    <div class="crg-meta">${txc} ${_plSk(txc,'transakcia','transakcie','transakcií')}</div>
    <div class="crg-meta">${allRules.length} ${_plSk(allRules.length,'pravidlo','pravidlá','pravidiel')}</div>
  </div>`;
}

function renderCatGrid(){
  const host=document.getElementById('cat-grid'); if(!host) return;
  const catd=getCatD(); const roots=catd.filter(c=>!c.parentId); const CAT=getCAT();
  const q=_crSearch.trim().toLowerCase();
  document.querySelectorAll('.cr-viewtoggle .cr-vt').forEach(btn=>btn.classList.toggle('on',btn.dataset.v===_crView));

  if(_crView==='grid'){
    host.className='cat-grid cr-gridmode';
    const matchCard=cat=> !q || cat.l.toLowerCase().includes(q) || _rulesForCat(cat.id).some(x=>(x.r.keyword||'').toLowerCase().includes(q));
    let cards=roots.filter(matchCard).map(_crGridCard).join('');
    const orph=_orphanRules().filter(x=>!q||(x.r.keyword||'').toLowerCase().includes(q));
    if(orph.length) cards+=`<div class="crg-card crg-orphan" onclick="openCrPanel('__orphan__')" title="Pravidlá bez platnej kategórie">
        <div class="crg-top"><span class="crg-dot" style="background:var(--red)"></span>⚠</div>
        <div class="crg-name">Bez kategórie</div>
        <div class="crg-meta">${orph.length} ${_plSk(orph.length,'pravidlo','pravidlá','pravidiel')}</div>
        <div class="crg-meta">vyžaduje opravu</div></div>`;
    host.innerHTML=cards||`<div class="empty-state">${q?'Žiadne kategórie zodpovedajúce hľadaniu.':'Žiadne kategórie.'}</div>`;
  } else {
    host.className='cat-grid cr-listmode';
    let rows=roots.map(cat=>_crListRow(cat,catd,CAT,q)).join('');
    rows+=_crOrphanListRow(q,CAT);
    host.innerHTML=rows||`<div class="empty-state">${q?'Žiadne pravidlá zodpovedajúce hľadaniu.':'Žiadne kategórie.'}</div>`;
  }
  _crRefreshPanel();
}

// rozbalenie list-riadku bez plného re-renderu
function toggleCatRules(rootId){
  if(_crSearch.trim()) return;
  const body=document.getElementById('crb-'+rootId); if(!body) return;
  const open=body.classList.toggle('on');
  if(open)_catRulesExpanded.add(rootId); else _catRulesExpanded.delete(rootId);
  const row=body.closest('.crl-row'); if(row) row.classList.toggle('on',open);
  const caret=row?.querySelector('.crl-caret'); if(caret) caret.textContent=open?'▾':'▸';
}

function setCrView(v){
  _crView=v; try{ localStorage.setItem('fintb_crView',v); }catch(e){}
  if(v==='list') closeCrPanel();
  renderCatGrid();
}

// ── Výsuvný panel (grid view) ──
function openCrPanel(catId){
  _crPanelCat=catId; renderCrPanel(catId);
  document.getElementById('cr-panel-bg')?.classList.add('on');
  const p=document.getElementById('cr-panel'); if(p){ p.classList.add('on'); p.setAttribute('aria-hidden','false'); }
}
function closeCrPanel(){
  _crPanelCat=null;
  document.getElementById('cr-panel-bg')?.classList.remove('on');
  const p=document.getElementById('cr-panel'); if(p){ p.classList.remove('on'); p.setAttribute('aria-hidden','true'); }
}
function _crRefreshPanel(){
  if(!_crPanelCat) return;
  if(_crPanelCat==='__orphan__'){ if(_orphanRules().length===0){ closeCrPanel(); return; } }
  else if(!getCAT()[_crPanelCat]){ closeCrPanel(); return; }
  renderCrPanel(_crPanelCat);
}
function renderCrPanel(catId){
  const inner=document.getElementById('cr-panel-inner'); if(!inner) return;
  const CAT=getCAT();
  if(catId==='__orphan__'){
    const orphans=_orphanRules();
    inner.innerHTML=`<div class="crp-head">
        <span class="cr-dot cr-dot-lg" style="background:var(--red)"></span>
        <span class="crp-title">⚠ Bez kategórie</span>
        <button class="crp-close" onclick="closeCrPanel()" title="Zavrieť">✕</button>
      </div>
      <div class="crp-body">
        <div class="crp-sec"><div class="crp-sec-hd"><span>Pravidlá (${orphans.length})</span></div>
        ${orphans.map(x=>_crRuleRow(x.r,x.gi,'__orphan__',CAT,'')).join('')||'<div class="cr-norules">Žiadne.</div>'}</div>
      </div>`;
    return;
  }
  const cat=CAT[catId]; if(!cat){ closeCrPanel(); return; }
  const catd=getCatD(); const subs=catd.filter(c=>c.parentId===catId);
  const allRules=_rulesForCat(catId); const txc=_txCountForCat(catId);
  const emoji=cat.emoji?`<span class="cr-emo">${esc(cat.emoji)}</span>`:'';
  inner.innerHTML=`<div class="crp-head">
      <span class="cr-dot cr-dot-lg" style="background:${cat.c}" onclick="openCatEditModal(null,'${catId}')" title="Upraviť farbu"></span>
      <span class="crp-title">${emoji}${esc(cat.l)}</span>
      <button class="cr-x" onclick="openCatEditModal(null,'${catId}')" title="Upraviť kategóriu">✎</button>
      <button class="crp-close" onclick="closeCrPanel()" title="Zavrieť">✕</button>
    </div>
    <div class="crp-meta">
      ${txc?`<span class="crl-badge crl-badge-tx" onclick="filterByCat('${catId}')" title="zobraziť transakcie">${txc}× ${_plSk(txc,'transakcia','transakcie','transakcií')}</span>`:'<span class="crl-badge crl-badge-rules">0 transakcií</span>'}
      <span class="crl-badge crl-badge-rules">${allRules.length} ${_plSk(allRules.length,'pravidlo','pravidlá','pravidiel')}</span>
    </div>
    <div class="crp-body">
      <div class="crp-sec">
        <div class="crp-sec-hd"><span>Podkategórie</span><button class="cr-addrule" onclick="openCatEditModal(null,null,'${catId}')">+ pridať</button></div>
        ${subs.length?_crSubChips(subs):'<div class="cr-norules">Žiadne podkategórie.</div>'}
      </div>
      <div class="crp-sec">
        <div class="crp-sec-hd"><span>Pravidlá (${allRules.length})</span><button class="cr-addrule" onclick="openRuleAdd('${catId}')">+ pridať</button></div>
        ${allRules.map(x=>_crRuleRow(x.r,x.gi,catId,CAT,'')).join('')||'<div class="cr-norules">Žiadne pravidlá.</div>'}
      </div>
    </div>`;
}

// vyhľadávanie pravidiel
function catRulesSearch(v){ _crSearch=v||''; renderCatGrid(); }

// prehadzovanie pravidiel v rámci kategórie/podstromu — premietne sa do globálneho poradia
function moveRule(ruleId,dir){
  const gi=rules.findIndex(r=>r.id===ruleId); if(gi<0) return;
  const cat=rules[gi].category;
  const root=getCatParentId(cat)||cat||'__orphan__';
  const CAT=getCAT();
  const set = root==='__orphan__' ? null : new Set([root,...getSubcatIds(root)]);
  const idxs=[]; rules.forEach((r,i)=>{ const ok = set? set.has(r.category) : (!r.category||!CAT[r.category]); if(ok) idxs.push(i); });
  const pos=idxs.indexOf(gi); const tpos=pos+dir;
  if(tpos<0||tpos>=idxs.length) return;
  const neighbor=idxs[tpos];
  const [r]=rules.splice(gi,1);
  const ni = neighbor>gi ? neighbor-1 : neighbor;
  if(dir<0) rules.splice(ni,0,r); else rules.splice(ni+1,0,r);
  if(set) _catRulesExpanded.add(root); else _catRulesExpanded.add('__orphan__');
  saveD(); renderCatGrid();
}

// pridanie pravidla cez modal (prefCatId voliteľne predvyplní kategóriu)
function openRuleAdd(prefCatId){
  _editRuleId=null;
  const m=document.getElementById('m-rule-edit');
  const t=m.querySelector('.mt'); if(t) t.textContent='Nové pravidlo';
  document.getElementById('rule-kw').value='';
  document.getElementById('re-field').value='any';
  document.getElementById('re-amt-op').value='';
  const av=document.getElementById('re-amt-val'); av.value=''; av.style.display='none';
  document.getElementById('rule-cat').innerHTML=buildCatSelectHtml(prefCatId||'',true);
  document.getElementById('re-splatka').checked=false;
  m.classList.add('on');
  setTimeout(()=>document.getElementById('rule-kw').focus(),80);
}

function addCustomCat(){ openCatEditModal(); }

function deleteCat(id){
  const catd=getCatD(); const cat=catd.find(c=>c.id===id); if(!cat) return;
  const subs=getSubcatIds(id);
  // Fallback: deleting a subcat -> its parent; deleting a root (incl. with subs) -> Nezaradené
  const parentId=getCatParentId(id);
  const fb=subs.length?null:(parentId||null);
  if(subs.length){
    if(!confirm(`Kategória "${cat.l}" má ${subs.length} podkategóri${subs.length===1?'u':subs.length<5?'e':'í'}.

OK = zmazať aj s podkategóriami (transakcie → Nezaradené)
Zrušiť = zrušiť mazanie`)) return;
  } else {
    const dest=fb?(getCAT()[fb]?.l||'rodičovskú kategóriu'):'Nezaradené';
    if(!confirm(`Zmazať kategóriu "${cat.l}"? Transakcie budú preradené na: ${dest}.`)) return;
  }
  const removeIds=[id,...subs];
  const removedSet=new Set(removeIds);
  // Safe removal — splice len na nájdenom indexe (findIndex=-1 by zmazal poslednú builtin kategóriu)
  removeIds.forEach(cid=>{
    const bi=BUILTIN_CATS.findIndex(c=>c.id===cid);
    if(bi>=0) BUILTIN_CATS.splice(bi,1);
    customCats=customCats.filter(c=>c.id!==cid);
  });
  // Reassign transactions: direct categories AND split parts (orphan splits by zmizli z pivotu)
  TX.concat(deletedTX).forEach(tx=>{
    if(removedSet.has(tx.category)){ tx.category=fb; if(!fb) tx.categoryLocked=undefined; }
    if(tx.splits?.length) tx.splits.forEach(sp=>{ if(removedSet.has(sp.category)) sp.category=fb; });
  });
  // Clean dangling references
  budgetLimits=budgetLimits.filter(l=>!removedSet.has(l.catId));
  const rulesBefore=rules.length;
  rules=rules.filter(r=>!removedSet.has(r.category));
  const droppedRules=rulesBefore-rules.length;
  recurDefs.forEach(r=>{ if(removedSet.has(r.category)) r.category=null; });
  removeIds.forEach(cid=>_pivotExpandedParents.delete(cid));
  saveD(); renderCatGrid(); initRuleCatSelect(); updateFilters();
  if(typeof renderRules==='function') renderRules();
  if(droppedRules) alert(`Zmazan${droppedRules===1?'é bolo aj 1 pravidlo':'ých bolo aj '+droppedRules+' pravidiel'} priraden${droppedRules===1?'é':'ých'} tejto kategórii.`);
}

function restoreBuiltinCats(){
  if(!confirm('Vymazať všetky kategórie a obnoviť predvolené? Vlastné kategórie budú zmazané. Transakcie s vlastnými kategóriami budú preradené na "Ostatné".')) return;
  // Clear everything
  BUILTIN_CATS.length = 0;
  customCats = [];
  // Remap any orphaned categories to 'ostatne'
  const defaults = [
    {id:'potraviny',l:'Potraviny',c:'#52d97a',builtin:true},
    {id:'doprava',l:'Doprava',c:'#5ea8d8',builtin:true},
    {id:'restauracie',l:'Reštaurácie',c:'#f0a040',builtin:true},
    {id:'nakupy',l:'Nákupy',c:'#9d74d6',builtin:true},
    {id:'byvanie',l:'Bývanie',c:'#56b3c0',builtin:true},
    {id:'zdravie',l:'Zdravie',c:'#e05c5c',builtin:true},
    {id:'zabava',l:'Zábava',c:'#c87dd4',builtin:true},
    {id:'cestovanie',l:'Cestovanie',c:'#60d4b0',builtin:true},
    {id:'sluzby',l:'Služby',c:'#d47a9a',builtin:true},
    {id:'sporenie',l:'Sporenie',c:'#7ab85e',builtin:true},
    {id:'ostatne',l:'Ostatné',c:'#4a6070',builtin:true},
  ];
  defaults.forEach(d => BUILTIN_CATS.push(d));
  const validIds = new Set(defaults.map(d=>d.id));
  TX.forEach(tx => { if(tx.category && !validIds.has(tx.category)) tx.category = 'ostatne'; });
  saveD(); renderCatGrid(); initRuleCatSelect(); updateBadges();
}

async function importCats(inp){
  const f=inp.files[0]; if(!f)return; inp.value='';
  try{
    const txt=await new Promise(res=>{const r=new FileReader();r.onload=e=>res(e.target.result);r.readAsText(f,'utf-8');});
    const rows=txt.trim().split('\n').map(l=>csvRow(l));
    let added=0;
    for(const row of rows){
      const name=(row[0]||'').trim(); if(!name||name.toLowerCase()==='kategória'||name.toLowerCase()==='category')continue;
      const color=row[1]?.trim()||('#'+Math.floor(Math.random()*0xffffff).toString(16).padStart(6,'0'));
      if(getCatD().find(c=>c.l.toLowerCase()===name.toLowerCase()))continue;
      const id='cat_'+name.toLowerCase().replace(/\s+/g,'_').replace(/[^a-z0-9_]/g,'')+'_'+Math.random().toString(36).slice(2,5);
      customCats.push({id,l:name,c:color,builtin:false}); added++;
    }
    saveD(); renderCatGrid(); initRuleCatSelect();
    alert(`Importovaných ${added} kategórií.`);
  }catch(e){alert('Chyba: '+e.message);}
}

function addRule(){
  const kw=(document.getElementById('r-kw').value||'').trim().toLowerCase();
  if(!kw){alert('Zadaj kľúčové slovo');return;}
  const field=document.getElementById('r-field').value;
  const category=document.getElementById('r-cat').value;
  const amtOp=document.getElementById('r-amt-op')?.value||'';
  const amtVal=amtOp?parseFloat(document.getElementById('r-amt-val')?.value)||0:null;
  const isSplatka=document.getElementById('r-splatka')?.checked||undefined;
  rules.unshift({id:'r_'+Math.random().toString(36).slice(2), keyword:kw, field, category, source:'vlastné',
    amtOp:amtOp||undefined, amtVal:amtVal||undefined, isSplatka:isSplatka||undefined});
  document.getElementById('r-kw').value='';
  document.getElementById('r-amt-op').value='';
  document.getElementById('r-amt-val').style.display='none';
  if(document.getElementById('r-splatka')) document.getElementById('r-splatka').checked=false;
  saveD(); renderRules();
}

let _editRuleId=null;
function openRuleEdit(id){
  const r=rules.find(x=>x.id===id);if(!r)return;
  _editRuleId=id;
  const _mt=document.querySelector('#m-rule-edit .mt'); if(_mt)_mt.textContent='Upraviť pravidlo';
  document.getElementById('rule-kw').value=r.keyword||'';
  document.getElementById('re-field').value=r.field||'any';
  document.getElementById('re-amt-op').value=r.amtOp||'';
  const amtVal=document.getElementById('re-amt-val');
  amtVal.value=r.amtVal||'';
  amtVal.style.display=r.amtOp?'':'none';
  document.getElementById('rule-cat').innerHTML=buildCatSelectHtml(r.category,true);
  document.getElementById('re-splatka').checked=!!r.isSplatka;
  document.getElementById('m-rule-edit').classList.add('on');
  setTimeout(()=>document.getElementById('rule-kw').focus(),80);
}
function saveRuleEdit(){
  const kw=(document.getElementById('rule-kw').value||'').trim().toLowerCase();
  if(!kw){alert('Zadaj kľúčové slovo');return;}
  const amtOp=document.getElementById('re-amt-op').value;
  const patch={
    keyword:kw,
    field:document.getElementById('re-field').value,
    category:document.getElementById('rule-cat').value,
    amtOp:amtOp||undefined,
    amtVal:amtOp?parseFloat(document.getElementById('re-amt-val').value)||undefined:undefined,
    isSplatka:document.getElementById('re-splatka').checked||undefined
  };
  if(_editRuleId){
    const r=rules.find(x=>x.id===_editRuleId);
    if(r) Object.assign(r,patch);
  } else {
    // nové pravidlo na vrchol = najvyššia precedencia (konzistentné s pôvodným správaním)
    rules.unshift(Object.assign({id:'r_'+Math.random().toString(36).slice(2),source:'vlastné'},patch));
  }
  cm('m-rule-edit');saveD();renderRules();
}

function deleteRule(id){
  rules=rules.filter(r=>r.id!==id);
  saveD(); renderRules();
}

function migrateManualCats(){
  let locked=0, skipped=0, alreadyLocked=0;
  TX.forEach(tx=>{
    if(!tx.category){return;} // no category → nothing to lock
    if(tx.categoryLocked){alreadyLocked++;return;} // already locked
    const match=_matchRule(tx);
    if(!match || match.category!==tx.category){
      // No rule OR rule assigns different cat → was manually set → lock
      tx.categoryLocked=true;
      locked++;
    } else {
      // Rule assigns same cat → assume auto-categorized → leave unlocked
      skipped++;
    }
  });
  saveD();renderTx();
  alert(`Hotovo!\n\n🔒 ${locked} transakcií uzamknutých (ručná kategória)\n⚙ ${skipped} preskočených (zhoduje sa s pravidlom — ponechané ako auto)\n✓ ${alreadyLocked} už bolo uzamknutých`);
}

function _matchRule(tx){
  const f={
    merchant:(tx.merchantOverride||tx.merchant||'').toLowerCase(),
    description:(tx.description||'').toLowerCase(),
    place:(tx.place||'').toLowerCase(),
    info:(tx.info||'').toLowerCase(),
    iban:(tx.iban||'').toLowerCase(),
    vs:(tx.vs||'').toLowerCase(),
    ref:(tx.ref||'').toLowerCase(),
    type:(tx.type||'').toLowerCase(),
  };
  f.any=Object.values(f).join(' ');
  for(const r of rules){
    const hay=r.field==='any'?f.any:(f[r.field]??f.any);
    if(!hay.includes(r.keyword.toLowerCase()))continue;
    if(r.amtOp&&r.amtVal){
      const absAmt=Math.abs(tx.amount);
      if(r.amtOp==='lt'&&absAmt>=r.amtVal)continue;
      if(r.amtOp==='gt'&&absAmt<=r.amtVal)continue;
      if(r.amtOp==='eq'&&Math.abs(absAmt-r.amtVal)>0.005)continue;
    }
    return {category:r.category, isSplatka:r.isSplatka};
  }
  return null;
}

function reapplyRules(){
  const catMap=getCAT();
  let changed=0;
  const conflicts=[]; // {tx, matchedCat, matchedSplatka}

  TX.forEach(tx=>{
    const match=_matchRule(tx);
    if(!match) return;
    if(tx.categoryLocked && match.category!==tx.category){
      // Collect conflict — don't apply yet
      conflicts.push({tx, matchedCat:match.category, matchedSplatka:match.isSplatka});
      return;
    }
    // No lock or same category — apply directly
    if(match.category!==tx.category){tx.category=match.category;changed++;}
    if(match.isSplatka!==undefined&&tx.source==='credit_card') tx.isSplatka=match.isSplatka||undefined;
  });
  saveD();

  if(conflicts.length>0){
    showConflictModal(conflicts, changed);
  } else {
    alert(`Hotovo — ${changed} transakcií preradených.`);
    renderRules(); renderTx();
  }
}

let _rapConflicts=[];
function showConflictModal(conflicts, alreadyChanged){
  _rapConflicts=conflicts;
  const catMap=getCAT();

  // Group bar by target category
  const byTarget={};
  conflicts.forEach(({matchedCat})=>{
    const lbl=catMap[matchedCat]?.l||'Nezaradené';
    byTarget[lbl]=(byTarget[lbl]||0)+1;
  });
  const groupBar=document.getElementById('rap-group-bar');
  groupBar.innerHTML=Object.entries(byTarget).map(([lbl,cnt])=>
    `<button class="btn" style="font-size:10px;padding:3px 9px" onclick="rapSelectByTarget('${escA(lbl)}')">
      Všetky → ${lbl} <span style="color:var(--acc);margin-left:3px">${cnt}</span>
    </button>`
  ).join('')+
  `<button class="btn" style="font-size:10px;padding:3px 9px;margin-left:auto;color:var(--mu)" onclick="rapSelectAll(true)">Všetky ✓</button>
   <button class="btn" style="font-size:10px;padding:3px 9px;color:var(--mu)" onclick="rapSelectAll(false)">Zrušiť výber</button>`;

  // Build list
  const list=document.getElementById('rap-list');
  list.innerHTML=conflicts.map(({tx,matchedCat},i)=>{
    const fromCat=catMap[tx.category];
    const toCat=catMap[matchedCat];
    const fromClr=fromCat?.c||'var(--mu)';
    const toClr=toCat?.c||'var(--mu)';
    const fromLbl=fromCat?.l||'Nezaradené';
    const toLbl=toCat?.l||'Nezaradené';
    const d=eDate(tx)||tx.date;
    const ds=d?(d.getDate()+'.'+(d.getMonth()+1)+'.'+d.getFullYear()):'';
    const merchant=tx.merchantOverride||tx.merchant||tx.description||'—';
    return`<label style="display:flex;align-items:center;gap:10px;padding:8px 12px;border-bottom:1px solid var(--bd);cursor:pointer;transition:background .1s" 
        onmouseover="this.style.background='rgba(94,168,216,.05)'" onmouseout="this.style.background=''"
        data-target="${catMap[matchedCat]?.l||''}">
      <input type="checkbox" data-idx="${i}" onchange="rapUpdateCount()" style="accent-color:var(--acc);width:15px;height:15px;flex-shrink:0">
      <div style="flex:1;min-width:0">
        <div style="font-size:11px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${merchant}</div>
        <div style="font-size:10px;color:var(--mu)">${ds} · ${Math.abs(tx.amount).toFixed(2).replace('.',',')} €</div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;white-space:nowrap;font-size:11px">
        <span style="color:${fromClr};background:${fromClr}18;padding:2px 7px;border-radius:3px">${fromLbl}</span>
        <span style="color:var(--mu)">→</span>
        <span style="color:${toClr};background:${toClr}18;padding:2px 7px;border-radius:3px">${toLbl}</span>
      </div>
      <button onclick="event.preventDefault();openDet('${tx.id}')" title="Otvoriť detail" 
        style="background:transparent;border:none;color:var(--mu);cursor:pointer;font-size:12px;padding:2px 4px">⧉</button>
    </label>`;
  }).join('');

  rapUpdateCount();
  document.getElementById('m-reapply').dataset.alreadyChanged=alreadyChanged;
  document.getElementById('m-reapply').classList.add('on');
}

function rapUpdateCount(){
  const checked=document.querySelectorAll('#rap-list input[type=checkbox]:checked').length;
  const total=_rapConflicts.length;
  document.getElementById('rap-sel-count').textContent=`Vybraté: ${checked} z ${total}`;
}

function rapSelectAll(val){
  document.querySelectorAll('#rap-list input[type=checkbox]').forEach(cb=>cb.checked=val);
  rapUpdateCount();
}

function rapSelectByTarget(label){
  document.querySelectorAll('#rap-list label').forEach(lbl=>{
    const cb=lbl.querySelector('input[type=checkbox]');
    if(cb) cb.checked=(lbl.dataset.target===label);
  });
  rapUpdateCount();
}

function applySelectedConflicts(){
  const catMap=getCAT();
  let applied=0;
  document.querySelectorAll('#rap-list input[type=checkbox]:checked').forEach(cb=>{
    const i=parseInt(cb.dataset.idx);
    const {tx,matchedCat,matchedSplatka}=_rapConflicts[i];
    tx.category=matchedCat;
    tx.categoryLocked=undefined; // unlock — pravidlo teraz zaberá automaticky
    if(matchedSplatka!==undefined&&tx.source==='credit_card') tx.isSplatka=matchedSplatka||undefined;
    applied++;
  });
  saveD();
  cm('m-reapply');
  const prev=parseInt(document.getElementById('m-reapply').dataset.alreadyChanged||0);
  alert(`Hotovo — ${prev+applied} transakcií preradených, ${_rapConflicts.length-applied} ručných zachovaných.`);
  renderRules(); renderTx();
}

async function importRules(inp){
  const f=inp.files[0]; if(!f)return;
  inp.value='';
  try{
    let rows=[];
    if(f.name.endsWith('.csv')){
      const txt=await new Promise(res=>{const r=new FileReader();r.onload=e=>res(e.target.result);r.readAsText(f,'utf-8');});
      rows=txt.trim().split('\n').map(l=>csvRow(l));
    }else{
      const buf=await new Promise(res=>{const r=new FileReader();r.onload=e=>res(e.target.result);r.readAsArrayBuffer(f);});
      const wb=XLSX.read(new Uint8Array(buf),{type:'array'});
      const ws=wb.Sheets[wb.SheetNames[0]];
      rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''});
    }
    let added=0;
    // Expect: col0=keyword, col1=category (by name or id)
    for(const row of rows){
      if(!row||!row[0])continue;
      const kw=String(row[0]).trim().toLowerCase(); if(!kw||kw==='kľúčové slovo'||kw==='keyword')continue;
      const catRaw=String(row[1]||'').trim().toLowerCase();
      const cat=getCatD().find(c=>c.id===catRaw||c.l.toLowerCase()===catRaw);
      if(!cat)continue;
      if(!rules.find(r=>r.keyword===kw&&r.category===cat.id)){
        rules.push({id:'r_'+Math.random().toString(36).slice(2),keyword:kw,field:'any',category:cat.id,source:'import'});
        added++;
      }
    }
    saveD(); renderRules();
    alert(`Importovaných ${added} pravidiel.`);
  }catch(e){alert('Chyba: '+e.message);}
}

