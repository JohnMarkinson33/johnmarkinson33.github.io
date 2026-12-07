// ──────────── PÁROVÉ PRESUNY MEDZI ÚČTAMI ────────────
let _transferCands=[];
function _accName(bankId){ if(bankId==='tatra')return 'Tatra banka'; const a=accounts.find(x=>x.id===bankId); return a?a.name:bankId; }
function _findTransferPairs(maxDays=5){
  const cand=TX.filter(t=>!t.transferPair && t.amount);
  const byAmt={};
  cand.forEach(t=>{ const k=Math.abs(t.amount).toFixed(2); (byAmt[k]=byAmt[k]||[]).push(t); });
  const used=new Set(); const pairs=[];
  Object.values(byAmt).forEach(group=>{
    const sorted=group.slice().sort((a,b)=>(eDate(a)||a.date)-(eDate(b)||b.date));
    for(let i=0;i<sorted.length;i++){
      const a=sorted[i]; if(used.has(a.id))continue;
      let best=null,bestDiff=Infinity;
      for(let j=0;j<sorted.length;j++){
        const b=sorted[j]; if(j===i||used.has(b.id))continue;
        if(Math.sign(a.amount)===Math.sign(b.amount))continue;   // opačný smer
        if(txBank(a)===txBank(b))continue;                       // rôzne účty
        const dd=Math.abs((eDate(a)||a.date)-(eDate(b)||b.date))/86400000;
        if(dd>maxDays)continue;
        if(dd<bestDiff){bestDiff=dd;best=b;}
      }
      if(best){ used.add(a.id);used.add(best.id);
        const out=a.amount<0?a:best, inc=a.amount<0?best:a;
        pairs.push({out,inc,days:Math.round(bestDiff)});
      }
    }
  });
  pairs.sort((a,b)=>(eDate(b.out)||b.out.date)-(eDate(a.out)||a.out.date));
  return pairs;
}
function _markTransferPair(outId, incId){
  const out=TX.find(t=>t.id===outId), inc=TX.find(t=>t.id===incId);
  if(!out||!inc)return;
  out.transferPair=incId; inc.transferPair=outId;
  out.excluded=true; inc.excluded=true;
}
function _unmarkTransfer(txId){
  const t=TX.find(x=>x.id===txId); if(!t)return;
  const o=t.transferPair?TX.find(x=>x.id===t.transferPair):null;
  [t,o].forEach(x=>{ if(x){ delete x.transferPair; x.excluded=false; } });
  saveD(); _renderTransferReview();
}
function openTransferReview(){ _renderTransferReview(); document.getElementById('m-transfers').classList.add('on'); }
function _renderTransferReview(){ _renderTransferCandidates(); _renderMarkedTransfers(); }
function _renderTransferCandidates(){
  const host=document.getElementById('tr-cands'); if(!host)return;
  const cands=_findTransferPairs(); _transferCands=cands;
  if(!cands.length){ host.innerHTML='<div style="font-size:11px;color:var(--mu);padding:6px 0">Žiadne nové návrhy presunov.</div>'; return; }
  host.innerHTML=`<div class="ml" style="margin-bottom:6px">Navrhované presuny (${cands.length})</div>`+
    cands.map((p,i)=>`<label style="display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--bd);border-radius:8px;margin-bottom:6px;cursor:pointer">
      <input type="checkbox" data-tri="${i}" checked style="width:16px;height:16px;accent-color:var(--acc);flex-shrink:0">
      <div style="flex:1;font-size:11px;min-width:0">
        <div style="display:flex;justify-content:space-between;gap:8px"><span><span style="color:var(--red);font-family:var(--M)">−${fabs(p.out.amount)}</span> · ${esc(_accName(txBank(p.out)))}</span><span style="color:var(--mu)">${fd(eDate(p.out)||p.out.date)}</span></div>
        <div style="color:var(--mu);font-size:10px;padding:1px 0">↓ ${p.days===0?'ten istý deň':p.days+' d'}</div>
        <div style="display:flex;justify-content:space-between;gap:8px"><span><span style="color:var(--grn);font-family:var(--M)">+${fabs(p.inc.amount)}</span> · ${esc(_accName(txBank(p.inc)))}</span><span style="color:var(--mu)">${fd(eDate(p.inc)||p.inc.date)}</span></div>
      </div>
    </label>`).join('')+
    `<button class="btn" onclick="_confirmTransfers()" style="width:100%;font-size:12px;background:var(--acc);color:#fff;border-color:var(--acc);margin-top:4px">Označiť vybrané ako presuny</button>`;
}
function _confirmTransfers(){
  const checks=[...document.querySelectorAll('#tr-cands input[data-tri]:checked')];
  let n=0;
  checks.forEach(ch=>{ const p=_transferCands[+ch.dataset.tri]; if(p){ _markTransferPair(p.out.id,p.inc.id); n++; } });
  saveD(); _renderTransferReview();
  if(n) alert(`Označených ${n} presunov. Vylúčené z analýzy, ostávajú v zostatkoch.`);
}
function _renderMarkedTransfers(){
  const host=document.getElementById('tr-marked'); if(!host)return;
  const seen=new Set(); const marked=[];
  TX.forEach(t=>{ if(t.transferPair&&!seen.has(t.id)){ const o=TX.find(x=>x.id===t.transferPair); if(o){ seen.add(t.id);seen.add(o.id); const out=t.amount<0?t:o, inc=t.amount<0?o:t; marked.push({out,inc}); } } });
  if(!marked.length){ host.innerHTML=''; return; }
  marked.sort((a,b)=>(eDate(b.out)||b.out.date)-(eDate(a.out)||a.out.date));
  host.innerHTML=`<div class="ml" style="margin:16px 0 6px">Označené presuny (${marked.length})</div>`+
    marked.map(p=>`<div style="display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--bd);border-radius:8px;margin-bottom:6px;background:var(--s2)">
      <div style="flex:1;font-size:11px;min-width:0">↔ <span style="font-family:var(--M)">${fabs(p.out.amount)}</span> · ${esc(_accName(txBank(p.out)))} → ${esc(_accName(txBank(p.inc)))} <span style="color:var(--mu)">${fd(eDate(p.out)||p.out.date)}</span></div>
      <button class="btn" onclick="_unmarkTransfer('${p.out.id}')" style="padding:3px 8px;font-size:11px;color:var(--red);border-color:var(--red);flex-shrink:0">zrušiť</button>
    </div>`).join('');
}

// ==================== MERGE (count-based upsert) ====================
// Key insight: Tatra banka exports are cumulative (always whole periods).
// Strategy: newer import always refreshes existing data, preserving user edits.
// Matching: exact date + exact amount + exact merchant (account) / exact date + exact amount (CC).
// Count-based: if new file has 2× same key and DB has 1 → the 2nd is genuinely new.

// 📅 Rozdelenie platby medzi mesiace mení `amount` jednotlivých častí (−300 → 3× −100),
// ale dátum aj obchodník ostávajú z originálu. Kľúč importu je dátum+suma+obchodník, takže
// pôvodný riadok vo výpise už nesedí so žiadnou časťou → bez tejto pomôcky by ho re-import
// pridal ZNOVA popri častiach a zostatok/čerpanie by narástli o celú sumu.
// Skupiny sa počítajú z dát (súčet častí), takže to funguje aj na platby rozdelené skôr.
function _monthSplitGroups(source){
  const m = new Map();
  TX.forEach(t=>{
    if(!t.monthSplitGroup || t.source!==source) return;
    const g = m.get(t.monthSplitGroup) || {total:0, matchDate:null, merchant:'', iban:'', parts:0};
    g.total += t.amount||0;
    // iban sa nesie kvôli importu z iného formátu, kde merchant string nesedí (v162)
    if(!g.matchDate){ g.matchDate = t.dateBank || t.date; g.merchant = (t.merchant||'').trim(); g.iban = (t.iban||'').trim(); }
    g.parts++;
    m.set(t.monthSplitGroup, g);
  });
  return [...m.values()].filter(g=>g.parts>1 && g.matchDate);
}

function mergeTransactions(newTxs, source) {
  let added = 0, upgraded = 0, enriched = 0, msCovered = 0, crossFmt = 0, textFixed = 0;
  const dupLog = [];
  const msGroups = _monthSplitGroups(source);
  const msUsed = new Set();

  if (source === 'credit_card') {
    const settled = newTxs.filter(t=>t.isSettled);
    const pending = newTxs.filter(t=>!t.isSettled);

    // normM: first 2 meaningful words (length>1) — handles "BILLA 113 BRATISLAVA" vs "BILLA 113"
    const normM=s=>{
      if(!s)return'';
      return s.toLowerCase()
        .replace(/[^\x00-\x7F]|\?/g,'?')   // v179: „?"/„�" z rozbitého CSV = ľubovoľné písmeno s diakritikou
        .replace(/[*\-_.,]/g,' ')
        .replace(/\s+/g,' ')
        .trim()
        .split(' ')
        .filter(w=>w.length>1)
        .slice(0,2)       // 2 words: enough to distinguish, robust to location suffixes
        .join(' ');
    };
    // fuzzy match: normM match OR one starts with the other (handles "BILLA 113" vs "BILLA 113 BRATISLAVA")
    const fuzzyMatch=(a,b)=>{
      const na=normM(a),nb=normM(b);
      return na===nb||na.startsWith(nb)||nb.startsWith(na);
    };

    const matchedPendingIds=new Set();
    // v179: opätovný import čistého CSV opraví staršie záznamy s „?" (meno, miesto, popis).
    const broken=v=>typeof v==='string'&&/[?�]/.test(v);
    const refreshText=nw=>{
      if(broken(nw.merchant)||broken(nw.place)||broken(nw.description)) return;
      const e=TX.find(e=>e.source==='credit_card'&&
        e.date?.getTime()===nw.date?.getTime()&&Math.abs(e.amount-nw.amount)<0.005&&
        (broken(e.merchant)||broken(e.place)||broken(e.description))&&fuzzyMatch(e.merchant,nw.merchant));
      if(!e) return;
      e.merchant=nw.merchant; e.place=nw.place; e.description=nw.description;
      if(nw.status) e.status=nw.status;
      textFixed++;
    };

    // Count-based dedup: allow N identical transactions if the import file contains N of them.
    // This lets through e.g. 3x same-day same-merchant ticket purchases (all legitimate),
    // while still blocking re-import of the same file (existing count >= batch count → skip).
    const sigFn=t=>`${t.date?.getTime()}|${t.amount.toFixed(4)}|${normM(t.merchant||'')}`;
    // How many times each signature appears in THIS import batch
    const batchSigMap=new Map();
    settled.forEach(t=>{const s=sigFn(t);batchSigMap.set(s,(batchSigMap.get(s)||0)+1);});
    // How many of each signature are ALREADY stored in TX (computed once, before we add anything)
    const existingSigMap=new Map();
    settled.forEach(t=>{
      const s=sigFn(t);
      if(!existingSigMap.has(s)){
        existingSigMap.set(s,TX.filter(e=>
          e.source==='credit_card'&&e.isSettled&&
          Math.abs(e.amount-t.amount)<0.005&&
          e.date?.getTime()===t.date?.getTime()&&
          fuzzyMatch(e.merchant,t.merchant)
        ).length);
      }
    });
    // How many of each signature we've already decided to process in this loop
    const processingSigCount=new Map();

    for (const nw of settled) {
      // Count-based reimport protection: skip only if we'd exceed the batch count
      const sig=sigFn(nw);
      const exCount=existingSigMap.get(sig)||0;
      const procCount=processingSigCount.get(sig)||0;
      if(exCount+procCount>=(batchSigMap.get(sig)||1)){
        // Already have as many copies as appear in this import file → reimport, skip
        refreshText(nw);
        continue;
      }
      // Pokrytá už rozdelenou platbou (📅)? Časti majú iné sumy, takže sig vyššie ich minie.
      const msHitC = msGroups.find(g=>!msUsed.has(g)
        && g.matchDate?.getTime()===nw.date?.getTime()
        && Math.abs(g.total-nw.amount)<0.005
        && fuzzyMatch(g.merchant, nw.merchant));
      if(msHitC){
        msUsed.add(msHitC); msCovered++;
        dupLog.push({tx:nw, reason:`Už evidované ako platba rozdelená medzi mesiace (${msHitC.parts} častí)`, type:'msplit'});
        continue;
      }
      processingSigCount.set(sig,procCount+1);

      // Try to find a matching PENDING to upgrade to settled
      // Exact date+amount (no merchant needed — same date+amount is strong signal)
      const exactEx=TX.find(e=>
        e.source==='credit_card'&&!e.isSettled&&
        e.date?.getTime()===nw.date?.getTime()&&
        Math.abs(e.amount-nw.amount)<0.005&&
        !matchedPendingIds.has(e.id)
      );
      // Fuzzy: same merchant+amount within 14 days — NEAREST date wins
      // (B16: first-found vedel upgradnúť nesprávne dvojča pri 2 rovnakých pending)
      const fuzzyEx=!exactEx?((TX.filter(e=>
        e.source==='credit_card'&&!e.isSettled&&
        fuzzyMatch(e.merchant,nw.merchant)&&
        Math.abs(e.amount-nw.amount)<0.005&&
        e.date&&nw.date&&Math.abs(e.date.getTime()-nw.date.getTime())<=14*86400000&&
        !matchedPendingIds.has(e.id)
      ).sort((a,b)=>Math.abs(a.date.getTime()-nw.date.getTime())-Math.abs(b.date.getTime()-nw.date.getTime()))[0])||null):null;
      const ex=exactEx||fuzzyEx;
      if(ex){
        matchedPendingIds.add(ex.id);
        const idx=TX.findIndex(e=>e.id===ex.id);
        TX[idx]={...nw,id:ex.id,category:ex.category,merchantOverride:ex.merchantOverride,
          noteOverride:ex.noteOverride,dateOverride:ex.dateOverride,isSplatka:ex.isSplatka,
          ...(ex.splits&&{splits:ex.splits}),
          ...(ex.shared&&{shared:ex.shared}),
          ...(ex.debtLinks&&{debtLinks:ex.debtLinks}),
          ...(ex.debtLink&&{debtLink:ex.debtLink}),
          ...(ex.excluded&&{excluded:ex.excluded}),
          ...(ex.reviewed&&{reviewed:ex.reviewed}),
          ...(ex.categoryLocked&&{categoryLocked:ex.categoryLocked}),
          // rozdelenie medzi mesiace vrátane sumy časti — inak by ju upgrade prepísal plnou sumou
          ...(ex.monthSplitGroup&&{monthSplitGroup:ex.monthSplitGroup, monthSplitPart:ex.monthSplitPart, amount:ex.amount})};
        upgraded++;
        dupLog.push({tx:nw,reason:'Autorizovaná → Zúčtovaná'+(fuzzyEx?' (fuzzy)':''),type:'upgrade'});
      } else {
        // No pending found to upgrade — this is a new settled tx
        nw.id='tx_'+Math.random().toString(36).slice(2);
        const _ac=autocat(nw);nw.category=_ac.category;if(_ac.isSplatka)nw.isSplatka=true;
        TX.push(nw);added++;
      }
    }

    // Handle pending transactions — count-based dedup (same principle as settled)
    const pendSigFn=t=>`${t.date?.getTime()}|${t.amount.toFixed(4)}|${normM(t.merchant||'')}`;
    const pendBatchMap=new Map();
    pending.forEach(t=>{const s=pendSigFn(t);pendBatchMap.set(s,(pendBatchMap.get(s)||0)+1);});
    const pendExistMap=new Map();
    pending.forEach(t=>{
      const s=pendSigFn(t);
      if(!pendExistMap.has(s)){
        pendExistMap.set(s,TX.filter(e=>
          e.source==='credit_card'&&!e.isSettled&&
          fuzzyMatch(e.merchant,t.merchant)&&
          Math.abs(e.amount-t.amount)<0.005&&
          e.date&&t.date&&Math.abs(e.date.getTime()-t.date.getTime())<=3*86400000
        ).length);
      }
    });
    const pendProcMap=new Map();

    for (const nw of pending) {
      // Don't add if there's already a settled record covering this (any fuzzy match within 14 days)
      // B16: 14d okno falošne zhltlo NOVÚ pending, ak existovalo settled dvojča
      // (2 rovnaké kávy v týždni). Transakčný dátum settled == dátum pending,
      // takže stačí ±2 dni (tolerancia na autorizáciu cez polnoc).
      const existsSettled=TX.find(e=>
        e.source==='credit_card'&&e.isSettled&&
        fuzzyMatch(e.merchant,nw.merchant)&&
        Math.abs(e.amount-nw.amount)<0.005&&
        e.date&&nw.date&&Math.abs(e.date.getTime()-nw.date.getTime())<=2*86400000
      );
      if(existsSettled) continue; // settled already covers this

      // Count-based pending dedup: allow N identical pending if batch has N of them
      const ps=pendSigFn(nw);
      const pEx=pendExistMap.get(ps)||0;
      const pProc=pendProcMap.get(ps)||0;
      if(pEx+pProc>=(pendBatchMap.get(ps)||1)) continue;
      pendProcMap.set(ps,pProc+1);

      nw.id='tx_'+Math.random().toString(36).slice(2);
      const _ac=autocat(nw);nw.category=_ac.category;if(_ac.isSplatka)nw.isSplatka=true;
      TX.push(nw);added++;
    }
  } else {
    // Account: group by exact date + exact amount + exact merchant string
    const groups = new Map();
    for (const tx of newTxs) {
      // Use dateBank (original bank date) for matching key, not extracted date
      const matchDate = tx.dateBank || tx.date;
      const k = `${matchDate?.getTime()}|${tx.amount.toFixed(4)}|${(tx.merchant||'').trim()}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(tx);
    }
    // Sync placeholder už obohatený v tejto dávke — nesmie ho zobrať druhý riadok.
    const enrichedIds = new Set();
    // Jeden existujúci riadok nesmie zobrať viac skupín — platí pre presnú zhodu aj
    // pre zhodu naprieč formátmi nižšie.
    const claimedIds = new Set();
    // Tá istá platba vyjde z XLS a z CSV s INÝM merchant stringom: CSV výpis nemá stĺpec
    // Príjemca ani Obchodné miesto, takže presná zhoda vyššie ju minie a import by pridal
    // duplikát (rovnaká trieda chyby ako v160/v161 → nesedel by zostatok).
    // Záchranná sieť: rovnaká suma + rovnaký protiúčet + dátum do 3 dní.
    // Tolerancia dátumu je nutná, lebo formáty sa líšia v tom, či nesú dátum zúčtovania
    // alebo spracovania. VS musí sedieť, ak ho poznajú obe strany — iný VS = iná platba.
    const _ibanKey = s => String(s||'').replace(/\s+/g,'').toUpperCase();
    const _crossFormatMatch = ref => {
      const iban = _ibanKey(ref.iban);
      if (!iban || !ref.matchDate) return null;
      const vs = String(ref.vs||'').trim();
      const cands = TX.filter(e => {
        if (e.source!=='account' || claimedIds.has(e.id)) return false;
        if (_ibanKey(e.iban)!==iban) return false;
        if (Math.abs(e.amount-ref.amount)>=0.005) return false;
        const evs = String(e.vs||'').trim();
        if (vs && evs && vs!==evs) return false;
        const ed = e.dateBank || e.date;
        return ed && Math.abs(ed.getTime()-ref.matchDate.getTime()) <= 3*864e5;
      });
      if (!cands.length) return null;
      // najbližší dátum vyhráva (rovnaký vzor ako claim v _syncApply)
      cands.sort((a,b)=>Math.abs((a.dateBank||a.date)-ref.matchDate)-Math.abs((b.dateBank||b.date)-ref.matchDate));
      return cands[0];
    };
    for (const [, newGrp] of groups) {
      const ref = newGrp[0]; ref.matchDate = ref.dateBank || ref.date;
      const merch = (ref.merchant||'').trim();
      const exGrp = TX.filter(e => {
        const eMatchDate = e.dateBank || e.date;
        return e.source==='account' &&
          eMatchDate?.getTime()===ref.matchDate?.getTime() &&
          Math.abs(e.amount-ref.amount)<0.005 &&
          (e.merchant||'').trim()===merch;
      });
      exGrp.forEach(e => claimedIds.add(e.id));
      for (let i=0; i<newGrp.length; i++) {
        const nw = newGrp[i];
        if (i < exGrp.length) {
          // Refresh existing with newer data, preserve user edits
          const ex = exGrp[i];
          const idx = TX.findIndex(e=>e.id===ex.id);
          TX[idx] = { ...nw, id:ex.id, category:ex.category,
            merchantOverride:ex.merchantOverride, noteOverride:ex.noteOverride,
            dateOverride:ex.dateOverride, isSplatka:ex.isSplatka,
            ...(ex.splits&&{splits:ex.splits}),
            ...(ex.shared&&{shared:ex.shared}),
            ...(ex.debtLinks&&{debtLinks:ex.debtLinks}),
            ...(ex.debtLink&&{debtLink:ex.debtLink}),
            ...(ex.excluded&&{excluded:ex.excluded}),
            ...(ex.reviewed&&{reviewed:ex.reviewed}),
            ...(ex.categoryLocked&&{categoryLocked:ex.categoryLocked}),
            // Bankové ID sa NESMIE stratiť — inak by najbližší sync tú istú tx pridal znova.
            ...(ex.tbId&&{tbId:ex.tbId}),
            ...(ex.syncAdded&&{syncAdded:ex.syncAdded}),
            // Rozdelenie medzi mesiace vrátane sumy časti — refresh by ju prepísal
            // sumou z výpisu a skupina by prestala sedieť.
            ...(ex.monthSplitGroup&&{monthSplitGroup:ex.monthSplitGroup, monthSplitPart:ex.monthSplitPart, amount:ex.amount}) };
          // Silent update — not counted as dup or new
        } else {
          // Sync placeholder? Tatra cez PSD2 pri kartových platbách meno obchodníka neposiela
          // ('Kartová platba'), takže zhoda na presné meno vyššie zlyhá a bez tejto vetvy by
          // import pridal DUPLIKÁT k už synchronizovanej transakcii → nafúknutý zostatok.
          // Namiesto toho doplníme meno do existujúcej sync tx; tbId musí ostať zachované.
          const nwDate = nw.dateBank || nw.date;
          const ph = nwDate ? TX.find(e => e.syncPlaceholder && e.source==='account'
            && !enrichedIds.has(e.id) && txBank(e)===txBank(nw)
            && Math.abs(e.amount-nw.amount)<0.005
            && e.date && Math.abs(eDate(e)-nwDate) <= 4*864e5) : null;
          if (ph) {
            enrichedIds.add(ph.id);
            ph.merchant = nw.merchant;
            if(nw.place) ph.place = nw.place;
            if(nw.cardNo) ph.cardNo = nw.cardNo;
            if(nw.iban) ph.iban = nw.iban;
            if(nw.description) ph.description = nw.description;
            if(nw.info) ph.info = nw.info;
            if(nw.vs) ph.vs = nw.vs;
            if(nw.dateBank) ph.dateBank = nw.dateBank;
            delete ph.syncPlaceholder;
            // meno konečne poznáme → skús auto-kategóriu, ale ručnú voľbu neprepisuj
            if(!ph.categoryLocked){ const _acp=autocat(ph); if(_acp.category) ph.category=_acp.category; if(_acp.isSplatka) ph.isSplatka=true; }
            enriched++;
            dupLog.push({tx:ph, reason:'Doplnené meno obchodníka k synchronizovanej transakcii', type:'enriched'});
            continue;
          }
          // Pokrytá už rozdelenou platbou (📅)? Časti majú iné sumy, takže exGrp ich minie.
          // Pri importe z iného formátu výpisu merchant string nesedí (v162), preto sa
          // zhoda uzná aj cez protiúčet — inak by sa rozdelená platba pridala znova celá.
          const msHit = nwDate ? msGroups.find(g=>!msUsed.has(g)
            && g.matchDate?.getTime()===nwDate.getTime()
            && Math.abs(g.total-nw.amount)<0.005
            && (g.merchant===(nw.merchant||'').trim()
                || (_ibanKey(g.iban) && _ibanKey(g.iban)===_ibanKey(nw.iban)))) : null;
          if(msHit){
            msUsed.add(msHit); msCovered++;
            dupLog.push({tx:nw, reason:`Už evidované ako platba rozdelená medzi mesiace (${msHit.parts} častí)`, type:'msplit'});
            continue;
          }
          // Tá istá platba už v dátach je, len prišla z iného formátu výpisu (XLS ↔ CSV)
          // a merchant string nesedí. Existujúci riadok je spravidla bohatší (XLS pozná
          // Príjemcu aj Obchodné miesto), takže ho NEPREPISUJEME — len doplníme prázdne
          // polia, aby sa nestratilo, čo nový formát vie navyše.
          const cf = _crossFormatMatch({...nw, matchDate:nwDate});
          if (cf) {
            claimedIds.add(cf.id);
            ['iban','vs','ref','info','description','place','cardNo','bankCode','type'].forEach(k=>{
              if(!cf[k] && nw[k]) cf[k]=nw[k];
            });
            if(!cf.dateBank && nw.dateBank) cf.dateBank = nw.dateBank;
            crossFmt++;
            dupLog.push({tx:cf, reason:`Tá istá platba už evidovaná z iného formátu výpisu (zhoda cez protiúčet ${_ibanKey(nw.iban).slice(-6)})`, type:'crossfmt'});
            continue;
          }
          // Genuinely new (e.g. 2nd identical transaction legitimately same day)
          nw.id = 'tx_'+Math.random().toString(36).slice(2);
          const _ac2=autocat(nw); nw.category=_ac2.category; if(_ac2.isSplatka)nw.isSplatka=true;
          TX.push(nw); added++;
          dupLog.push({tx:nw, reason:`${i+1}. výskyt rovnakého kľúča v rovnaký deň`, type:'genuine_dup'});
        }
      }
    }
  }
  return {added, upgraded, enriched, msCovered, crossFmt, textFixed, dupLog};
}

// Dátum, podľa ktorého transakcia patrí do cyklu kreditky (mesiac zúčtovania).
// v178: ručne zmenený dátum (dateOverride) má prednosť — inak by presun transakcie
// do iného mesiaca zmenil Analýzu, ale cyklus kreditky by ostal na pôvodnom zúčtovaní.
function cycDate(tx) {
  if (tx.source!=='credit_card') return tx.date;
  if (tx.dateOverride) return tx.dateOverride;
  return tx.dateProcParsed || tx.date;
}
// Local date key — avoids UTC timezone shift (toISOString gives previous day in CE(S)T)
function localDateKey(d){ return d?`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`:''; }

// Identify credit card repayment from main account — exclude from expenses
