// ==================== PARSERS ====================
function csvRow(ln) {
  const r=[];let c='',q=false;
  for(let i=0;i<ln.length;i++){
    const ch=ln[i];
    if(ch==='"'){if(q&&ln[i+1]==='"'){c+='"';i++;}else q=!q;}
    else if(ch===','&&!q){r.push(c);c='';}
    else c+=ch;
  }
  r.push(c);return r;
}

function parseCCcsv(txt) {
  const lines = txt.trim().split('\n');
  if (lines.length < 2) return [];
  const txs = [];
  for (let i = 1; i < lines.length; i++) {
    let raw = lines[i].trim(); if (!raw) continue;
    let inn = raw;
    if (inn.startsWith('"') && inn.endsWith('"')) inn = inn.slice(1,-1).replace(/""/g,'"');
    const r = csvRow(inn);
    if (r.length < 7) continue;
    const typ = (r[0]||'').trim();
    const sumE = parseFloat((r[2]||'').replace(',','.'))||0;
    if (!sumE) continue;
    const dateStr = (r[6]||'').trim();
    const dateProcStr = (r[7]||'').trim();
    const status = (r[5]||'').trim();
    if (status==='Zamietnutá'||status.toLowerCase().includes('zamiet')) continue;
    const desc = (r[9]||'').trim();
    const merch = (r[10]||'').trim();
    const card = (r[8]||'').trim();
    const date = pDate(dateStr); if (!date) continue;
    const dateProcParsed = pDate(dateProcStr);
    const amount = (typ==='Debet'||typ==='Debit') ? -Math.abs(sumE) : Math.abs(sumE);
    txs.push(_repairCcText({date, amount, merchant:merch||desc, description:desc, place:merch,
      dateProcStr, dateProcParsed, status, cardNo:card, source:'credit_card',
      isSettled: _ccIsSettled(status)}));
  }
  return txs;
}
// Stav „Zúčtovaná" tolerantne aj pri rozbitej diakritike („Z??tovan?", „Z��tovan�").
function _ccIsSettled(status){
  const s=(status||'').toLowerCase();
  return s.includes('účtov') || /^z[^a-z]{1,3}tovan/.test(s);
}
// v178: CSV kreditky s rozbitou diakritikou. Typické príčiny: súbor otvorený a uložený
// v Exceli (ANSI → znaky mimo kódovej stránky sa zmenia na „?"), alebo zlé kódovanie
// (→ „�", resp. mojibake „ZĂşÄŤtovanĂˇ"). Pevné texty banky (stav, „Vaša platba")
// sa dajú obnoviť; mená obchodníkov s „?" nie — tie informácie v súbore už nie sú.
const _CC_FIXED_WORDS=['Zúčtovaná','Autorizovaná','Zamietnutá','Vaša platba'].map(w=>({w,
  re:new RegExp(w.replace(/[^\x00-\x7F]/g,'[?\\uFFFD]'),'g')}));
const _MOJIBAKE_RE=/[ĂÄĹÂ][\u0080-˿‐-›]/;
function _repairCcStr(s){
  if(!s||typeof s!=='string') return s;
  if(_MOJIBAKE_RE.test(s)){
    const f=_fixCp1250(s);
    if(f&&f!==s&&!f.includes('�')) s=f;
  }
  if(/[?�]/.test(s)) _CC_FIXED_WORDS.forEach(({w,re})=>{ s=s.replace(re,w); });
  return s;
}
// Opraví textové polia transakcie z kreditky na mieste; pri zmene stavu prepočíta isSettled.
// Idempotentné — beží pri importe aj pri každom načítaní (dTx), na čistých dátach nič nemení.
function _repairCcText(t){
  if(t.source!=='credit_card') return t;
  ['status','description','merchant','place'].forEach(k=>{
    const v=t[k], f=_repairCcStr(v);
    if(f!==v) t[k]=f;
  });
  if(t.status && !t.isSettled && _ccIsSettled(t.status)) t.isSettled=true;
  return t;
}
// v179: „?" v menách obchodníkov a popisoch — doplnenie zo slovníka čistých slov.
// Slovník = slová s diakritikou z ostatných transakcií (staršie importy boli v poriadku,
// vlastné premenovania) + zabudovaný zoznam bežných slov a miest. Slovo s „?" sa nahradí
// len vtedy, keď mu zodpovedá JEDINÉ slovo (alebo jedno jasne prevláda) — inak ostane.
// Kľúč slova: malé písmená, každý znak mimo ASCII aj „?"/„�" → „?".
const _SK_WORDS='Žilina Košice Trenčín Prešov Banská Piešťany Púchov Ružomberok Liptovský Mikuláš Považská Bytča Čadca Námestovo Dolný Kubín Šaľa Nové Zámky Lučenec Rožňava Spišská Nová Humenné Trebišov Topoľčany Partizánske Handlová Levoča Kežmarok Stará Ľubovňa Šamorín Dunajská Petržalka Ružinov Dúbravka Rača Žiar Hronom Štúrovo Šurany Tvrdošín Turčianske Teplice Sereď Brezno Revúca Fiľakovo Veľké Veľký Malý Malé Horné Dolné Námestie námestie ulica Hlavná Mierová Štúrova Hviezdoslavova Kollárova Kukučínova Lekáreň lekáreň Pekáreň pekáreň Kaviareň kaviareň Reštaurácia reštaurácia Čerpacia čerpacia Nákup nákup Nákupné Služby služby Výber výber hotovosti Úrok úrok Splátka splátka Vrátenie vrátenie Zľava zľava Darček Kvetinárstvo Papierníctvo Drogéria Mäso Mäsiarstvo mäsiarstvo Pečivo Cukráreň cukráreň Pizzéria Jedáleň jedáleň Múzeum Kúpalisko Parkovné parkovné Diaľničná diaľničná známka Poisťovňa poisťovňa Zdravotná zdravotná Lekár lekár Zubár Nábytok Záhrada Záhradníctvo Železiarstvo Čistiareň Práčovňa Kaderníctvo kaderníctvo Holičstvo Umyváreň Predajňa predajňa Prevádzka prevádzka potravín Potravín Mliečne Výrobky výrobky Víno víno Vináreň Piváreň Krčma Penzión penzión Súkromný Mestský Mestská mestská Obecný Úrad úrad Pošta pošta Slovensko Slovenská slovenská Slovenský Česko Rakúsko Maďarsko Poľsko Chorvátsko Taliansko Nemecko Vaša Váš kartou Platobná platobná Zúčtovaná Autorizovaná Zamietnutá Bezkontaktná bezkontaktná Ďakujeme Účet účet Príkaz príkaz Prevod prevod Bankomat Obchodné obchodné Domáce domáce Športové Šport šport Hračky hračky Kníhkupectvo Elektronika Stavebniny Doplnky Ovocie Zelenina Čaj Káva káva Kúpele';
const _BROKEN_TOK=/[\p{L}\d?�]+/gu;
const _wKey=w=>w.toLowerCase().replace(/[^\x00-\x7F]|\?/g,'?');
function _buildCcWordDict(txs){
  const dict=new Map(); // kľúč → Map(slovo malými → počet)
  const add=(w,n)=>{ if(!/[^\x00-\x7F]/.test(w)||/[?�]/.test(w)) return;
    const k=_wKey(w), lw=w.toLowerCase(); let m=dict.get(k); if(!m){m=new Map();dict.set(k,m);}
    m.set(lw,(m.get(lw)||0)+n); };
  _SK_WORDS.split(' ').forEach(w=>add(w,1));
  for(const t of txs){
    for(const k of ['merchant','place','description','info','merchantOverride','noteOverride']){
      const v=t[k]; if(!v||typeof v!=='string'||/[?�]/.test(v)) continue;
      (v.match(/[\p{L}\d]+/gu)||[]).forEach(w=>add(w,3)); // reálne dáta vážia viac než zabudovaný zoznam
    }
  }
  return dict;
}
function _fixBrokenWord(tok,dict){
  if(!/[?�]/.test(tok)) return tok;
  const ascii=tok.replace(/[^A-Za-z]/g,'');
  if(ascii.length<2) return tok;                       // „?" samotný alebo skoro bez písmen — nehádať
  const m=dict.get(_wKey(tok)); if(!m) return tok;
  const c=[...m.entries()].sort((a,b)=>b[1]-a[1]);
  if(c.length>1 && c[0][1]<c[1][1]*5) return tok;     // nejednoznačné
  const w=c[0][0];
  if(ascii===ascii.toUpperCase()) return w.toUpperCase();
  if(/^[A-Z]/.test(tok)) return w[0].toUpperCase()+w.slice(1);
  return w;
}
function _fixBrokenStr(s,dict){
  if(!s||typeof s!=='string'||!/[?�]/.test(s)) return s;
  return s.replace(_BROKEN_TOK,tok=>_fixBrokenWord(tok,dict));
}
// Prejde transakcie z kreditky a doplní diakritiku tam, kde je to jednoznačné. Vracia počet opravených.
function _repairCcWords(txs){
  const broken=txs.filter(t=>t.source==='credit_card'&&['merchant','place','description'].some(k=>typeof t[k]==='string'&&/[?�]/.test(t[k])));
  if(!broken.length) return 0;
  const dict=_buildCcWordDict(txs);
  let n=0;
  for(const t of broken){
    let ch=false;
    for(const k of ['merchant','place','description']){
      const f=_fixBrokenStr(t[k],dict); if(f!==t[k]){ t[k]=f; ch=true; }
    }
    if(ch) n++;
  }
  return n;
}

function parseAccXLS(data) {
  const wb = XLSX.read(data, {type:'array', cellDates:true, raw:false});
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, {header:1, raw:false, defval:''});
  let hR = 0, hds = [];
  for (let i = 0; i < Math.min(15, rows.length); i++) {
    if (rows[i] && rows[i].filter(c=>c).length > 3) { hds = rows[i].map(h=>String(h||'').toLowerCase().trim()); hR = i; break; }
  }
  const fi = (...ts) => { for (const t of ts) { const i = hds.findIndex(h=>h.includes(t)); if (i>=0) return i; } return -1; };
  const iD=fi('dátum','datum'); const iA=fi('suma','objem'); const iAo=fi('pôvodná','povodna');
  const iM=fi('príjemca','prijemca','platiteľ','platitel');
  const iDe=fi('popis transakcie','popis');
  const iInfo=fi('informácia pre príjemcu','informacia pre prijemcu');
  const iPl=fi('obchodné miesto','obchodne');
  const iIB=fi('iban','protiúčet');
  const iVS=fi('variabilný','variabilny');
  const iRe=fi('referencia');
  const iT=fi('typ platby','typ');
  const iCa=fi('číslo karty'); const iSW=fi('swift');
  const txs = [];
  for (let i = hR+1; i < rows.length; i++) {
    const r = rows[i]; if (!r || !r.some(c=>String(c).trim())) continue;
    const date = pDate(String(r[iD]||'')); if (!date) continue;
    let ar = iA>=0 ? String(r[iA]||'') : ''; if (!ar && iAo>=0) ar = String(r[iAo]||'');
    const amount = pAmt(ar);
    const merchant = String(iM>=0 ? r[iM]||'' : '').trim();
    const desc = String(iDe>=0 ? r[iDe]||'' : '').trim();
    const info = String(iInfo>=0 ? r[iInfo]||'' : '').trim();
    const place = String(iPl>=0 ? r[iPl]||'' : '').trim();
    const iban = String(iIB>=0 ? r[iIB]||'' : '').trim();
    const vs = String(iVS>=0 ? r[iVS]||'' : '').trim();
    const ref = String(iRe>=0 ? r[iRe]||'' : '').trim();
    const type = String(iT>=0 ? r[iT]||'' : '').trim();
    const card = String(iCa>=0 ? r[iCa]||'' : '').trim();
    const swift = String(iSW>=0 ? r[iSW]||'' : '').trim();
    // Try to extract real execution date from info field (e.g. "...20260428 23:36:57 7.90EUR...")
    const realDate=extractDateFromInfo(info);
    txs.push({date:realDate||date, dateBank:realDate?date:undefined, amount, merchant:merchant||place||desc||type, description:desc, info, place, iban, vs, ref, cardNo:card, swift, type, source:'account'});
  }
  return txs;
}

// Tatra banka — CSV export pohybov na bežnom účte (alternatíva k XLS, v162).
// Stĺpce: Dátum spracovania, Dátum zúčtovania, Suma, Mena, Typ, Predčíslie, Číslo účtu,
// Kód banky, IBAN, VS, ŠS, KS, Referencia platiteľa, Informácia pre príjemcu, Popis.
//
// Oproti XLS tu CHÝBA stĺpec „Príjemca" aj „Obchodné miesto", takže meno protistrany nie je
// k dispozícii priamo. Dôsledok: merchant string tej istej platby vyjde z CSV inak než z XLS
// → párovanie naprieč formátmi drží IBAN fallback v mergeTransactions().
//
// „Informácia pre príjemcu" má DVA významy podľa typu pohybu:
//   prevod → poznámka, ktorú zadal používateľ („Diaľničná známka a parkovanie")
//   karta  → reťazec banky „<maska karty> <MIESTO> <RRRRMMDD> <HH:MM:SS> <suma><MENA>"
// Preto sa najprv skúsi rozobrať kartový tvar a až potom sa pole berie ako poznámka.
function _accCsvCardInfo(info){
  if(!info) return null;
  const m=info.match(/^\s*([\d*x]{6,})\s+(.+?)\s+20\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\b/i);
  if(!m) return null;
  return {cardNo:m[1].trim(), place:m[2].trim()};
}
function parseAccCSV(txt){
  const lines=txt.replace(/^﻿/,'').trim().split('\n');
  if(lines.length<2) return [];
  const hds=csvRow(lines[0].trim()).map(h=>String(h||'').toLowerCase().trim());
  const fi=(...ts)=>{ for(const t of ts){ const i=hds.findIndex(h=>h.includes(t)); if(i>=0) return i; } return -1; };
  const iDz=fi('dátum zúčtovania','datum zuctovania');
  const iDs=fi('dátum spracovania','datum spracovania');
  const iA=fi('suma','objem');
  const iT=fi('typ');
  const iIB=fi('iban');
  const iAcc=fi('číslo účtu','cislo uctu');
  const iBc=fi('kód banky','kod banky');
  const iVS=fi('variabilný','variabilny');
  const iRe=fi('referencia');
  const iInfo=fi('informácia pre príjemcu','informacia pre prijemcu');
  const iDe=fi('popis');
  // Bez dátumu a sumy sa nedá robiť nič — radšej hlásiť, než ticho vrátiť 0 transakcií.
  if(iA<0||(iDz<0&&iDs<0)) throw new Error('Neznáma hlavička CSV — chýba stĺpec so sumou alebo dátumom.');
  const txs=[];
  for(let i=1;i<lines.length;i++){
    const raw=lines[i].trim(); if(!raw) continue;
    const r=csvRow(raw);
    const g=idx=>String(idx>=0?(r[idx]||''):'').trim();
    const dateBook=pDate(g(iDz)||g(iDs)); if(!dateBook) continue;
    const sum=pAmt(g(iA)); if(!sum) continue;
    const typ=g(iT).toLowerCase();
    // Suma je v CSV vždy kladná, znamienko nesie stĺpec Typ.
    const amount=(typ.startsWith('debet')||typ.startsWith('debit')) ? -Math.abs(sum) : Math.abs(sum);
    const info=g(iInfo), desc=g(iDe);
    const card=_accCsvCardInfo(info);
    const place=card?card.place:'';
    // Rovnako ako pri XLS: pri karte je skutočný dátum transakcie v info reťazci, banka ju
    // zaúčtuje neskôr. dateBank drží bankový dátum, ktorý je kľúčom pre dedup.
    const realDate=extractDateFromInfo(info);
    // Bez stĺpca Príjemca je najlepšie dostupné meno: miesto z karty → poznámka → popis.
    const merchant=place||info||desc||g(iAcc);
    txs.push({date:realDate||dateBook, dateBank:realDate?dateBook:undefined,
      amount, merchant, description:desc, info, place,
      iban:g(iIB), vs:g(iVS), ref:g(iRe), cardNo:card?card.cardNo:'', bankCode:g(iBc),
      type:g(iT), source:'account'});
  }
  return txs;
}
// CSV z Tatry chodí v dvoch kódovaniach: výpis kreditky vo windows-1250, výpis účtu v UTF-8.
// Rozhodne sa podľa toho, či sa bajty dajú prečítať ako striktné UTF-8 (CP1250 diakritika
// tvorí neplatné UTF-8 sekvencie, takže fatal dekodér na nej spoľahlivo spadne).
function _decodeCsv(buf){
  const u8=buf instanceof Uint8Array?buf:new Uint8Array(buf);
  // Bez TextDecoder (veľmi staré prostredie) radšej UTF-8 než pád celého importu.
  if(typeof TextDecoder==='undefined') return String.fromCharCode.apply(null,u8);
  try{ return new TextDecoder('utf-8',{fatal:true}).decode(u8); }
  catch(e){ try{ return new TextDecoder('windows-1250').decode(u8); }
            catch(e2){ return new TextDecoder('utf-8').decode(u8); } }
}

function extractDateFromInfo(info){
  // Parse real transaction date from "Informácia pre príjemcu" e.g. "440577******0450 TALLINN 20260428 23:36:57 7.90EUR"
  if(!info)return null;
  const m=info.match(/\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/);
  if(!m)return null;
  const d=new Date(+m[1],+m[2]-1,+m[3]);
  return isNaN(d)?null:d;
}
function pDate(s) {
  if (!s) return null; s = s.trim();
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (m) return new Date(+m[3],+m[2]-1,+m[1]);
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(+m[1],+m[2]-1,+m[3]);
  const d = new Date(s); return isNaN(d) ? null : d;
}
function pAmt(s) {
  if (!s) return 0; s = s.replace(/[^\d.,-]/g,'').trim();
  if (s.includes(',')&&s.includes('.')) s = s.lastIndexOf(',')>s.lastIndexOf('.') ? s.replace(/\./g,'').replace(',','.') : s.replace(/,/g,'');
  else if (s.includes(',')) s = s.replace(',','.');
  return parseFloat(s)||0;
}
// ==================== SEKUNDÁRNE BANKY: PARSERY ====================
// Oprava Revolut mojibake: obsah je UTF-8 dekódovaný cez Windows-1250 → reverzne to opravíme.
const _cp1250EncMap=(()=>{ try{ const d=new TextDecoder('windows-1250'); const m={}; for(let b=0;b<256;b++){ m[d.decode(new Uint8Array([b]))]=b; } return m; }catch(e){ return null; } })();
function _fixCp1250(s){
  if(!_cp1250EncMap||!s) return s;
  try{ const by=[]; for(const ch of s){ const b=_cp1250EncMap[ch]; by.push(b===undefined?(ch.charCodeAt(0)&0xFF):b); } return new TextDecoder('utf-8').decode(new Uint8Array(by)); }
  catch(e){ return s; }
}
function _cellDate(v){ if(v instanceof Date) return isNaN(v)?null:v; return pDate(String(v==null?'':v)); }
function _cellAmt(v){ return typeof v==='number'? v : pAmt(String(v==null?'':v)); }

// 365.bank: hlavička (Dátum, Popis, Suma (EUR), Typ, Poznámka), jeden znamienkový stĺpec
function parse365(data){
  const wb=XLSX.read(data,{type:'array',cellDates:true,raw:false});
  const ws=wb.Sheets['Transakcie']||wb.Sheets[wb.SheetNames[0]];
  const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,cellDates:true,defval:''});
  let hR=-1; for(let i=0;i<Math.min(10,rows.length);i++){ const j=(rows[i]||[]).map(x=>String(x||'').toLowerCase()).join('|'); if(j.includes('popis')&&j.includes('suma')){hR=i;break;} }
  if(hR<0)return [];
  const hds=rows[hR].map(h=>String(h||'').toLowerCase().trim());
  const fi=(...ts)=>{for(const t of ts){const i=hds.findIndex(h=>h.includes(t));if(i>=0)return i;}return -1;};
  const iD=fi('dátum','datum'), iM=fi('popis'), iA=fi('suma'), iN=fi('poznámka','poznamka');
  const txs=[];
  for(let i=hR+1;i<rows.length;i++){
    const r=rows[i]; if(!r||!r.some(x=>String(x).trim()))continue;
    const date=_cellDate(r[iD]); if(!date)continue;
    const amount=_cellAmt(r[iA]); if(!amount)continue;
    const merchant=String(r[iM]==null?'':r[iM]).trim();
    const note=iN>=0?String(r[iN]==null?'':r[iN]).trim():'';
    txs.push({date, amount, merchant:merchant||'—', description:merchant, info:note, source:'account'});
  }
  return txs;
}

// Slsp: hlavička ~r5 (Partner, Suma prichádzajúcich/odchádzajúcich, Dátum splatnosti), sumárne riadky na konci
function parseSlsp(data){
  const wb=XLSX.read(data,{type:'array',cellDates:true,raw:false});
  const ws=wb.Sheets[wb.SheetNames[0]];
  const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,cellDates:true,defval:''});
  let hR=-1; for(let i=0;i<Math.min(15,rows.length);i++){ const j=(rows[i]||[]).map(x=>String(x||'').toLowerCase()).join('|'); if(j.includes('partner')&&j.includes('suma')){hR=i;break;} }
  if(hR<0)return [];
  const hds=rows[hR].map(h=>String(h||'').toLowerCase().trim());
  const fi=(...ts)=>{for(const t of ts){const i=hds.findIndex(h=>h.includes(t));if(i>=0)return i;}return -1;};
  const iD=fi('dátum splatnosti','dátum','datum'), iIn=fi('prichádzajúcich','prichadzajucich'), iOut=fi('odchádzajúcich','odchadzajucich');
  const iP=fi('partner'), iDe=fi('popis transakcie','popis'), iIB=fi('iban partnera'), iNo=fi('poznámka','poznamka'), iCat=fi('kategória','kategoria');
  const txs=[];
  for(let i=hR+1;i<rows.length;i++){
    const r=rows[i]; if(!r)continue;
    const j=r.map(x=>String(x||'').toLowerCase()).join('|');
    if(j.includes('počet transakcií')||j.includes('pocet transakcii'))break;
    const date=_cellDate(r[iD]); if(!date)continue;
    const amount=(iIn>=0?_cellAmt(r[iIn]):0)+(iOut>=0?_cellAmt(r[iOut]):0);
    if(!amount)continue;
    const partner=String(iP>=0&&r[iP]!=null?r[iP]:'').trim();
    const desc=String(iDe>=0&&r[iDe]!=null?r[iDe]:'').trim();
    const iban=String(iIB>=0&&r[iIB]!=null?r[iIB]:'').trim();
    const note=String(iNo>=0&&r[iNo]!=null?r[iNo]:'').trim();
    const bcat=String(iCat>=0&&r[iCat]!=null?r[iCat]:'').trim();
    txs.push({date, amount, merchant:partner||desc||'—', description:desc, info:note, iban, bankCat:bcat||undefined, source:'account'});
  }
  return txs;
}

// Revolut: jeden stĺpec s comma-CSV, mojibake; polia Typ,Produkt,Dátum začiatku,Dátum dokončenia,Popis,Suma,Poplatok,Mena,State,Zostatok
function parseRevolut(data){
  const wb=XLSX.read(data,{type:'array'});
  const ws=wb.Sheets[wb.SheetNames[0]];
  const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:true,defval:''});
  const txs=[];
  for(let i=0;i<rows.length;i++){
    const cell=rows[i]&&rows[i][0]; if(!cell)continue;
    const line=_fixCp1250(String(cell));
    if(/^\s*Typ\s*,\s*Produkt/i.test(line))continue; // hlavička
    const p=line.split(','); if(p.length<10)continue;
    const tail=p.slice(p.length-5); // Suma,Poplatok,Mena,State,Zostatok
    const popis=p.slice(4,p.length-5).join(',').trim();
    const suma=tail[0], state=tail[3];
    if(state && !/DOKON/i.test(state)) continue; // len dokončené
    const date=pDate(p[3])||pDate(p[2]); if(!date)continue;
    const fee=Math.abs(pAmt(tail[1])||0);
    const amount=(pAmt(suma)||0)-fee; if(!amount)continue;
    txs.push({date, amount, merchant:popis||p[0]||'—', description:popis, info:String(p[1]||'').trim(), source:'account'});
  }
  return txs;
}

// Dedup pri importe do sekundárneho účtu (count-based: dátum+suma+obchodník v rámci banky)
function _importSecondaryTxs(accountId, parsed){
  const keyOf=t=>`${localDateKey(eDate(t)||t.date)}|${(t.amount||0).toFixed(2)}|${String(t.merchant||'').toLowerCase().trim()}`;
  const cnt={}; TX.filter(t=>txBank(t)===accountId).forEach(t=>{const k=keyOf(t);cnt[k]=(cnt[k]||0)+1;});
  let added=0, dup=0;
  parsed.forEach(t=>{
    const k=keyOf(t);
    if(cnt[k]>0){ cnt[k]--; dup++; return; }
    if(t.bankCat){ const cid=_resolveCatByLabel(t.bankCat); if(cid&&!t.category)t.category=cid; }
    delete t.bankCat;
    t.id='tx_'+Math.random().toString(36).slice(2); t.bank=accountId; t.source='account';
    TX.push(t); added++;
  });
  return {added, dup};
}

