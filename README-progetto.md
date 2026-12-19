# BiaFace — note di progetto

Versione 1.2.0

## 1. Struttura

| File | Contenuto |
|---|---|
| `core.js` | Nucleo logico senza DOM: date e percorsi, similitudine di allineamento, ingombro e copertura, controlli dello scatto, angoli d'assetto, client dell'archivio. Si prova con Node. |
| `app.js` | Interfaccia: cruscotto, calendario, fotocamera, visore, montaggio, impostazioni. |
| `index.html`, `style.css` | Pagina e foglio di stile. |
| `tests/core.test.js` | 19 prove del nucleo (`npm test`). |
| `versione.json` | Versione pubblicata: l'app la confronta con la propria e propone l'aggiornamento. |
| `manifest.webmanifest`, `icone/` | Installazione sulla schermata Home. |

Nessuna fase di compilazione: i file si pubblicano così come sono. Dipendenze esterne caricate a tempo di esecuzione: i caratteri (Google Fonts) e, solo all'apertura della fotocamera, MediaPipe Face Landmarker 1.5.0 da jsDelivr con il relativo modello.

## 2. Allineamento del volto

### 2.1 Il problema

Si vuole che in ogni foto il volto occupi la stessa posizione, con la stessa grandezza e la stessa inclinazione. Il rilevatore fornisce 478 punti del volto; da questi si ricavano i centri dei due occhi, $p_1$ e $p_2$, come punti medi dei canti palpebrali (indici 33–133 e 362–263). Si usano i canti e non l'iride perché non si spostano con lo sguardo.

Nel fotogramma canonico $W \times H = 960 \times 1200$ gli occhi devono cadere in

$$q_{1,2} = \left(\tfrac{W}{2} \mp \tfrac{d}{2},\; 0{,}45\,H\right), \qquad d = 0{,}20\,W = 192\ \text{px}.$$

Con questa scala, misurata sul primo scatto reale, il capo cade fra il 15 % e il 78 % dell'altezza: restano visibili orecchie, collo e spalle, e la data in alto non tocca i capelli. (La versione 1.0 usava $d = 0{,}24\,W$: inquadratura troppo stretta.)

### 2.2 La trasformazione

Identificando il piano dell'immagine con $\mathbb{C}$, ogni similitudine diretta (rotazione, scala uniforme, traslazione) si scrive

$$z' = a\,z + b, \qquad a, b \in \mathbb{C},\ a \neq 0 .$$

**Proposizione.** Dati $p_1 \neq p_2$ e $q_1, q_2$, esiste una e una sola similitudine diretta con $p_1 \mapsto q_1$, $p_2 \mapsto q_2$.

*Dimostrazione.* Le condizioni $a p_1 + b = q_1$ e $a p_2 + b = q_2$ formano un sistema lineare in $(a, b)$ con determinante $p_1 - p_2 \neq 0$. Sottraendo membro a membro:

$$a = \frac{q_2 - q_1}{p_2 - p_1}, \qquad b = q_1 - a\,p_1 . \qquad \blacksquare$$

Il conteggio dei gradi di libertà conferma il risultato: la similitudine ne ha 4 (due traslazioni, una rotazione, una scala) e due corrispondenze di punti forniscono 4 equazioni reali.

Ne discendono tre invarianti, veri *per costruzione* e non entro una tolleranza:

- la quota degli occhi è $0{,}45\,H$ in ogni foto;
- la scala è fissata da $|a| = d / |p_2 - p_1|$, quindi la distanza interpupillare vale sempre $d$;
- il rollio della testa è annullato dalla rotazione $\arg a$.

In `core.js` la funzione `similitudine` calcola $a = a_r + i\,a_i$ e $b = b_r + i\,b_i$; sul canvas la trasformazione si applica con `setTransform(a_r, a_i, -a_i, a_r, b_r, b_i)`.

### 2.3 Ciò che la trasformazione non può correggere

Una similitudine piana agisce sull'immagine, non sulla testa. Restano fuori:

- **imbardata e beccheggio** (testa girata o alzata): cambiano la proiezione del volto. L'app li misura dalla matrice di rototraslazione restituita dal rilevatore e li mostra sulla livella; tolleranze ±5° e ±6°. Per $R = R_x(\theta)\,R_y(\psi)\,R_z(\varphi)$ si ha $\psi = \arcsin R_{02}$, $\theta = \operatorname{atan2}(-R_{12}, R_{22})$, $\varphi = \operatorname{atan2}(-R_{01}, R_{00})$;
- **distanza dall'obiettivo**: altera la prospettiva (da vicino il naso cresce rispetto alle orecchie). L'app memorizza, per ogni dispositivo, il rapporto fra distanza interpupillare e lato corto del sensore al primo scatto e segnala scostamenti oltre il 12 %. Il riferimento è per dispositivo perché dipende dal campo visivo della fotocamera;
- **espressione e luce**: affidate alla foto precedente in trasparenza.

Mento, bocca e orecchie risultano allineati quando l'assetto è entro tolleranza, perché il cranio è un corpo rigido: fissati due suoi punti nell'immagine e annullati imbardata e beccheggio, gli altri punti seguono.

### 2.4 Copertura del fotogramma

Il fotogramma canonico, riportato nel sorgente, è un rettangolo $W/k \times H/k$ ruotato di $-\theta$, con $k = |a|$ e $\theta = \arg a$. Se esce dall'immagine della fotocamera, nel file compaiono bande scure.

**Verifica di copertura.** La trasformazione è affine e il sorgente è un rettangolo (convesso): basta che le controimmagini dei quattro vertici del fotogramma cadano nel sorgente (`copertura`). Lo scatto si sblocca solo se la verifica è soddisfatta.

**Diagnosi: spostare o allontanare?** Un insieme convesso entra, per qualche traslazione, in un rettangolo allineato agli assi se e solo se vi entra il suo rettangolo circoscritto, le cui dimensioni sono

$$\frac{W\,|\cos\theta| + H\,|\sin\theta|}{k} \times \frac{W\,|\sin\theta| + H\,|\cos\theta|}{k} \qquad (\texttt{ingombro}).$$

Se l'ingombro entra nel sorgente basta spostare il telefono; altrimenti nessuno spostamento basta e l'app chiede di allontanare il telefono (o di raddrizzare la testa, se $|\theta| > 6^\circ$).

Esempio: sensore largo 1080 px in verticale, testa diritta. Serve $960\,e/192 \le 1080$, cioè una distanza fra gli occhi $e \le 216$ px, il 20 % della larghezza. Con la testa inclinata di 4,5° il limite scende a circa 197 px. Il primo scatto reale aveva $e \approx 0{,}24$ della larghezza e un rollio di circa 4,5°: da qui le bande scure, che la versione 1.0 non impediva.

### 2.5 I quattro controlli e il verdetto

Poiché l'allineamento avviene in tempo reale, sullo schermo il volto resta sempre fermo e centrato: chi si fotografa non può giudicare a occhio scala, distanza o assetto. Il giudizio è quindi esplicito (`esame` in `core.js`):

| Controllo | Condizione | Consiglio se non soddisfatta |
|---|---|---|
| Volto intero | copertura del fotogramma e ingrandimento $k \le 2{,}4$ | allontana / raddrizza / sposta / avvicina (§ 2.4) |
| Distanza solita | $\lvert r/r_0 - 1 \rvert \le 0{,}12$ | avvicina o allontana un poco |
| Viso frontale | $\lvert\psi\rvert \le 5^\circ$ | gira il viso verso l'obiettivo |
| Altezza giusta | $\lvert\theta\rvert \le 6^\circ$ | porta il telefono all'altezza degli occhi |

dove $r$ è il rapporto fra distanza degli occhi e lato corto del sensore e $r_0$ il suo valore al primo scatto del dispositivo. Le letture angolari e $r$ sono filtrate con una media mobile esponenziale (peso 0,3 al fotogramma nuovo) per evitare che le spie sfarfallino attorno alle soglie.

- Cornice ambra e consiglio del primo controllo non soddisfatto, nell'ordine della tabella; cornice verde quando tutti lo sono.
- Lo scatto è possibile solo se il fotogramma è coperto. Con lo scatto automatico, quattro controlli verdi per 3 s consecutivi scattano la foto (conto alla rovescia a schermo).
- Dopo lo scatto i controlli restano congelati e un verdetto riassume l'esito: «Scatto valido» oppure «Meglio ripetere» con l'elenco dei difetti. Tenendo premuto «foto precedente» si sostituisce l'anteprima con lo scatto del giorno prima, nello stesso fotogramma: occhi e contorni devono coincidere.

### 2.6 Ripiego manuale

Se il rilevatore non si carica (rete assente, browser datato) la fotocamera passa all'allineamento manuale: guide fisse per occhi e contorno, più la foto precedente in trasparenza. Si può forzare con `?manuale`.

## 3. Archivio e blocco giornaliero

Le foto stanno in un repository privato, lette e scritte con l'API REST di GitHub:

| Operazione | Chiamata |
|---|---|
| verifica accesso, ramo predefinito | `GET /repos/{u}/{r}` |
| elenco di tutte le foto (una richiesta) | `GET /repos/{u}/{r}/git/trees/{ramo}?recursive=1` |
| creazione della foto del giorno | `PUT /repos/{u}/{r}/contents/{anno}/{mese}/{data}.jpg` |
| lettura di una foto | `GET /repos/{u}/{r}/git/blobs/{sha}` |
| eliminazione della foto di oggi (per rifarla) | `DELETE /repos/{u}/{r}/contents/{anno}/{mese}/{data}.jpg` |

Le cartelle `anno/mese` non vanno create: Git le genera insieme al primo file che contengono.

**Perché una sola foto al giorno è garantita.** La `PUT /contents` distingue creazione e modifica dal campo `sha`: senza `sha` l'API accetta la richiesta solo se il file non esiste; se esiste risponde 422, e 409 se due scritture si sovrappongono. L'app non invia mai `sha`. La decisione è presa dal server, su un'unica risorsa (il file del giorno), quindi fra due dispositivi che salvano nello stesso istante uno solo riceve 201; l'altro riceve l'errore, rilegge l'elenco e mostra «già scattata da un altro dispositivo». Il controllo sul calendario prima dell'apertura della fotocamera è solo una cortesia: la garanzia sta nella scrittura.

**Allineamento fra dispositivi.** L'elenco viene riletto all'avvio, al ritorno sulla pagina e ogni minuto, con `cache: 'no-store'` (l'API dichiara `max-age=60`). L'ultimo elenco noto è tenuto in `localStorage` per disegnare subito il calendario.

**Il giorno** è quello del fuso orario del dispositivo.

**Rifare la foto di oggi.** Dalle impostazioni si può eliminare la sola foto del giorno corrente (la `DELETE` richiede lo `sha` del file, che garantisce di eliminare proprio la versione vista). Dopo l'eliminazione la fotocamera si riapre senza rileggere l'elenco remoto, che potrebbe non essere ancora aggiornato.

**Aggiornamenti.** GitHub Pages serve i file con `max-age=600`: per dieci minuti un dispositivo può ricevere la versione precedente. L'app legge `versione.json` senza cache all'avvio e a ogni ritorno sulla pagina; se differisce dalla propria propone «Aggiorna ora», che ricarica la pagina a un indirizzo nuovo (`?v=…`), quindi non servibile dalla cache. I file sono richiamati con `?v=` della versione, così pagina, stile e codice non si mescolano fra versioni.

**Copie locali.** Le foto scaricate sono conservate in IndexedDB, indicizzate per `sha`: il montaggio non le riscarica.

## 4. Montaggio

Il lettore disegna le foto su un canvas 720 × 900 in ordine di data. Tiene decodificate solo le immagini attorno all'istante corrente (finestra di sei), così la memoria non cresce con il numero di giorni. Il tempo avanza solo quando i fotogrammi necessari sono pronti. Con la dissolvenza attiva, l'ultimo 60 % di ogni intervallo sfuma nella foto successiva con profilo $3t^2 - 2t^3$.

L'esportazione registra il canvas con `MediaRecorder` in tempo reale: MP4 dove il browser lo offre, altrimenti WebM. Il video non viene salvato nell'archivio: si rigenera a richiesta e comprende sempre tutte le foto presenti.

## 5. Sicurezza

- Il token è *fine-grained*, limitato al solo repository dell'archivio con permesso *Contents*; resta in `localStorage` del browser e viaggia solo verso `api.github.com`.
- All'atto del collegamento l'app avvisa se il repository risulta pubblico.
- La pagina dell'app è pubblica ma non contiene dati personali.

## 6. Verifiche eseguite e limiti noti

Eseguite:

- 19 prove del nucleo con Node (date, percorsi, similitudine, ingombro e copertura, controlli dello scatto, assetto, archivio con server simulato, concorrenza fra due dispositivi, eliminazione e nuovo scatto);
- prova al pixel in Chrome: due marcatori ruotati di 12° finiscono sui bersagli con errore < 0,05 px;
- percorso completo in Chrome con fotocamera simulata e archivio dimostrativo: scatto, revisione, salvataggio, blocco del giorno, calendario, visore, montaggio, esportazione MP4.

- primo scatto reale su iPhone (19 dicembre 2026): rilevatore, allineamento, data e salvataggio funzionanti; ha rivelato l'inquadratura troppo stretta (corretta nella 1.1.0) e un giudizio sullo scatto poco comprensibile (riprogettato nella 1.2.0);
- percorso della 1.2.0 in Chrome: verdetto, confronto con la foto precedente, eliminazione e nuovo scatto, avviso di nuova versione.

Non verificate nell'ambiente di sviluppo, da provare sul dispositivo:

- comportamento su Safari per iOS (fotocamera in modalità app, esportazione video);
- chiamate reali all'API di GitHub (provate contro un server simulato che ne riproduce le risposte documentate).

Limiti:

- dall'app si elimina solo la foto del giorno corrente; per rimuoverne una passata si elimina il file dal repository;
- risoluzione del fotogramma 960 × 1200, scelta per contenere il peso dell'archivio (ordine di grandezza: 0,2–0,3 MB a foto, circa 100 MB l'anno);
- serve la rete sia per scattare sia per rivedere foto non ancora scaricate sul dispositivo.
