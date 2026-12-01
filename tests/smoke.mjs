import './lib/clock.mjs'; // pevný dnešok — musí byť pred seedom
// Smoke testy — appka sa naštartuje a invarianty dátového modelu držia.
//
// ⚠️ PRVÝ BEH: názvy kľúčov v lib/seed.mjs a niektoré ID elementov je nutné overiť
//    proti skutočnej appke. Test, ktorý zlyhá kvôli zlému názvu, hlási TODO.
import { loadApp, appVersion } from './lib/dom.mjs';
import { seed } from './lib/seed.mjs';

// Testy nižšie stavajú transakcie v aktuálnom mesiaci (rovnako ako seed) —
// anMonth sa inicializuje z new Date().getMonth().
const _now = new Date();
const Y = _now.getFullYear();
const M = _now.getMonth();

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const { w, doc, E } = await loadApp(seed);

console.log(`finTB smoke testy — ${appVersion()}\n`);

// --- 1. appka nabehla bez výnimky ---
ok('DOM sa vyrenderoval', !!doc.body && doc.body.children.length > 0);

// --- 2. kľúčové funkcie existujú ---
for (const fn of ['eDate', 'txMyAmount', 'getTxCatAmounts', 'anTx', '_inAnScope',
                  'isCCRepayment', 'localDateKey', 'fabs']) {
  ok(`funkcia ${fn}() existuje`, E(`typeof ${fn}`) === 'function');
}

// --- 3. dáta sa načítali ---
const txCount = E('typeof TX !== "undefined" ? TX.length : -1');
ok('TX sa načítalo zo seedu', txCount > 0,
   txCount === 0 ? 'TODO: skontroluj názvy kľúčov v lib/seed.mjs' : `TX.length=${txCount}`);

if (txCount > 0) {
  // --- 4. eDate rešpektuje dateOverride (t8: date=deň 25, dateOverride=deň 10) ---
  const eD = E('localDateKey(eDate(TX.find(t=>t.id==="t8")))');
  ok('eDate() použije dateOverride', /-10$/.test(eD), `dostal: ${eD}`);

  // --- 5. txMyAmount delí shared výdavok ---
  const my = E('txMyAmount(TX.find(t=>t.id==="t5"))');
  ok('txMyAmount() = -30 pri shared 60/2', Math.abs(my + 30) < 0.005, `dostal: ${my}`);

  // --- 6. Σ getTxCatAmounts === txMyAmount ---
  const sumOk = E(`(function(){
    var t = TX.find(x=>x.id==="t6");
    var m = getTxCatAmounts(t);
    var s = 0;
    if (Array.isArray(m)) m.forEach(function(x){ s += (x.amount||x[1]||0); });
    else Object.keys(m).forEach(function(k){ s += m[k]; });
    return Math.abs(s - txMyAmount(t)) < 0.005;
  })()`);
  ok('Σ getTxCatAmounts() === txMyAmount()', sumOk === true);

  // --- 7. anTx vylučuje excluded ---
  const hasExcluded = E('anTx({}).some(function(t){return t.id==="t7";})');
  ok('anTx() vylúči excluded transakciu', hasExcluded === false);

  // --- 8. localDateKey neposúva dátum cez UTC ---
  const key = E('localDateKey(new Date(2026,0,1,0,30))');
  ok('localDateKey() neposunie 1.1. na 31.12.', key === '2026-01-01', `dostal: ${key}`);

  // --- 9. fabs už obsahuje € ---
  const f = E('fabs(12.5)');
  ok('fabs() obsahuje €', String(f).includes('€'), `dostal: ${f}`);

  // --- 10. v160/A: sync claim NESMIE zobrať transakciu kreditky ---
  // Kreditka nemá pole `bank`, takže txBank() jej vráti 'tatra' — pred v160 ju sync
  // claimol, účtová tx sa nepridala a zostatok účtu o ňu ticho prišiel.
  const claimA = E(`(function(){
    var d = new Date(${Y}, ${M}, 14);
    var cc = { id:'cc_probe', source:'credit_card', date:d, amount:-25, merchant:'KAVIAREN', isSettled:true };
    TX.push(cc);
    var before = TX.length;
    var res = _syncApply([{ transactionId:'BANK_A1', transactionState:'BOOKED',
      bookingDate:'${Y}-${String(M+1).padStart(2,'0')}-14',
      transactionAmount:{amount:-25,currency:'EUR'}, creditorName:'Nieco ine' }]);
    var out = { ccTagged: !!cc.tbId, added: res.added, claimed: res.claimed, grew: TX.length-before };
    TX = TX.filter(function(t){ return t.id!=='cc_probe' && t.tbId!=='BANK_A1'; });
    return JSON.stringify(out);
  })()`);
  const A = JSON.parse(claimA);
  ok('sync neoznačí tx kreditky (chyba A)', A.ccTagged === false, `ccTagged=${A.ccTagged}`);
  ok('sync namiesto claimu pridá účtovú tx', A.added === 1 && A.claimed === 0,
     `added=${A.added} claimed=${A.claimed}`);

  // --- 11. v160/B: import doplní meno do sync placeholderu namiesto duplikátu ---
  const enrichB = E(`(function(){
    var d = new Date(${Y}, ${M}, 16);
    var ph = { id:'ph_probe', source:'account', date:d, amount:-42.10,
               merchant:'Kartová platba', syncPlaceholder:true, syncAdded:true, tbId:'BANK_B1' };
    TX.push(ph);
    var before = TX.length;
    var r = mergeTransactions([{ source:'account', date:new Date(${Y}, ${M}, 16),
                                 amount:-42.10, merchant:'ALZA.SK' }], 'account');
    var out = { grew: TX.length-before, added: r.added, enriched: r.enriched,
                merchant: ph.merchant, ph: !!ph.syncPlaceholder, tbId: ph.tbId };
    TX = TX.filter(function(t){ return t.id!=='ph_probe'; });
    return JSON.stringify(out);
  })()`);
  const B = JSON.parse(enrichB);
  ok('import nepridá duplikát k sync placeholderu (chyba B)', B.grew === 0 && B.added === 0,
     `TX narástlo o ${B.grew}, added=${B.added}`);
  ok('import doplní meno obchodníka', B.merchant === 'ALZA.SK' && B.ph === false,
     `merchant=${B.merchant} placeholder=${B.ph}`);
  ok('obohatenie zachová tbId', B.tbId === 'BANK_B1', `tbId=${B.tbId}`);

  // --- 12. v161: re-import NESMIE zdvojiť platbu rozdelenú medzi mesiace ---
  // Rozdelenie zmení sumy častí (−300 → 3× −100), takže kľúč dátum+suma+obchodník
  // pôvodný riadok vo výpise minie a import ho pridal znova → zostatok +300.
  const msAcc = E(`(function(){
    var d = new Date(${Y}, ${M}, 9);
    var gid = 'ms_test';
    ['1/3','2/3','3/3'].forEach(function(p,i){
      TX.push({ id:'ms_'+i, source:'account', date:d, amount:-100, merchant:'POISTOVNA',
                monthSplitGroup:gid, monthSplitPart:p });
    });
    var before = TX.length;
    var bal0 = accountBalance('tatra');
    var r = mergeTransactions([{ source:'account', date:new Date(${Y}, ${M}, 9),
                                 amount:-300, merchant:'POISTOVNA' }], 'account');
    var out = { grew: TX.length-before, added: r.added, msCovered: r.msCovered,
                balDrift: Math.round((accountBalance('tatra')-bal0)*100)/100 };
    TX = TX.filter(function(t){ return t.monthSplitGroup!==gid && !(t.merchant==='POISTOVNA'); });
    return JSON.stringify(out);
  })()`);
  const MS = JSON.parse(msAcc);
  ok('re-import nezdvojí rozdelenú platbu (účet)', MS.grew === 0 && MS.added === 0,
     `TX narástlo o ${MS.grew}, added=${MS.added}`);
  ok('zostatok účtu sa re-importom nezmení', MS.balDrift === 0, `posun: ${MS.balDrift} €`);
  ok('rozdelená platba sa vykáže ako pokrytá', MS.msCovered === 1, `msCovered=${MS.msCovered}`);

  // to isté pre kreditku (čerpanie)
  const msCC = E(`(function(){
    var d = new Date(${Y}, ${M}, 11);
    var gid = 'ms_cc';
    ['1/2','2/2'].forEach(function(p,i){
      TX.push({ id:'mscc_'+i, source:'credit_card', isSettled:true, date:d, amount:-75,
                merchant:'ELEKTRO', monthSplitGroup:gid, monthSplitPart:p });
    });
    var before = TX.length;
    var r = mergeTransactions([{ source:'credit_card', isSettled:true,
                                 date:new Date(${Y}, ${M}, 11), amount:-150, merchant:'ELEKTRO' }], 'credit_card');
    var out = { grew: TX.length-before, added: r.added, msCovered: r.msCovered };
    TX = TX.filter(function(t){ return t.monthSplitGroup!==gid; });
    return JSON.stringify(out);
  })()`);
  const MC = JSON.parse(msCC);
  ok('re-import nezdvojí rozdelenú platbu (kreditka)', MC.grew === 0 && MC.added === 0,
     `TX narástlo o ${MC.grew}, added=${MC.added}`);
}

// --- 13. v162: import pohybov na účte z CSV (Tatra) ---
if (E('typeof parseAccCSV') === 'function') {
  const CSV = [
    '"Dátum spracovania","Dátum zúčtovania",Suma,Mena,Typ,"Predčíslie","Číslo účtu","Kód banky",IBAN,"Variabilný symbol","Špecifický symbol","Konštantný symbol","Referencia platiteľa","Informácia pre príjemcu",Popis',
    '29.05.2026,29.05.2026,"121,00",EUR,Kredit,,1801044112, 200,SK2902000000001801044112,202606,,,/VS202606/SS/KS,,PLATBA 0200/000000-1801044112',
    '30.05.2026,30.05.2026,"22,00",EUR,Debet,,  93389333,6500,SK5465000000000093389333,,,,,"Diaľničná známka a parkovanie",Platba 6500/000000-0093389333'
  ].join('\n');
  const P = JSON.parse(E(`JSON.stringify(parseAccCSV(${JSON.stringify(CSV)}).map(function(t){
    return { d: localDateKey(t.date), a: t.amount, m: t.merchant, iban: t.iban, vs: t.vs, src: t.source };
  }))`));
  ok('CSV: parsne oba riadky', P.length === 2, `dostal ${P.length}`);
  ok('CSV: znamienko podľa stĺpca Typ', P[0] && P[1] && P[0].a === 121 && P[1].a === -22,
     `dostal ${P[0] && P[0].a} / ${P[1] && P[1].a}`);
  ok('CSV: dátum bez UTC posunu', P[0] && P[0].d === '2026-05-29' && P[1].d === '2026-05-30',
     `dostal ${P[0] && P[0].d} / ${P[1] && P[1].d}`);
  ok('CSV: diakritika z UTF-8 prežila', P[1] && P[1].m === 'Diaľničná známka a parkovanie',
     `merchant=${P[1] && P[1].m}`);
  ok('CSV: IBAN a VS sa prenesú', P[0] && P[0].iban === 'SK2902000000001801044112' && P[0].vs === '202606',
     `iban=${P[0] && P[0].iban} vs=${P[0] && P[0].vs}`);
  ok('CSV: kartový info reťazec dá miesto a masku karty',
     E(`JSON.stringify(_accCsvCardInfo('440577******0450 TALLINN 20260428 23:36:57 7.90EUR'))`)
       === '{"cardNo":"440577******0450","place":"TALLINN"}');
  ok('CSV: bežná poznámka sa nepovažuje za kartu',
     E(`String(_accCsvCardInfo('Diaľničná známka a parkovanie'))`) === 'null');

  // Výpis účtu chodí v UTF-8, výpis kreditky vo windows-1250 — dekóder si musí vybrať sám,
  // inak by z jedného z nich vypadla mojibake („DÃ¡tum" / „Z?????tovan?").
  w.__encUtf8 = new Uint8Array(Buffer.from('Zúčtovaná', 'utf8'));
  w.__encCp = new Uint8Array([0x5A, 0xFA, 0xE8, 0x74, 0x6F, 0x76, 0x61, 0x6E, 0xE1]);
  ok('_decodeCsv rozpozná UTF-8', E(`_decodeCsv(__encUtf8)`) === 'Zúčtovaná',
     `dostal ${E(`_decodeCsv(__encUtf8)`)}`);
  ok('_decodeCsv rozpozná windows-1250', E(`_decodeCsv(__encCp)`) === 'Zúčtovaná',
     `dostal ${E(`_decodeCsv(__encCp)`)}`);
  ok('parseAccCSV zvládne BOM na začiatku',
     JSON.parse(E(`JSON.stringify(parseAccCSV('\\uFEFF'+${JSON.stringify(CSV)}).length)`)) === 2);

  // Jadro rizika: tá istá platba z XLS a z CSV má INÝ merchant string (CSV nemá stĺpec
  // Príjemca). Bez zhody cez protiúčet by import pridal duplikát a nafúkol zostatok —
  // rovnaká trieda chyby ako v160/v161.
  const cf = JSON.parse(E(`(function(){
    var IBAN='SK5465000000000093389333';
    TX.push({ id:'cf_xls', source:'account', date:new Date(${Y}, ${M}, 12), amount:-49.9,
              merchant:'AZIFOOD S.R.O.', iban:IBAN, vs:'' });
    var before=TX.length, bal0=accountBalance('tatra');
    var r=mergeTransactions([{ source:'account', date:new Date(${Y}, ${M}, 12), amount:-49.9,
                               merchant:'Azifood', iban:IBAN, vs:'' }], 'account');
    var ex=TX.find(function(t){ return t.id==='cf_xls'; });
    var out={ grew:TX.length-before, added:r.added, crossFmt:r.crossFmt,
              merchant:ex&&ex.merchant,
              balDrift:Math.round((accountBalance('tatra')-bal0)*100)/100 };
    TX=TX.filter(function(t){ return t.id!=='cf_xls'; });
    return JSON.stringify(out);
  })()`));
  ok('CSV nad XLS: nepridá duplikát', cf.grew === 0 && cf.added === 0,
     `TX narástlo o ${cf.grew}, added=${cf.added}`);
  ok('CSV nad XLS: zostatok sa nepohne', cf.balDrift === 0, `posun: ${cf.balDrift} €`);
  ok('CSV nad XLS: vykáže sa ako zhoda naprieč formátmi', cf.crossFmt === 1, `crossFmt=${cf.crossFmt}`);
  ok('CSV nad XLS: bohatší názov z XLS sa neprepíše', cf.merchant === 'AZIFOOD S.R.O.',
     `merchant=${cf.merchant}`);

  // Opačný smer: rôzny VS = iná platba, tú spárovať NESMIE.
  const cfVs = JSON.parse(E(`(function(){
    var IBAN='SK9911110000000000001234';
    TX.push({ id:'cf_vs', source:'account', date:new Date(${Y}, ${M}, 13), amount:-30,
              merchant:'NAJOM', iban:IBAN, vs:'1001' });
    var before=TX.length;
    var r=mergeTransactions([{ source:'account', date:new Date(${Y}, ${M}, 13), amount:-30,
                               merchant:'Najom byt', iban:IBAN, vs:'2002' }], 'account');
    var out={ grew:TX.length-before, added:r.added, crossFmt:r.crossFmt };
    TX=TX.filter(function(t){ return t.id!=='cf_vs' && t.merchant!=='Najom byt'; });
    return JSON.stringify(out);
  })()`));
  ok('rôzny VS sa nespáruje ako ten istý pohyb', cfVs.added === 1 && cfVs.crossFmt === 0,
     `added=${cfVs.added}, crossFmt=${cfVs.crossFmt}`);

  // Bez protiúčtu (napr. kartová platba) nie je na čom párovať → musí pribudnúť normálne.
  const cfNoIban = JSON.parse(E(`(function(){
    TX.push({ id:'cf_ni', source:'account', date:new Date(${Y}, ${M}, 14), amount:-12.5,
              merchant:'BILLA 113', iban:'' });
    var before=TX.length;
    var r=mergeTransactions([{ source:'account', date:new Date(${Y}, ${M}, 14), amount:-12.5,
                               merchant:'TESCO', iban:'' }], 'account');
    var out={ grew:TX.length-before, added:r.added, crossFmt:r.crossFmt };
    TX=TX.filter(function(t){ return t.id!=='cf_ni' && t.merchant!=='TESCO'; });
    return JSON.stringify(out);
  })()`));
  ok('bez IBAN sa nepáruje naslepo', cfNoIban.added === 1 && cfNoIban.crossFmt === 0,
     `added=${cfNoIban.added}, crossFmt=${cfNoIban.crossFmt}`);
}

// --- 15. v165: spotreba vs. odložené ---
// Sporenie a investície nie sú spotreba. Invariant: spotreba + odložené === pôvodné výdavky.
{
  const pom = (expr) => E(`JSON.stringify(${expr})`);

  ok('helper txSpendParts() existuje', E('typeof txSpendParts') === 'function');
  ok('helper sumSpendParts() existuje', E('typeof sumSpendParts') === 'function');

  // predvoľby príznaku
  ok('Sporenie je predvolene „nie spotreba"', E('isNotSpendCat("sporenie")') === true);
  ok('bežná kategória je spotreba', E('isNotSpendCat("tst_jedlo")') === false);
  ok('kategória bez ID nie je nikdy odložené', E('isNotSpendCat("")') === false);

  // isInvestment zapína príznak automaticky
  const inv = E(`(()=>{
    customCats.push({id:'tst_etf', l:'TEST ETF', c:'#888', builtin:false, isInvestment:true});
    customCats.push({id:'tst_etf_sub', l:'TEST ETF detské', c:'#888', builtin:false, parentId:'tst_etf'});
    _notSpendSet=null;
    return isNotSpendCat('tst_etf') && isNotSpendCat('tst_etf_sub');
  })()`);
  ok('isInvestment zapne príznak aj podkategórii', inv === true);

  // výslovné vypnutie prebije predvoľbu
  const vyp = E(`(()=>{
    const c=customCats.find(c=>c.id==='tst_etf'); c.notSpend=false; _notSpendSet=null;
    const r=isNotSpendCat('tst_etf'); delete c.notSpend; _notSpendSet=null; return r;
  })()`);
  ok('výslovné notSpend:false prebije predvoľbu', vyp === false);

  // INVARIANT — nič sa nestratí ani nepribudne
  const invar = JSON.parse(pom(`(()=>{
    TX.push({id:'t_spor', date:new Date(${Y},${M},14), amount:-350, desc:'Prevod na sporenie', category:'sporenie', account:'tatra'});
    TX.push({id:'t_etf',  date:new Date(${Y},${M},16), amount:-120, desc:'ETF',               category:'tst_etf',  account:'tatra'});
    _returnMap=null; _selfRefundMap=null; _notSpendSet=null;
    const vyd = TX.filter(t=>t.amount<0 && !t.excluded && !isCCRepayment(t));
    const stare = vyd.reduce((s,t)=>s+Math.abs(txMyAmount(t)),0);
    const p = sumSpendParts(vyd);
    return {stare, spend:p.spend, saved:p.saved};
  })()`));
  ok('invariant: spotreba + odložené === pôvodné výdavky',
     Math.abs(invar.spend + invar.saved - invar.stare) < 0.005,
     `spotreba=${invar.spend} odložené=${invar.saved} pôvodne=${invar.stare}`);
  ok('odložené = 350 (sporenie) + 120 (ETF)', Math.abs(invar.saved - 470) < 0.005,
     `dostal: ${invar.saved}`);
  ok('spotreba je o odložené nižšia než pôvodné výdavky', invar.spend < invar.stare - 469);

  // split: polovica do sporenia, polovica do jedla
  const splitP = JSON.parse(pom(`(()=>{
    const t={id:'t_mix', date:new Date(${Y},${M},17), amount:-200, desc:'Zmiešané', account:'tatra',
             splits:[{category:'sporenie',amount:-150},{category:'tst_jedlo',amount:-50}]};
    return txSpendParts(t);
  })()`));
  ok('split sa rozdelí na spotrebu aj odložené',
     Math.abs(splitP.spend - 50) < 0.005 && Math.abs(splitP.saved - 150) < 0.005,
     `spotreba=${splitP.spend} odložené=${splitP.saved}`);

  // pivot: sporenie a ETF už nie sú medzi výdavkami, ale majú vlastný blok
  const piv = JSON.parse(pom(`(()=>{
    const P = buildPivotData(anTx({year:${Y}, month:${M}}), 1, ()=>0, {});
    return {
      vydavky: P.activeExpCats.map(c=>c.id),
      odlozene: P.notSpendCats.map(c=>c.id).sort()
    };
  })()`));
  ok('pivot: sporenie/ETF nie sú medzi výdavkami',
     !piv.vydavky.includes('sporenie') && !piv.vydavky.includes('tst_etf'),
     `výdavky: ${piv.vydavky.join(',')}`);
  ok('pivot: sporenie/ETF majú vlastný blok Odložené',
     piv.odlozene.join(',') === 'sporenie,tst_etf',
     `odložené: ${piv.odlozene.join(',')}`);

  // Dashboard: dlaždica Výdavky ukazuje spotrebu a priznáva odložené
  const dash = E(`(()=>{ try{ rDash(); }catch(e){ return 'CHYBA: '+e.message; }
    return document.getElementById('sr').textContent; })()`);
  ok('Dashboard sa vyrenderoval bez výnimky', !/^CHYBA/.test(dash), dash);
  ok('Dashboard priznáva odložené pod dlaždicou Výdavky', /odložené/.test(dash),
     dash.slice(0, 160));

  // upratanie, nech ďalšie testy nedostanú cudzie dáta
  E(`(()=>{ TX=TX.filter(t=>t.id!=='t_spor'&&t.id!=='t_etf');
            customCats=customCats.filter(c=>c.id!=='tst_etf'&&c.id!=='tst_etf_sub');
            _returnMap=null; _selfRefundMap=null; _notSpendSet=null; return 1; })()`);
}

// --- 16. v169: moduly a domovská obrazovka ---
{
  ok('domovská obrazovka je Analýza', E('homePage()') === 'analyza');
  const def = JSON.parse(E('JSON.stringify(modules)'));
  ok('moduly sú predvolene vypnuté', !def.budget && !def.goals && !def.recurring && !def.dashboard,
     JSON.stringify(def));
  const skryte = E(`(()=>{ applyModules();
    return [...document.querySelectorAll('.nav .nb[data-mod]')].every(b=>b.style.display==='none'); })()`);
  ok('vypnuté moduly nie sú v navigácii', skryte === true);
  const zap = E(`(()=>{ setModule('budget',true);
    const b=document.querySelector('.nav .nb[data-mod="budget"]');
    const r={vidno:b.style.display!=='none', stav:modules.budget};
    setModule('budget',false); return JSON.stringify(r); })()`);
  const z = JSON.parse(zap);
  ok('zapnutý modul sa objaví v navigácii', z.vidno && z.stav === true, zap);

  const strip = E(`(()=>{ try{ renderHomeStrip(); }catch(e){ return 'CHYBA: '+e.message; }
    return document.getElementById('home-strip').textContent; })()`);
  ok('pás čísel sa vyrenderoval bez výnimky', !/^CHYBA/.test(strip), strip);
  ok('pás čísel ukazuje stav účtu aj spotrebu', /Stav účtu/.test(strip) && /Spotreba/.test(strip),
     strip.slice(0, 120));

  const tr = JSON.parse(E(`(()=>{
    go('analyza');
    const btn=document.querySelector('#pg-analyza .an-tab[onclick*="trends"]');
    let err=null; try{ setAnView('trends',btn); }catch(e){ err=e.message; }
    const r={ err,
      trendy: document.getElementById('an-trends').style.display!=='none',
      pivot:  document.getElementById('an-pivot-card').style.display==='none',
      porovnanie: !!document.querySelector('#an-trends #cmp-stats') };
    setAnView('monthly', document.querySelector('#pg-analyza .an-tab[onclick*="monthly"]'));
    return JSON.stringify(r); })()`));
  ok('tab Trendy sa otvorí bez výnimky', !tr.err, tr.err || '');
  ok('Trendy zobrazia porovnanie a skryjú pivot', tr.trendy && tr.pivot && tr.porovnanie, JSON.stringify(tr));
}

// --- 17. v170: kontrola s bankou a pohľadávky nesmú byť len na (vypnuteľnom) Dashboarde ---
// v169 skryl Dashboard a s ním aj stav účtu v čase, cyklus kreditky a pohľadávky.
{
  const rodic = JSON.parse(E(`JSON.stringify(['balance-sec','cc-sec','debt-widget'].map(id=>{
    const el=document.getElementById(id); return el ? (el.closest('.page')?.id||'?') : null; }))`));
  ok('stav účtu, kreditka aj pohľadávky sú v Transakciách',
     rodic.every(x => x === 'pg-transactions'), rodic.join(', '));
  const kt = E(`(()=>{ try{ go('transactions'); txSub('check'); }catch(e){ return 'CHYBA: '+e.message; }
    const on=document.getElementById('ts-check').classList.contains('on');
    txSub('list'); return on ? 'ok' : 'skryté'; })()`);
  ok('podzáložka Kontrola s bankou sa otvorí', kt === 'ok', kt);
}

// --- 18. v171: detail transakcie v troch vrstvách (pred obnovou zálohy, ktorá vyprázdni TX) ---
if (txCount > 0) {
  const vis = id => E(`(function(){var e=document.getElementById(${JSON.stringify(id)});return !!e&&e.style.display!=='none';})()`);
  const chip = k => E(`(function(){var b=document.querySelector('#md-chips .dchip[data-panel="${k}"]');return b?{shown:b.style.display!=='none',open:b.classList.contains('open'),act:b.classList.contains('act')}:null;})()`);

  // zdieľaný výdavok (t5) → panel zdieľania je po otvorení viditeľný a čip aktívny
  E('openDet("t5")');
  ok('detail sa otvoril', E(`document.getElementById('m-det').classList.contains('on')`) === true);
  ok('hlavička ukazuje sumu', /€/.test(E(`document.getElementById('md-amt').textContent`)));
  ok('aktívna zdieľaná platba je po otvorení viditeľná', vis('md-shared-wrap') === true);
  const cs = chip('shared');
  ok('čip Zdieľať je aktívny a otvorený', cs?.act && cs?.open, JSON.stringify(cs));
  ok('pri výdavku sa neponúkajú vrátky pohľadávok', chip('debt')?.shown === false);

  // výdavok bez väzieb → panely zbalené, čip panel otvorí aj zavrie
  const plainId = E(`(function(){var t=TX.find(function(t){return t.amount<0&&!(t.shared&&t.shared.people&&t.shared.people.length)&&t.id!=="t5";});return t?t.id:null;})()`);
  if (plainId) {
    E(`openDet(${JSON.stringify(plainId)})`);
    ok('bežný výdavok: panel zdieľania je zbalený', vis('md-shared-wrap') === false);
    E(`detTogglePanel('shared')`);
    ok('čip Zdieľať otvorí panel', vis('md-shared-wrap') === true && chip('shared')?.open === true);
    E(`detTogglePanel('shared')`);
    ok('druhý klik panel zavrie', vis('md-shared-wrap') === false);
  }

  // jednotné čipy: každý otvorí inline panel bez výnimky (v171 fix: Pravidlo padalo na r-kw)
  if (plainId) {
    E(`openDet(${JSON.stringify(plainId)})`);
    for (const k of ['split', 'months', 'excl', 'rule']) {
      let err = null;
      try { E(`detTogglePanel('${k}')`); } catch (e) { err = String(e); }
      ok(`čip ${k} otvorí panel bez chyby`, !err && E(`(function(){var p=document.querySelector('#m-det [data-panel-body="${k}"]');return !!p&&p.style.display!=='none';})()`) === true, err || '');
    }
    ok('split panel má editor s riadkami', E(`document.querySelectorAll('#md-split-rows .split-row').length`) >= 2);
    ok('medzi mesiace ukáže náhľad častí', E(`document.querySelectorAll('#md-ms-prev .det-li').length`) === 2);
    E(`document.getElementById('md-ms-dir').value='next';detMonthsPreview()`);
    ok('náhľad nasledujúcich mesiacov ide dopredu', E(`(function(){var t=TX.find(function(x){return x.id===detId;});var r=document.querySelectorAll('#md-ms-prev .det-li');return r[0].classList.contains('cur');})()`) === true);
    const before = E('rules.length');
    E(`document.getElementById('md-rule-kw').value='zzz-test-kw';detSaveRule()`);
    ok('pravidlo z detailu sa uloží', E('rules.length') === before + 1 && E('rules[0].keyword') === 'zzz-test-kw');
    E(`rules.shift();saveD()`);
    E(`document.getElementById('md-rule-kw').value='zzz-test-kw';document.getElementById('md-rule-amt-op').value='gt';document.getElementById('md-rule-amt-val').value='50';detSaveRule()`);
    ok('pravidlo z detailu uloží podmienku sumy', E('rules[0].amtOp') === 'gt' && E('rules[0].amtVal') === 50);
    E(`rules.shift();saveD()`);
    // medzi mesiace: rozdelenie a zlúčenie späť zachová sumu
    const amt0 = E(`TX.find(function(t){return t.id===${JSON.stringify(plainId)};}).amount`);
    const n0 = E('TX.length');
    E(`document.getElementById('md-ms-n').value='3';document.getElementById('md-ms-dir').value='prev';detDoSplitMonths()`);
    ok('rozdelenie na 3 mesiace pridá 2 časti', E('TX.length') === n0 + 2);
    ok('panel ukazuje rozdelené časti', E(`document.querySelectorAll('#md-months-body .det-li:not(.tot)').length`) === 3);
    E('detMergeMonths()');
    ok('zlúčenie vráti pôvodnú sumu', E('TX.length') === n0 && Math.abs(E(`TX.find(function(t){return t.id===${JSON.stringify(plainId)};}).amount`) - amt0) < 0.005);
  }

  // moduly: Ciele / Pravidelné vypnuté → ich ovládanie v detaile chýba
  E(`modules.goals=false;modules.recurring=false;openDet("t5")`);
  ok('vypnutý modul Ciele skryje čip Cieľ', chip('goal')?.shown === false);
  ok('vypnutý modul Pravidelné skryje čip', vis('md-chip-recur') === false);
  E(`modules.goals=true;modules.recurring=true;openDet("t5")`);
  ok('zapnutý modul Ciele ukáže čip Cieľ', chip('goal')?.shown === true);
  ok('zapnutý modul Pravidelné ukáže čip', vis('md-chip-recur') === true);
  E(`modules.goals=false;modules.recurring=false;cm('m-det')`);

  // všetky pôvodné md-* polia ostali v DOM (viažu sa na ne openDet/autoSaveDet/split/shared)
  const ids = ['md-t','md-f','md-cat','md-cat-lock','md-splits','md-mer','md-date','md-date-flag','md-note',
    'md-iban-name-wrap','md-iban-name','md-tags-chips','md-tag-inp','md-tag-ac','md-excl-btn','md-goal-row',
    'md-goal-body','md-splatka-row','md-splatka','md-shared-wrap','md-shared-on','md-shared-body',
    'md-people-rows','md-my-share-lbl','md-debtlink-wrap','md-dl-rows','md-dl-rem-info','md-linked-wrap',
    'md-linked-title','md-linked-list'];
  const missing = E(`${JSON.stringify(ids)}.filter(function(i){return !document.getElementById(i);})`);
  ok('všetky md-* polia detailu existujú', missing.length === 0, `chýba: ${missing}`);
}

// --- 19. v172: grafy Analýzy (fáza 5) — mesačné rozlíšenie, max 6 sérií, súčty = pivot ---
if (txCount > 0) {
  const g = JSON.parse(E(`(()=>{
    const r={};
    try{
      go('analyza');
      setAnView('monthly', document.querySelector('#pg-analyza .an-tab[onclick*="monthly"]'));
      const w=_anChartWindow();
      r.okno=w.length; r.posledny=w[11].key===anYear+'-'+String(anMonth+1).padStart(2,'0');
      const exp=_anCatByMonth(false), k=w[11].key;
      r.rank=Object.keys(exp.by).reduce((s,x)=>s+(exp.by[x][k]||0),0);
      const P=buildPivotData(anTx({year:anYear,month:anMonth}),1,()=>0,{});
      r.pivot=P.activeExpCats.reduce((s,c)=>s+Math.max(0,P.aggNetBucketOf(c)[0]),0);
      r.notSpend=Object.keys(exp.by).some(x=>isNotSpendCat(x));
      r.serie=document.querySelectorAll('#an-stack-leg span').length;
      r.sm=document.querySelectorAll('#an-sm .sm').length;
      r.rows=document.querySelectorAll('#an-rank-exp .rank-row').length;
      setAnView('yearly', document.querySelector('#pg-analyza .an-tab[onclick*="yearly"]'));
      r.rokOkno=_anChartWindow().every(x=>x.y===anYear);
      setAnView('monthly', document.querySelector('#pg-analyza .an-tab[onclick*="monthly"]'));
      r.stare=['an-pie','an-line','an-stack-inc'].filter(id=>document.getElementById(id)).length;
    }catch(e){ r.err=e.message; }
    return JSON.stringify(r); })()`));
  ok('grafy Analýzy sa vyrenderujú bez výnimky', !g.err, g.err || '');
  ok('okno grafov = 12 mesiacov končiacich zvoleným', g.okno === 12 && g.posledny, JSON.stringify(g));
  ok('ročný pohľad = mesiace zvoleného roka', g.rokOkno === true);
  ok('poradie výdavkov sedí so spotrebou v pivote', Math.abs(g.rank - g.pivot) < 1,
     `graf=${g.rank?.toFixed(2)} pivot=${g.pivot?.toFixed(2)}`);
  ok('odložené (sporenie/investície) nie sú v grafoch spotreby', g.notSpend === false);
  ok('stĺpcový graf má najviac 6 sérií', g.serie >= 1 && g.serie <= 6, `sérií: ${g.serie}`);
  ok('malé násobky aj poradie majú riadky', g.sm > 0 && g.rows > 0, `sm=${g.sm} rows=${g.rows}`);
  ok('staré grafy (koláče, 14 čiar) sú preč', g.stare === 0);
}

// --- 14. v164: obnova zálohy musí ULOŽIŤ všetko, nielen priradiť do pamäte ---
// importBackup() priradil reconciliations, syncCfg a ccLimit, ale nezavolal na ne
// Store.set. Prežili len do najbližšieho saveD() — kto po obnove reloadol skôr, než
// čokoľvek zmenil, prišiel o rekonciliácie aj o limit kreditky. Tichá strata dát.
// Test ide ZÁMERNE AŽ NAKONIEC — importBackup prepíše TX, takže by rozbil testy nad ním.
{
  const zaloha = {
    version: 5, tx: [], deletedTX: [],
    reconciliations: { tatra: { balance: 123.45, date: '2026-11-01T10:00:00.000Z' } },
    syncCfg: { url: 'https://w.example', key: 'K', iban: 'SK00', last: null },
    ccLimit: '2750',
    modules: { budget: true },
  };
  const res = JSON.parse(await E(`(async()=>{
    await importBackup({ files:[ new File([${JSON.stringify(JSON.stringify(zaloha))}],'z.json',{type:'application/json'}) ], value:'' });
    return JSON.stringify({
      recon: await Store.get('reconciliations'),
      sync:  await Store.get('syncCfg'),
      cclim: await Store.get('cclim'),
      mods:  await Store.get('modules'),
      reconVPamati: reconciliations
    });
  })()`));
  ok('obnova zálohy uloží rekonciliácie', res.recon?.tatra?.balance === 123.45,
     `v úložisku: ${JSON.stringify(res.recon)}`);
  ok('obnova zálohy uloží syncCfg', res.sync?.url === 'https://w.example',
     `v úložisku: ${JSON.stringify(res.sync)}`);
  ok('obnova zálohy uloží limit kreditky', res.cclim === '2750',
     `v úložisku: ${JSON.stringify(res.cclim)}`);
  ok('rekonciliácie sú aj v pamäti', res.reconVPamati?.tatra?.balance === 123.45);
  ok('obnova zálohy uloží moduly (v169)', res.mods?.budget === true && res.mods?.goals === false,
     `v úložisku: ${JSON.stringify(res.mods)}`);
}

// --- 9b. v174: Za obdobie ráta spotrebu ako pivot (odložené zvlášť) ---
{
  const r = JSON.parse(E(`(()=>{
    TX.push({id:'t174_spor', date:new Date(${Y},${M},15), amount:-80, desc:'Sporenie 174', category:'sporenie', account:'tatra'});
    _returnMap=null; _selfRefundMap=null; _notSpendSet=null;
    const from=new Date(${Y},${M},1), to=new Date(${Y},${M + 1},0,23,59,59);
    const d=_periodCatData(from,to);
    const vyd=anTx({}).filter(t=>{const x=eDate(t);return x&&x>=from&&x<=to&&t.amount<0;});
    const p=sumSpendParts(vyd);
    const res={exp:d.expense, sav:d.saved, pSpend:p.spend, pSaved:p.saved,
      notSpendInCats:d.cats.some(c=>isNotSpendCat(c.id)),
      uLeft:!!document.querySelector('#f-typ option[value="u"]'),
      badge:!!document.getElementById('badge-unreviewed')};
    TX.splice(TX.findIndex(t=>t.id==='t174_spor'),1); _returnMap=null;
    return JSON.stringify(res);
  })()`));
  ok('Za obdobie: spotreba = sumSpendParts (v174)', Math.abs(r.exp - r.pSpend) < 0.005, JSON.stringify(r));
  ok('Za obdobie: odložené zvlášť a > 0', Math.abs(r.sav - r.pSaved) < 0.005 && r.sav > 0, JSON.stringify(r));
  ok('Za obdobie: v rozpade nie sú kategórie „nie spotreba"', !r.notSpendInCats);
  ok('odznak a filter „Neoverené" sú preč (v174)', !r.uLeft && !r.badge);
}

// --- 9c. v175: jedno obdobie pre celú Analýzu ---
{
  const r = JSON.parse(E(`(()=>{
    const out={};
    _setPeriodPreset('lastmonth');
    const d=new Date(${Y},${M - 1},1);
    out.lastOk = _periodPreset==='month' && anYear===d.getFullYear() && anMonth===d.getMonth();
    const rg=_periodRange(); out.rangeOk = rg.from.getDate()===1 && rg.to.getMonth()===anMonth;
    out.chip = _periodChipKey();
    setAnView('yearly', document.querySelector('.an-tab[onclick*="yearly"]'));
    out.yearFollows = _periodPreset==='year';
    out.barHiddenOnPivot = document.getElementById('an-per-bar').style.display==='none';
    setAnView('period', document.querySelector('.an-tab[onclick*="period"]'));
    out.barShown = document.getElementById('an-per-bar').style.display==='' &&
                   document.querySelectorAll('#an-per-bar .chip').length===8;
    _setPeriodPreset('12m'); out.trend = JSON.stringify(_anTrendSel().range!==null);
    _setPeriodPreset('thismonth');
    setAnView('monthly', document.querySelector('.an-tab[onclick*="monthly"]'));
    out.backToMonth = _periodPreset==='month' && anMonth===${M};
    return JSON.stringify(out);
  })()`));
  ok('obdobie: Minulý mesiac nastaví mesiac pivotu (v175)', r.lastOk && r.rangeOk && r.chip === 'lastmonth', JSON.stringify(r));
  ok('obdobie: ročný pivot prepne obdobie na rok', r.yearFollows);
  ok('obdobie: lišta skrytá na pivote, na Za obdobie 8 čipov', r.barHiddenOnPivot && r.barShown, JSON.stringify(r));
  ok('obdobie: rozsah 12 mes. ide aj do Trendov', r.trend === 'true');
  ok('obdobie: späť na mesačný pivot = mesiac', r.backToMonth, JSON.stringify(r));
}

// --- 9d. v176: jeden algoritmus párovania pravidelných platieb ---
{
  const r = JSON.parse(E(`(()=>{
    const Y=${Y}, M=${M}, mo=M+1, out={};
    const mk=(id,day,amount,merchant)=>({id,date:new Date(Y,M,day),amount,merchant,account:'tatra',source:'account'});
    TX.push(mk('rc_n1',5,-500,'TSTNAJOM'), mk('rc_n2',6,-499,'TSTNAJOM druhy'),
            mk('rc_p1',10,1000,'TSTPLAT'),
            mk('rc_k1',2,-3,'TSTKAV'), mk('rc_k2',9,-3,'TSTKAV'), mk('rc_k3',16,-3,'TSTKAV'), mk('rc_x',20,-3,'INE'));
    recurDefs.push({id:'rc_najom',name:'Nájom T',keyword:'tstnajom',amount:500,frequency:'monthly',dayOfMonth:5,active:true},
                   {id:'rc_plat',name:'Plat T',keyword:'tstplat',amount:1000,frequency:'monthly',isIncome:true,active:true},
                   {id:'rc_kav',name:'Káva T',keyword:'tstkav',amount:3,frequency:'weekly',active:true});
    const D=id=>recurDefs.find(r=>r.id===id);
    let m=recurMonthTx(D('rc_najom'),Y,mo);
    out.autoOne = m.paid && m.txs.length===1 && m.txs[0].id==='rc_n1'; // najbližšia k 5.
    out.income  = recurMonthTx(D('rc_plat'),Y,mo).paid;               // v176: príjmy sa párujú
    recurEditMonth('rc_najom',Y,mo);
    recurToggleMonthTx('rc_n2');                                       // ručne iná platba
    m=recurMonthTx(D('rc_najom'),Y,mo); out.pin = m.txs.length===1 && m.txs[0].id==='rc_n2' && m.manual.has('rc_n2');
    recurMonthNone(); m=recurMonthTx(D('rc_najom'),Y,mo); out.none = m.blocked && !m.txs.length && !m.paid;
    recurEditMonth('rc_najom',Y,mo); recurMonthAuto(); m=recurMonthTx(D('rc_najom'),Y,mo); out.back = m.txs[0]?.id==='rc_n1' && !m.touched;
    let w=recurMonthTx(D('rc_kav'),Y,mo); out.weekAuto = w.txs.length===3;
    recurEditMonth('rc_kav',Y,mo); recurToggleMonthTx('rc_k2'); recurToggleMonthTx('rc_x');
    w=recurMonthTx(D('rc_kav'),Y,mo); out.weekEdit = w.txs.map(t=>t.id).join()==='rc_k1,rc_k3,rc_x';
    out.listRows = document.querySelectorAll('#rm-list .rm-row').length>=4;
    recurMonthAuto(); cm('m-recur-match');
    ['rc_najom','rc_plat','rc_kav'].forEach(id=>recurDefs.splice(recurDefs.findIndex(r=>r.id===id),1));
    for(let i=TX.length-1;i>=0;i--) if(TX[i].id.startsWith('rc_')) TX.splice(i,1);
    return JSON.stringify(out);
  })()`));
  ok('pravidelné: automatika vyberie platbu najbližšiu k dňu (v176)', r.autoOne, JSON.stringify(r));
  ok('pravidelné: príjmová definícia sa spáruje', r.income);
  ok('pravidelné: ručný výber nahradí automatiku', r.pin, JSON.stringify(r));
  ok('pravidelné: „Žiadna platba" a „Vrátiť automatike"', r.none && r.back, JSON.stringify(r));
  ok('pravidelné: týždenná — automatika, odobrať, pridať', r.weekAuto && r.weekEdit && r.listRows, JSON.stringify(r));
}

// --- 9e. v178: cyklus kreditky, rozbitá diakritika v CSV, splátka z účtu ---
{
  const r = JSON.parse(E(`(()=>{
    const out={};
    // zmenený dátum presúva transakciu aj do iného cyklu kreditky
    const cc={id:'v178_cc',source:'credit_card',date:new Date(2026,9,30),dateProcParsed:new Date(2026,10,2),amount:-10,merchant:'X'};
    out.cycBase = cycMKey(cc)==='2026-11';
    cc.dateOverride=new Date(2026,9,30,12); out.cycOverride = cycMKey(cc)==='2026-10';
    // CSV s „?" namiesto diakritiky (Excel/ANSI): stav sa opraví a transakcia je zúčtovaná
    const csv='h\\nDebet,x,"12,50",x,x,Z??tovan?,01.11.2026,03.11.2026,1234,Va?a platba,SHOP ?ILINA\\n';
    const p=parseCCcsv(csv)[0]||{};
    out.csvSettled = p.isSettled===true && p.status==='Zúčtovaná';
    out.csvDesc = p.description==='Vaša platba';
    out.csvMerch = p.place==='SHOP ?ILINA'; // meno obchodníka sa neháda
    // migrácia pri načítaní (dTx) — staré rozbité záznamy aj mojibake
    const d=dTx({source:'credit_card',date:'2026-11-01T00:00:00.000Z',status:'Z\\uFFFD\\uFFFDtovan\\uFFFD',isSettled:false,amount:-1});
    out.migrate = d.isSettled===true && d.status==='Zúčtovaná';
    const mj=dTx({source:'credit_card',date:null,status:'Z\\u0102\\u015F\\u00C4\\u0164tovan\\u0102\\u02C7',amount:-1});
    out.mojibake = mj.status==='Zúčtovaná' && mj.isSettled===true;
    out.clean = JSON.stringify(dTx({source:'credit_card',status:'Zúčtovaná',merchant:'Čerpacia ?',isSettled:true,amount:-1}).merchant)==='"Čerpacia ?"';
    // UTF-8 aj windows-1250 bajty sa dekódujú správne
    out.utf8 = _decodeCsv(new TextEncoder().encode('Zúčtovaná'))==='Zúčtovaná';
    out.cp1250 = _decodeCsv(new Uint8Array([0x5A,0xFA,0xE8,0x74]))==='Zúčt';
    // čip Splátka aj pre platbu z účtu
    const acc={id:'v178_acc',source:'account',amount:-300,merchant:'Platba na kartu'};
    out.availAcc = _detAvail(acc).splatka===true && _detAvail({source:'account',amount:50}).splatka===false;
    acc.isSplatka=true; out.repayAcc = isCCRepayment(acc);
    return JSON.stringify(out);
  })()`));
  ok('cyklus kreditky: zmenený dátum zmení cyklus (v178)', r.cycBase && r.cycOverride, JSON.stringify(r));
  ok('CSV kreditky: „Z??tovan?" → zúčtovaná, „Va?a platba" opravená', r.csvSettled && r.csvDesc && r.csvMerch, JSON.stringify(r));
  ok('CSV kreditky: oprava existujúcich záznamov pri načítaní (� aj mojibake)', r.migrate && r.mojibake && r.clean, JSON.stringify(r));
  ok('CSV: dekódovanie UTF-8 aj windows-1250', r.utf8 && r.cp1250, JSON.stringify(r));
  ok('detail: čip Splátka aj pre platbu z účtu', r.availAcc && r.repayAcc, JSON.stringify(r));
}

// --- 9f. v179: „?" v menách obchodníkov — slovník a opätovný import ---
{
  const r = JSON.parse(E(`(()=>{
    const out={};
    const cc=(id,merchant,extra)=>({id,source:'credit_card',date:new Date(2026,8,3),amount:-7.5,merchant,place:merchant,description:'',isSettled:true,status:'Zúčtovaná',...extra});
    const arr=[cc('w1','KAVIAREŇ POD HRADOM'),cc('w2','KAVIARE? POD HRADOM'),cc('w3','LEK?RE? DR. MAX ?ILINA'),
               cc('w4','B??A'),cc('w5','NOV? SVET'),cc('w6','obchod ?')];
    const n=_repairCcWords(arr);
    out.fromData = arr[1].merchant==='KAVIAREŇ POD HRADOM';          // slovo z inej transakcie
    out.builtin  = arr[2].merchant==='LEKÁREŇ DR. MAX ŽILINA';       // zabudovaný slovník
    out.unknown  = arr[3].merchant==='B??A';                         // neznáme slovo ostane
    out.ambig    = arr[4].merchant==='NOV? SVET';                    // Nová/Nové — nejednoznačné
    out.lone     = arr[5].merchant==='obchod ?';
    out.count    = n===2;
    // opätovný import čistého CSV opraví existujúci záznam a nepridá duplikát
    const before=TX.length;
    TX.push({id:'w_old',source:'credit_card',date:new Date(2026,8,4),amount:-12.3,merchant:'POTRAVINY ?UPA',place:'POTRAVINY ?UPA',description:'',isSettled:true,status:'Zúčtovaná'});
    const res=mergeTransactions([{source:'credit_card',date:new Date(2026,8,4),amount:-12.3,merchant:'POTRAVINY ŽUPA',place:'POTRAVINY ŽUPA',description:'',isSettled:true,status:'Zúčtovaná'}],'credit_card');
    const old=TX.find(t=>t.id==='w_old');
    out.reimport = res.added===0 && res.textFixed===1 && old.merchant==='POTRAVINY ŽUPA' && TX.length===before+1;
    TX.splice(TX.indexOf(old),1);
    return JSON.stringify(out);
  })()`));
  ok('diakritika: slovo doplnené z inej transakcie aj zo slovníka (v179)', r.fromData && r.builtin && r.count, JSON.stringify(r));
  ok('diakritika: neznáme, nejednoznačné a osamotené „?" ostanú', r.unknown && r.ambig && r.lone, JSON.stringify(r));
  ok('diakritika: opätovný import čistého CSV opraví starý záznam bez duplikátu', r.reimport, JSON.stringify(r));
}

// --- 10. žiadne nezachytené chyby v konzole ---
console.log(`\n${pass} prešlo, ${fail} zlyhalo`);
process.exit(fail ? 1 : 0);
