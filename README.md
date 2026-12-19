# BiaFace

Un volto al giorno. Webapp per scattare ogni giorno un autoritratto sempre nella stessa posizione e alla stessa scala, segnarlo su un calendario e rivedere l'intera serie come montaggio video.

- **Allineamento automatico**: gli occhi cadono sempre negli stessi due pixel del fotogramma (960 × 1200), quindi quota degli occhi, grandezza del volto e inclinazione sono identiche in ogni foto.
- **Una foto al giorno**, garantita anche fra più dispositivi: se l'iPhone ha già scattato, il Mac non può ripetere.
- **Calendario** con pallino rosso sui giorni fotografati; un tocco riapre la foto.
- **Data in sovraimpressione**, in alto, dentro il file salvato.
- **Archivio ordinato** per anno e mese in un repository GitHub privato: `2026/dicembre/2026-12-19.jpg`.
- **Montaggio** delle foto in ordine di data, con tempo per foto regolabile, dissolvenza ed esportazione video.

## Messa in opera

1. **Repository dell'app** (pubblico): crea `biaface`, trascina nella pagina *Add file › Upload files* tutto il contenuto di questa cartella, poi attiva *Settings › Pages › Deploy from a branch › main / root*. L'app risponde su `https://braucci.github.io/biaface/`.
2. **Repository dell'archivio** (privato): crea `biaface-archivio` spuntando *Add a README file*.
3. **Token**: *Settings › Developer settings › Personal access tokens › Fine-grained tokens › Generate new token*. *Repository access*: *Only select repositories* → `biaface-archivio`. *Permissions › Repository › Contents*: **Read and write**. Scegli una scadenza e annotala.
4. Apri l'app, inserisci utente, repository e token. L'operazione va ripetuta una volta su ogni dispositivo.
5. Su iPhone: *Condividi › Aggiungi alla schermata Home* per averla come app.

Per provarla senza archivio: `https://braucci.github.io/biaface/?demo`.

## Uso quotidiano

Tocca **Scatta la foto di oggi**. L'app tiene il volto fermo al centro dello schermo, quindi a occhio non vedi se sei storto o lontano: te lo dicono la cornice e quattro controlli.

| Controllo | Verde quando |
|---|---|
| Volto intero | il volto entra tutto nel fotogramma |
| Distanza solita | il telefono è alla stessa distanza del primo scatto (±12 %) |
| Viso frontale | guardi dritto nell'obiettivo (entro 5°) |
| Altezza giusta | il telefono è all'altezza degli occhi (entro 6°) |

- **Cornice ambra**: la riga in alto dice che cosa correggere.
- **Cornice verde**: tutto in regola. Con lo scatto automatico (attivo di serie) parte il conto alla rovescia 3, 2, 1 e la foto si scatta da sola; altrimenti premi il pulsante.
- **Dopo lo scatto** compare il verdetto: «Scatto valido» oppure «Meglio ripetere», con il motivo. Tenendo premuto il pulsante grigio vedi la foto precedente al posto di quella nuova, per confrontarle.
- Se la foto salvata non ti convince: **Impostazioni › Elimina la foto di oggi e rifalla**. Le foto dei giorni passati non si toccano.

Per risultati confrontabili: stessa luce, stessa distanza, espressione neutra.

## Aggiornamenti

Quando sul sito c'è una versione nuova, l'app mostra in alto «È disponibile la versione …»: tocca **Aggiorna ora**. La versione in uso è scritta in fondo al cruscotto.

## Sviluppo

```
npm test        # prove del nucleo logico (Node ≥ 20, nessuna dipendenza)
```

Dettagli tecnici, dimostrazioni e limiti noti in [README-progetto.md](README-progetto.md).

Licenza MIT — B. Raucci
