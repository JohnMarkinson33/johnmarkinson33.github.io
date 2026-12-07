// ==================== INIT ====================
// PWA install prompt (Android Chrome)
let _installPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  _installPrompt = e;
  const banner = document.getElementById('install-banner');
  if (banner) banner.classList.add('on');
});
document.getElementById('install-btn')?.addEventListener('click', async () => {
  if (!_installPrompt) return;
  _installPrompt.prompt();
  const { outcome } = await _installPrompt.userChoice;
  _installPrompt = null;
  dismissInstall();
});
window.addEventListener('appinstalled', () => dismissInstall());
function dismissInstall(){
  const b = document.getElementById('install-banner');
  if (b) b.classList.remove('on');
}

document.addEventListener('click',e=>{
  const picker=document.getElementById('f-date-picker');
  if(picker&&picker.style.display!=='none'&&!e.target.closest('#f-date-picker')&&!e.target.closest('#f-date-btn'))
    picker.style.display='none';
});
document.querySelectorAll('.modal-bg').forEach(bg=>bg.addEventListener('click',e=>{if(e.target===bg)bg.classList.remove('on');}));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape') document.querySelectorAll('.modal-bg.on').forEach(m=>m.classList.remove('on'));
  if(document.getElementById('m-det')?.classList.contains('on')){
    if(e.key==='ArrowRight'){e.preventDefault();detNav(1);}
    if(e.key==='ArrowLeft'){e.preventDefault();detNav(-1);}
  }
});


// ==================== GLOBÁLNY ERROR OVERLAY (B15) ====================
// Pri runtime chybe v renderi ostávala prázdna sekcia bez stopy (na PWA bez devtools
// nediagnostikovateľné). Toto ukáže chybu + tlačidlo Kopírovať na poslanie.
function _showErrOverlay(msg, src){
  try{ localStorage.setItem('fintb_lasterr', JSON.stringify({msg, src, t:new Date().toISOString(), v:document.querySelector('.logo span:last-child')?.textContent||''})); }catch(_){}
  if(document.getElementById('err-overlay')) return; // jeden naraz
  const full='finTB chyba ['+(new Date().toLocaleString('sk-SK'))+']\n'+msg+(src?'\n'+src:'');
  const d=document.createElement('div');
  d.id='err-overlay';
  d.style.cssText='position:fixed;bottom:0;left:0;right:0;background:#c0392b;color:#fff;padding:12px 14px;z-index:99999;font-size:12px;font-family:var(--M,monospace);box-shadow:0 -4px 16px rgba(0,0,0,.4);display:flex;gap:10px;align-items:flex-start';
  const txt=document.createElement('div');
  txt.style.cssText='flex:1;word-break:break-word;line-height:1.4';
  txt.innerHTML='<b>⚠ Chyba v aplikácii</b><br>'+esc(msg)+(src?'<br><span style="opacity:.7;font-size:10px">'+esc(src)+'</span>':'');
  const btns=document.createElement('div');
  btns.style.cssText='display:flex;flex-direction:column;gap:6px;flex-shrink:0';
  const mk=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.style.cssText='background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.5);color:#fff;border-radius:5px;padding:4px 10px;cursor:pointer;font-size:11px;white-space:nowrap';b.onclick=fn;return b;};
  btns.appendChild(mk('Kopírovať',()=>{(navigator.clipboard?.writeText(full)||Promise.reject()).then(()=>{}).catch(()=>{const ta=document.createElement('textarea');ta.value=full;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');}catch(_){}ta.remove();});}));
  btns.appendChild(mk('Zavrieť',()=>d.remove()));
  d.appendChild(txt); d.appendChild(btns);
  (document.body||document.documentElement).appendChild(d);
}
window.addEventListener('error', e=>{ _showErrOverlay(e.message||'Neznáma chyba', (e.filename?e.filename.split('/').pop():'')+(e.lineno?':'+e.lineno:'')); });
window.addEventListener('unhandledrejection', e=>{ _showErrOverlay('Promise: '+((e.reason&&(e.reason.message||e.reason))||'odmietnutá'), ''); });

