// ==================== THEME ====================
function toggleTheme(){
  const isLight=document.body.classList.toggle('light');
  document.getElementById('theme-btn').textContent=isLight?'🌞':'🌙';
  Store.set('theme',isLight?'light':'dark');
}
async function loadTheme(){
  const t=await Store.get('theme');
  if(t==='light'){document.body.classList.add('light');document.getElementById('theme-btn').textContent='🌞';}
}

// ==================== BADGES ====================
function updateBadges(){
  const uncat=TX.filter(t=>t.amount<0&&(t.category===null||t.category===undefined||t.category===''));
  const el=document.getElementById('badge-uncat');
  if(el){el.textContent=uncat.length;el.style.display='none';}


  // Budget warnings
  const now=new Date();const mon=mKey(now);
  const mTx=TX.filter(t=>t.date&&mKey(eDate(t))===mon&&t.amount<0);
  const bc={};mTx.forEach(t=>{getTxCatAmounts(t).forEach(({category,amount})=>{if(amount<0)bc[category]=(bc[category]||0)+Math.abs(amount);});});
  const overBudget=getCatD().filter(c=>{const b=budgets[`${mon}_${c.id}`];return b&&bc[c.id]&&(bc[c.id]/b)>=0.8;});
  const eb=document.getElementById('badge-budget');
  if(eb){eb.textContent=overBudget.length;eb.style.display=overBudget.length?'':'none';}
  renderDebtWidget();
}

