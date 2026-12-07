// ── BULK SELECTION MODE ─────────────────────────────────────────────────────
function toggleBulkMode(){
  bulkMode=!bulkMode; bulkSelected.clear();
  const bar=document.getElementById('bulk-bar');
  bar.style.display=bulkMode?'flex':'none';
  const btn=document.getElementById('bulk-mode-btn');
  if(btn) btn.classList.toggle('on',bulkMode);
  const _btr=document.getElementById('bulk-tag-picker'); if(_btr) _btr.style.display='none';
  renderTxPage();
  if(bulkMode) _updateBulkBar();
}

function _bulkToggle(id){
  if(bulkSelected.has(id)) bulkSelected.delete(id); else bulkSelected.add(id);
  // riadok tabuľky aj mobilná karta (karta sa predtým neprekresľovala)
  const on=bulkSelected.has(id);
  document.querySelectorAll(`#tx-bd tr[data-txid="${id}"],#tx-cards .tx-card[data-txid="${id}"]`).forEach(el=>{
    const cb=el.querySelector('input[type=checkbox]'); if(cb) cb.checked=on;
    el.classList.toggle('sel',on);
  });
  _updateBulkBar();
}

function _updateBulkBar(){
  const n=bulkSelected.size;
  const cnt=document.getElementById('bulk-count');
  if(cnt) cnt.textContent=n===0?'0 vybraných':n===1?'1 vybraná':n<5?`${n} vybrané`:`${n} vybraných`;
  const dis=n===0;
  ['bulk-apply-cat','bulk-tag-btn','bulk-share-btn'].forEach(id=>{const el=document.getElementById(id);if(el)el.disabled=dis;});
}

function bulkSelectAll(){
  const visible=document.querySelectorAll('#tx-bd tr[data-txid]');
  const allVis=[...visible].map(r=>r.dataset.txid);
  const allIn=allVis.every(id=>bulkSelected.has(id));
  allVis.forEach(id=>allIn?bulkSelected.delete(id):bulkSelected.add(id));
  renderTxPage(); _updateBulkBar();
}

// Vstup do hromadného režimu priamo z transakcie (kdekoľvek v tabuľke):
// dlhé podržanie (dotyk) alebo pravý klik na riadok/kartu → zapne bulk a označí ju.
function _enterBulkAndSelect(txid){
  if(!txid) return;
  if(!bulkMode){ toggleBulkMode(); }   // zapne bulk (vyčistí výber + re-render)
  bulkSelected.add(txid);
  renderTxPage(); _updateBulkBar();
}
function _txLongPressInit(){
  ['tx-bd','tx-cards'].forEach(id=>{
    const el=document.getElementById(id); if(!el||el._lpInit) return; el._lpInit=true;
    // pravý klik (desktop)
    el.addEventListener('contextmenu',e=>{
      const row=e.target.closest('[data-txid]'); if(!row) return;
      e.preventDefault(); _enterBulkAndSelect(row.dataset.txid);
    });
    // dlhé podržanie (dotyk)
    let timer=null, moved=false;
    el.addEventListener('touchstart',e=>{
      const row=e.target.closest('[data-txid]'); if(!row) return;
      moved=false;
      timer=setTimeout(()=>{ timer=null; if(!moved){ try{navigator.vibrate&&navigator.vibrate(15);}catch(_){}; _enterBulkAndSelect(row.dataset.txid); } },480);
    },{passive:true});
    el.addEventListener('touchmove',()=>{ moved=true; if(timer){clearTimeout(timer);timer=null;} },{passive:true});
    el.addEventListener('touchend',()=>{ if(timer){clearTimeout(timer);timer=null;} },{passive:true});
    el.addEventListener('touchcancel',()=>{ if(timer){clearTimeout(timer);timer=null;} },{passive:true});
  });
}

function bulkApplyCat(){
  if(!bulkSelected.size) return;
  _cpBulkMode=true;
  renderCPList();
  // Use setTimeout so click event propagates first, THEN picker appears
  setTimeout(()=>{
    const p=document.getElementById('cat-picker');
    p.style.cssText+='display:block;transform:translate(-50%,-50%);top:50%;left:50%';
  },10);
}

function _toggleBulkTagInput(){
  if(!bulkSelected.size) return;
  const pk=document.getElementById('bulk-tag-picker');
  if(pk.style.display==='block'){pk.style.display='none';return;}
  // Populate with existing tags
  const allTags=[...getAllTags()].sort();
  document.getElementById('bulk-tag-list').innerHTML=
    allTags.length?allTags.map(t=>`<div class="cp-item" onclick="_bulkTagPick('${escA(t)}')">🏷 ${esc(t)}</div>`).join('')
    :'<div class="chip-empty">Žiadne tagy. Zadaj nový nižšie.</div>';
  document.getElementById('bulk-tag-new').value='';
  // Position above bulk bar
  const bar=document.getElementById('bulk-bar');
  const top=bar.getBoundingClientRect().top;
  pk.style.bottom=(window.innerHeight-top+6)+'px';
  pk.style.left='50%'; pk.style.transform='translateX(-50%)';
  setTimeout(()=>{pk.style.display='block';document.getElementById('bulk-tag-new').focus();},10);
}

function _bulkTagPick(tag){
  document.getElementById('bulk-tag-picker').style.display='none';
  let changed=0;
  bulkSelected.forEach(id=>{
    const tx=TX.find(t=>t.id===id); if(!tx) return;
    if(!tx.tags) tx.tags=[];
    if(!tx.tags.includes(tag)){tx.tags.push(tag);changed++;}
  });
  if(changed){saveD(); renderTxPage(); updateTagFilter(); updateBadges();}
  const cnt=document.getElementById('bulk-count');
  if(cnt&&changed){const old=cnt.textContent;cnt.textContent=`🏷 "${tag}" → ${changed} txn`;setTimeout(()=>cnt.textContent=old,2500);}
}

function _bulkTagPickNew(){
  const val=(document.getElementById('bulk-tag-new').value||'').trim();
  if(!val) return;
  _bulkTagPick(val);
}

function _bulkApplyTagConfirm(){ _bulkTagPickNew(); } // backward compat

