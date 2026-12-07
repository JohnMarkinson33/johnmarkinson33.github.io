// ──────────── MESAČNÝ PDF REPORT ────────────
const _rpPalette=['#5ea8d8','#e0922f','#6bbf6b','#d9645c','#9b7fd0','#4bb1a8','#d98cc0','#c7b34a','#7a8aa0','#e07a5f','#81b29a','#f2cc8f','#b0916f','#6f9bd8'];
function _rpCatColor(id, idx){ const c=getCAT()[id]?.c; if(c && /^(#|rgb)/.test(c)) return c; return _rpPalette[idx%_rpPalette.length]; }
function _rpCatName(id){ return getCAT()[id]?.l || (id&&id!=='null'&&id!=='undefined'?id:'Nezaradené'); } // kľúč objektu z null = reťazec 'null'
const _rpMonNames=['Január','Február','Marec','Apríl','Máj','Jún','Júl','August','September','Október','November','December'];
const _rpMonShortArr=['jan','feb','mar','apr','máj','jún','júl','aug','sep','okt','nov','dec'];
function _rpMonShort(m){ return _rpMonShortArr[((m%12)+12)%12]; }
function _rpFont(mono){ try{ const v=getComputedStyle(document.documentElement).getPropertyValue(mono?'--M':'--H'); if(v&&v.trim())return v.trim(); }catch(e){} return mono?'monospace':'sans-serif'; }
function _rpToday(){ const d=new Date(); return String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+d.getFullYear(); }
function _rpDate(d){ return d?String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.':''; }
function _rpScopeName(){ if(_anBank==='__all')return 'Všetky účty'; if(_anBank==='tatra')return 'Tatra banka'; return (accounts.find(a=>a.id===_anBank)?.name)||'Tatra banka'; }

function openReportConfig(){
  const sel=document.getElementById('rp-month'); if(!sel)return;
  const keys=new Set();
  anTx({}).forEach(t=>{ const d=eDate(t); if(d) keys.add(d.getFullYear()+'-'+String(d.getMonth()).padStart(2,'0')); });
  const now=new Date(); keys.add(now.getFullYear()+'-'+String(now.getMonth()).padStart(2,'0'));
  const arr=[...keys].sort().reverse();
  sel.innerHTML=arr.map(k=>{ const p=k.split('-'); return `<option value="${k}">${_rpMonNames[+p[1]]} ${p[0]}</option>`; }).join('');
  document.getElementById('m-report').classList.add('on');
}

function _reportData(y, m){
  const txns=anTx({year:y, month:m});
  let income=0, expense=0; const catMap={}, merchMap={};
  txns.forEach(t=>{
    const amt=t.amount||0;
    const my=txMyAmount(t); // B10: môj podiel (shared → bez cudzej časti), konzistentne s dashboardom
    if(amt>0){ income+=my; }
    else {
      expense+=-my;
      getTxCatAmounts(t).forEach(p=>{ const v=Math.abs(p.amount||0); if(v>0) catMap[p.category]=(catMap[p.category]||0)+v; });
      const mn=eMerchant(t); merchMap[mn]=(merchMap[mn]||0)+Math.abs(my);
    }
  });
  const cats=Object.entries(catMap).map(([id,v])=>({id, value:v})).sort((a,b)=>b.value-a.value);
  const merchants=Object.entries(merchMap).map(([mn,v])=>({merchant:mn, value:v})).sort((a,b)=>b.value-a.value).slice(0,10);
  const trend=[]; for(let i=5;i>=0;i--){ const d=new Date(y,m-i,1); const tt=anTx({year:d.getFullYear(), month:d.getMonth()}); const exp=tt.filter(t=>(t.amount||0)<0).reduce((s,t)=>s+Math.abs(txMyAmount(t)),0); trend.push({y:d.getFullYear(), m:d.getMonth(), value:exp}); }
  return { y, m, income, expense, net:income-expense, cats, merchants, trend, count:txns.length, balance:_scopeBalance() };
}

function _rpRoundRect(x,X,Y,W,H,r){ if(H<=0)return; r=Math.min(r,W/2,H/2); x.beginPath(); x.moveTo(X+r,Y); x.arcTo(X+W,Y,X+W,Y+H,r); x.arcTo(X+W,Y+H,X,Y+H,r); x.arcTo(X,Y+H,X,Y,r); x.arcTo(X,Y,X+W,Y,r); x.closePath(); }

function _reportPie(cats, size){
  const dpr=2, S=size*dpr; const cv=document.createElement('canvas'); cv.width=S; cv.height=S; const x=cv.getContext('2d');
  const total=cats.reduce((s,c)=>s+c.value,0)||1;
  const cx=S/2, cy=S/2, r=S/2*0.94, ir=r*0.58;
  let a=-Math.PI/2;
  cats.forEach((c,i)=>{ const a2=a+(c.value/total)*Math.PI*2; x.beginPath(); x.moveTo(cx,cy); x.arc(cx,cy,r,a,a2); x.closePath(); x.fillStyle=_rpCatColor(c.id,i); x.fill(); a=a2; });
  x.beginPath(); x.arc(cx,cy,ir,0,Math.PI*2); x.fillStyle='#fff'; x.fill();
  x.fillStyle='#141b22'; x.textAlign='center'; x.textBaseline='middle';
  x.font='700 '+(S*0.08)+'px '+_rpFont(true); x.fillText(fabs(total), cx, cy-S*0.02);
  x.fillStyle='#8a929c'; x.font='400 '+(S*0.045)+'px '+_rpFont(); x.fillText('výdavky', cx, cy+S*0.07);
  return cv.toDataURL('image/png');
}

function _reportBars(trend, w, h){
  const dpr=2, W=w*dpr, H=h*dpr; const cv=document.createElement('canvas'); cv.width=W; cv.height=H; const x=cv.getContext('2d');
  const pad={l:6*dpr,r:6*dpr,t:18*dpr,b:24*dpr};
  const max=Math.max(...trend.map(t=>t.value),1);
  const n=trend.length, gap=9*dpr, bw=(W-pad.l-pad.r-gap*(n-1))/n;
  trend.forEach((t,i)=>{
    const bh=(t.value/max)*(H-pad.t-pad.b);
    const bx=pad.l+i*(bw+gap), by=H-pad.b-bh, cur=(i===n-1);
    x.fillStyle=cur?'#5ea8d8':'#ccd5de'; _rpRoundRect(x,bx,by,bw,bh,4*dpr); x.fill();
    x.textAlign='center';
    x.fillStyle=cur?'#3f83b5':'#98a1ab'; x.font=(cur?'700 ':'400 ')+(8.5*dpr)+'px '+_rpFont(true);
    x.fillText(Math.round(t.value), bx+bw/2, by-5*dpr);
    x.fillStyle='#8a929c'; x.font='400 '+(9*dpr)+'px '+_rpFont();
    x.fillText(_rpMonShort(t.m), bx+bw/2, H-pad.b+14*dpr);
  });
  return cv.toDataURL('image/png');
}

function generateReport(){
  const g=id=>document.getElementById(id)?.checked;
  const key=document.getElementById('rp-month').value; if(!key)return;
  const p=key.split('-'), y=+p[0], m=+p[1];
  const d=_reportData(y,m);
  const total=d.cats.reduce((s,c)=>s+c.value,0)||1;
  let html=`<h1>Mesačný report — ${_rpMonNames[m]} ${y}</h1>
    <div class="rp-sub">${esc(_rpScopeName())} · vygenerované ${_rpToday()} · ${d.count} transakcií</div>`;
  if(g('rp-s-summary')){
    html+=`<div class="rp-cards">
      <div class="rp-card"><div class="l">Príjmy</div><div class="v" style="color:#2e9e5b">${fabs(d.income)}</div></div>
      <div class="rp-card"><div class="l">Výdavky</div><div class="v" style="color:#d9534f">${fabs(d.expense)}</div></div>
      <div class="rp-card"><div class="l">Rozdiel</div><div class="v" style="color:${d.net>=0?'#2e9e5b':'#d9534f'}">${d.net>=0?'+':'−'}${fabs(d.net)}</div></div>
      <div class="rp-card"><div class="l">Zostatok účtu</div><div class="v">${fe(d.balance)}</div></div>
    </div>`;
  }
  const showPie=g('rp-s-pie')&&d.cats.length, showTrend=g('rp-s-trend');
  if(showPie||showTrend){
    html+='<div class="rp-charts">';
    if(showPie) html+=`<div class="rp-chart"><h3>Výdavky podľa kategórií</h3><img class="rp-canvas" src="${_reportPie(d.cats,240)}"></div>`;
    if(showTrend) html+=`<div class="rp-chart"><h3>Výdavky — 6-mesačný trend</h3><img class="rp-canvas" src="${_reportBars(d.trend,300,175)}"></div>`;
    html+='</div>';
  }
  if(g('rp-s-cats')&&d.cats.length){
    html+=`<div class="rp-sec-title">Kategórie</div><table class="rp-tbl"><thead><tr><th style="width:14px"></th><th>Kategória</th><th style="text-align:right">Suma</th><th style="text-align:right">Podiel</th></tr></thead><tbody>`;
    d.cats.forEach((c,i)=>{ html+=`<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${_rpCatColor(c.id,i)}"></span></td><td>${esc(_rpCatName(c.id))}</td><td style="text-align:right;font-family:var(--M,monospace)">${fabs(c.value)}</td><td style="text-align:right;color:#8a929c">${(c.value/total*100).toFixed(1)} %</td></tr>`; });
    html+='</tbody></table>';
  }
  if(g('rp-s-merch')&&d.merchants.length){
    html+=`<div class="rp-sec-title">Top obchodníci</div><table class="rp-tbl"><thead><tr><th>Obchodník</th><th style="text-align:right">Suma</th></tr></thead><tbody>`;
    d.merchants.forEach(mm=>{ html+=`<tr><td>${esc(mm.merchant)}</td><td style="text-align:right;font-family:var(--M,monospace)">${fabs(mm.value)}</td></tr>`; });
    html+='</tbody></table>';
  }
  if(g('rp-s-tx')){
    const cols={date:g('rp-c-date'),merch:g('rp-c-merch'),cat:g('rp-c-cat'),tags:g('rp-c-tags'),amt:g('rp-c-amt')};
    const txns=anTx({year:y,month:m}).slice().sort((a,b)=>eDate(b)-eDate(a));
    html+=`<div class="rp-sec-title">Transakcie (${txns.length})</div><table class="rp-tbl"><thead><tr>`;
    if(cols.date)html+='<th>Dátum</th>'; if(cols.merch)html+='<th>Obchodník</th>'; if(cols.cat)html+='<th>Kategória</th>'; if(cols.tags)html+='<th>Tagy</th>'; if(cols.amt)html+='<th style="text-align:right">Suma</th>';
    html+='</tr></thead><tbody>';
    txns.forEach(t=>{ html+='<tr>';
      if(cols.date)html+=`<td style="white-space:nowrap">${_rpDate(eDate(t))}</td>`;
      if(cols.merch)html+=`<td>${esc(eMerchant(t))}</td>`;
      if(cols.cat)html+=`<td>${esc(_rpCatName(t.category))}</td>`;
      if(cols.tags)html+=`<td style="color:#8a929c;font-size:10px">${esc((t.tags||[]).join(', '))}</td>`;
      if(cols.amt)html+=`<td style="text-align:right;font-family:var(--M,monospace);color:${(t.amount||0)<0?'#d9534f':'#2e9e5b'}">${(t.amount||0)<0?'−':'+'}${fabs(t.amount)}</td>`;
      html+='</tr>';
    });
    html+='</tbody></table>';
  }
  document.getElementById('rp-content').innerHTML=html;
  cm('m-report');
  document.getElementById('report-view').classList.add('on');
  document.body.style.overflow='hidden';
}
function closeReport(){ document.getElementById('report-view').classList.remove('on'); document.body.style.overflow=''; }

