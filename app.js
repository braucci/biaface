// BiaFace — interfaccia. La logica pura sta in core.js.
import * as C from './core.js?v=1.2.0';

const { W, H } = C.FORMATO;

// Rilevatore dei punti del volto (MediaPipe Face Landmarker), caricato solo all'apertura della fotocamera.
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODELLO = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const $ = (s, r = document) => r.querySelector(s);
const nascondi = (el, si) => el.toggleAttribute('hidden', !!si);
const limita = (x, a, b) => Math.min(b, Math.max(a, x));
const numero = (x, cifre = 0) => x.toLocaleString('it-IT', { minimumFractionDigits: cifre, maximumFractionDigits: cifre });

// ───────────────────────────── Memoria locale ─────────────────────────────

const memoria = {
  leggi(k, predefinito = null) {
    try { const v = localStorage.getItem(`biaface.${k}`); return v === null ? predefinito : JSON.parse(v); }
    catch { return predefinito; }
  },
  scrivi(k, v) { try { localStorage.setItem(`biaface.${k}`, JSON.stringify(v)); } catch { /* memoria non disponibile */ } },
  togli(k) { try { localStorage.removeItem(`biaface.${k}`); } catch { /* idem */ } },
};

// Copia locale delle foto già scaricate (IndexedDB), indicizzata per sha: il montaggio non le riscarica.
const copie = {
  db: null,
  ram: new Map(),
  apri() {
    return new Promise((fatto) => {
      try {
        const r = indexedDB.open('biaface', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('foto');
        r.onsuccess = () => { this.db = r.result; fatto(); };
        r.onerror = () => fatto();
      } catch { fatto(); }
    });
  },
  prendi(sha) {
    if (this.ram.has(sha)) return Promise.resolve(this.ram.get(sha));
    if (!this.db) return Promise.resolve(null);
    return new Promise((fatto) => {
      try {
        const r = this.db.transaction('foto').objectStore('foto').get(sha);
        r.onsuccess = () => fatto(r.result ?? null);
        r.onerror = () => fatto(null);
      } catch { fatto(null); }
    });
  },
  metti(sha, blob) {
    if (!this.db) { this.ram.set(sha, blob); return Promise.resolve(); }
    return new Promise((fatto) => {
      try {
        const t = this.db.transaction('foto', 'readwrite');
        t.objectStore('foto').put(blob, sha);
        t.oncomplete = () => fatto();
        t.onerror = t.onabort = () => { this.ram.set(sha, blob); fatto(); };
      } catch { this.ram.set(sha, blob); fatto(); }
    });
  },
};

// ───────────────────────────────── Stato ─────────────────────────────────

const stato = {
  archivio: null,
  demo: false,
  config: null,
  foto: new Map(),   // chiave → { chiave, percorso, sha }
  ordine: [],        // chiavi in ordine cronologico
  oggi: C.chiaveData(),
  vista: null,       // { anno, mese } mostrati nel calendario
  inSincronia: false,
};

function impostaFoto(lista) {
  stato.foto = new Map(lista.map((f) => [f.chiave, f]));
  stato.ordine = [...stato.foto.keys()].sort();
}

async function blobFoto(chiave) {
  const f = stato.foto.get(chiave);
  if (!f) throw new Error(`Foto assente: ${chiave}`);
  let blob = stato.demo ? null : await copie.prendi(f.sha);
  if (!blob) {
    blob = await stato.archivio.leggi(f.sha);
    if (!stato.demo) await copie.metti(f.sha, blob);
  }
  return blob;
}

// ───────────────────────────────── Avvisi ─────────────────────────────────

let avvisoTimer = 0;
function avviso(testo, errore = false) {
  const el = $('#avviso');
  el.textContent = testo;
  el.classList.toggle('errore', errore);
  el.hidden = false;
  clearTimeout(avvisoTimer);
  avvisoTimer = setTimeout(() => { el.hidden = true; }, errore ? 7000 : 3500);
}

const messaggio = (e) => (e instanceof C.ErroreArchivio ? e.message : `Errore imprevisto: ${e?.message ?? e}`);

// ─────────────────────────────── Sincronia ───────────────────────────────

async function sincronizza({ silenzioso = false } = {}) {
  if (stato.inSincronia) return false;
  stato.inSincronia = true;
  const el = $('#sync-testo');
  if (!silenzioso) { el.textContent = 'Aggiorno…'; el.classList.remove('errore'); }
  try {
    const lista = await stato.archivio.elenco();
    impostaFoto(lista);
    if (!stato.demo) memoria.scrivi('elenco', lista);
    const ora = new Date();
    el.textContent = `Allineato alle ${String(ora.getHours()).padStart(2, '0')}:${String(ora.getMinutes()).padStart(2, '0')}`;
    el.classList.remove('errore');
    return true;
  } catch (e) {
    el.textContent = 'Non allineato';
    el.classList.add('errore');
    if (!silenzioso) avviso(messaggio(e), true);
    return false;
  } finally {
    stato.inSincronia = false;
    stato.oggi = C.chiaveData();
    disegnaCruscotto();
  }
}

// ─────────────────────────────── Cruscotto ───────────────────────────────

let urlOggi = null, chiaveOggiMostrata = null;

function disegnaCruscotto() {
  disegnaOggi();
  disegnaCalendario();
  disegnaRiepilogo();
  disegnaMontaggio();
}

function disegnaOggi() {
  $('#oggi-data').textContent = C.dataEstesa(stato.oggi);
  const fatta = stato.foto.has(stato.oggi);
  const st = $('#oggi-stato');
  st.classList.toggle('fatto', fatta);
  st.textContent = fatta
    ? 'Foto di oggi registrata. Il prossimo scatto è disponibile da domani.'
    : stato.ordine.length
      ? 'La foto di oggi manca ancora.'
      : 'L\'archivio è vuoto: la serie comincia con lo scatto di oggi.';
  $('#btn-scatta').hidden = fatta;
  mostraAnteprima(fatta ? stato.oggi : stato.ordine.at(-1) ?? null);
}

async function mostraAnteprima(chiave) {
  const img = $('#oggi-img'), guida = $('#oggi-guida'), quadro = $('#oggi-quadro'), dida = $('#oggi-didascalia');
  quadro.classList.toggle('di-oggi', chiave === stato.oggi);
  dida.textContent = !chiave
    ? 'In ogni foto gli occhi cadranno sui due cerchi.'
    : chiave === stato.oggi ? 'Scatto di oggi' : `Ultimo scatto: ${C.dataEstesa(chiave)}`;
  if (chiave === chiaveOggiMostrata) return;
  chiaveOggiMostrata = chiave;
  if (urlOggi) { URL.revokeObjectURL(urlOggi); urlOggi = null; }
  if (!chiave) { img.hidden = true; nascondi(guida, false); return; }
  try {
    const blob = await blobFoto(chiave);
    if (chiaveOggiMostrata !== chiave) return;
    urlOggi = URL.createObjectURL(blob);
    img.src = urlOggi;
    img.alt = `Foto del ${C.dataBreve(chiave)}`;
    img.hidden = false;
    nascondi(guida, true);
  } catch { chiaveOggiMostrata = null; }
}

function disegnaCalendario() {
  const { anno, mese } = stato.vista;
  $('#cal-titolo').textContent = `${C.MESI[mese - 1]} ${anno}`;
  const celle = C.grigliaMese(anno, mese).map((c) => {
    if (!c) { const v = document.createElement('div'); v.className = 'cal-cella vuota'; return v; }
    const conFoto = stato.foto.has(c.chiave);
    const el = document.createElement(conFoto ? 'button' : 'div');
    el.className = 'cal-cella';
    if (conFoto) {
      el.type = 'button';
      el.classList.add('con-foto');
      el.setAttribute('aria-label', `${C.dataBreve(c.chiave)}: rivedi la foto`);
      el.addEventListener('click', () => apriVisore(c.chiave));
    }
    if (c.chiave === stato.oggi) el.classList.add('odierna');
    if (c.chiave > stato.oggi) el.classList.add('futuro');
    const n = document.createElement('span'); n.textContent = c.giorno;
    const p = document.createElement('span'); p.className = 'pallino';
    el.append(n, p);
    return el;
  });
  $('#cal-griglia').replaceChildren(...celle);
  const o = C.scomponi(stato.oggi);
  $('#cal-succ').disabled = anno > o.anno || (anno === o.anno && mese >= o.mese);
}

function spostaMese(delta) {
  let { anno, mese } = stato.vista;
  mese += delta;
  if (mese < 1) { mese = 12; anno--; }
  if (mese > 12) { mese = 1; anno++; }
  stato.vista = { anno, mese };
  disegnaCalendario();
}

function disegnaRiepilogo() {
  const n = stato.ordine.length;
  const s = C.serie(stato.ordine, stato.oggi);
  const giorni = (k) => (k === 1 ? '1 giorno' : `${k} giorni`);
  const voci = [
    ['Foto in archivio', numero(n)],
    ['Serie in corso', giorni(s.attuale)],
    ['Serie più lunga', giorni(s.massima)],
    ['Prima foto', n ? C.dataBreve(stato.ordine[0]) : '–'],
  ];
  $('#riepilogo').replaceChildren(...voci.map(([t, v]) => {
    const d = document.createElement('div');
    const dt = document.createElement('dt'); dt.textContent = t;
    const dd = document.createElement('dd'); dd.textContent = v;
    d.append(dt, dd);
    return d;
  }));
}

function disegnaMontaggio() {
  const n = stato.ordine.length;
  const durata = +$('#mont-durata').value;
  $('#mont-durata-val').textContent = `${numero(durata, 2)} s`;
  const btn = $('#btn-montaggio');
  btn.disabled = n < 2;
  $('#mont-info').textContent = n < 2
    ? 'Il montaggio mette in fila le foto in ordine di data. Servono almeno due foto.'
    : `${numero(n)} foto in ordine di data, ${numero(n * durata + 1.2, 1)} secondi di video. Ogni nuovo scatto si aggiunge in coda.`;
}

// ───────────────────────────────── Visore ─────────────────────────────────

const visore = { indice: 0, url: null, gettone: 0 };

async function apriVisore(chiave) {
  visore.indice = stato.ordine.indexOf(chiave);
  if (visore.indice < 0) return;
  const d = $('#visore');
  if (!d.open) d.showModal();
  await mostraNelVisore();
}

async function mostraNelVisore() {
  const chiave = stato.ordine[visore.indice];
  const gettone = ++visore.gettone;
  $('#visore-titolo').textContent = C.dataEstesa(chiave);
  $('#visore-pos').textContent = `${visore.indice + 1} di ${stato.ordine.length}`;
  $('#visore-prec').disabled = visore.indice === 0;
  $('#visore-succ').disabled = visore.indice === stato.ordine.length - 1;
  try {
    const blob = await blobFoto(chiave);
    if (gettone !== visore.gettone) return;
    if (visore.url) URL.revokeObjectURL(visore.url);
    visore.url = URL.createObjectURL(blob);
    const img = $('#visore-img');
    img.src = visore.url;
    img.alt = `Foto del ${C.dataBreve(chiave)}`;
  } catch (e) { avviso(messaggio(e), true); }
}

function passoVisore(delta) {
  const i = visore.indice + delta;
  if (i < 0 || i >= stato.ordine.length) return;
  visore.indice = i;
  mostraNelVisore();
}

// ─────────────────────────── Data in sovraimpressione ───────────────────────────

/** Scrive la data in alto nel fotogramma: fa parte del file salvato. */
function timbraData(ctx, chiave) {
  const fascia = H * 0.1;
  const sfumo = ctx.createLinearGradient(0, 0, 0, fascia);
  sfumo.addColorStop(0, 'rgba(0,0,0,0.66)');
  sfumo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sfumo;
  ctx.fillRect(0, 0, W, fascia);
  const testo = C.dataEstesa(chiave);
  ctx.font = `600 ${Math.round(W * 0.036)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const larghezza = ctx.measureText(testo).width;
  const r = W * 0.0095, stacco = W * 0.02;
  const x0 = (W - (larghezza + 2 * r + stacco)) / 2, y = H * 0.037;
  ctx.fillStyle = '#e0202b';
  ctx.beginPath(); ctx.arc(x0 + r, y, r, 0, 2 * Math.PI); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(testo, x0 + 2 * r + stacco, y + 1);
}

function base64DaBlob(blob) {
  return new Promise((fatto, errore) => {
    const l = new FileReader();
    l.onload = () => fatto(String(l.result).split(',')[1]);
    l.onerror = () => errore(l.error);
    l.readAsDataURL(blob);
  });
}

// ─────────────────────────────── Fotocamera ───────────────────────────────
//
// Durante l'inquadratura il volto resta fermo sullo schermo (lo allinea l'app),
// quindi a occhio non si vede se si è storti o lontani: il giudizio lo danno
// i quattro controlli di C.esame, mostrati a parole, con la cornice verde o ambra.

const cam = {
  attiva: false, fase: 'live', modo: 'carico', // modo: carico | auto | manuale
  flusso: null, rilevatore: null, ctx: null, raf: 0,
  esame: null,        // controlli sul fotogramma corrente
  esameScatto: null,  // controlli congelati all'istante dello scatto
  media: null,        // medie mobili di assetto e distanza: smorzano il tremolio delle letture
  prontoDa: 0, ultimoTesto: 0, conto: 0,
  chiave: null, urlFantasma: null, dim: '',
  auto: true, opacita: 0.3,
};
const [BERSAGLIO_S, BERSAGLIO_D] = C.bersaglioOcchi();
const CONTO_MS = 3000;   // conto alla rovescia dello scatto automatico
const SMORZA = 0.3;      // peso del fotogramma nuovo nelle medie mobili
const SEGNI = { ok: '✓', no: '!', attesa: '·' };

function scrivi(el, testo, classe) {
  if (el.textContent !== testo) el.textContent = testo;
  if (classe !== undefined && el.dataset.classe !== classe) {
    el.classList.remove('ok', 'attenzione');
    if (classe) el.classList.add(classe);
    el.dataset.classe = classe;
  }
}
const statoCamera = (testo, classe = '') => scrivi($('#cam-stato'), testo, classe);

async function caricaRilevatore() {
  if (cam.rilevatore) return;
  const visione = await import(`${MP}/vision_bundle.mjs`);
  const file = await visione.FilesetResolver.forVisionTasks(`${MP}/wasm`);
  const opzioni = (delegato) => ({
    baseOptions: { modelAssetPath: MODELLO, delegate: delegato },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFacialTransformationMatrixes: true,
  });
  try { cam.rilevatore = await visione.FaceLandmarker.createFromOptions(file, opzioni('GPU')); }
  catch { cam.rilevatore = await visione.FaceLandmarker.createFromOptions(file, opzioni('CPU')); }
}

function scriviModo() {
  const etichetta = { carico: 'avvio…', auto: 'allineamento automatico', manuale: 'allineamento manuale' }[cam.modo];
  $('#cam-modo').textContent = cam.dim ? `${etichetta}\nsensore ${cam.dim}` : etichetta;
}

const MSG_MANUALE = 'Porta gli occhi sui due cerchi rossi e il viso dentro l\'ovale, poi scatta.';

function impostaModo(modo) {
  cam.modo = modo;
  scriviModo();
  nascondi($('#cam-guida'), modo === 'auto');
  $('#controlli').hidden = modo !== 'auto';
  if (modo === 'manuale') {
    $('#cam-scatta').disabled = false;
    statoCamera(MSG_MANUALE);
  }
}

function mostraControlli(e) {
  for (const li of document.querySelectorAll('#controlli li')) {
    const c = li.dataset.c;
    const st = !e ? 'attesa' : e[c].ok ? 'ok' : 'no';
    if (li.dataset.stato !== st) {
      li.dataset.stato = st;
      li.querySelector('.segno').textContent = SEGNI[st];
    }
    scrivi(li.querySelector('.valore'), e ? e[c].valore : '');
  }
}

function mostraConto(n) {
  if (cam.conto === n) return;
  cam.conto = n;
  const el = $('#cam-conto');
  el.textContent = n ? String(n) : '';
  el.hidden = !n;
}

function cornice(stato) { // 'pronto' | 'attesa' | ''
  const t = $('#cam-tela');
  t.classList.toggle('pronto', stato === 'pronto');
  t.classList.toggle('attesa', stato === 'attesa');
}

function mostraFantasma(confronto = false) {
  const img = $('#cam-fantasma');
  if (!cam.urlFantasma) { img.hidden = true; return; }
  if (confronto) { img.style.opacity = 1; img.hidden = false; return; }
  img.style.opacity = cam.opacita;
  img.hidden = cam.fase !== 'live' || cam.opacita <= 0;
}

async function apriFotocamera({ senzaSincronia = false } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    avviso('Questo browser non dà accesso alla fotocamera (serve una pagina https).', true);
    return;
  }
  if (!senzaSincronia) await sincronizza({ silenzioso: true });
  if (stato.foto.has(stato.oggi)) { avviso('La foto di oggi è già in archivio.'); return; }

  $('#fotocamera').hidden = false;
  document.body.style.overflow = 'hidden';
  cam.ctx = $('#cam-canvas').getContext('2d', { alpha: false });
  cam.ctx.fillStyle = '#20242a'; cam.ctx.fillRect(0, 0, W, H);
  cam.distRif = memoria.leggi('distanzaRif');
  cam.auto = memoria.leggi('autoScatto', true);
  cam.opacita = memoria.leggi('fantasma', 0.3);
  cam.media = null; cam.esame = null;
  $('#cam-data').textContent = C.dataBreve(stato.oggi);
  impostaModo('carico');
  faseLive();
  statoCamera('Avvio la fotocamera…');
  $('#cam-scatta').disabled = true;
  mostraControlli(null);

  try {
    cam.flusso = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1440 } },
    });
  } catch (e) {
    chiudiFotocamera();
    avviso(e?.name === 'NotAllowedError'
      ? 'Accesso alla fotocamera negato: consentilo nelle impostazioni del browser.'
      : 'Nessuna fotocamera disponibile su questo dispositivo.', true);
    return;
  }
  const video = $('#cam-video');
  video.srcObject = cam.flusso;
  try { await video.play(); } catch { /* parte al primo fotogramma utile */ }
  cam.attiva = true;
  cam.raf = requestAnimationFrame(cicloFotocamera);
  preparaFantasma();

  if (new URLSearchParams(location.search).has('manuale')) { impostaModo('manuale'); return; }
  statoCamera('Preparo il riconoscimento del volto…');
  const scadenza = new Promise((_, no) => setTimeout(() => no(new Error('tempo scaduto')), 30000));
  try {
    await Promise.race([caricaRilevatore(), scadenza]);
    if (cam.attiva) impostaModo('auto');
  } catch {
    if (cam.attiva) { impostaModo('manuale'); avviso('Riconoscimento del volto non disponibile: allineamento manuale con le guide.'); }
  }
}

async function preparaFantasma() {
  $('#cam-fantasma').hidden = true;
  const precedente = stato.ordine.filter((k) => k < stato.oggi).pop();
  if (!precedente) return;
  try {
    const blob = await blobFoto(precedente);
    if (!cam.attiva) return;
    if (cam.urlFantasma) URL.revokeObjectURL(cam.urlFantasma);
    cam.urlFantasma = URL.createObjectURL(blob);
    $('#cam-fantasma').src = cam.urlFantasma;
    mostraFantasma();
  } catch { /* senza foto precedente si scatta lo stesso */ }
}

function cicloFotocamera(ora) {
  if (!cam.attiva) return;
  cam.raf = requestAnimationFrame(cicloFotocamera);
  if (cam.fase !== 'live') return;
  const video = $('#cam-video');
  const w = video.videoWidth, h = video.videoHeight;
  if (video.readyState < 2 || !w || !h) return;
  if (cam.dim !== `${w}\u00a0×\u00a0${h}`) { cam.dim = `${w}\u00a0×\u00a0${h}`; scriviModo(); }

  let T = null, lettura = null;
  if (cam.modo === 'auto') {
    let esito = null;
    try { esito = cam.rilevatore.detectForVideo(video, ora); } catch { /* fotogramma saltato */ }
    const punti = esito?.faceLandmarks?.[0];
    if (punti) {
      const [s, d] = C.centriOcchi(punti, w, h);
      if (Math.hypot(d[0] - s[0], d[1] - s[1]) > 8) {
        T = C.similitudine(s, d, BERSAGLIO_S, BERSAGLIO_D);
        const m = esito.facialTransformationMatrixes?.[0]?.data;
        lettura = {
          assetto: m ? C.assetto(m) : null,
          rapporto: Math.hypot(d[0] - s[0], d[1] - s[1]) / Math.min(w, h),
        };
      }
    }
  }
  C.disegnaAllineata(cam.ctx, video, T ?? C.adattaCopertura(w, h));
  if (cam.modo === 'auto') aggiornaLetture(lettura, T, w, h, ora);
}

function aggiornaLetture(l, T, w, h, ora) {
  nascondi($('#cam-guida'), !!l);
  if (!l) {
    cam.esame = null; cam.media = null; cam.prontoDa = 0;
    $('#cam-scatta').disabled = true;
    $('#cam-scatta').classList.remove('pronto');
    cornice('attesa');
    mostraControlli(null);
    mostraConto(0);
    statoCamera('Inquadra il volto.', 'attenzione');
    return;
  }
  const a = l.assetto ?? { imbardata: 0, beccheggio: 0 };
  const m = cam.media;
  cam.media = m
    ? { imb: m.imb + SMORZA * (a.imbardata - m.imb), bec: m.bec + SMORZA * (a.beccheggio - m.bec), rap: m.rap + SMORZA * (l.rapporto - m.rap) }
    : { imb: a.imbardata, bec: a.beccheggio, rap: l.rapporto };
  const e = C.esame({ T, w, h, media: cam.media, conAssetto: !!l.assetto, distRif: cam.distRif });
  cam.esame = e;

  $('#cam-scatta').disabled = !e.copre; // un fotogramma scoperto darebbe bande scure: non si scatta
  $('#cam-scatta').classList.toggle('pronto', e.pronto);
  cornice(e.pronto ? 'pronto' : 'attesa');
  if (ora - cam.ultimoTesto > 150) { cam.ultimoTesto = ora; mostraControlli(e); }

  if (!e.pronto) {
    cam.prontoDa = 0;
    mostraConto(0);
    statoCamera(e[e.primoDifetto].consiglio, 'attenzione');
    return;
  }
  if (!cam.auto) { mostraConto(0); statoCamera('Tutto in regola: scatta.', 'ok'); return; }
  if (!cam.prontoDa) cam.prontoDa = ora;
  const resta = CONTO_MS - (ora - cam.prontoDa);
  if (resta <= 0) { scatta(); return; }
  mostraConto(Math.ceil(resta / 1000));
  statoCamera('Tutto in regola: resta fermo.', 'ok');
}

function faseLive() {
  cam.fase = 'live';
  cam.prontoDa = 0;
  cam.esameScatto = null;
  cam.ultimoTesto = 0;
  $('#cam-tela').classList.add('specchio'); // anteprima a specchio, come in un selfie; il file salvato non è specchiato
  cornice(cam.modo === 'auto' ? 'attesa' : '');
  $('#cam-live').hidden = false;
  $('#verdetto').hidden = true;
  $('#cam-revisione').hidden = true;
  mostraFantasma();
  nascondi($('#cam-guida'), cam.modo === 'auto');
  if (cam.modo === 'manuale') statoCamera(MSG_MANUALE);
}

function scatta() {
  if (cam.fase !== 'live' || !cam.attiva || cam.modo === 'carico') return;
  if (cam.modo === 'auto' && !cam.esame?.copre) return;
  cam.fase = 'revisione';
  cam.chiave = C.chiaveData();
  cam.esameScatto = cam.modo === 'auto' ? cam.esame : null;
  cam.rapportoScatto = cam.modo === 'auto' ? cam.media.rap : 0;
  mostraConto(0);
  timbraData(cam.ctx, cam.chiave);
  $('#cam-tela').classList.remove('specchio');
  cornice('');
  mostraFantasma();
  nascondi($('#cam-guida'), true);
  $('#cam-live').hidden = true;
  if (cam.esameScatto) mostraControlli(cam.esameScatto);
  mostraVerdetto();
  const lampo = $('#cam-lampo');
  lampo.classList.remove('attivo'); void lampo.offsetWidth; lampo.classList.add('attivo');
}

function mostraVerdetto() {
  const e = cam.esameScatto;
  let esito, titolo, testo;
  if (!e) {
    esito = 'neutro';
    titolo = 'Controlla tu lo scatto';
    testo = 'Senza riconoscimento del volto l\'app non può giudicare: verifica che gli occhi stiano sulla stessa linea della foto precedente.';
  } else if (!e.difetti.length) {
    esito = 'ok';
    titolo = 'Scatto valido';
    testo = cam.distRif
      ? 'Volto intero, frontale, alla distanza solita e con il telefono all\'altezza degli occhi.'
      : 'Volto intero, frontale e con il telefono all\'altezza degli occhi. Questo scatto fissa anche la distanza da tenere nei prossimi giorni.';
  } else {
    esito = 'no';
    titolo = 'Meglio ripetere';
    const elenco = e.difetti.join('; ');
    testo = `${elenco.charAt(0).toUpperCase()}${elenco.slice(1)}.`;
  }
  const v = $('#verdetto');
  v.dataset.esito = esito;
  $('#verdetto-titolo').textContent = titolo;
  $('#verdetto-testo').textContent = testo;
  v.hidden = false;

  const salva = $('#cam-salva'), ripeti = $('#cam-ripeti');
  salva.textContent = esito === 'no' ? 'Salva comunque' : 'Salva la foto di oggi';
  salva.className = `btn ${esito === 'no' ? 'btn-scuro' : 'btn-primario'}`;
  ripeti.className = `btn ${esito === 'no' ? 'btn-primario' : 'btn-scuro'}`;
  salva.disabled = false; ripeti.disabled = false;
  $('#cam-confronta').hidden = !cam.urlFantasma;
  $('#cam-revisione').hidden = false;
  statoCamera('');
}

async function salvaScatto() {
  if (cam.fase !== 'revisione') return;
  const chiave = cam.chiave;
  $('#cam-salva').disabled = true; $('#cam-ripeti').disabled = true;
  statoCamera('Salvo nell\'archivio…');
  try {
    const blob = await new Promise((fatto) => $('#cam-canvas').toBlob(fatto, 'image/jpeg', 0.9));
    const base64 = await base64DaBlob(blob);
    const dispositivo = stato.config?.dispositivo ?? 'dimostrazione';
    const f = await stato.archivio.salva(chiave, base64, `Foto del ${chiave} (${dispositivo})`);
    if (!stato.demo) await copie.metti(f.sha, blob);
    stato.foto.set(chiave, f);
    stato.ordine = [...stato.foto.keys()].sort();
    if (!stato.demo) memoria.scrivi('elenco', [...stato.foto.values()]);
    if (!cam.distRif && cam.rapportoScatto > 0) memoria.scrivi('distanzaRif', cam.rapportoScatto);
    chiudiFotocamera();
    const s = C.scomponi(chiave);
    stato.vista = { anno: s.anno, mese: s.mese };
    disegnaCruscotto();
    avviso(`Foto di oggi salvata in ${C.percorsoFoto(chiave).split('/').slice(0, 2).join('/')}.`);
  } catch (e) {
    if (e?.codice === 'ESISTE') {
      chiudiFotocamera();
      await sincronizza({ silenzioso: true });
      avviso('La foto di oggi è già stata scattata da un altro dispositivo: questo scatto non è stato salvato.', true);
    } else {
      $('#cam-salva').disabled = false; $('#cam-ripeti').disabled = false;
      statoCamera(messaggio(e), 'attenzione');
    }
  }
}

function chiudiFotocamera() {
  cam.attiva = false;
  cancelAnimationFrame(cam.raf);
  cam.flusso?.getTracks().forEach((t) => t.stop());
  cam.flusso = null;
  $('#cam-video').srcObject = null;
  if (cam.urlFantasma) { URL.revokeObjectURL(cam.urlFantasma); cam.urlFantasma = null; }
  mostraConto(0);
  $('#fotocamera').hidden = true;
  document.body.style.overflow = '';
}

/** Elimina la foto di oggi e riapre la fotocamera. Le foto dei giorni passati non si toccano. */
async function rifaiOggi() {
  const f = stato.foto.get(stato.oggi);
  if (!f) return;
  if (!confirm(`Eliminare dall'archivio la foto di oggi (${C.dataBreve(f.chiave)}) per scattarne un'altra?`)) return;
  const btn = $('#imp-rifai');
  btn.disabled = true;
  try {
    const dispositivo = stato.config?.dispositivo ?? 'dimostrazione';
    await stato.archivio.elimina(f.chiave, f.sha, `Elimina la foto del ${f.chiave} (${dispositivo})`);
    stato.foto.delete(f.chiave);
    stato.ordine = [...stato.foto.keys()].sort();
    if (!stato.demo) memoria.scrivi('elenco', [...stato.foto.values()]);
    $('#impostazioni').close();
    disegnaCruscotto();
    apriFotocamera({ senzaSincronia: true }); // l'elenco remoto potrebbe non essere ancora aggiornato
  } catch (e) {
    avviso(messaggio(e), true);
  } finally {
    btn.disabled = false;
  }
}

// ─────────────────────────────── Montaggio ───────────────────────────────

async function decodifica(blob) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(blob); } catch { /* si ripiega su <img> */ }
  }
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  await img.decode();
  img.close = () => URL.revokeObjectURL(url);
  return img;
}

const morbido = (x) => { const t = limita(x, 0, 1); return t * t * (3 - 2 * t); };

/**
 * Riproduce le foto in ordine di data su un canvas. Tiene decodificate solo
 * le poche immagini attorno all'istante corrente: la memoria occupata non
 * cresce con il numero di giorni. Il tempo avanza solo quando i fotogrammi
 * necessari sono pronti.
 */
class Montaggio {
  constructor(tela, chiavi, { durata, dissolvenza }) {
    this.tela = tela;
    this.ctx = tela.getContext('2d', { alpha: false });
    this.chiavi = chiavi;
    this.durata = durata;
    this.dissolvenza = dissolvenza;
    this.coda = 1.2; // sosta sull'ultima foto [s]
    this.t = 0;
    this.attivo = false;
    this.chiuso = false;
    this.pronte = new Map();
    this.attese = new Map();
    this.suTempo = null;
  }

  get totale() { return this.chiavi.length * this.durata + this.coda; }
  indice(t = this.t) { return Math.min(this.chiavi.length - 1, Math.floor(t / this.durata)); }

  carica(i) {
    if (i < 0 || i >= this.chiavi.length) return Promise.resolve(null);
    if (this.pronte.has(i)) return Promise.resolve(this.pronte.get(i));
    if (!this.attese.has(i)) {
      this.attese.set(i, blobFoto(this.chiavi[i]).then(decodifica).then((img) => {
        this.attese.delete(i);
        if (this.chiuso) { img.close?.(); return null; }
        this.pronte.set(i, img);
        return img;
      }).catch(() => { this.attese.delete(i); return null; }));
    }
    return this.attese.get(i);
  }

  finestra(i) {
    for (let j = i; j <= i + 3; j++) this.carica(j);
    for (const [k, img] of this.pronte) {
      if (k < i - 1 || k > i + 5) { img.close?.(); this.pronte.delete(k); }
    }
  }

  disegna() {
    const i = this.indice();
    this.finestra(i);
    const a = this.pronte.get(i);
    if (!a) return false;
    let b = null, alfa = 0;
    if (this.dissolvenza && i + 1 < this.chiavi.length) {
      alfa = morbido((this.t / this.durata - i - 0.4) / 0.6);
      if (alfa > 0) { b = this.pronte.get(i + 1); if (!b) return false; }
    }
    const { width, height } = this.tela;
    this.ctx.globalAlpha = 1;
    this.ctx.drawImage(a, 0, 0, width, height);
    if (b) { this.ctx.globalAlpha = alfa; this.ctx.drawImage(b, 0, 0, width, height); this.ctx.globalAlpha = 1; }
    return true;
  }

  async vaiA(t) {
    this.t = limita(t, 0, this.totale);
    const i = this.indice();
    await this.carica(i);
    if (this.dissolvenza) await this.carica(i + 1);
    if (this.chiuso) return;
    this.disegna();
    this.suTempo?.();
  }

  /** Riproduce fino alla fine; la promessa vale true se è arrivato in fondo, false se interrotto. */
  avvia() {
    if (this.attivo) return Promise.resolve(false);
    if (this.t >= this.totale) this.t = 0;
    this.attivo = true;
    let prec = performance.now();
    return new Promise((fine) => {
      const passo = (ora) => {
        if (!this.attivo || this.chiuso) { this.attivo = false; this.suTempo?.(); return fine(false); }
        const dt = (ora - prec) / 1000; prec = ora;
        if (this.disegna()) this.t += Math.min(dt, 0.1);
        if (this.t >= this.totale) { this.t = this.totale; this.attivo = false; this.suTempo?.(); return fine(true); }
        this.suTempo?.();
        requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    });
  }

  ferma() { this.attivo = false; }

  chiudi() {
    this.chiuso = true; this.attivo = false;
    for (const img of this.pronte.values()) img.close?.();
    this.pronte.clear();
  }
}

async function inParallelo(voci, quanti, lavoro) {
  let prossimo = 0;
  const operaio = async () => { while (prossimo < voci.length) await lavoro(voci[prossimo++]); };
  await Promise.all(Array.from({ length: Math.min(quanti, voci.length) }, operaio));
}

const proiezione = { m: null, gettone: 0, esporta: false, url: null };

async function apriProiezione() {
  const d = $('#proiezione');
  const gettone = ++proiezione.gettone;
  const chiavi = [...stato.ordine];
  const carico = $('#proiezione-carico');
  $('#proiezione-esito').hidden = true;
  $('#proiezione-play').disabled = true; $('#proiezione-esporta').disabled = true;
  $('#proiezione-tempo').value = 0;
  $('#proiezione-data').textContent = '';
  const ctx = $('#proiezione-canvas').getContext('2d', { alpha: false });
  ctx.fillStyle = '#101316'; ctx.fillRect(0, 0, 720, 900);
  d.showModal();
  try {
    let fatte = 0;
    carico.textContent = `Preparo le foto 0/${chiavi.length}`;
    await inParallelo(chiavi, 4, async (k) => {
      if (gettone !== proiezione.gettone) return;
      await blobFoto(k);
      carico.textContent = `Preparo le foto ${++fatte}/${chiavi.length}`;
    });
    if (gettone !== proiezione.gettone) return;
    carico.textContent = '';
    const m = new Montaggio($('#proiezione-canvas'), chiavi, {
      durata: +$('#mont-durata').value,
      dissolvenza: $('#mont-dissolvenza').checked,
    });
    m.suTempo = () => {
      $('#proiezione-tempo').value = Math.round((m.t / m.totale) * 1000);
      $('#proiezione-data').textContent = C.dataBreve(m.chiavi[m.indice()]);
      $('#proiezione-play').textContent = proiezione.esporta ? 'Interrompi' : m.attivo ? 'Pausa' : 'Riproduci';
    };
    proiezione.m = m;
    await m.vaiA(0);
    $('#proiezione-play').disabled = false; $('#proiezione-esporta').disabled = false;
    m.avvia();
  } catch (e) {
    carico.textContent = messaggio(e);
  }
}

function chiudiProiezione() {
  proiezione.gettone++;
  proiezione.m?.chiudi();
  proiezione.m = null;
  proiezione.esporta = false;
  if (proiezione.url) { URL.revokeObjectURL(proiezione.url); proiezione.url = null; }
}

async function esportaVideo() {
  const m = proiezione.m;
  if (!m || proiezione.esporta) return;
  const tela = $('#proiezione-canvas');
  const esito = $('#proiezione-esito');
  const tipo = window.MediaRecorder && tela.captureStream
    ? ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t))
    : null;
  if (!tipo) {
    esito.textContent = 'Questo browser non sa registrare il video. Prova con Safari o Chrome aggiornati.';
    esito.hidden = false;
    return;
  }
  m.ferma();
  proiezione.esporta = true;
  $('#proiezione-esporta').disabled = true; $('#proiezione-tempo').disabled = true;
  esito.textContent = 'Registro il video: la durata è quella del montaggio.';
  esito.hidden = false;
  const flusso = tela.captureStream(30);
  const pezzi = [];
  let completo = false;
  try {
    const registratore = new MediaRecorder(flusso, { mimeType: tipo, videoBitsPerSecond: 8_000_000 });
    registratore.ondataavailable = (e) => { if (e.data.size) pezzi.push(e.data); };
    const fermato = new Promise((fatto) => { registratore.onstop = fatto; });
    await new Promise((r) => requestAnimationFrame(r)); // lascia chiudere la riproduzione in corso
    await m.vaiA(0);
    registratore.start();
    completo = await m.avvia();
    registratore.stop();
    await fermato;
  } catch (e) {
    esito.textContent = `Registrazione non riuscita: ${e?.message ?? e}`;
  } finally {
    flusso.getTracks().forEach((t) => t.stop());
    proiezione.esporta = false;
    $('#proiezione-esporta').disabled = false; $('#proiezione-tempo').disabled = false;
    m.suTempo?.();
  }
  if (!completo || !pezzi.length) { if (!completo) esito.textContent = 'Registrazione interrotta.'; return; }

  const mime = tipo.split(';')[0];
  const nome = `biaface-${m.chiavi[0]}_${m.chiavi.at(-1)}.${mime === 'video/mp4' ? 'mp4' : 'webm'}`;
  const video = new Blob(pezzi, { type: mime });
  if (proiezione.url) URL.revokeObjectURL(proiezione.url);
  proiezione.url = URL.createObjectURL(video);
  const scarica = document.createElement('a');
  scarica.href = proiezione.url; scarica.download = nome; scarica.className = 'btn btn-primario';
  scarica.textContent = `Scarica il video (${numero(video.size / 1e6, 1)} MB)`;
  esito.replaceChildren(scarica);
  const file = new File([video], nome, { type: mime });
  if (navigator.canShare?.({ files: [file] })) {
    const condividi = document.createElement('button');
    condividi.type = 'button'; condividi.className = 'btn btn-quieto'; condividi.textContent = 'Condividi o salva in Foto';
    condividi.addEventListener('click', () => navigator.share({ files: [file] }).catch(() => {}));
    esito.append(condividi);
  }
}

// ─────────────────────── Dimostrazione: volti disegnati ───────────────────────

function fotoSintetica(chiave, inizio, giorni) {
  const n = C.numeroGiorno(chiave) - inizio;
  const k = giorni > 1 ? limita(n / (giorni - 1), 0, 1) : 0; // 0 → 1 lungo il periodo
  const tela = document.createElement('canvas');
  tela.width = W; tela.height = H;
  const x = tela.getContext('2d');
  const oscilla = (f) => Math.sin(n * f * 12.9898) * 0.5 + 0.5;
  const sfondo = x.createLinearGradient(0, 0, 0, H);
  sfondo.addColorStop(0, `hsl(${205 + oscilla(1) * 14}, 16%, ${80 - oscilla(2) * 8}%)`);
  sfondo.addColorStop(1, `hsl(210, 14%, ${66 - oscilla(3) * 6}%)`);
  x.fillStyle = sfondo; x.fillRect(0, 0, W, H);
  const kd = C.FORMATO.distOcchi / 0.24; // il disegno nasce per il formato 1.0
  x.save(); x.translate(480, 540); x.scale(kd, kd); x.translate(-480, -540);
  x.fillStyle = `hsl(${215 + oscilla(4) * 120}, 28%, 34%)`;                       // spalle
  x.beginPath(); x.ellipse(480, 1290, 470, 260, 0, 0, 2 * Math.PI); x.fill();
  x.fillStyle = '#d2a183'; x.fillRect(395, 880, 170, 180);                         // collo
  x.fillStyle = '#c9987a';                                                         // orecchie
  x.beginPath(); x.ellipse(213, 560, 34, 70, 0, 0, 2 * Math.PI); x.ellipse(747, 560, 34, 70, 0, 0, 2 * Math.PI); x.fill();
  x.fillStyle = '#dfb093';                                                         // volto
  x.beginPath(); x.ellipse(480, 545, 265, 420, 0, 0, 2 * Math.PI); x.fill();
  x.fillStyle = `rgba(52, 44, 40, ${0.08 + 0.55 * k})`;                            // barba che cresce
  x.beginPath(); x.ellipse(480, 760, 228, 215, 0, 0.08 * Math.PI, 0.92 * Math.PI); x.ellipse(480, 690, 250, 150, 0, 0.92 * Math.PI, 0.08 * Math.PI, true); x.fill();
  x.fillStyle = '#3a302b';                                                         // capelli che crescono
  x.beginPath(); x.ellipse(480, 300 - 30 * k, 262 + 14 * k, 190 + 46 * k, 0, Math.PI, 2 * Math.PI); x.ellipse(480, 300 - 30 * k, 262 + 14 * k, 60 + 30 * k, 0, 0, Math.PI); x.fill();
  for (const cx of [364.8, 595.2]) {         // occhi sui bersagli
    x.fillStyle = '#fff'; x.beginPath(); x.ellipse(cx, 540, 46, 24, 0, 0, 2 * Math.PI); x.fill();
    x.fillStyle = '#2f3b46'; x.beginPath(); x.arc(cx, 540, 18, 0, 2 * Math.PI); x.fill();
    x.strokeStyle = '#3a302b'; x.lineWidth = 12; x.lineCap = 'round';
    x.beginPath(); x.moveTo(cx - 56, 482); x.quadraticCurveTo(cx, 462, cx + 56, 482); x.stroke();
  }
  x.strokeStyle = '#b8876b'; x.lineWidth = 9;                                      // naso
  x.beginPath(); x.moveTo(480, 560); x.lineTo(456, 706); x.lineTo(500, 712); x.stroke();
  x.strokeStyle = '#8f4f47'; x.lineWidth = 12;                                     // bocca
  x.beginPath(); x.moveTo(400, 812); x.quadraticCurveTo(480, 824 + oscilla(5) * 26, 560, 812); x.stroke();
  x.restore();
  timbraData(x, chiave);
  return new Promise((fatto) => tela.toBlob(fatto, 'image/jpeg', 0.86));
}

function archivioDimostrativo() {
  const oggi = C.numeroGiorno(C.chiaveData());
  const giorni = 34;
  const chiavi = [];
  for (let n = oggi - giorni; n < oggi; n++) if ((n % 11) !== 4) chiavi.push(C.chiaveDaNumero(n));
  return new C.ArchivioMemoria({ chiavi, generatore: (k) => fotoSintetica(k, oggi - giorni, giorni) });
}

// ─────────────────────── Collegamento e impostazioni ───────────────────────

function dispositivoPredefinito() {
  const u = navigator.userAgent;
  if (/iPhone/.test(u)) return 'iPhone';
  if (/iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Macintosh/.test(u)) return 'Mac';
  if (/Android/.test(u)) return 'Android';
  if (/Linux/.test(u)) return 'Linux';
  if (/Windows/.test(u)) return 'Windows';
  return 'Browser';
}

function mostraCollegamento() {
  $('#collegamento').hidden = false;
  $('#cruscotto').hidden = true;
  $('#testata-azioni').hidden = true;
  const form = $('#form-collegamento');
  form.dispositivo.value = dispositivoPredefinito();
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const err = $('#collegamento-errore');
    err.hidden = true;
    const config = {
      proprietario: form.proprietario.value.trim(),
      repository: form.repository.value.trim().replace(/\.git$/, ''),
      token: form.token.value.trim(),
      dispositivo: form.dispositivo.value.trim() || dispositivoPredefinito(),
    };
    const btn = $('#btn-collega');
    btn.disabled = true; btn.textContent = 'Verifico…';
    try {
      const archivio = new C.ArchivioGitHub(config);
      const info = await archivio.info();
      if (!info.privato && !confirm('Attenzione: questo repository è PUBBLICO. Le foto del tuo volto sarebbero visibili a chiunque. Vuoi collegarlo lo stesso?')) return;
      memoria.scrivi('config', config);
      location.reload();
    } catch (e) {
      err.textContent = messaggio(e);
      err.hidden = false;
    } finally {
      btn.disabled = false; btn.textContent = 'Collega l\'archivio';
    }
  });
}

function apriImpostazioni() {
  $('#imp-archivio').textContent = stato.archivio.nome;
  $('#imp-versione').textContent = C.VERSIONE;
  $('#imp-auto').checked = memoria.leggi('autoScatto', true);
  $('#imp-fantasma').value = memoria.leggi('fantasma', 0.3);
  $('#imp-rifai-blocco').hidden = !stato.foto.has(stato.oggi);
  $('#imp-dispositivo').value = stato.config?.dispositivo ?? '';
  $('#imp-dispositivo').disabled = stato.demo;
  $('#imp-scollega').disabled = stato.demo;
  $('#impostazioni').showModal();
}

// ───────────────────────────── Aggiornamenti ─────────────────────────────

let versioneNuova = null;

/** Confronta la versione in uso con versione.json sul server e, se differisce, offre di ricaricare. */
async function controllaVersione() {
  try {
    const r = await fetch(`versione.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { versione } = await r.json();
    if (!versione || versione === C.VERSIONE) return;
    versioneNuova = versione;
    $('#aggiorna-testo').textContent = `È disponibile la versione ${versione} di BiaFace (in uso la ${C.VERSIONE}).`;
    $('#striscia-aggiorna').hidden = false;
  } catch { /* senza rete si riprova al prossimo ritorno sulla pagina */ }
}

// ───────────────────────────────── Avvio ─────────────────────────────────

function collegaEventi() {
  $('#btn-scatta').addEventListener('click', () => apriFotocamera());
  $('#btn-sync').addEventListener('click', () => sincronizza());
  $('#btn-impostazioni').addEventListener('click', apriImpostazioni);

  $('#cal-prec').addEventListener('click', () => spostaMese(-1));
  $('#cal-succ').addEventListener('click', () => spostaMese(1));
  $('#cal-oggi').addEventListener('click', () => {
    const o = C.scomponi(stato.oggi);
    stato.vista = { anno: o.anno, mese: o.mese };
    disegnaCalendario();
  });

  const durata = $('#mont-durata'), dissolvenza = $('#mont-dissolvenza');
  durata.value = memoria.leggi('durata', 0.4);
  dissolvenza.checked = memoria.leggi('dissolvenza', true);
  durata.addEventListener('input', () => { memoria.scrivi('durata', +durata.value); disegnaMontaggio(); });
  dissolvenza.addEventListener('change', () => memoria.scrivi('dissolvenza', dissolvenza.checked));
  $('#btn-montaggio').addEventListener('click', apriProiezione);

  // Fotocamera
  $('#cam-chiudi').addEventListener('click', chiudiFotocamera);
  $('#cam-scatta').addEventListener('click', scatta);
  $('#cam-ripeti').addEventListener('click', faseLive);
  $('#cam-salva').addEventListener('click', salvaScatto);
  const confronta = $('#cam-confronta');
  const confrontaSi = (e) => { e.preventDefault(); if (cam.fase === 'revisione') mostraFantasma(true); };
  const confrontaNo = () => mostraFantasma();
  confronta.addEventListener('pointerdown', confrontaSi);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => confronta.addEventListener(t, confrontaNo));
  confronta.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') confrontaSi(e); });
  confronta.addEventListener('keyup', confrontaNo);
  confronta.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#fotocamera').hidden) chiudiFotocamera();
    if ($('#visore').open && e.key === 'ArrowLeft') passoVisore(-1);
    if ($('#visore').open && e.key === 'ArrowRight') passoVisore(1);
  });

  // Finestre
  document.querySelectorAll('[data-chiudi]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  $('#visore-prec').addEventListener('click', () => passoVisore(-1));
  $('#visore-succ').addEventListener('click', () => passoVisore(1));
  $('#visore').addEventListener('close', () => { visore.gettone++; if (visore.url) { URL.revokeObjectURL(visore.url); visore.url = null; } $('#visore-img').removeAttribute('src'); });

  $('#proiezione').addEventListener('close', chiudiProiezione);
  $('#proiezione-play').addEventListener('click', () => {
    const m = proiezione.m; if (!m) return;
    if (m.attivo) m.ferma(); else m.avvia();
  });
  $('#proiezione-tempo').addEventListener('input', (e) => {
    const m = proiezione.m; if (!m || proiezione.esporta) return;
    m.ferma();
    m.vaiA((e.target.value / 1000) * m.totale);
  });
  $('#proiezione-esporta').addEventListener('click', esportaVideo);

  // Impostazioni
  $('#imp-dispositivo').addEventListener('change', (e) => {
    if (!stato.config) return;
    stato.config.dispositivo = e.target.value.trim() || dispositivoPredefinito();
    memoria.scrivi('config', stato.config);
  });
  $('#imp-auto').addEventListener('change', (e) => memoria.scrivi('autoScatto', e.target.checked));
  $('#imp-fantasma').addEventListener('input', (e) => memoria.scrivi('fantasma', +e.target.value));
  $('#imp-rifai').addEventListener('click', rifaiOggi);
  $('#aggiorna-ora').addEventListener('click', () => {
    const q = new URLSearchParams(location.search);
    q.set('v', versioneNuova);
    location.replace(`${location.pathname}?${q}`); // indirizzo nuovo: il browser non può servire la pagina vecchia dalla cache
  });
  $('#imp-distanza').addEventListener('click', () => { memoria.togli('distanzaRif'); avviso('Distanza di riferimento azzerata: verrà fissata al prossimo scatto.'); });
  $('#imp-scollega').addEventListener('click', () => {
    if (!confirm('Scollegare questo dispositivo dall\'archivio? Le foto restano su GitHub.')) return;
    ['config', 'elenco', 'distanza', 'distanzaRif'].forEach((k) => memoria.togli(k));
    location.href = location.pathname;
  });

  // Allineamento fra dispositivi: al ritorno sulla pagina e ogni minuto
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    controllaVersione();
    if ($('#fotocamera').hidden) sincronizza({ silenzioso: true });
  });
  setInterval(() => { if (!document.hidden && $('#fotocamera').hidden && !$('#proiezione').open) sincronizza({ silenzioso: true }); }, 60000);
}

async function avvia() {
  const parametri = new URLSearchParams(location.search);
  stato.demo = parametri.has('demo');
  const o = C.scomponi(stato.oggi);
  stato.vista = { anno: o.anno, mese: o.mese };
  memoria.togli('distanza'); // riferimento della v1.0, non più valido con la nuova inquadratura
  document.fonts?.load?.('600 34px "JetBrains Mono"').catch(() => {});
  $('#piede').textContent = `BiaFace ${C.VERSIONE}`;
  controllaVersione();

  if (stato.demo) {
    stato.archivio = archivioDimostrativo();
    $('#striscia-demo').hidden = false;
  } else {
    stato.config = memoria.leggi('config');
    if (!stato.config?.token) { mostraCollegamento(); return; }
    stato.archivio = new C.ArchivioGitHub(stato.config);
    await copie.apri();
    impostaFoto(memoria.leggi('elenco', [])); // ultimo stato noto, subito a schermo
  }
  $('#cruscotto').hidden = false;
  $('#testata-azioni').hidden = false;
  collegaEventi();
  disegnaCruscotto();
  await sincronizza({ silenzioso: false });
}

avvia();
