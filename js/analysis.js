// ==================== ANALYSIS / PIVOT ====================

function setAnView(v, btn){
  anView=v;
  if(v==='yearly'&&_periodPreset==='month') _periodPreset='year';   // v175: obdobie sleduje pivot
  if(v==='monthly'&&_periodPreset==='year') _periodPreset='month';
  renderAnPeriodBar();
  document.querySelectorAll('.an-tab').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  const exclRow=document.getElementById('an-excl-row'); if(exclRow) exclRow.style.display = v==='tags' ? 'none' : '';
  const tagRep=document.getElementById('an-tag-report');
  const periodEl=document.getElementById('an-period');
  const sankeyEl=document.getElementById('an-sankey');
  const pivotCs=document.getElementById('an-pivot-card');
  const trendsEl=document.getElementById('an-trends'); if(trendsEl) trendsEl.style.display='none';
  const chartsEl=document.getElementById('an-charts');
  const drillEl=document.getElementById('an-drill');
  if(tagRep) tagRep.style.display='none';
  if(periodEl) periodEl.style.display='none';
  if(sankeyEl) sankeyEl.style.display='none';
  if(v==='tags'){
    if(pivotCs) pivotCs.style.display='none';
    if(chartsEl) chartsEl.style.display='none';
    if(drillEl) drillEl.style.display='none';
    renderTagReport();
  } else if(v==='period'){
    if(pivotCs) pivotCs.style.display='none';
    if(chartsEl) chartsEl.style.display='none';
    if(drillEl) drillEl.style.display='none';
    if(periodEl) periodEl.style.display='';
    renderPeriodReport();
  } else if(v==='trends'){
    if(pivotCs) pivotCs.style.display='none';
    if(chartsEl) chartsEl.style.display='none';
    if(drillEl) drillEl.style.display='none';
    if(trendsEl) trendsEl.style.display='';
    renderTrends();
  } else if(v==='sankey'){
    if(pivotCs) pivotCs.style.display='none';
    if(chartsEl) chartsEl.style.display='none';
    if(drillEl) drillEl.style.display='none';
    if(sankeyEl) sankeyEl.style.display='';
    renderSankey();
  } else {
    if(pivotCs) pivotCs.style.display='';
    if(chartsEl) chartsEl.style.display='';
    renderPivot();
  }
}

// ──────────── VŠETKY KATEGÓRIE ZA OBDOBIE ────────────
// v175: JEDNO obdobie pre celú Analýzu. 'month' / 'year' = mesiac / rok pivotu (anYear, anMonth) —
// pivot aj ostatné záložky zdieľajú ten istý stav. Ostatné predvoľby sú rozsahy ku dnešku.
let _periodPreset='month', _periodFrom='', _periodTo='';
const AN_PRESETS=[['thismonth','Tento mesiac'],['lastmonth','Minulý mesiac'],['3m','3 mes.'],['12m','12 mes.'],
  ['thisyear','Tento rok'],['lastyear','Minulý rok'],['all','Všetko'],['custom','Vlastné…']];
let _periodOpenCats=new Set(); // rozkliknuté kategórie v Za obdobie
function _inRng(t,r){ const d=eDate(t); return !!d&&d>=r.from&&d<=r.to; }
function _pdDate(d){ return d?String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+d.getFullYear():''; }
function _periodRange(){
  const now=new Date(); let from, to=new Date(now.getFullYear(),now.getMonth(),now.getDate(),23,59,59);
  if(_periodPreset==='month'){ from=new Date(anYear,anMonth,1); to=new Date(anYear,anMonth+1,0,23,59,59); }
  else if(_periodPreset==='year'){ from=new Date(anYear,0,1); to=new Date(anYear,11,31,23,59,59); }
  else if(_periodPreset==='3m'){ from=new Date(now.getFullYear(),now.getMonth()-3,now.getDate()); }
  else if(_periodPreset==='12m'){ from=new Date(now.getFullYear()-1,now.getMonth(),now.getDate()); }
  else if(_periodPreset==='all'){ let e=null; anTx({}).forEach(t=>{const d=eDate(t); if(d&&(!e||d<e))e=d;}); from=e||new Date(now.getFullYear(),0,1); }
  else if(_periodPreset==='custom'){ from=_periodFrom?new Date(_periodFrom):new Date(now.getFullYear(),0,1); if(_periodTo)to=new Date(_periodTo+'T23:59:59'); }
  else { from=new Date(now.getFullYear(),0,1); } // thisyear
  return {from, to};
}
function _periodCatData(from, to){
  const txns=anTx({}).filter(t=>{ const d=eDate(t); return d && d>=from && d<=to; });
  let income=0, expense=0, saved=0; const catMap={};
  txns.forEach(t=>{ const amt=t.amount||0;
    const my=txMyAmount(t); // B10: môj podiel (shared)
    if(amt>0){ income+=my; }
    else { const sp=txSpendParts(t); expense+=sp.spend; saved+=sp.saved; // v174: odložené nie je spotreba
      getTxCatAmounts(t).forEach(p=>{ const v=Math.abs(p.amount||0); if(v>0&&!isNotSpendCat(p.category)){ (catMap[p.category]=catMap[p.category]||{sum:0,cnt:0}); catMap[p.category].sum+=v; catMap[p.category].cnt++; } }); }
  });
  const cats=Object.entries(catMap).map(([id,o])=>({id, sum:o.sum, cnt:o.cnt})).sort((a,b)=>b.sum-a.sum);
  const months=Math.max(1,(to.getFullYear()-from.getFullYear())*12+(to.getMonth()-from.getMonth())+1);
  const days=Math.max(1,Math.round((to-from)/86400000)+1);
  const avgMonths=days/30.44; // Ø podľa reálnej dĺžky obdobia, nie počtu dotknutých kalendárnych mesiacov
  return { income, expense, saved, net:income-expense-saved, cats, months, avgMonths, count:txns.length };
}
function _periodRerender(){
  renderAnPeriodBar();
  if(anView==='sankey') renderSankey();
  else if(anView==='period') renderPeriodReport();
  else if(anView==='tags') renderTagReport();
  else if(anView==='trends') renderTrends();
  else renderPivot();
}
// Čip → stav. Tento/Minulý mesiac a rok len nastavia anYear/anMonth (zdieľané s pivotom).
function _setPeriodPreset(p){
  const now=new Date();
  if(p==='thismonth'||p==='lastmonth'){ const d=new Date(now.getFullYear(),now.getMonth()-(p==='lastmonth'?1:0),1); anYear=d.getFullYear(); anMonth=d.getMonth(); _periodPreset='month'; }
  else if(p==='thisyear'||p==='lastyear'){ anYear=now.getFullYear()-(p==='lastyear'?1:0); _periodPreset='year'; }
  else _periodPreset=p;
  _periodRerender();
}
function _periodStep(dir){
  if(_periodPreset==='month'){ anMonth+=dir; if(anMonth<0){anMonth=11;anYear--;} if(anMonth>11){anMonth=0;anYear++;} }
  else if(_periodPreset==='year') anYear+=dir;
  _periodRerender();
}
// Ktorý čip svieti: mesiac/rok len ak je to tento/minulý, inak žiadny (vidno ‹ názov ›).
function _periodChipKey(){
  const now=new Date();
  if(_periodPreset==='month'){
    const d=new Date(now.getFullYear(),now.getMonth()-1,1);
    if(anYear===now.getFullYear()&&anMonth===now.getMonth()) return 'thismonth';
    if(anYear===d.getFullYear()&&anMonth===d.getMonth()) return 'lastmonth';
    return '';
  }
  if(_periodPreset==='year') return anYear===now.getFullYear()?'thisyear':anYear===now.getFullYear()-1?'lastyear':'';
  return _periodPreset;
}
function _periodLabel(rng){
  if(_periodPreset==='month') return MO_NAMES[anMonth]+' '+anYear;
  if(_periodPreset==='year') return String(anYear);
  return _pdDate(rng.from)+' – '+_pdDate(rng.to);
}
function renderAnPeriodBar(){
  const el=document.getElementById('an-per-bar'); if(!el) return;
  const show=anView!=='monthly'&&anView!=='yearly';
  el.style.display=show?'':'none'; if(!show) return;
  const k=_periodChipKey(), rng=_periodRange(), step=_periodPreset==='month'||_periodPreset==='year';
  let h='<span class="filter-chips">'+AN_PRESETS.map(([p,l])=>`<button class="chip${k===p?' sel':''}" onclick="_setPeriodPreset('${p}')">${l}</button>`).join('')+'</span>';
  if(_periodPreset==='custom') h+=`<span class="per-custom"><input type="date" value="${escA(_periodFrom)}" onchange="_periodFrom=this.value;_periodRerender()"><span class="filter-lbl">→</span><input type="date" value="${escA(_periodTo)}" onchange="_periodTo=this.value;_periodRerender()"></span>`;
  h+='<span class="per-nav">'+(step?'<button class="cy-arr" onclick="_periodStep(-1)" title="Predchádzajúce">‹</button>':'')
    +`<span class="per-lbl">${_periodLabel(rng)}</span>`
    +(step?'<button class="cy-arr" onclick="_periodStep(1)" title="Nasledujúce">›</button>':'')+'</span>';
  el.innerHTML=h;
}
// Trendy (Cashflow, Miera úspor) — výber z obdobia Analýzy namiesto vlastných selectov.
function _anTrendSel(){
  if(_periodPreset==='month') return {year:String(anYear), mon:anMonth, range:null};
  if(_periodPreset==='year')  return {year:String(anYear), mon:null, range:null};
  if(_periodPreset==='all')   return {year:'', mon:null, range:null};
  return {year:'', mon:null, range:_periodRange()};
}
function _periodToggleCat(id){ if(_periodOpenCats.has(id))_periodOpenCats.delete(id); else _periodOpenCats.add(id); renderPeriodReport(); }
// Transakcie kategórie v rozsahu — môj podiel (splity aj shared cez getTxCatAmounts)
function _periodCatTxList(catId, from, to){
  const rows=[];
  anTx({}).forEach(t=>{ const d=eDate(t); if(!d||d<from||d>to||(t.amount||0)>=0) return;
    const share=Math.abs(getTxCatAmounts(t).filter(p=>String(p.category)===String(catId)).reduce((s,p)=>s+p.amount,0));
    if(share>0.005) rows.push({t, d, share});
  });
  rows.sort((a,b)=>b.d-a.d);
  const MAXR=40; const shown=rows.slice(0,MAXR);
  let h='<div style="margin:7px 0 4px 18px;border-left:2px solid var(--bd);padding-left:10px">';
  h+=shown.map(r=>{ const gross=Math.abs(r.t.amount||0); const note=(gross-r.share)>0.005?` <span style="color:var(--mu);font-size:9px">z ${fabs(gross)}</span>`:'';
    return `<div style="display:flex;gap:8px;align-items:baseline;padding:3px 0;font-size:11px;border-bottom:1px solid rgba(139,148,158,.07)">
      <span style="color:var(--mu);width:52px;flex-shrink:0;font-family:var(--M);font-size:10px">${_pdDate(r.d).slice(0,6)}</span>
      <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(eMerchant(r.t))}</span>
      <span style="font-family:var(--M);flex-shrink:0">${fabs(r.share)}${note}</span>
    </div>`; }).join('');
  if(rows.length>MAXR) h+=`<div style="font-size:10px;color:var(--mu);padding:5px 0">… a ${rows.length-MAXR} ďalších</div>`;
  h+='</div>';
  return h;
}
function renderPeriodReport(){
  const host=document.getElementById('an-period'); if(!host)return;
  const rng=_periodRange(); const d=_periodCatData(rng.from,rng.to);
  const total=d.cats.reduce((s,c)=>s+c.sum,0)||1;
  let html='';
  html+=`<div style="font-size:11px;color:var(--mu);margin-bottom:14px">${d.count} transakcií · ${d.months} ${d.months===1?'mesiac':(d.months<5?'mesiace':'mesiacov')}</div>`;
  const card=(l,v,clr)=>`<div style="flex:1;min-width:108px;padding:10px;background:var(--s2);border-radius:8px;text-align:center"><div style="font-size:9px;color:var(--mu);text-transform:uppercase">${l}</div><div style="font-size:15px;font-weight:700;font-family:var(--M)${clr?';color:'+clr:''}">${v}</div></div>`;
  html+='<div style="display:flex;gap:10px;margin-bottom:18px;flex-wrap:wrap">'+card('Príjmy',fabs(d.income),'var(--grn)')+card('Spotreba',fabs(d.expense),'var(--red)')+(d.saved>0.005?card('Odložené',fabs(d.saved),'var(--mu)'):'')+card('Rozdiel',(d.net>=0?'+':'−')+fabs(d.net),d.net>=0?'var(--grn)':'var(--red)')+card('Ø výdavky / mes.',fabs(d.expense/d.avgMonths))+'</div>';
  if(d.cats.length){
    const maxSum=d.cats[0].sum;
    html+='<div style="display:flex;flex-direction:column;gap:9px">'+d.cats.map((c,i)=>{const clr=_rpCatColor(c.id,i);const pct=c.sum/total*100;const open=_periodOpenCats.has(String(c.id));
      let row=`<div><div onclick="_periodToggleCat('${escA(String(c.id))}')" style="cursor:pointer;display:flex;justify-content:space-between;align-items:baseline;margin-bottom:3px"><span style="font-size:12px"><span style="color:var(--mu);font-size:9px;margin-right:4px">${open?'▾':'▸'}</span><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${clr};margin-right:6px"></span>${esc(_rpCatName(c.id))} <span style="font-size:10px;color:var(--mu)">${c.cnt}×</span></span><span style="font-size:12px;font-family:var(--M)"><b>${fabs(c.sum)}</b> <span style="color:var(--mu);font-size:10px">${pct.toFixed(1)}%</span></span></div><div style="height:7px;background:var(--s1);border-radius:4px;overflow:hidden"><div style="height:100%;width:${(c.sum/maxSum*100).toFixed(1)}%;background:${clr};border-radius:4px"></div></div>`;
      if(open) row+=_periodCatTxList(c.id, rng.from, rng.to);
      return row+'</div>';}).join('')+'</div>';
  } else { html+='<div style="text-align:center;color:var(--mu);font-size:12px;padding:30px">Žiadne výdavky v tomto období.</div>'; }
  host.innerHTML=html;
}

// ──────────── SANKEY: TOK PEŇAZÍ ────────────
function _sankeyData(from,to){
  const txns=anTx({}).filter(t=>{const d=eDate(t);return d&&d>=from&&d<=to;});
  const incMap={}, expMap={};
  txns.forEach(t=>{ const amt=t.amount||0;
    if(amt>0){ getTxCatAmounts(t).forEach(p=>{ const v=p.amount||0; if(v>0)incMap[p.category]=(incMap[p.category]||0)+v; }); }
    else { getTxCatAmounts(t).forEach(p=>{ const v=Math.abs(p.amount||0); if(v>0)expMap[p.category]=(expMap[p.category]||0)+v; }); }
  });
  const inc=Object.entries(incMap).map(([id,v])=>({id,v})).sort((a,b)=>b.v-a.v);
  const exp=Object.entries(expMap).map(([id,v])=>({id,v})).sort((a,b)=>b.v-a.v);
  return {inc, exp, income:inc.reduce((s,c)=>s+c.v,0), expense:exp.reduce((s,c)=>s+c.v,0)};
}
function _sankCap(arr,n){ if(arr.length<=n)return arr.map((c,i)=>({...c,_i:i})); const top=arr.slice(0,n).map((c,i)=>({...c,_i:i})); const rest=arr.slice(n).reduce((s,c)=>s+c.v,0); if(rest>0)top.push({id:'__rest',v:rest,label:'Ostatné',_i:-1}); return top; }
function _sankRibbon(x1,y1t,y1b,x2,y2t,y2b){ const xm=(x1+x2)/2; return `M${x1},${y1t} C${xm},${y1t} ${xm},${y2t} ${x2},${y2t} L${x2},${y2b} C${xm},${y2b} ${xm},${y1b} ${x1},${y1b} Z`; }
function _sankeySVG(d){
  const VW=900, NW=15, GAP=7, leftX=134, rightX=VW-134-NW, midX=Math.round((leftX+NW+rightX)/2-NW/2);
  let inflows=_sankCap(d.inc,9).map(c=>({label:c.label||_rpCatName(c.id), v:c.v, color:c.id==='__rest'?'#8a929c':_rpCatColor(c.id,c._i)}));
  let outflows=_sankCap(d.exp,9).map(c=>({label:c.label||_rpCatName(c.id), v:c.v, color:c.id==='__rest'?'#8a929c':_rpCatColor(c.id,c._i)}));
  const income=d.income, expense=d.expense;
  if(income>expense+0.01) outflows.push({label:'Úspory', v:income-expense, color:'#4bb1a8'});
  else if(expense>income+0.01) inflows.push({label:'Z rezerv', v:expense-income, color:'#c7863f'});
  const mid=Math.max(income,expense)||1, FLOW_H=440, scale=FLOW_H/mid;
  const leftH=inflows.reduce((s,n)=>s+n.v*scale,0)+(inflows.length-1)*GAP;
  const rightH=outflows.reduce((s,n)=>s+n.v*scale,0)+(outflows.length-1)*GAP;
  const midH=mid*scale, H=Math.round(Math.max(leftH,rightH,midH)+26);
  const TOP=34; // vyhradený pás hore pre label — nekoliduje so stužkami
  let ly=(H-leftH)/2+TOP; inflows.forEach(n=>{ n.h=n.v*scale; n.y=ly; ly+=n.h+GAP; });
  let ry=(H-rightH)/2+TOP; outflows.forEach(n=>{ n.h=n.v*scale; n.y=ry; ry+=n.h+GAP; });
  const midY=(H-midH)/2+TOP;
  let ribbons='', nodes='', labels='';
  nodes+=`<rect x="${midX}" y="${midY}" width="${NW}" height="${midH}" rx="2" fill="#5ea8d8"/>`;
  labels+=`<text x="${midX+NW/2}" y="15" text-anchor="middle" font-size="12" font-weight="700" fill="var(--txt)">Rozpočet</text>`;
  labels+=`<text x="${midX+NW/2}" y="29" text-anchor="middle" font-size="10" fill="var(--mu)">${fabs(mid)}</text>`;
  let inOff=midY;
  inflows.forEach(n=>{
    nodes+=`<rect x="${leftX}" y="${n.y}" width="${NW}" height="${Math.max(1,n.h)}" rx="2" fill="${n.color}"/>`;
    ribbons+=`<path d="${_sankRibbon(leftX+NW,n.y,n.y+n.h,midX,inOff,inOff+n.h)}" fill="${n.color}" opacity="0.4"/>`;
    labels+=`<text x="${leftX-6}" y="${n.y+n.h/2+3.5}" text-anchor="end" font-size="11" fill="var(--txt)">${esc(n.label)} <tspan fill="var(--mu)">${fabs(n.v)}</tspan></text>`;
    inOff+=n.h;
  });
  let outOff=midY;
  outflows.forEach(n=>{
    nodes+=`<rect x="${rightX}" y="${n.y}" width="${NW}" height="${Math.max(1,n.h)}" rx="2" fill="${n.color}"/>`;
    ribbons+=`<path d="${_sankRibbon(midX+NW,outOff,outOff+n.h,rightX,n.y,n.y+n.h)}" fill="${n.color}" opacity="0.4"/>`;
    labels+=`<text x="${rightX+NW+6}" y="${n.y+n.h/2+3.5}" text-anchor="start" font-size="11" fill="var(--txt)">${esc(n.label)} <tspan fill="var(--mu)">${fabs(n.v)}</tspan></text>`;
    outOff+=n.h;
  });
  return `<svg viewBox="0 0 ${VW} ${H+TOP}" style="width:100%;height:auto;min-width:660px" xmlns="http://www.w3.org/2000/svg">${ribbons}${nodes}${labels}</svg>`;
}
function renderSankey(){
  const host=document.getElementById('an-sankey'); if(!host)return;
  const rng=_periodRange(); const d=_sankeyData(rng.from,rng.to);
  let html='';
  if(!d.income && !d.expense){ host.innerHTML=html+'<div style="text-align:center;color:var(--mu);font-size:12px;padding:30px">Žiadne dáta v tomto období.</div>'; return; }
  html+='<div style="overflow-x:auto;padding:4px 0">'+_sankeySVG(d)+'</div>';
  html+='<div style="font-size:10px;color:var(--mu);margin-top:10px;line-height:1.5">Tok peňazí: príjmy (vľavo) → rozpočet → výdavky podľa kategórií (vpravo). '+(d.income>d.expense?'„Úspory" = koľko ostalo.':(d.expense>d.income?'„Z rezerv" = výdavky nad rámec príjmov obdobia.':''))+'</div>';
  host.innerHTML=html;
}

