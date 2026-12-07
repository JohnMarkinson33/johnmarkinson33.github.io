// ==================== TRANSACTIONS ====================
function updateFilters(){
  // Preserve current values before rebuilding
  const prevCat=document.getElementById('f-cat')?.value||'';
  const prevMon=document.getElementById('f-mon')?.value||'';
  document.getElementById('f-cat').innerHTML='<option value="">Všetky kat.</option><option value="__null">— Nezaradené</option>'+buildCatSelectHtml(null,false);
  // Restore preserved values
  if(prevCat){const el=document.getElementById('f-cat');if(el&&[...el.options].some(o=>o.value===prevCat))el.value=prevCat;}
  const months=[...new Set(TX.map(t=>mKey(eDate(t))).filter(Boolean))].sort().reverse();
  document.getElementById('f-mon').innerHTML='<option value="">Všetky mesiace</option>'+months.map(m=>`<option value="${m}">${m}</option>`).join('');
  if(prevMon){const el=document.getElementById('f-mon');if(el&&[...el.options].some(o=>o.value===prevMon))el.value=prevMon;}
  const bg=document.getElementById('bg-mon');
  bg.innerHTML=months.map(m=>`<option value="${m}">${m}</option>`).join('');
  if(months.length)bg.value=months[0];
  const years=[...new Set(TX.map(t=>eDate(t)?.getFullYear()).filter(Boolean))].sort().reverse();
  const bgYr=document.getElementById('bg-yr');
  if(bgYr){bgYr.innerHTML=years.map(y=>`<option value="${y}">${y}</option>`).join('');if(years.length)bgYr.value=years[0];}
  const svY=document.getElementById('sv-year');
  if(svY){const prev=svY.value;svY.innerHTML='<option value="">Všetky roky</option>'+years.map(y=>`<option value="${y}"${y==prev?'selected':''}>${y}</option>`).join('');}
}

function resetTxFilters(){
  txFilters={q:'',src:'',cat:'',mon:'',typ:''};
  const setV=(id,v)=>{const el=document.getElementById(id);if(el)el.value=v;};
  setV('tx-q','');setV('f-src','');setV('f-cat','');setV('f-mon','');setV('f-typ','');setV('f-tag','');
  setV('f-from','');setV('f-to','');
  updateDateLabel();
  document.getElementById('f-date-picker')?.style && (document.getElementById('f-date-picker').style.display='none');
  txPage=1; renderTx();
}

function toggleDatePicker(e){
  e?.stopPropagation();
  const p=document.getElementById('f-date-picker');
  const btn=document.getElementById('f-date-btn');
  if(!p||!btn)return;
  if(p.style.display!=='none'){p.style.display='none';return;}
  // Position below button, clamped to viewport
  const r=btn.getBoundingClientRect();
  const W=document.documentElement.clientWidth||window.innerWidth; // bez posuvníka
  let left=r.left;
  const pickerW=p.offsetWidth||280;
  if(left+pickerW>W-10) left=Math.max(10,W-pickerW-10);
  p.style.top=(r.bottom+6)+'px';
  p.style.left=left+'px';
  p.style.display='block';
}

function setDatePreset(preset){
  const now=new Date();
  const y=now.getFullYear();
  const m=now.getMonth();
  const pad=n=>String(n).padStart(2,'0');
  let from,to;
  if(preset==='thisYear'){from=`${y}-01-01`;to=`${y}-12-31`;}
  else if(preset==='lastYear'){from=`${y-1}-01-01`;to=`${y-1}-12-31`;}
  else if(preset==='thisMonth'){const last=new Date(y,m+1,0).getDate();from=`${y}-${pad(m+1)}-01`;to=`${y}-${pad(m+1)}-${last}`;}
  else if(preset==='lastMonth'){const pm=m===0?11:m-1;const py=m===0?y-1:y;const last=new Date(py,pm+1,0).getDate();from=`${py}-${pad(pm+1)}-01`;to=`${py}-${pad(pm+1)}-${last}`;}
  const fEl=document.getElementById('f-from');const tEl=document.getElementById('f-to');
  if(fEl)fEl.value=from||'';if(tEl)tEl.value=to||'';
  renderTx();updateDateLabel();
  document.getElementById('f-date-picker').style.display='none';
}

function onDateFromChange(){
  renderTx();updateDateLabel();
  // Auto-focus "Do" field
  setTimeout(()=>document.getElementById('f-to')?.focus(),50);
}

function clearDateRange(){
  const fEl=document.getElementById('f-from');const tEl=document.getElementById('f-to');
  if(fEl)fEl.value='';if(tEl)tEl.value='';
  renderTx();updateDateLabel();
  document.getElementById('f-date-picker').style.display='none';
}

function updateDateLabel(){
  const from=document.getElementById('f-from')?.value;
  const to=document.getElementById('f-to')?.value;
  const label=document.getElementById('f-date-label');
  const btn=document.getElementById('f-date-btn');
  if(!label)return;
  if(from||to){
    const fmt=s=>{if(!s)return'';const d=new Date(s);return d.getDate()+'.'+(d.getMonth()+1)+'.'+(d.getFullYear()!==new Date().getFullYear()?d.getFullYear():'');};
    const fStr=fmt(from);const tStr=fmt(to);
    label.textContent=(fStr&&tStr)?fStr+' – '+tStr:(fStr||tStr);
    if(btn) btn.classList.add('act');
  } else {
    label.textContent='Rozsah dátumov';
    if(btn) btn.classList.remove('act');
  }
}

