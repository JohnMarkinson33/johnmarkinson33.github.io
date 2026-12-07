// ==================== BUDGET ====================

// ── BUDGET VISUALIZATION ─────────────────────────────────────────────────────
function getLimitForCat(catId, type){
  const l=budgetLimits.find(l=>l.catId===catId&&l.type===type);
  return l?l.amount:0;
}

function getBudgetAnalytics(catId, selectedMon){
  const now=new Date();
  // Build 6-month sparkline ending at selectedMon (or current month)
  let refDate;
  if(selectedMon){
    const [sy,sm]=selectedMon.split('-').map(Number);
    refDate=new Date(sy,sm-1,1);
  } else {
    refDate=new Date(now.getFullYear(),now.getMonth(),1);
  }
  const months=[];
  for(let i=5;i>=0;i--){
    const d=new Date(refDate.getFullYear(),refDate.getMonth()-i,1);
    months.push(mKey(d));
  }
  const monthlySpend=months.map(m=>
    TX.filter(t=>t.date&&mKey(eDate(t))===m&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t))
      .reduce((s,t)=>s+getTxCatAmounts(t).filter(({category,amount})=>category===catId&&amount<0).reduce((ss,{amount})=>ss+Math.abs(amount),0),0)
  );
  const selMon=months[5]; // the selected (or current) month
  const prevMon=months[4];
  const curSpend=monthlySpend[5]; // spend in selected month
  const prevSpend=monthlySpend[4];
  const trend=prevSpend>0?((curSpend-prevSpend)/prevSpend*100):null;

  // Prediction only relevant for current month
  const isActualCurrentMonth=selMon===mKey(now);
  const dayOfMonth=isActualCurrentMonth?now.getDate():0;
  const daysInMonth=new Date(refDate.getFullYear(),refDate.getMonth()+1,0).getDate();
  let predicted=0;
  if(isActualCurrentMonth&&dayOfMonth>0){
    const last4=monthlySpend.slice(1,5).filter(v=>v>0);
    if(last4.length>=2){
      const last4Months=months.slice(1,5).filter((_,i)=>monthlySpend.slice(1,5)[i]>0);
      const last4DaysTotal=last4Months.reduce((s,m)=>{const[yr,mo]=m.split('-').map(Number);return s+new Date(yr,mo,0).getDate();},0);
      const avgDailyLast4=last4DaysTotal>0?last4.reduce((s,v)=>s+v,0)/last4DaysTotal:0;
      const curDailyPace=curSpend/dayOfMonth;
      predicted=(avgDailyLast4*0.7+curDailyPace*0.3)*daysInMonth;
    } else {
      predicted=(curSpend/dayOfMonth)*daysInMonth;
    }
  }

  // YoY: compare selMon vs same month last year
  const [selY,selMo]=selMon.split('-').map(Number);
  const lastYearMon=`${selY-1}-${String(selMo).padStart(2,'0')}`;
  const lastYearSpend=TX.filter(t=>t.date&&mKey(eDate(t))===lastYearMon&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t))
    .reduce((s,t)=>s+getTxCatAmounts(t).filter(({category,amount})=>category===catId&&amount<0).reduce((ss,{amount})=>ss+Math.abs(amount),0),0);
  const yoyDiff=lastYearSpend>0?(lastYearSpend-curSpend):null;
  const yoyPct=lastYearSpend>0?((curSpend-lastYearSpend)/lastYearSpend*100):null;

  const curYear=refDate.getFullYear();
  const yearlySpend=TX.filter(t=>t.date&&eDate(t).getFullYear()===curYear&&!isCCRepayment(t)&&!t.excluded&&_inAnScope(t))
    .reduce((s,t)=>s+getTxCatAmounts(t).filter(({category,amount})=>category===catId&&amount<0).reduce((ss,{amount})=>ss+Math.abs(amount),0),0);
  const yearlyLimit=getLimitForCat(catId,'yearly');

  return{monthlySpend,months,curSpend,prevSpend,trend,predicted,
    lastYearSpend,lastYearMon,yoyDiff,yoyPct,yearlySpend,yearlyLimit,
    daysInMonth,dayOfMonth,isActualCurrentMonth};
}

function sparklineSVG(vals,color,w=60,h=24){
  if(!vals||vals.length<2)return'';
  const mx=Math.max(...vals,1);
  const pts=vals.map((v,i)=>`${i/(vals.length-1)*w},${h-1-(v/mx)*(h-3)}`).join(' ');
  return`<svg width="${w}" height="${h}" style="display:block;margin:4px auto 0">
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="${(vals.length-1)/(vals.length-1)*w}" cy="${h-1-(vals[vals.length-1]/mx)*(h-3)}" r="2.5" fill="${color}"/>
  </svg>`;
}

// ===================== FLEX BUDGET =====================

let bgMode='flex'; // 'flex' | 'classic'
let bgFlexView='actual'; // 'actual' | 'planned' — summary bar mode

function setBgMode(mode,btn){
  bgMode=mode;
  document.querySelectorAll('#bg-mode-flex,#bg-mode-classic').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  renderBudget();
}
function setBgFlexView(v,btn){
  bgFlexView=v;
  document.querySelectorAll('#bg-fv-actual,#bg-fv-planned').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  renderFlexBudget();
}

