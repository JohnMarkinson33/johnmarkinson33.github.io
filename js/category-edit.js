// ── CATEGORY EDIT MODAL ────────────────────────────────────────────────────
let _catEditId = null;       // null = new cat, string = edit existing
let _catEditPrefillTxId = null;

function openCatEditModal(prefillTxId, editId, prefillParentId){
  _catEditPrefillTxId = prefillTxId || null;
  _catEditId = editId || null;
  _catEditPrefillParentId = prefillParentId || null;
  const nameEl = document.getElementById('cat-edit-name');
  const colorEl = document.getElementById('cat-edit-color');
  const hexEl  = document.getElementById('cat-edit-color-hex');
  const invEl  = document.getElementById('cat-edit-inv');
  const title  = document.getElementById('cat-edit-title');
  if (_catEditId) {
    const cat = getCatD().find(c => c.id === _catEditId); if (!cat) return;
    title.textContent = 'Upraviť kategóriu';
    nameEl.value = cat.l; colorEl.value = cat.c; hexEl.value = cat.c; invEl.checked = !!cat.isInvestment;
    document.getElementById('cat-edit-emoji').value = cat.emoji||'';
    // notSpend: ak nie je nastavené, ukáž vypočítanú predvoľbu (sporenie / investičná)
    const nsEl=document.getElementById('cat-edit-notspend');
    if(nsEl) nsEl.checked = isNotSpendCat(cat.id);
  } else {
    title.textContent = 'Nová kategória';
    nameEl.value = ''; colorEl.value = '#5ea8d8'; hexEl.value = '#5ea8d8'; invEl.checked = false;
    document.getElementById('cat-edit-emoji').value = '';
    const nsEl=document.getElementById('cat-edit-notspend'); if(nsEl) nsEl.checked = false;
  }
  // Parent dropdown: only root cats (no grandchildren); hidden if cat has subcats
  const parentSel=document.getElementById('cat-edit-parent');
  const parentWrap=document.getElementById('cat-edit-parent-wrap');
  const parentNote=document.getElementById('cat-edit-parent-note');
  if(parentSel&&parentWrap){
    const allCatd=getCatD();
    const existingSubs=allCatd.filter(c=>c.parentId===_catEditId);
    const hasSubcats=existingSubs.length>0;
    parentWrap.style.display=hasSubcats?'none':'block';
    if(parentNote) parentNote.textContent=hasSubcats?`Táto kategória má ${existingSubs.length} podkategóri${existingSubs.length===1?'u':existingSubs.length<5?'e':'í'} — nemôže mať rodiča.`:'';
    // Only root categories can be parents
    const possibleParents=allCatd.filter(c=>!c.parentId&&c.id!==_catEditId);
    const currentParent=_catEditId?allCatd.find(c=>c.id===_catEditId)?.parentId||'':'';
    const effectiveParent=currentParent||_catEditPrefillParentId||'';
    parentSel.innerHTML='<option value="">— žiadna (hlavná kategória)</option>'+
      possibleParents.map(p=>`<option value="${p.id}"${effectiveParent===p.id?' selected':''}>${p.l}</option>`).join('');
    // Inherit parent color for new subcat
    if(_catEditPrefillParentId&&!_catEditId){
      const parentCat=allCatd.find(p=>p.id===_catEditPrefillParentId);
      if(parentCat){
        const ce=document.getElementById('cat-edit-color');
        const he=document.getElementById('cat-edit-color-hex');
        if(ce){ce.value=parentCat.c;if(he)he.value=parentCat.c;}
      }
    }
    _catEditPrefillParentId=null; // consume once
  }
  document.getElementById('m-cat-edit').classList.add('on');
  setTimeout(() => nameEl.focus(), 80);
}

function saveCatEdit(){
  const name = (document.getElementById('cat-edit-name').value || '').trim();
  if (!name) { document.getElementById('cat-edit-name').focus(); return; }
  const hexEl = document.getElementById('cat-edit-color-hex');
  const color = (/^#[0-9a-fA-F]{6}$/.test(hexEl.value) ? hexEl.value : document.getElementById('cat-edit-color').value) || '#5ea8d8';
  const isInvestment = document.getElementById('cat-edit-inv').checked || undefined;
  // notSpend sa ukladá ako výslovné true/false (nie `|| undefined`) — odškrtnuté Sporenie
  // sa musí dať odlíšiť od „nenastavené, platí predvoľba".
  const notSpend = !!document.getElementById('cat-edit-notspend')?.checked;
  const emoji = document.getElementById('cat-edit-emoji').value.trim() || undefined;
  const parentId = document.getElementById('cat-edit-parent')?.value || undefined;
  // Validate: can't set parentId if this cat already has subcats
  if(parentId&&_catEditId){const subs=getCatD().filter(c=>c.parentId===_catEditId);if(subs.length){alert('Nemôžeš nastaviť rodiča kategórii, ktorá má podkategórie.');return;}}
  if (_catEditId) {
    // Edit existing
    const bi = BUILTIN_CATS.findIndex(c => c.id === _catEditId);
    if (bi >= 0) { BUILTIN_CATS[bi].l=name;BUILTIN_CATS[bi].c=color;BUILTIN_CATS[bi].isInvestment=isInvestment;BUILTIN_CATS[bi].notSpend=notSpend;BUILTIN_CATS[bi].emoji=emoji;if(parentId!==undefined)BUILTIN_CATS[bi].parentId=parentId||undefined; }
    else { const ci=customCats.findIndex(c=>c.id===_catEditId); if(ci>=0){customCats[ci].l=name;customCats[ci].c=color;customCats[ci].isInvestment=isInvestment;customCats[ci].notSpend=notSpend;customCats[ci].emoji=emoji;customCats[ci].parentId=parentId||undefined;} }
    cm('m-cat-edit'); saveD(); renderCatGrid(); initRuleCatSelect(); updateFilters();
  } else {
    // New category
    if (getCatD().find(c => c.l.toLowerCase() === name.toLowerCase())) { alert('Kategória s týmto názvom už existuje'); return; }
    const id = 'cat_' + name.toLowerCase().replace(/\s+/g,'_').replace(/[^a-z0-9_]/g,'') + '_' + Math.random().toString(36).slice(2,5);
    customCats.push({id, l:name, c:color, builtin:false, isInvestment, notSpend, emoji, parentId:parentId||undefined});
    cm('m-cat-edit');
    // Assign to tx if called from detail
    if (_catEditPrefillTxId) { const tx = TX.find(t => t.id === _catEditPrefillTxId); if (tx) { tx.category = id; } }
    saveD(); renderCatGrid(); initRuleCatSelect(); updateFilters(); renderTx();
    if(_cpAfterNewCat){
      _cpTxId=_cpAfterNewCat; _cpAfterNewCat=null;
      renderCPList(); document.getElementById('cat-picker').style.display='block';
      document.getElementById('cat-picker').style.transform='';
    }
    // Refresh detail dropdown if open
    if(detId&&document.getElementById('m-det').classList.contains('on')){
      const tx=TX.find(t=>t.id===detId);
      document.getElementById('md-cat').innerHTML=buildCatSelectHtml(tx?.category);
    }
  }
}

// quickAddCat kept as alias for backward compatibility (e.g. old bookmark)
function quickAddCat(prefillTxId){ openCatEditModal(prefillTxId); }

// ── EDIT CATEGORY NAME ──────────────────────────────────────────────────────
function editCatName(id){ openCatEditModal(null, id); }


function initRuleCatSelect(){
  const el = document.getElementById('r-cat');
  if (el) el.innerHTML = catOptsHtml();
}

function renderRules(){
  initRuleCatSelect();      // bezpečné: r-cat už neexistuje, funkcia má guard
  renderCatGrid();          // karty kategórií vrátane vnorených pravidiel
}

