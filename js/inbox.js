// ═══ Inbox b-mail notifikácií (Tatra banka) — plán docs/plans/zber_dat.md ═══
// Parser, kontrola odosielateľa, reťaz zostatkov a sťahovanie zo samostatného b-mail
// Gmailu (variant A, plán §6.1). Nič sa tu nevolá pri načítaní a nič nezapisuje do TX —
// zápis (_ibApply) a sekcia v appke pribudnú až po skúšobnom behu cez inbox.html.
//
// _ibParse(raw) dostane surový mail (RFC 5322, LF aj CRLF) a vráti jeden z tvarov:
//   {kind:'tx', bmSrc:'acct'|'card', bmId, typ, date:'YYYY-MM-DD', time:'HH:MM',
//    amount (so znamienkom), balance, …polia podľa zdroja, warnings:[]}
//   {kind:'statement', bmSrc:'card', bmId, cardNo, owed, minPay, due, warnings:[]}
//   {kind:'unknown', subject, reason, warnings:[]}
// Nikdy nehádže výnimku — neznámy mail ide „na dorovnanie", nie do koša.
// Typ a ID sa určujú z PREDMETU (okrem uzávierky, tá má ID v tele), aby zmena textu
// tela nezmenila identitu ani zaradenie správy.

// Bez diakritiky a malými písmenami — banka kolíše v oboch (§4.4 pasce 5 a 6).
function _ibNorm(s){ return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase(); }

// Suma z textu banky. Účet: „1 234,56" (medzera tisícky, čiarka desatinná),
// kreditka: „900.00" (bodka). parseFloat('12,34') by ticho vrátil 12 (pasca 1).
function _ibAmt(s){
  let t=String(s||'').replace(/[\s ]/g,'');
  if(!/^-?[\d.,]+$/.test(t)) return null;
  if(t.includes(',')) t=t.replace(/\./g,'').replace(',','.');
  const n=Number(t);
  return isFinite(n) ? Math.round(n*100)/100 : null;
}

// „15.1.2026" → „2026-01-15" (reťazec, žiadny Date → žiadny posun časovej zóny)
function _ibDate(s){
  const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(s||'').trim());
  return m ? `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}` : null;
}

// RFC 2047 (=?utf-8?Q?…?= / =?utf-8?B?…?=) — predmet uzávierky je kódovaný s diakritikou.
// Binárny reťazec (bajty) → text UTF-8. Bez TextDecoder, aby to bežalo všade rovnako.
function _ibBytesUtf8(bin){
  const pct=Array.from(String(bin),c=>'%'+(c.charCodeAt(0)&255).toString(16).padStart(2,'0')).join('');
  try{ return decodeURIComponent(pct); }catch(e){ return String(bin); }
}
function _ibDecodeWord(s){
  return String(s||'').replace(/\?=\s+=\?/g,'?==?').replace(/=\?([^?]+)\?([QqBb])\?([^?]*)\?=/g,(all,cs,enc,txt)=>{
    if(!/^utf-?8$/i.test(cs)) return all;
    try{
      const bin = enc.toUpperCase()==='B' ? atob(txt)
        : txt.replace(/_/g,' ').replace(/=([0-9A-Fa-f]{2})/g,(x,h)=>String.fromCharCode(parseInt(h,16)));
      return _ibBytesUtf8(bin);
    }catch(e){ return all; }
  });
}

// Hlavičky (so zloženými riadkami) a telo podľa Content-Transfer-Encoding.
function _ibSplitMail(raw){
  const txt=String(raw||'').replace(/\r\n?/g,'\n');
  const cut=txt.indexOf('\n\n');
  const head=cut<0?txt:txt.slice(0,cut), body=cut<0?'':txt.slice(cut+2);
  const headers={};
  head.replace(/\n[ \t]+/g,' ').split('\n').forEach(l=>{
    const i=l.indexOf(':'); if(i<1) return;
    const k=l.slice(0,i).trim().toLowerCase(), v=l.slice(i+1).trim();
    headers[k]= k in headers ? headers[k]+'\n'+v : v;
  });
  const cte=(headers['content-transfer-encoding']||'').toLowerCase();
  let text=body;
  try{
    if(cte==='base64') text=_ibBytesUtf8(atob(body.replace(/\s+/g,'')));
    else if(cte==='quoted-printable') text=_ibBytesUtf8(body.replace(/=\n/g,'').replace(/=([0-9A-Fa-f]{2})/g,(x,h)=>String.fromCharCode(parseInt(h,16))));
  }catch(e){ text=body; }
  // Pätička banky nie je obsah (pasca 11).
  const f=text.search(/^S pozdravom\s*$/m);
  if(f>=0) text=text.slice(0,f);
  return {headers, subject:_ibDecodeWord(headers.subject||''), text};
}

// Riadky „Kľúč: hodnota" z tela, kľúč normalizovaný. „NOT PROVIDED" = prázdne (pasca 4).
function _ibFields(text){
  const out={};
  text.split('\n').forEach(l=>{
    const m=/^([A-Za-z][A-Za-z ]{2,40}):\s*(.*?)\s*$/.exec(l);
    if(!m) return;
    const v=m[2];
    out[_ibNorm(m[1]).replace(/\s+/g,' ')] = (!v || /^not provided$/i.test(v)) ? null : v;
  });
  return out;
}

// Popis platby kartou na kreditke: odstrihnúť známy chvost od konca, zvyšok = obchodník
// (pasca 9 — meno obchodníka môže samo obsahovať čiarku, mesto raz s pomlčkou, raz bez).
//   „OBCHOD DELTA.SK, MESTO A SK, dom nakup - autorizovana"
//   „PLATBA *OBCHOD EPSILON, 00000000000 DE, int nakup reverz"
function _ibCardPopis(p){
  const m=/^(.+), (.+?)(?: -)? ([A-Z]{2}), ((?:dom|int) nakup(?: [a-z]+)?)(?: - ([a-z]+))?\.?$/i.exec(String(p||'').trim());
  if(!m) return {merchant:String(p||'').trim()||null, place:null, country:null, cardOp:null, status:null};
  return {merchant:m[1].trim(), place:m[2].trim(), country:m[3].toUpperCase(), cardOp:m[4].toLowerCase(), status:m[5]?m[5].toLowerCase():null};
}

// Popis na účte:
//   „Platba 9999/000000-0000000027"  → protiúčet (kód banky / predčíslie-číslo)
//   „Platba XX00000000000001"        → referencia
// Platba debetnou kartou z účtu aj debet pri úhrade kreditky majú ten istý tvar ako
// bežný debet (potvrdené 13. 12. 2026), žiadny osobitný popis nemajú.
function _ibAcctPopis(p){
  const s=String(p||'').trim();
  let m=/^platba\s+(\d{4})\/(\d{1,6})-(\d{1,10})$/i.exec(s);
  if(m) return {kind:'transfer', bankCode:m[1], prefix:m[2], number:m[3]};
  m=/^platba\s+(\S+)$/i.exec(s);
  if(m) return {kind:'ref', ref:m[1]};
  return {kind:'other'};
}

// Routing podľa predmetu (bez diakritiky, malými písmenami).
const _IB_ROUTES=[
  {re:/^debet na ucte \(id=([^)]+)\)/,                         bmSrc:'acct', typ:'debet',  sign:-1},
  {re:/^kredit na ucte \(id=([^)]+)\)/,                        bmSrc:'acct', typ:'kredit', sign:+1},
  {re:/^debet na kreditnej karte \(id=([^)]+)\)/,              bmSrc:'card', typ:'debet',  sign:-1},
  {re:/^kredit na kreditnej karte \(id=([^)]+)\)/,             bmSrc:'card', typ:'kredit', sign:+1},
  {re:/^uhrada dlznej sumy na kreditnej karte \(id=([^)]+)\)/, bmSrc:'card', typ:'uhrada', sign:+1},
  {re:/^informacia o mesacnej uzavierke kreditnej karty/,      bmSrc:'card', typ:'uzavierka'},
];

function _ibParse(raw){
  let mail;
  try{ mail=_ibSplitMail(raw); }catch(e){ return {kind:'unknown', subject:'', reason:'nečitateľný mail', warnings:[]}; }
  const {subject, text, headers}=mail, ns=_ibNorm(subject).trim();
  const warnings=[];
  const base={msgId:headers['message-id']||null, subject};
  let route=null, idm=null;
  for(const r of _IB_ROUTES){ idm=r.re.exec(ns); if(idm){ route=r; break; } }
  if(!route) return {kind:'unknown', ...base, reason:'neznámy predmet', warnings};

  // Uzávierka kreditky — nie je transakcia (pasca 7), ID je v tele.
  if(route.typ==='uzavierka'){
    const nt=_ibNorm(text);
    const id=/\(id=(\d+)\)/.exec(nt);
    const owed=/dlznou sumou\s+([\d.,\s]+?)\s*eur/.exec(nt);
    const min=/minimalnej splatky\s+([\d.,\s]+?)\s*eur/.exec(nt);
    const due=/splatnosti\s+(\d{1,2}\.\d{1,2}\.\d{4})/.exec(nt);
    const card=/kreditnej karty\s+(\d{4}\*+\d{4})/.exec(nt);
    // Účet, na ktorý sa spláca — podľa neho sa spozná účtová noha úhrady (bežný debet).
    const pay=/na ucet c:\s*([\d/-]+?)\.?\s*$/m.exec(nt);
    if(!id || !owed) return {kind:'unknown', ...base, reason:'uzávierka bez ID alebo dlžnej sumy', warnings};
    return {kind:'statement', ...base, bmSrc:'card', bmId:id[1], typ:'uzavierka',
      cardNo:card?card[1]:null, owed:_ibAmt(owed[1]), minPay:min?_ibAmt(min[1]):null,
      due:due?_ibDate(due[1]):null, payAccount:pay?pay[1]:null, warnings};
  }

  const bmId=idm[1].trim();
  const f=_ibFields(text);
  const nt=_ibNorm(text);

  if(route.bmSrc==='acct'){
    // „15.1.2026 10:30 bol zostatok Vasho uctu SK… znizeny o 78,90 EUR."
    const m=/(\d{1,2}\.\d{1,2}\.\d{4})\s+(\d{1,2}:\d{2})\s+bol zostatok vasho uctu\s+(\S+)\s+(znizeny|zvyseny) o\s+(-?[\d\s.,]+?)\s*eur/.exec(nt);
    if(!m) return {kind:'unknown', ...base, bmSrc:'acct', bmId, reason:'telo debetu/kreditu na účte sa nedá prečítať', warnings};
    const dir = m[4]==='znizeny' ? -1 : +1;
    if(dir!==route.sign) warnings.push('smer v tele nesedí s predmetom');
    const amt=_ibAmt(m[5]);
    const bal=k=>{ const x=new RegExp('^'+k+' zostatok:\\s*(-?[\\d\\s.,]+?)\\s*eur','m').exec(nt); return x?_ibAmt(x[1]):null; };
    const balances={uctovny:bal('uctovny'), aktualny:bal('aktualny'), disponibilny:bal('disponibilny')};
    if(balances.uctovny==null) warnings.push('chýba účtovný zostatok');
    if(balances.aktualny!=null && balances.aktualny!==balances.uctovny) warnings.push('aktuálny zostatok sa líši od účtovného');
    if(balances.disponibilny!=null && balances.disponibilny!==balances.uctovny) warnings.push('disponibilný zostatok sa líši od účtovného');
    const popis=f['popis transakcie']||null;
    const pp=_ibAcctPopis(popis);
    // IBAN vlastného účtu z tela (veľké písmená ako v origináli)
    const iban=(/bol zostatok Vasho uctu\s+(\S+)/i.exec(text)||[])[1]||m[3].toUpperCase();
    if(amt==null) return {kind:'unknown', ...base, bmSrc:'acct', bmId, reason:'suma sa nedá prečítať', warnings};
    return {kind:'tx', ...base, bmSrc:'acct', bmId, typ:route.typ,
      date:_ibDate(m[1]), time:m[2], amount:Math.round(route.sign*Math.abs(amt)*100)/100,
      balance:balances.uctovny, balances, iban,
      popis, popisKind:pp.kind,
      counterBank:pp.bankCode||null, counterPrefix:pp.prefix||null, counterNumber:pp.number||null,
      ref:pp.ref||null,
      // Protistrana má dva názvy podľa smeru, oba sa môžu vyskytnúť (pasca 3).
      payerRef:f['referencia platitela']||null,
      info:f['informacia pre prijemcu']||null,
      counterName:f['ucet protistrany']||null,
      warnings};
  }

  // Kreditka: „dna 21.1.2026 12:00 bol znizeny zostatok … vo vyske 11.11 EUR"
  const m=/dna\s+(\d{1,2}\.\d{1,2}\.\d{4})\s+(\d{1,2}:\d{2})\s+bol (znizeny|zvyseny) zostatok.*?vo vyske\s+(-?[\d\s.,]+?)\s*eur/.exec(nt);
  if(!m) return {kind:'unknown', ...base, bmSrc:'card', bmId, reason:'telo pohybu na kreditke sa nedá prečítať', warnings};
  const dir = m[3]==='znizeny' ? -1 : +1;
  if(dir!==route.sign) warnings.push('smer v tele nesedí s predmetom');
  const amt=_ibAmt(m[4]);
  if(amt==null) return {kind:'unknown', ...base, bmSrc:'card', bmId, reason:'suma sa nedá prečítať', warnings};
  // To isté pole, dva názvy (pasca 2).
  const cardNo=f['cislo karty']||f['meno karty']||null;
  const popis=f['popis transakcie']||null;
  const cp = route.typ==='uhrada' ? {merchant:popis, place:null, country:null, cardOp:null, status:null} : _ibCardPopis(popis);
  // Disponibilný zostatok kreditky = zvyšok úverového rámca, NIE zostatok (§4.3).
  // Smie sa použiť len na rozdiely medzi dvoma mailmi — preto vlastné pole.
  const disp=/disponibilny zostatok:\s*(-?[\d\s.,]+?)\s*eur/.exec(nt);
  // Čas 00:00 pri systémových udalostiach (úhrada) nie je skutočný čas (pasca 10).
  return {kind:'tx', ...base, bmSrc:'card', bmId, typ:route.typ,
    date:_ibDate(m[1]), time:m[2], timeReal:m[2]!=='00:00',
    amount:Math.round(route.sign*Math.abs(amt)*100)/100,
    creditAvail:disp?_ibAmt(disp[1]):null,
    cardNo, popis, ...cp,
    isSplatka: route.typ==='uhrada',
    warnings};
}

// ═══ Kontrola odosielateľa ═══
// Platí len PRVÁ hlavička Authentication-Results — tú pridáva Gmail pri prijatí. Nižšie
// položené si môže odosielateľ podvrhnúť sám. Vyžaduje sa DKIM aj DMARC presne pre
// tatrabanka.sk (nie subdoménu, nie „tatrabanka.sk.niečo") a adresa b-mail@tatrabanka.sk.
// `to` = adresa b-mail účtu: pravý b-mail INÉHO klienta Tatry by prešiel podpisom aj po
// preposlaní (replay), ale hlavička To je podpísaná (DKIM h=…:To:…) a prezradí ho.
const IB_SENDER='b-mail@tatrabanka.sk';
function _ibAddr(v){
  const s=String(v||'').split('\n')[0].trim().toLowerCase();
  return ((/<([^>]+)>/.exec(s)||[])[1]||s).trim();
}
function _ibDkimOk(raw, {authserv='mx.google.com', to=null}={}){
  let h;
  try{ h=_ibSplitMail(raw).headers; }catch(e){ return false; }
  const ar=String(h['authentication-results']||'').split('\n')[0];
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  if(!new RegExp('^'+esc(authserv)+'\\s*;','i').test(ar)) return false;
  if(_ibAddr(h.from)!==IB_SENDER) return false;
  if(to!=null){
    // Presne jeden adresát a je to b-mail účet (zoznam adries = nie je to b-mail banky).
    const toH=String(h.to||'').split('\n');
    if(toH.length!==1 || toH[0].includes(',') || _ibAddr(toH[0])!==String(to).trim().toLowerCase()) return false;
  }
  const end='(?=[\\s;]|$)';
  return new RegExp('\\bdkim=pass\\b[^;]*\\bheader\\.i=@tatrabanka\\.sk'+end,'i').test(ar)
      && new RegExp('\\bdmarc=pass\\b[^;]*\\bheader\\.from=tatrabanka\\.sk'+end,'i').test(ar);
}

// ═══ Reťaz zostatkov (plán §5.2) ═══
// Pre dva po sebe idúce pohyby toho istého účtu/karty musí platiť
// zostatok_N − zostatok_N−1 = suma_N.
// Účet: účtovný zostatok. Kreditka: disponibilný (zvyšok rámca) — len rozdiely, nikdy úroveň (§5.3).
// gap ≠ 0 = niečo, čo appka nevidela (poplatok, nedoručený mail, iná zúčtovaná suma).
// Reťaze sa vedú zvlášť pre každý účet (IBAN) a kartu (maska), nie len podľa zdroja.
// Pohyby s rovnakým dátumom aj časom sa zoradia tak, aby zostatky nadväzovali — čas
// má presnosť na minútu a poradie z Gmailu nie je zaručené.
// Pozn.: záznamy sú správy z mailu, nie tx appky — eDate() sa tu neuplatňuje.
function _ibChain(recs){
  const key=({date,time})=>(date||'')+' '+(time||'');
  const c2=n=>Math.round(n*100);
  const out=[];
  const groups=new Map();
  for(const r of recs||[]){
    if(!r || r.kind!=='tx') continue;
    const g=r.bmSrc+'|'+((r.bmSrc==='acct'?r.iban:r.cardNo)||'');
    if(!groups.has(g)) groups.set(g,[]);
    groups.get(g).push(r);
  }
  for(const [g,list0] of groups){
    const src=g.split('|')[0];
    const bal=r=>src==='acct'?r.balance:r.creditAvail;
    const sorted=list0.map((r,i)=>({r,i})).sort((a,b)=>{
      const ka=key(a.r), kb=key(b.r);
      if(ka!==kb) return ka<kb?-1:1;
      const ia=+a.r.internalDate||0, ib=+b.r.internalDate||0;
      return ia!==ib ? ia-ib : a.i-b.i;
    }).map(x=>x.r);
    // Skupiny s rovnakým kľúčom preusporiadať podľa nadväznosti zostatkov.
    const list=[];
    let prev=null;
    for(let i=0;i<sorted.length;){
      let j=i; while(j<sorted.length && key(sorted[j])===key(sorted[i])) j++;
      const rest=sorted.slice(i,j);
      while(rest.length){
        let k=-1;
        if(prev!=null) k=rest.findIndex(r=>bal(r)!=null && r.amount!=null && c2(bal(r))===c2(prev)+c2(r.amount));
        else if(rest.length>1){
          // Prvý v reťazi: ten, za ktorého nenadväzuje nikto iný zo skupiny „pred ním".
          k=rest.findIndex(r=>!rest.some(o=>o!==r && bal(o)!=null && bal(r)!=null && r.amount!=null && c2(bal(o))+c2(r.amount)===c2(bal(r))));
        }
        if(k<0) k=0;
        const r=rest.splice(k,1)[0];
        list.push(r);
        if(bal(r)!=null) prev=bal(r);
      }
      i=j;
    }
    prev=null;
    for(const r of list){
      const b=bal(r);
      const gap=(prev==null||b==null||r.amount==null) ? null : (Math.round((b-prev-r.amount)*100)/100||0);
      out.push({rec:r, prevBalance:prev, gap});
      if(b!=null) prev=b;
    }
  }
  return out;
}

// Ten istý mail môže v Gmaile byť dvakrát — kľúč je bmSrc+bmId, prvý vyhráva.
function _ibDedupe(recs){
  const seen=new Set(), out=[];
  let dup=0;
  for(const r of recs||[]){
    const k=r && r.bmSrc && r.bmId ? r.kind+'|'+r.bmSrc+'|'+r.bmId : null;
    if(k && seen.has(k)){ dup++; continue; }
    if(k) seen.add(k);
    out.push(r);
  }
  return {recs:out, dup};
}

// ═══ Gmail (variant A) ═══
// Token len v pamäti (ako _gdToken), nikdy v localStorage ani v zálohe.
// Nastavenia sú len v tomto zariadení: Client ID zdieľa s Drive zálohou (fintb_gd_cid),
// adresa b-mail účtu je fintb_ib_gmail.
const IB_GMAIL_SCOPE='https://www.googleapis.com/auth/gmail.readonly';
const IB_GMAIL_API='https://gmail.googleapis.com/gmail/v1/users/me/';
const IB_MAX_MSGS=5000;
let _ibGToken=null, _ibGTokenExp=0;

function _ibGmailWant(){ return (localStorage.getItem('fintb_ib_gmail')||'').trim().toLowerCase(); }

function _ibGmailAuth(){
  if(_ibGToken && Date.now()<_ibGTokenExp) return Promise.resolve(_ibGToken);
  const want=_ibGmailWant();
  // Bez adresy b-mail účtu sa ani nepýtame o prístup — inak by sa súhlas dal omylom
  // udeliť hlavnému účtu.
  if(!want) return Promise.reject(new Error('Najprv zadaj adresu b-mail účtu'));
  return new Promise((resolve,reject)=>{
    if(!window.google?.accounts?.oauth2){ reject(new Error('Google prihlásenie sa ešte nenačítalo — skús o chvíľu')); return; }
    const cid=localStorage.getItem('fintb_gd_cid');
    if(!cid){ reject(new Error('Chýba Client ID — odomkni Google Drive v appke (Dáta → Google Drive)')); return; }
    const client=google.accounts.oauth2.initTokenClient({
      client_id:cid, scope:IB_GMAIL_SCOPE, login_hint:want,
      callback(resp){
        if(resp.error){ reject(new Error(resp.error_description||resp.error)); return; }
        if(!google.accounts.oauth2.hasGrantedAllScopes(resp, IB_GMAIL_SCOPE)){ reject(new Error('Prístup na čítanie Gmailu nebol povolený')); return; }
        resolve({token:resp.access_token, exp:Date.now()+((resp.expires_in||3600)-60)*1000});
      },
      error_callback(e){ reject(new Error(e && e.type==='popup_closed' ? 'Prihlásenie zrušené' : 'Prihlásenie zlyhalo')); }
    });
    client.requestAccessToken({prompt:''});
  }).then(async t=>{
    // Over, že sa prihlásil naozaj b-mail účet. Iný účet = súhlas hneď odvolať, nič nečítať.
    // Odvolanie platí pre celú appku na tom účte — Drive záloha si naň potom znova vypýta súhlas.
    // Je to lepšie, než nechať appke trvalý prístup k osobnej schránke.
    const prof=await _ibGmailApi('profile', t.token);
    const got=String(prof.emailAddress||'').toLowerCase();
    if(got!==want){
      try{ google.accounts.oauth2.revoke(t.token, ()=>{}); }catch(e){}
      throw new Error('Prihlásený je iný účet než b-mail účet — prístup bol odvolaný. Prihlás sa b-mail účtom. (Ak išlo o hlavný účet, Drive záloha si pri ďalšom použití znova vypýta súhlas.)');
    }
    _ibGToken=t.token; _ibGTokenExp=t.exp;
    return _ibGToken;
  });
}

function _ibGmailSignOut(){
  const t=_ibGToken; _ibGToken=null; _ibGTokenExp=0;
  if(t){ try{ google.accounts.oauth2.revoke(t, ()=>{}); }catch(e){} }
}

const _ibSleep=ms=>new Promise(r=>setTimeout(r,ms));
// Volanie Gmail API. 429/5xx a výpadok siete → až 2 opakovania s čakaním.
async function _ibGmailApi(path, token, {retries=2, wait=800}={}){
  for(let a=0;;a++){
    let r;
    try{ r=await fetch(IB_GMAIL_API+path, {headers:{Authorization:'Bearer '+token}}); }
    catch(e){ if(a<retries){ await _ibSleep(wait*(a+1)); continue; } throw new Error('Gmail nedostupný — skontroluj pripojenie'); }
    if(r.status===401){ _ibGToken=null; _ibGTokenExp=0; throw new Error('Prihlásenie vypršalo — skús znova'); }
    if((r.status===429 || r.status>=500) && a<retries){ await _ibSleep(wait*(a+1)); continue; }
    if(!r.ok) throw new Error('Gmail API '+r.status+(r.status===429?' (príliš veľa požiadaviek, skús o chvíľu)':''));
    return r.json();
  }
}

// base64url (Gmail format=raw) → text mailu
function _ibB64url(s){
  let t=String(s||'').replace(/-/g,'+').replace(/_/g,'/');
  while(t.length%4) t+='=';
  return _ibBytesUtf8(atob(t));
}

// Stiahne b-maily za posledných `days` dní. Nič nezapisuje.
// Hľadá aj v Spame a Koši (includeSpamTrash) — chýbajúci mail by inak bol len medzerou bez príčiny.
// Dátum v dotaze je unix čas (Gmail by Y/M/D bral ako polnoc v PST).
// Vracia {recs:[…záznamy _ibParse + gmailId, internalDate, inSpam], dup, total, truncated}.
async function _ibGmailFetch({days=30, onProgress, wait}={}){
  const tok=await _ibGmailAuth();
  const want=_ibGmailWant();
  const after=Math.floor((Date.now()-days*86400000)/1000);
  const q=`from:${IB_SENDER} after:${after}`;
  const ids=[];
  let page='', truncated=false;
  do{
    const res=await _ibGmailApi('messages?maxResults=100&includeSpamTrash=true&q='+encodeURIComponent(q)+(page?'&pageToken='+encodeURIComponent(page):''), tok, {wait});
    (res.messages||[]).forEach(m=>ids.push(m.id));
    page=res.nextPageToken||'';
    if(page && ids.length>=IB_MAX_MSGS){ truncated=true; break; }
  }while(page);
  const recs=[];
  for(let i=0;i<ids.length;i+=5){
    const chunk=await Promise.all(ids.slice(i,i+5).map(id=>_ibGmailApi('messages/'+encodeURIComponent(id)+'?format=raw', tok, {wait})));
    for(const m of chunk){
      const raw=_ibB64url(m.raw);
      const meta={gmailId:m.id, internalDate:m.internalDate||null, inSpam:(m.labelIds||[]).includes('SPAM'), inTrash:(m.labelIds||[]).includes('TRASH')};
      if(!_ibDkimOk(raw, {to:want})){
        recs.push({kind:'unknown', ...meta, subject:_ibSplitMail(raw).subject, reason:'neoverený odosielateľ alebo adresát (DKIM/DMARC/To)', warnings:[]});
        continue;
      }
      const p=_ibParse(raw);
      const w=[...(p.warnings||[])];
      if(meta.inSpam) w.push('mail je v Spame — v Gmaile ho označ „Nie je spam"');
      if(meta.inTrash) w.push('mail je v Koši — v b-mail Gmaile nič nemaž');
      recs.push({...p, ...meta, warnings:w});
    }
    if(onProgress) onProgress(Math.min(i+5,ids.length), ids.length);
  }
  const {recs:uniq, dup}=_ibDedupe(recs);
  return {recs:uniq, dup, total:ids.length, truncated};
}
