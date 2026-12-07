// ═══════════════════════════════════════════════════════════════
//  MULTI-TAG COMPARISON HELPERS
// ═══════════════════════════════════════════════════════════════

function saveIbanNameFromDet(){
  const tx=TX.find(t=>t.id===detId); if(!tx?.iban) return;
  const name=(document.getElementById('md-iban-name').value||'').trim();
  if(name) ibanNames[tx.iban]=name; else delete ibanNames[tx.iban];
  Store.set('ibanNames',ibanNames);
  // Refresh title in detail modal
  const titleEl=document.getElementById('md-t');
  if(titleEl) titleEl.textContent=`${tx.merchantOverride||name||tx.merchant||'Transakcia'} · ${fd(tx.dateOverride||tx.date)}`;
  // Live-update merchant names in TX list and open drill-down (same IBAN)
  document.querySelectorAll('#tx-bd tr[data-txid]').forEach(row=>{
    const rt=TX.find(t=>t.id===row.dataset.txid);
    if(rt?.iban===tx.iban&&!rt.merchantOverride){
      const nm=row.querySelector('.tm-name');
      if(nm) nm.textContent=name||(rt.merchant||'—');
    }
  });
  document.querySelectorAll('#an-drill-body td.tm .tm-name').forEach(nm=>{
    const txId=nm.closest('tr')?.onclick?.toString().match(/'([^']+)'/)?.[1];
    const rt=TX.find(t=>t.id===txId);
    if(rt?.iban===tx.iban&&!rt.merchantOverride) nm.textContent=name||(rt.merchant||'—');
  });
}

function _tagChip(t,allTags,freq){
  const sel=_activeTagTags; const active=sel.has(t); const multi=sel.size>1;
  const col=_tagColor(t,allTags);
  const st=active?`border-color:${col};background:${col}22;color:${col}`:'';
  const tog = (!active)
    ? `<button class="tgs-tog" onclick="event.stopPropagation();_tagReportToggle('${escA(t)}')" title="Pridať k porovnaniu">+</button>`
    : (multi ? `<button class="tgs-tog" onclick="event.stopPropagation();_tagReportToggle('${escA(t)}')" title="Odobrať z porovnania">×</button>` : '');
  const cnt=freq[t]?`<span class="tgs-cnt-badge">${freq[t]}</span>`:'';
  return`<span class="tgs-chip${active?' on':''}" style="${st}" onclick="_tagReportOnly('${escA(t)}')" title="Zobraziť len tento tag">\
    <span class="tgs-name">🏷 ${esc(t)}</span>${cnt}${tog}\
  </span>`;
}
function _tagChipsAndMore(allTags){
  const sel=_activeTagTags;
  const freq={}; TX.forEach(t=>(t.tags||[]).forEach(tg=>{freq[tg]=(freq[tg]||0)+1;}));
  const q=(_tagSearch||'').toLowerCase().trim();
  let pool=allTags.slice().sort((a,b)=>(freq[b]||0)-(freq[a]||0)||a.localeCompare(b,'sk'));
  if(q) pool=pool.filter(t=>t.toLowerCase().includes(q));
  const TOPN=12;
  const showAll=_tagSelExpanded||!!q;
  let visible=showAll?pool:pool.slice(0,TOPN);
  if(!showAll){ [...sel].forEach(t=>{ if(!visible.includes(t)&&allTags.includes(t)) visible.push(t); }); }
  const hidden=Math.max(0,pool.length-visible.length);
  const chips=visible.length?visible.map(t=>_tagChip(t,allTags,freq)).join('')
    :'<span style="color:var(--mu);font-size:11px;padding:5px 2px">Žiadny tag nezodpovedá hľadaniu.</span>';
  let more='';
  if(!showAll&&hidden>0) more=`<button class="tgs-more" onclick="_tagSelExpanded=true;_refreshTagChips()">+ ${hidden} ${_plSk(hidden,'ďalší','ďalšie','ďalších')}</button>`;
  else if(showAll&&!q&&pool.length>TOPN) more=`<button class="tgs-more" onclick="_tagSelExpanded=false;_refreshTagChips()">− zobraziť menej</button>`;
  return `<div class="tgs-chips">${chips}</div>${more}`;
}
function _refreshTagChips(){
  const area=document.getElementById('tgs-chips-area');
  if(area){ area.innerHTML=_tagChipsAndMore([...getAllTags()].sort()); }
}
function _tagSearchInput(v){ _tagSearch=v; _refreshTagChips(); }
function _buildTagSelector(allTags){
  const sel=_activeTagTags; const multi=sel.size>1;
  const many=allTags.length>12;
  return`<div class="tgs-wrap">
    <div class="tgs-hd"><span>${multi?`Porovnávam ${sel.size} ${_plSk(sel.size,'tag','tagy','tagov')} — klik na tag = zobraz len jeho`:'Klik na tag = zobraz ho &nbsp;·&nbsp; <strong>+</strong> = pridať k porovnaniu'}</span>\
      ${multi?`<button class="tgs-clear" onclick="_tagReportClear()">× zrušiť porovnanie</button>`:''}</div>
    ${many?`<div class="tgs-search"><input id="tgs-search-input" type="text" value="${esc(_tagSearch||'')}" oninput="_tagSearchInput(this.value)" placeholder="🔍 hľadať tag…" autocomplete="off"></div>`:''}
    <div id="tgs-chips-area">${_tagChipsAndMore(allTags)}</div>
  </div>`;
}
function _tagReportOnly(t){ _activeTagTags=new Set([t]); _expandedTagCats=new Set(); _expandedTagIncCats=new Set(); renderTagReport(); }
function _tagReportToggle(t){
  if(_activeTagTags.has(t)){ if(_activeTagTags.size>1) _activeTagTags.delete(t); }
  else _activeTagTags.add(t);
  _expandedTagCats=new Set(); _expandedTagIncCats=new Set(); renderTagReport();
}
function _tagReportClear(){ const first=[..._activeTagTags][0]; _activeTagTags=new Set(first?[first]:[]); _expandedTagCats=new Set(); _expandedTagIncCats=new Set(); renderTagReport(); }

function _toggleTagReportTag(t){
  if(_activeTagTags.has(t)&&_activeTagTags.size>1) _activeTagTags.delete(t);
  else _activeTagTags.add(t);
  _expandedTagCats=new Set();
  _expandedTagIncCats=new Set();
  renderTagReport();
}

function _renderTagReportMulti(tags,allTags,CAT,wrap,selectorHtml){
  const _pr=_periodRange(); // v175: obdobie Analýzy
  const tagData=tags.map(tag=>{
    const txs=TX.filter(t=>(t.tags||[]).includes(tag)&&_inRng(t,_pr)&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t))
      .sort((a,b)=>(eDate(a)||a.date)-(eDate(b)||b.date));
    const _sp=sumSpendParts(txs.filter(t=>t.amount<0)); const spent=_sp.spend, saved=_sp.saved; // v174: sporenie/investície nie sú spotreba
    const income=txs.filter(t=>t.amount>0).reduce((s,t)=>s+txMyAmount(t),0);
    const dates=txs.map(t=>eDate(t)||t.date).filter(Boolean).sort((a,b)=>a-b);
    const firstD=dates[0],lastD=dates[dates.length-1];
    const catBreak={};
    txs.filter(t=>t.amount<0).forEach(t=>{getTxCatAmounts(t).forEach(({category,amount})=>{
      if(amount<0&&!isNotSpendCat(category)){const cid=category||'__none';catBreak[cid]=(catBreak[cid]||0)+Math.abs(amount);}
    });});
    return{tag,txs,spent,income,firstD,lastD,catBreak};
  });

  // Union time range & granularity
  const allDs=tagData.flatMap(d=>[d.firstD,d.lastD]).filter(Boolean);
  const uFirst=allDs.length?new Date(Math.min(...allDs.map(d=>d.getTime()))):null;
  const uLast=allDs.length?new Date(Math.max(...allDs.map(d=>d.getTime()))):null;
  const uSpan=uFirst&&uLast?Math.max(1,Math.round((uLast-uFirst)/(1000*60*60*24))+1):1;
  const isLong=uSpan>90,isMed=uSpan>14&&uSpan<=90;
  const gKey=d=>{if(!d)return'?';if(isLong)return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');if(isMed){const w=Math.ceil(d.getDate()/7);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-W'+w;}return localDateKey(d);};
  const gLabel=k=>{if(isLong){const[y,m]=k.split('-');return MO_NAMES[parseInt(m)-1]+' '+y.slice(2);}if(isMed){const[y,m,w]=k.split('-');return MO_NAMES[parseInt(m)-1].slice(0,3)+' '+w;}const[y,m,d]=k.split('-');return parseInt(d)+'.'+parseInt(m)+'.';};

  tagData.forEach(td=>{
    td.groups={};
    td.txs.forEach(t=>{const d=eDate(t)||t.date;if(!d)return;const k=gKey(d);if(!td.groups[k])td.groups[k]={spent:0};if(t.amount<0)td.groups[k].spent+=txSpendParts(t).spend;});
  });
  const allGK=[...new Set(tagData.flatMap(td=>Object.keys(td.groups)))].sort();
  const gLabels=Object.fromEntries(allGK.map(k=>[k,gLabel(k)]));

  // Combined top categories (max 7)
  const combined={};
  tagData.forEach(td=>Object.entries(td.catBreak).forEach(([cid,v])=>{combined[cid]=(combined[cid]||0)+v;}));
  const topCats=Object.entries(combined).sort((a,b)=>b[1]-a[1]).slice(0,7).map(([cid])=>cid);

  // Header comparison cards
  const headerHtml='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">'+tagData.map(td=>{
    const col=_tagColor(td.tag,allTags);
    const sp=td.firstD&&td.lastD?Math.max(1,Math.round((td.lastD-td.firstD)/(1000*60*60*24))+1):0;
    const pl=sp>90?`${Math.round(sp/30)} mes.`:sp>14?`${Math.round(sp/7)} týž.`:`${sp} dní`;
    return`<div style="flex:1;min-width:130px;background:var(--s2);border:1px solid ${col}33;border-top:3px solid ${col};border-radius:10px;padding:12px">
      <div style="font-size:11px;font-weight:700;color:${col};margin-bottom:6px">🏷 ${td.tag}</div>
      <div style="font-size:16px;font-weight:700;font-family:var(--M);color:${td.spent?'var(--red)':'var(--mu)'}">${td.spent?'−'+fabs(td.spent):'—'}</div>
      <div style="font-size:10px;color:var(--mu);margin-top:3px">${td.txs.length} txn · ${pl}</div>
      ${td.income?`<div style="font-size:10px;color:var(--grn);margin-top:2px">+${fabs(td.income)}</div>`:''}
    </div>`;
  }).join('')+'</div>';

  wrap.innerHTML=selectorHtml+headerHtml+`
    <div style="background:var(--s2);border-radius:10px;padding:14px;border:1px solid var(--bd);margin-bottom:12px;position:relative">
      <div style="font-size:10px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.8px;margin-bottom:8px">Výdavky v čase</div>
      <canvas id="tr-multi-time" height="160" style="width:100%;display:block"></canvas>
      <div id="tr-multi-tip" style="display:none;position:absolute;background:var(--s1);border:1px solid var(--bd);border-radius:5px;padding:6px 10px;font-size:11px;pointer-events:none;z-index:10;white-space:nowrap;box-shadow:0 2px 8px #0006"></div>
    </div>
    ${topCats.length>=2?`<div style="background:var(--s2);border-radius:10px;padding:14px;border:1px solid var(--bd);margin-bottom:12px;position:relative">
      <div style="font-size:10px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.8px;margin-bottom:8px">Kategórie</div>
      <canvas id="tr-multi-cat" height="170" style="width:100%;display:block"></canvas>
      <div id="tr-multi-cat-tip" style="display:none;position:absolute;background:var(--s1);border:1px solid var(--bd);border-radius:5px;padding:6px 10px;font-size:11px;pointer-events:none;z-index:10;white-space:nowrap;box-shadow:0 2px 8px #0006"></div>
    </div>`:''}
    <div style="font-size:10px;color:var(--mu);text-align:center;padding:10px">Klikni na jeden tag pre detailný prehľad</div>`;
  setTimeout(()=>renderTagChartsMulti(tagData,allTags,allGK,gLabels,topCats,CAT),0);
}

function renderTagChartsMulti(tagData,allTags,allGK,gLabels,topCats,CAT){
  const cs=getComputedStyle(document.documentElement);
  const clrMu=cs.getPropertyValue('--mu').trim()||'#6a8399';
  const clrBd=cs.getPropertyValue('--bd').trim()||'#2a3e52';

  // ── MULTI-LINE TIMELINE ──────────────────────────────────────
  const timeCv=document.getElementById('tr-multi-time');
  const timeTip=document.getElementById('tr-multi-tip');
  if(timeCv&&allGK.length){
    timeCv.width=timeCv.offsetWidth||timeCv.parentElement?.offsetWidth||300;
    const cw=timeCv.width,ch=timeCv.height,ctx=timeCv.getContext('2d');
    const pL=38,pR=10,pT=12,pB=24,plotW=cw-pL-pR,plotH=ch-pT-pB,n=allGK.length;
    const maxY=Math.max(...tagData.flatMap(td=>allGK.map(k=>td.groups[k]?.spent||0)),1);
    const toX=i=>pL+(n<2?plotW/2:plotW*i/(n-1));
    const toY=v=>pT+plotH*(1-v/maxY);

    function drawML(hi){
      ctx.clearRect(0,0,cw,ch);
      [.25,.5,.75,1].forEach(f=>{const y=toY(maxY*f);ctx.strokeStyle=clrBd;ctx.lineWidth=.5;ctx.beginPath();ctx.moveTo(pL,y);ctx.lineTo(cw-pR,y);ctx.stroke();ctx.fillStyle=clrMu;ctx.font='8px sans-serif';ctx.textAlign='right';const v=maxY*f;ctx.fillText(v>=1000?Math.round(v/100)/10+'k€':Math.round(v)+'€',pL-3,y+3);});
      tagData.forEach(td=>{
        const col=_tagColor(td.tag,allTags);
        const pts=allGK.map((k,i)=>({x:toX(i),y:toY(td.groups[k]?.spent||0),v:td.groups[k]?.spent||0}));
        ctx.beginPath();ctx.strokeStyle=col;ctx.lineWidth=2.5;ctx.lineJoin='round';
        pts.forEach((p,i)=>{i===0?ctx.moveTo(p.x,p.y):ctx.lineTo(p.x,p.y);});ctx.stroke();
        pts.forEach((p,i)=>{if(p.v>0||i===hi){ctx.beginPath();ctx.arc(p.x,p.y,i===hi?5:3,0,Math.PI*2);ctx.fillStyle=i===hi?col:col+'cc';ctx.fill();}});
      });
      if(hi>=0){const x=toX(hi);ctx.strokeStyle=clrMu;ctx.lineWidth=.8;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(x,pT);ctx.lineTo(x,pT+plotH);ctx.stroke();ctx.setLineDash([]);}
      const step=Math.ceil(n/7);ctx.fillStyle=clrMu;ctx.font='8px sans-serif';ctx.textAlign='center';
      allGK.forEach((k,i)=>{if(i%step===0)ctx.fillText(gLabels[k]||k,toX(i),ch-5);});
    }
    drawML(-1);
    function hitML(e){const rect=timeCv.getBoundingClientRect();const ex=(e.clientX||(e.touches&&e.touches[0].clientX)||0)-rect.left;let best=-1,bd=plotW/(Math.max(n-1,1))/2+8;allGK.forEach((_,i)=>{const d=Math.abs(ex-toX(i));if(d<bd){bd=d;best=i;}});return best;}
    makePinnable(timeCv,{tipEl:timeTip,redrawFn:drawML,hitFn:hitML,
      tipFn:i=>{if(i<0)return null;const k=allGK[i];return`<b>${gLabels[k]||k}</b><br>`+tagData.map(td=>{const col=_tagColor(td.tag,allTags);const v=td.groups[k]?.spent||0;return`<span style="color:${col}">■</span> ${td.tag}: ${v?'−'+fabs(v):'—'}`;}).join('<br>');},
      positionFn:(e,rect)=>{const x=(e.clientX||(e.touches&&e.touches[0].clientX)||0)-rect.left;return{left:x>cw/2?x-185:x+12,top:10};},
      borderColorFn:()=>clrMu});
  }

  // ── GROUPED BAR (CATEGORIES) ────────────────────────────────
  const catCv=document.getElementById('tr-multi-cat');
  const catTip=document.getElementById('tr-multi-cat-tip');
  if(catCv&&topCats.length>=2){
    catCv.width=catCv.offsetWidth||catCv.parentElement?.offsetWidth||300;
    const cw=catCv.width,ch=catCv.height,ctx=catCv.getContext('2d');
    const pL=38,pR=8,pT=12,pB=38,plotW=cw-pL-pR,plotH=ch-pT-pB;
    const nC=topCats.length,nT=tagData.length;
    const gW=Math.floor(plotW/nC);
    const bW=Math.max(4,Math.floor(gW*.72/nT)-2);
    const maxC=Math.max(...tagData.flatMap(td=>topCats.map(cid=>td.catBreak[cid]||0)),1);
    const toY=v=>pT+plotH*(1-v/maxC);
    const gX=gi=>pL+gW*gi+gW/2;
    const bX=(gi,ti)=>gX(gi)-(nT*bW+(nT-1)*2)/2+ti*(bW+2);

    function drawGB(hov){
      ctx.clearRect(0,0,cw,ch);
      [.25,.5,.75,1].forEach(f=>{const y=toY(maxC*f);ctx.strokeStyle=clrBd;ctx.lineWidth=.5;ctx.beginPath();ctx.moveTo(pL,y);ctx.lineTo(cw-pR,y);ctx.stroke();ctx.fillStyle=clrMu;ctx.font='8px sans-serif';ctx.textAlign='right';const v=maxC*f;ctx.fillText(v>=1000?Math.round(v/100)/10+'k€':Math.round(v)+'€',pL-3,y+3);});
      topCats.forEach((cid,gi)=>{tagData.forEach((td,ti)=>{const v=td.catBreak[cid]||0;if(!v)return;const col=_tagColor(td.tag,allTags);const x=bX(gi,ti),y=toY(v),h=Math.max(2,plotH*(v/maxC));const isH=hov&&hov[0]===gi&&hov[1]===ti;ctx.fillStyle=isH?col:col+'bb';ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,bW,h,2):ctx.rect(x,y,bW,h);ctx.fill();});});
      // X labels
      ctx.font='8px sans-serif';ctx.textAlign='center';ctx.fillStyle=clrMu;
      topCats.forEach((cid,gi)=>{const lbl=(CAT[cid]?.l||'—').slice(0,9);ctx.fillText(lbl,gX(gi),ch-20);});
      // Legend
      tagData.forEach((td,ti)=>{const col=_tagColor(td.tag,allTags);const lx=pL+ti*Math.floor(plotW/nT);ctx.fillStyle=col;ctx.fillRect(lx,ch-12,7,7);ctx.fillStyle=clrMu;ctx.font='9px sans-serif';ctx.textAlign='left';ctx.fillText(td.tag.slice(0,11),lx+10,ch-5);});
    }
    drawGB(null);
    function hitGB(e){const rect=catCv.getBoundingClientRect();const ex=(e.clientX||(e.touches&&e.touches[0].clientX)||0)-rect.left;const ey=(e.clientY||(e.touches&&e.touches[0].clientY)||0)-rect.top;if(ey>pT+plotH)return null;let best=null,bd=bW/2+4;topCats.forEach((_,gi)=>{tagData.forEach((_,ti)=>{const x=bX(gi,ti)+bW/2,d=Math.abs(ex-x);if(d<bd){bd=d;best=[gi,ti];}});});return best;}
    makePinnable(catCv,{tipEl:catTip,redrawFn:drawGB,hitFn:hitGB,
      tipFn:h=>{if(!h)return null;const[gi,ti]=h;const cid=topCats[gi];const td=tagData[ti];const col=_tagColor(td.tag,allTags);const v=td.catBreak[cid]||0;return`<span style="color:${col}">■</span> <b>${td.tag}</b><br>${CAT[cid]?.l||'Nezar.'}: ${v?'−'+fabs(v):'—'}`;},
      positionFn:(e,rect)=>{const x=(e.clientX||(e.touches&&e.touches[0].clientX)||0)-rect.left;return{left:x>cw/2?x-165:x+12,top:10};},
      borderColorFn:h=>h?_tagColor(tagData[h[1]]?.tag,allTags):clrMu});
  }
}
