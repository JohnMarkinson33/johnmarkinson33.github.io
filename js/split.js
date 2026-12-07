// ==================== SPLIT TRANSACTIONS ====================
let _splitTxId = null;
// v171: rovnaký editor beží v modáli (m-split, zo zoznamu) aj inline v detaile (md-split-*)
let _splitInDet = false;
const _spEl = n => document.getElementById((_splitInDet ? 'md-' : '') + n);

function openSplitModal(txId, inDet) {
  _splitTxId = txId;
  _splitInDet = !!inDet;
  const tx = TX.find(t => t.id === txId);
  if (!tx) return;
  const isExp = tx.amount < 0;
  const fullTotal = Math.abs(tx.amount);
  // If tx has debtLink, the splittable amount is only the remainder
  const effectiveTotal = splittableTotal(tx);
  const linkedAmt = fullTotal - effectiveTotal;
  const lbl = _spEl('split-total-lbl');
  lbl.textContent = (isExp ? '-' : '+') + effectiveTotal.toFixed(2) + ' €';
  if (linkedAmt > 0.01) {
    lbl.innerHTML += ` <span style="font-size:10px;color:var(--mu)">(${fabs(linkedAmt)} vrátky pohľadávok)</span>`;
  }
  // Pre-existing splits inconsistency warning
  if (tx.splits?.length) {
    const splitsSum = tx.splits.reduce((s,sp)=>s+Math.abs(sp.amount),0);
    if (splitsSum > effectiveTotal + 0.01) {
      lbl.innerHTML += ` <span style="font-size:10px;color:var(--red)">⚠ splits presahujú o ${fabs(splitsSum-effectiveTotal)}</span>`;
    }
  }
  const existing = tx.splits?.length ? tx.splits : [
    { category: tx.category || null, amount: null },
    { category: null, amount: null }
  ];
  splitRenderRows(existing.map(s => ({ category: s.category, amount: s.amount !== null ? Math.abs(s.amount) : '' })));
  splitUpdateRemainder();
  if (_splitInDet) { const cb = _spEl('split-clear-btn'); if (cb) cb.style.display = tx.splits?.length ? '' : 'none'; }
  else document.getElementById('m-split').classList.add('on');
}

function splitRenderRows(rows) {
  const cats = getCatD();
  _spEl('split-rows').innerHTML = rows.map((r, i) =>
    `<div class="split-row" style="display:flex;gap:6px;align-items:center;margin-bottom:2px">
      <select class="mi det-sel split-cat" style="flex:1;min-width:0;margin-bottom:0" onchange="splitUpdateRemainder()">
        <option value=""${!r.category?' selected':''}>— Nezaradené</option>
        ${cats.map(c=>`<option value="${c.id}"${r.category===c.id?' selected':''}>${c.l}</option>`).join('')}
      </select>
      <input type="number" class="mi split-amt" step="0.01" min="0" placeholder="0.00"
        value="${r.amount!==''&&r.amount!==null?Number(r.amount).toFixed(2):''}"
        style="width:95px;font-family:var(--M);text-align:right;margin-bottom:0"
        oninput="splitUpdateRemainder()">
      <span style="font-size:11px;color:var(--mu);flex-shrink:0">€</span>
      <button class="btn" onclick="splitRemoveRow(${i})" style="padding:3px 8px;font-size:12px;flex-shrink:0">✕</button>
    </div>`
  ).join('');
}

function splitGetRows() {
  return [..._spEl('split-rows').querySelectorAll('.split-row')].map(row => ({
    category: row.querySelector('.split-cat').value || null,
    amount: parseFloat(row.querySelector('.split-amt').value) || 0
  }));
}

function splitUpdateRemainder() {
  const tx = TX.find(t => t.id === _splitTxId);
  if (!tx) return;
  const total = splittableTotal(tx); // suma na rozdelenie (plná pre výdavok; zvyšok pre debtLink príjem)
  const rows = splitGetRows();
  const used = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const rem = Math.round((total - used) * 100) / 100;
  const el = _spEl('split-remainder');
  const btn = _spEl('split-save-btn');
  if (Math.abs(rem) < 0.01) {
    el.innerHTML = `<span style="color:var(--grn)">✓ Zostatok: 0.00 €</span>`;
    btn.disabled = rows.length < 2;
  } else {
    el.innerHTML = `<span style="color:var(--red)">Zostatok: ${rem > 0 ? '-' : '+'}${Math.abs(rem).toFixed(2)} €</span>`;
    btn.disabled = true;
  }
}

function splitAddRow() {
  const rows = splitGetRows();
  rows.push({ category: null, amount: '' });
  splitRenderRows(rows);
  splitUpdateRemainder();
}

// 2a: rozdelí efektívnu sumu rovnomerne medzi všetky riadky; posledný dostane zvyšok,
// takže súčet presne sedí (žiadny zaokrúhľovací rozdiel na centy). Kategórie ostávajú.
function splitDivideEqually() {
  const tx = TX.find(t => t.id === _splitTxId);
  if (!tx) return;
  const total = Math.abs(txMyAmount(tx));
  const rows = splitGetRows();
  const n = rows.length;
  if (n < 1) return;
  const per = Math.floor((total / n) * 100) / 100;
  let assigned = 0;
  rows.forEach((r, i) => {
    if (i === n - 1) r.amount = Math.round((total - assigned) * 100) / 100;
    else { r.amount = per; assigned += per; }
  });
  splitRenderRows(rows.map(r => ({ category: r.category, amount: r.amount })));
  splitUpdateRemainder();
}

function splitRemoveRow(idx) {
  const rows = splitGetRows();
  rows.splice(idx, 1);
  splitRenderRows(rows);
  splitUpdateRemainder();
}

function splitSave() {
  const tx = TX.find(t => t.id === _splitTxId);
  if (!tx) return;
  const sign = tx.amount < 0 ? -1 : 1;
  const rows = splitGetRows();
  tx.splits = rows.map(r => ({ category: r.category, amount: sign * Math.abs(r.amount) }));
  tx.category = null;
  _returnMap = null; _selfRefundMap = null; _notSpendSet = null;
  saveD(); renderTx(); updateBadges();
  if (!_splitInDet) cm('m-split');
  if(detId===_splitTxId && document.getElementById('m-det').classList.contains('on')) openDet(detId);
}

function splitClearSplits() {
  const tx = TX.find(t => t.id === _splitTxId);
  if (!tx) return;
  // v detaile je to výslovné tlačidlo v paneli a split sa dá hneď zadať znova → bez confirm
  if (!_splitInDet && !confirm('Zrušiť split a vrátiť sa na jednu kategóriu?')) return;
  // splitSave vynuloval kategóriu → vráť kategóriu najväčšej časti, nech tx neostane Nezaradená
  if (!tx.category && tx.splits?.length) {
    const top = tx.splits.reduce((a, b) => Math.abs(b.amount) > Math.abs(a.amount) ? b : a);
    if (top.category) tx.category = top.category;
  }
  delete tx.splits;
  _returnMap = null; _selfRefundMap = null; _notSpendSet = null;
  saveD(); renderTx(); updateBadges();
  if (!_splitInDet) cm('m-split');
  if(detId===_splitTxId && document.getElementById('m-det').classList.contains('on')) openDet(detId);
}

function _cpSplit() {
  const id = _cpTxId; // capture before closeCatPicker nulls it
  closeCatPicker();
  openSplitModal(id);
}

function closeCatPicker() {
  document.getElementById('cat-picker').style.display = 'none';
  _cpTxId = null;
}

document.addEventListener('click', e => {
  const p = document.getElementById('cat-picker');
  if (p && p.style.display !== 'none' && !p.contains(e.target)) closeCatPicker();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCatPicker(); });
document.addEventListener('scroll', e => {
  const p = document.getElementById('cat-picker');
  if (p && p.style.display !== 'none' && !p.contains(e.target)) closeCatPicker();
}, {capture:true, passive:true});
