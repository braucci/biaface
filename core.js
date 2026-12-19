// BiaFace — nucleo logico.
// Nessuna dipendenza dal DOM: tutto ciò che sta qui si prova con Node
// (vedi tests/core.test.js) senza browser né fotocamera.

export const VERSIONE = '1.2.0';

export const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];
export const GIORNI = [
  'domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato',
];

// Fotogramma canonico: tutte le foto hanno queste dimensioni e gli occhi
// cadono sempre negli stessi due pixel.
export const FORMATO = Object.freeze({
  W: 960,          // larghezza [px]
  H: 1200,         // altezza [px], rapporto 4:5
  occhiY: 0.45,    // quota della linea degli occhi, frazione di H
  distOcchi: 0.20, // distanza fra i centri degli occhi, frazione di W (v1.0: 0,24)
});

const due = (n) => String(n).padStart(2, '0');

// ───────────────────────────── Date e percorsi ─────────────────────────────

/** Chiave del giorno nel fuso del dispositivo: 'AAAA-MM-GG'. */
export function chiaveData(d = new Date()) {
  return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`;
}

/** Scompone e convalida una chiave; restituisce null se non è una data reale. */
export function scomponi(chiave) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(chiave ?? '');
  if (!m) return null;
  const anno = +m[1], mese = +m[2], giorno = +m[3];
  const d = new Date(Date.UTC(anno, mese - 1, giorno));
  if (d.getUTCFullYear() !== anno || d.getUTCMonth() !== mese - 1 || d.getUTCDate() !== giorno) return null;
  return { anno, mese, giorno };
}

/** Numero progressivo del giorno (giorni dall'epoca), per l'aritmetica sulle date. */
export function numeroGiorno(chiave) {
  const s = scomponi(chiave);
  if (!s) throw new Error(`Data non valida: ${chiave}`);
  return Math.round(Date.UTC(s.anno, s.mese - 1, s.giorno) / 86400000);
}

export function chiaveDaNumero(n) {
  const d = new Date(n * 86400000);
  return `${d.getUTCFullYear()}-${due(d.getUTCMonth() + 1)}-${due(d.getUTCDate())}`;
}

/** Percorso nell'archivio: anno/mese/AAAA-MM-GG.jpg (es. 2026/dicembre/2026-12-19.jpg). */
export function percorsoFoto(chiave) {
  const s = scomponi(chiave);
  if (!s) throw new Error(`Data non valida: ${chiave}`);
  return `${s.anno}/${MESI[s.mese - 1]}/${chiave}.jpg`;
}

/** Inversa di percorsoFoto; null se il file non appartiene all'archivio. */
export function chiaveDaPercorso(percorso) {
  const m = /^(\d{4})\/([a-z]+)\/(\d{4}-\d{2}-\d{2})\.jpg$/.exec(percorso ?? '');
  if (!m) return null;
  const s = scomponi(m[3]);
  if (!s || s.anno !== +m[1] || MESI[s.mese - 1] !== m[2]) return null;
  return m[3];
}

/** 'sabato 19 dicembre 2026' */
export function dataEstesa(chiave) {
  const s = scomponi(chiave);
  if (!s) return '';
  const g = new Date(Date.UTC(s.anno, s.mese - 1, s.giorno)).getUTCDay();
  return `${GIORNI[g]} ${s.giorno} ${MESI[s.mese - 1]} ${s.anno}`;
}

/** '19 dicembre 2026' */
export function dataBreve(chiave) {
  const s = scomponi(chiave);
  return s ? `${s.giorno} ${MESI[s.mese - 1]} ${s.anno}` : '';
}

/**
 * Griglia del mese con la settimana che comincia di lunedì.
 * Restituisce un vettore di lunghezza multipla di 7: null per le caselle
 * vuote, altrimenti { giorno, chiave }.
 */
export function grigliaMese(anno, mese) {
  const primo = new Date(Date.UTC(anno, mese - 1, 1)).getUTCDay(); // 0 = domenica
  const vuote = (primo + 6) % 7;                                    // lunedì → 0
  const giorni = new Date(Date.UTC(anno, mese, 0)).getUTCDate();
  const celle = [];
  for (let i = 0; i < vuote; i++) celle.push(null);
  for (let g = 1; g <= giorni; g++) celle.push({ giorno: g, chiave: `${anno}-${due(mese)}-${due(g)}` });
  while (celle.length % 7) celle.push(null);
  return celle;
}

/**
 * Serie di giorni consecutivi.
 * attuale: giorni consecutivi che terminano oggi (o ieri, se oggi manca ancora);
 * massima: la serie più lunga in archivio.
 */
export function serie(chiavi, oggi) {
  const numeri = [...new Set(chiavi)].map(numeroGiorno).sort((a, b) => a - b);
  let massima = 0, corrente = 0, prec = null;
  for (const n of numeri) {
    corrente = prec !== null && n === prec + 1 ? corrente + 1 : 1;
    if (corrente > massima) massima = corrente;
    prec = n;
  }
  const insieme = new Set(numeri);
  let n = numeroGiorno(oggi);
  if (!insieme.has(n)) n -= 1;
  let attuale = 0;
  while (insieme.has(n)) { attuale++; n--; }
  return { attuale, massima };
}

// ───────────────────── Allineamento: similitudine piana ─────────────────────
//
// Identificando il piano dell'immagine con ℂ, una similitudine diretta
// (rotazione + scala uniforme + traslazione, 4 gradi di libertà) è
//     z' = a·z + b,   a, b ∈ ℂ.
// Due corrispondenze p1→q1, p2→q2 danno 4 equazioni reali in 4 incognite:
//     a = (q2 − q1)/(p2 − p1),   b = q1 − a·p1,
// soluzione unica se p1 ≠ p2. Con p = centri degli occhi rilevati e
// q = posizioni canoniche, quota degli occhi, scala e rollio del volto
// risultano identici in ogni foto per costruzione.

/** Similitudine che porta p1→q1 e p2→q2. Punti come [x, y]. */
export function similitudine(p1, p2, q1, q2) {
  const vx = p2[0] - p1[0], vy = p2[1] - p1[1];
  const ux = q2[0] - q1[0], uy = q2[1] - q1[1];
  const n = vx * vx + vy * vy;
  if (n < 1e-9) throw new Error('Punti coincidenti: similitudine indeterminata');
  const ar = (ux * vx + uy * vy) / n;   // Re(a)
  const ai = (uy * vx - ux * vy) / n;   // Im(a)
  return {
    ar, ai,
    br: q1[0] - (ar * p1[0] - ai * p1[1]),
    bi: q1[1] - (ai * p1[0] + ar * p1[1]),
  };
}

export function applica(T, p) {
  return [T.ar * p[0] - T.ai * p[1] + T.br, T.ai * p[0] + T.ar * p[1] + T.bi];
}

export function inversa(T, q) {
  const n = T.ar * T.ar + T.ai * T.ai;
  const dx = q[0] - T.br, dy = q[1] - T.bi;
  return [(dx * T.ar + dy * T.ai) / n, (dy * T.ar - dx * T.ai) / n];
}

/** Fattore di scala |a| e rotazione arg(a) in gradi. */
export const scala = (T) => Math.hypot(T.ar, T.ai);
export const rotazione = (T) => (Math.atan2(T.ai, T.ar) * 180) / Math.PI;

/** Coefficienti per CanvasRenderingContext2D.setTransform(a, b, c, d, e, f). */
export const matriceCanvas = (T) => [T.ar, T.ai, -T.ai, T.ar, T.br, T.bi];

/** Posizioni canoniche dei due occhi nel fotogramma (sinistro e destro nell'immagine). */
export function bersaglioOcchi(W = FORMATO.W, H = FORMATO.H) {
  const y = FORMATO.occhiY * H, d = FORMATO.distOcchi * W;
  return [[W / 2 - d / 2, y], [W / 2 + d / 2, y]];
}

// Indici MediaPipe Face Mesh degli angoli palpebrali (canto esterno/interno):
// più stabili dell'iride, che si muove con lo sguardo.
const OCCHIO_A = [33, 133];
const OCCHIO_B = [362, 263];

/**
 * Centri dei due occhi in pixel, ordinati da sinistra a destra nell'immagine.
 * punti: landmark normalizzati {x, y} ∈ [0,1]; w, h: dimensioni del fotogramma sorgente.
 */
export function centriOcchi(punti, w, h) {
  const centro = ([i, j]) => [((punti[i].x + punti[j].x) / 2) * w, ((punti[i].y + punti[j].y) / 2) * h];
  const a = centro(OCCHIO_A), b = centro(OCCHIO_B);
  return a[0] <= b[0] ? [a, b] : [b, a];
}

/**
 * Similitudine "a copertura": scala il sorgente fino a riempire il fotogramma,
 * centrato, senza rotazione. Serve quando il volto non è rilevato.
 */
export function adattaCopertura(w, h, W = FORMATO.W, H = FORMATO.H) {
  const s = Math.max(W / w, H / h);
  return { ar: s, ai: 0, br: (W - s * w) / 2, bi: (H - s * h) / 2 };
}

/**
 * true se il fotogramma canonico è interamente coperto dal sorgente, cioè se
 * la controimmagine dei quattro vertici cade dentro [0,w]×[0,h].
 * (Il sorgente è convesso e la trasformazione è affine: basta controllare i vertici.)
 */
export function copertura(T, w, h, W = FORMATO.W, H = FORMATO.H, tol = 1) {
  return [[0, 0], [W, 0], [W, H], [0, H]].every((q) => {
    const [x, y] = inversa(T, q);
    return x >= -tol && x <= w + tol && y >= -tol && y <= h + tol;
  });
}

/**
 * Ingombro, in pixel del sorgente, del rettangolo circoscritto al fotogramma
 * canonico riportato nel sorgente: [larghezza, altezza].
 * La controimmagine del fotogramma è un rettangolo W/k × H/k ruotato di −θ;
 * un insieme convesso entra in un rettangolo allineato agli assi, per qualche
 * traslazione, se e solo se vi entra il suo rettangolo circoscritto. Dunque:
 * ingombro ≤ (w, h)  ⇔  spostando il telefono la copertura è possibile;
 * altrimenti il volto è troppo grande (telefono troppo vicino) o troppo inclinato.
 */
export function ingombro(T, W = FORMATO.W, H = FORMATO.H) {
  const k = scala(T), c = Math.abs(T.ar) / k, s = Math.abs(T.ai) / k;
  return [(W * c + H * s) / k, (W * s + H * c) / k];
}

// ───────────────────────────── Controlli dello scatto ─────────────────────────────

export const TOLLERANZE = Object.freeze({
  imbardata: 5,    // [°] viso girato a destra o a sinistra
  beccheggio: 6,   // [°] telefono sopra o sotto la linea degli occhi
  distanza: 0.12,  // scostamento relativo dalla distanza di riferimento
  scalaMax: 2.4,   // ingrandimento massimo del sorgente (oltre, il volto è troppo piccolo)
});

const ORDINE_CONTROLLI = ['quadro', 'distanza', 'frontale', 'altezza'];

/**
 * I quattro controlli dello scatto, in linguaggio piano.
 *   T: similitudine di allineamento; w, h: dimensioni del sorgente;
 *   media: medie mobili {imb, bec, rap} di imbardata, beccheggio e
 *          rapporto distanza-occhi / lato corto del sensore;
 *   conAssetto: false se il rilevatore non ha fornito la matrice d'assetto;
 *   distRif: rapporto di riferimento (null al primo scatto).
 * Per ogni controllo: ok, valore (lettura breve), consiglio (cosa fare adesso),
 * difetto (come compare nel verdetto dopo lo scatto).
 */
export function esame({ T, w, h, media, conAssetto = true, distRif = null, toll = TOLLERANZE, W = FORMATO.W, H = FORMATO.H }) {
  const k = scala(T);
  const [iw, ih] = ingombro(T, W, H);
  const entra = iw <= w + 1 && ih <= h + 1;          // basterebbe spostare il telefono
  const entraDritto = W / k <= w + 1 && H / k <= h + 1; // entrerebbe se la testa fosse diritta
  const copre = copertura(T, w, h, W, H);
  const grandeAbbastanza = k <= toll.scalaMax;
  const gradi = (x) => `${Math.round(Math.abs(x))}°`;
  const scarto = distRif ? media.rap / distRif - 1 : 0;
  const pct = `${Math.round(Math.abs(scarto) * 100)} %`;
  const voci = {
    quadro: {
      ok: copre && grandeAbbastanza,
      valore: '',
      consiglio: !entra
        ? (entraDritto ? 'Raddrizza la testa: inclinata così non entra nel fotogramma.' : 'Allontana il telefono: il volto non entra nel fotogramma.')
        : !copre ? 'Sposta il telefono per centrare il volto.'
          : 'Avvicina il telefono: il volto è troppo piccolo.',
      difetto: 'il volto era troppo piccolo nell\'inquadratura',
    },
    distanza: {
      ok: !distRif || Math.abs(scarto) <= toll.distanza,
      valore: distRif ? `${scarto >= 0 ? '+' : '−'}${pct}` : 'si fissa ora',
      consiglio: scarto > 0 ? 'Allontana un poco il telefono: sei più vicino del solito.' : 'Avvicina un poco il telefono: sei più lontano del solito.',
      difetto: scarto > 0 ? `eri più vicino del solito del ${pct}` : `eri più lontano del solito del ${pct}`,
    },
    frontale: {
      ok: !conAssetto || Math.abs(media.imb) <= toll.imbardata,
      valore: conAssetto ? gradi(media.imb) : '–',
      consiglio: 'Gira il viso verso l\'obiettivo e guarda dritto.',
      difetto: `il viso era girato di ${gradi(media.imb)} (al massimo ${toll.imbardata}°)`,
    },
    altezza: {
      ok: !conAssetto || Math.abs(media.bec) <= toll.beccheggio,
      valore: conAssetto ? gradi(media.bec) : '–',
      consiglio: 'Porta il telefono all\'altezza degli occhi e tieni la testa dritta.',
      difetto: `il telefono non era all'altezza degli occhi (${gradi(media.bec)}, al massimo ${toll.beccheggio}°)`,
    },
  };
  const falliti = ORDINE_CONTROLLI.filter((c) => !voci[c].ok);
  return {
    ...voci,
    copre,
    pronto: falliti.length === 0,
    primoDifetto: falliti[0] ?? null,
    difetti: falliti.map((c) => voci[c].difetto),
  };
}

/**
 * Angoli d'assetto della testa, in gradi, dalla matrice 4×4 (per colonne)
 * restituita dal rilevatore. Con R = Rx(beccheggio)·Ry(imbardata)·Rz(rollio):
 *   R02 = sin ψ,  R12 = −sin θ·cos ψ,  R22 = cos θ·cos ψ,
 *   R00 = cos ψ·cos φ,  R01 = −cos ψ·sin φ.
 */
export function assetto(m) {
  const g = 180 / Math.PI;
  const nx = Math.hypot(m[0], m[1], m[2]) || 1;
  const ny = Math.hypot(m[4], m[5], m[6]) || 1;
  const nz = Math.hypot(m[8], m[9], m[10]) || 1;
  const r00 = m[0] / nx, r01 = m[4] / ny;
  const r02 = m[8] / nz, r12 = m[9] / nz, r22 = m[10] / nz;
  return {
    imbardata: Math.asin(Math.max(-1, Math.min(1, r02))) * g,
    beccheggio: Math.atan2(-r12, r22) * g,
    rollio: Math.atan2(-r01, r00) * g,
  };
}

/** Disegna il sorgente nel fotogramma canonico applicando la similitudine T. */
export function disegnaAllineata(ctx, sorgente, T, W = FORMATO.W, H = FORMATO.H) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#20242a';
  ctx.fillRect(0, 0, W, H);
  ctx.setTransform(...matriceCanvas(T));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sorgente, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// ───────────────────────────────── Archivio ─────────────────────────────────

export class ErroreArchivio extends Error {
  constructor(codice, messaggio, stato = 0) {
    super(messaggio);
    this.name = 'ErroreArchivio';
    this.codice = codice; // ESISTE | TOKEN | PERMESSO | LIMITE | NON_TROVATO | RETE | GENERICO
    this.stato = stato;
  }
}

/** Filtra e ordina l'albero del repository tenendo solo le foto valide. */
export function fotoDaAlbero(albero) {
  const foto = [];
  for (const v of albero ?? []) {
    if (v.type !== 'blob') continue;
    const chiave = chiaveDaPercorso(v.path);
    if (chiave) foto.push({ chiave, percorso: v.path, sha: v.sha, dimensione: v.size ?? 0 });
  }
  return foto.sort((a, b) => (a.chiave < b.chiave ? -1 : 1));
}

/**
 * Archivio su repository GitHub privato (API REST).
 *
 * Blocco "una foto al giorno": il file del giorno viene creato con
 * PUT /contents/{percorso} SENZA il campo sha. L'API accetta la richiesta solo
 * se il file non esiste; se esiste risponde 422 (o 409 in caso di scritture
 * simultanee). La creazione è quindi atomica lato server: fra due dispositivi
 * che scattano nello stesso istante, uno solo riceve 201.
 */
export class ArchivioGitHub {
  constructor({ proprietario, repository, token, fetchFn }) {
    this.proprietario = proprietario;
    this.repository = repository;
    this.token = token;
    this.fetch = fetchFn ?? ((...a) => globalThis.fetch(...a));
    this.ramo = null;
  }

  get nome() { return `${this.proprietario}/${this.repository}`; }

  async _richiesta(metodo, suffisso, { corpo, accetta } = {}) {
    const url = `https://api.github.com/repos/${encodeURIComponent(this.proprietario)}/${encodeURIComponent(this.repository)}${suffisso}`;
    try {
      return await this.fetch(url, {
        method: metodo,
        cache: 'no-store', // l'API dichiara max-age=60: senza questo il calendario potrebbe essere vecchio di un minuto
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: accetta ?? 'application/vnd.github+json',
          ...(corpo ? { 'Content-Type': 'application/json' } : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch (e) {
      throw new ErroreArchivio('RETE', 'Connessione assente: GitHub non è raggiungibile.');
    }
  }

  _errore(r) {
    const s = r.status;
    if (s === 401) return new ErroreArchivio('TOKEN', 'Token non valido o scaduto.', s);
    if (s === 403 && r.headers?.get?.('x-ratelimit-remaining') === '0') {
      return new ErroreArchivio('LIMITE', 'Limite orario delle richieste a GitHub raggiunto: riprova più tardi.', s);
    }
    if (s === 403) return new ErroreArchivio('PERMESSO', 'Il token non ha i permessi necessari: serve «Contents: Read and write» sul repository dell\'archivio.', s);
    if (s === 404) return new ErroreArchivio('NON_TROVATO', 'Repository non trovato, oppure il token non vi ha accesso.', s);
    return new ErroreArchivio('GENERICO', `GitHub ha risposto con l'errore ${s}.`, s);
  }

  /** Verifica l'accesso e legge ramo predefinito e visibilità. */
  async info() {
    const r = await this._richiesta('GET', '');
    if (!r.ok) throw this._errore(r);
    const j = await r.json();
    this.ramo = j.default_branch;
    return { privato: !!j.private, ramo: j.default_branch };
  }

  /** Elenco delle foto: una sola richiesta per l'intero archivio. */
  async elenco() {
    if (!this.ramo) await this.info();
    const r = await this._richiesta('GET', `/git/trees/${encodeURIComponent(this.ramo)}?recursive=1`);
    if (r.status === 404 || r.status === 409) return []; // repository ancora vuoto
    if (!r.ok) throw this._errore(r);
    return fotoDaAlbero((await r.json()).tree);
  }

  /** Crea la foto del giorno; lancia ErroreArchivio('ESISTE') se c'è già. */
  async salva(chiave, base64, messaggio) {
    const percorso = percorsoFoto(chiave);
    for (let tentativo = 0; tentativo < 2; tentativo++) {
      const r = await this._richiesta('PUT', `/contents/${percorso}`, {
        corpo: { message: messaggio, content: base64, ...(this.ramo ? { branch: this.ramo } : {}) },
      });
      if (r.status === 201) {
        const j = await r.json();
        return { chiave, percorso, sha: j.content.sha, dimensione: j.content.size ?? 0 };
      }
      if (r.status === 422 || r.status === 409) {
        const presenti = await this.elenco();
        if (presenti.some((f) => f.chiave === chiave)) {
          throw new ErroreArchivio('ESISTE', `La foto del ${dataBreve(chiave)} è già in archivio.`, r.status);
        }
        if (r.status === 409 && tentativo === 0) continue; // ramo avanzato nel frattempo: un solo nuovo tentativo
      }
      throw this._errore(r);
    }
    throw new ErroreArchivio('GENERICO', 'Salvataggio non riuscito.');
  }

  /** Elimina la foto di un giorno (serve a rifare la foto di oggi). sha: quello del file. */
  async elimina(chiave, sha, messaggio) {
    if (!this.ramo) await this.info();
    const r = await this._richiesta('DELETE', `/contents/${percorsoFoto(chiave)}`, {
      corpo: { message: messaggio, sha, branch: this.ramo },
    });
    if (r.ok || r.status === 404) return; // 404: già eliminata
    throw this._errore(r);
  }

  /** Contenuto di una foto, dato lo sha del blob. */
  async leggi(sha) {
    const r = await this._richiesta('GET', `/git/blobs/${sha}`, { accetta: 'application/vnd.github.raw+json' });
    if (!r.ok) throw this._errore(r);
    return new Blob([await r.arrayBuffer()], { type: 'image/jpeg' });
  }
}

/**
 * Archivio in memoria con la stessa interfaccia: usato dalla modalità
 * dimostrativa e dai test. generatore(chiave) → Promise<Blob> crea le foto
 * d'esempio solo quando servono.
 */
export class ArchivioMemoria {
  constructor({ chiavi = [], generatore = null } = {}) {
    this.voci = new Map(chiavi.map((c) => [c, { blob: null }]));
    this.generatore = generatore;
  }

  get nome() { return 'dimostrazione'; }

  async info() { return { privato: true, ramo: 'memoria' }; }

  async elenco() {
    return [...this.voci.keys()].sort().map((chiave) => ({
      chiave, percorso: percorsoFoto(chiave), sha: `mem-${chiave}`, dimensione: 0,
    }));
  }

  async salva(chiave, base64) {
    const percorso = percorsoFoto(chiave);
    if (this.voci.has(chiave)) throw new ErroreArchivio('ESISTE', `La foto del ${dataBreve(chiave)} è già in archivio.`, 422);
    const binario = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    this.voci.set(chiave, { blob: new Blob([binario], { type: 'image/jpeg' }) });
    return { chiave, percorso, sha: `mem-${chiave}`, dimensione: binario.length };
  }

  async elimina(chiave) { this.voci.delete(chiave); }

  async leggi(sha) {
    const chiave = sha.replace(/^mem-/, '');
    const voce = this.voci.get(chiave);
    if (!voce) throw new ErroreArchivio('NON_TROVATO', 'Foto non trovata.', 404);
    if (!voce.blob && this.generatore) voce.blob = await this.generatore(chiave);
    return voce.blob;
  }
}
