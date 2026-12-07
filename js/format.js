// ==================== FORMAT ====================
function fe(n) { const s=(n<0?'-':'')+Math.abs(n).toFixed(2).replace('.',','); return s.replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' €'; }
function fabs(n) { return Math.abs(n).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' €'; }
// HTML-escape pre TEXTOVÝ OBSAH medzi tagmi
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
// Escape pre JS string vnorený v double-quoted HTML atribúte (onclick="fn('...')"):
// JS-escape (\\ ' newline) + HTML-escape znakov, čo by predčasne ukončili atribút (" < > &)
function escA(s){ return String(s==null?'':s).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\n/g,'\\n').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function fd(d) { return d ? `${d.getDate()}.${d.getMonth()+1}.${d.getFullYear()}` : ''; }

