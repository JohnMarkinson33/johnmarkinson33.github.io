// ==================== GOOGLE DRIVE SYNC ====================
let _gdToken = null;
let _gdTokenExp = 0;
const GD_FILE = 'fintb-backup.json';

const _GD_ENC = '0704000504020b070009010b1b5b5f50520859425856515c0f05045d035a420450010b50465151525357025e461e524346431d54595f545f5345405644535c5d42555d4718535c5e';

function _xorDecrypt(hex, pin){
  const bytes=[];
  for(let i=0;i<hex.length;i+=2) bytes.push(parseInt(hex.slice(i,i+2),16));
  return bytes.map((b,i)=>String.fromCharCode(b^pin.charCodeAt(i%pin.length))).join('');
}

function gdUnlockPin(){
  const pin=(document.getElementById('gd-pin-inp')?.value||'').trim();
  if(!pin) return;
  const decoded=_xorDecrypt(_GD_ENC, pin);
  const errEl=document.getElementById('gd-pin-err');
  // Validate: decrypted CID must end with .apps.googleusercontent.com
  if(!decoded.endsWith('.apps.googleusercontent.com')){
    if(errEl) errEl.style.display='block';
    document.getElementById('gd-pin-inp').value='';
    document.getElementById('gd-pin-inp').focus();
    return;
  }
  if(errEl) errEl.style.display='none';
  localStorage.setItem('fintb_gd_cid', decoded);
  _gdToken=null;
  gdToggleCidUI(true);
  gdStat('Drive odomknutý ✓', 'ok');
}

function gdLockDrive(){
  localStorage.removeItem('fintb_gd_cid');
  _gdToken=null;
  gdToggleCidUI(false);
  document.getElementById('gd-pin-inp').value='';
  gdStat('—','');
}

function gdShowCidInput(){ gdToggleCidUI(false); }

function gdToggleCidUI(saved){
  const s=document.getElementById('gd-cid-set'), f=document.getElementById('gd-cid-form');
  if(s) s.style.display = saved?'block':'none';
  if(f) f.style.display = saved?'none':'block';
}

function gdStat(msg, type) {
  const el = document.getElementById('gd-stat');
  if (!el) return;
  el.textContent = msg;
  el.style.color = type === 'ok' ? 'var(--grn)' : type === 'err' ? 'var(--red)' : 'var(--mu)';
}

function gdAuth() {
  if (_gdToken && Date.now() < _gdTokenExp) return Promise.resolve(_gdToken);
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) {
      reject(new Error('GIS skript sa ešte nenačítal — skúste o chvíľu'));
      return;
    }
    const cid = localStorage.getItem('fintb_gd_cid');
    if (!cid) { reject(new Error('Chýba Client ID')); return; }
    const client = google.accounts.oauth2.initTokenClient({
      client_id: cid,
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback(resp) {
        if (resp.error) { reject(new Error(resp.error_description || resp.error)); return; }
        _gdToken = resp.access_token;
        _gdTokenExp = Date.now() + ((resp.expires_in || 3600) - 60) * 1000;
        resolve(_gdToken);
      }
    });
    client.requestAccessToken({ prompt: '' });
  });
}

async function gdFetch(url, opts = {}) {
  const tok = await gdAuth();
  opts.headers = { ...(opts.headers || {}), Authorization: `Bearer ${tok}` };
  let r = await fetch(url, opts);
  if (r.status === 401) {
    _gdToken = null;
    const tok2 = await gdAuth();
    opts.headers.Authorization = `Bearer ${tok2}`;
    r = await fetch(url, opts);
  }
  return r;
}

async function gdFindFile() {
  const r = await gdFetch(
    `https://www.googleapis.com/drive/v3/files?q=name='${GD_FILE}' and trashed=false&spaces=appDataFolder&fields=files(id,modifiedTime)`
  );
  return (await r.json()).files?.[0] || null;
}

// ── GDrive: zdieľaný payload + apply (save / load / rollback) + bezpečnostné dialógy ──
function _gdBuildPayload() {
  return {
    version: 5, exported: new Date().toISOString(),
    tx: TX.map(sTx), deletedTX: deletedTX.map(sTx),
    budgets, budgetLimits, budgetMoves, goals, netWorthItems, netWorthSnapshots, fundNames, openingBalance, rules, recurDefs, recurIgnored,
    customCats, builtinCats: [...BUILTIN_CATS], visCols,
    detFieldsHidden: [...detFieldsHidden],
    ccLimit: document.getElementById('cc-lim')?.value || '',
    editLog: editLog.slice(0, 500), ibanNames,
    excludedTags: [...excludedTags], recurMarks, colWidths, accounts, reconciliations, syncCfg, modules
  };
}
async function _gdApplyData(data) {
  TX = (data.tx || []).map(dTx);
  deletedTX = (data.deletedTX || []).map(dTx);
  migrateDebtLinks(TX); migrateDebtLinks(deletedTX); _repairCcWords(TX);
  budgets = data.budgets || {};
  budgetLimits = data.budgetLimits || [];
  budgetMoves = data.budgetMoves || [];
  goals = data.goals || [];
  netWorthItems = data.netWorthItems || [];
  netWorthSnapshots = data.netWorthSnapshots || [];
  fundNames = data.fundNames || {};
  openingBalance = data.openingBalance || 0;
  recurDefs = data.recurDefs || [];
  recurIgnored = data.recurIgnored || [];
  rules = data.rules || [];
  customCats = data.customCats || [];
  if (data.builtinCats) { BUILTIN_CATS.length = 0; data.builtinCats.forEach(c => BUILTIN_CATS.push(c)); }
  visCols = data.visCols || ['date','main','place','source','cat','amount'];
  if (data.detFieldsHidden) { detFieldsHidden.clear(); data.detFieldsHidden.forEach(f=>detFieldsHidden.add(f)); }
  if (data.ibanNames) { ibanNames = data.ibanNames; }
  else { ibanNames = (await Store.get('ibanNames')) || {}; } // stará záloha → zachovaj existujúce
  if (data.editLog) editLog = data.editLog;
  excludedTags = new Set(data.excludedTags || []);
  recurMarks = data.recurMarks || {pins:{},blocks:{},excl:{},incl:{}};
  recurMarks.pins=recurMarks.pins||{};recurMarks.blocks=recurMarks.blocks||{};recurMarks.excl=recurMarks.excl||{};recurMarks.incl=recurMarks.incl||{};
  if (data.colWidths) colWidths = data.colWidths;
  accounts = data.accounts || [];
  reconciliations = data.reconciliations || {};
  modules = Object.assign({...MODULES_DEFAULT}, data.modules || {});
  syncCfg = Object.assign({url:'',key:'',iban:'',last:null}, data.syncCfg || {});
  if (data.ccLimit) { const el = document.getElementById('cc-lim'); if (el) el.value = data.ccLimit; }
  if (openingBalance) { const el = document.getElementById('ob'); if (el) el.value = openingBalance; }
  const txcEl = document.getElementById('txc'); if (txcEl) txcEl.textContent = TX.length + ' transakcií';
  await Store.set('tx', TX.map(sTx)); await Store.set('deleted', deletedTX.map(sTx));
  await Store.set('budgets', budgets); await Store.set('budgetlimits', budgetLimits); await Store.set('budgetmoves', budgetMoves); await Store.set('goals', goals); await Store.set('networthitems', netWorthItems); await Store.set('networthsnaps', netWorthSnapshots); await Store.set('fundnames', fundNames);
  await Store.set('recurDefs', recurDefs); await Store.set('recurignored', recurIgnored); await Store.set('ob', openingBalance);
  await Store.set('rules', rules); await Store.set('customcats', customCats);
  await Store.set('builtincats', [...BUILTIN_CATS]); await Store.set('cols', visCols);
  await Store.set('editlog', editLog.slice(0, 500)); await Store.set('ibanNames', ibanNames);
  await Store.set('exctags', [...excludedTags]); await Store.set('recurmarks', recurMarks);
  await Store.set('colWidths', colWidths);
  await Store.set('accounts', accounts);
  // v164: rovnaká medzera ako v importBackup() — obnova z Drive ich tiež neukladala.
  await Store.set('reconciliations', reconciliations);
  await Store.set('modules', modules); applyModules();
  await Store.set('syncCfg', syncCfg);
  await Store.set('cclim', document.getElementById('cc-lim')?.value || '');
  _returnMap=null; _selfRefundMap=null; _notSpendSet=null; // cache zo starých dát
  updateFilters(); updateBkInfo(); renderCatGrid(); initRuleCatSelect();
}
function _gdFmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso); if (isNaN(d)) return '—';
  return d.toLocaleString('sk-SK', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'});
}
function _gdHumanGap(ms) {
  const min = Math.round(Math.abs(ms)/60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min/60), mm = min%60;
  if (h < 24) return `${h} h${mm?` ${mm} min`:''}`;
  const d = Math.floor(h/24); return `${d} ${_plSk(d,'deň','dni','dní')}`;
}
function _gdLoadConfirmMsg(driveISO, localISO) {
  let m = 'Načítať zálohu z Google Drive a nahradiť lokálne dáta?\n\n';
  m += `📥 Drive záloha:  ${_gdFmtTime(driveISO)}\n`;
  m += `💾 Lokálne dáta:  ${localISO ? _gdFmtTime(localISO) : 'neznáme'}\n`;
  if (driveISO && localISO) {
    const dD = new Date(driveISO), dL = new Date(localISO);
    if (!isNaN(dD) && !isNaN(dL) && dL.getTime() > dD.getTime() + 60000)
      m += `\n⚠️ POZOR: Tvoje lokálne dáta sú NOVŠIE než záloha na Drive (o ${_gdHumanGap(dL - dD)}). Načítaním ich nahradíš staršou verziou!\n`;
  }
  m += '\nPred načítaním sa vytvorí záloha, ktorú vieš vrátiť späť (↩ Vrátiť späť).';
  return m;
}
function _gdSaveConfirmMsg(driveISO, syncedISO) {
  let m = '⚠️ Na Google Drive je NOVŠIA záloha než tvoja posledná synchronizácia.\n\n';
  m += `☁ Drive záloha:  ${_gdFmtTime(driveISO)}\n`;
  m += `🔄 Posledná synchronizácia:  ${_gdFmtTime(syncedISO)}\n`;
  const gap = new Date(driveISO) - new Date(syncedISO);
  m += `\nPravdepodobne ju nahralo iné zariadenie (novšia o ${_gdHumanGap(gap)}). Ak teraz zálohuješ, prepíšeš ju svojím stavom.\n\nNaozaj prepísať zálohu na Drive?`;
  return m;
}
function _gdShowRollback(show) {
  const b = document.getElementById('gd-rollback-btn'); if (b) b.style.display = show ? '' : 'none';
}
async function gdSnapshotLocal() {
  try { await Store.set('preload_backup', _gdBuildPayload()); localStorage.setItem('fintb_has_preload', new Date().toISOString()); }
  catch(e) { console.warn('Snapshot pred obnovou zlyhal:', e); }
}
async function gdRollback() {
  const snapTs = localStorage.getItem('fintb_has_preload');
  if (!snapTs) { gdStat('Žiadna záloha na vrátenie', 'err'); return; }
  if (!confirm(`Vrátiť dáta do stavu pred poslednou obnovou z Drive?\n\nZáloha pred obnovou: ${_gdFmtTime(snapTs)}\nAktuálne načítané (z Drive) dáta sa zahodia.`)) return;
  gdStat('Vraciam…', '');
  try {
    const p = await Store.get('preload_backup');
    if (!p) { gdStat('Záloha sa nenašla', 'err'); return; }
    await _gdApplyData(p);
    try{localStorage.setItem('fintb_data_modified', new Date().toISOString());}catch(e){}
    localStorage.removeItem('fintb_has_preload');
    _gdShowRollback(false);
    gdStat('Vrátené späť ✓', 'ok');
    go(homePage());
  } catch(e) { gdStat('Chyba: ' + e.message, 'err'); }
}
async function gdSave() {
  if (!localStorage.getItem('fintb_gd_cid')) { gdStat('Chýba Client ID', 'err'); return; }
  gdStat('Ukladám…', '');
  try {
    const payload = _gdBuildPayload();
    const file = await gdFindFile();
    // Bezpečnosť: na Drive je novšia záloha než naša posledná synchronizácia → varuj pred prepísaním
    const _synced = localStorage.getItem('fintb_gd_synced');
    if (file && file.modifiedTime && _synced) {
      const dDrive = new Date(file.modifiedTime), dSync = new Date(_synced);
      if (!isNaN(dDrive) && !isNaN(dSync) && dDrive.getTime() > dSync.getTime() + 60000) {
        if (!confirm(_gdSaveConfirmMsg(file.modifiedTime, _synced))) { gdStat('Zálohovanie zrušené', ''); return; }
      }
    }
    const fid = file?.id || null;
    const boundary = '-------fintb314159';
    const meta = JSON.stringify(fid ? {} : { name: GD_FILE, parents: ['appDataFolder'] });
    const body =
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${meta}` +
      `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(payload)}` +
      `\r\n--${boundary}--`;
    const r = await gdFetch(
      fid
        ? `https://www.googleapis.com/upload/drive/v3/files/${fid}?uploadType=multipart`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`,
      { method: fid ? 'PATCH' : 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body }
    );
    const result = await r.json();
    if (result.id) {
      try{localStorage.setItem('fintb_gd_synced', payload.exported);}catch(e){}
      const ts = new Date().toLocaleString('sk-SK', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'});
      localStorage.setItem('fintb_gd_last', ts);
      gdStat(`Uložené ${ts} ✓`, 'ok');
    } else {
      gdStat('Chyba: ' + (result.error?.message || JSON.stringify(result.error)), 'err');
    }
  } catch(e) { gdStat('Chyba: ' + e.message, 'err'); }
}

async function gdLoad() {
  if (!localStorage.getItem('fintb_gd_cid')) { gdStat('Chýba Client ID', 'err'); return; }
  gdStat('Sťahujem…', '');
  try {
    const file = await gdFindFile();
    if (!file) { gdStat('Žiadna záloha na Drive', 'err'); return; }
    const r = await gdFetch(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`);
    const data = await r.json();
    const driveISO = data.exported || file.modifiedTime || null;
    const localISO = localStorage.getItem('fintb_data_modified') || null;
    if (!confirm(_gdLoadConfirmMsg(driveISO, localISO))) { gdStat('Obnova zrušená', ''); return; }
    await gdSnapshotLocal();
    await _gdApplyData(data);
    if (driveISO) { try{localStorage.setItem('fintb_data_modified', driveISO);}catch(e){} }
    try{localStorage.setItem('fintb_gd_synced', driveISO || new Date().toISOString());}catch(e){}
    _gdShowRollback(true);
    gdStat(`Obnovené ✓ (záloha z ${_gdFmtTime(driveISO)})`, 'ok');
    go(homePage());
  } catch(e) { gdStat('Chyba: ' + e.message, 'err'); }
}

function gdInitUI() {
  const cid = localStorage.getItem('fintb_gd_cid') || '';
  gdToggleCidUI(!!cid);
  if (!cid) { const el = document.getElementById('gd-pin-inp'); if (el) el.value = ''; } // gd-cid-inp bol stale id z pred-PIN éry — padal init na čerstvom profile
  const ts = localStorage.getItem('fintb_gd_last');
  if (ts) gdStat(`Posledná záloha: ${ts}`, 'ok');
  if (localStorage.getItem('fintb_has_preload')) _gdShowRollback(true);
}

let _cpTxId = null;

let _cpAfterNewCat=null;
let _catEditPrefillParentId=null;
function _cpNewCat(){
  _cpAfterNewCat=_cpTxId;
  document.getElementById('cat-picker').style.display='none';
  openCatEditModal(_cpTxId, null); // null editId = new category, prefill tx assignment
}
function openCatPicker(txId, el) {
  _cpTxId = txId;
  renderCPList();
  const p = document.getElementById('cat-picker');
  p.style.display = 'block';
  const r = el.getBoundingClientRect();
  const pw = 210;
  const ph = 300;
  let top  = r.bottom + 5;
  if (top + ph > window.innerHeight - 16) top = r.top - ph - 5;
  let left = r.right - pw;
  top  = Math.max(8, top);
  left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
  p.style.top  = top  + 'px';
  p.style.left = left + 'px';
}

function renderCPList(){
  const tx=TX.find(t=>t.id===_cpTxId);
  const cur=tx?.category||null;
  const catd=getCatD();
  const roots=catd.filter(c=>!c.parentId);
  let items=`<div class="cp-item${!cur?' cp-active':''}" onclick="_cpPick('')">` +
    `<span style="width:8px;height:8px;border-radius:50%;background:var(--mu);margin-right:8px;display:inline-block;flex-shrink:0"></span>— Nezaradené</div>`;
  roots.forEach(r=>{
    const subs=catd.filter(c=>c.parentId===r.id);
    items+=`<div class="cp-item${cur===r.id?' cp-active':''}" onclick="_cpPick('${r.id}')">` +
      `<span style="width:8px;height:8px;border-radius:50%;background:${r.c};margin-right:8px;display:inline-block;flex-shrink:0"></span>${r.l}</div>`;
    subs.forEach(s=>{
      items+=`<div class="cp-item${cur===s.id?' cp-active':''}" onclick="_cpPick('${s.id}')" style="padding-left:26px">` +
        `<span style="width:6px;height:6px;border-radius:50%;background:${s.c||r.c};margin-right:8px;display:inline-block;flex-shrink:0"></span>↳ ${s.l}</div>`;
    });
  });
  document.getElementById('cat-picker-list').innerHTML=items+
    `<div style="border-top:1px solid var(--bd);margin-top:2px">` +
    `<div class="cp-item" style="color:var(--acc2)" onclick="_cpSplit()">✂ &nbsp;Rozdeliť transakciu…</div>` +
    `<div class="cp-item" style="color:var(--grn)" onclick="_cpNewCat()">✚ &nbsp;Nová kategória…</div></div>`;
}

function _cpPick(catId) {
  if(_cpBulkMode){
    bulkSelected.forEach(id=>{
      const tx=TX.find(t=>t.id===id); if(!tx) return;
      tx.category=catId||null; tx.categoryLocked=true;
    });
    closeCatPicker(); _cpBulkMode=false;
    saveD(); renderTxPage(); _updateBulkBar();
    return;
  }
  if (_cpTxId) { setCat(_cpTxId, catId || null); renderTx(); updateBadges(); }
  closeCatPicker();
}

