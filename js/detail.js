// ==================== DETAIL MODAL ====================
function openDet(id){
  const tx=TX.find(t=>t.id===id); if(!tx)return;
  detId=id;
  // Reset log snapshot and pending timer for this new detail
  clearTimeout(_detLogTimer); _detLogTimer=null; _detLogSnap=null;
  _renderDetHead(tx);
  // Údaje z banky (zbalené) — suma, zdroj a účtovný dátum sú v hlavičke
  const flds=[
    {l:'Dátum transakcie',v:fd(tx.date)+(tx.dateOverride?' → '+fd(tx.dateOverride)+' ✎':'')+(tx.dateBank?' (banka: '+fd(tx.dateBank)+')':'')},
    {l:'Stav',v:tx.status||'—'},
    {l:'Cyklus (zúčt.)',v:tx.dateProcParsed?fd(tx.dateProcParsed)+' → '+cycMKey(tx)+(tx.dateOverride?' (podľa zmeneného dátumu ✎)':''):'—'},
    {l:'Obchodník (raw)',v:tx.merchant||'—'},
    {l:'Popis transakcie',v:tx.description||'—'},
    {l:'Informácia pre príjemcu',v:tx.info||'—'},
    {l:'Obchodné miesto',v:tx.place||'—'},
    {l:'IBAN',v:tx.iban||'—'},
    {l:'Variabilný symbol',v:tx.vs||'—'},
    {l:'Referencia',v:tx.ref||'—'},
    {l:'Číslo karty',v:tx.cardNo||'—'},
  ].filter(f=>f.v&&f.v!=='—');
  document.getElementById('md-f').innerHTML=flds
    .filter(f=>!detFieldsHidden.has(f.l))
    .map(f=>`<div class="f">
      <div class="fl2">${f.l}</div>
      <div class="fv" style="${f.cls==='pos'?'color:var(--grn)':f.cls==='neg'?'color:var(--red)':''}">${f.v}</div>
    </div>`).join('');
  document.getElementById('md-cat').innerHTML=buildCatSelectHtml(tx.category);
  const lockHint=document.getElementById('md-cat-lock');
  if(lockHint) lockHint.textContent=tx.categoryLocked?'🔒 ručne nastavená':'';
  // Splits: riadok Kategória ukáže súhrn rozdelenia namiesto (nepoužiteľného) selectu
  const splitsEl = document.getElementById('md-splits');
  const catSel = document.getElementById('md-cat');
  const catRow = document.getElementById('md-cat-row');
  catSel.disabled = false; catSel.style.opacity = '';
  if (tx.splits?.length) {
    const CAT = getCAT();
    const splitsSum = tx.splits.reduce((s,sp)=>s+Math.abs(sp.amount),0);
    const effAmt = splittableTotal(tx);
    const inconsistent = splitsSum > effAmt + 0.01;
    catRow.style.display = 'none';
    if (lockHint) lockHint.textContent = '';
    splitsEl.style.display = 'block';
    splitsEl.innerHTML = `<div class="det-split-box${inconsistent?' bad':''}" onclick="detOpenPanel('split')" title="Upraviť rozdelenie">` +
      tx.splits.map(s => {
        const cat = CAT[s.category] || {l:'Nezaradené', c:'var(--mu)'};
        return `<div class="det-split-li"><i style="background:${cat.c}"></i><span>${esc(cat.l)}</span><span class="det-num">${fe(s.amount)}</span></div>`;
      }).join('') +
      `<div class="det-split-ft"><span>✂ rozdelená medzi <span class="det-num">${tx.splits.length}</span> kategórie</span><span class="det-link">${inconsistent?'⚠ ':''}Upraviť</span></div></div>` +
      (inconsistent ? `<div class="det-hint" style="color:var(--red)">⚠ Rozdelenie (${fabs(splitsSum)}) presahuje dostupnú sumu (${fabs(effAmt)}).</div>` : '');
  } else {
    catRow.style.display = '';
    splitsEl.style.display = 'none';
    splitsEl.innerHTML = '';
  }
  // Disable category for full debtLink (no remainder)
  if (isDebtLink(tx)) {
    const rem = tx.amount - debtLinkAmount(tx);
    if (rem <= 0.01) {
      catSel.disabled = true;
      catSel.style.opacity = '0.35';
    }
  }
  document.getElementById('md-mer').value=tx.merchantOverride||'';
  document.getElementById('md-note').value=tx.noteOverride||'';
  // IBAN contact name
  const ibanWrap=document.getElementById('md-iban-name-wrap');
  const ibanNameEl=document.getElementById('md-iban-name');
  if(ibanWrap&&ibanNameEl){
    if(tx.iban){ibanWrap.style.display='block';document.getElementById('md-iban-label').textContent=tx.iban;ibanNameEl.value=ibanNames[tx.iban]||'';}
    else{ibanWrap.style.display='none';ibanNameEl.value='';}
  }
  renderMdTags(tx);  // tags chips
  // isSplatka — only relevant for credit card
  const splatkaRow=document.getElementById('md-splatka-row');
  const splatkaChk=document.getElementById('md-splatka');
  if(splatkaRow&&splatkaChk) splatkaChk.checked=!!tx.isSplatka; // viditeľnosť panelu rieši _detSyncChips
  const splatkaSub=document.getElementById('md-splatka-sub');
  if(splatkaSub) splatkaSub.textContent=tx.source==='credit_card'
    ? 'Zobrazí sa v cykle kreditky pod Splátky, nie Čerpanie.'
    : 'Platba z účtu na kreditku — nepočíta sa do výdavkov ani analýz (výdavky sa rátajú z transakcií na karte).';
  // Shared / debtLink sections
  _openDetShared(tx);
  _openDetGoal(tx);  // 5b-2: priradenie k sporiacemu cieľu
  // Date field
  const dateEl=document.getElementById('md-date');
  const flagEl=document.getElementById('md-date-flag');
  if(tx.dateOverride){
    const d=tx.dateOverride;
    dateEl.value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    flagEl.style.display='inline';
  } else {
    const d=tx.date||new Date();
    dateEl.value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    flagEl.style.display='none';
  }
  // Pokročilé čipy: dostupnosť + otvorené panely (aktívny stav = panel otvorený)
  _detInitPanels(tx);
  _detPos();
  document.getElementById('m-det').classList.add('on');
}
// Ukazovateľ pozície + šípky ←/→ — prepočíta sa aj po úprave (zmena dátumu presunie tx v zozname)
function _detPos(){
  const idx = fTx.findIndex(t=>t.id===detId);
  const posEl = document.getElementById('det-pos');
  if (posEl) posEl.textContent = idx>=0 ? `${idx+1} / ${fTx.length}` : '';
  const prevBtn = document.getElementById('det-prev');
  const nextBtn = document.getElementById('det-next');
  if (prevBtn) prevBtn.disabled = idx<=0;
  if (nextBtn) nextBtn.disabled = idx<0 || idx>=fTx.length-1;
}
function logEdit(tx, field, oldVal, newVal){
  if(String(oldVal??'')===String(newVal??'')) return;
  editLog.unshift({
    ts: new Date().toISOString(),
    txId: tx.id,
    txDesc: tx.merchantOverride||tx.merchant||tx.description||'—',
    txAmt: tx.amount,
    field,
    oldVal: oldVal??'(prázdne)',
    newVal: newVal??'(prázdne)',
  });
}

let _detLogTimer=null;
let _detLogSnap=null; // snapshot of state at last logged point

function _snapDet(tx){
  return {category:tx.category,merchantOverride:tx.merchantOverride,noteOverride:tx.noteOverride,
    dateOverride:tx.dateOverride?.toISOString(),isSplatka:tx.isSplatka};
}

function _doDetLog(tx, before){
  const CAT=getCAT();
  const catName=id=>id?(CAT[id]?.l||id):'Nezaradené';
  const after=_snapDet(tx);
  logEdit(tx,'Kategória',catName(before.category),catName(after.category));
  logEdit(tx,'Obchodník (override)',before.merchantOverride,after.merchantOverride);
  logEdit(tx,'Poznámka',before.noteOverride,after.noteOverride);
  if(after.dateOverride!==before.dateOverride) logEdit(tx,'Dátum override',before.dateOverride?fd(new Date(before.dateOverride)):'—',after.dateOverride?fd(new Date(after.dateOverride)):'—');
  if(after.isSplatka!==before.isSplatka) logEdit(tx,'Splátka KK',before.isSplatka?'áno':'nie',after.isSplatka?'áno':'nie');
  _detLogSnap=after; // update snapshot to current state
  saveD(); // persist the log entry
}

function autoSaveDet(){
  const tx=TX.find(t=>t.id===detId); if(!tx)return;
  // Capture snapshot for logging BEFORE applying changes (only once per "session")
  if(!_detLogSnap) _detLogSnap=_snapDet(tx);
  const snapBefore=_detLogSnap; // will be used by debounced logger

  // Apply changes immediately (save on every keystroke)
  tx.category=document.getElementById('md-cat').value||undefined;
  tx.merchantOverride=document.getElementById('md-mer').value||undefined;
  tx.noteOverride=document.getElementById('md-note').value||undefined;
  const splatkaChk=document.getElementById('md-splatka');
  if(splatkaChk&&_detAvail(tx).splatka) tx.isSplatka=splatkaChk.checked||undefined;
  // Shared — call _refreshLinkedSection immediately after
  if(tx.amount<0){
    const on=document.getElementById('md-shared-on');
    if(on?.checked){
      const people=[...document.querySelectorAll('.shared-person-row')].map(row=>({
        name:_rowPersonName(row),
        amount:parseFloat(row.querySelector('.sp-amount').value)||0
      })).filter(p=>p.name);
      tx.shared=people.length?{people}:undefined;
    } else {
      if(tx.shared) TX.forEach(t=>{
        const links=getDebtLinks(t);
        if(links.some(l=>l.expTxId===tx.id)){
          const keep=links.filter(l=>l.expTxId!==tx.id);
          delete t.debtLink;
          if(keep.length) t.debtLinks=keep; else delete t.debtLinks;
        }
      });
      delete tx.shared;
    }
    _refreshLinkedSection(tx);
  }
  // DebtLinks (income tx) — supports multiple links
  if(tx.amount>0){
    const rowEls=[...document.querySelectorAll('.dl-row')];
    if(rowEls.length){ // editovateľné riadky prítomné → prebuduj z DOM
      const rows=rowEls.map(row=>{
        const pv=row.querySelector('.dl-person')?.value||'';
        const isSelf=pv==='__self__';
        const r={expTxId:row.querySelector('.dl-tx')?.value||'',personName:isSelf?'':pv,amount:parseFloat(row.querySelector('.dl-amount')?.value)||0};
        if(isSelf) r.selfRefund=true;
        return r;
      }).filter(r=>r.expTxId&&(r.personName||r.selfRefund));
      if(rows.length){tx.debtLinks=rows;delete tx.debtLink;}
      else{delete tx.debtLinks;delete tx.debtLink;}
    } // else: kompaktný režim → tx.debtLinks ostávajú (uložené bulk-linkom / _dlRemoveLink)
    _returnMap=null; _selfRefundMap=null; _notSpendSet=null;
    _refreshLinkedSection(tx);
  }
  const dateVal=document.getElementById('md-date').value;
  if(dateVal){
    const nd=new Date(dateVal+'T12:00:00');
    const orig=tx.date;
    if(orig&&(nd.getDate()!==orig.getDate()||nd.getMonth()!==orig.getMonth()||nd.getFullYear()!==orig.getFullYear())){
      tx.dateOverride=nd;
    } else { tx.dateOverride=undefined; }
  }
  saveD(); renderTx(); updateBadges();

  // Debounce logging — only log after 1.2s of no further changes
  clearTimeout(_detLogTimer);
  _detLogTimer=setTimeout(()=>{
    const t2=TX.find(t=>t.id===detId); if(!t2)return;
    _doDetLog(t2,snapBefore);
  },1200);

  const cyEl=document.getElementById('cy-txlist');
  if(cyEl&&cyEl.style.display!=='none') toggleCyTxList(true);
  _renderDetHead(tx); _detSyncChips(); _detPos(); // hlavička + stav čipov + pozícia v zozname
}
function saveDet(){ autoSaveDet(); }

function _setCatLocked(){
  const tx=TX.find(t=>t.id===detId); if(!tx) return;
  const v=document.getElementById('md-cat')?.value||undefined;
  tx.categoryLocked=v?true:undefined;
  saveD();
  const hint=document.getElementById('md-cat-lock');
  if(hint) hint.textContent=tx.categoryLocked?'🔒 ručne nastavená':'';
}

function toggleExcluded(){
  const tx=TX.find(t=>t.id===detId); if(!tx)return;
  tx.excluded=!tx.excluded;
  saveD(); renderTx(); updateBadges();
  _renderDetHead(tx); _detSyncChips();
}

// ── v171: detail transakcie v troch vrstvách ─────────────────────────────────
// Hlavička: kto, koľko, kedy. Suma ide cez txMyAmount (žiadny vlastný výpočet).
function _renderDetHead(tx){
  const t=document.getElementById('md-t'); if(!t) return;
  t.textContent=tx.merchantOverride||tx.merchant||tx.description||'Transakcia';
  const amt=document.getElementById('md-amt');
  amt.textContent=(tx.amount>=0?'+':'')+fe(tx.amount);
  amt.className='det-amt '+(tx.amount>=0?'pos':'neg');
  const my=txMyAmount(tx), myEl=document.getElementById('md-my');
  myEl.innerHTML=Math.abs(my-tx.amount)<=0.005?'':(tx.amount>=0?'tvoj príjem po vrátkach <span class="det-num">+'+fabs(my)+'</span>':'tvoja časť <span class="det-num">'+fabs(my)+'</span>');
  const CAT=getCAT();
  const catTxt=tx.splits?.length?'✂ rozdelená ('+tx.splits.length+')':(tx.category?(CAT[tx.category]?.l||tx.category):'Nezaradené');
  const catCol=(!tx.splits?.length&&tx.category&&CAT[tx.category]?.c)||'var(--mu)';
  const parts=[
    `<span class="det-num">${fd(eDate(tx))}</span>`,
    `<span>${tx.source==='account'?'Bežný účet':'Kreditná karta'}</span>`,
    `<span class="det-catpill"><i style="background:${catCol}"></i>${esc(catTxt)}</span>`,
  ];
  if(tx.monthSplitPart) parts.push(`<span class="det-badge" title="Rozdelená medzi mesiace — zlúčenie cez čip Medzi mesiace">📅 časť <span class="det-num">${esc(String(tx.monthSplitPart))}</span></span>`);
  if(tx.excluded) parts.push('<span class="det-badge warn">⊘ mimo analýz</span>');
  document.getElementById('md-meta').innerHTML=parts.join('<span class="det-dot">·</span>');
  // Zbalená sekcia „Upraviť zobrazenie" ukáže príznak, ak je niečo prepísané (aj počas písania)
  const vf=document.getElementById('md-view-flag');
  if(vf) vf.textContent=(tx.merchantOverride||tx.dateOverride)?'✎ upravené':'';
}

// Otvorené panely pokročilých funkcií pre aktuálne otvorenú transakciu.
// Všetky čipy majú rovnaký vzor: klik = rozbaliť/zbaliť panel pod čipmi.
let _detOpen=new Set();
function _detAvail(tx){
  // Moduly (rozhodnutie 3): vypnutý modul skryje ovládanie — okrem tx, ktorá už je priradená
  return {
    shared: tx.amount<0,
    debt:   tx.amount>0,
    split:  true,
    months: true,
    excl:   true,
    // v178: aj platba z účtu na kreditku (heuristika isCCRepayment ju nemusí spoznať)
    splatka:tx.source==='credit_card' || tx.amount<0 || !!tx.isSplatka,
    rule:   true,
    goal:   !!modules.goals || !!_txGoal(tx.id),
    recur:  !!modules.recurring,
  };
}
function _detActive(tx){
  return {
    shared: !!tx.shared?.people?.length,
    debt:   getDebtLinks(tx).length>0,
    split:  !!tx.splits?.length,
    months: !!tx.monthSplitGroup,
    excl:   !!tx.excluded,
    splatka:!!tx.isSplatka,
    goal:   !!_txGoal(tx.id),
  };
}
// Panely, ktorých obsah sa skladá pri otvorení (editor nesmie prepisovať rozpísaný stav pri každej zmene)
function _detRenderPanel(key, tx){
  if(key==='split') openSplitModal(tx.id, true);
  else if(key==='months') _renderDetMonths(tx);
  else if(key==='rule') _renderDetRule(tx);
}
function _detInitPanels(tx){
  const act=_detActive(tx), av=_detAvail(tx);
  // aktívny stav = panel otvorený; split má súhrn priamo v riadku Kategória, preto ostáva zbalený
  _detOpen=new Set(Object.keys(act).filter(k=>act[k]&&av[k]&&k!=='split'));
  _detOpen.forEach(k=>_detRenderPanel(k,tx));
  _detSyncChips();
}
function detTogglePanel(key){
  if(_detOpen.has(key)) _detOpen.delete(key);
  else { _detOpen.add(key); const tx=TX.find(t=>t.id===detId); if(tx) _detRenderPanel(key,tx); }
  _detSyncChips();
}
function detOpenPanel(key){
  if(!_detOpen.has(key)) detTogglePanel(key);
  const p=document.querySelector(`#m-det [data-panel-body="${key}"]`);
  if(p&&p.scrollIntoView) p.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function _detSyncChips(){
  const tx=TX.find(t=>t.id===detId); if(!tx) return;
  const av=_detAvail(tx), act=_detActive(tx);
  document.querySelectorAll('#md-chips .dchip[data-panel]').forEach(b=>{
    const k=b.dataset.panel;
    b.style.display=av[k]?'':'none';
    b.classList.toggle('open',_detOpen.has(k));
    b.classList.toggle('act',!!act[k]);
  });
  document.querySelectorAll('#m-det [data-panel-body]').forEach(p=>{
    const k=p.dataset.panelBody;
    p.style.display=(av[k]&&_detOpen.has(k))?'block':'none';
  });
  const ex=document.getElementById('md-excl-btn');
  if(ex){ ex.classList.toggle('warn',!!tx.excluded); ex.textContent=tx.excluded?'⊘ Vylúčená':'⊘ Vylúčiť'; }
  const exc=document.getElementById('md-excl'); if(exc) exc.checked=!!tx.excluded;
}

function openEditedModal(){
  document.getElementById('edited-body').innerHTML=editLog.length
    ? editLog.map(e=>{
        const d=new Date(e.ts);
        const when=`${d.getDate()}.${d.getMonth()+1}. ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
        const tx=TX.find(t=>t.id===e.txId);
        const txLink=tx
          ?`<span style="cursor:pointer;color:var(--acc)" onclick="cm('m-edited');openDet('${tx.id}')" title="Otvoriť detail">${e.txDesc}</span>`
          :`<span style="color:var(--mu)" title="Transakcia bola zmazaná">${e.txDesc}</span>`;
        return`<tr>
          <td class="ts" style="white-space:nowrap">${when}</td>
          <td style="max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${txLink}</td>
          <td class="ts" style="white-space:nowrap">${e.field}</td>
          <td class="ts" style="color:var(--mu);max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${e.oldVal}">${e.oldVal}</td>
          <td class="ts" style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${e.newVal}">${e.newVal}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="5" style="padding:24px;color:var(--mu);text-align:center">Žiadne úpravy ešte neboli zaznamenané</td></tr>';
  document.getElementById('m-edited').classList.add('on');
}
function clearEditLog(){
  if(!confirm('Vymazať celú históriu úprav?')) return;
  editLog=[];saveD();cm('m-edited');
}

// Rozdelenie platby medzi mesiace (napr. zabudnutá mesačná platba zaplatená 2× naraz).
// Využíva existujúci dateOverride — analýza, rozpočet aj reporty ho už všade rešpektujú.
// v171: rozdelenie medzi mesiace — inline panel v detaile (namiesto prompt/alert)
function _monthsBlockReason(tx){
  if(tx.transferPair) return 'Presun medzi účtami sa nedá rozdeliť medzi mesiace.';
  if((tx.splits&&tx.splits.length)||(tx.shared&&tx.shared.people&&tx.shared.people.length)||getDebtLinks(tx).length)
    return 'Transakcia so splitom, zdieľaním alebo väzbou na pohľadávku sa medzi mesiace rozdeliť nedá — sumy väzieb by sa museli deliť tiež. Najprv ich zruš alebo rozdeľ ručne.';
  return '';
}
// Plán častí: [{date, cents, self}] — prvá časť ostáva na pôvodnej transakcii (jej dátum)
function _monthsPlan(tx, n, dir){
  const totalC=Math.round((tx.amount||0)*100);
  const baseC=Math.trunc(totalC/n);
  const firstC=totalC-baseC*(n-1);            // zvyšok do prvej časti → súčet sedí presne
  const d0=eDate(tx), day=d0.getDate(), sgn=dir==='next'?1:-1;
  const out=[{date:d0, cents:firstC, self:true}];
  for(let k=1;k<n;k++){
    const t2=new Date(d0.getFullYear(), d0.getMonth()+sgn*k, 1);
    const dim=new Date(t2.getFullYear(), t2.getMonth()+1, 0).getDate();
    t2.setDate(Math.min(day, dim));            // 31. → posledný deň kratšieho mesiaca
    t2.setHours(12,0,0,0);
    out.push({date:t2, cents:baseC, self:false});
  }
  return out;
}
const _MS_MN=['jan','feb','mar','apr','máj','jún','júl','aug','sep','okt','nov','dec'];
const _msMonth=d=>`<span class="det-num">${_MS_MN[d.getMonth()]} ${d.getFullYear()}</span>`;
function _renderDetMonths(tx){
  const body=document.getElementById('md-months-body'); if(!body) return;
  if(tx.monthSplitGroup){
    const grp=TX.filter(t=>t.monthSplitGroup===tx.monthSplitGroup).sort((a,b)=>eDate(a)-eDate(b));
    const tot=grp.reduce((s,t)=>s+(t.amount||0),0);
    const rows=grp.map(t=>{
      const cur=t.id===tx.id;
      const click=cur?'':` onclick="openDet('${escA(t.id)}')" title="Otvoriť túto časť"`;
      return `<div class="det-li${cur?' cur':''}"${click}>${_msMonth(eDate(t))}
        <span class="det-mu">časť <span class="det-num">${esc(String(t.monthSplitPart||''))}</span></span>
        <span class="det-num det-li-r">${fe(t.amount)}</span></div>`;
    }).join('');
    body.innerHTML=`<div class="det-sub det-intro">Platba je rozdelená na <span class="det-num">${grp.length}</span> mesiace/-ov. Každý mesiac vidí svoju časť v analýze aj rozpočte.</div>
      <div class="det-list">${rows}<div class="det-li tot"><span>Spolu</span><span class="det-num det-li-r">${fe(tot)}</span></div></div>
      <div class="det-actions"><button class="btn" onclick="detMergeMonths()">Zlúčiť späť do jednej transakcie</button></div>`;
    return;
  }
  const why=_monthsBlockReason(tx);
  if(why){ body.innerHTML=`<div class="det-sub">${why}</div>`; return; }
  const opts=[2,3,4,5,6,7,8,9,10,11,12].map(n=>`<option value="${n}">${n} ${n<5?'mesiace':'mesiacov'}</option>`).join('');
  body.innerHTML=`<div class="det-sub det-intro">Platba za viac mesiacov naraz (poistka, predplatné)? Suma sa rozdelí rovnomerne a ďalšie časti dostanú účtovný dátum v susedných mesiacoch.</div>
    <div class="det-grid2">
      <div><div class="ml">Počet mesiacov</div><select class="mi det-sel" id="md-ms-n" onchange="detMonthsPreview()">${opts}</select></div>
      <div><div class="ml">Ďalšie časti do</div><select class="mi det-sel" id="md-ms-dir" onchange="detMonthsPreview()">
        <option value="prev">predchádzajúcich mesiacov</option><option value="next">nasledujúcich mesiacov</option></select></div>
    </div>
    <div class="det-list" id="md-ms-prev"></div>
    <div class="det-actions"><button class="btn prim" onclick="detDoSplitMonths()">Rozdeliť</button></div>`;
  detMonthsPreview();
}
function detMonthsPreview(){
  const tx=TX.find(t=>t.id===detId); const el=document.getElementById('md-ms-prev'); if(!tx||!el) return;
  const n=parseInt(document.getElementById('md-ms-n').value,10)||2, dir=document.getElementById('md-ms-dir').value;
  el.innerHTML=_monthsPlan(tx,n,dir).sort((a,b)=>a.date-b.date).map(p=>`<div class="det-li${p.self?' cur':''}">${_msMonth(p.date)}
    <span class="det-mu">${p.self?'táto transakcia':'nová časť'}</span>
    <span class="det-num det-li-r">${fe(p.cents/100)}</span></div>`).join('');
}
function detDoSplitMonths(){
  const tx=TX.find(t=>t.id===detId); if(!tx||tx.monthSplitGroup||_monthsBlockReason(tx)) return;
  const n=parseInt(document.getElementById('md-ms-n').value,10), dir=document.getElementById('md-ms-dir').value;
  if(isNaN(n)||n<2||n>12) return;
  const plan=_monthsPlan(tx,n,dir);
  const gid='ms_'+Math.random().toString(36).slice(2);
  const parts=plan.slice(1).map((p,i)=>({...tx, id:'tx_'+Math.random().toString(36).slice(2), amount:p.cents/100, dateOverride:p.date, monthSplitGroup:gid, monthSplitPart:(i+2)+'/'+n}));
  tx.amount=plan[0].cents/100; tx.monthSplitGroup=gid; tx.monthSplitPart='1/'+n;
  TX.push(...parts);
  saveD(); renderTx(); try{updateBadges();}catch(e){}
  openDet(tx.id);
}
function detMergeMonths(){
  const tx=TX.find(t=>t.id===detId); if(!tx||!tx.monthSplitGroup) return;
  const grp=TX.filter(t=>t.monthSplitGroup===tx.monthSplitGroup);
  const total=grp.reduce((s,t)=>s+(t.amount||0),0);
  const keep=grp.find(t=>String(t.monthSplitPart||'').indexOf('1/')===0)||tx;
  keep.amount=Math.round(total*100)/100;
  delete keep.monthSplitGroup; delete keep.monthSplitPart;
  const rm=new Set(grp.filter(t=>t!==keep).map(t=>t.id));
  TX=TX.filter(t=>!rm.has(t.id));
  saveD(); renderTx(); try{updateBadges();}catch(e){}
  openDet(keep.id);
}

// v171: pravidlo z transakcie — inline panel (pôvodne skok na formulár, ktorý už nemá r-kw → TypeError)
function _renderDetRule(tx){
  const kw=document.getElementById('md-rule-kw'); if(!kw) return;
  kw.value=(tx.merchant||tx.place||tx.description||'').trim().toLowerCase();
  document.getElementById('md-rule-field').value=tx.merchant?'merchant':'any';
  document.getElementById('md-rule-cat').innerHTML=buildCatSelectHtml(tx.category||(tx.splits?.[0]?.category)||'ostatne',true);
  // suma: predvolene bez podmienky, hodnota predvyplnená absolútnou sumou tx (pravidlá porovnávajú |amount|)
  document.getElementById('md-rule-amt-op').value='';
  const av=document.getElementById('md-rule-amt-val');
  av.value=Math.abs(tx.amount||0).toFixed(2); av.style.visibility='hidden';
  // splátka má zmysel len pre kreditku (reapplyRules ju inde ignoruje)
  document.getElementById('md-rule-splatka-wrap').style.display=tx.source==='credit_card'?'':'none';
  document.getElementById('md-rule-splatka').checked=!!tx.isSplatka;
  document.getElementById('md-rule-msg').innerHTML='';
}
function detSaveRule(){
  const msg=document.getElementById('md-rule-msg');
  const kw=(document.getElementById('md-rule-kw').value||'').trim().toLowerCase();
  if(!kw){ msg.innerHTML='<span style="color:var(--red)">Zadaj kľúčové slovo.</span>'; return; }
  const category=document.getElementById('md-rule-cat').value;
  // nové pravidlo na vrchol = najvyššia precedencia (rovnako ako addRule / saveRuleEdit)
  const amtOp=document.getElementById('md-rule-amt-op').value;
  const amtVal=amtOp?parseFloat(document.getElementById('md-rule-amt-val').value):NaN;
  if(amtOp&&!(amtVal>0)){ msg.innerHTML='<span style="color:var(--red)">Zadaj sumu pre podmienku.</span>'; return; }
  const sw=document.getElementById('md-rule-splatka-wrap');
  const isSplatka=(sw.style.display!=='none'&&document.getElementById('md-rule-splatka').checked)||undefined;
  rules.unshift({id:'r_'+Math.random().toString(36).slice(2), keyword:kw, field:document.getElementById('md-rule-field').value, category, source:'vlastné',
    amtOp:amtOp||undefined, amtVal:amtOp?amtVal:undefined, isSplatka});
  saveD(); try{renderRules();}catch(e){}
  const cn=getCAT()[category]?.l||category;
  msg.innerHTML=`<span style="color:var(--grn)">✓ Pravidlo „${esc(kw)}" → ${esc(cn)} uložené.</span> <button class="btn" onclick="reapplyRules()" style="margin-left:var(--sp-2)">Použiť na existujúce transakcie</button>`;
}

function deleteTx(){
  const tx=TX.find(t=>t.id===detId); if(!tx)return;
  if(!confirm(`Zmazať transakciu "${tx.merchantOverride||tx.merchant||'?'}" (${fd(tx.date)}, ${fe(tx.amount)})?`))return;
  tx.deletedAt=new Date().toISOString();
  deletedTX.unshift(tx);
  TX=TX.filter(t=>t.id!==detId);
  cm('m-det'); saveD(); renderTx(); updateBadges();
}

function openDeletedModal(){
  document.getElementById('deleted-body').innerHTML=deletedTX.length
    ?deletedTX.map(tx=>`<tr>
        <td class="td">${fd(tx.date)}</td>
        <td class="tm">${esc(tx.merchantOverride||tx.merchant||'—')}</td>
        <td><span class="src ${tx.source}">${tx.source==='account'?'účet':'karta'}</span></td>
        <td class="ta ${tx.amount>=0?'pos':'neg'}">${tx.amount>=0?'+':''}${tx.amount.toFixed(2).replace('.',',')} €</td>
        <td><button class="btn" style="font-size:10px;padding:3px 8px" onclick="restoreTx('${tx.id}')">↩ Obnoviť</button></td>
      </tr>`).join('')
    :'<tr><td colspan="5" style="padding:20px;text-align:center;color:var(--mu)">Žiadne zmazané transakcie</td></tr>';
  document.getElementById('m-deleted').classList.add('on');
}

function restoreTx(id){
  const idx=deletedTX.findIndex(t=>t.id===id); if(idx<0)return;
  const tx=deletedTX.splice(idx,1)[0];
  delete tx.deletedAt;
  TX.push(tx);
  TX.sort((a,b)=>b.date-a.date);
  saveD(); openDeletedModal(); renderTx(); updateBadges();
}

function purgeAllDeleted(){
  if(!confirm(`Trvalo vymazať ${deletedTX.length} transakcií? Táto akcia sa nedá vrátiť.`))return;
  deletedTX=[];
  saveD(); openDeletedModal();
}
// All possible detail field labels (must match flds array in openDet)
const DET_FIELDS_ALL = [
  'Dátum transakcie','Stav','Cyklus (zúčt.)',
  'Obchodník (raw)','Popis transakcie','Informácia pre príjemcu',
  'Obchodné miesto','IBAN','Variabilný symbol','Referencia','Číslo karty'
];

function openDetCfg(){
  document.getElementById('detcfg-list').innerHTML = DET_FIELDS_ALL.map(l=>`
    <div class="cl-item">
      <input type="checkbox" id="df-${l.replace(/\s/g,'_')}" value="${l}" ${detFieldsHidden.has(l)?'':'checked'}>
      <label for="df-${l.replace(/\s/g,'_')}">${l}</label>
    </div>`).join('');
  document.getElementById('m-detcfg').classList.add('on');
}

function saveDetCfg(){
  detFieldsHidden = new Set(
    DET_FIELDS_ALL.filter(l => {
      const el = document.getElementById('df-'+l.replace(/\s/g,'_'));
      return el && !el.checked;
    })
  );
  saveD(); cm('m-detcfg');
  // Refresh detail if open
  if (detId && document.getElementById('m-det').classList.contains('on')) openDet(detId);
}

function resetDetCfg(){
  detFieldsHidden = new Set();
  saveD(); cm('m-detcfg');
  if (detId && document.getElementById('m-det').classList.contains('on')) openDet(detId);
}

function filterByCat(catId){
  go('transactions');
  setTimeout(()=>{
    const sel=document.getElementById('f-cat');
    if(sel){sel.value=catId;renderTx();}
  },50);
}
function filterByTag(tag){
  go('transactions');
  setTimeout(()=>{
    if(typeof updateTagFilter==='function') updateTagFilter();
    const sel=document.getElementById('f-tag');
    if(sel){sel.value=tag;renderTx();}
  },50);
}
function cm(id){document.getElementById(id).classList.remove('on');}

function openColCfg(){
  document.getElementById('col-lst').innerHTML=COLS_DEF.filter(c=>!c.always).map(c=>`
    <div class="cl-item">
      <input type="checkbox" id="c-${c.id}" value="${c.id}" ${visCols.includes(c.id)?'checked':''}>
      <label for="c-${c.id}">${c.l}</label>
    </div>`).join('');
  document.getElementById('m-col').classList.add('on');
}
function saveColCfg(){
  const always=COLS_DEF.filter(c=>c.always).map(c=>c.id);
  const chk=[...document.querySelectorAll('#col-lst input:checked')].map(i=>i.value);
  visCols=COLS_DEF.filter(c=>always.includes(c.id)||chk.includes(c.id)).map(c=>c.id);
  cm('m-col'); saveD(); renderTx();
}

