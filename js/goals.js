// ── GOALS / SAVINGS (balíček 5) ──
let _editGoalId=null;
// Migrácia starého modelu (saved / linkedCat) → contributions. Zruší auto-prepojenie na celú kategóriu.
function _ensureContribs(g){
  if(!Array.isArray(g.contributions)){
    g.contributions=(g.saved>0)?[{id:'c_'+Math.random().toString(36).slice(2),amount:g.saved,date:localDateKey(new Date()),source:'manual',note:'počiatočný stav'}]:[];
  }
  delete g.saved; delete g.linkedCat;
  return g.contributions;
}
// Našetrené = súčet príspevkov (vklady kladné, výbery záporné) + presuny rozpočtového prebytku
function _goalBudgetMoves(g){
  return (budgetMoves||[]).filter(m=>m.to==='goal:'+g.id);
}
function _goalSaved(g){
  if(!g) return 0;
  const manual=Array.isArray(g.contributions)?g.contributions.reduce((s,c)=>s+(c.amount||0),0):(g.saved||0);
  const budget=_goalBudgetMoves(g).reduce((s,m)=>s+(m.amount||0),0);
  return manual+budget;
}
function renderGoals(){
  const list=document.getElementById('goals-list'); if(!list) return;
  // v183: karty .cs + .card-hd, pruh .goal-bar, čísla v mono
  if(!goals||!goals.length){ list.innerHTML='<div class="empty-state">Zatiaľ žiadne ciele.<br>Pridaj prvý tlačidlom „+ Nový cieľ" vyššie.</div>'; return; }
  const now=new Date();
  list.innerHTML=goals.map(g=>{
    const saved=_goalSaved(g), target=g.target||0;
    const pct=target>0?Math.min(100,saved/target*100):0;
    const remaining=Math.max(0,target-saved);
    const done=target>0&&saved>=target-0.005;
    const col=g.color||'#4a9fd4';
    const nContrib=Array.isArray(g.contributions)?g.contributions.length:(g.saved>0?1:0);
    let tempoStr='';
    if(g.deadline&&!done){
      const [dy,dm]=g.deadline.split('-').map(Number);
      const monthsLeft=(dy-now.getFullYear())*12+(dm-1-now.getMonth());
      if(monthsLeft>0) tempoStr=`treba <span class="nw-num">${fabs(remaining/monthsLeft)}</span>/mes · <span class="nw-num">${monthsLeft}</span> mes. do termínu`;
      else if(monthsLeft===0) tempoStr=`termín tento mesiac`;
      else tempoStr=`⚠ termín <span class="nw-num">${esc(g.deadline)}</span> prešiel`;
    }
    return `<div class="cs goal-card" onclick="openGoalModal('${escA(g.id)}')">
      <div class="card-hd">
        <span class="goal-n" style="color:${col}">${done?'✓ ':''}${esc(g.name)}</span>
        <span class="nw-amt">${fabs(saved)} / ${fabs(target)}</span>
      </div>
      <div class="goal-bar"><div style="width:${pct}%;background:${done?'var(--grn)':col}"></div></div>
      <div class="goal-meta">
        <span>${done?'Cieľ splnený! 🎉':'zostáva <span class="nw-num">'+fabs(remaining)+' · '+Math.round(pct)+' %</span>'}${nContrib?' · <span class="nw-num">'+nContrib+'×</span>':''}</span>
        <span>${tempoStr}</span>
      </div>
    </div>`;
  }).join('');
}
function openGoalModal(id){
  _editGoalId=id||null;
  const g=id?goals.find(x=>x.id===id):null;
  document.getElementById('goal-name').value=g?.name||'';
  document.getElementById('goal-target').value=g?.target||'';
  document.getElementById('goal-deadline').value=g?.deadline||'';
  document.getElementById('goal-color').value=g?.color||'#4a9fd4';
  document.getElementById('goal-del-btn').style.display=id?'inline-block':'none';
  document.getElementById('goal-modal-title').textContent=id?'Upraviť cieľ':'Nový cieľ';
  // Nový cieľ: počiatočný vklad viditeľný, sekcia príspevkov skrytá. Edit: naopak.
  document.getElementById('goal-init-wrap').style.display=id?'none':'block';
  document.getElementById('goal-init').value='';
  document.getElementById('goal-contribs-section').style.display=id?'block':'none';
  document.getElementById('goal-link-tx-section').style.display=id?'block':'none';
  if(id&&g){ _ensureContribs(g); _renderGoalContribs(g); const s=document.getElementById('gtx-search'); if(s) s.value=''; _renderGoalTxSearch(); }
  document.getElementById('m-goal').classList.add('on');
}
function _renderGoalTxSearch(){
  const box=document.getElementById('gtx-results'); if(!box||!_editGoalId) return;
  const q=(document.getElementById('gtx-search')?.value||'').toLowerCase().trim();
  let list=(TX||[]).filter(t=>{
    if(_txGoal(t.id)) return false; // už priradené k niektorému cieľu
    if(txMyAmount(t)<=0.005) return false; // len príjmy — výdavok cieľu nič nešetrí (Math.abs by ho chybne pripočítal)
    if(t.excluded||t.transferPair||isCCRepayment(t)) return false; // presuny medzi účtami, korekcie a splátky KK nie sú úspory
    if(!q) return true;
    const m=(t.merchantOverride||t.merchant||'').toLowerCase(), d=(t.description||'').toLowerCase(), n=(t.noteOverride||'').toLowerCase();
    return m.indexOf(q)>=0||d.indexOf(q)>=0||n.indexOf(q)>=0;
  });
  list=list.sort((a,b)=>eDate(b)-eDate(a)).slice(0,15);
  if(!list.length){ box.innerHTML='<div style="font-size:10px;color:var(--mu);padding:6px">Žiadne nepriradené transakcie'+(q?' pre „'+esc(q)+'"':'')+'.</div>'; return; }
  box.innerHTML=list.map(t=>{
    const amt=Math.abs(txMyAmount(t));
    return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;font-size:11px;border-bottom:1px solid var(--bd)">
      <span style="color:var(--mu);width:62px;flex-shrink:0">${fd(eDate(t))}</span>
      <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(t.merchantOverride||t.merchant||'—')}</span>
      <span style="font-family:var(--M);flex-shrink:0;color:${t.amount>=0?'var(--grn)':''}">${fabs(amt)}</span>
      <button class="btn prim" onclick="linkTxToGoal('${escA(t.id)}','${escA(_editGoalId)}');openGoalModal('${escA(_editGoalId)}')" style="padding:2px 8px;font-size:10px;flex-shrink:0">+ Pridať</button>
    </div>`;
  }).join('');
}
function _renderGoalContribs(g){
  const box=document.getElementById('goal-contribs-list'); if(!box) return;
  const CATm=getCAT();
  const manual=(g.contributions||[]).map(c=>({...c}));
  const budget=_goalBudgetMoves(g).map(m=>({id:'bm_'+m.id,amount:m.amount,date:(m.month||'')+'-01',source:'budget',note:'z kategórie '+(CATm[m.from]?.l||m.from)}));
  const cs=manual.concat(budget);
  if(!cs.length){ box.innerHTML='<div style="font-size:11px;color:var(--mu);padding:6px 0">Zatiaľ žiadne príspevky. Pridaj prvý nižšie.</div>'; return; }
  const srcLabel={manual:'ručný',tx:'transakcia',budget:'z rozpočtu'};
  const fdStr=d=>(typeof d==='string'&&d.includes('-'))?d.split('-').reverse().join('.'):'';
  box.innerHTML=cs.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')).map(c=>{
    const pos=(c.amount||0)>=0;
    const srcIcon=c.source==='tx'?'🔗 ':(c.source==='budget'?'📊 ':'');
    return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;font-size:11px;border-bottom:1px solid var(--bd)">
      <span style="color:var(--mu);width:74px;flex-shrink:0">${fdStr(c.date)}</span>
      <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${srcIcon}${esc(c.note||srcLabel[c.source]||'')}</span>
      <span style="font-family:var(--M);font-weight:600;color:${pos?'var(--grn)':'var(--red)'};flex-shrink:0">${pos?'+':'−'}${fabs(Math.abs(c.amount||0))}</span>
      <button class="btn danger" onclick="delGoalContrib('${escA(c.id)}')" style="padding:1px 6px;font-size:10px;flex-shrink:0">✕</button>
    </div>`;
  }).join('');
}
function addGoalContrib(){
  if(!_editGoalId) return;
  const g=goals.find(x=>x.id===_editGoalId); if(!g) return;
  _ensureContribs(g);
  const amount=parseFloat(document.getElementById('gc-amount').value)||0;
  if(!amount){ alert('Zadaj sumu vkladu (alebo zápornú pre výber).'); return; }
  const date=document.getElementById('gc-date').value||localDateKey(new Date());
  const note=document.getElementById('gc-note').value.trim();
  g.contributions.push({id:'c_'+Math.random().toString(36).slice(2),amount,date,source:'manual',note});
  saveD(); _renderGoalContribs(g);
  document.getElementById('gc-amount').value=''; document.getElementById('gc-note').value='';
  renderGoals();
}
function delGoalContrib(cid){
  if(!_editGoalId) return;
  const g=goals.find(x=>x.id===_editGoalId); if(!g) return;
  if(typeof cid==='string'&&cid.indexOf('bm_')===0){ // presun rozpočtu → zmaž budgetMove (vráti aj kategórii)
    const mid=cid.slice(3);
    budgetMoves=(budgetMoves||[]).filter(m=>m.id!==mid);
  } else {
    if(!Array.isArray(g.contributions)) return;
    g.contributions=g.contributions.filter(c=>c.id!==cid);
  }
  saveD(); _renderGoalContribs(g); renderGoals();
}
function saveGoal(){
  const name=document.getElementById('goal-name').value.trim();
  const target=parseFloat(document.getElementById('goal-target').value)||0;
  const deadline=document.getElementById('goal-deadline').value||null;
  const color=document.getElementById('goal-color').value||'#4a9fd4';
  if(!name){ alert('Zadaj názov cieľa.'); return; }
  if(target<=0){ alert('Zadaj cieľovú sumu (väčšiu ako 0).'); return; }
  if(_editGoalId){
    const g=goals.find(x=>x.id===_editGoalId);
    if(g){ g.name=name; g.target=target; g.deadline=deadline; g.color=color; _ensureContribs(g); }
  } else {
    const init=parseFloat(document.getElementById('goal-init').value)||0;
    const contributions=init>0?[{id:'c_'+Math.random().toString(36).slice(2),amount:init,date:localDateKey(new Date()),source:'manual',note:'počiatočný vklad'}]:[];
    goals.push({id:'g_'+Math.random().toString(36).slice(2),name,target,deadline,color,contributions});
  }
  saveD(); cm('m-goal'); renderGoals();
}
function deleteGoal(){
  if(!_editGoalId) return;
  if(!confirm('Naozaj zmazať tento cieľ?')) return;
  goals=goals.filter(x=>x.id!==_editGoalId);
  saveD(); cm('m-goal'); renderGoals();
}

// 5b-2: linkovanie konkrétnych transakcií k cieľu
function _txGoal(txId){
  if(!Array.isArray(goals)) return null;
  for(const g of goals){
    if(Array.isArray(g.contributions)&&g.contributions.some(c=>c.source==='tx'&&c.txId===txId)) return g;
  }
  return null;
}
function _openDetGoal(tx){
  const body=document.getElementById('md-goal-body'); if(!body) return;
  const linked=_txGoal(tx.id);
  if(linked){
    const c=linked.contributions.find(c=>c.source==='tx'&&c.txId===tx.id);
    body.innerHTML=`<div style="display:flex;align-items:center;gap:8px;font-size:11px;flex-wrap:wrap">
      <span style="flex:1;min-width:0">Priradené k cieľu <strong style="color:${linked.color||'var(--acc)'}">${esc(linked.name)}</strong> (vklad +${fabs(Math.abs(c?.amount||0))})</span>
      <button class="btn danger" onclick="unlinkTxFromGoal('${escA(tx.id)}')" style="font-size:10px;padding:3px 8px;flex-shrink:0">Odobrať</button>
    </div>`;
  } else if(!goals||!goals.length){
    body.innerHTML='<div style="font-size:10px;color:var(--mu)">Zatiaľ nemáš žiadne ciele — vytvor ho v záložke Ciele.</div>';
  } else {
    const full=Math.abs(txMyAmount(tx));
    const opts=goals.map(g=>`<option value="${escA(g.id)}">${esc(g.name)}</option>`).join('');
    body.innerHTML=`<div style="display:flex;align-items:center;gap:6px;font-size:11px;flex-wrap:wrap">
      <select id="md-goal-sel" class="inp" style="flex:1;min-width:110px">${opts}</select>
      <input type="number" id="md-goal-amt" class="inp" value="${full.toFixed(2)}" step="10" min="0" max="${full.toFixed(2)}" style="width:84px" title="Koľko z tejto transakcie ide do cieľa (max ${fabs(full)})">
      <button class="btn prim" onclick="linkTxToGoal('${escA(tx.id)}',document.getElementById('md-goal-sel').value,parseFloat(document.getElementById('md-goal-amt').value))" style="font-size:10px;padding:5px 10px;flex-shrink:0">Priradiť</button>
    </div>
    <div style="font-size:10px;color:var(--mu);margin-top:4px">Môžeš dať celú sumu (${fabs(full)}) alebo časť. Neovplyvní kategóriu ani analýzu — cieľ je len evidencia navrch.</div>`;
  }
  if(detId===tx.id) _detSyncChips();
}
function linkTxToGoal(txId, goalId, amount){
  const tx=TX.find(t=>t.id===txId), g=goals.find(x=>x.id===goalId);
  if(!tx||!g) return;
  _ensureContribs(g);
  const full=Math.abs(txMyAmount(tx));
  let amt=(amount===undefined||amount===null||isNaN(amount))?full:amount;
  if(amt<=0){ alert('Zadaj kladnú sumu.'); return; }
  if(amt>full+0.005) amt=full; // strop = moja reálna časť transakcie
  unlinkTxFromGoal(txId, true); // zabráň duplicite — najprv odober prípadné predošlé priradenie
  const partial=amt<full-0.005;
  g.contributions.push({id:'c_'+Math.random().toString(36).slice(2),amount:amt,date:localDateKey(eDate(tx)||tx.date||new Date()),source:'tx',txId,note:(tx.merchantOverride||tx.merchant||'transakcia')+(partial?' (časť)':'')});
  saveD(); _openDetGoal(tx); renderGoals();
}
function unlinkTxFromGoal(txId, silent){
  if(!Array.isArray(goals)) return;
  goals.forEach(g=>{ if(Array.isArray(g.contributions)) g.contributions=g.contributions.filter(c=>!(c.source==='tx'&&c.txId===txId)); });
  if(!silent){ saveD(); const tx=TX.find(t=>t.id===txId); if(tx) _openDetGoal(tx); renderGoals(); }
}

