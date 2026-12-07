// ==================== SHARED EXPENSES & POHĽADÁVKY ====================

// ── Helpers ─────────────────────────────────────────────────────────────────
function _getAllSharedNames(){
  const names=new Set();
  TX.forEach(tx=>{(tx.shared?.people||[]).forEach(p=>{if(p.name)names.add(p.name);});});
  return [...names].sort();
}

function _rowPersonName(row){
  const sel=row.querySelector('.sp-sel');
  if(sel&&sel.style.display!=='none') return sel.value==='__new__'?'':sel.value;
  return row.querySelector('.sp-name')?.value.trim()||'';
}

// ── openDet helpers ──────────────────────────────────────────────────────────
function _openDetShared(tx){
  const sharedWrap=document.getElementById('md-shared-wrap');
  const debtWrap=document.getElementById('md-debtlink-wrap');
  if(!sharedWrap)return;

  if(tx.amount<0){
    // viditeľnosť panelov (md-shared-wrap / md-debtlink-wrap) rieši _detSyncChips
    const on=document.getElementById('md-shared-on');
    const body=document.getElementById('md-shared-body');
    document.getElementById('md-people-rows').innerHTML='';
    if(tx.shared?.people?.length){
      on.checked=true; body.style.display='block';
      tx.shared.people.forEach(p=>sharedAddPersonRow(p));
      sharedCalcMyShare();
    } else { on.checked=false; body.style.display='none'; }
  } else if(tx.amount>0){
    // Populate existing links
    _dlEditAll=false;
    _renderDLRows(tx);
    _dlUpdateRemainder(tx);
  }
  _refreshLinkedSection(tx);
}

function _refreshLinkedSection(tx){
  const wrap=document.getElementById('md-linked-wrap');
  const title=document.getElementById('md-linked-title');
  const list=document.getElementById('md-linked-list');
  if(!wrap)return;

  if(tx.amount<0){
    const returns=TX.filter(t=>getDebtLinks(t).some(l=>l.expTxId===tx.id)&&t.amount>0);
    const sharedPeople=tx.shared?.people||[];
    // Koľko už splatila každá osoba (súčet všetkých jej splátok k tejto pohľadávke)
    const paidByPerson={};
    returns.forEach(r=>getDebtLinks(r).filter(l=>l.expTxId===tx.id).forEach(l=>{
      const amt=typeof l.amount==='number'?l.amount:Math.abs(r.amount);
      const nm=l.selfRefund?'↩ Vlastný účet (neminuté)':(l.personName||'—');
      paidByPerson[nm]=(paidByPerson[nm]||0)+amt;
    }));
    // Osoby, čo ešte dlhujú (nesplatili celú svoju časť) → ostávajú v zozname aj po čiastočnej
    // splátke, takže tá istá osoba môže splácať viacerými platbami v rôznych sumách.
    const owing=sharedPeople.filter(p=>{
      const paid=paidByPerson[p.name]||0;
      return !p.amount || paid < p.amount-0.01;
    });

    if(returns.length||owing.length){
      wrap.style.display='block'; title.textContent='Súvisiace platby';
      // Existujúce splátky (každá môže mať viac linkov na túto pohľadávku)
      let html=returns.flatMap(r=>{
        const links=getDebtLinks(r).filter(l=>l.expTxId===tx.id);
        return links.map(link=>{
          const linkAmt=typeof link.amount==='number'?link.amount:null;
          const personNote=link.selfRefund?` <span style="font-size:9px;color:var(--acc2)">↩ neminuté (vlastný účet)</span>`:(link.personName?` <span style="font-size:9px;color:var(--mu)">(${esc(link.personName)})</span>`:'');
          return _linkedTxRow(r,'↩',linkAmt,personNote);
        });
      }).join('');
      // Ponuka priradiť (ďalšiu) platbu osobám, čo ešte dlhujú
      if(owing.length){
        const expDate=eDate(tx);
        const rangeStart=expDate?new Date(expDate.getFullYear(),expDate.getMonth()-2,1):null;
        const rangeEnd=expDate?new Date(expDate.getFullYear(),expDate.getMonth()+3,0):null;
        // income tx už priradené k TEJTO pohľadávke (nech sa tá istá platba nepriradí 2×)
        const linkedToThisDebt=new Set(TX.filter(t=>getDebtLinks(t).some(l=>l.expTxId===tx.id)).map(t=>t.id));
        const recentIncome=TX.filter(t=>{
          if(t.amount<=0) return false;
          if(linkedToThisDebt.has(t.id)) return false;
          if(!rangeStart) return true;
          const d=eDate(t); return d&&d>=rangeStart&&d<=rangeEnd;
        }).sort((a,b)=>(eDate(b)||0)-(eDate(a)||0)).slice(0,50);
        const incOpts=recentIncome.map(t=>{
          const d=eDate(t);const ds=d?d.getDate()+'.'+(d.getMonth()+1)+'.':'';
          const desc=(t.merchantOverride||t.merchant||t.description||'—').slice(0,25);
          const avail=txMyAmount(t);
          const alreadyUsed=Math.abs(avail-t.amount)>0.01;
          const availStr=alreadyUsed?' (voľné: '+fabs(avail)+')':'';
          const usedMark=alreadyUsed?'⚠ ':'';
          return`<option value="${t.id}">${usedMark}${esc(desc)} · ${ds} · ${fabs(t.amount)}${availStr}</option>`;
        }).join('');
        html+=owing.map(p=>{
          const paid=paidByPerson[p.name]||0;
          const note=paid>0.01
            ? ` <span style="font-size:9px;color:var(--mu)">(splatené ${fabs(paid)}${p.amount?' z '+fabs(p.amount):''})</span>`
            : (p.amount?` <span style="font-size:9px;color:var(--mu)">(${fabs(p.amount)})</span>`:'');
          return`
          <div style="display:flex;align-items:center;gap:6px;padding:5px 0;font-size:11px;border-top:1px solid var(--bd)">
            <span style="color:var(--mu);flex-shrink:0">○ ${esc(p.name)}${note}</span>
            <select class="cs2" style="flex:1;font-size:10px" onchange="linkIncomeTxFromExpense('${tx.id}','${escA(p.name)}',this)">
              <option value="">+ Priradiť platbu…</option>
              ${incOpts}
            </select>
          </div>`;
        }).join('');
      }
      list.innerHTML=html;
    } else { wrap.style.display='none'; }

  } else if(tx.amount>0){
    const links=getDebtLinks(tx);
    if(links.length){
      wrap.style.display='block';
      title.textContent='Súvisiace platby';
      list.innerHTML=links.map(l=>{
        const expTx=TX.find(t=>t.id===l.expTxId);
        if(!expTx) return`<div style="font-size:11px;color:var(--mu);padding:4px">Transakcia nenájdená</div>`;
        const lbl=typeof l.amount==='number'?` · ${fabs(l.amount)}`:'';
        return _linkedTxRow(expTx,'📋',typeof l.amount==='number'?l.amount:undefined)
          +(!expTx.shared?`<div style="font-size:10px;color:var(--mu);margin:-2px 0 4px 4px">(zdieľanie zrušené)</div>`:'');
      }).join('');
    } else { wrap.style.display='none'; }
  } else { wrap.style.display='none'; }
}

function linkIncomeTxFromExpense(expTxId, personName, sel){
  const incTxId=sel.value; if(!incTxId)return;
  const incTx=TX.find(t=>t.id===incTxId); if(!incTx)return;
  // Add to existing debtLinks
  const existing=getDebtLinks(incTx).filter(l=>!(l.expTxId===expTxId&&l.personName===personName));
  const expTx=TX.find(t=>t.id===expTxId);
  const p=expTx?.shared?.people?.find(p=>p.name===personName);
  // koľko už osoba splatila (z iných platieb než táto) → priraď len zostatok jej časti
  const alreadyPaid=TX.filter(t=>t.id!==incTxId).reduce((s,t)=>
    s+getDebtLinks(t).filter(l=>l.expTxId===expTxId&&l.personName===personName)
      .reduce((ss,l)=>ss+(typeof l.amount==='number'?l.amount:Math.abs(t.amount)),0),0);
  const remaining=p?.amount?Math.max(0,p.amount-alreadyPaid):null;
  const avail=txMyAmount(incTx);
  const linkAmt=remaining!=null?Math.min(remaining,avail):avail;
  incTx.debtLinks=[...existing,{expTxId,personName,amount:linkAmt}];
  delete incTx.debtLink;
  // Auto-clear category — a debtLink return shouldn't have its own category
  if(incTx.category&&!incTx.categoryLocked){
    incTx.category=undefined;
    incTx.categoryLocked=false;
  }
  _returnMap=null; _selfRefundMap=null; _notSpendSet=null;
  saveD();
  const expTxObj=TX.find(t=>t.id===expTxId);
  if(expTxObj)_refreshLinkedSection(expTxObj);
  if(detId===expTxId&&document.getElementById('m-det').classList.contains('on')) openDet(detId);
  renderDebtWidget(); renderTx();
}

function _linkedTxRow(tx, icon, linkedAmt, personNote=''){
  const d=eDate(tx); const dateStr=d?d.getDate()+'.'+(d.getMonth()+1)+'.':'';
  const desc=tx.merchantOverride||tx.merchant||tx.description||'—';
  const fullAmt=tx.amount;
  const dispAmt=linkedAmt!==undefined&&linkedAmt!==null?linkedAmt:fullAmt;
  const hasDiff=linkedAmt!==undefined&&linkedAmt!==null&&Math.abs(linkedAmt-fullAmt)>0.01;
  const amtStr=(dispAmt>=0?'+':'')+fe(dispAmt)+(hasDiff?` <span style="color:var(--mu);font-size:10px;font-weight:400">(z ${fabs(fullAmt)})</span>`:'');
  const clr=dispAmt>=0?'var(--grn)':'var(--red)';
  return`<div style="display:flex;align-items:center;gap:8px;padding:7px 8px;background:var(--s2);border-radius:5px;margin-bottom:4px;cursor:pointer"
    onclick="cm('m-det');setTimeout(()=>openDet('${tx.id}'),50)">
    <span style="font-size:14px;flex-shrink:0">${icon}</span>
    <div style="flex:1;min-width:0">
      <div style="font-size:12px;font-weight:600;color:var(--txt);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${desc}${personNote}</div>
      <div style="font-size:10px;color:var(--mu)">${dateStr}</div>
    </div>
    <span style="font-weight:700;font-family:var(--M);color:${clr};flex-shrink:0">${amtStr}</span>
    <span style="color:var(--mu);font-size:12px">›</span>
  </div>`;
}

// ── Shared expense UI ────────────────────────────────────────────────────────
function onSharedToggle(){
  const on=document.getElementById('md-shared-on').checked;
  document.getElementById('md-shared-body').style.display=on?'block':'none';
  if(on&&!document.querySelector('.shared-person-row')) sharedAddPerson();
  autoSaveDet();
}

function sharedAddPersonRow(p={}){
  const names=_getAllSharedNames();
  const isNew=p.name&&!names.includes(p.name);
  const selOpts=`<option value="">— vyber —</option>`
    +names.map(n=>`<option value="${n}"${p.name===n?' selected':''}>${n}</option>`).join('')
    +`<option value="__new__"${isNew?' selected':''}>+ Nová osoba…</option>`;

  const row=document.createElement('div');
  row.className='shared-person-row';
  row.style.cssText='background:var(--s1);border:1px solid var(--bd);border-radius:5px;padding:8px';
  row.innerHTML=`
    <div style="display:flex;gap:5px;align-items:center;margin-bottom:6px">
      <select class="cs2 sp-sel" style="flex:1;font-size:11px;min-width:0" onchange="onPersonSelChange(this)">
        ${selOpts}
      </select>
      <input type="text" class="inp sp-name" placeholder="Meno osoby" value="${isNew?p.name:''}"
        style="flex:1;font-size:11px;display:${isNew?'block':'none'}">
      <button class="btn" onclick="this.closest('.shared-person-row').remove();sharedCalcMyShare();autoSaveDet()"
        style="padding:3px 8px;font-size:12px;flex-shrink:0;color:var(--red);border-color:var(--red)">✕</button>
    </div>
    <div style="display:flex;gap:5px;align-items:center;overflow:hidden">
      <select class="cs2 sp-frac" title="Rýchly podiel" style="width:60px;font-size:11px" onchange="applyFraction(this)">
        <option value="">÷ podiel</option>
        <option value="0.5">1/2</option>
        <option value="0.3333">1/3</option>
        <option value="0.25">1/4</option>
        <option value="0.2">1/5</option>
      </select>
      <input type="number" class="inp sp-amount" step="0.01" min="0"
        value="${p.amount||''}" placeholder="Suma"
        style="flex:1;min-width:0;width:0;font-size:12px;font-family:var(--M);text-align:right"
        oninput="sharedCalcMyShare();autoSaveDet()">
      <span style="font-size:11px;color:var(--mu);flex-shrink:0">€</span>
    </div>`;
  document.getElementById('md-people-rows').appendChild(row);
}

function sharedAddPerson(){
  sharedAddPersonRow({});
  document.querySelector('#md-people-rows .shared-person-row:last-child .sp-sel')?.focus();
}

function onPersonSelChange(sel){
  const row=sel.closest('.shared-person-row');
  const inp=row.querySelector('.sp-name');
  if(sel.value==='__new__'){
    sel.style.display='none';
    inp.style.display='block';
    inp.value=''; inp.focus();
  } else {
    inp.style.display='none';
  }
  sharedCalcMyShare();
  autoSaveDet();
}

function applyFraction(sel){
  const fraction=parseFloat(sel.value); if(!fraction)return;
  const tx=TX.find(t=>t.id===detId); if(!tx)return;
  const total=Math.abs(tx.amount);
  const amtInput=sel.closest('.shared-person-row').querySelector('.sp-amount');
  amtInput.value=(total*fraction).toFixed(2);
  sel.value='';
  sharedCalcMyShare(); autoSaveDet();
}

function sharedCalcMyShare(){
  const tx=TX.find(t=>t.id===detId); if(!tx)return;
  const total=Math.abs(tx.amount);
  const othersTotal=[...document.querySelectorAll('.sp-amount')]
    .reduce((s,el)=>s+(parseFloat(el.value)||0),0);
  const my=total-othersTotal;
  const lbl=document.getElementById('md-my-share-lbl'); if(!lbl)return;
  // Show both: static share AND effective (after returns)
  const returned=getReturnMap()[tx.id]||0;
  const effective=Math.max(0,total-returned);
  const hasReturns=returned>0.01;
  lbl.innerHTML=`<span style="font-family:var(--M)">${my<0?'−':''}${fabs(my)}</span>`
    +(hasReturns?`<span style="display:block;font-size:9px;color:var(--mu);font-weight:400;margin-top:1px">→ ${fabs(effective)} po vrátení</span>`:'');
  lbl.style.color=my>=0?'var(--txt)':'var(--red)';
}

// ── DebtLink UI ──────────────────────────────────────────────────────────────
function debtLinkAddRow(){ _dlEditAll=true; _debtLinkAddRow({}); }

// ════════ Kompaktný zoznam priradených pohľadávok (pri mnohých linkoch) ════════
let _dlEditAll=false;
function _renderDLRows(tx){
  const host=document.getElementById('md-dl-rows'); if(!host)return;
  host.innerHTML='';
  const links=getDebtLinks(tx);
  if(links.length>6 && !_dlEditAll){
    const byId={}; TX.forEach(t=>byId[t.id]=t);
    const total=links.reduce((s,l)=>s+(typeof l.amount==='number'?l.amount:0),0);
    host.innerHTML=`<div style="font-size:11px;color:var(--mu);margin-bottom:5px">${links.length} priradených pohľadávok · spolu ${fabs(total)}</div>`
      +`<div style="max-height:180px;overflow:auto">`+links.map(l=>{
          const e=byId[l.expTxId]; const desc=e?(e.merchantOverride||e.merchant||e.description||'—'):'(zmazaná)';
          const who=l.selfRefund?'↩ neminuté':(l.personName||'—');
          return `<div style="display:flex;align-items:center;gap:6px;font-size:11px;padding:3px 0;border-bottom:1px solid rgba(255,255,255,.04)">
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(desc)} <span style="color:var(--mu)">· ${esc(who)}</span></span>
            <span style="font-family:var(--M)">${fabs(typeof l.amount==='number'?l.amount:0)}</span>
            <button class="btn" onclick="_dlRemoveLink('${escA(l.expTxId)}','${escA(l.personName||'')}',${l.selfRefund?'true':'false'})" style="padding:1px 7px;color:var(--red);border-color:var(--red);flex-shrink:0">×</button>
          </div>`;
        }).join('')+`</div>`
      +`<button class="btn" onclick="_dlEditAll=true;_renderDLRows(TX.find(t=>t.id===detId))" style="font-size:10px;padding:4px 10px;width:100%;margin-top:6px">✎ Upraviť po jednom</button>`;
  } else {
    if(links.length) links.forEach(l=>_debtLinkAddRow(l));
    else _debtLinkAddRow({});
  }
}
function _dlRemoveLink(expId, person, isSelf){
  const tx=TX.find(t=>t.id===detId); if(!tx)return;
  tx.debtLinks=getDebtLinks(tx).filter(l=>!(l.expTxId===expId && (l.personName||'')===person && !!l.selfRefund===isSelf));
  if(!tx.debtLinks.length) delete tx.debtLinks;
  delete tx.debtLink;
  _returnMap=null; _selfRefundMap=null; _notSpendSet=null;
  saveD();
  _renderDLRows(tx); _dlUpdateRemainder(tx); _refreshLinkedSection(tx); renderDebtWidget();
}

// ════════ HROMADNÉ PRIRADENIE pohľadávok k jednej platbe ════════
function _personOutstanding(personName){
  const ret={};
  TX.forEach(t=>{ if(t.amount<=0)return; getDebtLinks(t).forEach(l=>{
    if(l.selfRefund || l.personName!==personName) return;
    ret[l.expTxId]=(ret[l.expTxId]||0)+(typeof l.amount==='number'?l.amount:Math.abs(t.amount));
  }); });
  const out=[];
  TX.forEach(tx=>{ if(tx.amount>=0||!tx.shared?.people?.length)return;
    const p=tx.shared.people.find(pp=>pp.name===personName); if(!p||!(p.amount>0))return;
    const paid=ret[tx.id]||0; const remaining=p.amount-paid;
    if(remaining>0.01) out.push({expTxId:tx.id,desc:(tx.merchantOverride||tx.merchant||tx.description||'—'),date:eDate(tx),owed:p.amount,paid,remaining});
  });
  out.sort((a,b)=>(b.date||0)-(a.date||0));
  return out;
}
function _allOwingPeople(){
  return _getAllSharedNames().map(n=>{ const o=_personOutstanding(n); return {name:n,total:o.reduce((s,x)=>s+x.remaining,0),count:o.length}; })
    .filter(p=>p.count>0).sort((a,b)=>b.total-a.total);
}
function openBulkLink(){
  const tx=TX.find(t=>t.id===detId); if(!tx||tx.amount<=0){alert('Hromadné priradenie funguje len pri príjmovej transakcii.');return;}
  const people=_allOwingPeople();
  if(!people.length){ alert('Žiadne nesplatené pohľadávky na priradenie.'); return; }
  document.getElementById('bl-person').innerHTML=people.map(p=>`<option value="${escA(p.name)}">${esc(p.name)} — dlhuje ${fabs(p.total)} (${p.count})</option>`).join('');
  document.getElementById('bl-info').textContent=`Táto platba: +${fabs(tx.amount)}. Vyber komu patrí a ktoré pohľadávky ňou vyrovnať.`;
  _blRenderList();
  document.getElementById('m-bulk-link').classList.add('on');
}
function _blRenderList(){
  const person=document.getElementById('bl-person').value;
  const items=_personOutstanding(person);
  const host=document.getElementById('bl-list');
  host.innerHTML=items.length?items.map(it=>`<label style="display:flex;align-items:center;gap:8px;padding:7px 4px;border-bottom:1px solid rgba(255,255,255,.05);cursor:pointer">
      <input type="checkbox" class="bl-cb" data-exp="${escA(it.expTxId)}" data-rem="${it.remaining}" checked onchange="_blUpdateSum()" style="width:15px;height:15px;accent-color:var(--acc2);flex-shrink:0">
      <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px">${esc(it.desc)} <span style="color:var(--mu);font-size:10px">${it.date?it.date.getDate()+'.'+(it.date.getMonth()+1)+'.':''}</span></span>
      <span style="font-family:var(--M);font-size:12px;color:var(--acc2)">${fabs(it.remaining)}${it.paid>0.01?` <span style="color:var(--mu);font-size:9px">z ${fabs(it.owed)}</span>`:''}</span>
    </label>`).join(''):'<div style="color:var(--mu);font-size:12px;padding:14px;text-align:center">Táto osoba nemá nesplatené pohľadávky.</div>';
  _blUpdateSum();
}
function _blSelectAll(v){ document.querySelectorAll('.bl-cb').forEach(cb=>cb.checked=v); _blUpdateSum(); }
function _blUpdateSum(){
  const tx=TX.find(t=>t.id===detId); const pay=tx?Math.abs(tx.amount):0;
  const checked=[...document.querySelectorAll('.bl-cb:checked')];
  const sum=checked.reduce((s,cb)=>s+parseFloat(cb.dataset.rem||0),0);
  const over=sum>pay+0.01;
  const el=document.getElementById('bl-sum'); if(el) el.innerHTML=`<span style="color:${over?'var(--red)':'var(--grn)'};font-weight:600">Vybrané: ${fabs(sum)} (${checked.length})</span> <span style="color:var(--mu)">/ Platba: ${fabs(pay)}</span>${over?' <span style="color:var(--red);font-size:10px">⚠ presahuje platbu</span>':''}`;
}
function applyBulkLink(){
  const tx=TX.find(t=>t.id===detId); if(!tx)return;
  const person=document.getElementById('bl-person').value;
  const checked=[...document.querySelectorAll('.bl-cb:checked')];
  if(!checked.length){ alert('Nevybral si žiadnu pohľadávku.'); return; }
  const sum=checked.reduce((s,cb)=>s+parseFloat(cb.dataset.rem||0),0);
  if(sum>Math.abs(tx.amount)+0.01){ alert(`Súčet vybraných (${fabs(sum)}) presahuje sumu platby (${fabs(Math.abs(tx.amount))}). Odznač niektoré pohľadávky.`); return; }
  const existing=getDebtLinks(tx).slice(); let added=0;
  checked.forEach(cb=>{
    const expId=cb.dataset.exp; const rem=parseFloat(cb.dataset.rem||0);
    if(existing.some(l=>l.expTxId===expId && !l.selfRefund && l.personName===person)) return; // duplikát
    existing.push({expTxId:expId, personName:person, amount:Math.round(rem*100)/100}); added++;
  });
  tx.debtLinks=existing; delete tx.debtLink;
  _returnMap=null; _selfRefundMap=null; _notSpendSet=null;
  saveD();
  cm('m-bulk-link');
  _dlEditAll=false; _renderDLRows(tx); _dlUpdateRemainder(tx); _refreshLinkedSection(tx); renderDebtWidget();
  alert(`✓ Priradených ${added} ${_plSk(added,'pohľadávka','pohľadávky','pohľadávok')} (spolu ${fabs(sum)}).`);
}

function _debtLinkAddRow(link={}){
  const names=_getAllSharedNames();
  const row=document.createElement('div');
  row.className='dl-row';
  row.style.cssText='background:var(--s2);border-radius:5px;padding:8px;display:flex;flex-direction:column;gap:5px';
  const personOpts=`<option value="">— vyber osobu —</option>`
    +names.map(n=>`<option value="${n}"${n===link.personName?' selected':''}>${n}</option>`).join('')
    +`<option value="__self__"${link.selfRefund?' selected':''}>↩ Vlastný účet (neminuté)</option>`;
  const _dlKey=link.selfRefund?'__self__':link.personName;
  const txOpts=_dlKey?_getDLTxOpts(_dlKey,link.expTxId):'';
  const hasLink=!!(link.expTxId&&_dlKey);
  row.innerHTML=`<div style="display:flex;gap:5px;align-items:center">
      <select class="mi dl-person" style="flex:1;margin-bottom:0" onchange="_onDLPerson(this)">${personOpts}</select>
      <button class="btn" onclick="this.closest('.dl-row').remove();_dlUpdateRemainder(TX.find(t=>t.id===detId));autoSaveDet()" style="padding:2px 6px;font-size:12px;flex-shrink:0">✕</button>
    </div>
    <select class="mi dl-tx" style="margin-bottom:0;display:${_dlKey?'block':'none'}" onchange="_onDLTx(this)">
      <option value="">— vyber pohľadávku —</option>${txOpts}
    </select>
    <div class="dl-amt-row" style="display:${hasLink?'flex':'none'};align-items:center;gap:6px">
      <span style="font-size:11px;color:var(--mu);flex-shrink:0">Suma vrátky</span>
      <input type="number" class="mi dl-amount" step="0.01" min="0" value="${link.amount||''}" placeholder="0.00"
        style="flex:1;font-family:var(--M);text-align:right;margin-bottom:0"
        oninput="_dlUpdateRemainder(TX.find(t=>t.id===detId));autoSaveDet()">
      <span style="font-size:11px;color:var(--mu)">€</span>
    </div>`;
  document.getElementById('md-dl-rows').appendChild(row);
}

function _getDLTxOpts(personName, selectedId=''){
  const isSelf = personName==='__self__';
  // Compute returned amounts from existing debtLinks (self-aware: selfRefund linky pod kľúčom __self__)
  const returned={};
  TX.forEach(t=>{
    if(t.amount<=0) return;
    getDebtLinks(t).forEach(l=>{
      const key=l.selfRefund?'__self__':l.personName;
      if(key!==personName) return;
      returned[l.expTxId]=(returned[l.expTxId]||0)+(typeof l.amount==='number'?l.amount:t.amount);
    });
  });
  return TX.filter(tx=>{
    if(tx.amount>=0) return false;
    if(isSelf){
      // Vlastný účet (neminuté): ponúkni VŠETKY výdavky (topup/výber nemusí byť zdieľaný), okrem už plne pokrytých
      const sr=returned[tx.id]||0;
      if(sr>=Math.abs(tx.amount)-0.01 && tx.id!==selectedId) return false;
      return true;
    }
    if(!tx.shared?.people?.some(p=>p.name===personName)) return false;
    const p=tx.shared.people.find(p=>p.name===personName);
    const share=p?.amount||0;
    const ret=returned[tx.id]||0;
    // Show if: no specific amount set (unspecified share), or not fully settled
    if(share>0.01 && ret>=share-0.01 && tx.id!==selectedId) return false;
    return true;
  })
    .sort((a,b)=>(eDate(b)||0)-(eDate(a)||0))
    .map(tx=>{
      const d=eDate(tx);const ds=d?d.getDate()+'.'+(d.getMonth()+1)+'.':'';
      const desc=(tx.merchantOverride||tx.merchant||tx.description||'—').slice(0,25);
      const p=tx.shared?.people?.find(p=>p.name===personName);
      const share=p?.amount||0;
      const ret=returned[tx.id]||0;
      let amtStr='';
      if(isSelf){
        // Vlastný účet: ukáž plnú sumu výdavku ako pomôcku (môže byť nezdieľaný)
        amtStr=' ('+fabs(Math.abs(tx.amount))+')';
      } else if(share>0.01){
        const rem=Math.max(0,share-ret);
        amtStr=ret>0.01?' ('+fabs(share)+', zostatok '+fabs(rem)+')':' ('+fabs(share)+')';
      }
      return`<option value="${tx.id}"${tx.id===selectedId?' selected':''}>${desc} · ${ds}${amtStr}</option>`;
    }).join('');
}

function _onDLPerson(sel){
  const row=sel.closest('.dl-row');
  const txSel=row.querySelector('.dl-tx');
  const amtRow=row.querySelector('.dl-amt-row');
  txSel.innerHTML=`<option value="">— vyber pohľadávku —</option>`+_getDLTxOpts(sel.value,'');
  txSel.style.display=sel.value?'block':'none';
  amtRow.style.display='none';
  autoSaveDet();
}

function _onDLTx(sel){
  const tx=TX.find(t=>t.id===detId);if(!tx)return;
  const row=sel.closest('.dl-row');
  const amtRow=row.querySelector('.dl-amt-row');
  const amtInp=row.querySelector('.dl-amount');
  if(sel.value){
    amtRow.style.display='flex';
    const personName=row.querySelector('.dl-person').value;
    const expTx=TX.find(t=>t.id===sel.value);
    const p=expTx?.shared?.people?.find(p=>p.name===personName);
    const def=p?.amount?Math.min(p.amount,tx.amount):tx.amount;
    amtInp.value=def.toFixed(2);
    amtInp.max=tx.amount.toFixed(2);
  } else { amtRow.style.display='none'; }
  _dlUpdateRemainder(tx);
  autoSaveDet();
}

function _dlUpdateRemainder(tx){
  if(!tx||tx.amount<=0)return;
  const total=tx.amount;
  const amtEls=[...document.querySelectorAll('.dl-amount')];
  // Editovateľný režim → čítaj živé inputy; kompaktný režim (veľa pohľadávok, bez inputov) → uložené debtLinks.
  const linked=amtEls.length ? amtEls.reduce((s,el)=>s+(parseFloat(el.value)||0),0) : debtLinkAmount(tx);
  const rem=Math.round((total-linked)*100)/100;
  const el=document.getElementById('md-dl-rem-info');
  const catSel=document.getElementById('md-cat');
  if(!el)return;
  if(rem>0.01){
    el.innerHTML=`Zostatok <strong style="color:var(--txt)">${fabs(rem)}</strong> → kategória`;
    if(catSel){catSel.disabled=false;catSel.style.opacity='';}
  } else if(rem<-0.01){
    el.innerHTML=`<span style="color:var(--red)">Prečerpané o ${fabs(-rem)}</span>`;
    if(catSel){catSel.disabled=true;catSel.style.opacity='0.35';}
  } else {
    el.innerHTML=`<span style="color:var(--grn)">✓ celá suma pokrytá vrátkami</span>`;
    if(catSel){catSel.disabled=true;catSel.style.opacity='0.35';}
  }
}

// ── Debt widget ──────────────────────────────────────────────────────────────
// ── Stav prepínača pohľadávok + bulk delenie ──
let _debtView=(()=>{try{return localStorage.getItem('fintb_debtView')||'person';}catch(e){return 'person';}})();
function toggleDebtView(v){ _debtView=v; try{localStorage.setItem('fintb_debtView',v);}catch(e){} renderDebtWidget(); }
function _debtExpand(id){ const e=document.getElementById(id); if(e) e.style.display=e.style.display==='none'?'block':'none'; }
function _dwBar(ret,owed){ const pct=owed>0?Math.min(100,Math.round(ret/owed*100)):0; return `<div class="dw-bar"><div style="width:${pct}%"></div></div>`; }
function _dwDate(d){ return d?d.getDate()+'.'+(d.getMonth()+1)+'.':''; }

// Zostaví zoznam zdieľaných výdavkov s vrátkami a zostatkami (zdieľaný základ pre obe zobrazenia)
function _debtExpenses(){
  const retMap={};
  TX.forEach(t=>{ if(t.amount<=0)return; getDebtLinks(t).forEach(l=>{ if(!l.expTxId||!l.personName)return;
    const k=l.expTxId+'::'+l.personName; retMap[k]=(retMap[k]||0)+(typeof l.amount==='number'?l.amount:Math.abs(t.amount)); }); });
  const exps=[];
  TX.forEach(tx=>{ if(!tx.shared?.people?.length)return;
    const desc=tx.merchantOverride||tx.merchant||tx.description||'—'; const date=eDate(tx);
    const people=tx.shared.people.filter(p=>p.name).map(p=>{ const owed=p.amount||0; const ret=retMap[tx.id+'::'+p.name]||0; return {name:p.name,owed,ret,remaining:Math.max(0,owed-ret)}; });
    const owed=people.reduce((s,p)=>s+p.owed,0), ret=people.reduce((s,p)=>s+Math.min(p.owed,p.ret),0), remaining=people.reduce((s,p)=>s+p.remaining,0);
    exps.push({id:tx.id,desc,date,people,owed,ret,remaining});
  });
  return exps;
}

function renderDebtWidget(){
  const widget=document.getElementById('debt-widget'); if(!widget)return;
  const exps=_debtExpenses();
  if(!exps.length){ widget.style.display='none'; return; }
  widget.style.display='block';
  const grandRemaining=exps.reduce((s,e)=>s+e.remaining,0);
  const tot=document.getElementById('debt-total');
  if(tot) tot.innerHTML = grandRemaining>0.01 ? `Dlhujú mi <span style="color:var(--acc2)">${fabs(grandRemaining)}</span>` : '<span style="color:var(--grn)">✓ Vyrovnané</span>';
  document.querySelectorAll('#debt-view-toggle button').forEach(b=>b.classList.toggle('on',b.dataset.v===_debtView));
  const list=document.getElementById('debt-list'); if(!list) return;
  list.innerHTML = _debtView==='expense' ? _renderDebtByExpense(exps) : _renderDebtByPerson(exps);
}

function _renderDebtByPerson(exps){
  const ppl={};
  exps.forEach(e=>e.people.forEach(p=>{
    if(!ppl[p.name]) ppl[p.name]={name:p.name,owed:0,ret:0,remaining:0,items:[]};
    const o=ppl[p.name]; o.owed+=p.owed; o.ret+=Math.min(p.owed,p.ret); o.remaining+=p.remaining;
    o.items.push({expId:e.id,desc:e.desc,date:e.date,owed:p.owed,ret:Math.min(p.owed,p.ret),remaining:p.remaining});
  }));
  const arr=Object.values(ppl);
  const out=arr.filter(p=>p.remaining>0.01).sort((a,b)=>b.remaining-a.remaining);
  const settled=arr.filter(p=>p.remaining<=0.01);
  const itemRow=it=>`<div class="dw-item">
      <span style="color:${it.remaining<=0.01?'var(--grn)':'var(--mu)'};flex-shrink:0">${it.remaining<=0.01?'✓':'○'}</span>
      <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer" onclick="cm('m-det');setTimeout(()=>openDet('${it.expId}'),50)">${esc(it.desc)}</span>
      <span style="color:var(--mu);font-size:10px;flex-shrink:0">${_dwDate(it.date)}</span>
      <span style="font-family:var(--M);flex-shrink:0;color:${it.remaining<=0.01?'var(--grn)':'var(--acc2)'}">${it.remaining<=0.01?fabs(it.owed):fabs(it.remaining)}</span>
    </div>`;
  let html=out.map(p=>{ const safe='dpp_'+p.name.replace(/[^a-zA-Z0-9]/g,'_');
    return `<div class="dw-card">
      <div class="dw-head" onclick="_debtExpand('${safe}')">
        <span class="dw-name">${esc(p.name)}</span>
        <span><span class="dw-remain">${fabs(p.remaining)}</span> <span style="color:var(--mu);font-size:10px">▾</span></span>
      </div>
      ${_dwBar(p.ret,p.owed)}
      <div class="dw-sub">vrátených ${fabs(p.ret)} z ${fabs(p.owed)}${p.ret>0.01?` · zostáva ${fabs(p.remaining)}`:''}</div>
      <div id="${safe}" style="display:none;margin-top:6px">${p.items.map(itemRow).join('')}</div>
    </div>`; }).join('');
  if(out.length===0) html=`<div style="text-align:center;padding:14px;color:var(--grn);font-size:12px">✓ Všetky pohľadávky sú vyrovnané</div>`;
  if(settled.length){
    html+=`<div class="dw-settled-grp"><div class="dw-settled-hd" onclick="_debtExpand('dw-settled-p')">✓ Vyrovnané (${settled.length}) ▾</div>
      <div id="dw-settled-p" style="display:none">${settled.map(p=>`<div class="dw-card settled">
        <div class="dw-head" onclick="_debtExpand('s_${p.name.replace(/[^a-zA-Z0-9]/g,'_')}')">
          <span class="dw-name">${esc(p.name)} <span style="color:var(--grn);font-size:11px">✓</span></span>
          <span style="color:var(--mu);font-size:10px">${fabs(p.owed)} ▾</span></div>
        <div id="s_${p.name.replace(/[^a-zA-Z0-9]/g,'_')}" style="display:none;margin-top:6px">${p.items.map(itemRow).join('')}</div>
      </div>`).join('')}</div></div>`;
  }
  return html;
}

function _renderDebtByExpense(exps){
  const out=exps.filter(e=>e.remaining>0.01).sort((a,b)=>b.remaining-a.remaining);
  const settled=exps.filter(e=>e.remaining<=0.01);
  const personRow=p=>`<div class="dw-item">
      <span style="color:${p.remaining<=0.01?'var(--grn)':'var(--mu)'};flex-shrink:0">${p.remaining<=0.01?'✓':'○'}</span>
      <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.name)}</span>
      <span style="font-family:var(--M);flex-shrink:0;color:${p.remaining<=0.01?'var(--grn)':'var(--acc2)'}">${p.remaining<=0.01?fabs(p.owed):fabs(p.remaining)}</span>
    </div>`;
  const card=e=>{ const safe='dpe_'+e.id.replace(/[^a-zA-Z0-9]/g,'_'); const sett=e.remaining<=0.01;
    return `<div class="dw-card${sett?' settled':''}">
      <div class="dw-head" onclick="_debtExpand('${safe}')">
        <span class="dw-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer" onclick="event.stopPropagation();cm('m-det');setTimeout(()=>openDet('${e.id}'),50)">${esc(e.desc)} <span style="color:var(--mu);font-size:10px;font-weight:400">${_dwDate(e.date)}</span></span>
        <span>${sett?`<span style="color:var(--grn);font-size:11px">✓</span>`:`<span class="dw-remain">${fabs(e.remaining)}</span>`} <span style="color:var(--mu);font-size:10px">▾</span></span>
      </div>
      ${sett?'':_dwBar(e.ret,e.owed)}
      ${sett?'':`<div class="dw-sub">vrátených ${fabs(e.ret)} z ${fabs(e.owed)}</div>`}
      <div id="${safe}" style="display:none;margin-top:6px">${e.people.map(personRow).join('')}</div>
    </div>`; };
  let html=out.map(card).join('');
  if(out.length===0) html=`<div style="text-align:center;padding:14px;color:var(--grn);font-size:12px">✓ Všetky pohľadávky sú vyrovnané</div>`;
  if(settled.length){
    html+=`<div class="dw-settled-grp"><div class="dw-settled-hd" onclick="_debtExpand('dw-settled-e')">✓ Vyrovnané (${settled.length}) ▾</div>
      <div id="dw-settled-e" style="display:none">${settled.map(card).join('')}</div></div>`;
  }
  return html;
}

// ════════ HROMADNÉ DELENIE (bulk shared) ════════
let _bsPeople=[];
function openBulkShare(){
  if(!bulkSelected.size) return;
  const exp=[...bulkSelected].map(id=>TX.find(t=>t.id===id)).filter(t=>t&&t.amount<0);
  if(!exp.length){ alert('Vo výbere nie sú žiadne výdavky (príjmy sa nedajú zdieľať).'); return; }
  let last=[]; try{ last=JSON.parse(localStorage.getItem('fintb_bsPeople')||'[]'); }catch(e){}
  _bsPeople = (last&&last.length)? last.map(n=>({name:n,weight:''})) : [{name:'',weight:''},{name:'',weight:''}];
  const eq=document.querySelector('input[name="bs-method"][value="equal"]'); if(eq) eq.checked=true;
  const im=document.getElementById('bs-include-me'); if(im) im.checked=true;
  const totAbs=exp.reduce((s,t)=>s+Math.abs(t.amount),0);
  document.getElementById('bs-info').textContent=`Rozdelíš ${exp.length} ${_plSk(exp.length,'výdavok','výdavky','výdavkov')} (spolu ${fabs(totAbs)}) medzi zadané osoby. Tvoj podiel zostáva tvojím nákladom.`;
  bsRenderPeople();
  _bsToggleMe();
  document.getElementById('m-bulk-share').classList.add('on');
}
function bsAddPerson(){ _bsPeople.push({name:'',weight:''}); bsRenderPeople(); }
function _bsMethod(){ return document.querySelector('input[name="bs-method"]:checked')?.value||'equal'; }
function _bsToggleMe(){ const m=_bsMethod(); const row=document.getElementById('bs-includeme-row'); if(row) row.style.display=m==='custom'?'none':'flex'; }
function bsRenderPeople(){
  const host=document.getElementById('bs-people'); if(!host) return;
  const custom=_bsMethod()==='custom';
  host.innerHTML=_bsPeople.map((p,i)=>`<div class="bs-row" style="display:flex;gap:6px;align-items:center;margin-bottom:6px">
      <input type="text" class="bs-name inp" value="${esc(p.name||'')}" placeholder="Meno osoby" style="flex:1;min-width:0;font-size:12px;background:var(--s1);border:1px solid var(--bd);color:var(--txt);border-radius:5px;padding:6px 9px" oninput="_bsPeople[${i}].name=this.value">
      ${custom?`<input type="number" class="bs-weight inp" value="${esc(p.weight||'')}" placeholder="%" min="0" max="100" step="1" style="width:62px;font-size:12px;text-align:right;background:var(--s1);border:1px solid var(--bd);color:var(--txt);border-radius:5px;padding:6px 7px" oninput="_bsPeople[${i}].weight=this.value"><span style="font-size:11px;color:var(--mu);flex-shrink:0">%</span>`:''}
      <button class="btn" onclick="_bsPeople.splice(${i},1);bsRenderPeople()" style="padding:4px 9px;color:var(--red);border-color:var(--red);flex-shrink:0;font-size:12px">✕</button>
    </div>`).join('');
}
function _computeBulkShares(absAmt, people, method, includeMe){
  const n=people.length; if(!n) return [];
  let amts;
  if(method==='custom'){
    amts=people.map(p=>{ const pct=Math.max(0,parseFloat(p.weight)||0); return Math.round(absAmt*pct/100*100)/100; });
  } else {
    const shares=n+(includeMe?1:0); const per=absAmt/shares;
    amts=people.map(()=>Math.round(per*100)/100);
    if(!includeMe){ const sum=amts.reduce((s,a)=>s+a,0); amts[n-1]=Math.round((amts[n-1]+(absAmt-sum))*100)/100; }
  }
  return people.map((p,i)=>({name:p.name, amount:amts[i]}));
}
function applyBulkShare(){
  const exp=[...bulkSelected].map(id=>TX.find(t=>t.id===id)).filter(t=>t&&t.amount<0);
  if(!exp.length){ alert('Vo výbere nie sú žiadne výdavky.'); return; }
  const method=_bsMethod(); const includeMe=document.getElementById('bs-include-me').checked;
  const people=_bsPeople.map(p=>({name:(p.name||'').trim(),weight:p.weight})).filter(p=>p.name);
  if(!people.length){ alert('Zadaj aspoň jednu osobu.'); return; }
  if(method==='custom'){ const sum=people.reduce((s,p)=>s+(parseFloat(p.weight)||0),0);
    if(sum>100.01){ alert('Súčet podielov presahuje 100 %.'); return; }
    if(sum<=0){ alert('Zadaj podiely (%).'); return; } }
  const already=exp.filter(t=>t.shared?.people?.length).length;
  if(already && !confirm(`${already} z vybraných výdavkov už má zdieľanie. Prepísať ho?`)) return;
  let applied=0;
  exp.forEach(tx=>{
    const shares=_computeBulkShares(Math.abs(tx.amount),people,method,includeMe).filter(s=>s.amount>0.005);
    tx.shared = shares.length?{people:shares}:undefined; if(shares.length) applied++;
  });
  try{ localStorage.setItem('fintb_bsPeople', JSON.stringify(people.map(p=>p.name))); }catch(e){}
  saveD();
  cm('m-bulk-share');
  if(bulkMode) toggleBulkMode();
  renderTxPage(); renderDebtWidget();
  alert(`✓ Rozdelené: ${applied} ${_plSk(applied,'výdavok','výdavky','výdavkov')} medzi ${people.length} ${_plSk(people.length,'osobu','osoby','osôb')}.`);
}

