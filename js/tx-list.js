
function _renderTxBankTabs(){
  const host=document.getElementById('tx-bank-tabs'); if(!host)return;
  if(!accounts.length){ host.style.display='none'; host.innerHTML=''; if(_txBankFilter!=='tatra')_txBankFilter='tatra'; return; }
  if(_txBankFilter!=='tatra' && _txBankFilter!=='__all' && !accounts.find(a=>a.id===_txBankFilter)) _txBankFilter='tatra';
  host.style.display='';
  const tabs=[{id:'tatra',name:'Tatra banka'},...accounts.map(a=>({id:a.id,name:a.name})),{id:'__all',name:'Všetko'}];
  // v177: čipy z pilotu Analýzy (.chip.sel = vybraný účet), zostatok v mono (.chip-n)
  host.innerHTML=tabs.map(t=>{
    const bal=t.id==='__all'?null:accountBalance(t.id);
    return `<button class="chip${_txBankFilter===t.id?' sel':''}" onclick="_txSetBank('${t.id}')">${esc(t.name)}${bal!=null?`<span class="chip-n">${fe(bal)}</span>`:''}</button>`;
  }).join('');
}
function _txSetBank(id){ _txBankFilter=id; _renderTxBankTabs(); renderTx(); }
function renderTx(){
  _renderTxBankTabs();
  if(!TX.length){
    document.getElementById('tx-hd').innerHTML='';
    document.getElementById('tx-bd').innerHTML='<tr><td colspan="8" class="tx-empty">Žiadne transakcie</td></tr>';
    const cb=document.getElementById('tx-cards'); if(cb) cb.innerHTML='<div class="tx-empty">Žiadne transakcie</div>';
    return;
  }
  // Read filters and persist them
  const q=(document.getElementById('tx-q')?.value||'');
  const src=document.getElementById('f-src')?.value||'';
  const cat=document.getElementById('f-cat')?.value||'';
  const mon=document.getElementById('f-mon')?.value||'';
  const typ=document.getElementById('f-typ')?.value||'';
  const tag_f=document.getElementById('f-tag')?.value||'';

  const txFrom=document.getElementById('f-from')?.value||'';
  const txTo=document.getElementById('f-to')?.value||'';
  txFilters={q,src,cat,mon,typ};
  fTx=TX.filter(t=>{
    if(_txBankFilter!=='__all' && txBank(t)!==_txBankFilter)return false;
    if(src&&t.source!==src)return false;
    if(cat==='__null'&&!isGenuinelyUncat(t))return false;
    if(cat&&cat!=='__null'){
      // Include transactions in selected category OR any of its subcategories
      const _fCatIds=new Set([cat,...getSubcatIds(cat)]);
      if(!_fCatIds.has(t.category))return false;
    }
    if(mon&&mKey(eDate(t))!==mon)return false;
    if(typ==='e'&&t.amount>=0)return false;
    if(typ==='i'&&t.amount<0)return false;
    if(typ==='x'&&!t.excluded)return false;
    if(txFrom){const d=eDate(t);if(!d||d<new Date(txFrom))return false;}
    if(txTo){const d=eDate(t);if(!d||d>new Date(txTo+'T23:59:59'))return false;}
    if(q){const s=((t.merchantOverride||t.merchant||'')+(t.description||'')+(t.place||'')+(t.iban||'')+(t.info||'')).toLowerCase();if(!s.includes(q.toLowerCase()))return false;}
    if(tag_f&&!(t.tags||[]).includes(tag_f))return false;
    return true;
  }).sort((a,b)=>(eDate(b)||b.date)-(eDate(a)||a.date));
  document.getElementById('txcnt').textContent=fTx.length+' txn';
  updateUncatBadge();
  txPage=1; txLoadedCount=txPgSize; renderTxPage(); renderPgBtns();
}
// Hlavička tabuľky — volá ju renderTxPage, aby v hromadnom režime sedel stĺpec so zaškrtávatkom
function _renderTxHead(cv){
  document.getElementById('tx-hd').innerHTML=(bulkMode?'<th class="tx-chk"></th>':'')+cv.map(c=>{
    const w=colWidths[c.id]; const wSt=w?`width:${w}px;`:'';
    const sticky=c.id==='amount'||c.id==='cat';
    return`<th${sticky?' class="sticky-r"':''} data-col="${c.id}"${wSt?` style="${wSt}"`:''}>${c.l}<span class="cr" onpointerdown="startColResize(event,'${c.id}')"></span></th>`;
  }).join('');
}

// Kategória-chip (zdieľané tabuľkou aj mobilnými kartami) — vracia vnútro bez <td>
function _catChipInner(tx){
  if(isDebtLink(tx)){
    const lnkd=debtLinkAmount(tx);
    const rem=tx.amount-lnkd;
    const n=getDebtLinks(tx).length;
    const lbl=rem>0.01?`↩ Vrátka(${n}) +${fabs(rem)}`:(n>1?`↩ Vrátky (${n})`:'↩ Vrátka');
    return`<span class="cat-qb dl">${lbl}</span>`;
  }
  if(tx.splits&&tx.splits.length){
    const catD=getCatD();
    const splitsSum=tx.splits.reduce((s,sp)=>s+Math.abs(sp.amount),0);
    const effAmt=splittableTotal(tx);
    const inconsistent=splitsSum>effAmt+0.01;
    const dots=tx.splits.map(s=>{
      const c=catD.find(c=>c.id===s.category);
      return`<span class="cat-dot" style="background:${c?.c||'var(--mu)'}" title="${esc(c?.l||'Nezaradené')}: ${fabs(s.amount)}"></span>`;
    }).join('');
    const col=inconsistent?'var(--red)':'var(--acc2)';
    const warn=inconsistent?'⚠ ':'';
    return`<span class="cat-qb" style="border-color:${col};color:${col}" onclick="event.stopPropagation();openCatPicker('${tx.id}',this)">${warn}✂ ${dots}</span>`;
  }
  const catForRow=getCatD().find(c=>c.id===tx.category);
  const parentCatForRow=catForRow?.parentId?getCatD().find(p=>p.id===catForRow.parentId):null;
  const lbl=catForRow?(parentCatForRow?`${parentCatForRow.l} › ${catForRow.l}`:catForRow.l):'Nezaradené';
  const clr=catForRow?catForRow.c:'var(--mu)';
  const emojiPfx=catForRow?.emoji?`<span class="cat-emo">${catForRow.emoji}</span>`:'';
  const lkIco=tx.categoryLocked?'<span class="cat-lk" title="Ručne nastavená">🔒</span>':'';
  return`<span class="cat-qb" style="border-color:${clr};color:${clr}" onclick="event.stopPropagation();openCatPicker('${tx.id}',this)">${emojiPfx}${lbl}${lkIco}</span>`;
}
function _txStatusBadges(tx){
  // v177: .tx-badge + modifikátor nesie farbu (sh zdieľaná · dl vrátka · ms rozdelenie v čase · tp presun · ex vylúčená)
  return (tx.shared?.people?.length?`<span class="tx-badge sh">÷ zdieľaná</span>`:'')
    +(isDebtLink(tx)?`<span class="tx-badge dl">↩ vrátka</span>`:'')
    +(tx.monthSplitPart?`<span class="tx-badge ms">📅 ${esc(tx.monthSplitPart)}</span>`:'')
    +(tx.transferPair?`<span class="tx-badge tp">↔ presun</span>`:(tx.excluded?`<span class="tx-badge ex">⊘ vylúčená</span>`:''));
}
function _txTagBadges(tx){
  return (tx.tags||[]).map(tag=>`<span class="tx-tag">🏷 ${esc(tag)}</span>`).join('');
}
// Mobilná karta transakcie (div-based — Chrome Android nepodporuje flex na <tr>)
function _txCardHTML(tx){
  const name=tx.merchantOverride||(tx.iban&&ibanNames[tx.iban])||tx.merchant||'—';
  const sub=tx.noteOverride||tx.place||tx.description||'';
  const dateStr=fd(tx.dateOverride||tx.date);
  const dateFlag=tx.dateOverride?' ✎':'';
  const srcLbl=tx.source==='account'?'účet':'karta';
  const amtCls=tx.amount>=0?'pos':'neg';
  const amtStr=(tx.amount>=0?'+':'')+tx.amount.toFixed(2).replace('.',',')+' €';
  const isSel=bulkSelected.has(tx.id);
  const catForRow=getCatD().find(c=>c.id===tx.category);
  const accent=catForRow?.c||'var(--bd)';
  const click=bulkMode?`onclick="_bulkToggle('${tx.id}')"`:`onclick="openDet('${tx.id}')"`;
  const checkbox=bulkMode?`<input type="checkbox" class="txc-chk" ${isSel?'checked':''}>`:'';
  return`<div class="tx-card${isSel?' sel':''}" data-txid="${tx.id}" style="--tc:${accent}" ${click}>
    <div class="txc-row1">
      ${checkbox}
      <span class="txc-name">${esc(name)}</span>
      <span class="txc-amt ${amtCls}">${amtStr}</span>
    </div>
    <div class="txc-meta"><span class="txc-date">${dateStr}${dateFlag}</span><span>· ${srcLbl}</span>${_txStatusBadges(tx)}</div>
    ${sub?`<div class="txc-sub">${esc(sub)}</div>`:''}
    <div class="txc-cat">${_catChipInner(tx)}${_txTagBadges(tx)}</div>
  </div>`;
}

function renderTxPage(){
  _txLongPressInit();
  // When using numbered pagination, show only that page's slice
  const start=(txPage-1)*txPgSize;
  // If txPage>1 we are in pagination mode; otherwise show up to txLoadedCount (load-more mode)
  const showCount = txPage>1 ? txPgSize : Math.max(txLoadedCount, txPgSize);
  const pageStart = txPage>1 ? start : 0;
  const pg=fTx.slice(pageStart, pageStart+showCount);
  const cv=COLS_DEF.filter(c=>visCols.includes(c.id));
  _renderTxHead(cv);
  document.getElementById('tx-bd').innerHTML=pg.map(tx=>{
    const catForRow=getCatD().find(c=>c.id===tx.category);
    let cells=cv.map(col=>{
      const _cell=(()=>{
      if(col.id==='date'){
        const d=tx.dateOverride||tx.date;
        const flag=tx.dateOverride?` <span class="tx-flag" title="Ručne zmenený dátum">✎</span>`:'';
        return`<td class="td">${fd(d)}${flag}</td>`;
      }
      if(col.id==='main'){
        const d=tx.merchantOverride||(tx.iban&&ibanNames[tx.iban])||tx.merchant||'—';
        const s=tx.noteOverride||tx.place||tx.description||'';
        const tags=_txStatusBadges(tx);
        const txTagBadges=_txTagBadges(tx);
        return`<td><div class="tm"><span class="tm-name">${esc(d)}</span>${tags}${txTagBadges}</div>${s?`<div class="ts">${esc(s)}</div>`:''}</td>`;
      }
      if(col.id==='recipient')return`<td class="ts">${esc(tx.merchant||'—')}</td>`;
      // texty z výpisu → esc() (rovnako ako názov a poznámka)
      if(col.id==='info')return`<td class="ts">${esc(tx.info||'—')}</td>`;
      if(col.id==='place')return`<td class="ts">${esc(tx.place||'—')}</td>`;
      if(col.id==='iban')return`<td class="ts">${esc(tx.iban||'—')}</td>`;
      if(col.id==='vs')return`<td class="ts">${esc(tx.vs||'—')}</td>`;
      if(col.id==='ref')return`<td class="ts">${esc(tx.ref||'—')}</td>`;
      if(col.id==='source')return`<td><span class="src ${tx.source}">${tx.source==='account'?'účet':'karta'}</span></td>`;
      if(col.id==='cat'){
        return`<td class="sticky-r">${_catChipInner(tx)}</td>`;
      }
      if(col.id==='amount')return`<td class="ta sticky-r ${tx.amount>=0?'pos':'neg'}">${tx.amount>=0?'+':''}${tx.amount.toFixed(2).replace('.',',')} €</td>`;
      return'<td>—</td>';
      })();
      return _cell.replace('<td',`<td data-col="${col.id}"`); // data-col → mobil skrýva podľa identity, nie pozície (B13)
    }).join('');
    const rowBg=catForRow?.c?`background:${catForRow.c}08`:'background:transparent';
    const isSel=bulkSelected.has(tx.id);
    if(bulkMode){
      cells=`<td class="tx-chk"><input type="checkbox" ${isSel?'checked':''}></td>`+cells;
    }
    const rowClick=bulkMode?`onclick="_bulkToggle('${tx.id}')"`:`onclick="openDet('${tx.id}')"`;
    const rowCls=(tx.shared?.people?.length?'tx-shared':isDebtLink(tx)?'tx-debtlink':tx.excluded?'tx-excluded':'')+(isSel?' sel':'');
    return`<tr data-txid="${tx.id}" class="${rowCls.trim()}" style="${rowBg}" ${rowClick}>${cells}</tr>`;
  }).join('')||`<tr><td colspan="${cv.length+(bulkMode?1:0)}" class="tx-empty">Filtru nezodpovedá žiadna transakcia</td></tr>`;
  // Mobilné karty — rovnaké dáta, iný layout (CSS rozhodne, čo sa zobrazí)
  const cardBox=document.getElementById('tx-cards');
  if(cardBox) cardBox.innerHTML=pg.length?pg.map(tx=>_txCardHTML(tx)).join(''):'<div class="tx-empty">Filtru nezodpovedá žiadna transakcia</div>';
}


function deleteTxById(id){
  const tx=TX.find(t=>t.id===id);if(!tx)return;
  detId=id;deleteTx();
}

function renderPgBtns(){
  const tot=Math.ceil(fTx.length/txPgSize);
  const lmWrap=document.getElementById('load-more-wrap');
  const pgBtns=document.getElementById('pg-btns');
  // Load-more mode (page 1 only): show "Zobraziť viac" if more records exist
  if(txPage===1){
    const shown=Math.min(txLoadedCount,fTx.length);
    const hasMore=shown<fTx.length;
    if(lmWrap){
      lmWrap.style.display=hasMore?'block':'none';
      const btn=lmWrap.querySelector('button');
      if(btn)btn.textContent=`Zobraziť viac ↓ (${shown} / ${fTx.length})`;
    }
    // Show page buttons only if user navigated to a page
    pgBtns.innerHTML='';
    return;
  }
  // Numbered pagination mode
  if(lmWrap)lmWrap.style.display='none';
  if(tot<=1){pgBtns.innerHTML='';return;}
  let h='';
  const fr=Math.max(1,txPage-3),to=Math.min(tot,txPage+3);
  if(fr>1)h+=`<button class="pgb" onclick="gP(1)">1</button><span class="pg-ell">…</span>`;
  for(let i=fr;i<=to;i++)h+=`<button class="pgb ${i===txPage?'on':''}" onclick="gP(${i})">${i}</button>`;
  if(to<tot)h+=`<span class="pg-ell">…</span><button class="pgb" onclick="gP(${tot})">${tot}</button>`;
  pgBtns.innerHTML=h;
}
function gP(n){txPage=n;txLoadedCount=txPgSize;renderTxPage();renderPgBtns();window.scrollTo({top:document.getElementById('pg-transactions')?.offsetTop||0,behavior:'smooth'});}
function txLoadMore(){
  // Accumulate: show more records on top of already shown
  txPage=1;
  txLoadedCount=Math.min(txLoadedCount+txPgSize, fTx.length);
  renderTxPage(); renderPgBtns();
}
function setCat(id,cat){const tx=TX.find(t=>t.id===id);if(tx){tx.category=cat||null;tx.categoryLocked=cat?true:undefined;saveD();updateBadges();}}

