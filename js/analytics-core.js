// ── Kanonický analytický filter ──────────────────────────────────
// JEDINÁ definícia "transakcia existuje pre analytiku": má dátum (eDate),
// nie je splátka KK (flag aj heuristika cez isCCRepayment), nie je excluded,
// nemá vylúčený tag (ak sa výslovne nepovie withExcludedTags:true).
// opts: {year, month (0-indexed!), from, to, withExcludedTags}
function anTx(o={}){
  return TX.filter(t=>{
    const d=eDate(t);
    if(!d) return false;
    if(o.year!=null && d.getFullYear()!==o.year) return false;
    if(o.month!=null && d.getMonth()!==o.month) return false;
    if(o.from && d<o.from) return false;
    if(o.to && d>o.to) return false;
    if(isCCRepayment(t)) return false;
    if(t.excluded) return false;
    if(!_inAnScope(t)) return false;
    if(!o.withExcludedTags && (t.tags||[]).some(tag=>excludedTags.has(tag))) return false;
    return true;
  });
}
// Split/shared helper — returns [{category,amount}] using myShare for shared tx
// Model A: súčet podielov OSTATNÝCH osôb na zdieľanom výdavku (čo mi dlhujú).
// Toto je "redukcia zodpovednosti" — môj podiel = plná − podiely ostatných − neminuté,
// nezávisle od toho či mi už zaplatili (vrátky slúžia len na evidenciu vyrovnania).
function sharedOthersOwed(tx){ return (tx&&tx.amount<0&&tx.shared?.people?.length) ? tx.shared.people.reduce((s,p)=>s+(p.amount||0),0) : 0; }
function getTxCatAmounts(tx){
  if(tx.splits&&tx.splits.length){
    // Model A: môj podiel per kategória = split škálovaný (1 − podiely_ostatných / spent_base).
    // spent_base = súčet splitov (= plná − neminuté). Súčet škálovaných = môj podiel (== txMyAmount).
    if(tx.amount<0){
      const others=sharedOthersOwed(tx);
      if(others>0){
        const base=tx.splits.reduce((s,sp)=>s+Math.abs(sp.amount),0);
        const frac=base>0?Math.max(0,1-others/base):1;
        return tx.splits.map(sp=>({category:sp.category, amount: sp.amount*frac}));
      }
    }
    return tx.splits;
  }
  return [{category:tx.category, amount:txMyAmount(tx)}];
}
// Suma, na ktorú majú sumovať splity:
//  - bežný výdavok (aj zdieľaný): PLNÁ suma transakcie — splity kategorizujú celý nákup,
//    vrátky pohľadávok sa rozdelia proporcionálne až v analýze (viď buildPivotData pass 2).
//  - transakcia, ktorá je SAMA vrátka (debtLink príjem): len zvyšok nad naviazanou sumou.
function splittableTotal(tx){ return (isDebtLink(tx) ? Math.abs(txMyAmount(tx)) : Math.abs(tx.amount)) - selfRefundTotal(tx); }
// ── SPOTREBA vs. ODLOŽENÉ (v165) ────────────────────────────────────────
// Kategória s príznakom notSpend NIE JE spotreba: peniaze z účtu odišli, ale
// neminuli sa (sporenie, investície). Predvolene zapnuté pre 'sporenie' a pre
// každú kategóriu s isInvestment; v editore kategórie sa dá prepnúť.
// Dáta sa nemenia — delí sa len agregácia. Invariant: spend + saved === |výdavok|.
function _notSpendDefault(c){ return c.id==='sporenie' || !!c.isInvestment; }
let _notSpendSet=null;
function notSpendIds(){
  if(_notSpendSet) return _notSpendSet;
  const catd=getCatD();
  const s=new Set(catd.filter(c=>c.notSpend===undefined?_notSpendDefault(c):!!c.notSpend).map(c=>c.id));
  // Podkategória bez vlastného príznaku dedí od rodiča — inak by sa „Sporenie / ETF"
  // počítalo ako spotreba, hoci rodič nie.
  catd.forEach(c=>{ if(c.notSpend===undefined && c.parentId && s.has(c.parentId)) s.add(c.id); });
  _notSpendSet=s;
  return _notSpendSet;
}
function isNotSpendCat(cid){ return !!cid && notSpendIds().has(cid); }
// Rozdelí VÝDAVKOVÉ časti transakcie na spotrebu a odložené (obe kladné čísla).
function txSpendParts(tx){
  let spend=0,saved=0;
  getTxCatAmounts(tx).forEach(({category,amount})=>{
    if(!(amount<0)) return;
    if(isNotSpendCat(category)) saved+=Math.abs(amount); else spend+=Math.abs(amount);
  });
  return {spend,saved};
}
// Súčet spotreby/odloženého cez zoznam transakcií.
function sumSpendParts(txs){
  return txs.reduce((a,t)=>{const p=txSpendParts(t);a.spend+=p.spend;a.saved+=p.saved;return a;},{spend:0,saved:0});
}
function eMerchant(t){ return t.merchantOverride||t.merchant||'—'; }
function cycMKey(tx) { return mKey(cycDate(tx)); }

