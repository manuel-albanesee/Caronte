# Handoff 02_wrapper-veloce

## Aggiunto
- `tools/ub-quality/bail-runner.cjs`: esegue i file di test uno alla volta, nell'ordine ricevuto, e si ferma al primo fallimento. Registra inizio e fine di ogni esecuzione, così un timeout non passa per un mutante ucciso senza lasciare traccia.
- `ub-quality.cjs`: `--workers` e `UB_MUTATOR_WORKERS` (default: CPU meno uno), `--lines` dalle sole funzioni toccate, riuso degli esiti a impronta identica, un'invocazione per file con i soli test che possono raggiungerlo, `--full`, `--all-tests`, `--compare A B C`, ricevuta v2.
- `orderTests`: per ogni file mutato parte per primo il suo test omonimo.
- Dryer sui file JS tramite copie temporanee, con canarino che prova la lettura di ogni file modificato.
- Cartelle temporanee dedicate e cancellate a fine corsa; soglie minime di byte e inode liberi, sotto le quali la corsa si ferma senza ricevuta.

## Modificato
- Asserzioni esistenti aggiornate dove il comportamento cambia per contratto: il dryer ora copre i file JS, la ricevuta è v2, e conta la prova di esecuzione al posto di `tested-at`.
- Funzioni complesse divise in parti più piccole senza cambio di comportamento (`planMode`, `mutateFile`, `cmdRun`, funzioni di `--compare`).

## Corretto
- Sette funzioni con CRAP pari o superiore a 10 nel primo giro: ora il massimo è 9.
- Cinque mutanti sopravvissuti nel primo giro: tutti uccisi.
- Test `--receipt` con percorso assoluto: confronto con separatori POSIX (W3).

## Motivi
- L'ordine per dimensione metteva in fondo il test più utile: il primo giro è durato 59 minuti.
- Il riuso è ammesso solo a sorgente, test, dipendenze, comando e versione di Node identici: un riuso più largo aveva già prodotto un esito non valido nella fase 01.
- I test non eseguiti per un file sono solo quelli dimostrati estranei; nel dubbio si includono.

## Comandi ed esiti (orchestratore)
- `node --test` sui tre file di test: 293 su 293, 0 cartelle temporanee rimaste.
- `ub-quality.cjs --check`: strumenti disponibili.
- crapper: massimo 9 (`checkSetAndHash`, `runMutators`).
- mutator, due giri ufficiali:
  1. 341 su 343 e 24 su 27, 59 minuti: superato, il lavoro è tornato al worker.
  2. 340 su 340 in `ub-quality.cjs` (sole funzioni toccate, su 435 siti del file) e 23 su 23 in `bail-runner.cjs` (intero). 0 sopravvissuti, 0 non coperti, 28 minuti e 18 secondi (23:39:47 - 00:08:05 UTC), 3 processi su 4 CPU, partito senza cache.
- ub-quality: minimo libero 43978813440 byte, 15141133 inode
- Nessun ENOSPC nel log, 0 voci temporanee rimaste.
- `delivery.cjs check`: non eseguito, le modifiche sono avvenute nel clone candidato.
- Suite completa: non eseguita in questa fase (spetta a percorso-leggero 06).

## Mutanti
- Nessun sopravvissuto e nessuna equivalenza da motivare.
- Timeout: 0 in `ub-quality.cjs`. In `bail-runner.cjs` non sono misurati: quando si muta il bail-runner si usa il comando canonico, e un eventuale timeout conterebbe come ucciso.

## Dryer
Dryer: 2 coppie toccate, 2 motivate, 96 non toccate, log 08451faea790
- b8e0a9e8f4ab (`.claude/routing/delivery.cjs:131-134` e `tools/ub-quality/ub-quality.cjs:1087-1090`, punteggio 0,875) e 754bab528003 (`.claude/routing/isolation-guard.cjs:21-24` e le stesse righe del wrapper, punteggio 0,875): verifica di contenimento di un percorso, quattro righe. I file di controllo devono restare autonomi e non dipendere da `tools/`, e viceversa; un modulo comune toccherebbe file fuori dal piano.

## Limiti e voci da verificare
- I due giri del mutator non misurano da soli il guadagno: tra l'uno e l'altro sono cambiati anche codice e test. La misura a parità di file spetta alla fase 03.
- In questa corsa nessun test è stato escluso, perché tutti e tre raggiungono il wrapper: il guadagno della selezione non è dimostrato qui.
- Compatibilità Windows controllata solo leggendo il codice: atomicità di `appendFileSync` e cancellazione con antivirus attivo restano da provare. La prova è la CI dopo la pubblicazione.
- La ricerca di ENOSPC copre i log del mutator e del bail-runner; non è stato verificato se contengano anche l'uscita dei singoli test.
- I `.jsx` del corpus non hanno controllo di sintassi.
