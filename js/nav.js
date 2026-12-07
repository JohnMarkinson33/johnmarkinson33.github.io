// ==================== NAVIGATION ====================
// ── v169: MODULY A DOMOV ─────────────────────────────────────────────
const MODULE_INFO = [
  {id:'budget',    n:'Rozpočet',          d:'Limity kategórií, fixné vs. flexibilné, plán vs. skutočnosť.'},
  {id:'goals',     n:'Ciele',             d:'Sporiace ciele a príspevky do nich.'},
  {id:'recurring', n:'Pravidelné platby', d:'Definície, stav v mesiaci a návrhy z histórie. Nadchádzajúce platby nad Analýzou fungujú aj pri vypnutom module — z definícií, ktoré už máš.'},
  {id:'dashboard', n:'Dashboard',         d:'Pôvodná prehľadová obrazovka: predpoveď a projekcia zostatku, výdavky v čase, kategórie, top obchodníci. (Stav účtu v čase, cyklus kreditky a pohľadávky sú v Transakciách.)'},
];
function homePage(){ return 'analyza'; }
function applyModules(){
  document.querySelectorAll('.nav .nb[data-mod]').forEach(b=>{ b.style.display = modules[b.dataset.mod] ? '' : 'none'; });
}
function setModule(id,on){
  modules[id]=!!on; applyModules(); saveD();
}
function renderModuleList(){
  const el=document.getElementById('mod-list'); if(!el) return;
  el.innerHTML=MODULE_INFO.map(m=>`<div class="mod-row">
    <input type="checkbox" id="mod-${m.id}" ${modules[m.id]?'checked':''} onchange="setModule('${m.id}',this.checked)">
    <label for="mod-${m.id}"><div class="mod-n">${m.n}</div><div class="mod-d">${m.d}</div></label>
  </div>`).join('');
}

// Pás kľúčových čísel nad Analýzou: stav účtu, spotreba mesiaca, čisté čerpanie kreditky,
// nadchádzajúce platby. Čísla idú cez tie isté funkcie ako zvyšok appky (anTx,
// sumSpendParts, ccCycleStats, getUpcomingPayments) — žiadny vlastný výpočet.
function renderHomeStrip(){
  const host=document.getElementById('home-strip'); if(!host) return;
  if(!TX.length){ host.innerHTML=''; return; }
  const now=new Date(), ny=now.getFullYear(), nm=now.getMonth();
  const mNamesL=['január','február','marec','apríl','máj','jún','júl','august','september','október','november','december'];
  const accB=_scopeBalance();
  const cur=sumSpendParts(anTx({year:ny,month:nm}).filter(t=>t.amount<0));
  const pd=new Date(ny,nm-1,1);
  const prev=sumSpendParts(anTx({year:pd.getFullYear(),month:pd.getMonth()}).filter(t=>t.amount<0)).spend;
  const diff=prev?((cur.spend-prev)/prev*100):null;
  let html=`
    <div class="sc ${accB>=0?'g':'r'}" onclick="goCheck()" title="Stav účtu v čase — kontrola s bankou">
      <div class="sc-l">Stav účtu</div>
      <div class="sc-v ${accB>=0?'pos':'neg'}">${fe(accB)}</div>
      <div class="sc-s">${openingBalance?'vrátane počiat. zostatku':'súhrn pohybov'}</div>
    </div>
    <div class="sc r" onclick="dashDrillMonth()" title="Rozpad podľa kategórií">
      <div class="sc-l">Spotreba · ${mNamesL[nm]}</div>
      <div class="sc-v neg">${fabs(cur.spend)}</div>
      <div class="sc-s">${diff===null?'prvý mesiac':'vs minulý '+(diff>=0?'+':'')+diff.toFixed(0)+' %'}</div>
      ${cur.saved>0.005?`<div class="sc-s" style="color:var(--pur)">+ odložené <span style="white-space:nowrap">${fabs(cur.saved)}</span></div>`:''}
    </div>`;
  const ccTx=TX.filter(t=>t.source==='credit_card');
  if(ccTx.length){
    const mon=[...new Set(ccTx.map(t=>cycMKey(t)).filter(Boolean))].sort().reverse()[0];
    const st=ccCycleStats(ccTx.filter(t=>cycMKey(t)===mon));
    const [cy,cm_]=mon.split('-');
    html+=`
    <div class="sc b" onclick="goCheck()" title="Cyklus kreditky — kontrola s bankou">
      <div class="sc-l">Kreditka · ${+cm_}/${cy}</div>
      <div class="sc-v" style="color:var(--acc3)">${fabs(st.cerpNet)}</div>
      <div class="sc-s">čisté čerpanie${st.refunds>0.005?' · hrubé <span style="white-space:nowrap">'+fabs(st.debits)+'</span>':''}</div>
    </div>`;
  }
  const up=(recurDefs||[]).length?getUpcomingPayments(14):[];
  if(up.length){
    html+=`
    <div class="sc y hs-up">
      <div class="sc-l">Nadchádzajúce · 14 dní</div>
      ${up.slice(0,3).map(it=>`<div class="hs-up-row">
        <span class="hs-up-d">${it.date.getDate()}.${it.date.getMonth()+1}.</span>
        <span class="hs-up-n">${esc(it.rec.name||it.rec.keyword||'—')}</span>
        <span class="hs-up-a" style="color:${it.isIncome?'var(--grn)':'var(--red)'}">${it.isIncome?'+':'−'}${fabs(it.amount)}</span>
      </div>`).join('')}
      ${up.length>3?`<div class="sc-s">+ ďalšie ${up.length-3}</div>`:''}
    </div>`;
  }
  host.innerHTML=html;
}

// Tab Trendy v Analýze (porovnanie období, cashflow, miera úspor — predtým stránka Prehľady)
function renderTrends(){
  try{ initPrehlady(); }catch(e){ console.error('initPrehlady',e); }
  try{ renderCashflow(); }catch(e){ console.error('renderCashflow',e); }
}

// v165: rozpad dlaždice Dashboardu — otvorí mesačný pivot aktuálneho mesiaca,
// kde je spotreba aj blok „Odložené" po kategóriách a s drill-down na transakcie.
function dashDrillMonth(){
  const now=new Date();
  anYear=now.getFullYear(); anMonth=now.getMonth();
  go('analyza');
  if(anView!=='monthly'){
    const btn=document.querySelector('#pg-analyza .an-tab[onclick*="monthly"]');
    if(btn) setAnView('monthly',btn);
  }
}
function go(nm) {
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('on'));
  document.querySelectorAll('.nb').forEach(b=>b.classList.remove('on'));
  document.getElementById('pg-'+nm).classList.add('on');
  const btn=document.querySelector(`.nb[onclick="go('${nm}')"]`);
  if(btn)btn.classList.add('on');
  try{
    if (nm==='dashboard') rDash();
    if (nm==='transactions') {
      updateFilters();
      const setV=(id,v)=>{const el=document.getElementById(id);if(el&&v)el.value=v;};
      setV('tx-q',txFilters.q); setV('f-src',txFilters.src); setV('f-cat',txFilters.cat);
      setV('f-mon',txFilters.mon); setV('f-typ',txFilters.typ);
      updateTagFilter(); renderTx();
      if(_txSub!=='list') txSub(_txSub);
    }
    if (nm==='data') dataSub(_dataSub||'import');
    if (nm==='analyza'){_renderAnScopeTabs('an-scope-tabs'); renderHomeStrip(); renderExclTagChips(); renderPivot(); if(anView==='trends') renderTrends();}
    if (nm==='budget') renderBudget();
    if (nm==='goals') renderGoals();
    if (nm==='networth') renderNetWorth();
    if (nm==='prehlady'){_renderAnScopeTabs('preh-scope-tabs'); initPrehlady(); try{renderCashflow();}catch(e){}}
  }catch(e){
    console.error('go('+nm+')',e);
    const pg=document.getElementById('pg-'+nm);
    if(pg) pg.insertAdjacentHTML('beforeend','<div style="color:var(--red);font-size:12px;padding:20px;text-align:center">⚠ Chyba pri otvorení: '+(e&&e.message||e)+'</div>');
  }
}

// ---- v170: podzáložky Transakcií (Zoznam / Kontrola s bankou / Pohľadávky) ----
let _txSub='list';
function txSub(name){
  _txSub=name;
  document.querySelectorAll('#pg-transactions > .data-sec').forEach(x=>x.classList.remove('on'));
  document.querySelectorAll('#tx-subnav .snb').forEach(b=>b.classList.remove('on'));
  document.getElementById('ts-'+name)?.classList.add('on');
  document.querySelector(`#tx-subnav .snb[data-sub="${name}"]`)?.classList.add('on');
  try{
    // grafy kresliť až keď je sekcia viditeľná — canvas potrebuje skutočnú šírku
    if(name==='check'){ _renderAnScopeTabs('kt-scope-tabs'); rBalanceChart(); rCycSec(); }
    if(name==='debts'){ renderDebtWidget();
      const w=document.getElementById('debt-widget'), e=document.getElementById('debt-empty');
      if(e) e.style.display = (w && w.style.display!=='none') ? 'none' : ''; }
  }catch(e){ console.error('txSub('+name+')',e); }
}
function goCheck(){ go('transactions'); txSub('check'); }

// ---- Sub-navigácia v zlúčenom tabe "Dáta" (Import / Kategórie & pravidlá / Tagy / Záloha) ----
let _dataSub='import';
function dataSub(name){
  _dataSub=name;
  document.querySelectorAll('#pg-data .data-sec').forEach(s=>s.classList.remove('on'));
  document.querySelectorAll('#data-subnav .snb').forEach(b=>b.classList.remove('on'));
  const sec=document.getElementById('ds-'+name); if(sec) sec.classList.add('on');
  const btn=document.querySelector(`#data-subnav .snb[data-sub="${name}"]`); if(btn) btn.classList.add('on');
  try{
    if(name==='catrules') renderRules();
    if(name==='tags' && typeof renderTagManager==='function') renderTagManager();
    if(name==='backup' && typeof updateBkInfo==='function') updateBkInfo();
    if(name==='modules') renderModuleList();
  }catch(e){ console.error('dataSub('+name+')',e); }
}

