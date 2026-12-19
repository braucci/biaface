# Changelog

## 1.2.0 — 2026-12-19

Giudizio sullo scatto chiaro, dopo la prova sul campo.

- Quattro controlli in chiaro al posto della livella e delle letture numeriche: Volto intero, Distanza solita, Viso frontale, Altezza giusta, ciascuno con spia verde o ambra.
- Cornice dell'inquadratura verde quando tutto è in regola, ambra altrimenti; una riga dice che cosa correggere.
- Scatto automatico attivo di serie, con conto alla rovescia 3, 2, 1 a schermo.
- Dopo lo scatto, verdetto «Scatto valido» o «Meglio ripetere» con i motivi; pulsanti «Ripeti» e «Salva» (o «Salva comunque») evidenziati secondo l'esito.
- «Tieni premuto per vedere la foto precedente»: confronto immediato fra lo scatto nuovo e quello del giorno prima.
- Impostazioni: «Elimina la foto di oggi e rifalla»; scatto automatico e foto in trasparenza spostati qui, per alleggerire la fotocamera.
- Avviso «È disponibile la versione …» con «Aggiorna ora»; versione in uso in fondo al cruscotto.
- Controlli dello scatto spostati nel nucleo (`esame`) e provati con Node.

## 1.1.0 — 2026-12-19

Correzioni dopo il primo scatto reale su iPhone.

- Inquadratura più ampia: distanza fra gli occhi dal 24 % al 20 % della larghezza del fotogramma. Restano visibili orecchie, collo e spalle; la data non tocca più i capelli.
- Lo scatto si sblocca solo se il fotogramma è interamente coperto dall'immagine della fotocamera: niente più bande scure ai bordi.
- Messaggi distinti: «Allontana il telefono», «Raddrizza la testa», «Sposta il telefono per centrare il volto».
- Guide della fotocamera ridisegnate sulle proporzioni misurate.
- Richiesta del sensore in 4:3 quando disponibile (campo orizzontale più ampio in verticale); le dimensioni del sensore compaiono in alto a destra.
- Distanza di riferimento azzerata: viene fissata di nuovo al primo scatto con la nuova inquadratura.
- File richiamati con il numero di versione, perché il browser non mescoli file vecchi e nuovi dopo un aggiornamento.

## 1.0.0 — 2026-12-19

Prima versione.

- Scatto quotidiano con allineamento automatico sugli occhi (MediaPipe Face Landmarker) e ripiego manuale con guide.
- Livella d'assetto, controllo della distanza abituale, foto precedente in trasparenza, scatto automatico facoltativo.
- Data in sovraimpressione nel file salvato.
- Archivio su repository GitHub privato, cartelle anno/mese, una sola foto al giorno fra più dispositivi.
- Cruscotto con calendario, riepilogo delle serie, visore.
- Montaggio con tempo per foto regolabile, dissolvenza, esportazione video.
- Modalità dimostrativa (`?demo`).
