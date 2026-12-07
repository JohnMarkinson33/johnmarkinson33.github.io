// ── ZDIEĽANÉ VÝPOČTOVÉ JADRO PIVOTU ─────────────────────────────
// Jediná definícia "netto kategórie" pre mesačný, ročný aj drilldown.
// nb = počet bucketov (týždne / 12 mesiacov), bucketOf(tx) → index alebo -1.
// opts.attributeReturns (default true): 2. prechod — debtLink vrátky sa
//   pripočítajú ako príjem ku kategórii VÝDAVKU (vyrieši B9: mesačný = ročný).
// opts.balancedPct: true → "vyrovnané" = |net| < max(0.5€, 0.5% obratu);
//   inak striktne < 0.01€.
function buildPivotData(txs, nb, bucketOf, opts={}){
  const catd=getCatD();
  const pcatd=[...catd,{id:'__none',l:'Nezaradené',c:'#8a97a5'}]; // Nezaradené pseudo-kat
  const expMatrix={},incMatrix={},expTotals={},incTotals={};
  const expBucketTotals=Array(nb).fill(0),incBucketTotals=Array(nb).fill(0);
  pcatd.forEach(c=>{expMatrix[c.id]=Array(nb).fill(0);incMatrix[c.id]=Array(nb).fill(0);expTotals[c.id]=0;incTotals[c.id]=0;});
  txs.forEach(tx=>{
    const bi=bucketOf(tx); if(bi==null||bi<0)return;
    // Model A: getTxCatAmounts vracia MÔJ PODIEL per kategória (split škálovaný podielom,
    // non-split = txMyAmount = plná − podiely ostatných − neminuté). Žiadny 2. prechod vrátok.
    getTxCatAmounts(tx).forEach(({category,amount})=>{
      const cid=category||'__none';
      if(amount<0){ if(expMatrix[cid]!==undefined){expMatrix[cid][bi]+=Math.abs(amount);expTotals[cid]+=Math.abs(amount);expBucketTotals[bi]+=Math.abs(amount);} }
      else { if(incMatrix[cid]!==undefined){incMatrix[cid][bi]+=amount;incTotals[cid]+=amount;incBucketTotals[bi]+=amount;} }
    });
  });
  // Model A: vrátky (debtLinks) NEznižujú analýzu — slúžia len na evidenciu vyrovnania
  // v Pohľadávkach. Môj podiel (podiely ostatných) je už zarátaný v getTxCatAmounts / pass-1.
  const netMatrix={},netCatTotals={};
  pcatd.forEach(c=>{netMatrix[c.id]=expMatrix[c.id].map((v,bi)=>v-incMatrix[c.id][bi]); netCatTotals[c.id]=expTotals[c.id]-incTotals[c.id];});
  // Klasifikácia na úrovni KOREŇOV (rodič + subkategórie agregované)
  const subsOf=r=>catd.filter(s=>s.parentId===r.id);
  const roots=pcatd.filter(c=>!c.parentId);
  const aggExpT={},aggIncT={};
  roots.forEach(r=>{const ss=subsOf(r);
    aggExpT[r.id]=(expTotals[r.id]||0)+ss.reduce((s,x)=>s+(expTotals[x.id]||0),0);
    aggIncT[r.id]=(incTotals[r.id]||0)+ss.reduce((s,x)=>s+(incTotals[x.id]||0),0);});
  const grossActivity=r=>aggExpT[r.id]+aggIncT[r.id];
  const balTol=r=>opts.balancedPct?Math.max(0.50,grossActivity(r)*0.005):0.01;
  const balancedCats=roots.filter(r=>aggExpT[r.id]>0.01&&aggIncT[r.id]>0.01&&Math.abs(aggExpT[r.id]-aggIncT[r.id])<balTol(r));
  const balancedIds=new Set(balancedCats.map(c=>c.id));
  // v165: kategórie s príznakom notSpend (sporenie, investície) sa oddelia do
  // vlastného bloku „Odložené" — nie sú spotreba, takže nepatria do súčtu výdavkov.
  const _expCands=roots.filter(r=>!balancedIds.has(r.id)&&(aggExpT[r.id]-aggIncT[r.id])>0.01);
  const notSpendCats=_expCands.filter(r=>isNotSpendCat(r.id));
  const activeExpCats=_expCands.filter(r=>!isNotSpendCat(r.id));
  const incOnlyCats=roots.filter(r=>aggIncT[r.id]>0.01&&aggExpT[r.id]<0.01);
  const incOnlyIds=new Set(incOnlyCats.map(c=>c.id));
  const incDomCats=roots.filter(r=>!balancedIds.has(r.id)&&!incOnlyIds.has(r.id)&&(aggIncT[r.id]-aggExpT[r.id])>0.01);
  // Per-bucket agregáty rodiča (rodič + subcats)
  const aggNetBucketOf=r=>{const ss=subsOf(r);return netMatrix[r.id].map((v,bi)=>v+ss.reduce((s,sc)=>s+(netMatrix[sc.id]?.[bi]||0),0));};
  const aggIncBucketOf=r=>{const ss=subsOf(r);return incMatrix[r.id].map((v,bi)=>v+ss.reduce((s,sc)=>s+(incMatrix[sc.id]?.[bi]||0),0));};
  return {catd,pcatd,expMatrix,incMatrix,expTotals,incTotals,expBucketTotals,incBucketTotals,
    netMatrix,netCatTotals,subsOf,roots,aggExpT,aggIncT,grossActivity,
    balancedCats,balancedIds,activeExpCats,notSpendCats,incOnlyCats,incOnlyIds,incDomCats,
    aggNetBucketOf,aggIncBucketOf};
}

function renderPivot(){
  // Kompakt mód (default na mobile) — class sa prejaví len cez mobile media query
  const tbl=document.getElementById('pivot-tbl');
  if(tbl) tbl.classList.toggle('compact', _pivotCompact);
  const lbl=document.getElementById('pivot-compact-lbl');
  if(lbl) lbl.textContent=_pivotCompact?'Mesiace':'Súčet';
  closeDrill();
  if(!TX.length){
    document.getElementById('pivot-nav').innerHTML='';
    document.getElementById('pivot-tbl').innerHTML='<tr><td style="padding:30px;color:var(--mu);font-size:12px">Žiadne dáta</td></tr>';
    return;
  }
  if(anView==='monthly') renderMonthlyPivot();
  else renderYearlyPivot();
  renderAnCharts();
  renderExclTagChips(); // tagy musia odrážať aktuálne obdobie (rok/mesiac) — refresh pri každej zmene
}

function renderMonthlyPivot(){
  const now=new Date();
  if(anYear==null) anYear=now.getFullYear();
  if(anMonth==null) anMonth=now.getMonth();
  const years=[...new Set(TX.map(t=>eDate(t)?.getFullYear()).filter(Boolean))].sort().reverse();
  const mNames=['Jan','Feb','Mar','Apr','Máj','Jún','Júl','Aug','Sep','Okt','Nov','Dec'];

  document.getElementById('pivot-nav').innerHTML=`
    <button class="cy-arr" onclick="pivotPrevMonth()">‹</button>
    <select onchange="anYear=+this.value;renderPivot()" style="min-width:70px">
      ${years.map(y=>`<option value="${y}"${y===anYear?' selected':''}>${y}</option>`).join('')}
    </select>
    <select onchange="anMonth=+this.value;renderPivot()" style="min-width:80px">
      ${mNames.map((m,i)=>`<option value="${i}"${i===anMonth?' selected':''}>${m}</option>`).join('')}
    </select>
    <button class="cy-arr" onclick="pivotNextMonth()">›</button>`;

  const mTx=anTx({year:anYear,month:anMonth});
  const catd=getCatD();
  const weeks=getWeeks(anYear,anMonth);
  const W=weeks.length;

  // Zdieľané jadro — B9: mesačný používa rovnaký 2. prechod (atribúcia vrátok) ako ročný
  const bucketOf=tx=>weeks.findIndex(w=>{const d=eDate(tx);if(!d)return false;const dk=localDateKey(d);return dk>=localDateKey(w.s)&&dk<=localDateKey(w.e);});
  const P=buildPivotData(mTx, W, bucketOf, {});
  const {pcatd,expMatrix,incMatrix,expTotals,incTotals,netMatrix,netCatTotals,subsOf,roots,
    aggExpT,aggIncT,balancedCats,balancedIds,activeExpCats,notSpendCats,incOnlyCats,incOnlyIds,incDomCats}=P;
  const aggNetWeekOf=r=>P.aggNetBucketOf(r);
  const aggIncWeekOf=r=>P.aggIncBucketOf(r);

  // Section totals — z koreňových agregátov, sedia s riadkami
  const totalExpWeek=Array(W).fill(0);
  activeExpCats.forEach(r=>aggNetWeekOf(r).forEach((v,wi)=>{totalExpWeek[wi]+=Math.max(0,v);}));
  const totalIncWeek=Array(W).fill(0);
  incOnlyCats.forEach(r=>aggIncWeekOf(r).forEach((v,wi)=>{totalIncWeek[wi]+=v;}));
  incDomCats.forEach(r=>aggNetWeekOf(r).forEach((v,wi)=>{totalIncWeek[wi]+=Math.max(0,-v);}));
  const grandExp=activeExpCats.reduce((s,r)=>s+Math.max(0,aggExpT[r.id]-aggIncT[r.id]),0);
  const grandInc=incOnlyCats.reduce((s,r)=>s+aggIncT[r.id],0)+incDomCats.reduce((s,r)=>s+(aggIncT[r.id]-aggExpT[r.id]),0);
  const grandNet=grandInc-grandExp;

  const colHdr=`<th class="cat-hd">Kategória</th>${weeks.map(w=>`<th style="font-size:9px;padding:3px;text-align:center">${w.l}</th>`).join('')}<th style="font-size:9px;padding:3px 5px">∑</th>`;

  // ── Row builders ──────────────────────────────────────────────
  // Aggregate subcats into parent row builder
  // v165: col = farba súčtového stĺpca (výdavky červené, odložené fialové)
  function expRow(cat,col){
    const TOTC=col||'var(--red)';
    const subs=catd.filter(s=>s.parentId===cat.id);
    const aggExpT=expTotals[cat.id]+subs.reduce((s,c)=>s+(expTotals[c.id]||0),0);
    const aggIncT=incTotals[cat.id]+subs.reduce((s,c)=>s+(incTotals[c.id]||0),0);
    const aggNet=Math.max(0,aggExpT-aggIncT);
    if(aggNet<0.01&&aggIncT<0.01)return'';
    const hasRef=aggIncT>0.01;
    const ttip=hasRef?` title="Hrubé: ${fabs(aggExpT)}, vrátky: −${fabs(aggIncT)}"`:' ';
    const hasSubs=subs.length>0;
    const expanded=_pivotExpandedParents.has(cat.id);
    const toggle=hasSubs?`<span onclick="event.stopPropagation();togglePivotParent('${cat.id}')" class="ptoggle" style="cursor:pointer;margin-right:3px;font-size:11px;color:var(--mu)">${expanded?'▾':'▸'}</span>`:'';
    const aggNM=weeks.map((_,wi)=>netMatrix[cat.id][wi]+subs.reduce((s,sc)=>s+(netMatrix[sc.id]?.[wi]||0),0));
    let html=`<tr class="prow" onclick="${hasSubs?`_drillExpandParent('${cat.id}','${cat.l}','monthly')`:` drillCat('${cat.id}','monthly')`}">
      <td class="cat-cell">${toggle}<span style="color:${cat.c}">■</span> ${cat.l}${hasRef?`<sup style="color:#5bc17c;font-size:8px">↩</sup>`:''}</td>
      ${aggNM.map(v=>{const d=Math.max(0,v);return d>0.005?`<td${ttip}><span class="hc" style="--cc:${cat.c}">${d.toFixed(0)}€</span></td>`:`<td class="h0">—</td>`;}).join('')}
      <td class="tc" style="color:${TOTC}"${ttip}>${fabs(aggNet)}</td>
    </tr>`;
    if(hasSubs&&expanded){
      subs.filter(s=>(expTotals[s.id]||0)>0.005||(incTotals[s.id]||0)>0.005).forEach(s=>{
        const sNet=Math.max(0,netCatTotals[s.id]||0);const sRef=incTotals[s.id]>0.01;
        const sTip=sRef?` title="Hrubé: ${fabs(expTotals[s.id])}, vrátky: −${fabs(incTotals[s.id])}"`:' ';
        html+=`<tr class="prow" onclick="drillCat('${s.id}','monthly')">
          <td class="cat-cell sub">↳ <span style="color:${s.c||cat.c}">■</span> ${s.l}${sRef?`<sup style="color:#5bc17c;font-size:8px">↩</sup>`:''}</td>
          ${netMatrix[s.id].map(v=>{const d=Math.max(0,v);return d>0.005?`<td${sTip}><span class="hc" style="--cc:${s.c||cat.c};opacity:.75">${d.toFixed(0)}€</span></td>`:`<td class="h0">—</td>`;}).join('')}
          <td class="tc" style="color:${TOTC};opacity:.8"${sTip}>${fabs(sNet)}</td>
        </tr>`;
      });
    }
    return html;
  }

  function incRow(cat){
    const subs=catd.filter(s=>s.parentId===cat.id);
    const aggIncT=incTotals[cat.id]+subs.reduce((s,c)=>s+(incTotals[c.id]||0),0);
    if(aggIncT<0.01)return'';
    const hasSubs=subs.length>0;const expanded=_pivotExpandedParents.has(cat.id);
    const toggle=hasSubs?`<span onclick="event.stopPropagation();togglePivotParent('${cat.id}')" class="ptoggle" style="cursor:pointer;margin-right:3px;font-size:11px;color:var(--mu)">${expanded?'▾':'▸'}</span>`:'';
    const aggIM=weeks.map((_,wi)=>incMatrix[cat.id][wi]+subs.reduce((s,sc)=>s+(incMatrix[sc.id]?.[wi]||0),0));
    let html=`<tr class="prow" onclick="${hasSubs?`_drillExpandParent('${cat.id}','${cat.l}','monthly')`:` drillCat('${cat.id}','monthly')`}">
      <td class="cat-cell">${toggle}<span style="color:${cat.c}">■</span> ${cat.l}</td>
      ${aggIM.map(v=>v>0.005?`<td><span class="hc" style="--cc:#4caf82">+${v.toFixed(0)}€</span></td>`:`<td class="h0">—</td>`).join('')}
      <td class="tc" style="color:#4caf82">+${fabs(aggIncT)}</td>
    </tr>`;
    if(hasSubs&&expanded) subs.filter(s=>incTotals[s.id]>0.005).forEach(s=>{
      html+=`<tr class="prow" onclick="drillCat('${s.id}','monthly')">
        <td class="cat-cell sub">↳ <span style="color:${s.c||cat.c}">■</span> ${s.l}</td>
        ${incMatrix[s.id].map(v=>v>0.005?`<td><span class="hc" style="--cc:#4caf82;opacity:.75">+${v.toFixed(0)}€</span></td>`:`<td class="h0">—</td>`).join('')}
        <td class="tc" style="color:#4caf82;opacity:.8">+${fabs(incTotals[s.id])}</td>
      </tr>`;
    });
    return html;
  }

  // Zmiešaná kategória s prevahou príjmov — riadok s ČISTÝM príjmom (ako ročný)
  function netIncRowM(cat){
    const nW=aggNetWeekOf(cat);
    const val=aggIncT[cat.id]-aggExpT[cat.id];
    return`<tr class="prow" onclick="drillCat('${cat.id}','monthly')">
      <td class="cat-cell"><span style="color:${cat.c}">■</span> ${cat.l} <span style="font-size:9px;color:var(--mu)" title="Príjmy v kategórii prevyšujú výdavky — zobrazený čistý príjem">↩</span></td>
      ${nW.map(v=>{const net=-v;if(Math.abs(net)<=0.005)return`<td class="h0">—</td>`;const p=net>0;return`<td><span class="hc" style="--cc:${p?'#4caf82':'var(--red)'}${p?'':';color:var(--red)'}">${p?'+':'−'}${Math.abs(net).toFixed(0)}€</span></td>`;}).join('')}
      <td class="tc" style="color:#4caf82">+${fabs(val)}</td>
    </tr>`;
  }

  // ── HTML ──────────────────────────────────────────────────────
  let html=`<thead><tr>${colHdr}</tr></thead><tbody>`;

  // VÝDAVKY
  // v168: sekcia = text v priestore (CSS .psec), farba sekcie ide aj do heatmapy
  const secHdr=(label,_bg,hue='var(--red)')=>
    `<tr class="psec" data-hue="${hue}"><td colspan="${W+2}" style="color:${hue}">${label}</td></tr>`;
  html+=secHdr('Výdavky');
  activeExpCats.forEach(cat=>{html+=expRow(cat);});
  if(!activeExpCats.length) html+=`<tr><td colspan="${W+2}" class="h0">Žiadne výdavky</td></tr>`;
  html+=`<tr class="stotal"><td class="cat-cell" style="color:var(--red)">∑ Výdavky</td>${totalExpWeek.map(v=>`<td style="color:var(--red)">${v>0.01?v.toFixed(0)+'€':'—'}</td>`).join('')}<td style="color:var(--red);font-weight:700">${fabs(grandExp)}</td></tr>`;

  // ODLOŽENÉ — sporenie/investície: peniaze odišli z účtu, ale neminuli sa (v165)
  const savWeek=Array(W).fill(0);
  notSpendCats.forEach(r=>aggNetWeekOf(r).forEach((v,wi)=>{savWeek[wi]+=Math.max(0,v);}));
  const grandSav=notSpendCats.reduce((s,r)=>s+Math.max(0,aggExpT[r.id]-aggIncT[r.id]),0);
  if(notSpendCats.length){
    html+=secHdr('Odložené — nie je spotreba',0,'var(--pur)');
    notSpendCats.forEach(cat=>{html+=expRow(cat,'var(--pur)');});
    html+=`<tr class="stotal"><td class="cat-cell" style="color:var(--pur)">∑ Odložené</td>${savWeek.map(v=>`<td style="color:var(--pur)">${v>0.01?v.toFixed(0)+'€':'—'}</td>`).join('')}<td style="color:var(--pur);font-weight:700">${fabs(grandSav)}</td></tr>`;
  }

  // PRÍJMY (čisté + zmiešané s prevahou príjmov)
  if(incOnlyCats.length||incDomCats.length){
    html+=secHdr('Príjmy',0,'var(--grn)');
    incOnlyCats.forEach(cat=>{html+=incRow(cat);});
    incDomCats.forEach(cat=>{html+=netIncRowM(cat);});
    html+=`<tr class="stotal"><td class="cat-cell" style="color:#4caf82">∑ Príjmy</td>${totalIncWeek.map(v=>`<td style="color:#4caf82">${v>0.01?'+'+v.toFixed(0)+'€':'—'}</td>`).join('')}<td style="color:#4caf82;font-weight:700">+${fabs(grandInc)}</td></tr>`;
    // NET row
    const netRow=weeks.map((_,wi)=>{const n=totalIncWeek[wi]-totalExpWeek[wi];const c=n>=0?'#4caf82':'var(--red)';return`<td style="color:${c};font-weight:700">${n>=0?'+':''}${n.toFixed(0)}€</td>`;}).join('');
    html+=`<tr class="stotal" style="border-top:2px solid var(--bd)"><td class="cat-cell" style="font-weight:700"${grandSav>0.005?' title="Príjmy mínus spotreba. Odloženého '+fabs(grandSav)+' je v tomto čísle ešte zarátaných — fyzicky už z účtu odišlo."':''}>${grandSav>0.005?'Príjem − spotreba':'Čistý zostatok'}</td>${netRow}<td style="font-weight:700;color:${grandNet>=0?'#4caf82':'var(--red)'}">${grandNet>=0?'+':'−'}${fabs(Math.abs(grandNet))}</td></tr>`;
  }

  // VYROVNANÉ
  if(balancedCats.length){
    html+=secHdr('Vyrovnané',0,'var(--acc)');
    balancedCats.forEach(cat=>{
      const ss=subsOf(cat);
      const gW=weeks.map((_,wi)=>expMatrix[cat.id][wi]+ss.reduce((s,sc)=>s+(expMatrix[sc.id]?.[wi]||0),0));
      const grossExp=aggExpT[cat.id];
      const ttip=` title="Hrubé výdavky: ${fabs(grossExp)}, vrátky: −${fabs(aggIncT[cat.id])}"`;
      html+=`<tr class="prow" onclick="drillCat('${cat.id}','monthly')">
        <td class="cat-cell"${ttip}><span style="color:${cat.c}">■</span> ${cat.l} <sup style="color:#4a9fd4;font-size:8px">↩</sup></td>
        ${gW.map(g=>g>0.01?`<td${ttip}><span class="hc" style="--cc:#4a9fd4">${g.toFixed(0)}€↩</span></td>`:`<td class="h0">—</td>`).join('')}
        <td class="tc" style="color:#4a9fd4"${ttip}>${fabs(grossExp)} <sup style="font-size:8px">↩</sup></td>
      </tr>`;
    });
  }

  html+=`</tbody>`;
  document.getElementById('pivot-tbl').innerHTML=html;
  _pivotHeat(document.getElementById('pivot-tbl'));
}


function renderYearlyPivot(){
  const years=[...new Set(TX.map(t=>eDate(t)?.getFullYear()).filter(Boolean))].sort().reverse();
  if(!anYear||!years.includes(anYear)) anYear=years[0]||new Date().getFullYear();
  const mNames=['Jan','Feb','Mar','Apr','Máj','Jún','Júl','Aug','Sep','Okt','Nov','Dec'];

  document.getElementById('pivot-nav').innerHTML=`
    <button class="cy-arr" onclick="anYear--;renderPivot()">‹</button>
    <select onchange="anYear=+this.value;renderPivot()" style="min-width:70px">
      ${years.map(y=>`<option value="${y}"${y===anYear?' selected':''}>${y}</option>`).join('')}
    </select>
    <button class="cy-arr" onclick="anYear++;renderPivot()">›</button>`;

  const yTx=anTx({year:anYear});

  const P=buildPivotData(yTx, 12, tx=>eDate(tx)?.getMonth(), {balancedPct:true});
  const {catd,pcatd,expMatrix,incMatrix,expTotals,incTotals,netMatrix,netCatTotals,subsOf,roots,
    aggExpT,aggIncT,balancedCats,balancedIds,activeExpCats,notSpendCats,incOnlyCats,incOnlyIds,incDomCats}=P;
  const expMoTotals=P.expBucketTotals, incMoTotals=P.incBucketTotals;
  const activeMo=[...Array(12).keys()].filter(i=>expMoTotals[i]>0||incMoTotals[i]>0);
  const grandNet=(incOnlyCats.reduce((s,r)=>s+aggIncT[r.id],0)+incDomCats.reduce((s,r)=>s+(aggIncT[r.id]-aggExpT[r.id]),0))
    -activeExpCats.reduce((s,r)=>s+Math.max(0,aggExpT[r.id]-aggIncT[r.id]),0);

  const colHdr=`<th class="cat-hd">Kategória</th>${activeMo.map(i=>`<th>${mNames[i]}</th>`).join('')}<th>Spolu</th>`;

  // v165: col = farba súčtového stĺpca (výdavky červené, odložené fialové)
  function expRowY(cat,col){
    const TOTC=col||'var(--red)';
    const subs=catd.filter(s=>s.parentId===cat.id);
    const hasSubs=subs.length>0; const expanded=_pivotExpandedParents.has(cat.id);
    const grossExp=(expTotals[cat.id]||0)+subs.reduce((s,c)=>s+(expTotals[c.id]||0),0);
    const grossInc=(incTotals[cat.id]||0)+subs.reduce((s,c)=>s+(incTotals[c.id]||0),0);
    if(!grossExp&&!grossInc) return'';
    const netExp=Math.max(0,grossExp-grossInc);
    const hasRef=grossInc>0.01;
    const ttip=hasRef?`Hrubé výdavky: ${fabs(grossExp)}&#10;Vrátky: −${fabs(grossInc)}&#10;Čisto: ${fabs(netExp)}`:'';
    const refBadge=hasRef?` <span style="font-size:9px;color:#5bc17c;cursor:help" title="${ttip}">↩</span>`:'';
    const toggle=hasSubs?`<span onclick="event.stopPropagation();togglePivotParent('${cat.id}')" class="ptoggle" style="cursor:pointer;margin-right:3px;font-size:11px;color:var(--mu)">${expanded?'▾':'▸'}</span>`:'';
    const cells=activeMo.map(mo=>{
      const gross=(expMatrix[cat.id][mo]||0)+subs.reduce((s,sc)=>s+(expMatrix[sc.id]?.[mo]||0),0);
      const inc=(incMatrix[cat.id][mo]||0)+subs.reduce((s,sc)=>s+(incMatrix[sc.id]?.[mo]||0),0);
      const net=Math.max(0,gross-inc);
      const ct=gross>0&&inc>0?` title="${gross.toFixed(0)}€ − ${inc.toFixed(0)}€"`:' ';
      if(net>0.005) return`<td><span class="hc" style="--cc:${cat.c}"${ct}>${net.toFixed(0)}€${inc>0.01?'<sup style="font-size:7px;color:#5bc17c">↩</sup>':''}</span></td>`;
      if(gross>0.01) return`<td><span class="hc" style="--cc:${cat.c};opacity:.45;font-size:9px" title="Plne vrátené">↩</span></td>`;
      return`<td class="heat0">—</td>`;
    }).join('');
    const starNote=hasRef?` <span style="font-size:9px;color:#5bc17c;cursor:help" title="${ttip}">*</span>`:'';
    let hY=`<tr style="cursor:pointer" onclick="${hasSubs?`_drillExpandParent('${cat.id}','${cat.l}','yearly')`:` drillCat('${cat.id}','yearly')`}">
      <td class="cat-cell">${toggle}<span style="color:${cat.c}">■</span> ${cat.l}${refBadge}</td>
      ${cells}
      <td style="color:${netExp>0.01?TOTC:'var(--mu)'};font-weight:600">${fabs(netExp)}${starNote}</td>
    </tr>`;
    if(hasSubs&&expanded) subs.filter(s=>(expTotals[s.id]||0)>0.005).forEach(s=>{
      const sNet=Math.max(0,(expTotals[s.id]||0)-(incTotals[s.id]||0));
      hY+=`<tr style="cursor:pointer" onclick="drillCat('${s.id}','yearly')">
        <td class="cat-cell sub">↳ <span style="color:${s.c||cat.c}">■</span> ${s.l}</td>
        ${activeMo.map(mo=>{const n=Math.max(0,(expMatrix[s.id]?.[mo]||0)-(incMatrix[s.id]?.[mo]||0));return n>0.005?`<td><span class="hc" style="--cc:${s.c||cat.c};opacity:.75">${n.toFixed(0)}€</span></td>`:`<td class="heat0">—</td>`;}).join('')}
        <td style="color:${sNet>0.01?TOTC:'var(--mu)'};font-weight:600;opacity:.8">${fabs(sNet)}</td>
      </tr>`;
    });
    return hY;
  }

  function incRowY(cat,useInc=false,isNetInc=false){
    const _iSubs=catd.filter(s=>s.parentId===cat.id);
    const _aggValGuard=incTotals[cat.id]+_iSubs.reduce((s,sc)=>s+(incTotals[sc.id]||0),0);
    if(_aggValGuard<=0.01)return''; // agreguje subcats — rodič s príjmom len na subkat sa už nepreskočí
    const val=incTotals[cat.id];
    const isVratka=isNetInc&&expTotals[cat.id]>0.01;
    const label=isVratka?` <span style="font-size:9px;color:var(--mu);cursor:help" title="Vrátky z výdavkov v tejto kategórii — viď VÝDAVKY sekciu">↩ vrátky</span>`:
      isNetInc?` <span style="font-size:9px;color:var(--mu)">↩</span>`:'';
    const _iHasSubs=_iSubs.length>0&&!useInc&&!isNetInc;
    const _iExpanded=_pivotExpandedParents.has(cat.id);
    const _iToggle=_iHasSubs?`<span onclick="event.stopPropagation();togglePivotParent('${cat.id}')" class="ptoggle" style="cursor:pointer;margin-right:3px;font-size:11px;color:var(--mu)">${_iExpanded?'▾':'▸'}</span>`:'';
    const _aggIM=activeMo.map(mo=>incMatrix[cat.id][mo]+_iSubs.reduce((s,sc)=>s+(incMatrix[sc.id]?.[mo]||0),0));
    const _aggEM=activeMo.map(mo=>(expMatrix[cat.id]?.[mo]||0)+_iSubs.reduce((s,sc)=>s+(expMatrix[sc.id]?.[mo]||0),0)); // v155: aj výdavková strana → čistý tok
    const _aggVal=incTotals[cat.id]+_iSubs.reduce((s,sc)=>s+(incTotals[sc.id]||0),0);
    const _netVal=_aggVal-((expTotals[cat.id]||0)+_iSubs.reduce((s,sc)=>s+(expTotals[sc.id]||0),0));
    let iHtml=`<tr style="cursor:pointer" onclick="${_iHasSubs?`_drillExpandParent('${cat.id}','${cat.l}','yearly')`:`drillCat('${cat.id}','yearly')`}">
      <td class="cat-cell">${_iToggle}<span style="color:${cat.c}">■</span> ${cat.l}${label}</td>
      ${_aggIM.map((mo,_mi)=>{const net=mo-(_aggEM[_mi]||0);if(Math.abs(net)<=0.005)return`<td class="heat0">—</td>`;const p=net>0;return`<td><span class="hc" style="--cc:${p?cat.c:'var(--red)'}${p?'':';color:var(--red)'}">${p?'+':'−'}${Math.abs(net).toFixed(0)}€</span></td>`;}).join('')}
      <td style="color:${_netVal>=0?(isVratka?'#5bc17c':cat.c):'var(--red)'};font-weight:600">${_netVal>=0?'+':'−'}${fabs(_netVal)}</td>
    </tr>`;
    if(_iHasSubs&&_iExpanded) _iSubs.filter(s=>(incTotals[s.id]||0)>0.005||(expTotals[s.id]||0)>0.005).forEach(s=>{
      iHtml+=`<tr style="cursor:pointer" onclick="drillCat('${s.id}','yearly')">
        <td class="cat-cell sub">↳ <span style="color:${s.c||cat.c}">■</span> ${s.l}</td>
        ${activeMo.map(mo=>{const net=(incMatrix[s.id]?.[mo]||0)-(expMatrix[s.id]?.[mo]||0);if(Math.abs(net)<=0.005)return`<td class="heat0">—</td>`;const p=net>0;return`<td><span class="hc" style="--cc:${p?(s.c||cat.c):'var(--red)'};opacity:.75${p?'':';color:var(--red)'}">${p?'+':'−'}${Math.abs(net).toFixed(0)}€</span></td>`;}).join('')}
        ${(()=>{const n=(incTotals[s.id]||0)-(expTotals[s.id]||0);return`<td style="color:${n>=0?(s.c||cat.c):'var(--red)'};font-weight:600;opacity:.8">${n>=0?'+':'−'}${fabs(n)}</td>`;})()}
      </tr>`;
    });
    return iHtml;
  }

  const secHdrY=(label,_bg,hue='var(--red)')=>
    `<tr class="psec" data-hue="${hue}"><td colspan="${activeMo.length+2}" style="color:${hue}">${label}</td></tr>`;

  // Section totals — z koreňových agregátov (vrátane subkategórií)
  const aggNetMo=(r,mo)=>{const ss=subsOf(r);return (expMatrix[r.id][mo]-incMatrix[r.id][mo])+ss.reduce((s,sc)=>s+((expMatrix[sc.id]?.[mo]||0)-(incMatrix[sc.id]?.[mo]||0)),0);};
  const aggIncMo=(r,mo)=>{const ss=subsOf(r);return incMatrix[r.id][mo]+ss.reduce((s,sc)=>s+(incMatrix[sc.id]?.[mo]||0),0);};
  const expNetMo=activeMo.map(mo=>activeExpCats.reduce((s,r)=>s+Math.max(0,aggNetMo(r,mo)),0));
  const grandExpNet=activeExpCats.reduce((s,r)=>s+Math.max(0,aggExpT[r.id]-aggIncT[r.id]),0);
  const incOnlyMo=activeMo.map(mo=>incOnlyCats.reduce((s,r)=>s+aggIncMo(r,mo),0));
  const grandIncY=incOnlyCats.reduce((s,r)=>s+aggIncT[r.id],0);

  let html=`<thead><tr>${colHdr}</tr></thead><tbody>`;

  // ── VÝDAVKY ──────────────────────────────────────────────────
  html+=secHdrY('Výdavky');
  activeExpCats.forEach(cat=>{html+=expRowY(cat);});
  if(!activeExpCats.length)html+=`<tr><td colspan="${activeMo.length+2}" class="heat0">Žiadne výdavky</td></tr>`;
  html+=`<tr class="stotal"><td class="cat-cell" style="color:var(--red)">∑ Výdavky</td>${expNetMo.map(v=>`<td style="color:var(--red)">${v>0.01?v.toFixed(0)+'€':'—'}</td>`).join('')}<td class="tc" style="color:var(--red)">${fabs(grandExpNet)}</td></tr>`;

  // ── ODLOŽENÉ — sporenie/investície, nie spotreba (v165) ──────
  const savMo=activeMo.map(mo=>notSpendCats.reduce((s,r)=>s+Math.max(0,aggNetMo(r,mo)),0));
  const grandSavY=notSpendCats.reduce((s,r)=>s+Math.max(0,aggExpT[r.id]-aggIncT[r.id]),0);
  if(notSpendCats.length){
    html+=secHdrY('Odložené — nie je spotreba',0,'var(--pur)');
    notSpendCats.forEach(cat=>{html+=expRowY(cat,'var(--pur)');});
    html+=`<tr class="stotal"><td class="cat-cell" style="color:var(--pur)">∑ Odložené</td>${savMo.map(v=>`<td style="color:var(--pur)">${v>0.01?v.toFixed(0)+'€':'—'}</td>`).join('')}<td class="tc" style="color:var(--pur)">${fabs(grandSavY)}</td></tr>`;
  }

  // ── PRÍJMY (pure income only) ─────────────────────────────────
  if(incOnlyCats.length||incDomCats.length){
    html+=secHdrY('Príjmy',0,'var(--grn)');
    incOnlyCats.forEach(cat=>{html+=incRowY(cat);});
    incDomCats.forEach(cat=>{
      const val=aggIncT[cat.id]-aggExpT[cat.id];
      html+=`<tr class="prow" onclick="drillCat('${cat.id}','yearly')">
        <td class="cat-cell"><span style="color:${cat.c}">■</span> ${cat.l} <span style="font-size:9px;color:var(--mu)" title="Príjmy v kategórii prevyšujú výdavky — zobrazený čistý príjem">↩</span></td>
        ${activeMo.map(mo=>{const net=-aggNetMo(cat,mo);if(Math.abs(net)<=0.005)return`<td class="h0">—</td>`;const p=net>0;return`<td><span class="hc" style="--cc:${p?'#4caf82':'var(--red)'}${p?'':';color:var(--red)'}">${p?'+':'−'}${Math.abs(net).toFixed(0)}€</span></td>`;}).join('')}
        <td class="tc" style="color:#4caf82">+${fabs(val)}</td>
      </tr>`;
    });
    const grandIncTotal=grandIncY+incDomCats.reduce((s,r)=>s+(aggIncT[r.id]-aggExpT[r.id]),0);
    const sumIncMo=activeMo.map((mo,ii)=>incOnlyMo[ii]+incDomCats.reduce((s,r)=>s+(-aggNetMo(r,mo)),0));
    html+=`<tr class="stotal"><td class="cat-cell" style="color:#4caf82">∑ Príjmy</td>${sumIncMo.map(v=>`<td style="color:${v>=-0.01?'#4caf82':'var(--red)'}">${Math.abs(v)>0.01?(v>0?'+':'−')+Math.abs(v).toFixed(0)+'€':'—'}</td>`).join('')}<td class="tc" style="color:#4caf82">+${fabs(grandIncTotal)}</td></tr>`;
    const netRowCells=activeMo.map((mo,ii)=>{const n=sumIncMo[ii]-expNetMo[ii];const c=n>=0?'#4caf82':'var(--red)';return`<td style="color:${c};font-weight:700">${n>=0?'+':''}${n.toFixed(0)}€</td>`;}).join('');
    const grandNetAll=grandIncY+incDomCats.reduce((s,c)=>s+Math.abs(netCatTotals[c.id]),0)-grandExpNet;
    html+=`<tr class="stotal" style="border-top:2px solid var(--bd)"><td class="cat-cell" style="font-weight:700"${grandSavY>0.005?' title="Príjmy mínus spotreba. Odloženého '+fabs(grandSavY)+' je v tomto čísle ešte zarátaných — fyzicky už z účtu odišlo."':''}>${grandSavY>0.005?'Príjem − spotreba':'Čistý zostatok'}</td>${netRowCells}<td class="tc" style="color:${grandNetAll>=0?'#4caf82':'var(--red)'}">${grandNetAll>=0?'+':'−'}${fabs(Math.abs(grandNetAll))}</td></tr>`;
  }

  // ── VYROVNANÉ (yearly) ────────────────────────────────────────────────
  if(balancedCats.length){
    html+=secHdrY('Vyrovnané',0,'var(--acc)');
    balancedCats.forEach(cat=>{
      const ss=subsOf(cat);
      const grossExp=aggExpT[cat.id];
      const ttip=` title="Hrubé výdavky: ${fabs(grossExp)}, vrátky: −${fabs(aggIncT[cat.id])}"`;
      html+=`<tr class="prow" onclick="drillCat('${cat.id}','yearly')">
        <td class="cat-cell"${ttip}><span style="color:${cat.c}">■</span> ${cat.l} <sup style="color:#4a9fd4;font-size:8px">↩</sup></td>
        ${activeMo.map(mo=>{const g=expMatrix[cat.id][mo]+ss.reduce((s,sc)=>s+(expMatrix[sc.id]?.[mo]||0),0);return g>0.01?`<td${ttip}><span class="hc" style="--cc:#4a9fd4">${g.toFixed(0)}€↩</span></td>`:`<td class="h0">—</td>`;}).join('')}
        <td class="tc" style="color:#4a9fd4"${ttip}>${fabs(grossExp)} <sup>↩</sup></td>
      </tr>`;
    });
  }

  html+=`</tbody>`;
  document.getElementById('pivot-tbl').innerHTML=html;
  _pivotHeat(document.getElementById('pivot-tbl'));
}

// v168: skutočná heatmapa. Predtým mala každá bunka farbu SVOJEJ kategórie a rovnakú
// intenzitu bez ohľadu na sumu — dúhová mriežka, z ktorej sa nedalo vyčítať, kde sú
// veľké peniaze. Teraz: odtieň = sekcia (výdavky/odložené/príjmy/vyrovnané),
// intenzita = suma / maximum sekcie. Text buniek sa nemení.
function _pivotHeat(tbl){
  if(!tbl) return;
  let hue='var(--acc)', cells=[];
  const flush=()=>{
    const vals=cells.map(c=>{ const m=(c.textContent||'').replace(/\s/g,'').match(/\d+/); return m?+m[0]:0; });
    const max=Math.max(1,...vals);
    // výdavky sú analytické ťažisko → plná sila; ostatné sekcie stlmené, inak by osamotená
    // bunka (jediný príjem, jediné sporenie) bola najťažší prvok obrazovky
    const k=hue==='var(--red)'?1:.45;
    cells.forEach((c,i)=>{ c.style.setProperty('--cc',hue); c.style.setProperty('--k',k); c.style.setProperty('--w',Math.max(.06,vals[i]/max).toFixed(3)); });
    cells=[];
  };
  [...tbl.rows].forEach(tr=>{
    if(tr.classList.contains('psec')){ flush(); hue=tr.dataset.hue||'var(--acc)'; return; }
    tr.querySelectorAll('.hc').forEach(c=>cells.push(c));
  });
  flush();
}
function getWeeks(yr,mo){
  const first=new Date(yr,mo,1),last=new Date(yr,mo+1,0),weeks=[];
  let s=new Date(first);
  const dow=s.getDay();if(dow!==1)s.setDate(s.getDate()-(dow===0?6:dow-1));
  while(s<=last){
    const e=new Date(s);e.setDate(s.getDate()+6);
    // v167: popis = skutočný rozsah týždňa (ako pri prvom týždni „26.10–1.11").
    // Predtým sa koniec „orezával" na mesiac chybne: Math.min(6,30) nič neoreže a mesiac
    // sa natvrdo nastavil na aktuálny → „30.11–6.11" namiesto „30.11–6.12".
    weeks.push({s:new Date(s),e:new Date(e),l:`${s.getDate()}.${s.getMonth()+1}–${e.getDate()}.${e.getMonth()+1}`});
    s.setDate(s.getDate()+7);
  }
  return weeks;
}

function pivotPrevMonth(){anMonth--;if(anMonth<0){anMonth=11;anYear--;}renderPivot();}
function pivotNextMonth(){anMonth++;if(anMonth>11){anMonth=0;anYear++;}renderPivot();}

// DRILL DOWN
function drillCat(catId,scope){
  const catLabel = catId==='__none' ? 'Nezaradené' : (getCAT()[catId]?.l || catId); // odvodené z ID — žiadny user-string v onclick (B12)
  const yearMatch=t=>{
    const d=eDate(t); if(!t.date||!d||d.getFullYear()!==anYear) return false;
    return scope!=='monthly'||d.getMonth()===anMonth;
  };
  const _drillCatIds=new Set([catId,...getSubcatIds(catId)]); // parent + all subcats
  const _drillNone=catId==='__none'; // Nezaradené = transakcie bez kategórie
  const _inDrill=cid=>_drillNone?!cid:_drillCatIds.has(cid);
  const hasCat=t=>t.splits?.length
    ? t.splits.some(s=>_inDrill(s.category))
    : _inDrill(t.category);
  let txs=TX.filter(t=>yearMatch(t)&&hasCat(t)&&!t.excluded&&!isCCRepayment(t)&&_inAnScope(t)&&!(t.tags||[]).some(tag=>excludedTags.has(tag)))
    .sort((a,b)=>(eDate(b)||b.date)-(eDate(a)||a.date));
  const catAmt=tx=>tx.splits?.length
    ? tx.splits.filter(s=>_inDrill(s.category)).reduce((s,sp)=>s+sp.amount,0)
    : tx.amount;
  const txIds=new Set(txs.map(t=>t.id));
  const retsByExp={};
  TX.forEach(t=>{
    if(t.amount<=0) return;
    getDebtLinks(t).forEach(l=>{
      if(!txIds.has(l.expTxId)) return;
      if(!retsByExp[l.expTxId]) retsByExp[l.expTxId]=[];
      retsByExp[l.expTxId].push({tx:t, linkAmt:typeof l.amount==='number'?l.amount:t.amount});
    });
  });
  const grossExp=txs.filter(t=>catAmt(t)<0).reduce((s,t)=>s+Math.abs(catAmt(t)),0);
  const sharedOffset=Object.values(retsByExp).flat().reduce((s,r)=>s+r.linkAmt,0);
  const grossInc=txs.filter(t=>catAmt(t)>0).reduce((s,t)=>s+catAmt(t),0);
  const netTotal=Math.max(0,grossExp-sharedOffset-grossInc);
  const expCount=txs.filter(t=>catAmt(t)<0).length;
  const refCount=txs.filter(t=>catAmt(t)>0).length;
  const CAT=getCAT();const cat=CAT[catId]||{c:'var(--acc)'};
  document.getElementById('an-drill-title').innerHTML=
    '<span style="color:'+cat.c+'">■</span> '+catLabel+' — '+expCount+' výdavkov'+(refCount?', '+refCount+' príjmov':'');
  // Income txs already shown as ↳ sub-rows under their expense — don't render standalone
  const retTxIds=new Set(Object.values(retsByExp).flatMap(arr=>arr.map(r=>r.tx.id)));
  document.getElementById('an-drill-body').innerHTML=txs.map(tx=>{
    if(retTxIds.has(tx.id)) return ''; // shown as sub-row under its expense
    const amt=catAmt(tx);
    const isPos=amt>0;
    const isSplit=tx.splits?.length>0;
    const fullAmt=Math.abs(tx.amount);
    const splitNote=isSplit&&Math.abs(Math.abs(amt)-fullAmt)>0.01
      ? '<span style="font-size:9px;color:var(--mu);margin-left:4px">(z '+fabs(fullAmt)+')</span>' : '';
    const tagBadges=(tx.tags||[]).map(t=>`<span style="display:inline-block;font-size:9px;padding:1px 4px;border-radius:8px;background:var(--acc)22;color:var(--acc2);border:1px solid var(--acc)44;margin-left:3px">🏷 ${esc(t)}</span>`).join('');
    const staticShare=tx.shared?.people?.length
      ? Math.max(0,fullAmt-tx.shared.people.reduce((s,p)=>s+(p.amount||0),0)) : null;
    const shareNote='';
    // For income tx with debtLinks: show effective amount (minus debt portion)
    const dlAmt=isPos?debtLinkAmount(tx):0;
    // effectiveNote only for non-split txs — splits are already defined from txMyAmount (after debtLink deduction)
    const effectiveAmt=isPos&&dlAmt>0.01&&!isSplit ? Math.max(0,amt-dlAmt) : null;
    const effectiveNote='';
    const rets=retsByExp[tx.id]||[];
    const retRows=rets.map(r=>{
      const rd=eDate(r.tx);const ds=rd?rd.getDate()+'.'+(rd.getMonth()+1)+'.':'';
      return '<div class="drow drow-sub" onclick="openDet(\'' +r.tx.id+ '\')">'+
        '<div class="drow-main"><span class="drow-date" style="color:var(--grn)">↳ '+ds+'</span>'+
        '<span class="drow-name" style="color:var(--grn);font-size:11.5px">'+(r.tx.merchantOverride||r.tx.merchant||r.tx.description||'platba')+'</span></div>'+
        '<div class="drow-amt pos">+'+fabs(r.linkAmt)+'</div></div>';
    }).join('');
    const icons=(isSplit?'<span style="font-size:9px;color:var(--acc2);margin-left:3px">✂</span>':'')+
      (tx.shared?.people?.length?'<span style="font-size:9px;color:var(--acc2);margin-left:3px">÷</span>':'')+
      (tx.monthSplitPart?'<span style="font-size:9px;color:var(--acc);margin-left:3px" title="rozdelená medzi mesiace">📅 '+tx.monthSplitPart+'</span>':'');
    // DebtLink sub-rows for income transactions
    // For split txs: debtLink belongs to whole tx, not to individual split — skip sub-rows
    // dlRows: only for income txs whose expense is NOT shown in this drilldown (no ↳ sub-row exists)
    const dlRows=isPos&&dlAmt>0.01&&!isSplit&&!retTxIds.has(tx.id)?getDebtLinks(tx).map(l=>{
      const expTx=TX.find(t=>t.id===l.expTxId);
      const expName=expTx?(expTx.merchantOverride||expTx.merchant||'pohľadávka'):'pohľadávka';
      const expD=expTx?fd(eDate(expTx)||expTx.date):'';
      const lAmt=typeof l.amount==='number'?l.amount:dlAmt;
      return '<div class="drow drow-sub" style="opacity:.75" onclick="openDet(\''+(expTx?.id||tx.id)+'\')">' +
        '<div class="drow-main"><span class="drow-date"></span>' +
        '<span class="drow-name" style="font-size:11px;color:var(--mu)">↩ vrátka za: '+esc(expName)+(expD?' ('+expD+')':'')+' · '+esc(l.selfRefund?'neminuté':l.personName)+'</span></div>' +
        '<div class="drow-amt" style="color:var(--mu);font-weight:500">−'+fabs(lAmt)+'</div></div>';
    }).join(''):'';
    const expRow='<div class="drow" onclick="openDet(\'' +tx.id+ '\')">'+
      '<div class="drow-main"><span class="drow-date">'+fd(eDate(tx)||tx.date)+'</span>'+
      '<span class="drow-name"><span class="tm-name">'+esc(tx.merchantOverride||(tx.iban&&ibanNames[tx.iban])||tx.merchant||'—')+'</span>'+icons+tagBadges+'</span></div>'+
      '<div class="drow-amt '+(isPos?'pos':'neg')+'">'+(isPos?'+':'−')+fabs(amt)+splitNote+shareNote+effectiveNote+'</div></div>';
    return expRow+dlRows+retRows;
  }).join('');
  // ── PIVOT-CONSISTENT NET ──────────────────────────────────────
  // Footer net MUST equal the pivot row → rovnaká logika ako buildPivotData:
  // shared výdavky hrubo, vrátky (vrátane shared) atribuované cez 2. prechod
  // do kategórie+mesiaca VÝDAVKU. Tým drilldown == pivot pre všetky scopes.
  // Model A: footer net = MÔJ PODIEL (getTxCatAmounts). Žiadny 2. prechod vrátok.
  let myExp=0,myInc=0;
  txs.forEach(tx=>{
    getTxCatAmounts(tx).forEach(({category,amount})=>{
      if(!_inDrill(category))return;
      if(amount<0) myExp+=Math.abs(amount); else myInc+=amount;
    });
  });
  const myNet=myExp-myInc;                          // == pivot netCatTotals (signed)
  const totalReduction=grossExp-Math.max(0,myNet);  // everything netted off raw gross
  const realReturns=Math.min(sharedOffset,Math.max(0,totalReduction)); // ↳ returns shown in rows
  const otherNet=Math.max(0,totalReduction-realReturns); // shares / in-cat income / vyrovnané
  const rowDiv=(lbl,val,cls,lblCol)=>'<div style="display:flex;justify-content:space-between"><span style="color:'+(lblCol||'var(--mu)')+'">'+lbl+'</span><span'+(cls?' class="'+cls+'"':' style="color:var(--mu)"')+'>'+val+'</span></div>';
  let fh='<div class="drill-sum">';
  const SEP='<div class="drill-sum-total">';
  if(grossExp>0.01){
    fh+=rowDiv('Hrubé výdavky:',fabs(grossExp),'neg');
    if(realReturns>0.01) fh+=rowDiv('Vrátené pohľadávky:','+'+fabs(realReturns),'pos');
    if(otherNet>0.01) fh+=rowDiv('Podiely / príjmy v kat.:','−'+fabs(otherNet),null);
    if(myNet>0.01)
      fh+=SEP+'<span>Čistý výdavok:</span><span class="neg">'+fabs(myNet)+'</span></div>';
    else if(myNet<-0.01)
      fh+=SEP+'<span>Čistý príjem:</span><span class="pos">+'+fabs(-myNet)+'</span></div>';
    else
      fh+=SEP+'<span>Vyrovnané:</span><span style="color:var(--mu)">0,00 €</span></div>';
  } else {
    // Income-only category
    fh+=rowDiv('Hrubé príjmy:','+'+fabs(grossInc),'pos');
    if(grossInc-myInc>0.01) fh+=rowDiv('z toho vrátky pohľadávok:','−'+fabs(grossInc-myInc),null);
    fh+=SEP+'<span>Čistý príjem (tvoj):</span><span class="pos">+'+fabs(Math.max(0,myInc))+'</span></div>';
  }
  fh+='</div>';
  document.getElementById('an-drill-total').innerHTML=fh;
  document.getElementById('an-drill').style.display='block';
  document.getElementById('an-drill').scrollIntoView({behavior:'smooth',block:'nearest'});
}
function closeDrill(){document.getElementById('an-drill').style.display='none';}

// CHARTS (v172, fáza 5): mesačné rozlíšenie, max 5 sérií + zvyšok, malé násobky.
// Všetko ide cez anTx() + getTxCatAmounts(); podkategórie sa zlievajú do rodiča (ako pivot).
const _MN=['Jan','Feb','Mar','Apr','Máj','Jún','Júl','Aug','Sep','Okt','Nov','Dec'];
let _anRankAll={exp:false,inc:false};

// Okno grafov: ročný pohľad = mesiace roka, mesačný = 12 mesiacov končiacich zvoleným.
function _anChartWindow(){
  const out=[];
  if(anView==='yearly'){ for(let m=0;m<12;m++) out.push({y:anYear,m}); }
  else { for(let i=11;i>=0;i--){ const d=new Date(anYear,anMonth-i,1); out.push({y:d.getFullYear(),m:d.getMonth()}); } }
  return out.map((o,i)=>({...o,key:`${o.y}-${String(o.m+1).padStart(2,'0')}`,
    l:_MN[o.m]+((anView!=='yearly'&&(i===0||o.m===0))?` ’${String(o.y).slice(2)}`:''),
    full:`${_MN[o.m]} ${o.y}`,
    sel:anView==='yearly'||i===11}));
}
function _anCatRoot(cid){ if(!cid) return '__none'; const c=getCAT()[cid]; return (c&&c.parentId)||cid; }
function _anCatInfo(r){
  if(r==='__none') return {l:'Nezaradené',c:'#8a97a5'};
  if(r==='__rest') return {l:'Zvyšok',c:'#4b5866'};
  const c=getCAT()[r]; return {l:c?.l||r,c:c?.c||'#4a6070'};
}
// {win, by:{root:{key:suma}}, tot:{root:suma v okne}} — výdavky = spotreba (bez notSpend),
// vrátky v kategórii znižujú; záporné mesiace sa orežú na 0 (ako pôvodné grafy).
function _anCatByMonth(isInc){
  const win=_anChartWindow(), keys=new Set(win.map(w=>w.key)), by={};
  anTx().forEach(t=>{
    const d=eDate(t); if(!d) return;
    const k=mKey(d); if(!keys.has(k)) return;
    if(isInc&&!(t.amount>0)) return;
    getTxCatAmounts(t).forEach(({category,amount})=>{
      if(isInc){ if(!(amount>0)) return; }
      else if(isNotSpendCat(category)) return;
      const r=_anCatRoot(category);
      (by[r]||(by[r]={}))[k]=(by[r][k]||0)+(isInc?amount:-amount);
    });
  });
  const tot={};
  Object.keys(by).forEach(r=>{
    let s=0; win.forEach(w=>{ const v=Math.max(0,by[r][w.key]||0); by[r][w.key]=v; s+=v; });
    if(s>0.005) tot[r]=s; else delete by[r];
  });
  return {win,by,tot};
}

function renderAnCharts(){
  const exp=_anCatByMonth(false), inc=_anCatByMonth(true);
  _renderAnRank('exp',exp);
  _renderAnRank('inc',inc);
  _renderAnStackM(exp);
  _renderAnSmall(exp);
}

function _anPeriodLabel(){ return anView==='yearly'?String(anYear):`${_MN[anMonth]} ${anYear}`; }

// Poradie kategórií za zvolené obdobie — vodorovné pruhy namiesto koláča.
function _renderAnRank(kind,{win,by}){
  const el=document.getElementById('an-rank-'+kind); if(!el) return;
  const sub=document.getElementById('an-rank-'+kind+'-sub');
  const selKeys=win.filter(w=>w.sel).map(w=>w.key);
  const rows=Object.keys(by).map(r=>({r,v:selKeys.reduce((s,k)=>s+(by[r][k]||0),0)})).filter(x=>x.v>0.005).sort((a,b)=>b.v-a.v);
  const total=rows.reduce((s,x)=>s+x.v,0);
  if(sub) sub.innerHTML=total?`${esc(_anPeriodLabel())} · <span class="rank-a">${fabs(total)}</span>`:esc(_anPeriodLabel());
  if(!rows.length){ el.innerHTML=`<div class="rank-empty">Žiadne ${kind==='inc'?'príjmy':'výdavky'} v tomto období.</div>`; return; }
  const LIM=6, all=_anRankAll[kind], max=rows[0].v, scope=anView==='yearly'?'yearly':'monthly';
  const shown=all||rows.length<=LIM+1?rows:rows.slice(0,LIM);
  let h=shown.map(({r,v})=>{
    const ci=_anCatInfo(r), p=v/total*100;
    return `<div class="rank-row" onclick="drillCat('${escA(r)}','${scope}')" title="${esc(ci.l)} — zobraziť transakcie">
      <span class="rank-n"><span class="rank-dot" style="background:${ci.c}"></span><span>${esc(ci.l)}</span></span>
      <span class="rank-bar"><i style="width:${(v/max*100).toFixed(1)}%;background:${ci.c}"></i></span>
      <span class="rank-a">${fabs(v)}</span>
      <span class="rank-p">${rows.length>1?(p<1?p.toFixed(1):p.toFixed(0))+' %':''}</span>
    </div>`;
  }).join('');
  if(rows.length>LIM+1) h+=`<button class="rank-more" onclick="_anRankAll.${kind}=!_anRankAll.${kind};renderAnCharts()">${all?'Menej':`+ ďalšie ${rows.length-LIM}`}</button>`;
  el.innerHTML=h;
}

// Spotreba po mesiacoch: 12 stĺpcov, top 5 kategórií + zvyšok, zvolený mesiac zvýraznený.
function _renderAnStackM({win,by,tot}){
  const cv=document.getElementById('an-stack'); if(!cv) return;
  const tip=document.getElementById('an-stack-tip'), leg=document.getElementById('an-stack-leg');
  const ttl=document.getElementById('an-stack-title');
  if(ttl) ttl.textContent=anView==='yearly'?`SPOTREBA PO MESIACOCH — ${anYear}`:'SPOTREBA PO MESIACOCH — POSLEDNÝCH 12';
  const order=Object.keys(tot).sort((a,b)=>tot[b]-tot[a]);
  const top=order.slice(0,order.length>6?5:6), rest=order.slice(top.length);
  const series=top.map(r=>({id:r,...(_anCatInfo(r))}));
  const data={}; top.forEach(r=>data[r]=by[r]);
  if(rest.length){
    data.__rest={}; win.forEach(w=>{data.__rest[w.key]=rest.reduce((s,r)=>s+(by[r][w.key]||0),0);});
    series.push({id:'__rest',l:`Zvyšok (${rest.length})`,c:'#4b5866'});
  }
  const totals=win.map(w=>series.reduce((s,c)=>s+(data[c.id][w.key]||0),0));
  // os Y na „pekných" hodnotách (1·2·2,5·5 × 10^n), nie na surovom maxime
  const _mx=Math.max(...totals,1);
  const _st=(()=>{const raw=_mx/5,p=10**Math.floor(Math.log10(raw));return [1,2,2.5,5,10].map(x=>x*p).find(x=>x>=raw);})();
  const _nt=Math.max(1,Math.ceil(_mx/_st-1e-9)), maxM=_st*_nt;
  const light=document.body.classList.contains('light');
  const grid=light?'#d0d8e0':'#1c2733', mu=light?'#5a7a95':'#7a9ab5';
  const ctx=cv.getContext('2d');
  const W=cv.offsetWidth||500,H=220;
  cv.width=W*devicePixelRatio;cv.height=H*devicePixelRatio;cv.style.width=W+'px';cv.style.height=H+'px';
  ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);
  const pd={l:52,r:8,t:10,b:24};
  const cW=W-pd.l-pd.r,cH=H-pd.t-pd.b,slot=cW/win.length,bW=Math.max(4,Math.min(36,slot*.62));
  const bx=i=>pd.l+i*slot+(slot-bW)/2;
  const hasSel=anView!=='yearly';
  function draw(hov=-1){
    ctx.clearRect(0,0,W,H);
    ctx.strokeStyle=grid;ctx.lineWidth=.5;ctx.fillStyle=mu;ctx.font=`10px 'DM Mono',monospace`;ctx.textAlign='right';
    for(let i=0;i<=_nt;i++){const y=pd.t+cH-(cH*i/_nt);ctx.beginPath();ctx.moveTo(pd.l,y);ctx.lineTo(W-pd.r,y);ctx.stroke();ctx.fillText((_st*i).toLocaleString('sk-SK')+' €',pd.l-6,y+3);}
    const step=slot<30?2:1;
    win.forEach((w,i)=>{
      let y=pd.t+cH; const dim=hasSel&&!w.sel&&i!==hov;
      series.forEach(s=>{const v=data[s.id][w.key]||0;if(!v)return;const h=v/maxM*cH;y-=h;ctx.fillStyle=s.c+(dim?'73':(i===hov?'ff':'d9'));ctx.fillRect(bx(i),y,bW,h);});
      if(i%step===0||w.sel&&hasSel){ctx.fillStyle=w.sel&&hasSel?(light?'#1a2a38':'#cdd9e5'):mu;ctx.font=`${w.sel&&hasSel?'600 ':''}10px 'Inter',sans-serif`;ctx.textAlign='center';ctx.fillText(w.l,bx(i)+bW/2,H-6);}
    });
  }
  draw();
  if(leg) leg.innerHTML=series.map(s=>`<span><i style="background:${s.c}"></i>${esc(s.l)}</span>`).join('');
  makePinnable(cv,{
    tipEl:tip, redrawFn:i=>draw(i),
    hitFn:e=>{const r=cv.getBoundingClientRect();const mx=((e.clientX||e.touches?.[0]?.clientX||0)-r.left)/r.width*W;const i=Math.floor((mx-pd.l)/slot);return i>=0&&i<win.length&&totals[i]>0?i:-1;},
    tipFn:i=>{
      if(i<0||!totals[i]) return null;
      const w=win[i];let h=`<strong>${w.full}</strong><br>`;
      series.filter(s=>(data[s.id][w.key]||0)>0).sort((a,b)=>data[b.id][w.key]-data[a.id][w.key]).forEach(s=>{
        const v=data[s.id][w.key];h+=`<span style="color:${s.c}">■</span> ${esc(s.l)}: <span style="font-family:var(--M)">${fabs(v)}</span><br>`;
      });
      return h+`<strong>Spolu: <span style="font-family:var(--M)">${fabs(totals[i])}</span></strong>`;
    },
    positionFn:(e,r)=>({left:Math.max(4,Math.min((e.clientX||0)-r.left+12,W-200)),top:10}),
    borderColorFn:()=>'var(--acc)',
  });
}

// Malé násobky: každá kategória vlastný mini stĺpcový graf (vlastná mierka), zoradené podľa sumy.
function _renderAnSmall({win,by,tot}){
  const el=document.getElementById('an-sm'); if(!el) return;
  const sub=document.getElementById('an-sm-sub');
  if(sub) sub.textContent=anView==='yearly'?`${anYear} · každá vo vlastnej mierke`:'posledných 12 mesiacov · každá vo vlastnej mierke';
  const order=Object.keys(tot).sort((a,b)=>tot[b]-tot[a]);
  if(!order.length){ el.innerHTML='<div class="rank-empty">Žiadne výdavky v tomto období.</div>'; return; }
  const scope=anView==='yearly'?'yearly':'monthly';
  // priemer len cez mesiace, ktoré už nastali (rok do dneška nezriedi priemer budúcimi nulami)
  const now=new Date(), nowKey=mKey(now);
  const past=win.filter(w=>w.key<=nowKey&&(anView==='yearly'||!w.sel)); const nPast=Math.max(1,past.length);
  const avgTitle=anView==='yearly'?'priemer za uplynulé mesiace roka':'priemer predchádzajúcich 11 mesiacov';
  el.innerHTML=order.map(r=>{
    const ci=_anCatInfo(r), vals=win.map(w=>by[r][w.key]||0), mx=Math.max(...vals,0.01);
    const avg=past.reduce((s,w)=>s+(by[r][w.key]||0),0)/nPast;
    let head, foot;
    if(anView==='yearly'){ head=fabs(tot[r]); foot=`<span title="${avgTitle}">Ø ${fabs(avg)} / mes.</span>`; }
    else {
      const cur=vals[vals.length-1], d=avg>0?(cur-avg)/avg*100:0;
      head=cur>0.005?fabs(cur):'—';
      // nad 3× priemer je percento len šum (+1180 %) — ukáž násobok
      const dTxt=d>200?`${(cur/avg).toFixed(cur/avg<10?1:0).replace('.',',')}× Ø`:`${d>0?'+':''}${d.toFixed(0)} %`;
      foot=`<span title="${avgTitle}">Ø ${fabs(avg)}</span>`+(avg>0&&cur>0?`<span class="${d>15?'sm-up':d<-15?'sm-dn':''}">${dTxt}</span>`:'');
    }
    const bars=win.map((w,i)=>`<i class="${w.sel&&anView!=='yearly'?'on':''}" style="height:${Math.max(vals[i]>0?4:0,vals[i]/mx*100).toFixed(1)}%" title="${w.full}: ${fabs(vals[i])}"></i>`).join('');
    return `<div class="sm" style="--cc:${ci.c}" onclick="drillCat('${escA(r)}','${scope}')">
      <div class="sm-hd"><span class="rank-n"><span class="rank-dot" style="background:${ci.c}"></span><span>${esc(ci.l)}</span></span><span class="sm-v">${head}</span></div>
      <div class="sm-bars${anView==='yearly'?' all':''}">${bars}</div>
      <div class="sm-f">${foot}</div>
    </div>`;
  }).join('');
}

function renderCashflow(){
  const cv=document.getElementById('an-cashflow');if(!cv)return;
  const tip=document.getElementById('an-cashflow-tip');

  // Populate year filter
  const allYears=[...new Set(TX.filter(t=>t.date).map(t=>eDate(t).getFullYear()))].sort();
  const cfYearEl=document.getElementById('cf-year');
  const cfMonEl=document.getElementById('cf-mon');
  if(cfYearEl&&!cfYearEl.options.length){
    cfYearEl.innerHTML='<option value="">Všetky roky</option>'+allYears.map(y=>`<option value="${y}">${y}</option>`).join('');
  }
  const _ts=_anTrendSel(); // v175: obdobie Analýzy
  const selYear=_ts.year, selMon=_ts.mon;

  // Filter TX
  let txFiltered=anTx({}).filter(t=>t.date); // v153: bez presunov medzi účtami, korekcií a splátok KK; scope účtu
  if(selYear) txFiltered=txFiltered.filter(t=>eDate(t).getFullYear()===+selYear);
  if(_ts.range) txFiltered=txFiltered.filter(t=>_inRng(t,_ts.range));

  // Build data buckets — daily if single month selected, monthly otherwise
  let buckets, bucketLabel, bucketKey;
  if(selYear&&selMon!==null){
    const daysInMonth=new Date(+selYear,selMon+1,0).getDate();
    buckets=[];
    for(let d=1;d<=daysInMonth;d++){
      const day=String(d).padStart(2,'0');
      const key=`${selYear}-${String(selMon+1).padStart(2,'0')}-${day}`;
      const dayTx=txFiltered.filter(t=>eDate(t).getMonth()===selMon&&eDate(t).getDate()===d);
      const inc=dayTx.filter(t=>t.amount>0).reduce((s,t)=>s+txMyAmount(t),0);
      // v165: výdavok = spotreba; odložené sa sleduje zvlášť a nezráža mieru úspor
      const pp=sumSpendParts(dayTx.filter(t=>t.amount<0));
      const exp=pp.spend;
      buckets.push({m:key,label:`${d}.`,inc,exp,saved:inc-exp,odl:pp.saved});
    }
  } else {
    const monthKeys=[...new Set(txFiltered.map(t=>mKey(eDate(t))))].sort();
    buckets=monthKeys.map(m=>{
      const mTx=txFiltered.filter(t=>mKey(eDate(t))===m);
      const inc=mTx.filter(t=>t.amount>0).reduce((s,t)=>s+txMyAmount(t),0);
      const pp=sumSpendParts(mTx.filter(t=>t.amount<0));
      const exp=pp.spend;
      return{m,label:m.slice(5),inc,exp,saved:inc-exp,odl:pp.saved};
    });
  }
  if(buckets.length<2)return;

  const prevMap={};
  buckets.forEach((d,i)=>{if(i>0)prevMap[d.m]=buckets[i-1];});
  const allVals=buckets.flatMap(d=>[d.inc,d.exp]).filter(v=>v>0).sort((a,b)=>a-b);
  const p95=allVals[Math.floor(allVals.length*0.95)]||1;
  const maxV=Math.max(p95*1.3,1);

  const ctx=cv.getContext('2d');
  const W=cv.offsetWidth||700,H=220;
  cv.width=W*devicePixelRatio;cv.height=H*devicePixelRatio;cv.style.width=W+'px';cv.style.height=H+'px';
  ctx.scale(devicePixelRatio,devicePixelRatio);
  const pd={l:56,r:14,t:14,b:28};
  const cW=W-pd.l-pd.r,cH=H-pd.t-pd.b;
  const xOf=i=>pd.l+(i/(buckets.length-1||1))*cW;
  const yOf=v=>pd.t+cH-Math.min(v/maxV,1)*cH;
  const isLight=()=>document.body.classList.contains('light');
  const step=Math.max(1,Math.ceil(buckets.length/Math.max(1,Math.floor(cW/38))));

  function drawCF(hovIdx=-1){
    ctx.clearRect(0,0,W,H);
    // Grid
    ctx.lineWidth=.5;
    for(let i=0;i<=5;i++){
      const y=pd.t+cH-(cH*i/5);
      ctx.strokeStyle=isLight()?'#d0d8e0':'#1c2733';
      ctx.beginPath();ctx.moveTo(pd.l,y);ctx.lineTo(W-pd.r,y);ctx.stroke();
      ctx.fillStyle=isLight()?'#5a7a95':'#7a9ab5';ctx.font=`9px 'DM Mono',monospace`;ctx.textAlign='right';
      ctx.fillText((maxV*i/5).toFixed(0)+'€',pd.l-4,y+3);
    }
    // X labels
    buckets.forEach((d,i)=>{if(i%step===0){ctx.fillStyle=isLight()?'#5a7a95':'#7a9ab5';ctx.font=`8px 'DM Mono',monospace`;ctx.textAlign='center';ctx.fillText(d.label||d.m.slice(5),xOf(i),H-4);}});
    // Savings dashed line
    ctx.beginPath();ctx.strokeStyle='#c8f060';ctx.lineWidth=1.5;ctx.lineJoin='round';ctx.setLineDash([4,3]);
    buckets.forEach((d,i)=>{const sy=yOf(Math.max(0,d.saved));i===0?ctx.moveTo(xOf(i),sy):ctx.lineTo(xOf(i),sy);});
    ctx.stroke();ctx.setLineDash([]);
    // Income line
    ctx.beginPath();ctx.strokeStyle='#5bc17c';ctx.lineWidth=2.5;ctx.lineJoin='round';
    buckets.forEach((d,i)=>i===0?ctx.moveTo(xOf(i),yOf(d.inc)):ctx.lineTo(xOf(i),yOf(d.inc)));
    ctx.stroke();
    // Expense line
    ctx.beginPath();ctx.strokeStyle='#e05c5c';ctx.lineWidth=2.5;ctx.lineJoin='round';
    buckets.forEach((d,i)=>i===0?ctx.moveTo(xOf(i),yOf(d.exp)):ctx.lineTo(xOf(i),yOf(d.exp)));
    ctx.stroke();
    // Hover crosshair + dots
    if(hovIdx>=0){
      const x=xOf(hovIdx);
      ctx.save();ctx.strokeStyle='rgba(200,240,96,.2)';ctx.lineWidth=1;ctx.setLineDash([3,3]);
      ctx.beginPath();ctx.moveTo(x,pd.t);ctx.lineTo(x,pd.t+cH);ctx.stroke();ctx.setLineDash([]);ctx.restore();
      const d=buckets[hovIdx];
      [[d.inc,'#5bc17c'],[d.exp,'#e05c5c'],[Math.max(0,d.saved),'#c8f060']].forEach(([v,col])=>{
        ctx.beginPath();ctx.arc(x,yOf(v),5,0,Math.PI*2);ctx.fillStyle=col;ctx.fill();
        ctx.strokeStyle=isLight()?'rgba(255,255,255,0.8)':'rgba(13,17,23,0.8)';ctx.lineWidth=1.5;ctx.stroke();
      });
    }
  }

  drawCF();
  makePinnable(cv, {
    tipEl: tip,
    redrawFn: idx => drawCF(idx),
    hitFn: e => {
      const rect=cv.getBoundingClientRect();
      const mx=((e.clientX||e.touches?.[0]?.clientX||0)-rect.left)/rect.width*W;
      return Math.min(buckets.length-1,Math.max(0,Math.round((mx-pd.l)/cW*(buckets.length-1))));
    },
    tipFn: idx => {
      const d=buckets[idx],prev=prevMap[d.m];
      const pct=(v,p)=>p?` (${v>=p?'+':''}${((v-p)/p*100).toFixed(0)}%)`:' (—)';
      const rate=d.inc>0?(d.saved/d.inc*100).toFixed(1)+'%':'—';
      const diff=d.inc-d.exp;
      return `<strong>${d.label||d.m}</strong><br>`+
        `<span style="color:#5bc17c">↑ Príjmy: ${fabs(d.inc)}${pct(d.inc,prev?.inc)}</span><br>`+
        `<span style="color:#e05c5c">↓ Spotreba: ${fabs(d.exp)}${pct(d.exp,prev?.exp)}</span><br>`+
        (d.odl>0.005?`<span style="color:var(--pur)">⤓ Odložené: ${fabs(d.odl)}</span><br>`:'')+
        `<span style="color:${diff>=0?'#c8f060':'var(--red)'}">✦ Rozdiel: ${diff>=0?'+':''}${fe(diff)}</span><br>`+
        `<span style="color:#c8f060">📊 Savings rate: ${rate}</span>`;
    },
    positionFn: (e,rect) => ({ left: Math.min((e.clientX||0)-rect.left+14,W-190), top: pd.t+4 }),
    borderColorFn: ()=>'#c8f060',
  });
}
function renderCashflow_draw(){} // legacy stub

function lightenCheck(hex){
  if(!hex||hex.length<7)return'#eee';
  const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  return(0.299*r+0.587*g+0.114*b)>140?'#111':'#eee';
}

