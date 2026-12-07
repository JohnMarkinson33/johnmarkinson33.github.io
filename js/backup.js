// ==================== BACKUP ====================
function exportBackup(){
  const data={
    version:5, exported:new Date().toISOString(),
    tx:TX.map(sTx), deletedTX:deletedTX.map(sTx), budgets, budgetLimits, budgetMoves, goals, netWorthItems, netWorthSnapshots, fundNames, openingBalance, rules, recurDefs, recurIgnored,
    customCats, builtinCats:[...BUILTIN_CATS], visCols,
    detFieldsHidden:[...detFieldsHidden],
    ccLimit:document.getElementById('cc-lim')?.value||'',
    ibanNames, editLog:editLog.slice(0,500),
    excludedTags:[...excludedTags], recurMarks, colWidths, accounts, reconciliations, syncCfg, modules
  };
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=`fintb_zaloha_${localDateKey(new Date())}.json`;
  a.click(); URL.revokeObjectURL(a.href);
}

async function importBackup(inp){
  const f=inp.files[0]; if(!f)return; inp.value='';
  if(!confirm(`Importovať zálohu z ${f.name}? Vyber:\n\nOK = Nahradiť všetky dáta\nCancel = Zrušiť`))return;
  try{
    const txt=await new Promise(res=>{const r=new FileReader();r.onload=e=>res(e.target.result);r.readAsText(f);});
    const data=JSON.parse(txt);
    TX=(data.tx||[]).map(dTx);
    deletedTX=(data.deletedTX||[]).map(dTx);
    migrateDebtLinks(TX); migrateDebtLinks(deletedTX); _repairCcWords(TX);
    budgets=data.budgets||{}; budgetLimits=data.budgetLimits||[]; budgetMoves=data.budgetMoves||[]; goals=data.goals||[]; netWorthItems=data.netWorthItems||[]; netWorthSnapshots=data.netWorthSnapshots||[]; fundNames=data.fundNames||{}; openingBalance=data.openingBalance||0;
    recurDefs=data.recurDefs||[]; recurIgnored=data.recurIgnored||[]; rules=data.rules||[]; customCats=data.customCats||[];
    if(data.builtinCats){BUILTIN_CATS.length=0;data.builtinCats.forEach(c=>BUILTIN_CATS.push(c));}
    visCols=data.visCols||['date','main','place','source','cat','amount'];
    if(data.detFieldsHidden){detFieldsHidden.clear();data.detFieldsHidden.forEach(f=>detFieldsHidden.add(f));}
    if(data.ibanNames){ ibanNames=data.ibanNames; }
    else { ibanNames=(await Store.get('ibanNames'))||{}; } // stará záloha → zachovaj existujúce
    if(data.editLog) editLog=data.editLog;
    excludedTags=new Set(data.excludedTags||[]);
    accounts=data.accounts||[];
    reconciliations=data.reconciliations||{};
    modules=Object.assign({...MODULES_DEFAULT}, data.modules||{});
    syncCfg=Object.assign({url:'',key:'',iban:'',last:null}, data.syncCfg||{});
    recurMarks=data.recurMarks||{pins:{},blocks:{},excl:{},incl:{}};
    recurMarks.pins=recurMarks.pins||{};recurMarks.blocks=recurMarks.blocks||{};recurMarks.excl=recurMarks.excl||{};recurMarks.incl=recurMarks.incl||{};
    if(data.colWidths) colWidths=data.colWidths;
    if(data.ccLimit){const el=document.getElementById('cc-lim');if(el)el.value=data.ccLimit;}
    if(openingBalance){const el=document.getElementById('ob');if(el)el.value=openingBalance;}
    document.getElementById('txc').textContent=TX.length+' transakcií';
    await Store.set('tx',TX.map(sTx)); await Store.set('deleted',deletedTX.map(sTx));
    await Store.set('budgets',budgets); await Store.set('budgetlimits',budgetLimits); await Store.set('budgetmoves',budgetMoves); await Store.set('goals',goals); await Store.set('networthitems',netWorthItems); await Store.set('networthsnaps',netWorthSnapshots); await Store.set('fundnames',fundNames);
    await Store.set('recurDefs',recurDefs); await Store.set('recurignored',recurIgnored); await Store.set('ob',openingBalance);
    await Store.set('rules',rules); await Store.set('cols',visCols);
    await Store.set('customcats',customCats); await Store.set('builtincats',[...BUILTIN_CATS]);
    await Store.set('ibanNames',ibanNames); await Store.set('editlog',editLog.slice(0,500));
    await Store.set('exctags',[...excludedTags]); await Store.set('recurmarks',recurMarks);
    await Store.set('colWidths',colWidths);
    await Store.set('accounts',accounts);
    // v164: tieto tri sa predtým priradili do pamäte/DOM, ale NEULOŽILI. Prežili len do
    // najbližšieho saveD() — kto po obnove zálohy reloadol skôr, než čokoľvek zmenil,
    // prišiel o rekonciliácie aj o limit kreditky. Musia sa ukladať ako zvyšok.
    await Store.set('reconciliations',reconciliations);
    await Store.set('modules',modules); applyModules();
    await Store.set('syncCfg',syncCfg);
    await Store.set('cclim',document.getElementById('cc-lim')?.value||'');
    _returnMap=null; _selfRefundMap=null; _notSpendSet=null; // cache zo starých dát
    updateFilters(); updateBkInfo(); renderCatGrid(); initRuleCatSelect();
    alert(`Záloha načítaná: ${TX.length} transakcií, ${rules.length} pravidiel.`);
    go(homePage());
  }catch(e){alert('Chyba pri načítaní: '+e.message);}
}

function updateBkInfo(){
  const el=document.getElementById('bk-stat');
  if(el)el.textContent=`${TX.length} transakcií · ${rules.length} pravidiel · ${Object.keys(budgets).length} budget záznamov`;
}

