// ──────────── SYNCHRONIZÁCIA S BANKOU (Tatra Premium API cez Cloudflare Worker) ────────────
let _syncAccCache = null; // posledný /accounts výsledok (nepersistuje sa)

function _syncSaveCfg(){
  syncCfg.url = (document.getElementById('sync-url')?.value || '').trim();
  syncCfg.key = (document.getElementById('sync-key')?.value || '').trim();
  const sel = document.getElementById('sync-iban'); if (sel && sel.value) syncCfg.iban = sel.value;
  saveD();
}
async function _syncFetch(path){
  if(!syncCfg.url) throw new Error('Nastav URL workera.');
  const base = syncCfg.url.replace(/\/+$/, '');
  const r = await fetch(base + path, { headers: { 'x-app-key': syncCfg.key || '' } }); // hlavička znesie aj # v hesle
  const d = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(d.error || ('HTTP '+r.status));
  return d;
}
// Surová API transakcia → tvar finTB (rovnaké polia ako Tatra XLSX parser)
function _syncMapTx(rt){
  const [y,m,d] = String(rt.bookingDate||'').split('-').map(Number);
  const amount = (rt.transactionAmount && rt.transactionAmount.amount) || 0;
  const isCard = !!rt.cardNumber || !!rt.tradingPartyIdentification || rt.btcCode === 'CCRD';
  // Poradie podľa informačnej hodnoty. „PMNT" je KÓD typu platby, nie obchodník.
  // Pozn.: Tatra cez PSD2 pri KARTOVÝCH platbách meno obchodníka NEPOSIELA (creditor=null)
  // → dá sa doplniť len importom výpisu; sync vtedy označí tx ako placeholder.
  const party = amount < 0 ? rt.creditorName : rt.debtorName;
  let merchant, iban, placeholder = false;
  if (rt.tradingPartyIdentification) merchant = rt.tradingPartyIdentification;
  else if (party) { merchant = party; iban = amount < 0 ? rt.creditorAccount?.iban : rt.debtorAccount?.iban; }
  else if (rt.remittanceInformationUnstructured) merchant = rt.remittanceInformationUnstructured;
  else if (rt.btcCode === 'CCRD' && rt.btcSub === 'CWDL') { merchant = 'Výber hotovosti'; placeholder = true; }
  else if (rt.btcCode === 'CCRD') { merchant = 'Kartová platba'; placeholder = true; }
  else { merchant = rt.additionalInformation || rt.bankTransactionCode || 'Platba'; placeholder = true; }
  if (merchant && merchant.length > 60) merchant = merchant.slice(0, 60).trim();
  return {
    tbId: String(rt.transactionId),
    date: new Date(y, (m||1)-1, d||1), // lokálny čas — žiadny UTC posun
    amount, merchant,
    description: rt.additionalInformation || rt.bankTransactionCode || undefined,
    info: rt.remittanceInformationUnstructured || undefined,
    iban, vs: rt.variableSymbol || undefined,
    cardNo: rt.cardNumber || undefined,
    place: rt.tradingPartyAddress || undefined,
    syncPlaceholder: placeholder || undefined, // meno obchodníka banka nedodala
    source: 'account',
  };
}
function _syncRuleCat(t){ // auto-kategorizácia rovnakým matcherom ako import
  try{ const m=_matchRule(t); if(!m) return;
    const cid = (typeof m==='string') ? m : (m.catId || m.cat || m.category);
    if(cid) t.category = cid;
  }catch(e){}
}
// Aplikácia stiahnutých transakcií: dedup cez tbId + "claim" starých XLSX riadkov
function _syncApply(list){
  const have = new Set(TX.map(t=>t.tbId).filter(Boolean));
  let added=0, claimed=0, skipped=0;
  (list||[]).forEach(rt=>{
    if ((rt.transactionState||'BOOKED') !== 'BOOKED') { skipped++; return; } // pending sa ešte mení
    const mt = _syncMapTx(rt);
    if (have.has(mt.tbId)) { skipped++; return; }
    // Rovnaká suma + blízky dátum + tatra + ešte bez tbId → tá istá tx z XLSX importu, len ju označkujeme.
    // Tolerancia ±4 dni: banka posiela dátum zaúčtovania, výpis môže mať dátum transakcie.
    // POZOR: kandidát musí byť z BEŽNÉHO ÚČTU. Transakcie kreditky nemajú pole `bank`,
    // takže txBank() im vráti 'tatra' — bez `source==='account'` by sync claimol tx kreditky,
    // účtová tx by sa nepridala a accountBalance() (ráta len source==='account') by o ňu prišiel.
    // Korekčné riadky rekonciliácie (reconAdjust) sú tiež mimo — nemajú náprotivok v banke.
    const cands = TX.filter(t=>!t.tbId && t.source==='account' && !t.reconAdjust
      && txBank(t)==='tatra' && t.date
      && Math.abs((t.amount||0)-mt.amount)<0.005
      && Math.abs(eDate(t)-mt.date) <= 4*864e5);
    if (cands.length) {
      cands.sort((a,b)=>Math.abs(eDate(a)-mt.date)-Math.abs(eDate(b)-mt.date)); // najbližší dátum vyhráva
      cands[0].tbId = mt.tbId; have.add(mt.tbId); claimed++; return;
    }
    const nt = { id:'tx_'+Math.random().toString(36).slice(2), syncAdded:true, ...mt };
    _syncRuleCat(nt);
    TX.push(nt); have.add(mt.tbId); added++;
  });
  if (added) TX.sort((a,b)=>b.date-a.date);
  return {added, claimed, skipped};
}
async function _syncLoadAccounts(){
  const st=document.getElementById('sync-status');
  try{
    _syncSaveCfg();
    if(st) st.textContent='Načítavam účty…';
    const d = await _syncFetch('/accounts');
    _syncAccCache = d.accounts || [];
    const sel=document.getElementById('sync-iban');
    if(sel){
      sel.innerHTML = _syncAccCache.map(a=>{
        const ib=a.accountReference?.iban||''; const bal=(a.balances||[]).find(b=>b.balanceType==='interimAvailable');
        return `<option value="${escA(ib)}">${esc(a.bankName||a.bankCode||'?')} · ${esc(ib)}${bal?(' · '+fe(bal.balanceAmount.amount)):''}</option>`;
      }).join('');
      if (syncCfg.iban && [...sel.options].some(o=>o.value===syncCfg.iban)) sel.value=syncCfg.iban;
      syncCfg.iban = sel.value; saveD();
    }
    const acc=_syncAccCache.find(a=>a.accountReference?.iban===syncCfg.iban)||_syncAccCache[0];
    const ce=document.getElementById('sync-consent');
    if(ce&&acc&&acc.consentExpirationDate){ const dt=new Date(acc.consentExpirationDate); const days=Math.round((dt-Date.now())/864e5);
      ce.innerHTML='Súhlas platný do <b>'+dt.toLocaleDateString('sk')+'</b>'+(days<=7?' <span style="color:var(--red)">(o '+days+' dní vyprší — obnov cez ▶ Pripojiť)</span>':''); }
    if(st) st.textContent='Účty načítané ('+_syncAccCache.length+').';
  }catch(e){ if(st) st.innerHTML='<span style="color:var(--red)">'+esc(String(e.message||e))+'</span>'; }
}
async function _syncNow(){
  const st=document.getElementById('sync-status');
  try{
    _syncSaveCfg();
    if(!syncCfg.iban){ alert('Najprv klikni „Načítať účty" a vyber účet.'); return; }
    if(st) st.textContent='Sťahujem transakcie…';
    let from;
    if(syncCfg.last){ const d=new Date(syncCfg.last); d.setDate(d.getDate()-5); from=localDateKey(d); } // 5-dňový presah pre istotu
    else { const d=new Date(Date.now()-90*864e5); from=localDateKey(d); }
    const d = await _syncFetch('/sync?iban='+encodeURIComponent(syncCfg.iban)+'&from='+from);
    const res = _syncApply(d.transactions||[]);
    syncCfg.last = localDateKey(new Date());
    saveD();
    try{ updateFilters(); }catch(e){}
    try{ if(document.getElementById('pg-transactions')?.classList.contains('on')) renderTx(); }catch(e){}
    try{ if(typeof updateBkInfo==='function') updateBkInfo(); }catch(e){}
    try{ _renderReconciliation(); }catch(e){}
    if(st) st.innerHTML='✓ Hotovo: <b style="color:var(--grn)">'+res.added+' nových</b> · '+res.claimed+' spárovaných s importom · '+res.skipped+' preskočených (duplicitné/pending). Stiahnuté od '+from+'.';
  }catch(e){ if(st) st.innerHTML='<span style="color:var(--red)">'+esc(String(e.message||e))+'</span>'+(String(e.message||'').includes('not_connected')?' — klikni ▶ Pripojiť banku.':''); }
}
// Prevzatie zostatku z banky: upraví počiatočný zostatok tak, aby vypočítaný == bankový (interimAvailable)
function _syncAdoptBalance(){
  const acc=(_syncAccCache||[]).find(a=>a.accountReference?.iban===syncCfg.iban) || (_syncAccCache||[])[0];
  const bal=acc && ((acc.balances||[]).find(b=>b.balanceType==='interimAvailable') || (acc.balances||[])[0]);
  if(!bal){ alert('Najprv klikni „Načítať účty".'); return; }
  const bank=bal.balanceAmount.amount;
  const cur=accountBalance('tatra');
  const diff=Math.round((bank-cur)*100)/100;
  if(Math.abs(diff)<0.005){ alert('Zostatok už sedí s bankou ('+fe(bank)+').'); return; }
  if(!confirm('Bankový zostatok: '+fe(bank)+'\nVypočítaný v appke: '+fe(cur)+'\n\nUpraviť počiatočný zostatok o '+fe(diff)+', aby sedeli na cent?')) return;
  openingBalance=Math.round((openingBalance+diff)*100)/100;
  saveD();
  try{ _renderReconciliation(); }catch(e){}
  try{ if(document.getElementById('pg-dashboard')?.classList.contains('on')) rDash(); }catch(e){}
  const st=document.getElementById('sync-status');
  if(st) st.innerHTML='✓ Počiatočný zostatok upravený — vypočítaný teraz sedí s bankou: <b style="color:var(--grn)">'+fe(accountBalance('tatra'))+'</b>';
}
// Odstránenie transakcií pridaných synchronizáciou. Spárované (claimnuté) XLSX riadky
// sa NEMAŽÚ — len sa im odoberie bankové ID, takže ostávajú aj s kategóriami a tagmi.
function _syncPurge(){
  const added = TX.filter(t=>t.syncAdded);
  const marked = TX.filter(t=>t.tbId && !t.syncAdded);
  if(!added.length && !marked.length){ alert('Žiadne synchronizované transakcie.'); return; }
  if(!confirm('Odstrániť '+added.length+' transakcií pridaných synchronizáciou?\n\n'+marked.length+' pôvodných (spárovaných) sa zachová — odoberie sa im len bankové ID.\n\nTáto akcia sa nedá vrátiť.')) return;
  const rm=new Set(added.map(t=>t.id));
  TX=TX.filter(t=>!rm.has(t.id));
  marked.forEach(t=>{ delete t.tbId; });
  syncCfg.last=null;
  saveD();
  try{ updateFilters(); }catch(e){}
  try{ if(document.getElementById('pg-transactions')?.classList.contains('on')) renderTx(); }catch(e){}
  try{ _renderReconciliation(); }catch(e){}
  const st=document.getElementById('sync-status');
  if(st) st.innerHTML='🧹 Odstránených '+added.length+' · zachovaných '+marked.length+' pôvodných.';
}
// Náprava po chybe do v159: claim v _syncApply nebol obmedzený na source==='account',
// takže sync mohol označiť tx KREDITKY cudzím bankovým ID. Účtová tx sa vtedy nepridala
// a accountBalance() o ňu prišiel — a ďalší sync ju už preskakoval (tbId je „videná").
// Toto tie chybné ID odoberie a resetne kurzor, aby sa transakcie stiahli nanovo.
function _syncFixBadIds(){
  const bad = TX.filter(t=>t.tbId && t.source!=='account');
  if(!bad.length){ alert('Žiadne chybné bankové ID — všetky sú na transakciách bežného účtu.'); return; }
  if(!confirm('Nájdených '+bad.length+' transakcií mimo bežného účtu s bankovým ID (chyba do v159).\n\nOdobrať im ID a stiahnuť pri najbližšej synchronizácii nanovo?\n\nSamotné transakcie sa nemažú.')) return;
  bad.forEach(t=>{ delete t.tbId; });
  syncCfg.last=null; // ďalší sync ide znova od začiatku, nech doplní chýbajúce účtové tx
  saveD();
  try{ updateFilters(); }catch(e){}
  try{ if(document.getElementById('pg-transactions')?.classList.contains('on')) renderTx(); }catch(e){}
  try{ _renderReconciliation(); }catch(e){}
  const st=document.getElementById('sync-status');
  if(st) st.innerHTML='🧹 Opravených '+bad.length+' chybných ID. Spusti <b>🔄 Synchronizovať teraz</b>, aby sa chýbajúce transakcie doplnili.';
}
function _renderSyncSec(){
  const host=document.getElementById('sync-sec'); if(!host) return;
  host.innerHTML=`<div style="border-top:1px solid var(--bd);padding-top:14px">
    <div class="mt" style="font-size:13px;margin-bottom:4px">🔄 Synchronizácia s bankou <span style="font-size:9px;color:var(--mu);font-weight:400">(Premium API cez Worker)</span></div>
    <div style="font-size:11px;color:var(--mu);margin-bottom:10px;line-height:1.5">Transakcie sa stiahnu priamo z banky. Duplicitám bráni bankové ID transakcie; staršie XLSX importy sa automaticky spárujú.</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
      <input id="sync-url" placeholder="URL workera (https://…workers.dev)" value="${escA(syncCfg.url||'')}" onchange="_syncSaveCfg()" style="flex:2;min-width:200px;padding:6px">
      <input id="sync-key" type="password" placeholder="APP_KEY" value="${escA(syncCfg.key||'')}" onchange="_syncSaveCfg()" style="flex:1;min-width:120px;padding:6px">
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
      <button class="btn" onclick="window.open((syncCfg.url||'').replace(/\\/+$/,'')+'/connect','_blank')" style="font-size:11px;color:var(--acc2);border-color:var(--acc2)">▶ Pripojiť banku</button>
      <button class="btn" onclick="_syncLoadAccounts()" style="font-size:11px">Načítať účty</button>
      <select id="sync-iban" onchange="_syncSaveCfg()" style="flex:1;min-width:180px;padding:6px">${syncCfg.iban?`<option value="${escA(syncCfg.iban)}">${esc(syncCfg.iban)}</option>`:'<option value="">— najprv načítaj účty —</option>'}</select>
    </div>
    <div id="sync-consent" style="font-size:10px;color:var(--mu);margin-bottom:8px"></div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <button class="btn prim" onclick="_syncNow()" style="font-size:12px;padding:7px 16px">🔄 Synchronizovať teraz</button>
      <button class="btn" onclick="_syncAdoptBalance()" style="font-size:11px" title="Nastaví počiatočný zostatok tak, aby vypočítaný zostatok sedel s bankou na cent">📥 Prevziať zostatok z banky</button>
      <button class="btn" onclick="_syncFixBadIds()" style="font-size:11px;color:var(--acc2);border-color:var(--acc2)" title="Odoberie bankové ID transakciám mimo bežného účtu (chyba do v159) — chýbajúce transakcie sa doplnia pri najbližšej synchronizácii">🩹 Opraviť chybné bankové ID</button>
      <button class="btn" onclick="_syncPurge()" style="font-size:11px;color:var(--red);border-color:var(--red)" title="Vymaže len transakcie pridané synchronizáciou; pôvodné importované ostávajú">🧹 Odstrániť synchronizované</button>
      <span id="sync-status" style="font-size:11px;color:var(--mu)">${syncCfg.last?('Naposledy: '+syncCfg.last):''}</span>
    </div>
  </div>`;
}

function openAccounts(){ _accEditId=null; const f=document.getElementById('acc-form'); if(f)f.style.display='none'; const b=document.getElementById('acc-add-btn'); if(b)b.style.display=''; _renderAccountsList(); _renderReconciliation(); _renderSyncSec(); document.getElementById('m-accounts').classList.add('on'); }

