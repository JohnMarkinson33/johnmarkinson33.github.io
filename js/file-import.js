// ==================== FILE HANDLING ====================
function dzO(e,id) { e.preventDefault(); document.getElementById(id).classList.add('drag'); }
function dzX(id) { document.getElementById(id).classList.remove('drag'); }
function dzD(e,t) { e.preventDefault(); dzX(t==='account'?'dz-a':'dz-c'); [...e.dataTransfer.files].forEach(f=>qF(f,t)); }
function onF(inp,t) { [...inp.files].forEach(f=>qF(f,t)); inp.value=''; }
function qF(f,t) { pend[t].push(f); renderPend(); document.getElementById('imp-btn').disabled = false; }
function renderPend() {
  ['account','credit_card'].forEach(t => {
    const el = document.getElementById(t==='account'?'fl-a':'fl-c');
    el.innerHTML = pend[t].map((f,i) => `<div class="fi"><span>${esc(f.name)}</span><button class="frm" onclick="rmF('${t}',${i})">✕</button></div>`).join('');
  });
}
function rmF(t,i) { pend[t].splice(i,1); renderPend(); }

async function doImport() {
  openingBalance = parseFloat(document.getElementById('ob').value)||0;
  const msgs = []; lastDupLog = [];
  const rB = f => new Promise(res => { const r=new FileReader(); r.onload=e=>res(e.target.result); r.readAsArrayBuffer(f); });

  for (const f of pend.credit_card) {
    try {
      // v178: kódovanie sa zisťuje z bajtov (UTF-8 aj windows-1250), nie natvrdo 1250
      const txs = parseCCcsv(_decodeCsv(await rB(f)));
      const {added, upgraded, msCovered, textFixed, dupLog} = mergeTransactions(txs, 'credit_card');
      lastDupLog.push(...dupLog);
      const upMsg = upgraded ? `, ${upgraded} Autorizovaná→Zúčtovaná` : '';
      const msMsg = msCovered > 0 ? `, ${msCovered} už rozdelených medzi mesiace` : '';
      const existRefreshed = txs.length - added - upgraded - msCovered;
      const refMsg = existRefreshed > 0 ? `, ${existRefreshed} aktualizovaných` : '';
      const fixMsg = textFixed > 0 ? `, ${textFixed} opravených mien (diakritika)` : '';
      msgs.push(`<span class="ok">✓ ${f.name}: ${added} nových${upMsg}${msMsg}${refMsg}${fixMsg}</span>`);
    } catch(e) { msgs.push(`<span class="err">✗ ${f.name}: ${e.message}</span>`); }
  }
  // v179: čo ostalo s „?", doplní slovník (aj zo slov, ktoré priniesol tento import)
  if (pend.credit_card.length) {
    const wf=_repairCcWords(TX);
    if(wf) msgs.push(`<span class="ok">✓ diakritika doplnená v ${wf} transakciách</span>`);
  }

  for (const f of pend.account) {
    try {
      // Bežný účet chodí v dvoch formátoch — XLS/XLSX aj CSV. Rozlišuje sa príponou;
      // obsah sa načíta raz ako ArrayBuffer a podľa toho sa buď dekóduje, alebo dá SheetJS.
      const buf = await rB(f);
      const txs = /\.csv$/i.test(f.name)
        ? parseAccCSV(_decodeCsv(buf))
        : parseAccXLS(new Uint8Array(buf));
      const {added, enriched, msCovered, crossFmt, dupLog} = mergeTransactions(txs, 'account');
      lastDupLog.push(...dupLog);
      const enrMsg = enriched > 0 ? `, ${enriched} doplnených k synchronizovaným` : '';
      const msMsg2 = msCovered > 0 ? `, ${msCovered} už rozdelených medzi mesiace` : '';
      const cfMsg = crossFmt > 0 ? `, ${crossFmt} už evidovaných z iného formátu` : '';
      const refreshed = txs.length - added - enriched - msCovered - crossFmt;
      const refMsg = refreshed > 0 ? `, ${refreshed} aktualizovaných z exportu` : '';
      msgs.push(`<span class="ok">✓ ${f.name}: ${added} nových${enrMsg}${msMsg2}${refMsg}</span>`);
    } catch(e) { msgs.push(`<span class="err">✗ ${f.name}: ${e.message}</span>`); }
  }

  TX.sort((a,b) => b.date-a.date);
  document.getElementById('imp-log').innerHTML = msgs.join('<br>');
  document.getElementById('txc').textContent = TX.length + ' transakcií';
  updateBadges();

  // Dedup log
  const db = document.getElementById('dup-box');
  const genuineDups = lastDupLog.filter(d=>d.type==='genuine_dup');
  const upgrades = lastDupLog.filter(d=>d.type==='upgrade');
  const enrichedLog = lastDupLog.filter(d=>d.type==='enriched');
  if (lastDupLog.length) {
    db.style.display = 'block';
    let hdrParts = [];
    if (upgrades.length) hdrParts.push(`${upgrades.length}× Autorizovaná→Zúčtovaná`);
    if (enrichedLog.length) hdrParts.push(`${enrichedLog.length}× doplnené meno k synchronizovanej`);
    const cfLog = lastDupLog.filter(d=>d.type==='crossfmt');
    if (cfLog.length) hdrParts.push(`${cfLog.length}× už evidované z iného formátu výpisu (nepridané znova)`);
    const msLog = lastDupLog.filter(d=>d.type==='msplit');
    if (msLog.length) hdrParts.push(`${msLog.length}× už rozdelené medzi mesiace (nepridané znova)`);
    if (genuineDups.length) hdrParts.push(`${genuineDups.length}× nová identická transakcia (legitímny duplikát)`);
    document.getElementById('dup-hdr-txt').textContent = hdrParts.join(' · ') + ' — klikni pre detail';
    document.getElementById('dup-tbody').innerHTML = lastDupLog.map(({tx,reason,type}) =>
      `<tr>
        <td>${fd(tx.date)}</td>
        <td>${esc((tx.merchant||'—').slice(0,30))}</td>
        <td style="color:${type==='upgrade'?'var(--grn)':'var(--acc2)'}">${tx.amount>=0?'+':''}${tx.amount.toFixed(2)}€</td>
        <td>${reason}</td>
      </tr>`).join('');
    document.getElementById('dup-body').classList.remove('on');
    document.getElementById('dup-arr').textContent = '▼';
  } else { db.style.display = 'none'; }

  pend = {account:[], credit_card:[]}; renderPend();
  updateFilters(); updateBkInfo(); saveD();
  if (TX.length) go(homePage());
}

function toggleDupLog() {
  const b = document.getElementById('dup-body'); const a = document.getElementById('dup-arr');
  b.classList.toggle('on'); a.textContent = b.classList.contains('on') ? '▲' : '▼';
}

function clearAll() {
  if (!confirm('Vymazať všetky transakcie a nastavenia?')) return;
  TX=[]; budgets={}; openingBalance=0; rules=[]; recurDefs=[];
  document.getElementById('txc').textContent = '0 transakcií';
  document.getElementById('imp-log').innerHTML = '';
  document.getElementById('dup-box').style.display = 'none';
  saveD(); renderRules(); updateBkInfo();
}

