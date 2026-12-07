// ==================== DETAIL SWIPE / KEYBOARD NAV ====================
let _detSwipeX0 = null;

function _initDetSwipe() {
  const inner = document.getElementById('modal-det-inner');
  if (!inner) return;
  inner.addEventListener('touchstart', e => { _detSwipeX0 = e.touches[0].clientX; }, {passive:true});
  inner.addEventListener('touchend', e => {
    if (_detSwipeX0 === null) return;
    const dx = _detSwipeX0 - e.changedTouches[0].clientX;
    _detSwipeX0 = null;
    if (Math.abs(dx) < 50) return; // threshold px
    detNav(dx > 0 ? 1 : -1); // swipe left → next, swipe right → prev
  });
}

function detNav(dir) {
  if (!detId || !fTx.length) return;
  const idx = fTx.findIndex(t => t.id === detId);
  if (idx < 0) return;
  const next = idx + dir;
  if (next < 0 || next >= fTx.length) return;
  openDet(fTx[next].id);
}

