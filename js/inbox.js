// ═══ Inbox b-mail notifikácií (Tatra banka) — plán docs/plans/zber_dat.md ═══
// Krok 1: len parser. Čisté funkcie bez DOM a bez stavu appky, nič sa tu nevolá pri
// načítaní. Zápis do TX, reťaz zostatkov a UI pribudnú v ďalších krokoch.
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
