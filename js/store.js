// ==================== STORAGE ====================
const Store = {
  async get(k) {
    try { if (window.storage) { const r = await window.storage.get('fintb_' + k); return r ? JSON.parse(r.value) : null; } } catch(e) {}
    try { const v = localStorage.getItem('fintb_' + k); return v ? JSON.parse(v) : null; } catch(e) {}
    return null;
  },
  async set(k, v) {
    const s = JSON.stringify(v);
    try { if (window.storage) { await window.storage.set('fintb_' + k, s); return true; } } catch(e) {}
    try { localStorage.setItem('fintb_' + k, s); return true; } catch(e) { console.error('Store.set zlyhal:', k, e); return false; }
  }
};

let _saveTm = null, _saveFailWarned = false;
function _warnSaveFail(){
  if(_saveFailWarned) return; _saveFailWarned = true;
  const b=document.createElement('div');
  b.style.cssText='position:fixed;top:10px;left:50%;transform:translateX(-50%);background:var(--red);color:#fff;padding:10px 14px;border-radius:6px;z-index:9999;font-size:12px;max-width:90vw;box-shadow:0 4px 16px rgba(0,0,0,.4);display:flex;gap:10px;align-items:center';
  b.innerHTML='<span>⚠ Ukladanie zlyhalo — zmeny sa neukladajú (plné úložisko?). Exportuj zálohu!</span><button onclick="this.parentElement.remove()" style="background:none;border:1px solid #fff;color:#fff;border-radius:4px;padding:2px 8px;cursor:pointer">OK</button>';
  document.body.appendChild(b);
}
function scheduleSave() {
  clearTimeout(_saveTm);
  _saveTm = setTimeout(async () => {
    let ok = true;
    const S = async (k, v) => { if (await Store.set(k, v) === false) ok = false; };
    await S('tx', TX.map(sTx));
    await S('deleted', deletedTX.map(sTx));
    await S('editlog', editLog.slice(0,500)); // keep last 500 edits
    await S('budgets', budgets);
    await S('budgetlimits', budgetLimits);
    await S('budgetmoves', budgetMoves);
    await S('goals', goals);
    await S('networthitems', netWorthItems);
    await S('networthsnaps', netWorthSnapshots);
    await S('fundnames', fundNames);
    await S('ob', openingBalance);
    await S('rules', rules);
    await S('customcats', customCats);
    await S('builtincats', BUILTIN_CATS);
    await S('cols', visCols);
    await S('dethidden', [...detFieldsHidden]);
    await S('cclim', document.getElementById('cc-lim')?.value || '');
    await S('recurDefs', recurDefs);
    await S('recurignored', recurIgnored);
    await S('recurmarks', recurMarks);
    await S('exctags', [...excludedTags]);
    await S('accounts', accounts);
    await S('reconciliations', reconciliations);
    await S('modules', modules);
    await S('syncCfg', syncCfg);
    const dot = document.getElementById('save-dot');
    dot.classList.remove('on','err');
    if (ok) {
      dot.title='Uložené';
      dot.classList.add('on');
      setTimeout(() => dot.classList.remove('on'), 1200);
    } else {
      dot.title='Ukladanie zlyhalo!';
      dot.classList.add('err');
      _warnSaveFail();
    }
  }, 600);
}
function saveD() { scheduleSave(); _returnMap=null; _selfRefundMap=null; _notSpendSet=null; try{localStorage.setItem('fintb_data_modified', new Date().toISOString());}catch(e){} }

let accounts = []; // sekundárne účty: [{id,name,purpose,openingBalance}]
let reconciliations = {}; // { bankId: {balance, date} } — posledná rekonciliácia
// v169: voliteľné moduly — vypnutý modul zmizne z navigácie, dáta ostávajú
const MODULES_DEFAULT = {dashboard:false, budget:false, goals:false, recurring:false};
let modules = {...MODULES_DEFAULT};
let syncCfg = {url:'', key:'', iban:'', last:null}; // Premium API sync: Worker URL, APP_KEY, zvolený IBAN, dátum poslednej synchronizácie
let _accEditId = null;
let _accImportTarget = null;
let _txBankFilter = 'tatra'; // prepínač účtu v zozname transakcií
function txBank(t){ return t.bank || 'tatra'; }
function allAccounts(){ return [{id:'tatra',name:'Tatra banka',purpose:'Primárny účet',primary:true,openingBalance:openingBalance},...accounts]; }
function accountBalance(bankId){
  if(bankId==='tatra') return openingBalance + TX.filter(t=>txBank(t)==='tatra' && t.source==='account').reduce((s,t)=>s+t.amount,0);
  const a=accounts.find(x=>x.id===bankId); const ob=a?.openingBalance||0;
  return ob + TX.filter(t=>txBank(t)===bankId).reduce((s,t)=>s+t.amount,0);
}
let _anBank='tatra'; // scope analýzy/zostatku podľa účtu (default Tatra = samostatná)
function _inAnScope(t){ if(_anBank==='__all'){ const b=txBank(t); if(b==='tatra')return true; const a=accounts.find(x=>x.id===b); return !(a&&a.bankType==='slsp'); } return txBank(t)===_anBank; }
function _scopeBalance(){ if(_anBank==='__all') return allAccounts().filter(a=>a.bankType!=='slsp').reduce((s,a)=>s+accountBalance(a.id),0); return accountBalance(_anBank); }
function _scopeOpening(){ if(_anBank==='tatra') return openingBalance; if(_anBank==='__all') return allAccounts().filter(a=>a.bankType!=='slsp').reduce((s,a)=>s+(a.id==='tatra'?openingBalance:(a.openingBalance||0)),0); const a=accounts.find(x=>x.id===_anBank); return a?.openingBalance||0; }
function _renderAnScopeTabs(hostId){
  const host=document.getElementById(hostId); if(!host)return;
  if(!accounts.length){ host.style.display='none'; host.innerHTML=''; if(_anBank!=='tatra')_anBank='tatra'; return; }
  if(_anBank!=='tatra' && _anBank!=='__all' && !accounts.find(a=>a.id===_anBank)) _anBank='tatra';
  host.style.display='';
  const tabs=[{id:'tatra',name:'Tatra banka'},...accounts.filter(a=>a.bankType!=='slsp').map(a=>({id:a.id,name:a.name})),{id:'__all',name:'Všetko'}];
  host.innerHTML='<div style="display:flex;gap:8px;overflow-x:auto;padding:2px 0 10px;align-items:center"><span style="font-size:10px;color:var(--mu);flex-shrink:0;font-weight:600;letter-spacing:.5px">ÚČET</span><div class="seg">'+tabs.map(t=>{
    const active=_anBank===t.id;
    return `<button class="${active?'on':''}" onclick="_setAnBank('${t.id}')">${esc(t.name)}</button>`;
  }).join('')+'</div></div>';
}
function _setAnBank(id){ _anBank=id; _renderAnScopeTabs('an-scope-tabs'); _renderAnScopeTabs('dash-scope-tabs'); _renderAnScopeTabs('preh-scope-tabs'); _renderAnScopeTabs('kt-scope-tabs'); _anRerender(); }
function _anRerender(){
  try{ if(document.getElementById('pg-dashboard')?.classList.contains('on')) rDash(); }catch(e){}
  try{ if(document.getElementById('pg-analyza')?.classList.contains('on')){ renderHomeStrip(); renderExclTagChips(); if(anView==='period')renderPeriodReport(); else if(anView==='sankey')renderSankey(); else if(anView==='tags')renderTagReport(); else if(anView==='trends')renderTrends(); else renderPivot(); } }catch(e){}
  try{ if(document.getElementById('pg-transactions')?.classList.contains('on') && _txSub==='check'){ rBalanceChart(); rCycSec(); } }catch(e){}
  try{ if(document.getElementById('pg-prehlady')?.classList.contains('on')){ initPrehlady(); try{renderCashflow();}catch(e){} } }catch(e){}
}

