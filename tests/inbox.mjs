import './lib/clock.mjs';
// Parser b-mail notifikácií (js/inbox.js, plán docs/plans/zber_dat.md).
// Fixtures v fixtures/bmail/ sú ANONYMIZOVANÉ kópie reálnych mailov — vymyslené IBAN,
// sumy, ID, mená a karta; zachovaný je tvar textu a všetky pasce z plánu §4.4.
// Reálne vzorky (tools/maily/) sú v .gitignore a do repa nesmú.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadApp } from './lib/dom.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, 'fixtures', 'bmail');
const read = f => fs.readFileSync(path.join(FIX, f), 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};
const eq = (name, got, exp) => {
  const g = JSON.stringify(got), e = JSON.stringify(exp);
  ok(name, g === e, `čakané ${e}, je ${g}`);
};

const { w } = await loadApp({});
const P = raw => w._ibParse(raw);

console.log('finTB inbox — parser b-mailov\n');

// Očakávaný výstup pre každú vzorku (len podstatné polia).
const EXPECT = {
  'acct-kredit-s-referenciou.eml': { kind: 'tx', bmSrc: 'acct', bmId: '150126/100001-1', typ: 'kredit',
    date: '2026-01-15', time: '09:00', amount: 1234.56, balance: 3456.78,
    iban: 'SK3112000000198742637541', popisKind: 'transfer', counterBank: '9999',
    counterPrefix: '000000', counterNumber: '0000000027', payerRef: '/VS1234/SS5678/KS9012',
    info: 'Test platba A', counterName: 'Firma Alfa, a.s.', warnings: [] },
  'acct-debet-prevod.eml': { kind: 'tx', bmSrc: 'acct', bmId: '150126/100002-1', typ: 'debet',
    date: '2026-01-15', time: '10:30', amount: -78.9, balance: 3377.88, popisKind: 'ref',
    ref: 'XX00000000000001', payerRef: 'REF-0000000001', info: 'Test platba B',
    counterName: 'Firma Beta s.r.o.', warnings: [] },
  // ID nesie dátum spracovania (11. 1.), transakcia je z 10. 1. — dátum sa berie z tela.
  'acct-kredit-bez-referencie.eml': { kind: 'tx', bmSrc: 'acct', bmId: '110126/10003-1', typ: 'kredit',
    date: '2026-01-10', time: '08:00', amount: 45.67, balance: 5000, payerRef: null,
    info: 'Test platba C', counterName: 'Osoba Gama', warnings: [] },
  'card-debet.eml': { kind: 'tx', bmSrc: 'card', bmId: '1000000005', typ: 'debet',
    date: '2026-01-21', time: '12:00', timeReal: true, amount: -11.11, creditAvail: 2988.89,
    cardNo: '4000**0001', merchant: 'OBCHOD DELTA.SK', place: 'MESTO A', country: 'SK',
    cardOp: 'dom nakup', status: 'autorizovana', isSplatka: false, warnings: [] },
  'card-kredit-reverz.eml': { kind: 'tx', bmSrc: 'card', bmId: '1000000006', typ: 'kredit',
    date: '2026-01-12', amount: 3.33, creditAvail: 500, merchant: 'PLATBA *OBCHOD EPSILON',
    country: 'DE', cardOp: 'int nakup reverz', status: null, isSplatka: false, warnings: [] },
  'card-uhrada.eml': { kind: 'tx', bmSrc: 'card', bmId: '1000000004', typ: 'uhrada',
    date: '2026-01-20', time: '00:00', timeReal: false, amount: 1000, creditAvail: 3000,
    cardNo: '4000**0001', isSplatka: true, warnings: [] },
  'card-uzavierka.eml': { kind: 'statement', bmSrc: 'card', bmId: '12345678', typ: 'uzavierka',
    cardNo: '4000**0001', owed: 900, minPay: 45, due: '2026-01-25', payAccount: '0000000043', warnings: [] },
};

ok('každá vzorka má očakávaný výstup', fs.readdirSync(FIX).filter(f => f.endsWith('.eml')).sort().join() ===
  Object.keys(EXPECT).sort().join());

for (const [file, exp] of Object.entries(EXPECT)) {
  const raw = read(file);
  for (const [variant, text] of [['LF', raw], ['CRLF', raw.replace(/\r?\n/g, '\r\n')]]) {
    const r = P(text);
    const got = Object.fromEntries(Object.keys(exp).map(k => [k, r[k]]));
    eq(`${file} (${variant})`, got, exp);
  }
}

// --- pasce z plánu §4.4, každá vlastným assertom ---
eq('pasca 1: „12,34" je 12.34, nie 12', w._ibAmt('12,34'), 12.34);
eq('pasca 1: „1 234,56" s medzerou v tisíckach', w._ibAmt('1 234,56'), 1234.56);
eq('pasca 1: tvrdá medzera v tisíckach', w._ibAmt('1 234,56'), 1234.56);
eq('pasca 1: kreditka „1234.56" s bodkou', w._ibAmt('1234.56'), 1234.56);
eq('pasca 1: nezmysel → null, nie 0', w._ibAmt('abc'), null);

{ // pasca 2: Cislo karty vs Meno karty
  ok('pasca 2: maska karty aj z „Meno karty" (úhrada)', P(read('card-uhrada.eml')).cardNo === '4000**0001');
}
{ // pasca 3: protistrana má dva názvy podľa smeru; ktorékoľvek z polí môže chýbať
  const raw = read('acct-debet-prevod.eml').replace(/^Referencia platitela:.*\r?\n/m, '').replace(/^Informacia pre prijemcu:.*\r?\n/m, '');
  const r = P(raw);
  ok('pasca 3: bez oboch polí → null, nie pád ani unknown', r.kind === 'tx' && r.payerRef === null && r.info === null && r.amount === -78.9);
  ok('pasca 3: debet môže mať aj „Referencia platitela"', P(read('acct-debet-prevod.eml')).payerRef === 'REF-0000000001');
}
{ // pasca 4: NOT PROVIDED
  const raw = read('acct-debet-prevod.eml').replace('Informacia pre prijemcu: Test platba B', 'Informacia pre prijemcu: NOT PROVIDED');
  eq('pasca 4: „NOT PROVIDED" → null', P(raw).info, null);
}
{ // pasca 5: veľkosť písmen v predmete
  const raw = read('card-debet.eml').replace('Subject: debet na kreditnej karte', 'Subject: DEBET NA KREDITNEJ KARTE');
  eq('pasca 5: predmet veľkými písmenami sa rozpozná', P(raw).typ, 'debet');
}
{ // pasca 6: diakritika — typ 6 je kódovaný RFC 2047 s diakritikou; aj nekódovaný variant
  const raw = read('card-uzavierka.eml').replace(/^Subject: .*$/m, 'Subject: Informácia o mesačnej uzávierke kreditnej karty');
  eq('pasca 6: uzávierka s diakritikou bez kódovania', P(raw).kind, 'statement');
}
{ // pasca 7: uzávierka nie je transakcia
  const r = P(read('card-uzavierka.eml'));
  ok('pasca 7: uzávierka nemá sumu ani nie je tx', r.kind === 'statement' && !('amount' in r));
}
{ // pasca 8: tri tvary ID, zdroj je vždy uvedený
  const ids = Object.keys(EXPECT).map(f => P(read(f))).map(r => r.bmSrc + ':' + r.bmId);
  ok('pasca 8: každý záznam má bmSrc', ids.every(x => /^(acct|card):/.test(x)));
  ok('pasca 8: kľúče bmSrc+bmId sú unikátne', new Set(ids).size === ids.length);
}
{ // pasca 9: obchodník s čiarkou v mene, mesto s pomlčkou
  eq('pasca 9: „FIRMA, s.r.o., MESTO B SK, dom nakup - autorizovana"',
    w._ibCardPopis('FIRMA, s.r.o., MESTO B SK, dom nakup - autorizovana').merchant, 'FIRMA, s.r.o.');
  eq('pasca 9: „BISTRO TEST, MESTO B - SK, …" → mesto bez pomlčky',
    w._ibCardPopis('BISTRO TEST, MESTO B - SK, dom nakup - autorizovana').place, 'MESTO B');
  eq('pasca 9: neznámy tvar → celý popis ako obchodník',
    w._ibCardPopis('NIECO UPLNE INE').merchant, 'NIECO UPLNE INE');
}
ok('pasca 10: čas 00:00 pri úhrade je označený ako neskutočný', P(read('card-uhrada.eml')).timeReal === false);
{ // pasca 11: pätička sa odreže už z textu tela (výstup _ibParse by ju neukázal ani bez orezania)
  const t = w._ibSplitMail(read('acct-debet-prevod.eml')).text;
  ok('pasca 11: telo po orezaní nemá pätičku', !/Poznamka:|Odporucame|TATRA BANKA/.test(t) && /Ucet protistrany/.test(t));
}
// Pasca 12 z plánu v2 (osobitný tvar platby debetnou kartou) neplatí — platba kartou
// z účtu má rovnaký tvar ako bežný debet (potvrdené 13. 12. 2026), kryje ju EXPECT.

// --- robustnosť: neznáme a poškodené maily nikdy nehádžu ---
eq('neznámy predmet → unknown', P('Subject: Akcia na hypotéku\n\nAhoj').kind, 'unknown');
eq('prázdny vstup → unknown', P('').kind, 'unknown');
eq('null → unknown', P(null).kind, 'unknown');
{
  const raw = read('acct-kredit-s-referenciou.eml').replace(/^15\.1\.2026 09:00 bol zostatok.*$/m, 'Zmenený text banky.');
  const r = P(raw);
  ok('zmenené telo → unknown, ale ID a zdroj z predmetu ostanú', r.kind === 'unknown' && r.bmId === '150126/100001-1' && r.bmSrc === 'acct');
}
{
  const raw = read('acct-debet-prevod.eml').replace('znizeny o', 'zvyseny o');
  ok('smer v tele ≠ predmet → varovanie, znamienko podľa predmetu',
    P(raw).amount === -78.9 && P(raw).warnings.includes('smer v tele nesedí s predmetom'));
}
{
  const raw = read('acct-debet-prevod.eml').replace(/^aktualny zostatok:.*$/m, 'aktualny zostatok:                            2 900,00 EUR');
  ok('rozdielne zostatky na účte → varovanie', P(raw).warnings.includes('aktuálny zostatok sa líši od účtovného'));
}
{ // quoted-printable a base64 telo (Cloudflare môže doručiť inak než Gmail)
  // Checkout s core.autocrlf=true dá fixtures v CRLF → normalizovať pred delením.
  const raw = read('card-debet.eml').replace(/\r\n/g, '\n');
  const [head, body] = raw.split(/\n\n([\s\S]*)/);
  const b64 = head.replace('Content-Transfer-Encoding: 7bit', 'Content-Transfer-Encoding: base64') + '\n\n' +
    Buffer.from(body, 'utf8').toString('base64').replace(/.{76}/g, '$&\n');
  eq('telo v base64', P(b64).amount, -11.11);
  const qp = head.replace('Content-Transfer-Encoding: 7bit', 'Content-Transfer-Encoding: quoted-printable') + '\n\n' +
    body.replace(/=/g, '=3D').replace(/(.{70})/g, '$1=\n');
  eq('telo v quoted-printable s mäkkými zlommi', P(qp).merchant, 'OBCHOD DELTA.SK');
}

// --- reťaz zostatkov na fixtures sedí (príprava na krok 5) ---
{
  const k = P(read('acct-kredit-s-referenciou.eml')), d = P(read('acct-debet-prevod.eml'));
  ok('reťaz účtu: zostatok_N − zostatok_N−1 = suma_N', Math.round((d.balance - k.balance) * 100) === Math.round(d.amount * 100));
  const u = P(read('card-uhrada.eml')), c = P(read('card-debet.eml'));
  ok('reťaz kreditky: rozdiel disponibilného = suma', Math.round((c.creditAvail - u.creditAvail) * 100) === Math.round(c.amount * 100));
}

console.log(`\n${pass} prešlo, ${fail} zlyhalo`);
process.exit(fail ? 1 : 0);
