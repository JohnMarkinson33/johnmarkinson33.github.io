// ──────────── XLSX EXPORT ────────────
function openExportConfig(){
  const sel=document.getElementById('xp-range'); if(!sel)return;
  const mk=new Set(), ys=new Set();
  anTx({}).forEach(t=>{ const d=eDate(t); if(d){ mk.add(d.getFullYear()+'-'+String(d.getMonth()).padStart(2,'0')); ys.add(d.getFullYear()); } });
  const now=new Date(); mk.add(now.getFullYear()+'-'+String(now.getMonth()).padStart(2,'0')); ys.add(now.getFullYear());
  const ya=[...ys].sort().reverse(), ma=[...mk].sort().reverse();
  let html='<option value="all">Všetko</option>';
  html+='<optgroup label="Rok">'+ya.map(y=>`<option value="y:${y}">Rok ${y}</option>`).join('')+'</optgroup>';
  html+='<optgroup label="Mesiac">'+ma.map(k=>{const p=k.split('-');return `<option value="m:${k}">${_rpMonNames[+p[1]]} ${p[0]}</option>`;}).join('')+'</optgroup>';
  sel.innerHTML=html;
  document.getElementById('m-export').classList.add('on');
}

function _buildExportWorkbook(txns){
  const wb=XLSX.utils.book_new();
  const EUR='#,##0.00" €"';
  const txS=txns.slice().sort((a,b)=>eDate(a)-eDate(b));
  const aoa=[['Dátum','Obchodník','Kategória','Tagy','Suma','Môj podiel','Účet']];
  txS.forEach(t=>{ aoa.push([ eDate(t), eMerchant(t), _rpCatName(t.category), (t.tags||[]).join(', '), t.amount||0, Math.round(txMyAmount(t)*100)/100, (typeof _accName==='function'?_accName(txBank(t)):txBank(t)) ]); });
  const wsT=XLSX.utils.aoa_to_sheet(aoa,{cellDates:true});
  const rgT=XLSX.utils.decode_range(wsT['!ref']);
  for(let r=1;r<=rgT.e.r;r++){
    const dc=wsT[XLSX.utils.encode_cell({r,c:0})]; if(dc)dc.z='dd.mm.yyyy';
    const ac=wsT[XLSX.utils.encode_cell({r,c:4})]; if(ac)ac.z=EUR;
    const mc=wsT[XLSX.utils.encode_cell({r,c:5})]; if(mc)mc.z=EUR;
  }
  wsT['!cols']=[{wch:11},{wch:26},{wch:16},{wch:18},{wch:12},{wch:12},{wch:14}];
  wsT['!freeze']={xSplit:0,ySplit:1};
  XLSX.utils.book_append_sheet(wb, wsT, 'Transakcie');
  const cmap={};
  txns.forEach(t=>{ if((t.amount||0)<0) getTxCatAmounts(t).forEach(p=>{ const v=Math.abs(p.amount||0); if(v>0)cmap[p.category]=(cmap[p.category]||0)+v; }); });
  const cats=Object.entries(cmap).map(([id,v])=>({id,v})).sort((a,b)=>b.v-a.v);
  const caoa=[['Kategória','Výdavky','Podiel']];
  cats.forEach(c=>caoa.push([_rpCatName(c.id), c.v, null]));
  const cTot=caoa.length+1;
  caoa.push(['Spolu', null, null]);
  const wsC=XLSX.utils.aoa_to_sheet(caoa);
  for(let i=0;i<cats.length;i++){ const r=i+1;
    const bc=wsC[XLSX.utils.encode_cell({r,c:1})]; if(bc)bc.z=EUR;
    wsC[XLSX.utils.encode_cell({r,c:2})]={t:'n', f:`B${r+1}/B${cTot}`, z:'0.0%'};
  }
  wsC[XLSX.utils.encode_cell({r:cats.length+1,c:1})]={t:'n', f:`SUM(B2:B${cats.length+1})`, z:EUR};
  wsC['!cols']=[{wch:22},{wch:14},{wch:10}];
  XLSX.utils.book_append_sheet(wb, wsC, 'Kategórie');
  const mo={};
  txns.forEach(t=>{ const d=eDate(t); const k=d.getFullYear()+'-'+String(d.getMonth()).padStart(2,'0'); (mo[k]=mo[k]||{inc:0,exp:0}); const my=txMyAmount(t); if((t.amount||0)>0)mo[k].inc+=my; else mo[k].exp+=Math.abs(my); });
  const mkeys=Object.keys(mo).sort();
  const maoa=[['Mesiac','Príjmy','Výdavky','Rozdiel']];
  mkeys.forEach(k=>{ const p=k.split('-'); maoa.push([_rpMonNames[+p[1]]+' '+p[0], mo[k].inc, mo[k].exp, null]); });
  const mTot=maoa.length+1;
  maoa.push(['Spolu', null, null, null]);
  const wsM=XLSX.utils.aoa_to_sheet(maoa);
  for(let i=0;i<mkeys.length;i++){ const r=i+1;
    const bc=wsM[XLSX.utils.encode_cell({r,c:1})]; if(bc)bc.z=EUR;
    const cc=wsM[XLSX.utils.encode_cell({r,c:2})]; if(cc)cc.z=EUR;
    wsM[XLSX.utils.encode_cell({r,c:3})]={t:'n', f:`B${r+1}-C${r+1}`, z:EUR};
  }
  wsM[XLSX.utils.encode_cell({r:mkeys.length+1,c:1})]={t:'n',f:`SUM(B2:B${mkeys.length+1})`,z:EUR};
  wsM[XLSX.utils.encode_cell({r:mkeys.length+1,c:2})]={t:'n',f:`SUM(C2:C${mkeys.length+1})`,z:EUR};
  wsM[XLSX.utils.encode_cell({r:mkeys.length+1,c:3})]={t:'n',f:`B${mTot}-C${mTot}`,z:EUR};
  wsM['!cols']=[{wch:16},{wch:12},{wch:12},{wch:12}];
  XLSX.utils.book_append_sheet(wb, wsM, 'Mesačný prehľad');
  return wb;
}

function exportXLSX(){
  const val=(document.getElementById('xp-range')||{}).value||'all';
  let txns, label;
  if(val==='all'){ txns=anTx({}); label='vsetko'; }
  else if(val.slice(0,2)==='y:'){ const y=+val.slice(2); txns=anTx({year:y}); label=''+y; }
  else { const p=val.slice(2).split('-'); const y=+p[0], m=+p[1]; txns=anTx({year:y,month:m}); label=p[0]+'-'+String(m+1).padStart(2,'0'); }
  const sc=(_anBank==='__all'?'vsetky':(_anBank==='tatra'?'tatra':(accounts.find(a=>a.id===_anBank)?.name||'tatra'))).replace(/[^a-z0-9]/gi,'');
  const wb=_buildExportWorkbook(txns);
  XLSX.writeFile(wb, `finTB_${sc}_${label}.xlsx`);
  cm('m-export');
}


function _renderBettingBook(accountId){
  const a=accounts.find(x=>x.id===accountId); if(!a)return;
  const s=_slspStats(accountId);
  const tEl=document.getElementById('bet-title'); if(tEl)tEl.textContent='Stávková kniha — '+a.name;
  const moNames=['Jan','Feb','Mar','Apr','Máj','Jún','Júl','Aug','Sep','Okt','Nov','Dec'];
  const fmtM=k=>{ const p=k.split('-'); return moNames[(+p[1])-1]+' '+p[0]; };
  const months=Object.keys(s.mo).sort().reverse();
  const netClr=s.net>=0?'var(--grn)':'var(--red)';
  const rows=months.map(k=>{ const r=s.mo[k]; const net=r.wd-r.dep; return `<tr style="border-bottom:1px solid var(--bd)">
      <td style="padding:6px 8px;font-size:11px">${fmtM(k)}</td>
      <td style="padding:6px 8px;text-align:right;font-size:11px;color:var(--red);font-family:var(--M)">${r.dep?'−'+fabs(r.dep):'—'}</td>
      <td style="padding:6px 8px;text-align:right;font-size:11px;color:var(--grn);font-family:var(--M)">${r.wd?'+'+fabs(r.wd):'—'}</td>
      <td style="padding:6px 8px;text-align:right;font-size:11px;font-weight:700;font-family:var(--M);color:${net>=0?'var(--grn)':'var(--red)'}">${net>=0?'+':'−'}${fabs(net)}</td>
    </tr>`;}).join('');
  const body=`
    <div style="text-align:center;padding:16px;background:var(--s1);border-radius:10px;margin-bottom:14px">
      <div style="font-size:10px;color:var(--mu);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Čistý výsledok</div>
      <div style="font-size:30px;font-weight:800;color:${netClr};font-family:var(--M)">${s.net>=0?'+':'−'}${fabs(s.net)}</div>
      <div style="font-size:10px;color:var(--mu);margin-top:4px">${s.net>=0?'V pluse 📈':'V mínuse 📉'} · ${s.count} stávkových pohybov</div>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:12px">
      <div style="flex:1;padding:10px;background:var(--s2);border-radius:8px;text-align:center">
        <div style="font-size:9px;color:var(--mu);text-transform:uppercase">Vklady do stávkovky</div>
        <div style="font-size:16px;font-weight:700;color:var(--red);font-family:var(--M)">${s.dep?'−'+fabs(s.dep):fabs(0)}</div>
      </div>
      <div style="flex:1;padding:10px;background:var(--s2);border-radius:8px;text-align:center">
        <div style="font-size:9px;color:var(--mu);text-transform:uppercase">Výbery zo stávkovky</div>
        <div style="font-size:16px;font-weight:700;color:var(--grn);font-family:var(--M)">${s.wd?'+'+fabs(s.wd):fabs(0)}</div>
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:14px;font-size:11px;flex-wrap:wrap">
      <div style="flex:1;min-width:140px;padding:8px 10px;border:1px solid var(--bd);border-radius:8px">
        <span style="color:var(--mu)">Zostatok na účte:</span> <b style="font-family:var(--M)">${fe(s.bal)}</b>
      </div>
      ${s.funding?`<div style="flex:1;min-width:140px;padding:8px 10px;border:1px solid var(--bd);border-radius:8px">
        <span style="color:var(--mu)">Dofinancované z účtov:</span> <b style="font-family:var(--M)">${fabs(s.funding)}</b>
      </div>`:''}
    </div>
    ${months.length?`<div style="font-size:11px;font-weight:600;color:var(--mu);margin-bottom:4px;text-transform:uppercase;letter-spacing:.5px">Mesačný rozpad</div>
    <table style="width:100%;border-collapse:collapse">
      <thead><tr style="border-bottom:1px solid var(--bd)">
        <th style="padding:5px 8px;text-align:left;font-size:9px;color:var(--mu);text-transform:uppercase">Mesiac</th>
        <th style="padding:5px 8px;text-align:right;font-size:9px;color:var(--mu);text-transform:uppercase">Vklady</th>
        <th style="padding:5px 8px;text-align:right;font-size:9px;color:var(--mu);text-transform:uppercase">Výbery</th>
        <th style="padding:5px 8px;text-align:right;font-size:9px;color:var(--mu);text-transform:uppercase">Výsledok</th>
      </tr></thead><tbody>${rows}</tbody>
    </table>`:'<div style="text-align:center;color:var(--mu);font-size:12px;padding:20px">Zatiaľ žiadne stávkové pohyby. Naimportuj Slsp výpis (📥).</div>'}
    <div style="font-size:10px;color:var(--mu);margin-top:12px;line-height:1.5;padding:8px 10px;background:var(--s1);border-radius:8px">💡 Výsledok = výbery − vklady (čistý cash-flow). Dofinancovanie z Tatry sa neráta — označ ho ako presun cez „🔎 Nájsť presuny", nech ti nenafukuje výsledok.</div>`;
  const bEl=document.getElementById('bet-body'); if(bEl)bEl.innerHTML=body;
}
function _accSaveForm(){
  const name=document.getElementById('acc-name').value.trim();
  if(!name){ alert('Zadaj názov účtu.'); return; }
  const purpose=document.getElementById('acc-purpose').value.trim();
  const ob=parseFloat(document.getElementById('acc-ob').value)||0;
  const bankType=document.getElementById('acc-banktype').value;
  if(_accEditId){
    const a=accounts.find(x=>x.id===_accEditId);
    if(a){ a.name=name; a.purpose=purpose; a.openingBalance=ob; a.bankType=bankType; }
  } else {
    accounts.push({id:'acc_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), name, purpose, openingBalance:ob, bankType});
  }
  saveD();
  _accCancelForm(); _renderAccountsList();
}
function _accRemove(id){
  const a=accounts.find(x=>x.id===id); if(!a)return;
  const cnt=TX.filter(t=>txBank(t)===id).length;
  if(cnt){ alert(`Účet „${a.name}" má ${cnt} transakcií — najprv ich presuň alebo zmaž.`); return; }
  if(!confirm(`Zmazať účet „${a.name}"?`)) return;
  accounts=accounts.filter(x=>x.id!==id);
  saveD(); _renderAccountsList();
}
function _accImportClick(id){ _accImportTarget=id; const f=document.getElementById('acc-import-file'); if(f){ f.value=''; f.click(); } }
async function _doAccImport(inp){
  const file=inp.files&&inp.files[0]; const accId=_accImportTarget; _accImportTarget=null;
  if(!file||!accId)return;
  const acc=accounts.find(a=>a.id===accId); if(!acc){ alert('Účet sa nenašiel.'); return; }
  if(!acc.bankType){ alert('Najprv účtu nastav typ banky (Upraviť → Typ banky).'); return; }
  try{
    const buf=await file.arrayBuffer(); const data=new Uint8Array(buf);
    let parsed;
    if(acc.bankType==='b365') parsed=parse365(data);
    else if(acc.bankType==='slsp') parsed=parseSlsp(data);
    else if(acc.bankType==='revolut') parsed=parseRevolut(data);
    else { alert('Pre tento typ banky („'+acc.bankType+'") zatiaľ nemám parser.'); return; }
    if(!parsed||!parsed.length){ alert('V súbore som nenašiel žiadne transakcie. Skontroluj, či je to správny výpis.'); return; }
    const {added,dup}=_importSecondaryTxs(accId, parsed);
    saveD(); _renderAccountsList();
    alert(`Import „${acc.name}": pridaných ${added} transakcií${dup?`, preskočených duplicít ${dup}`:''}.`);
  }catch(e){ alert('Chyba pri importe: '+e.message); }
}
function sTx(t) { return {...t, date: t.date?.toISOString(), dateProcParsed: t.dateProcParsed?.toISOString(), dateOverride: t.dateOverride?.toISOString(), dateBank: t.dateBank?.toISOString()}; }
function dTx(t) { return _repairCcText({...t, date: t.date ? new Date(t.date) : null, dateProcParsed: t.dateProcParsed ? new Date(t.dateProcParsed) : null, dateOverride: t.dateOverride ? new Date(t.dateOverride) : undefined, dateBank: t.dateBank ? new Date(t.dateBank) : undefined}); }
// Legacy singular debtLink -> debtLinks[] (used by loadAll, importBackup, gdLoad)
function migrateDebtLinks(arr){ (arr||[]).forEach(t=>{ if(t.debtLink && !t.debtLinks){ t.debtLinks=[t.debtLink]; delete t.debtLink; } }); }

async function loadAll() {
  const tx = await Store.get('tx');
  if (tx && tx.length) {
    TX = tx.map(dTx);
    migrateDebtLinks(TX); _repairCcWords(TX);
    document.getElementById('txc').textContent = TX.length + ' transakcií';
  }
  const del = await Store.get('deleted');
  if (del && del.length) deletedTX = del.map(dTx);
  migrateDebtLinks(deletedTX);
  const editLogRaw=await Store.get('editlog');
  if(editLogRaw&&editLogRaw.length) editLog=editLogRaw;
  budgets = (await Store.get('budgets')) || {};
  budgetLimits = (await Store.get('budgetlimits')) || [];
  budgetMoves = (await Store.get('budgetmoves')) || [];
  goals = (await Store.get('goals')) || [];
  netWorthItems = (await Store.get('networthitems')) || [];
  netWorthSnapshots = (await Store.get('networthsnaps')) || [];
  fundNames = (await Store.get('fundnames')) || {};
  recurDefs = (await Store.get('recurDefs')) || [];
  recurIgnored = (await Store.get('recurignored')) || [];
  recurMarks = (await Store.get('recurmarks')) || {};
  recurMarks.pins=recurMarks.pins||{}; recurMarks.blocks=recurMarks.blocks||{};
  recurMarks.excl=recurMarks.excl||{}; recurMarks.incl=recurMarks.incl||{};
  // One-time migration: legacy raw-localStorage recurring marks -> recurMarks (Store + backups)
  try {
    const legacy=[];
    for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(/^rec_(pin|block|excl|incl)_/.test(k)) legacy.push(k); }
    if(legacy.length){
      legacy.forEach(k=>{
        const m=k.match(/^rec_(pin|block|excl|incl)_(.+)$/); if(!m) return;
        const kind=m[1], key=m[2], v=localStorage.getItem(k);
        if(kind==='pin') recurMarks.pins[key]=v;
        else if(kind==='block') recurMarks.blocks[key]=1;
        else { try{ recurMarks[kind][key]=JSON.parse(v||'[]'); }catch(e){} }
        localStorage.removeItem(k);
      });
      await Store.set('recurmarks', recurMarks);
    }
  } catch(e) {}
  const exct = await Store.get('exctags');
  if (exct && exct.length) excludedTags = new Set(exct);
  openingBalance = (await Store.get('ob')) || 0;
  if (openingBalance) document.getElementById('ob').value = openingBalance;
  accounts = (await Store.get('accounts')) || [];
  reconciliations = (await Store.get('reconciliations')) || {};
  modules = Object.assign({...MODULES_DEFAULT}, (await Store.get('modules')) || {});
  syncCfg = Object.assign({url:'',key:'',iban:'',last:null}, (await Store.get('syncCfg')) || {});
  rules = (await Store.get('rules')) || [];
  customCats = (await Store.get('customcats')) || [];
  const savedBuiltin = await Store.get('builtincats');
  if (savedBuiltin !== null) {
    // User has modified built-ins before — restore their saved state
    BUILTIN_CATS.length = 0;
    (savedBuiltin || []).forEach(c => BUILTIN_CATS.push(c));
  }
  visCols = (await Store.get('cols')) || ['date','main','place','source','cat','amount'];
  colWidths = (await Store.get('colWidths')) || {};
  ibanNames = (await Store.get('ibanNames')) || {};
  const dhArr = await Store.get('dethidden');
  if (dhArr) detFieldsHidden = new Set(dhArr);
  const ccl = await Store.get('cclim');
  if (ccl) setTimeout(() => { const el = document.getElementById('cc-lim'); if (el) el.value = ccl; }, 100);
  updateBkInfo();
}

