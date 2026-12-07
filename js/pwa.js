// ── PWA: service worker + inštalácia ────────────────────────────────────────
// POZOR: SW MUSÍ byť samostatný súbor (sw.js) na rovnakej doméne.
// Blob/inline SW Chrome odmieta → appka sa potom nedá nainštalovať.
// Na hostingu musia ležať vedľa index.html: manifest.json, sw.js,
// icon-192.png, icon-512.png, icon-maskable-512.png
(function(){
  if(!('serviceWorker' in navigator)) return;
  if(!location.protocol.startsWith('http')) return; // file:// → SW nefunguje (a netreba)
  window.addEventListener('load', function(){
    navigator.serviceWorker.register('./sw.js').catch(function(e){
      console.warn('finTB: registrácia service workera zlyhala →', e && e.message);
    });
  });
})();

// Vlastné tlačidlo inštalácie (Chrome vyvolá beforeinstallprompt len keď sú
// splnené podmienky: HTTPS + platný manifest + bežiaci SW s fetch handlerom)
let _pwaPrompt = null;
window.addEventListener('beforeinstallprompt', function(e){
  e.preventDefault();
  _pwaPrompt = e;
  const b=document.getElementById('pwa-install-btn'); if(b) b.style.display='';
});
async function pwaInstall(){
  const b=document.getElementById('pwa-install-btn');
  if(!_pwaPrompt){ alert('Inštalácia nie je dostupná.\n\nSkús menu Chrome (⋮) → „Pridať na plochu" / „Inštalovať aplikáciu".'); return; }
  _pwaPrompt.prompt();
  try{ await _pwaPrompt.userChoice; }catch(e){}
  _pwaPrompt=null;
  if(b) b.style.display='none';
}
window.addEventListener('appinstalled', function(){
  _pwaPrompt=null;
  const b=document.getElementById('pwa-install-btn'); if(b) b.style.display='none';
});

// ── PWA diagnostika: ukáže presne, ktorá podmienka inštalácie zlyháva ──
async function pwaDiag(){
  const m=document.getElementById('m-pwa'); if(m) m.classList.add('on');
  const body=document.getElementById('pwa-diag-body'); if(!body) return;
  body.innerHTML='Kontrolujem…';
  const L=[]; const add=(ok,label,detail)=>L.push({ok,label,detail:detail||''});

  add(location.protocol==='https:'||location.hostname==='localhost','HTTPS',location.protocol+'//'+location.host);

  const ml=document.querySelector('link[rel="manifest"]');
  add(!!ml,'Manifest <link> v HTML', ml?ml.getAttribute('href'):'CHÝBA');

  let mf=null;
  if(ml){
    try{
      const r=await fetch(ml.href,{cache:'no-store'});
      add(r.ok,'manifest.json na serveri','HTTP '+r.status);
      if(r.ok){ try{ mf=await r.json(); }catch(e){ add(false,'manifest.json je platný JSON', e.message); } }
    }catch(e){ add(false,'manifest.json na serveri','chyba: '+e.message); }
  }
  if(mf){
    add(!!(mf.name||mf.short_name),'manifest: name', mf.name||mf.short_name||'chýba');
    add(['standalone','fullscreen','minimal-ui'].includes(mf.display),'manifest: display', mf.display||'chýba');
    const ic=mf.icons||[];
    add(ic.some(i=>String(i.sizes).includes('192'))&&ic.some(i=>String(i.sizes).includes('512')),'manifest: ikony 192 + 512', ic.map(i=>i.sizes).join(', ')||'žiadne');
    for(const i of ic){
      try{ const ir=await fetch(new URL(i.src, ml.href).href,{cache:'no-store'}); add(ir.ok,'ikona '+i.sizes+' stiahnuteľná','HTTP '+ir.status); }
      catch(e){ add(false,'ikona '+i.sizes+' stiahnuteľná','chyba: '+e.message); }
    }
  }

  try{ const r=await fetch('./sw.js',{cache:'no-store'}); add(r.ok,'sw.js na serveri','HTTP '+r.status+(r.ok?'':' → SÚBOR CHÝBA!')); }
  catch(e){ add(false,'sw.js na serveri','chyba: '+e.message); }

  if('serviceWorker' in navigator){
    try{
      const reg=await navigator.serviceWorker.getRegistration();
      if(reg) add(!!reg.active,'Service worker beží', (reg.active?'aktívny':(reg.installing?'inštaluje sa…':'čaká'))+' · scope: '+reg.scope);
      else add(false,'Service worker beží','NIE JE registrovaný — Android Chrome ho vyžaduje!');
      // Kontroluje SW túto stránku? (bez toho Chrome installability nevyhodnotí)
      add(!!navigator.serviceWorker.controller,'SW kontroluje túto stránku',
          navigator.serviceWorker.controller?'áno':'NIE — načítaj stránku ešte raz (Ctrl/⟳)');
    }catch(e){ add(false,'Service worker beží','chyba: '+e.message); }
  } else add(false,'Service worker podporovaný','prehliadač nepodporuje');

  // Obsah cache — ak je prázdna, SW cachovanie zlyhalo
  try{
    const ks=await caches.keys();
    let n=0, cn='—';
    for(const k of ks){ const c2=await caches.open(k); const rs=await c2.keys(); if(rs.length>n){n=rs.length; cn=k;} }
    add(n>0,'Cache naplnená', n>0?(n+' položiek · '+cn):'PRÁZDNA — offline nebude fungovať');
  }catch(e){ add(false,'Cache naplnená','chyba: '+e.message); }

  // start_url musí byť v scope a na rovnakej doméne ako stránka
  if(mf && ml){
    try{
      const su=new URL(mf.start_url||'./', ml.href).href;
      const sc=new URL(mf.scope||'./', ml.href).href;
      const inScope=location.href.startsWith(sc);
      add(inScope,'Stránka je v scope manifestu', inScope?'✓':'NIE! scope='+sc);
      add(true,'start_url', su);
      add(true,'táto stránka', location.href);
    }catch(e){ add(false,'start_url / scope','chyba: '+e.message); }
  }

  // Je appka už nainštalovaná? Chrome vtedy inštaláciu NEPONÚKNE.
  try{
    if(navigator.getInstalledRelatedApps){
      const apps=await navigator.getInstalledRelatedApps();
      add(apps.length===0,'Nie je už nainštalovaná', apps.length? ('UŽ NAINŠTALOVANÁ ('+apps.length+') → Chrome preto neponúka!') : 'nie je');
    }
  }catch(e){}

  add(!!_pwaPrompt,'Chrome ponúka inštaláciu', _pwaPrompt?'áno → tlačidlo ⬇ v hlavičke':'zatiaľ nie');
  const st=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  add(true,'Beží ako nainštalovaná PWA', st?'ÁNO':'nie (v prehliadači)');
  add(true,'Prehliadač', (navigator.userAgent.match(/Chrome\/[\d.]+/)||['?'])[0]+' · '+(navigator.userAgent.includes('Android')?'Android':'desktop'));

  const bad=L.filter(x=>!x.ok);
  let html='<div style="display:flex;flex-direction:column;gap:5px;margin-bottom:12px">';
  L.forEach(x=>{ html+=`<div style="display:flex;gap:7px;align-items:flex-start;padding:6px 8px;background:var(--s1);border-radius:6px">
    <span style="flex-shrink:0">${x.ok?'✅':'❌'}</span>
    <div style="flex:1;min-width:0"><div style="font-size:11px">${esc(x.label)}</div>
    <div style="font-size:10px;color:var(--mu);word-break:break-all">${esc(x.detail)}</div></div></div>`; });
  html+='</div>';
  const blockers=bad.filter(x=>x.label!=='Chrome ponúka inštaláciu');
  if(blockers.length) html+=`<div style="padding:9px 11px;border-radius:8px;background:rgba(224,92,92,.12);border:1px solid var(--red);font-size:11px;line-height:1.5"><b>Blokuje inštaláciu:</b> ${blockers.map(b=>esc(b.label)).join(', ')}.</div>`;
  else if(!_pwaPrompt) html+='<div style="padding:9px 11px;border-radius:8px;background:rgba(240,160,64,.12);border:1px solid var(--acc3);font-size:11px;line-height:1.5"><b>Technicky je všetko splnené</b>, ale Chrome zatiaľ inštaláciu neponúkol. Najčastejšia príčina: Chrome si <b>pamätá starý verdikt</b> o stránke. Skús: Chrome → ⋮ → Nastavenia → Nastavenia webu → Všetky weby → tento web → <b>Vymazať a resetovať</b>. Potom stránku otvor znova a chvíľu v nej klikaj.</div>';
  else html+='<div style="padding:9px 11px;border-radius:8px;background:rgba(91,193,124,.12);border:1px solid var(--grn);font-size:11px;line-height:1.5">Všetko v poriadku — inštaluj tlačidlom ⬇ v hlavičke.</div>';
  body.innerHTML=html;
}
