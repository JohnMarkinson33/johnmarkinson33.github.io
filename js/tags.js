// ==================== TAGS ====================
let excludedTags = new Set();

function getAllTags(){
  const s=new Set();
  TX.forEach(t=>(t.tags||[]).forEach(tag=>s.add(tag)));
  return s;
}

function renderMdTags(tx){
  const chips=document.getElementById('md-tags-chips');
  const inp=document.getElementById('md-tag-inp');
  if(!chips||!inp) return;
  chips.innerHTML=(tx.tags||[]).map(tag=>
    `<span style="display:inline-flex;align-items:center;gap:3px;background:var(--acc)22;border:1px solid var(--acc)55;border-radius:10px;padding:2px 8px;font-size:10px;font-weight:600;color:var(--acc2)">
      🏷 ${esc(tag)}
      <span class="tag-x" onmousedown="event.preventDefault();removeTag('${escA(tag)}');event.stopPropagation()" style="cursor:pointer;color:var(--mu);margin-left:2px;font-size:12px;line-height:1">×</span>
    </span>`
  ).join('');
  inp.value='';
  updateTagFilter();
  renderExclTagChips();
}

function addTag(tag){
  // uses detId global — always refers to currently open transaction
  tag=(tag||'').trim();
  if(!tag||!detId) return;
  const tx=TX.find(t=>t.id===detId); if(!tx) return;
  if(!tx.tags) tx.tags=[];
  if(tx.tags.includes(tag)) return;
  tx.tags.push(tag);
  saveD();
  renderMdTags(tx);
}

function removeTag(tag){
  if(!detId) return;
  const tx=TX.find(t=>t.id===detId); if(!tx||!tx.tags) return;
  tx.tags=tx.tags.filter(t=>t!==tag);
  if(!tx.tags.length) delete tx.tags;
  saveD();
  renderMdTags(tx);
  if(excludedTags.delete(tag)) saveD();
  renderExclTagChips();
}

function tagAddFromInput(){
  const inp=document.getElementById('md-tag-inp'); if(!inp) return;
  const val=inp.value.trim();
  if(val){addTag(val); inp.value=''; document.getElementById('md-tag-ac').style.display='none';}
  inp.focus();
}

function tagAC(inp){
  const val=(inp.value||'').trim();
  const ac=document.getElementById('md-tag-ac'); if(!ac) return;
  const tx=detId?TX.find(t=>t.id===detId):null;
  const existing=new Set(tx?.tags||[]);
  const valL=val.toLowerCase();
  const all=[...getAllTags()].filter(t=>!existing.has(t)&&(!val||t.toLowerCase().includes(valL)));
  const opts=val&&!existing.has(val)?[...new Set([val,...all])].slice(0,8):all.slice(0,8);
  if(!opts.length){ac.style.display='none';return;}
  ac.style.display='block';
  ac.innerHTML=opts.map(t=>{
    const isNew=!getAllTags().has(t);
    return`<div onmousedown="event.preventDefault();addTag('${escA(t)}');document.getElementById('md-tag-ac').style.display='none'"
      style="padding:6px 10px;cursor:pointer;font-size:11px;border-bottom:1px solid var(--bd)"
      onmouseover="this.style.background='var(--s2)'" onmouseout="this.style.background=''">
      🏷 ${t}${isNew?` <span style="color:var(--mu);font-size:9px">nový</span>`:''}
    </div>`;
  }).join('');
}

function tagKD(e){
  if(e.key==='Enter'){
    e.preventDefault(); e.stopPropagation();
    tagAddFromInput();
  } else if(e.key===','){
    e.preventDefault();
    tagAddFromInput();
  } else if(e.key==='Escape'){
    document.getElementById('md-tag-ac').style.display='none';
  }
}

function updateTagFilter(){
  const sel=document.getElementById('f-tag'); if(!sel) return;
  const cur=sel.value;
  const tags=[...getAllTags()].sort();
  sel.innerHTML='<option value="">Všetky tagy</option>'+
    tags.map(t=>`<option value="${esc(t)}"${t===cur?' selected':''}>${esc(t)}</option>`).join('');
}

// 1b: tagy prítomné v aktuálne zvolenom období pivotu (rok / rok+mesiac) → počet TX
function _tagsInPeriod(){
  const counts={};
  TX.forEach(t=>{
    const d=eDate(t); if(!d) return;
    if(d.getFullYear()!==anYear) return;
    if(anView==='monthly' && d.getMonth()!==anMonth) return;
    if(isCCRepayment(t)) return; // konzistentné s pivotom
    (t.tags||[]).forEach(tag=>{ counts[tag]=(counts[tag]||0)+1; });
  });
  return counts;
}

function renderExclTagChips(){
  const el=document.getElementById('an-excl-tags'); if(!el) return;
  const counts=_tagsInPeriod();
  const inPeriod=Object.keys(counts);
  // tagy v období + aktuálne vylúčené (aj mimo obdobia — nech ich vieš odznačiť)
  const tagsToShow=[...new Set([...inPeriod, ...excludedTags])].sort((a,b)=>(counts[b]||0)-(counts[a]||0)||a.localeCompare(b));
  if(!tagsToShow.length){ el.innerHTML='<span class="chip-empty">Žiadne tagy v tomto období</span>'; return; }
  el.innerHTML=tagsToShow.map(tag=>{
    const active=excludedTags.has(tag);
    const cnt=counts[tag]||0;
    const inThis=cnt>0;
    const meta=inThis?`<span class="chip-n">${cnt}</span>`:`<span class="chip-n" style="font-style:italic">mimo</span>`;
    const ttl=inThis?(active?'Zahrnúť späť do výpočtu':'Vylúčiť z výpočtu ('+cnt+' tx v tomto období)'):'Vylúčený tag mimo zvoleného obdobia — klikni pre zahrnutie';
    return `<span class="chip${active?' on':''}${inThis?'':' off'}" onclick="toggleExclTag('${escA(tag)}',this)" title="${ttl}">${esc(tag)}${meta}</span>`;
  }).join('');
}

function toggleExclTag(tag){
  if(excludedTags.has(tag)) excludedTags.delete(tag);
  else excludedTags.add(tag);
  saveD();
  renderExclTagChips();
  renderPivot();
}

// ── Tag Report ────────────────────────────────────────────────────
let _activeTagTags = new Set(); // multi-select tags in tag report
let _pivotExpandedParents = new Set(); // expanded parent cats in pivot table
let _pivotCompact = true; // mobil: default len Kategória + ∑ (na desktope CSS pravidlo neúčinkuje)
function togglePivotCompact(){ _pivotCompact=!_pivotCompact; renderPivot(); }
let _expandedTagCats = new Set(); // which category bars are expanded
let _tagSearch=''; // filter pre tag selektor
let _tagSelExpanded=false; // zobraziť všetky tagy vs top-N
let _expandedTagIncCats = new Set(); // which income category bars are expanded
const TAG_PALETTE=['#4a9fd4','#e05c5c','#50c8a0','#f59e0b','#a78bfa','#fb7185'];
function _tagColor(tag,allTags){return TAG_PALETTE[allTags.indexOf(tag)%TAG_PALETTE.length];}

// ── SPRÁVA TAGOV (záložka Dáta → Tagy) ─────────────────────────────
let _tgEditing=null;
function _tagUsage(name){ let n=0; for(const t of TX){ if((t.tags||[]).includes(name)) n++; } return n; }

function renderTagManager(){
  const host=document.getElementById('tag-manager'); if(!host) return;
  const tags=[...getAllTags()].sort((a,b)=>a.localeCompare(b,'sk'));
  if(!tags.length){ host.innerHTML='<div class="empty-state">Zatiaľ žiadne tagy. Pridávaj ich v detaile transakcie alebo hromadne v Transakciách.</div>'; _tgEditing=null; return; }
  const rows=tags.map(tag=>{
    const cnt=_tagUsage(tag);
    const excl=excludedTags.has(tag);
    if(tag===_tgEditing){
      return `<div class="tg-row tg-editing">
        <input type="text" id="tg-rename-inp" class="tg-inp" value="${esc(tag)}" onkeydown="tgRenameKey(event)">
        <button class="tg-ok" onclick="tgConfirmRename()" title="Uložiť">✓</button>
        <button class="cr-x" onclick="tgCancelRename()" title="Zrušiť">✕</button>
        <span class="tg-hint">Premenuj na existujúci tag = zlúčenie</span>
      </div>`;
    }
    const others=tags.filter(t=>t!==tag);
    const mergeSel = others.length?`<select class="tg-merge" title="Zlúčiť tento tag do iného" onchange="if(this.value){tgMerge('${escA(tag)}',this.value);}">
        <option value="">🔗 zlúčiť…</option>
        ${others.map(t=>`<option value="${escA(t)}">${esc(t)}</option>`).join('')}
      </select>`:'';
    return `<div class="tg-row">
      <span class="tg-name">${esc(tag)}</span>
      <button class="tg-cnt" title="zobraziť transakcie s týmto tagom" onclick="filterByTag('${escA(tag)}')">${cnt}×</button>
      <button class="tg-excl${excl?' on':''}" onclick="toggleExclTag('${escA(tag)}');renderTagManager()" title="${excl?'Zahrnúť späť do analýzy':'Vylúčiť z analýzy'}">${excl?'🚫 vylúčený':'⊘ vylúčiť z analýzy'}</button>
      <button class="cr-x" onclick="tgStartRename('${escA(tag)}')" title="Premenovať">✎</button>
      ${mergeSel}
      <button class="cr-x cr-del" onclick="tgDelete('${escA(tag)}')" title="Zmazať tag zo všetkých transakcií">✕</button>
    </div>`;
  }).join('');
  host.innerHTML=`<div class="tg-info">Spolu <strong>${tags.length}</strong> ${tags.length===1?'tag':(tags.length<5?'tagy':'tagov')}. Premenovanie/zlúčenie/zmazanie sa prejaví naprieč všetkými transakciami.</div><div class="tg-list">${rows}</div>`;
}

function tgStartRename(tag){ _tgEditing=tag; renderTagManager(); setTimeout(()=>{const i=document.getElementById('tg-rename-inp'); if(i){i.focus();i.select();}},40); }
function tgCancelRename(){ _tgEditing=null; renderTagManager(); }
function tgRenameKey(e){ if(e.key==='Enter'){e.preventDefault();tgConfirmRename();} else if(e.key==='Escape'){e.preventDefault();tgCancelRename();} }
function tgConfirmRename(){
  const inp=document.getElementById('tg-rename-inp'); if(!inp) return;
  const old=_tgEditing, nw=(inp.value||'').trim();
  _tgEditing=null;
  if(!old){ renderTagManager(); return; }
  if(!nw){ alert('Názov tagu nemôže byť prázdny.'); renderTagManager(); return; }
  if(nw===old){ renderTagManager(); return; }
  const exists=getAllTags().has(nw);
  if(exists && !confirm(`Tag „${nw}" už existuje — premenovaním sa „${old}" zlúči doň. Pokračovať?`)){ renderTagManager(); return; }
  renameTag(old,nw);
}

// premenovanie/zlúčenie: oldName → newName naprieč TX aj deletedTX (+ excludedTags, _activeTagTags)
function renameTag(oldName,newName){
  newName=(newName||'').trim(); if(!newName||newName===oldName) return;
  const apply=arr=>arr.forEach(tx=>{
    if(!tx.tags||!tx.tags.length) return;
    if(!tx.tags.includes(oldName)) return;
    tx.tags=[...new Set(tx.tags.map(t=>t===oldName?newName:t))];   // map + dedupe (zlúčenie)
    if(!tx.tags.length) delete tx.tags;
  });
  apply(TX); apply(deletedTX);
  if(excludedTags.delete(oldName)) excludedTags.add(newName);
  if(_activeTagTags.delete(oldName)) _activeTagTags.add(newName);
  saveD(); _afterTagChange();
}
function tgMerge(src,dst){
  if(!dst||src===dst) { renderTagManager(); return; }
  if(!confirm(`Zlúčiť tag „${src}" do „${dst}"? Všetky transakcie s „${src}" dostanú „${dst}".`)){ renderTagManager(); return; }
  renameTag(src,dst);
}
function tgDelete(name){
  const cnt=_tagUsage(name);
  if(!confirm(`Zmazať tag „${name}"${cnt?` z ${cnt} transakci${cnt===1?'e':(cnt<5?'í':'í')}`:''}? Transakcie zostanú, odstráni sa len tag.`)) return;
  const strip=arr=>arr.forEach(tx=>{
    if(!tx.tags) return;
    const before=tx.tags.length;
    tx.tags=tx.tags.filter(t=>t!==name);
    if(tx.tags.length!==before && !tx.tags.length) delete tx.tags;
  });
  strip(TX); strip(deletedTX);
  excludedTags.delete(name); _activeTagTags.delete(name);
  saveD(); _afterTagChange();
}
// po zmene tagov prerenderuj všetko závislé
function _afterTagChange(){
  renderTagManager();
  try{ updateTagFilter(); }catch(e){}
  try{ if(typeof renderTxPage==='function') renderTxPage(); }catch(e){}
  try{ if(typeof updateBadges==='function') updateBadges(); }catch(e){}
  try{
    if(document.getElementById('pg-analyza')?.classList.contains('on')){
      renderExclTagChips();
      const tr=document.getElementById('an-tag-report');
      if(tr && tr.style.display!=='none') renderTagReport(); else renderPivot();
    }
  }catch(e){}
}


// Poznámka "z [hrubá]" keď sa môj podiel líši od hrubej sumy (zdieľané/split)
function _shareNote(shareAbs, grossAbs){ return Math.abs(shareAbs-grossAbs)>0.01 ? `<span style="font-size:9px;color:var(--mu);font-weight:400">z ${fabs(grossAbs)}</span> ` : ''; }
function renderTagReport(){
  const wrap=document.getElementById('an-tag-report'); if(!wrap) return;
  document.getElementById('an-drill').style.display='none';
  wrap.style.display='block';
  const CAT=getCAT();
  try {

  const allTags=[...getAllTags()].sort();
  if(!allTags.length){
    wrap.innerHTML='<div style="color:var(--mu);padding:30px;text-align:center;font-size:12px">Žiadne tagy. Pridaj ich v detaile transakcií (✎ v zozname transakcií).</div>';
    return;
  }
  _activeTagTags=new Set([..._activeTagTags].filter(t=>allTags.includes(t)));
  if(!_activeTagTags.size) _activeTagTags.add(allTags[0]);

  if(_activeTagTags.size>1){
    _renderTagReportMulti([..._activeTagTags],allTags,CAT,wrap,_buildTagSelector(allTags));
    return;
  }

  const tag=[..._activeTagTags][0];
  const _pr=_periodRange(); // v175: tag report ide podľa obdobia Analýzy
  const txs=TX.filter(t=>(t.tags||[]).includes(tag)&&_inRng(t,_pr)&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t))
    .sort((a,b)=>(eDate(a)||a.date)-(eDate(b)||b.date));

  if(!txs.length){
    wrap.innerHTML=_buildTagSelector(allTags)+'<div style="color:var(--mu);padding:30px;text-align:center;font-size:var(--fs-md)">Tag „'+esc(tag)+'" nemá v tomto období žiadne transakcie. <button class="chip" onclick="_setPeriodPreset(\'all\')">Zobraziť všetko</button></div>';
    return;
  }
  // ── Stats ─────────────────────────────────────────────────────
  const _sp=sumSpendParts(txs.filter(t=>t.amount<0)); const spent=_sp.spend, saved=_sp.saved; // v174: sporenie/investície nie sú spotreba
  const income=txs.filter(t=>t.amount>0).reduce((s,t)=>s+txMyAmount(t),0);
  const dates=txs.map(t=>eDate(t)||t.date).filter(Boolean).sort((a,b)=>a-b);
  const firstD=dates[0], lastD=dates[dates.length-1];
  const daySpan=firstD&&lastD?Math.max(1,Math.round((lastD-firstD)/(1000*60*60*24))+1):1;
  const isLong=daySpan>90;
  const isMed=daySpan>14&&daySpan<=90;
  const periodLabel=isLong?`${Math.round(daySpan/30)} mes.`:isMed?`${Math.round(daySpan/7)} týž.`:`${daySpan} dní`;
  const avgLabel=isLong?`${fabs(spent/Math.max(1,daySpan/30))}/mes`:isMed?`${fabs(spent/Math.max(1,daySpan/7))}/týž`:`${fabs(spent/daySpan)}/deň`;
  const dateRange=firstD&&lastD?fd(firstD)+(daySpan>1?' – '+fd(lastD):''):'';

  // ── Category breakdown ────────────────────────────────────────
  const catBreak={};
  txs.filter(t=>t.amount<0).forEach(t=>{
    getTxCatAmounts(t).forEach(({category,amount})=>{
      if(amount<0&&!isNotSpendCat(category)){const cid=category||'__none';catBreak[cid]=(catBreak[cid]||0)+Math.abs(amount);}
    });
  });
  const catEntries=Object.entries(catBreak).sort((a,b)=>b[1]-a[1]);
  const maxCatVal=catEntries[0]?.[1]||1;
  const catIncBreak={};
  txs.filter(t=>t.amount>0).forEach(t=>{getTxCatAmounts(t).forEach(({category,amount})=>{if(amount>0){const cid=category||'__inc';catIncBreak[cid]=(catIncBreak[cid]||0)+amount;}});});
  const catIncEntries=Object.entries(catIncBreak).sort((a,b)=>b[1]-a[1]);
  const maxCatIncVal=catIncEntries[0]?.[1]||1;

  // ── Time grouping (auto-granularity) ─────────────────────────
  const getGroupKey=d=>{
    if(!d) return '?';
    if(isLong) return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    if(isMed){
      const day=d.getDate(), mo=d.getMonth()+1, yr=d.getFullYear();
      const wk=Math.ceil(day/7);
      return yr+'-'+String(mo).padStart(2,'0')+'-W'+wk;
    }
    return localDateKey(d);
  };
  const getGroupLabel=k=>{
    if(isLong){const[y,m]=k.split('-');return MO_NAMES[parseInt(m)-1]+' '+y.slice(2);}
    if(isMed){const[y,m,w]=k.split('-');return MO_NAMES[parseInt(m)-1].slice(0,3)+' '+w;}
    const[y,m,d]=k.split('-');return parseInt(d)+'.'+parseInt(m)+'.';
  };

  const groups={};
  txs.forEach(t=>{
    const d=eDate(t)||t.date; if(!d) return;
    const k=getGroupKey(d);
    if(!groups[k]) groups[k]={label:getGroupLabel(k),txs:[],spent:0,income:0};
    groups[k].txs.push(t);
    if(t.amount<0) groups[k].spent+=txSpendParts(t).spend;
    else groups[k].income+=txMyAmount(t);
  });
  const groupKeys=Object.keys(groups).sort();

  // ── Selector chips (multi-select) ──────────────────────────────
  const selectorHtml=_buildTagSelector(allTags);

  // ── Header card ───────────────────────────────────────────────
  const isExcl=excludedTags.has(tag);
  const headerHtml=`<div style="background:var(--s2);border-radius:10px;padding:16px;margin-bottom:14px;border:1px solid var(--bd)">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;margin-bottom:14px">
      <div>
        <div style="font-size:18px;font-weight:700;color:var(--acc2)">🏷 ${esc(tag)}</div>
        <div style="font-size:11px;color:var(--mu);margin-top:2px">${dateRange}</div>
      </div>
      <button onclick="toggleExclTag('${escA(tag)}');renderTagReport()" 
        style="font-size:10px;padding:4px 10px;border-radius:5px;border:1px solid ${isExcl?'var(--red)':'var(--bd)'};background:${isExcl?'rgba(224,92,92,.1)':'transparent'};color:${isExcl?'var(--red)':'var(--mu)'};cursor:pointer">
        ${isExcl?'✓ Vylúčený z prepočtu':'⊘ Vylúčiť z prepočtu'}
      </button>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:10px">
      ${spent?`<div style="text-align:center;padding:8px;background:var(--s1);border-radius:8px">
        <div style="font-size:9px;color:var(--mu);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Spotreba</div>
        <div style="font-size:16px;font-weight:700;font-family:var(--M);color:var(--red)">−${fabs(spent)}</div>
      </div>`:''}
      ${saved>0.005?`<div style="text-align:center;padding:8px;background:var(--s1);border-radius:8px">
        <div style="font-size:9px;color:var(--mu);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Odložené</div>
        <div style="font-size:16px;font-weight:700;font-family:var(--M);color:var(--mu)">${fabs(saved)}</div>
      </div>`:''}
      ${income?`<div style="text-align:center;padding:8px;background:var(--s1);border-radius:8px">
        <div style="font-size:9px;color:var(--mu);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Príjmy</div>
        <div style="font-size:16px;font-weight:700;font-family:var(--M);color:var(--grn)">+${fabs(income)}</div>
      </div>`:''}
      <div style="text-align:center;padding:8px;background:var(--s1);border-radius:8px">
        <div style="font-size:9px;color:var(--mu);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Trvanie</div>
        <div style="font-size:16px;font-weight:700;font-family:var(--M);color:var(--txt)">${periodLabel}</div>
      </div>
      ${spent?`<div style="text-align:center;padding:8px;background:var(--s1);border-radius:8px">
        <div style="font-size:9px;color:var(--mu);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Priemer</div>
        <div style="font-size:16px;font-weight:700;font-family:var(--M);color:var(--txt)">${avgLabel}</div>
      </div>`:''}
    </div>
  </div>`;

  // ── Category bars ─────────────────────────────────────────────
  const catHtml=catEntries.length?`
    <div style="background:var(--s2);border-radius:10px;padding:14px;margin-bottom:14px;border:1px solid var(--bd)">
      <div style="font-size:10px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.8px;margin-bottom:12px">Kategórie</div>
      ${catEntries.map(([cid,amt])=>{
        const c=CAT[cid]; const pct=Math.round(amt/spent*100);
        const barPct=Math.round(amt/maxCatVal*100);
        const expanded=_expandedTagCats.has(cid);
        const catTxs=txs.filter(t=>t.amount<0&&getTxCatAmounts(t).some(x=>x.category===cid&&x.amount<0))
          .sort((a,b)=>(eDate(b)||b.date)-(eDate(a)||a.date));
        const txRows=catTxs.map(t=>{
          const shareAbs=Math.abs(getTxCatAmounts(t).filter(x=>x.category===cid).reduce((s,x)=>s+x.amount,0));
          const grossAbs=t.splits?.length ? Math.abs(t.splits.filter(s=>s.category===cid).reduce((s,x)=>s+x.amount,0)) : Math.abs(t.amount);
          return `
          <div onclick="openDet('${t.id}')" style="display:flex;align-items:center;gap:8px;padding:5px 8px;cursor:pointer;border-radius:4px;margin:1px 0" 
            onmouseover="this.style.background='var(--s1)'" onmouseout="this.style.background=''">
            <span style="font-size:10px;color:var(--mu);flex-shrink:0;min-width:55px">${fd(eDate(t)||t.date)}</span>
            <span style="font-size:11px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.merchantOverride||t.merchant||'—')}</span>
            <span style="font-size:11px;font-family:var(--M);flex-shrink:0;text-align:right">${_shareNote(shareAbs,grossAbs)}<span style="color:var(--red)">−${fabs(shareAbs)}</span></span>
          </div>`;}).join('');
        return`<div style="margin-bottom:10px">
          <div onclick="_expandedTagCats.has('${cid}')?_expandedTagCats.delete('${cid}'):_expandedTagCats.add('${cid}');renderTagReport()" 
            style="cursor:pointer;padding:4px 0" onmouseover="this.style.opacity='.8'" onmouseout="this.style.opacity='1'">
            <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px">
              <span style="color:${c?.c||'var(--mu)'};font-weight:600">${c?.l||'Nezaradené'} <span style="font-size:9px;color:var(--mu)">${catTxs.length}×</span></span>
              <span style="font-family:var(--M)">${fabs(amt)} <span style="color:var(--mu)">${pct}%</span> ${expanded?'▴':'▾'}</span>
            </div>
            <div style="height:8px;background:var(--s1);border-radius:4px;overflow:hidden">
              <div style="height:100%;width:${barPct}%;background:${c?.c||'var(--mu)'};border-radius:4px;transition:width .3s"></div>
            </div>
          </div>
          ${expanded?`<div style="padding:4px 0 4px 8px;border-left:2px solid ${c?.c||'var(--mu)'}44;margin-top:4px;margin-left:4px">${txRows}</div>`:''}
        </div>`;
      }).join('')}
    </div>`:'';

  // ── Charts (canvas) ──────────────────────────────────────────
  const chartHtml=`<div style="display:grid;grid-template-columns:${catEntries.length?'1fr 1fr':'1fr'};gap:12px;margin-bottom:14px">
    ${catEntries.length?`<div style="background:var(--s2);border-radius:10px;padding:14px;border:1px solid var(--bd);position:relative">
      <div style="font-size:10px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.8px;margin-bottom:8px">Podiel kategórií</div>
      <canvas id="tr-pie-cv" height="160" style="width:100%;display:block"></canvas>
      <div id="tr-pie-tip" style="display:none;position:absolute;background:var(--s1);border:1px solid var(--bd);border-radius:5px;padding:6px 10px;font-size:11px;pointer-events:none;z-index:10;white-space:nowrap;box-shadow:0 2px 8px #0006"></div>
    </div>`:''}
    ${groupKeys.length>1?`<div style="background:var(--s2);border-radius:10px;padding:14px;border:1px solid var(--bd);position:relative">
      <div style="font-size:10px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.8px;margin-bottom:8px">Výdavky v čase</div>
      <canvas id="tr-bar-cv" height="150" style="width:100%;display:block"></canvas>
      <div id="tr-bar-tip" style="display:none;position:absolute;background:var(--s1);border:1px solid var(--bd);border-radius:5px;padding:6px 10px;font-size:11px;pointer-events:none;z-index:10;white-space:nowrap;box-shadow:0 2px 8px #0006"></div>
    </div>`:''}
  </div>`;

  // ── Transactions grouped ──────────────────────────────────────
  const txGroupHtml=`
    <div style="background:var(--s2);border-radius:10px;padding:14px;border:1px solid var(--bd)">
      <div style="font-size:10px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.8px;margin-bottom:10px">Transakcie</div>
      ${groupKeys.slice().reverse().map(k=>{
        const g=groups[k];
        return`<div style="margin-bottom:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid var(--bd);margin-bottom:6px">
            <span style="font-size:11px;font-weight:700;color:var(--txt)">${g.label}</span>
            <span style="font-size:10px;font-family:var(--M);color:${g.spent>0?'var(--red)':'var(--grn)'}">
              ${g.spent>0?'−'+fabs(g.spent):''}${g.income>0?' +'+fabs(g.income):''}
            </span>
          </div>
          ${g.txs.sort((a,b)=>(eDate(b)||b.date)-(eDate(a)||a.date)).map(t=>{
            const cat=t.category?CAT[t.category]:null; const neg=t.amount<0;
            return`<div onclick="openDet('${t.id}')" style="display:flex;align-items:center;gap:8px;padding:5px 4px;cursor:pointer;border-radius:4px;margin:1px 0"
              onmouseover="this.style.background='var(--s1)'" onmouseout="this.style.background=''">
              <div style="flex:1;min-width:0">
                <div style="font-size:11px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.merchantOverride||t.merchant||'—')}</div>
                ${t.noteOverride?`<div style="font-size:9px;color:var(--mu)">${esc(t.noteOverride)}</div>`:''}
              </div>
              ${cat?`<span style="font-size:9px;padding:1px 5px;border-radius:3px;background:${cat.c}22;color:${cat.c};flex-shrink:0;white-space:nowrap">${cat.l}</span>`:''}
              <span style="font-family:var(--M);font-size:12px;flex-shrink:0;text-align:right">${_shareNote(Math.abs(txMyAmount(t)),Math.abs(t.amount))}<span style="font-weight:700;color:${neg?'var(--red)':'var(--grn)'}">${neg?'−':'+'}${fabs(Math.abs(txMyAmount(t)))}</span></span>
            </div>`;
          }).join('')}
        </div>`;
      }).join('')}
    </div>`;

  const incTotalAll=catIncEntries.reduce((s,[,a])=>s+a,0)||1;
  const catIncHtml=catIncEntries.length?
    `<div style="background:var(--s2);border-radius:10px;padding:14px;margin-bottom:14px;border:1px solid var(--bd)">
      <div style="font-size:10px;font-weight:700;color:var(--grn);text-transform:uppercase;letter-spacing:.8px;margin-bottom:12px">Príjmy podľa kategórií</div>
      ${catIncEntries.map(([cid,amt])=>{
        const ci=CAT[cid];const l=ci?.l||'Príjmy';const col=ci?.c||'var(--grn)';
        const barPct=Math.round(amt/maxCatIncVal*100);
        const pct=Math.round(amt/incTotalAll*100);
        const expanded=_expandedTagIncCats.has(cid);
        const catTxs=txs.filter(t=>t.amount>0&&getTxCatAmounts(t).some(x=>x.category===cid&&x.amount>0))
          .sort((a,b)=>(eDate(b)||b.date)-(eDate(a)||a.date));
        const txRows=catTxs.map(t=>{
          const parts=getTxCatAmounts(t).filter(x=>x.category===cid&&x.amount>0);
          const shown=parts.reduce((s,x)=>s+x.amount,0);
          return`<div onclick="openDet('${t.id}')" style="display:flex;align-items:center;gap:8px;padding:5px 8px;cursor:pointer;border-radius:4px;margin:1px 0"
            onmouseover="this.style.background='var(--s1)'" onmouseout="this.style.background=''">
            <span style="font-size:10px;color:var(--mu);flex-shrink:0;min-width:55px">${fd(eDate(t)||t.date)}</span>
            <span style="font-size:11px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.merchantOverride||(t.iban&&ibanNames[t.iban])||t.merchant||'—')}</span>
            <span style="font-size:11px;font-family:var(--M);color:var(--grn);flex-shrink:0">+${fabs(shown)}</span>
          </div>`;}).join('');
        return`<div style="margin-bottom:10px">
          <div onclick="_expandedTagIncCats.has('${cid}')?_expandedTagIncCats.delete('${cid}'):_expandedTagIncCats.add('${cid}');renderTagReport()"
            style="cursor:pointer;padding:2px 0" onmouseover="this.style.opacity='.8'" onmouseout="this.style.opacity='1'">
            <div style="display:flex;justify-content:space-between;font-size:10px;margin-bottom:3px">
              <span style="color:${col};font-weight:600">■ ${l} <span style="font-size:9px;color:var(--mu)">${catTxs.length}×</span></span>
              <span style="font-family:var(--M)"><span style="color:var(--grn);font-weight:600">+${fabs(amt)}</span> <span style="color:var(--mu)">${pct}%</span> ${expanded?'▴':'▾'}</span>
            </div>
            <div style="height:5px;background:var(--s3);border-radius:2px"><div style="height:100%;width:${barPct}%;background:${col};border-radius:2px;opacity:.8"></div></div>
          </div>
          ${expanded?`<div style="padding:4px 0 4px 8px;border-left:2px solid ${col}44;margin-top:4px;margin-left:4px">${txRows}</div>`:''}
        </div>`;}).join('')}
    </div>`:'';
  wrap.innerHTML=selectorHtml+headerHtml+chartHtml+catHtml+catIncHtml+txGroupHtml;
  setTimeout(()=>renderTagCharts(catEntries,groupKeys,groups,spent,CAT),0);
  } catch(e) { wrap.innerHTML='<div style="padding:20px;color:var(--red);font-size:11px">Chyba: '+e.message+'</div>'; console.error('TagReport error:',e); }
}


function renderTagCharts(catEntries, groupKeys, groups, totalSpent, CAT){
  const cs=getComputedStyle(document.documentElement);
  const clrMu=cs.getPropertyValue('--mu').trim()||'#6a8399';
  const clrTxt=cs.getPropertyValue('--txt').trim()||'#d0dce8';
  const clrBd=cs.getPropertyValue('--bd').trim()||'#2a3e52';
  const clrS1=cs.getPropertyValue('--s1').trim()||'#111e28';

  // ── PIE CHART ───────────────────────────────────────────────
  const pieCv=document.getElementById('tr-pie-cv');
  const pieTip=document.getElementById('tr-pie-tip');
  if(pieCv&&catEntries.length){
    pieCv.width=pieCv.offsetWidth||pieCv.parentElement?.offsetWidth||280;
    const pw=pieCv.width, ph=pieCv.height;
    const cx=pw/2, cy=ph/2, R=Math.min(pw,ph)/2-10, r=R*0.55;
    const pctx=pieCv.getContext('2d');
    const total=catEntries.reduce((s,[,v])=>s+v,0)||1;

    // Precompute arcs
    const arcs=[]; let angle=-Math.PI/2;
    catEntries.forEach(([cid,amt])=>{
      const sweep=amt/total*Math.PI*2;
      arcs.push({cid,amt,start:angle,end:angle+sweep,c:CAT[cid]?.c||clrMu,l:CAT[cid]?.l||'Nezaradené'});
      angle+=sweep;
    });

    function drawPie(hovIdx){
      pctx.clearRect(0,0,pw,ph);
      arcs.forEach((a,i)=>{
        const isHov=i===hovIdx;
        pctx.beginPath(); pctx.moveTo(cx,cy);
        pctx.arc(cx,cy,isHov?R+4:R,a.start,a.end);
        pctx.closePath();
        pctx.fillStyle=a.c+(isHov?'':'cc');
        pctx.fill();
        if(isHov){pctx.strokeStyle='var(--s2)';pctx.lineWidth=2;pctx.stroke();}
      });
      // Donut hole
      pctx.beginPath(); pctx.arc(cx,cy,r,0,Math.PI*2);
      pctx.fillStyle=cs.getPropertyValue('--s2').trim()||'#1a2c3a'; pctx.fill();
      // Center text
      if(hovIdx<0){
        pctx.fillStyle=clrTxt; pctx.font=`bold 13px sans-serif`; pctx.textAlign='center';
        pctx.fillText(fabs(totalSpent),cx,cy-4);
        pctx.font=`9px sans-serif`; pctx.fillStyle=clrMu;
        pctx.fillText('výdavky',cx,cy+10);
      }
    }
    drawPie(-1);

    function hitPie(e){
      const rect=pieCv.getBoundingClientRect();
      const ex=(e.clientX||e.touches?.[0]?.clientX)-rect.left;
      const ey=(e.clientY||e.touches?.[0]?.clientY)-rect.top;
      const dx=ex-cx, dy=ey-cy, dist=Math.sqrt(dx*dx+dy*dy);
      if(dist<r||dist>R+6) return -1;
      let a=Math.atan2(dy,dx); if(a<-Math.PI/2) a+=Math.PI*2;
      return arcs.findIndex(arc=>a>=arc.start&&a<arc.end);
    }

    makePinnable(pieCv,{
      tipEl:pieTip,
      redrawFn:drawPie,
      hitFn:hitPie,
      tipFn:i=>{if(i<0)return null;const a=arcs[i];const pct=Math.round(a.amt/total*100);return`<span style="color:${a.c}">■</span> <b>${a.l}</b><br>−${fabs(a.amt)} (${pct}%)`;},
      positionFn:(e,rect)=>{const x=(e.clientX||e.touches?.[0]?.clientX)-rect.left;return{left:x>pw/2?x-160:x+12,top:20};},
      borderColorFn:i=>arcs[i]?.c
    });
  }

  // ── BAR CHART ────────────────────────────────────────────────
  const barCv=document.getElementById('tr-bar-cv');
  const barTip=document.getElementById('tr-bar-tip');
  if(barCv&&groupKeys.length>1){
    barCv.width=barCv.offsetWidth||barCv.parentElement?.offsetWidth||280;
    const bw=barCv.width, bh=barCv.height;
    const bctx=barCv.getContext('2d');
    const pL=8,pR=8,pT=10,pB=30;
    const cW=bw-pL-pR, cH=bh-pT-pB;
    const n=groupKeys.length;
    const maxSpent=Math.max(...groupKeys.map(k=>groups[k].spent),1);
    const barW=Math.max(6,Math.floor(cW/n*0.65));
    const step=cW/n;
    const toX=i=>pL+step*i+step/2;
    const toY=v=>pT+cH*(1-v/maxSpent);
    const clrBar=cs.getPropertyValue('--acc').trim()||'#5ea8d8';
    const clrRed=cs.getPropertyValue('--red').trim()||'#e05c5c';

    function drawBars(hovIdx){
      bctx.clearRect(0,0,bw,bh);
      // Grid
      [0.25,0.5,0.75,1].forEach(f=>{
        const y=toY(maxSpent*f);
        bctx.strokeStyle=clrBd; bctx.lineWidth=.5;
        bctx.beginPath(); bctx.moveTo(pL,y); bctx.lineTo(bw-pR,y); bctx.stroke();
        bctx.fillStyle=clrMu; bctx.font='8px sans-serif'; bctx.textAlign='left';
        const v=maxSpent*f; bctx.fillText(v>=1000?Math.round(v/100)/10+'k€':Math.round(v)+'€',pL,y-2);
      });
      // Bars
      groupKeys.forEach((k,i)=>{
        const g=groups[k]; const h=Math.max(2,cH*g.spent/maxSpent);
        const x=toX(i)-barW/2, y=toY(g.spent);
        const isHov=i===hovIdx;
        bctx.fillStyle=isHov?clrRed:clrBar+(isHov?'':'bb');
        bctx.beginPath();
        bctx.roundRect?bctx.roundRect(x,y,barW,h,2):bctx.rect(x,y,barW,h);
        bctx.fill();
      });
      // X labels (smart step)
      const labelStep=Math.ceil(n/8);
      bctx.fillStyle=clrMu; bctx.font='8px sans-serif'; bctx.textAlign='center';
      groupKeys.forEach((k,i)=>{if(i%labelStep===0)bctx.fillText(groups[k].label,toX(i),bh-8);});
    }
    drawBars(-1);

    function hitBar(e){
      const rect=barCv.getBoundingClientRect();
      const ex=(e.clientX||e.touches?.[0]?.clientX)-rect.left;
      let best=-1,bestD=step/2+4;
      groupKeys.forEach((_,i)=>{const d=Math.abs(ex-toX(i));if(d<bestD){bestD=d;best=i;}});
      return best;
    }

    makePinnable(barCv,{
      tipEl:barTip,
      redrawFn:drawBars,
      hitFn:hitBar,
      tipFn:i=>{
        if(i<0)return null;
        const g=groups[groupKeys[i]];
        const catBreakLocal={};
        g.txs.filter(t=>t.amount<0).forEach(t=>{
          getTxCatAmounts(t).forEach(({category,amount})=>{
            if(amount<0){const cid=category||'__none';catBreakLocal[cid]=(catBreakLocal[cid]||0)+Math.abs(amount);}
          });
        });
        const top=Object.entries(catBreakLocal).sort((a,b)=>b[1]-a[1]).slice(0,3)
          .map(([cid,v])=>`<span style="color:${CAT[cid]?.c||clrMu}">■</span> ${CAT[cid]?.l||'Nezar.'} ${fabs(v)}`).join('<br>');
        return`<b>${g.label}</b><br>−${fabs(g.spent)}${g.income?'<br>+'+fabs(g.income)+' príjem':''}${top?'<br><span style="color:'+clrMu+'">─────</span><br>'+top:''}`;
      },
      positionFn:(e,rect)=>{const x=(e.clientX||e.touches?.[0]?.clientX)-rect.left;return{left:x>bw/2?x-175:x+12,top:8};},
      borderColorFn:()=>clrBar
    });
  }
}

