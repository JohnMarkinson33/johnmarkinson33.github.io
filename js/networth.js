// ════════ MAJETOK / NET WORTH (7a) ════════
const NW_KINDS={
  asset:[['savings','💰 Sporenie'],['investment','📈 Investície'],['cash','💵 Hotovosť'],['property','🏠 Nehnuteľnosť'],['other','📦 Iné aktívum']],
  liability:[['creditcard','💳 Kreditná karta'],['loan','🏦 Pôžička'],['mortgage','🏡 Hypotéka'],['other','📦 Iný záväzok']]
};
function _nwKindLabel(side,kind){ const f=(NW_KINDS[side]||[]).find(k=>k[0]===kind); return f?f[1]:'📦 Iné'; }
function _nwAccountValue(){ return allAccounts().reduce((s,a)=>s+accountBalance(a.id),0); }
function _nwInvestedTotal(){
  const invCats=getCatD().filter(c=>c.isInvestment).map(c=>c.id);
  if(!invCats.length) return 0;
  return Math.abs(TX.filter(t=>t.date).reduce((s,t)=>s+getTxCatAmounts(t).filter(p=>invCats.includes(p.category)).reduce((x,p)=>x+p.amount,0),0));
}
function _nwTotals(){
  const acc=_nwAccountValue();
  let assets=acc, liab=0;
  (netWorthItems||[]).forEach(it=>{ if(it.side==='liability') liab+=(+it.value||0); else assets+=(+it.value||0); });
  return {account:acc, assets, liabilities:liab, net:assets-liab};
}
function _nwSnapshotNow(){
  const t=_nwTotals(), now=new Date();
  const ym=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
  const invItems=(netWorthItems||[]).filter(i=>i.side==='asset'&&i.kind==='investment');
  const invValue=invItems.reduce((s,i)=>s+(+i.value||0),0);
  const invested=_nwInvestedTotal();
  const ex=(netWorthSnapshots||[]).find(s=>s.ym===ym);
  if(ex){ ex.net=t.net; ex.assets=t.assets; ex.liabilities=t.liabilities; ex.invValue=invValue; ex.invested=invested; }
  else { if(!Array.isArray(netWorthSnapshots)) netWorthSnapshots=[]; netWorthSnapshots.push({ym, net:t.net, assets:t.assets, liabilities:t.liabilities, invValue, invested}); }
}
function _nwKindOpts(){
  const side=document.getElementById('nw-side')?.value||'asset';
  const sel=document.getElementById('nw-kind'); if(!sel) return;
  const prev=sel.value;
  sel.innerHTML=NW_KINDS[side].map(k=>`<option value="${k[0]}">${k[1]}</option>`).join('');
  if(NW_KINDS[side].some(k=>k[0]===prev)) sel.value=prev;
  const hint=document.getElementById('nw-invest-hint');
  const updHint=()=>{ if(hint) hint.style.display=(side==='asset'&&sel.value==='investment')?'block':'none'; };
  sel.onchange=updHint; updHint();
}
let _nwEditId=null, _nwPosAgg=[], _nwInvSnaps=[];
function openNetWorthItem(id){
  _nwEditId=id;
  const it=id?(netWorthItems||[]).find(x=>x.id===id):null;
  document.getElementById('nw-modal-title').textContent=it?'Upraviť položku':'Nová položka';
  document.getElementById('nw-name').value=it?.name||'';
  document.getElementById('nw-side').value=it?.side||'asset';
  _nwKindOpts();
  document.getElementById('nw-kind').value=it?.kind||(it?.side==='liability'?'loan':'savings');
  _nwKindOpts();
  document.getElementById('nw-value').value=it?(+it.value||0):'';
  document.getElementById('nw-del-btn').style.display=id?'inline-block':'none';
  document.getElementById('m-nwitem').classList.add('on');
}
function saveNetWorthItem(){
  const name=(document.getElementById('nw-name').value||'').trim();
  const side=document.getElementById('nw-side').value;
  const kind=document.getElementById('nw-kind').value;
  const value=parseFloat(document.getElementById('nw-value').value);
  if(!name){ alert('Zadaj názov položky.'); return; }
  if(isNaN(value)){ alert('Zadaj hodnotu.'); return; }
  if(!Array.isArray(netWorthItems)) netWorthItems=[];
  if(_nwEditId){ const it=netWorthItems.find(x=>x.id===_nwEditId); if(it){ it.name=name; it.side=side; it.kind=kind; it.value=value; } }
  else netWorthItems.push({id:'nw_'+Math.random().toString(36).slice(2), name, side, kind, value});
  _nwSnapshotNow(); saveD(); cm('m-nwitem'); renderNetWorth();
}
function deleteNetWorthItem(){
  if(!_nwEditId) return;
  if(!confirm('Zmazať túto položku?')) return;
  netWorthItems=netWorthItems.filter(x=>x.id!==_nwEditId);
  _nwSnapshotNow(); saveD(); cm('m-nwitem'); renderNetWorth();
}
// v182: Majetok na komponentoch — súhrn .sc, zoznamy .det-list, pozície .rank (namiesto koláča)
function _nwToggle(id,btn,after){
  const el=document.getElementById(id); if(!el) return;
  const open=el.style.display==='none';
  el.style.display=open?'':'none';
  if(btn) btn.classList.toggle('sel',open);
  if(open&&after) after();
}
function renderNetWorth(){
  const t=_nwTotals();
  // súhrn — tri dlaždice ako pás nad Analýzou
  const sumEl=document.getElementById('nw-summary');
  if(sumEl) sumEl.innerHTML=`<div class="nw-strip">
    <div class="sc ${t.net>=0?'g':'r'}"><div class="sc-l">Čistý majetok</div><div class="sc-v ${t.net>=0?'pos':'neg'}">${fe(t.net)}</div></div>
    <div class="sc g"><div class="sc-l">Aktíva</div><div class="sc-v pos">${fabs(t.assets)}</div></div>
    <div class="sc r"><div class="sc-l">Pasíva</div><div class="sc-v neg">${fabs(t.liabilities)}</div></div>
  </div>`;
  // graf
  _renderNwChart();
  // aktíva (účet automaticky + ručné) a pasíva
  const assetItems=(netWorthItems||[]).filter(i=>i.side==='asset');
  const liabItems=(netWorthItems||[]).filter(i=>i.side==='liability');
  const _row=(it)=>`<div class="det-li" onclick="openNetWorthItem('${it.id}')">
      <span class="nw-li-n">${_nwKindLabel(it.side,it.kind)} · ${esc(it.name)}</span>
      <span class="det-li-r nw-amt${it.side==='liability'?' neg':''}">${it.side==='liability'?'−':''}${fabs(+it.value||0)}</span>
    </div>`;
  const aEl=document.getElementById('nw-assets');
  if(aEl) aEl.innerHTML=`<div class="cs">
    <div class="card-hd"><div class="st">AKTÍVA</div><span class="nw-amt pos">${fabs(t.assets)}</span></div>
    <div class="det-list">
      <div class="det-li"><span class="nw-li-n">🏦 Bežný účet <span class="nw-auto">· automaticky</span></span><span class="det-li-r nw-amt${t.account<0?' neg':''}">${fe(t.account)}</span></div>
      ${assetItems.map(_row).join('')}
    </div>
  </div>`;
  const lEl=document.getElementById('nw-liabilities');
  if(lEl) lEl.innerHTML=liabItems.length?`<div class="cs">
    <div class="card-hd"><div class="st">PASÍVA</div><span class="nw-amt neg">−${fabs(t.liabilities)}</span></div>
    <div class="det-list">${liabItems.map(_row).join('')}</div>
  </div>`:'';
  // investície agregát
  const invItems=assetItems.filter(i=>i.kind==='investment');
  const invEl=document.getElementById('nw-invest');
  if(invEl){
    if(invItems.length){
      const invested=_nwInvestedTotal();
      const value=invItems.reduce((s,i)=>s+(+i.value||0),0);
      const gain=value-invested;
      const invSnaps=(netWorthSnapshots||[]).filter(s=>s.invValue!=null).slice().sort((a,b)=>a.ym<b.ym?-1:1);
      _nwInvSnaps=invSnaps;
      const allPos=invItems.flatMap(i=>i.xtbPositions||[]);
      const aggMap={};
      allPos.forEach(p=>{ if(!aggMap[p.symbol]) aggMap[p.symbol]={symbol:p.symbol,marketValue:0,grossPL:0,volume:0,count:0,purchaseValue:0,marketPrice:0,firstBuy:null,lastBuy:null}; const a=aggMap[p.symbol]; a.marketValue+=p.marketValue||0; a.grossPL+=p.grossPL||0; a.volume+=p.volume||0; a.count+=p.count||0; a.purchaseValue+=p.purchaseValue||0; if(p.marketPrice) a.marketPrice=p.marketPrice; if(p.firstBuy!=null&&(a.firstBuy==null||p.firstBuy<a.firstBuy)) a.firstBuy=p.firstBuy; if(p.lastBuy!=null&&(a.lastBuy==null||p.lastBuy>a.lastBuy)) a.lastBuy=p.lastBuy; });
      const agg=Object.values(aggMap).sort((a,b)=>b.marketValue-a.marketValue);
      agg.forEach(p=>{ p.avgBuyPrice=p.volume>0?p.purchaseValue/p.volume:0; });
      _nwPosAgg=agg;
      const xtbItem=invItems.find(i=>i.xtbUpdated);
      const updNote=xtbItem?`XTB aktualizované <span class="nw-num">${fd(new Date(xtbItem.xtbUpdated))}</span>`:'';
      const sgn=v=>v>=0?'+':'−';
      // pozície: poradie podľa hodnoty (pruh = hodnota voči najväčšej pozícii), vpravo výnos v %
      const posTotal=agg.reduce((s,p)=>s+Math.max(0,p.marketValue),0)||1;
      const posMax=Math.max(...agg.map(p=>Math.max(0,p.marketValue)),1);
      const fmtD=ts=>ts?fd(new Date(ts)):'—';
      const posRows=agg.map((p,i)=>{
        const nm=fundNames[p.symbol]; const pct=p.purchaseValue>0?(p.grossPL/p.purchaseValue*100):0;
        const share=Math.max(0,p.marketValue)/posTotal*100; const hasD=p.count!=null&&p.count>0;
        const col=p.grossPL>=0?'var(--grn)':'var(--red)';
        return `<div class="rank-row" onclick="_nwToggle('nw-pd-${i}')" title="${esc(nm||p.symbol)} — podrobnosti">
          <span class="rank-n"><span class="rank-dot" style="background:var(--acc)"></span><span>${esc(nm||p.symbol)}</span></span>
          <span class="rank-bar"><i style="width:${(Math.max(0,p.marketValue)/posMax*100).toFixed(1)}%;background:var(--acc)"></i></span>
          <span class="rank-a">${fabs(p.marketValue)}</span>
          <span class="rank-p" style="color:${col}">${p.purchaseValue>0?`${sgn(pct)}${Math.abs(pct).toFixed(1)} %`:''}</span>
        </div>
        <div id="nw-pd-${i}" class="nw-pd" style="display:none">
          <div class="det-grid2">
            ${nm?`<span>Symbol <b>${esc(p.symbol)}</b></span>`:''}
            <span>Podiel <b class="nw-num">${share.toFixed(1)} %</b></span>
            <span>Zisk / strata <b class="nw-num" style="color:${col}">${sgn(p.grossPL)}${fabs(Math.abs(p.grossPL))}</b></span>
            ${hasD?`<span>Objem <b class="nw-num">${p.volume.toFixed(4)}</b></span>
            <span>Počet nákupov <b class="nw-num">${p.count}</b></span>
            <span>Priem. nákup. cena <b class="nw-num">${fabs(p.avgBuyPrice)}</b></span>
            <span>Aktuálna cena <b class="nw-num">${fabs(p.marketPrice)}</b></span>
            <span>Vložené <b class="nw-num">${fabs(p.purchaseValue)}</b></span>
            <span>Prvý nákup <b class="nw-num">${fmtD(p.firstBuy)}</b></span>
            <span>Posledný nákup <b class="nw-num">${fmtD(p.lastBuy)}</b></span>`:''}
          </div>
          <button class="chip" onclick="event.stopPropagation();setFundName('${escA(p.symbol)}')">✎ ${nm?'Upraviť názov fondu':'Zadať názov fondu'}</button>
        </div>`;
      }).join('');
      const tglChart=invSnaps.length>=2?`<button class="chip" onclick="_nwToggle('nw-inv-chart',this,_renderInvChart)">📈 Vývoj hodnoty <span class="chip-n">${invSnaps.length} mes.</span></button>`:'';
      const tglPos=agg.length?`<button class="chip" onclick="_nwToggle('nw-pos-list',this)">Pozície <span class="chip-n">${agg.length}</span></button>`:'';
      invEl.innerHTML=`<div class="cs">
        <div class="card-hd"><div class="st">📈 INVESTÍCIE</div>${updNote?`<span class="rank-sub">${updNote}</span>`:''}</div>
        <div class="drill-sum nw-sum">
          <div class="sum-row"><span>Vložené (zo súčtu tvojich tokov)</span><span>${fabs(invested)}</span></div>
          <div class="sum-row"><span>Aktuálna hodnota</span><span>${fabs(value)}</span></div>
          <div class="drill-sum-total"><span>Zisk / strata</span><span class="${gain>=0?'pos':'neg'}">${sgn(gain)}${fabs(Math.abs(gain))}${invested>0?' ('+sgn(gain)+Math.abs(gain/invested*100).toFixed(1)+' %)':''}</span></div>
        </div>
        ${(tglChart||tglPos)?`<div class="filter-chips nw-tgl">${tglChart}${tglPos}</div>`:''}
        ${invSnaps.length>=2?`<div id="nw-inv-chart" class="nw-sec" style="display:none">
          <div class="kt-chart"><canvas id="c-inv" height="180"></canvas><div id="c-inv-tip" class="ctip"></div></div>
          <div class="chart-leg"><span><i style="background:#5bc17c"></i>hodnota</span><span><i class="dash"></i>vložené</span></div>
        </div>`:''}
        ${agg.length?`<div id="nw-pos-list" class="nw-sec" style="display:none">
          <div class="rank">${posRows}</div>
          ${!agg.some(p=>p.count>0)?'<div class="nw-hint">💡 Pre podrobnosti nákupov (objem, počet, ceny, dátumy) znova nahraj XTB export tlačidlom „📥 Import z XTB" hore — pozície uložené staršou verziou ich ešte nemajú.</div>':''}
        </div>`:''}
        ${invested===0?'<div class="nw-hint">Tip: označ kategóriu investícií ako investičnú (💹 v úprave kategórie), nech viem dopočítať vložené.</div>':''}
      </div>`;
    } else invEl.innerHTML='';
  }
  // prázdny stav
  const emptyEl=document.getElementById('nw-empty');
  if(emptyEl) emptyEl.innerHTML=(netWorthItems||[]).length?'':'<div class="empty-state">Zatiaľ len bežný účet. Pridaj sporenie, investície, hotovosť alebo dlhy tlačidlom „+ Pridať položku" — uvidíš svoj kompletný čistý majetok aj jeho vývoj v čase.</div>';
}
function _renderNwChart(){
  const sec=document.getElementById('nw-chart-sec'); if(!sec) return;
  const snaps=(netWorthSnapshots||[]).slice().sort((a,b)=>a.ym<b.ym?-1:1);
  if(snaps.length<2){ sec.innerHTML=snaps.length===1?'<div class="nw-hint nw-hint-c">Graf vývoja sa zobrazí, keď budeš mať aspoň 2 mesačné snímky. Aktuálny mesiac sa ukladá automaticky pri každej zmene.</div>':''; return; }
  sec.innerHTML=`<div class="cs"><div class="card-hd"><div class="st">VÝVOJ ČISTÉHO MAJETKU</div><span class="rank-sub"><span class="nw-num">${snaps.length}</span> mes.</span></div>
    <div class="kt-chart"><canvas id="c-nw" height="170"></canvas><div id="c-nw-tip" class="ctip"></div></div>
    <div class="chart-leg"><span><i style="background:#5bc17c"></i>čistý majetok</span><span><i style="background:#d8a85e"></i>úsek cez nulu</span><span><i style="background:#d06868"></i>záporný</span></div></div>`;
  const cv=document.getElementById('c-nw'); if(!cv) return;
  const tip=document.getElementById('c-nw-tip'), ctx=cv.getContext('2d');
  const W=cv.offsetWidth||700,H=170,dpr=window.devicePixelRatio||1;
  cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';ctx.scale(dpr,dpr);
  const vals=snaps.map(s=>s.net), maxV=Math.max(...vals,0), minV=Math.min(...vals,0), range=(maxV-minV)||1;
  const pd={l:56,r:14,t:14,b:24},cW=W-pd.l-pd.r,cH=H-pd.t-pd.b;
  const xOf=i=>pd.l+(snaps.length===1?cW/2:(i/(snaps.length-1))*cW);
  const yOf=v=>pd.t+cH-((v-minV)/range)*cH;
  const isLight=document.body.classList.contains('light'), grd='#5bc17c', red='#d06868';
  function draw(hovIdx=-1){
    ctx.clearRect(0,0,W,H);
    for(let i=0;i<=4;i++){ const v=minV+(range*i/4),y=yOf(v);
      ctx.strokeStyle=isLight?'#d0d8e0':'#1c2733';ctx.lineWidth=.5;ctx.beginPath();ctx.moveTo(pd.l,y);ctx.lineTo(W-pd.r,y);ctx.stroke();
      ctx.fillStyle=isLight?'#5a7a95':'#7a9ab5';ctx.font="9px 'DM Mono',monospace";ctx.textAlign='right';ctx.fillText(v.toFixed(0)+'€',pd.l-4,y+3); }
    if(minV<0&&maxV>0){ const y0=yOf(0);ctx.strokeStyle='rgba(208,104,104,.5)';ctx.lineWidth=1;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(pd.l,y0);ctx.lineTo(W-pd.r,y0);ctx.stroke();ctx.setLineDash([]); }
    for(let i=0;i<snaps.length-1;i++){ ctx.strokeStyle=(vals[i]>=0&&vals[i+1]>=0)?grd:'#d8a85e';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(xOf(i),yOf(vals[i]));ctx.lineTo(xOf(i+1),yOf(vals[i+1]));ctx.stroke(); }
    snaps.forEach((s,i)=>{ const x=xOf(i),y=yOf(vals[i]);ctx.fillStyle=vals[i]>=0?grd:red;ctx.beginPath();ctx.arc(x,y,i===hovIdx?5:3.5,0,Math.PI*2);ctx.fill();if(i===hovIdx){ctx.strokeStyle=isLight?'#fff':'#0a0f14';ctx.lineWidth=1.5;ctx.stroke();} });
    const step=Math.max(1,Math.ceil(snaps.length/8));
    snaps.forEach((s,i)=>{ if(i%step===0){ const[y,m]=s.ym.split('-');ctx.fillStyle=isLight?'#5a7a95':'#7a9ab5';ctx.font="8px 'DM Mono',monospace";ctx.textAlign='center';ctx.fillText(`${+m}.${y.slice(2)}`,xOf(i),H-4);} });
  }
  draw();
  makePinnable(cv,{tipEl:tip,redrawFn:draw,
    hitFn:e=>{const rect=cv.getBoundingClientRect();const mx=((e.clientX||e.touches?.[0]?.clientX||0)-rect.left)/rect.width*W;let best=-1,bd=Infinity;snaps.forEach((_,i)=>{const dd=Math.abs(mx-xOf(i));if(dd<bd){bd=dd;best=i;}});return bd<40?best:-1;},
    tipFn:idx=>{if(idx<0)return null;const s=snaps[idx];const[y,m]=s.ym.split('-');
      return `<strong>${+m}.${y}</strong><br><span style="color:var(--grn)">aktíva ${fabs(s.assets)}</span><br><span style="color:var(--red)">pasíva ${fabs(s.liabilities)}</span><br><span style="color:${s.net>=0?'var(--grn)':'var(--red)'};font-weight:700">čistý: ${fe(s.net)}</span>`;},
    positionFn:(e,rect)=>({left:Math.min((e.clientX||0)-rect.left+12,W-150),top:8}),
    borderColorFn:idx=>snaps[idx]&&snaps[idx].net>=0?grd:red});
}

// ── XTB IMPORT (7b) — prečíta Equity (hodnotu účtu) + pozície z XTB xlsx ──
function _xtbNorm(v){ return typeof v==='string'?v.trim().toLowerCase():v; }
function _xtbDate(v){
  if(v==null) return null;
  if(v instanceof Date) return v.getTime();
  if(typeof v==='number') return Math.round((v-25569)*86400000); // Excel serial → ms
  const t=Date.parse(v); return isNaN(t)?null:t;
}
function parseXTB(wb){
  let equity=null, balance=null;
  for(const sn of wb.SheetNames){
    const rows=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,raw:true,defval:null});
    for(let i=0;i<rows.length;i++){
      const row=rows[i]||[];
      for(let j=0;j<row.length;j++){
        if(_xtbNorm(row[j])==='equity'&&equity==null){ const b=(rows[i+1]||[])[j]; const n=typeof b==='number'?b:parseFloat(b); if(!isNaN(n)) equity=n; }
        if(_xtbNorm(row[j])==='balance'&&balance==null){ const b=(rows[i+1]||[])[j]; const n=typeof b==='number'?b:parseFloat(b); if(!isNaN(n)) balance=n; }
      }
    }
    if(equity!=null) break;
  }
  const openSheet=wb.SheetNames.find(n=>n.toUpperCase().indexOf('OPEN POSITION')>=0);
  const posMap={};
  if(openSheet){
    const rows=XLSX.utils.sheet_to_json(wb.Sheets[openSheet],{header:1,raw:true,defval:null});
    let hdr=-1, col={};
    for(let i=0;i<rows.length;i++){
      const nr=(rows[i]||[]).map(_xtbNorm);
      if(nr.includes('symbol')&&nr.includes('volume')&&(nr.includes('purchase value')||nr.includes('market price'))){ hdr=i; nr.forEach((c,j)=>{ if(c) col[c]=j; }); break; }
    }
    if(hdr>=0){
      for(let i=hdr+1;i<rows.length;i++){
        const row=rows[i]||[];
        const posCell=row[col['position']!=null?col['position']:0];
        if(_xtbNorm(posCell)==='total') break;
        const sym=col['symbol']!=null?row[col['symbol']]:null;
        if(!sym) continue;
        const g=name=>{ const idx=col[name]; if(idx==null) return 0; const v=row[idx]; const n=typeof v==='number'?v:parseFloat(v); return isNaN(n)?0:n; };
        const pv=g('purchase value'), pl=g('gross p/l'), vol=g('volume'), mp=g('market price');
        const ot=_xtbDate(col['open time']!=null?row[col['open time']]:null);
        const s=String(sym).trim();
        if(!posMap[s]) posMap[s]={symbol:s,purchaseValue:0,grossPL:0,marketValue:0,volume:0,count:0,marketPrice:0,firstBuy:null,lastBuy:null};
        const P=posMap[s];
        P.purchaseValue+=pv; P.grossPL+=pl; P.marketValue+=pv+pl; P.volume+=vol; P.count++;
        if(mp) P.marketPrice=mp;
        if(ot){ if(P.firstBuy==null||ot<P.firstBuy) P.firstBuy=ot; if(P.lastBuy==null||ot>P.lastBuy) P.lastBuy=ot; }
      }
    }
  }
  const positions=Object.values(posMap);
  positions.forEach(p=>{ p.avgBuyPrice=p.volume>0?p.purchaseValue/p.volume:0; });
  positions.sort((a,b)=>b.marketValue-a.marketValue);
  return {equity, balance, positions};
}
async function importXTB(file){
  if(!file) return;
  try{
    const buf=await new Promise((res,rej)=>{ const r=new FileReader(); r.onload=e=>res(e.target.result); r.onerror=rej; r.readAsArrayBuffer(file); });
    const wb=XLSX.read(new Uint8Array(buf),{type:'array'});
    const {equity, positions}=parseXTB(wb);
    if(equity==null){ alert('V súbore sa nepodarilo nájsť hodnotu účtu (Equity). Skontroluj, či je to XTB export.'); return; }
    if(!Array.isArray(netWorthItems)) netWorthItems=[];
    let it=netWorthItems.find(x=>x.side==='asset'&&x.kind==='investment'&&/xtb/i.test(x.name||''));
    if(it){ it.value=Math.round(equity*100)/100; it.xtbPositions=positions; it.xtbUpdated=Date.now(); }
    else netWorthItems.push({id:'nw_'+Math.random().toString(36).slice(2),name:'XTB',side:'asset',kind:'investment',value:Math.round(equity*100)/100,xtbPositions:positions,xtbUpdated:Date.now()});
    _nwSnapshotNow(); saveD(); renderNetWorth();
    alert(`XTB import OK\nHodnota účtu: ${equity.toFixed(2)} €\nPozícií: ${positions.length}`);
  }catch(err){ alert('Chyba pri čítaní XTB súboru: '+(err&&err.message||err)); }
}
function setFundName(symbol){
  const cur=fundNames[symbol]||'';
  const name=prompt('Skutočný názov fondu pre '+symbol+':', cur);
  if(name===null) return;
  if(name.trim()) fundNames[symbol]=name.trim(); else delete fundNames[symbol];
  saveD(); renderNetWorth();
}
function _fundLabel(symbol){ return fundNames[symbol]||symbol; }
function _renderInvChart(){
  const cv=document.getElementById('c-inv'); if(!cv) return;
  const snaps=_nwInvSnaps; if(!snaps||snaps.length<2) return;
  const tip=document.getElementById('c-inv-tip'), ctx=cv.getContext('2d');
  const W=cv.offsetWidth||700,H=180,dpr=window.devicePixelRatio||1;
  cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';ctx.scale(dpr,dpr);
  const vVals=snaps.map(s=>s.invValue), iVals=snaps.map(s=>s.invested||0);
  const allV=[...vVals,...iVals,0], maxV=Math.max(...allV), minV=Math.min(...allV), range=(maxV-minV)||1;
  const pd={l:56,r:14,t:14,b:24},cW=W-pd.l-pd.r,cH=H-pd.t-pd.b;
  const xOf=i=>pd.l+(snaps.length===1?cW/2:(i/(snaps.length-1))*cW);
  const yOf=v=>pd.t+cH-((v-minV)/range)*cH;
  const isLight=document.body.classList.contains('light');
  function draw(hov=-1){
    ctx.clearRect(0,0,W,H);
    for(let i=0;i<=4;i++){ const v=minV+(range*i/4),y=yOf(v); ctx.strokeStyle=isLight?'#d0d8e0':'#1c2733';ctx.lineWidth=.5;ctx.beginPath();ctx.moveTo(pd.l,y);ctx.lineTo(W-pd.r,y);ctx.stroke(); ctx.fillStyle=isLight?'#5a7a95':'#7a9ab5';ctx.font="9px 'DM Mono',monospace";ctx.textAlign='right';ctx.fillText(v.toFixed(0)+'€',pd.l-4,y+3); }
    ctx.strokeStyle='#7a9ab5';ctx.lineWidth=1.5;ctx.setLineDash([4,3]);ctx.beginPath();snaps.forEach((s,i)=>{const x=xOf(i),y=yOf(iVals[i]);i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);});ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle='#5bc17c';ctx.lineWidth=2;ctx.beginPath();snaps.forEach((s,i)=>{const x=xOf(i),y=yOf(vVals[i]);i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);});ctx.stroke();
    snaps.forEach((s,i)=>{const x=xOf(i),y=yOf(vVals[i]);ctx.fillStyle='#5bc17c';ctx.beginPath();ctx.arc(x,y,i===hov?5:3.5,0,Math.PI*2);ctx.fill();if(i===hov){ctx.strokeStyle=isLight?'#fff':'#0a0f14';ctx.lineWidth=1.5;ctx.stroke();}});
    const step=Math.max(1,Math.ceil(snaps.length/8));
    snaps.forEach((s,i)=>{if(i%step===0){const[y,m]=s.ym.split('-');ctx.fillStyle=isLight?'#5a7a95':'#7a9ab5';ctx.font="8px 'DM Mono',monospace";ctx.textAlign='center';ctx.fillText(`${+m}.${y.slice(2)}`,xOf(i),H-4);}});
  }
  draw();
  makePinnable(cv,{tipEl:tip,redrawFn:draw,
    hitFn:e=>{const rect=cv.getBoundingClientRect();const mx=((e.clientX||e.touches?.[0]?.clientX||0)-rect.left)/rect.width*W;let best=-1,bd=Infinity;snaps.forEach((_,i)=>{const dd=Math.abs(mx-xOf(i));if(dd<bd){bd=dd;best=i;}});return bd<40?best:-1;},
    tipFn:idx=>{if(idx<0)return null;const s=snaps[idx];const[y,m]=s.ym.split('-');const gain=s.invValue-(s.invested||0);
      return `<strong>${+m}.${y}</strong><br><span style="color:var(--grn)">hodnota ${fabs(s.invValue)}</span><br><span style="color:var(--mu)">vložené ${fabs(s.invested||0)}</span><br><span style="color:${gain>=0?'var(--grn)':'var(--red)'};font-weight:700">zisk ${gain>=0?'+':'−'}${fabs(Math.abs(gain))}</span>`;},
    positionFn:(e,rect)=>({left:Math.min((e.clientX||0)-rect.left+12,W-150),top:8}),
    borderColorFn:()=>'#5bc17c'});
}

function drawBars(id, dataFn, h) {
  const cv=document.getElementById(id); if(!cv)return;
  const ctx=cv.getContext('2d');
  const W=cv.offsetWidth||700;
  cv.width=W*devicePixelRatio; cv.height=h*devicePixelRatio;
  cv.style.width=W+'px'; cv.style.height=h+'px';
  ctx.scale(devicePixelRatio,devicePixelRatio); ctx.clearRect(0,0,W,h);
  const{keys,vals,col}=dataFn(); if(!keys.length)return;
  const mx=Math.max(...vals,1);
  const pd={l:52,r:12,t:12,b:24};
  const cW=W-pd.l-pd.r, cH=h-pd.t-pd.b;
  const bW=Math.max(2,cW/keys.length-2);
  ctx.strokeStyle='#2a2a2a'; ctx.lineWidth=.5;
  for(let i=0;i<=4;i++){
    const y=pd.t+cH-(cH*i/4);
    ctx.beginPath(); ctx.moveTo(pd.l,y); ctx.lineTo(W-pd.r,y); ctx.stroke();
    ctx.fillStyle='#555'; ctx.font=`9px 'DM Mono',monospace`; ctx.textAlign='right';
    ctx.fillText((mx*i/4).toFixed(0)+'€',pd.l-4,y+3);
  }
  keys.forEach((k,i)=>{
    const x=pd.l+(i/keys.length)*cW+1;
    const bH=(vals[i]/mx)*cH; const y=pd.t+cH-bH;
    ctx.fillStyle=(col||'#c8f060')+'bb'; ctx.fillRect(x,y,bW,bH);
  });
  ctx.fillStyle='#555'; ctx.font=`9px 'DM Mono',monospace`; ctx.textAlign='center';
  const step=Math.max(1,Math.ceil(keys.length/9));
  keys.forEach((k,i)=>{if(i%step===0){const x=pd.l+(i/keys.length)*cW+bW/2;ctx.fillText(k.slice(-5),x,h-4);}});
}


