# Handoff 01_ricevuta-v2

## Aggiunto
- `quality-receipt.cjs check` accetta le ricevute v2: modalità `full`, `lines`, `incremental`, riuso `same` e `test-prefix`, dryer obbligatorio (DR3, DR5-DR10).
- Export per il wrapper: `fingerprint`, `dryPairId`, `parseDryEdn`, `dryOriginalPath`, `dryAnalyzedReasons`, `DRY_EXT`. `check` accetta `opts.toolsDir`.
- `tests/quality-receipt.test.cjs`: 692 righe in coda, nessuna riga esistente cambiata.

## Modificato
- Riapertura: `tests/quality-receipt.test.cjs` adattato al wrapper della fase 02 (dryer finto con canarini, git reale, `statfs` iniettato) e cartelle temporanee cancellate a fine suite. Nessuna asserzione cambiata; `quality-receipt.cjs` invariato.
- Manifest: tolti dagli input di questa fase `ub-quality.cjs` e il suo test. La fase 02 li modifica e avrebbe invalidato questa.
- Le ricevute con `version` diversa da 1 e 2 sono respinte. Le v1 seguono le regole di prima.

## Corretto
- Quattro controlli ridondanti del parser EDN e di `prefixReason` semplificati a comportamento invariato: generavano mutanti equivalenti.

## Motivi
- Il riuso dei risultati è ammesso solo se il check può ricalcolare l'impronta. Se non può, la ricevuta è respinta.
- L'esito del dryer vale solo se ogni file è stato letto davvero: il tool esce con 0 anche con errori di sintassi.

## Comandi ed esiti (orchestratore)
- `node --test` sui tre file di test: 173 riusciti, 0 falliti, prima dell'ultimo test. Dopo: 106 su 106 in `quality-receipt.test.cjs` (esecuzione del worker); i tre file sono stati rieseguiti dal giro di qualità.
- crapper: massimo 7.
- mutator, quattro giri:
  1. 386 su 386, scartato: gli inode del disco erano finiti e i test fallivano per quello, non per il mutante.
  2. 359 uccisi e 27 sopravvissuti su 386: ricevuta rifiutata.
  3. 379 uccisi e 1 sopravvissuto su 380, circa 22 minuti: ricevuta rifiutata.
  4. 380 uccisi su 380, 0 non coperti, 69 secondi: il mutator ha riusato gli esiti del giro 3 per le funzioni invariate.
- Giri 2, 3 e 4: nessun errore ENOSPC nel log, inode liberi mai sotto 8 milioni.
- Riapertura, due giri:
  1. 380 su 380 in 33 secondi, scartato: il mutator aveva riusato esiti vecchi anche se i test erano cambiati.
  2. Rifatto da zero: 380 uccisi su 380, 0 sopravvissuti, 0 non coperti, circa 30 minuti; nessun ENOSPC, inode liberi mai sotto 14,6 milioni. È la ricevuta registrata.
- Riapertura, `node --test tests/quality-receipt.test.cjs`: 106 su 106 sia col wrapper attuale sia con quello della fase 02, 0 cartelle temporanee rimaste.
- `quality-receipt.cjs check`: exit 0.
- `delivery.cjs check`: non eseguito, le modifiche sono avvenute nel clone candidato.
- Suite completa: non eseguita in questa fase (spetta a percorso-leggero 06).

## Mutanti
- Nessun sopravvissuto e nessuna equivalenza da motivare. Dei 27 iniziali, 23 uccisi con test e 4 tolti semplificando il codice; l'ultimo ucciso con un test visto fallire sulla mutazione.

## Dryer
Dryer: 1 coppie toccate, 1 motivate, 95 non toccate, log 06e63cfc565b
- 811f50a437f4 (`tests/isolated-delivery.test.cjs:12-16` e `tests/quality-receipt.test.cjs:14-18`, punteggio 0,85): creazione e pulizia delle cartelle temporanee, cinque righe. Le suite del repository sono autonome e non hanno un modulo di supporto comune; estrarlo toccherebbe file fuori dal piano.
- Misura manuale: la ricevuta di questa fase è v1 e il check non la verifica (DR11).
- Lettura dei due file modificati provata con un canarino in coda a ciascuno: entrambi trovati.

## Limiti e voci da verificare
- `dry.untouched` è dichiarato dal wrapper e non viene ricalcolato da `dry.edn`.
- Un percorso con `;` rompe il lettore EDN: la ricevuta è respinta, non accettata per errore.
- Una funzione toccata omessa da `mutation.forms`, quando l'elenco non è vuoto, non viene rilevata.
- Un motivo `--equivalent` è condiviso da tutte le coppie con lo stesso id.
- Compatibilità Windows controllata solo leggendo il codice; la prova è la CI dopo la pubblicazione.
- Il contratto cita un solo file di test nel comando di qualità, il verify ne richiede tre: è stato usato quello del verify.
- La ricevuta v1 di percorso-leggero 03 passa con il checker nuovo; 01 e 02 si rigenerano nella fase 04.
