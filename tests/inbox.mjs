import './lib/clock.mjs';
// Parser b-mail notifikácií (js/inbox.js, plán docs/plans/zber_dat.md).
// Fixtures v fixtures/bmail/ sú ANONYMIZOVANÉ kópie reálnych mailov — vymyslené IBAN,
// sumy, ID, mená a karta; zachovaný je tvar textu a všetky pasce z plánu §4.4.
// Reálne vzorky (tools/maily/) sú v .gitignore a do repa nesmú.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadApp } from './lib/dom.mjs';
import { JSDOM } from 'jsdom';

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

// ═══ Kontrola odosielateľa (_ibDkimOk) ═══
// Fixtures majú authserv „mx.example.test" a adresáta test@example.test; ako z b-mail Gmailu
// ich spravíme výmenou na mx.google.com a adresáta bmail@example.test.
const gmailize = raw => raw.replace('Authentication-Results: mx.example.test;', 'Authentication-Results: mx.google.com;')
  .replace('To: test@example.test', 'To: bmail@example.test');
{
  const g = gmailize(read('card-debet.eml'));
  ok('DKIM: mail z Gmailu s dkim+dmarc pass pre tatrabanka.sk → OK', w._ibDkimOk(g) === true);
  ok('DKIM: fixture s iným authserv → odmietnuté', w._ibDkimOk(read('card-debet.eml')) === false);
  ok('DKIM: vlastný authserv sa dá zadať (pre B/C)', w._ibDkimOk(read('card-debet.eml'), { authserv: 'mx.example.test' }) === true);
  ok('DKIM: dkim=fail → odmietnuté', w._ibDkimOk(g.replace('dkim=pass', 'dkim=fail')) === false);
  ok('DKIM: bez dmarc=pass → odmietnuté', w._ibDkimOk(g.replace('dmarc=pass', 'dmarc=fail')) === false);
  ok('DKIM: podpis cudzej domény „tatrabanka.sk.evil.test" → odmietnuté',
    w._ibDkimOk(g.replace('header.i=@tatrabanka.sk ', 'header.i=@tatrabanka.sk.evil.test ')) === false);
  ok('DKIM: iný odosielateľ → odmietnuté', w._ibDkimOk(g.replace('From: b-mail@tatrabanka.sk', 'From: b-mail@tatrabanka.sk.evil.test')) === false);
  ok('DKIM: odosielateľ s menom „Tatra <b-mail@…>" → OK', w._ibDkimOk(g.replace('From: b-mail@tatrabanka.sk', 'From: Tatra banka <b-mail@tatrabanka.sk>')) === true);
  // Podvrh: útočník vloží „dobrú" hlavičku nižšie, Gmail navrch pridá svoju s fail.
  const forged = 'Authentication-Results: mx.google.com;\n       dkim=fail header.i=@evil.test;\n       dmarc=fail header.from=tatrabanka.sk\n' +
    g.replace(/^From:/m, 'X-Dummy: 1\nFrom:');
  ok('DKIM: platí len prvá (Gmailova) hlavička, podvrhnutá nižšie sa ignoruje', w._ibDkimOk(forged) === false);
  // Replay: pravý b-mail iného klienta Tatry preposlaný na b-mail adresu — podpis platí, To nie.
  const to = { to: 'BMail@example.test' };
  ok('adresát: b-mail pre b-mail účet → OK (bez ohľadu na veľkosť písmen)', w._ibDkimOk(g, to) === true);
  ok('adresát: pravý b-mail iného klienta (replay) → odmietnuté', w._ibDkimOk(g.replace('To: bmail@example.test', 'To: cudzi@example.test'), to) === false);
  ok('adresát: viac adresátov → odmietnuté', w._ibDkimOk(g.replace('To: bmail@example.test', 'To: cudzi@example.test, bmail@example.test'), to) === false);
  ok('adresát: chýbajúca hlavička To → odmietnuté', w._ibDkimOk(g.replace(/^To: .*\n/m, ''), to) === false);
  ok('adresát: s menom „Fin <bmail@…>" → OK', w._ibDkimOk(g.replace('To: bmail@example.test', 'To: Fin <bmail@example.test>'), to) === true);
}

// ═══ Reťaz zostatkov (_ibChain) a dedup ═══
{
  const recs = Object.keys(EXPECT).map(f => P(read(f)));
  const ch = w._ibChain(recs);
  const by = id => ch.find(c => c.rec.bmId === id);
  ok('reťaz: každá tx je v reťazi, uzávierka nie', ch.length === 6 && !ch.some(c => c.rec.kind !== 'tx'));
  eq('reťaz účtu: prvý záznam nemá predchodcu', by('110126/10003-1').gap, null);
  eq('reťaz účtu: medzera pred kreditom 15. 1. (chýbajúce maily)', by('150126/100001-1').gap, -2777.78);
  eq('reťaz účtu: debet po krédite sedí', by('150126/100002-1').gap, 0);
  eq('reťaz kreditky: úhrada po vrátke — chýbajú pohyby za 1 500 €', by('1000000004').gap, 1500);
  eq('reťaz kreditky: debet po úhrade sedí', by('1000000005').gap, 0);
  const shuffled = [...recs].reverse();
  eq('reťaz: poradie vstupu nemení výsledok', w._ibChain(shuffled).map(c => c.rec.bmId + ':' + c.gap).sort(),
    ch.map(c => c.rec.bmId + ':' + c.gap).sort());
  const d = w._ibDedupe([...recs, P(read('card-debet.eml'))]);
  ok('dedup: ten istý mail dvakrát → jeden záznam', d.recs.length === recs.length && d.dup === 1);

  // Tri pohyby v tej istej minúte, vstup od najnovšieho (tak vracia Gmail) aj premiešaný.
  const mk = (id, amount, balance, iban = 'SK00TEST') => ({ kind: 'tx', bmSrc: 'acct', bmId: id, date: '2026-01-15', time: '10:30', amount, balance, iban });
  const same = [mk('a', -10, 90), mk('b', -10, 80), mk('c', 5, 85)];   // 100 → 90 → 80 → 85
  const start = mk('z', 0, 100); start.time = '09:00';
  for (const [name, input] of [['od najnovšieho', [same[2], same[1], same[0], start]], ['premiešané', [same[1], start, same[2], same[0]]]]) {
    const gaps = w._ibChain(input).map(c => c.rec.bmId + ':' + c.gap).join();
    eq(`reťaz: rovnaká minúta, ${name} → zoradené podľa nadväznosti zostatkov`, gaps, 'z:null,a:0,b:0,c:0');
  }
  const two = w._ibChain([mk('x1', -10, 90, 'SK00A'), mk('y1', -5, 495, 'SK00B'), { ...mk('x2', -10, 80, 'SK00A'), time: '11:00' }]);
  ok('reťaz: dva účty sa nemiešajú (každý IBAN vlastná reťaz)', two.find(c => c.rec.bmId === 'x2').gap === 0 && two.find(c => c.rec.bmId === 'y1').gap === null);
}
eq('base64url: UTF-8 a znaky - _', w._ibB64url(Buffer.from('Informácia ?>~', 'utf8').toString('base64url')), 'Informácia ?>~');

// ═══ Sťahovanie z Gmailu s podvrhnutým Google prihlásením a fetch ═══
{
  const B64 = s => Buffer.from(s, 'utf8').toString('base64url');
  const msgs = {
    m1: gmailize(read('acct-kredit-s-referenciou.eml')),
    m2: gmailize(read('acct-debet-prevod.eml')),
    m3: read('card-debet.eml'),                     // neoverený (authserv nie je Gmail)
    m4: gmailize(read('acct-debet-prevod.eml')),    // duplikát m2
    m5: gmailize(read('card-uhrada.eml')),          // v Spame
    m6: gmailize(read('card-kredit-reverz.eml')).replace('To: bmail@example.test', 'To: cudzi@example.test'),  // replay
  };
  const labels = { m5: ['SPAM'] };
  const setup = (email, { fail429 = 0, endless = false } = {}) => {
    const calls = [], revoked = [], cfgs = [];
    let left429 = fail429;
    w.localStorage.setItem('fintb_gd_cid', 'test.apps.googleusercontent.com');
    w.localStorage.setItem('fintb_ib_gmail', 'bmail@example.test');
    w.google = { accounts: { oauth2: {
      initTokenClient: cfg => { cfgs.push(cfg); return { requestAccessToken: () => cfg.callback({ access_token: 'TOK', expires_in: 3600 }) }; },
      hasGrantedAllScopes: () => true,
      revoke: (t, cb) => { revoked.push(t); cb && cb(); },
    } } };
    w.fetch = async (url, opts) => {
      calls.push(url);
      const auth = opts?.headers?.Authorization;
      const res = (status, body) => ({ ok: status === 200, status, json: async () => body });
      if (auth !== 'Bearer TOK') return res(401, {});
      const u = new URL(url);
      const p = u.pathname.replace('/gmail/v1/users/me/', '');
      if (p === 'profile') return res(200, { emailAddress: email });
      if (p === 'messages') {
        if (left429 > 0) { left429--; return res(429, {}); }
        if (endless) { const n = +(u.searchParams.get('pageToken') || 0);
          return res(200, { messages: Array.from({ length: 100 }, (_, i) => ({ id: 'm1' })), nextPageToken: String(n + 1) }); }
        return u.searchParams.get('pageToken')
          ? res(200, { messages: [{ id: 'm3' }, { id: 'm4' }, { id: 'm5' }, { id: 'm6' }] })
          : res(200, { messages: [{ id: 'm1' }, { id: 'm2' }], nextPageToken: 'P2' });
      }
      const id = decodeURIComponent(p.replace('messages/', ''));
      return msgs[id] ? res(200, { id, raw: B64(msgs[id]), labelIds: labels[id] || ['INBOX'], internalDate: '1768467000000' }) : res(404, {});
    };
    w._ibGmailSignOut();
    return { calls, revoked, cfgs };
  };

  let s = setup('BMail@example.test');
  const r = await w._ibGmailFetch({ days: 30 });
  ok('Gmail: login_hint = adresa b-mail účtu', s.cfgs[0]?.login_hint === 'bmail@example.test' && !('hint' in s.cfgs[0]));
  ok('Gmail: stránkovanie — všetkých 6 správ', r.total === 6 && r.truncated === false);
  ok('Gmail: duplikát odstránený', r.dup === 1 && r.recs.length === 5);
  ok('Gmail: overené maily sú tx s bmId', r.recs.filter(x => x.kind === 'tx').map(x => x.bmId).sort().join() === '1000000004,150126/100001-1,150126/100002-1');
  ok('Gmail: neoverený mail ide na dorovnanie', r.recs.some(x => x.kind === 'unknown' && x.gmailId === 'm3' && /DKIM/.test(x.reason)));
  ok('Gmail: pravý b-mail pre iného adresáta (replay) ide na dorovnanie', r.recs.some(x => x.kind === 'unknown' && x.gmailId === 'm6'));
  ok('Gmail: mail zo Spamu sa načíta s varovaním', r.recs.some(x => x.gmailId === 'm5' && x.inSpam && x.warnings.some(t => /Spame/.test(t))));
  ok('Gmail: dotaz filtruje odosielateľa, unix čas a hľadá aj v Spame/Koši',
    s.calls.some(c => /q=from%3Ab-mail%40tatrabanka.sk%20after%3A\d{10}(&|$)/.test(c) && /includeSpamTrash=true/.test(c)));
  ok('Gmail: adresa účtu sa porovnáva bez ohľadu na veľkosť písmen', !s.revoked.length);

  s = setup('bmail@example.test', { fail429: 2 });
  const r429 = await w._ibGmailFetch({ days: 30, wait: 1 });
  ok('Gmail: 429 dvakrát za sebou → opakuje a dokončí', r429.total === 6);
  s = setup('bmail@example.test', { fail429: 3 });
  let err = null;
  try { await w._ibGmailFetch({ days: 30, wait: 1 }); } catch (e) { err = e.message; }
  ok('Gmail: 429 aj po opakovaniach → zrozumiteľná chyba', /429/.test(err || ''));

  s = setup('bmail@example.test', { endless: true });
  const rt = await w._ibGmailFetch({ days: 30, wait: 1 });
  ok('Gmail: nad limit správ → truncated, nie ticho', rt.truncated === true && rt.total === 5000);

  s = setup('hlavny@example.test');
  err = null;
  try { await w._ibGmailFetch({ days: 30 }); } catch (e) { err = e.message; }
  ok('Gmail: iný prihlásený účet → chyba, súhlas odvolaný, správy sa nečítajú',
    /iný účet/.test(err || '') && s.revoked.includes('TOK') && !s.calls.some(c => /messages/.test(c)));

  s = setup('bmail@example.test');
  w.localStorage.removeItem('fintb_ib_gmail');
  err = null;
  try { await w._ibGmailFetch({ days: 30 }); } catch (e) { err = e.message; }
  ok('Gmail: bez adresy b-mail účtu sa ani nepýta o prístup', /adresu b-mail/.test(err || '') && !s.cfgs.length && !s.calls.length);

  s = setup('bmail@example.test');
  w.localStorage.removeItem('fintb_gd_cid');
  err = null;
  try { await w._ibGmailFetch({ days: 30 }); } catch (e) { err = e.message; }
  ok('Gmail: bez Client ID → zrozumiteľná chyba', /Client ID/.test(err || '') && !s.calls.length);
  w.localStorage.removeItem('fintb_ib_gmail');
}

// ═══ Stránka inbox.html (skúšobný beh) ═══
{
  const ROOT = path.resolve(HERE, '..');
  let html = fs.readFileSync(path.join(ROOT, 'inbox.html'), 'utf8')
    .replace(/<script src="https:\/\/accounts\.google\.com[^>]*><\/script>/, '')
    .replace(/<script src="js\/inbox\.js(?:\?v=\d+)?"><\/script>/, () => `<script>${fs.readFileSync(path.join(ROOT, 'js/inbox.js'), 'utf8')}</script>`);
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://example.test/inbox.html',
    beforeParse(win) {
      win.localStorage.setItem('fintb_gd_cid', 'test.apps.googleusercontent.com');
      win.localStorage.setItem('fintb_ib_gmail', 'bmail@example.test');
    } });
  const pw = dom.window, pd = pw.document;
  const B64 = s => Buffer.from(s, 'utf8').toString('base64url');
  const evil = gmailize(read('card-debet.eml')).replace(/^Subject: .*$/m, 'Subject: <img src=x onerror="window.__xss=1">Akcia')
    .replace('From: b-mail@tatrabanka.sk', 'From: b-mail@tatrabanka.sk');
  const box = { p1: gmailize(read('acct-kredit-s-referenciou.eml')), p2: gmailize(read('acct-debet-prevod.eml')),
    p3: gmailize(read('card-uhrada.eml')), p4: gmailize(read('card-debet.eml')), p5: gmailize(read('card-uzavierka.eml')), p6: evil };
  pw.google = { accounts: { oauth2: {
    initTokenClient: cfg => ({ requestAccessToken: () => cfg.callback({ access_token: 'TOK', expires_in: 3600 }) }),
    hasGrantedAllScopes: () => true, revoke: () => {} } } };
  pw.fetch = async url => {
    const res = body => ({ ok: true, status: 200, json: async () => body });
    const p = new URL(url).pathname.replace('/gmail/v1/users/me/', '');
    if (p === 'profile') return res({ emailAddress: 'bmail@example.test' });
    if (p === 'messages') return res({ messages: Object.keys(box).map(id => ({ id })) });
    const id = p.replace('messages/', '');
    return res({ id, raw: B64(box[id]) });
  };
  pd.getElementById('ib-load').click();
  for (let i = 0; i < 20 && !pd.querySelector('#ib-out-area table'); i++) await new Promise(r => setTimeout(r, 10));
  const txt = pd.getElementById('ib-out-area').textContent;
  ok('inbox.html: vykreslí účet, kartu aj uzávierku', /Účet \(2\)/.test(txt) && /Kreditná karta \(2\)/.test(txt) && /Mesačné uzávierky karty \(1\)/.test(txt));
  ok('inbox.html: reťaz ukáže ✓ pri sediacom zostatku', pd.querySelectorAll('#ib-out-area td').length > 0 && /✓/.test(txt));
  ok('inbox.html: suma v slovenskom formáte', /1\s?234,56/.test(txt));
  ok('inbox.html: HTML v predmete mailu sa zobrazí ako text, nespustí sa',
    !pd.querySelector('#ib-out-area img') && pw.__xss !== 1 && /<img src=x/.test(txt));
  ok('inbox.html: stav hlási hotovo', /Hotovo — 6 správ za 90 dní \(vrátane Spamu/.test(pd.getElementById('ib-stat').textContent));
  pw.close();
}

console.log(`\n${pass} prešlo, ${fail} zlyhalo`);
process.exit(fail ? 1 : 0);
