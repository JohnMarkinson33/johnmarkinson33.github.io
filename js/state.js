// ==================== STATE ====================
let TX=[], deletedTX=[], editLog=[], budgets={}, budgetLimits=[], budgetMoves=[], goals=[], netWorthItems=[], netWorthSnapshots=[], fundNames={}, openingBalance=0, rules=[], customCats=[], visCols=['date','main','place','source','cat','amount'];
let colWidths={};  // persisted column widths for resizing
let ibanNames={};  // {iban: displayName} global contact book
let _crCol=null,_crX=0,_crW=0; // column resize state
let bulkMode=false, bulkSelected=new Set(); // bulk select mode
let _cpBulkMode=false; // cat picker called from bulk action bar
let recurDefs=[];
let recurIgnored=[];
let recurMarks={pins:{},blocks:{},excl:{},incl:{}}; // per-month recurring overrides (Store + zálohy)
function _rmK(recId,yr,mo){return recId+'_'+yr+'_'+mo;}
function getRecPin(recId,yr,mo){return recurMarks.pins[_rmK(recId,yr,mo)]||null;}
function setRecPin(recId,yr,mo,txId){recurMarks.pins[_rmK(recId,yr,mo)]=txId;saveD();}
function clearRecPin(recId,yr,mo){delete recurMarks.pins[_rmK(recId,yr,mo)];saveD();}
function isRecBlocked(recId,yr,mo){return !!recurMarks.blocks[_rmK(recId,yr,mo)];}
function setRecBlock(recId,yr,mo){recurMarks.blocks[_rmK(recId,yr,mo)]=1;saveD();}
function clearRecBlock(recId,yr,mo){delete recurMarks.blocks[_rmK(recId,yr,mo)];saveD();}
let detFieldsHidden = new Set(); // field labels to hide in detail modal
let pend = {account:[], credit_card:[]}, period = 'month', txPage = 1, txPgSize = 30, txLoadedCount = 0, fTx = [], detId = null;
let anView = 'monthly', anYear = new Date().getFullYear(), anMonth = new Date().getMonth();
let txFilters = {q:'',src:'',cat:'',mon:'',typ:''};
const PG = 30;
let lastDupLog = [];

// ==================== CATEGORIES ====================
// customCats is declared in STATE section above
const BUILTIN_CATS = [
  {id:'potraviny',  l:'Potraviny',   c:'#52d97a', builtin:true},
  {id:'doprava',    l:'Doprava',     c:'#5ea8d8', builtin:true},
  {id:'restauracie',l:'Reštaurácie', c:'#f0a040', builtin:true},
  {id:'nakupy',     l:'Nákupy',      c:'#9d74d6', builtin:true},
  {id:'byvanie',    l:'Bývanie',     c:'#56b3c0', builtin:true},
  {id:'zdravie',    l:'Zdravie',     c:'#e05c5c', builtin:true},
  {id:'zabava',     l:'Zábava',      c:'#c87dd4', builtin:true},
  {id:'cestovanie', l:'Cestovanie',  c:'#60d4b0', builtin:true},
  {id:'sluzby',     l:'Služby',      c:'#d47a9a', builtin:true},
  {id:'sporenie',   l:'Sporenie',    c:'#7ab85e', builtin:true},
  {id:'ostatne',    l:'Ostatné',     c:'#4a6070', builtin:true},
];
function getCatD() { return [...BUILTIN_CATS, ...customCats]; }
function getCAT() { const m={}; getCatD().forEach(c=>m[c.id]=c); return m; }
// Mapuj bankový názov kategórie na finTB kategóriu (zhoda podľa názvu), inak vytvor custom
function _resolveCatByLabel(label){
  const L=String(label||'').trim(); if(!L) return undefined;
  const hit=getCatD().find(c=>String(c.l||'').toLowerCase().trim()===L.toLowerCase());
  if(hit) return hit.id;
  const slug=L.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,24)||'cat';
  let id='bk_'+slug, n=2; while(getCatD().some(c=>c.id===id)){ id='bk_'+slug+'_'+n; n++; }
  customCats.push({id, l:L, c:'#8a96a3', builtin:false});
  return id;
}
const catOptsHtml = () => buildCatSelectHtml(null,false);

const BUILTIN = []; // No built-in rules — users define their own in the Rules tab

function autocat(tx) {
  const f = {
    merchant:    (tx.merchantOverride||tx.merchant||'').toLowerCase(),
    description: (tx.description||'').toLowerCase(),
    place:       (tx.place||'').toLowerCase(),
    info:        (tx.info||'').toLowerCase(),
    iban:        (tx.iban||'').toLowerCase(),
    vs:          (tx.vs||'').toLowerCase(),
    ref:         (tx.ref||'').toLowerCase(),
    type:        (tx.type||'').toLowerCase(),
  };
  f.any = Object.values(f).join(' ');
  for (const r of rules) {
    const hay = r.field === 'any' ? f.any : (f[r.field] ?? f.any);
    if (!hay.includes(r.keyword.toLowerCase())) continue;
    if (r.amtOp && r.amtVal) {
      const absAmt = Math.abs(tx.amount);
      if (r.amtOp==='lt' && absAmt >= r.amtVal) continue;
      if (r.amtOp==='gt' && absAmt <= r.amtVal) continue;
      if (r.amtOp==='eq' && Math.abs(absAmt - r.amtVal) > 0.005) continue;
    }
    return {category: r.category, isSplatka: r.isSplatka||undefined};
  }
  // No rule matched — leave uncategorized (null = Nezaradené)
  // 'sporenie' should only be set explicitly by a rule, not auto-assigned
  return {category: null, isSplatka: undefined};
}

// ==================== COLUMNS ====================
const COLS_DEF = [
  {id:'date',      l:'Dátum',           always:true},
  {id:'main',      l:'Obchodník',       always:true},
  {id:'recipient', l:'Príjemca/Platiteľ', always:false},
  {id:'info',      l:'Info pre príjemcu', always:false},
  {id:'place',     l:'Obch. miesto',    always:false},
  {id:'iban',      l:'IBAN',            always:false},
  {id:'vs',        l:'VS',              always:false},
  {id:'ref',       l:'Ref.',            always:false},
  {id:'source',    l:'Zdroj',           always:true},
  {id:'cat',       l:'Kategória',       always:true},
  {id:'amount',    l:'Suma',            always:true},
];

