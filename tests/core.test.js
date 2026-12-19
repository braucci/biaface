// Prove del nucleo logico: `node --test tests/`
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../core.js';

const vicino = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('chiavi di data e percorsi anno/mese', () => {
  assert.equal(C.chiaveData(new Date(2026, 11, 19, 6, 25)), '2026-12-19');
  assert.equal(C.chiaveData(new Date(2016, 0, 5, 23, 59)), '2016-01-05');
  assert.equal(C.percorsoFoto('2016-01-05'), '2016/gennaio/2016-01-05.jpg');
  assert.equal(C.percorsoFoto('2026-12-19'), '2026/dicembre/2026-12-19.jpg');
  assert.throws(() => C.percorsoFoto('2026-02-30'));
});

test('percorso ↔ chiave: andata e ritorno su quattro anni', () => {
  const inizio = C.numeroGiorno('2024-01-01');
  for (let n = inizio; n < inizio + 1461; n++) {
    const chiave = C.chiaveDaNumero(n);
    assert.equal(C.chiaveDaPercorso(C.percorsoFoto(chiave)), chiave);
  }
  assert.equal(C.chiaveDaNumero(C.numeroGiorno('2024-02-29')), '2024-02-29');
});

test('file estranei o incoerenti vengono ignorati', () => {
  assert.equal(C.chiaveDaPercorso('README.md'), null);
  assert.equal(C.chiaveDaPercorso('2026/dicembre/2026-11-19.jpg'), null); // mese errato
  assert.equal(C.chiaveDaPercorso('2025/dicembre/2026-12-19.jpg'), null); // anno errato
  assert.equal(C.chiaveDaPercorso('2026/dicembre/2026-12-32.jpg'), null); // giorno inesistente
  assert.equal(C.chiaveDaPercorso('2026/dicembre/altro.jpg'), null);
});

test('date in chiaro', () => {
  assert.equal(C.dataEstesa('2026-12-19'), 'sabato 19 dicembre 2026');
  assert.equal(C.dataEstesa('2016-01-01'), 'venerdì 1 gennaio 2016');
  assert.equal(C.dataBreve('2026-12-19'), '19 dicembre 2026');
});

test('griglia del mese, settimana da lunedì', () => {
  const dic = C.grigliaMese(2026, 12); // 1 dicembre 2026 è martedì
  assert.equal(dic.length % 7, 0);
  assert.equal(dic[0], null);
  assert.deepEqual(dic[1], { giorno: 1, chiave: '2026-12-01' });
  assert.equal(dic.filter(Boolean).length, 31);
  const feb = C.grigliaMese(2027, 2);  // 1 febbraio 2027 è lunedì, 28 giorni
  assert.equal(feb.length, 28);
  assert.equal(feb[0].giorno, 1);
  assert.equal(C.grigliaMese(2024, 2).filter(Boolean).length, 29);
});

test('serie di giorni consecutivi', () => {
  const k = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-15', '2026-12-17', '2026-12-18'];
  assert.deepEqual(C.serie(k, '2026-12-19'), { attuale: 2, massima: 3 }); // oggi manca: vale fino a ieri
  assert.deepEqual(C.serie([...k, '2026-12-19'], '2026-12-19'), { attuale: 3, massima: 3 });
  assert.deepEqual(C.serie(k, '2026-12-21'), { attuale: 0, massima: 3 });
  assert.deepEqual(C.serie([], '2026-12-19'), { attuale: 0, massima: 0 });
  assert.deepEqual(C.serie(['2026-12-31', '2027-01-01'], '2027-01-01'), { attuale: 2, massima: 2 });
});

test('similitudine: porta esattamente gli occhi sul bersaglio', () => {
  const [q1, q2] = C.bersaglioOcchi();
  vicino(q1[1], 540); vicino(q2[1], 540);
  vicino(q2[0] - q1[0], 192);
  let seme = 42;
  const casuale = () => ((seme = (seme * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let i = 0; i < 500; i++) {
    const p1 = [casuale() * 1080, casuale() * 1920];
    const p2 = [p1[0] + 40 + casuale() * 300, p1[1] + (casuale() - 0.5) * 200];
    const T = C.similitudine(p1, p2, q1, q2);
    const r1 = C.applica(T, p1), r2 = C.applica(T, p2);
    vicino(r1[0], q1[0], 1e-6); vicino(r1[1], q1[1], 1e-6);
    vicino(r2[0], q2[0], 1e-6); vicino(r2[1], q2[1], 1e-6);
    // conserva gli angoli e scala le lunghezze di |a|
    const p3 = [casuale() * 1080, casuale() * 1920];
    const r3 = C.applica(T, p3);
    vicino(Math.hypot(r3[0] - r1[0], r3[1] - r1[1]), C.scala(T) * Math.hypot(p3[0] - p1[0], p3[1] - p1[1]), 1e-6);
    // inversa
    const indietro = C.inversa(T, r3);
    vicino(indietro[0], p3[0], 1e-6); vicino(indietro[1], p3[1], 1e-6);
  }
  assert.throws(() => C.similitudine([1, 1], [1, 1], q1, q2));
});

test('similitudine: scala e rotazione attese', () => {
  // occhi distanti 96 px e inclinati di 10° → scala 2, rotazione −10°
  const a = (10 * Math.PI) / 180, d = 96;
  const p1 = [300, 400], p2 = [300 + d * Math.cos(a), 400 + d * Math.sin(a)];
  const T = C.similitudine(p1, p2, ...C.bersaglioOcchi());
  vicino(C.scala(T), 2, 1e-9);
  vicino(C.rotazione(T), -10, 1e-9);
  assert.deepEqual(C.matriceCanvas(T), [T.ar, T.ai, -T.ai, T.ar, T.br, T.bi]);
});

test('centri degli occhi ordinati da sinistra a destra', () => {
  const punti = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
  punti[33] = { x: 0.30, y: 0.40 }; punti[133] = { x: 0.40, y: 0.40 };
  punti[362] = { x: 0.60, y: 0.42 }; punti[263] = { x: 0.70, y: 0.42 };
  const [s, d] = C.centriOcchi(punti, 1000, 2000);
  vicino(s[0], 350); vicino(s[1], 800); vicino(d[0], 650); vicino(d[1], 840);
  // immagine specchiata: l'ordine resta sinistra→destra
  [punti[33], punti[362]] = [punti[362], punti[33]];
  [punti[133], punti[263]] = [punti[263], punti[133]];
  const [s2, d2] = C.centriOcchi(punti, 1000, 2000);
  assert.ok(s2[0] < d2[0]);
});

test('copertura del fotogramma', () => {
  const piena = C.adattaCopertura(1080, 1920);
  assert.ok(C.copertura(piena, 1080, 1920));
  vicino(C.scala(piena), Math.max(960 / 1080, 1200 / 1920));
  const larga = C.adattaCopertura(1920, 1080);
  assert.ok(C.copertura(larga, 1920, 1080));
  // volto nell'angolo del sensore: il fotogramma esce dal sorgente
  const T = C.similitudine([50, 60], [280, 60], ...C.bersaglioOcchi());
  assert.equal(C.copertura(T, 1080, 1920), false);
});

test('ingombro: la copertura è possibile se e solo se l\'ingombro entra nel sorgente', () => {
  const w = 1080, h = 1920;
  // senza rotazione l'ingombro vale (W/k, H/k)
  const T0 = C.adattaCopertura(w, h);
  const [a0, b0] = C.ingombro(T0);
  vicino(a0, 960 / C.scala(T0), 1e-9); vicino(b0, 1200 / C.scala(T0), 1e-9);
  // fotogramma centrato sul sorgente: copertura ⇔ ingombro ≤ (w, h)
  let concordi = 0;
  for (let k = 0.6; k <= 1.6; k += 0.05) {
    for (let g = -20; g <= 20; g += 2.5) {
      const t = (g * Math.PI) / 180;
      const ar = k * Math.cos(t), ai = k * Math.sin(t);
      const p = [w / 2, h / 2], q = [480, 600];
      const T = { ar, ai, br: q[0] - (ar * p[0] - ai * p[1]), bi: q[1] - (ai * p[0] + ar * p[1]) };
      const [iw, ih] = C.ingombro(T);
      const entra = iw <= w + 1e-6 && ih <= h + 1e-6;
      assert.equal(C.copertura(T, w, h, 960, 1200, 1e-6), entra, `k=${k} θ=${g}`);
      concordi++;
    }
  }
  assert.ok(concordi > 300);
  // caso del primo scatto reale: volto grande e testa inclinata di 4,5°
  const t = (4.5 * Math.PI) / 180, e = 255;
  const T = C.similitudine([412, 900], [412 + e * Math.cos(t), 900 + e * Math.sin(t)], ...C.bersaglioOcchi());
  assert.ok(C.ingombro(T)[0] > w); // nessuno spostamento basterebbe: va allontanato il telefono
});

test('controlli dello scatto: casi tipici', () => {
  const w = 1080, h = 1920;
  const occhi = (e, gradi = 0, x0 = 444, y0 = 900) => {
    const t = (gradi * Math.PI) / 180;
    return C.similitudine([x0, y0], [x0 + e * Math.cos(t), y0 + e * Math.sin(t)], ...C.bersaglioOcchi());
  };
  const zero = { imb: 0, bec: 0, rap: 0.15 };
  // volto ben inquadrato, primo scatto: tutto verde, la distanza si fissa ora
  let e = C.esame({ T: occhi(170), w, h, media: zero });
  assert.equal(e.pronto, true); assert.equal(e.copre, true);
  assert.equal(e.distanza.valore, 'si fissa ora');
  assert.deepEqual(e.difetti, []); assert.equal(e.primoDifetto, null);
  // viso girato di 8°
  e = C.esame({ T: occhi(170), w, h, media: { ...zero, imb: -8.4 } });
  assert.equal(e.pronto, false); assert.equal(e.primoDifetto, 'frontale');
  assert.equal(e.frontale.valore, '8°');
  assert.match(e.difetti[0], /girato di 8°/);
  // telefono troppo in basso
  e = C.esame({ T: occhi(170), w, h, media: { ...zero, bec: 11 } });
  assert.equal(e.primoDifetto, 'altezza');
  assert.match(e.altezza.consiglio, /altezza degli occhi/);
  // più vicino del solito del 15 %
  e = C.esame({ T: occhi(170), w, h, media: { ...zero, rap: 0.115 }, distRif: 0.1 });
  assert.equal(e.primoDifetto, 'distanza'); assert.equal(e.distanza.valore, '+15 %');
  assert.match(e.distanza.consiglio, /^Allontana/);
  e = C.esame({ T: occhi(170), w, h, media: { ...zero, rap: 0.09 }, distRif: 0.1 });
  assert.equal(e.distanza.valore, '−10 %'); assert.equal(e.distanza.ok, true);
  // troppo vicino: non entra in alcun modo, e lo scatto resta bloccato
  e = C.esame({ T: occhi(260), w, h, media: zero });
  assert.equal(e.copre, false); assert.equal(e.primoDifetto, 'quadro');
  assert.match(e.quadro.consiglio, /^Allontana il telefono/);
  // entrerebbe con la testa diritta: va raddrizzata
  e = C.esame({ T: occhi(205, 9, 437, 900), w, h, media: zero });
  assert.equal(e.copre, false);
  assert.match(e.quadro.consiglio, /^Raddrizza/);
  // entra ma è fuori centro
  e = C.esame({ T: occhi(170, 0, 120, 900), w, h, media: zero });
  assert.equal(e.copre, false);
  assert.match(e.quadro.consiglio, /^Sposta/);
  // volto minuscolo: troppo piccolo
  e = C.esame({ T: occhi(60, 0, 510, 900), w, h, media: zero });
  assert.equal(e.quadro.ok, false); assert.match(e.quadro.consiglio, /^Avvicina/);
  // senza matrice d'assetto i due controlli angolari non bloccano
  e = C.esame({ T: occhi(170), w, h, media: { imb: 30, bec: 30, rap: 0.15 }, conAssetto: false });
  assert.equal(e.pronto, true); assert.equal(e.frontale.valore, '–');
});

test('angoli d\'assetto dalla matrice di rotazione', () => {
  const rad = Math.PI / 180;
  const R = (th, ps, ph) => { // Rx(θ)·Ry(ψ)·Rz(φ), per colonne in un vettore 4×4
    const [sx, cx, sy, cy, sz, cz] = [Math.sin(th), Math.cos(th), Math.sin(ps), Math.cos(ps), Math.sin(ph), Math.cos(ph)];
    const r = [
      [cy * cz, -cy * sz, sy],
      [sx * sy * cz + cx * sz, -sx * sy * sz + cx * cz, -sx * cy],
      [-cx * sy * cz + sx * sz, cx * sy * sz + sx * cz, cx * cy],
    ];
    return [r[0][0], r[1][0], r[2][0], 0, r[0][1], r[1][1], r[2][1], 0, r[0][2], r[1][2], r[2][2], 0, 1, 2, 30, 1];
  };
  for (const [th, ps, ph] of [[0, 0, 0], [5, -3, 2], [-12, 20, -8], [30, -40, 15]]) {
    const a = C.assetto(R(th * rad, ps * rad, ph * rad));
    vicino(a.beccheggio, th, 1e-9); vicino(a.imbardata, ps, 1e-9); vicino(a.rollio, ph, 1e-9);
    const scalata = R(th * rad, ps * rad, ph * rad).map((v, i) => (i < 12 ? v * 7 : v)); // insensibile alla scala
    vicino(C.assetto(scalata).imbardata, ps, 1e-9);
  }
});

test('disegno allineato: sequenza di trasformazioni sul contesto', () => {
  const chiamate = [];
  const ctx = {
    setTransform: (...a) => chiamate.push(['T', ...a]),
    fillRect: (...a) => chiamate.push(['R', ...a]),
    drawImage: (...a) => chiamate.push(['I', ...a.slice(1)]),
  };
  const T = { ar: 2, ai: 0.5, br: 10, bi: 20 };
  C.disegnaAllineata(ctx, {}, T);
  assert.deepEqual(chiamate, [
    ['T', 1, 0, 0, 1, 0, 0], ['R', 0, 0, 960, 1200],
    ['T', 2, 0.5, -0.5, 2, 10, 20], ['I', 0, 0], ['T', 1, 0, 0, 1, 0, 0],
  ]);
});

// ── Archivio GitHub con un server simulato ──────────────────────────────────

function gitHubFinto({ vuoto = false } = {}) {
  const file = new Map(); // percorso → sha
  const registro = [];
  let n = 0;
  const risposta = (status, corpo, headers = {}) => ({
    status, ok: status >= 200 && status < 300,
    headers: { get: (k) => headers[k.toLowerCase()] ?? null },
    json: async () => corpo,
    arrayBuffer: async () => new TextEncoder().encode(String(corpo)).buffer,
  });
  const fetchFn = async (url, opz) => {
    const u = new URL(url);
    const p = u.pathname.replace('/repos/biagio/archivio', '');
    registro.push({ metodo: opz.method, p, opz });
    if (opz.headers.Authorization !== 'Bearer buono') return risposta(401, {});
    if (opz.method === 'GET' && p === '') return risposta(200, { private: true, default_branch: 'main' });
    if (opz.method === 'GET' && p === '/git/trees/main') {
      if (vuoto && file.size === 0) return risposta(409, { message: 'Git Repository is empty.' });
      const tree = [...file].map(([path, sha]) => ({ path, sha, type: 'blob', size: 10 }));
      tree.push({ path: 'README.md', sha: 'x', type: 'blob', size: 3 }, { path: '2026', sha: 'y', type: 'tree' });
      return risposta(200, { tree });
    }
    if (opz.method === 'PUT' && p.startsWith('/contents/')) {
      const percorso = decodeURIComponent(p.slice('/contents/'.length));
      const corpo = JSON.parse(opz.body);
      if (file.has(percorso) && !corpo.sha) return risposta(422, { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' });
      const sha = `sha${++n}`;
      file.set(percorso, sha);
      return risposta(201, { content: { sha, size: corpo.content.length } });
    }
    if (opz.method === 'DELETE' && p.startsWith('/contents/')) {
      const percorso = decodeURIComponent(p.slice('/contents/'.length));
      const corpo = JSON.parse(opz.body);
      if (!file.has(percorso)) return risposta(404, {});
      if (file.get(percorso) !== corpo.sha) return risposta(409, {});
      file.delete(percorso);
      return risposta(200, {});
    }
    if (opz.method === 'GET' && p.startsWith('/git/blobs/')) return risposta(200, 'JPEG');
    return risposta(404, {});
  };
  return { fetchFn, file, registro };
}

const nuovoArchivio = (finto, token = 'buono') =>
  new C.ArchivioGitHub({ proprietario: 'biagio', repository: 'archivio', token, fetchFn: finto.fetchFn });

test('archivio: salvataggio, cartelle anno/mese, elenco filtrato', async () => {
  const finto = gitHubFinto({ vuoto: true });
  const a = nuovoArchivio(finto);
  assert.deepEqual(await a.info(), { privato: true, ramo: 'main' });
  assert.deepEqual(await a.elenco(), []); // repository vuoto
  const f = await a.salva('2026-12-19', 'QUJD', 'Foto del 2026-12-19 (iPhone)');
  assert.equal(f.percorso, '2026/dicembre/2026-12-19.jpg');
  await a.salva('2027-01-01', 'QUJD', 'x');
  assert.deepEqual([...finto.file.keys()], ['2026/dicembre/2026-12-19.jpg', '2027/gennaio/2027-01-01.jpg']);
  const elenco = await a.elenco();
  assert.deepEqual(elenco.map((v) => v.chiave), ['2026-12-19', '2027-01-01']); // README e cartelle esclusi
  const put = finto.registro.find((r) => r.metodo === 'PUT');
  assert.equal(JSON.parse(put.opz.body).sha, undefined); // creazione pura: mai sovrascrittura
  assert.equal(put.opz.cache, 'no-store');
});

test('archivio: una sola foto al giorno fra due dispositivi', async () => {
  const finto = gitHubFinto();
  const iphone = nuovoArchivio(finto), mac = nuovoArchivio(finto);
  // i due dispositivi tentano insieme: uno solo deve riuscire
  const esiti = await Promise.allSettled([
    iphone.salva('2026-12-19', 'QQ==', 'iPhone'),
    mac.salva('2026-12-19', 'Qg==', 'Mac'),
  ]);
  assert.equal(esiti.filter((e) => e.status === 'fulfilled').length, 1);
  const rifiutato = esiti.find((e) => e.status === 'rejected');
  assert.equal(rifiutato.reason.codice, 'ESISTE');
  assert.equal(finto.file.size, 1);
  // anche più tardi il giorno resta bloccato, il successivo no
  await assert.rejects(mac.salva('2026-12-19', 'Qw==', 'Mac'), (e) => e.codice === 'ESISTE');
  await mac.salva('2026-12-20', 'Qw==', 'Mac');
  assert.equal(finto.file.size, 2);
});

test('archivio: rifare la foto di oggi', async () => {
  const finto = gitHubFinto();
  const a = nuovoArchivio(finto);
  const f = await a.salva('2026-12-19', 'QQ==', 'primo scatto');
  await assert.rejects(a.salva('2026-12-19', 'Qg==', 'secondo'), (e) => e.codice === 'ESISTE');
  await a.elimina(f.chiave, f.sha, 'elimina');
  assert.equal(finto.file.size, 0);
  const del = finto.registro.find((r) => r.metodo === 'DELETE');
  assert.equal(JSON.parse(del.opz.body).sha, f.sha);
  await a.elimina(f.chiave, f.sha, 'di nuovo'); // già eliminata: nessun errore
  await a.salva('2026-12-19', 'Qg==', 'secondo scatto');
  assert.deepEqual((await a.elenco()).map((v) => v.chiave), ['2026-12-19']);
  const m = new C.ArchivioMemoria({ chiavi: ['2026-12-19'] });
  await m.elimina('2026-12-19');
  assert.equal((await m.elenco()).length, 0);
});

test('archivio: errori leggibili', async () => {
  const finto = gitHubFinto();
  await assert.rejects(nuovoArchivio(finto, 'cattivo').info(), (e) => e.codice === 'TOKEN');
  const giu = new C.ArchivioGitHub({ proprietario: 'a', repository: 'b', token: 't', fetchFn: async () => { throw new TypeError('rete'); } });
  await assert.rejects(giu.info(), (e) => e.codice === 'RETE');
  const blob = await nuovoArchivio(finto).leggi('abc');
  assert.equal(blob.type, 'image/jpeg');
  assert.equal(await blob.text(), 'JPEG');
});

test('archivio in memoria: stesso blocco giornaliero', async () => {
  const m = new C.ArchivioMemoria({ chiavi: ['2026-12-17', '2026-12-18'], generatore: async () => new Blob(['finta']) });
  assert.equal((await m.elenco()).length, 2);
  await m.salva('2026-12-19', 'QUJD');
  await assert.rejects(m.salva('2026-12-19', 'QUJD'), (e) => e.codice === 'ESISTE');
  assert.equal(await (await m.leggi('mem-2026-12-19')).text(), 'ABC');
  assert.equal(await (await m.leggi('mem-2026-12-17')).text(), 'finta');
});
