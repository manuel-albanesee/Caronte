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

## Comandi ed esiti (prima chiusura, orchestratore)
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
- Prima chiusura: nessun sopravvissuto. Per la ricevuta corrente vale la sezione del secondo giro.
- Timeout: 0 in `ub-quality.cjs`. In `bail-runner.cjs` non sono misurati: quando si muta il bail-runner si usa il comando canonico, e un eventuale timeout conterebbe come ucciso.

## Dryer
Dryer: 2 coppie toccate, 2 motivate, 96 non toccate, log 98c8c64bdaa9
- b8e0a9e8f4ab (`.claude/routing/delivery.cjs:131-134` e `tools/ub-quality/ub-quality.cjs:1125-1128`, punteggio 0,875) e 754bab528003 (`.claude/routing/isolation-guard.cjs:21-24` e le stesse righe del wrapper, punteggio 0,875): verifica di contenimento di un percorso, quattro righe. I file di controllo devono restare autonomi e non dipendere da `tools/`, e viceversa; un modulo comune toccherebbe file fuori dal piano.

## Limiti e voci da verificare
- I due giri del mutator non misurano da soli il guadagno: tra l'uno e l'altro sono cambiati anche codice e test. La misura a parità di file spetta alla fase 03.
- In questa corsa nessun test è stato escluso, perché tutti e tre raggiungono il wrapper: il guadagno della selezione non è dimostrato qui.
- Compatibilità Windows controllata solo leggendo il codice: atomicità di `appendFileSync` e cancellazione con antivirus attivo restano da provare. La prova è la CI dopo la pubblicazione.
- La ricerca di ENOSPC copre i log del mutator e del bail-runner; non è stato verificato se contengano anche l'uscita dei singoli test.
- I `.jsx` del corpus non hanno controllo di sintassi.

## Riapertura A7
- BASE_02 = 23a2263, la base della prima chiusura (R7): rispetto a quel commit tutti e quattro i file soggetti risultano cambiati (`git diff --stat 23a2263`) e `bail-runner.cjs` e' nuovo. Con b94dbf8 due file risultavano senza righe cambiate.
- Perche' si e' riaperta: nel secondo tentativo della fase 03 la corsa sulle sole funzioni toccate dichiarava 26 mutanti eseguiti invece di 2, perche' il mutator stampa anche gli esiti riportati dal giro precedente.
- Correzione (R1-R5): `executed` si ricava dagli avvii reali registrati dal bail-runner, meno i 2 fissi del mutator, e si confronta con le righe di esito. Se i conti non tornano vale `null` e il check respinge la ricevuta. Il comando canonico (`--all-tests`) non usa mai il piano incrementale.
- Scostamento da A1: il conteggio non viene piu' dalle sole righe KILLED e SURVIVED.
- Test rossi prima, sul codice della prima chiusura: 8 su 172 (invokeMutator con bail-runner, `startsOf`, `outcomeLinesOf`, tabella `executedOf`, `canonicalPlan`, integrazione R4, incrementale R5, registro vuoto R5). Il test D7 aggiornato era verde anche prima.
- Mutator finti (16d): quelli che producono righe di esito scrivono ora il registro solo in `opts.env.UB_BAIL_LOG`; nessuna asserzione e' stata tolta.

## Riapertura A7, secondo giro
- Corsa con base b94dbf8: 6 minuti, exit 0, 0 sopravvissuti, 0 timeout, check respinto per quattro motivi: due file senza righe cambiate (base troppo recente), `executed` non misurabile per `ub-quality.cjs`, riga del dryer non ancora scritta. Causa del terzo: 60 avvii = 2 x (28 + 2), perche' un test lancia il vero bail-runner, che ereditava `UB_BAIL_LOG` e scriveva nel registro della misura.
- R6: in `runAll` i figli ricevono l'ambiente senza `UB_BAIL_LOG`; `env` non viene modificato.
- Test rossi prima: r1 e r2 «true !== false» sulla presenza di `UB_BAIL_LOG`; r3 «4 !== 2» righe nel registro. r3 toglie anche `NODE_TEST_CONTEXT`, altrimenti il `node --test` annidato non esegue la fixture e il test sarebbe verde a vuoto. Dopo R6 tutti verdi.
- Test che lanciano il bail-runner reale: quello «da riga di comando esce 2 senza file e 0 con un test verde» (due chiamate, ambiente ereditato, invariato) e r3 (registro proprio). Ognuno dei tre file di test, sotto bail-runner, scrive ora 1 avvio e 1 fine.
- Prima corsa con base 23a2263: 30 minuti, un sopravvissuto in `cleanStale` (`bail-runner.cjs:27`, `force: true -> false`). Non equivalente: due processi che rimuovono la stessa cartella orfana darebbero ENOENT. Aggiunto il test «cleanStale tollera la cartella orfana cancellata da un altro runner prima della rimozione», rosso con `force: false`.
- Quel mutante risultava ucciso alla prima chiusura e nella corsa con base b94dbf8 senza un test che lo verificasse. Con il comando canonico i timeout non sono misurati e contano come uccisi: e' una spiegazione possibile, non dimostrata.
- Corsa valida (01:46:04 - 02:17:16 UTC, 31 minuti, 3 processi su 4 CPU, nessun ENOSPC, 0 voci rimaste):

| File | Modo | Siti | Uccisi | Sopravvissuti | executed | timeouts |
|---|---|---|---|---|---|---|
| ub-quality.cjs | full | 458 | 452 | 6, in funzioni non toccate | 458 | 0 |
| bail-runner.cjs | full | 23 | 23 | 0 | 23 | non misurati (comando canonico) |

- Avvii: il registro e' temporaneo e non resta in ricevuta. Un `executed` intero implica che gli avvii coincidono con i siti piu' 2 (R3), altrimenti varrebbe `null`.
- Modo `full` per `ub-quality.cjs`: lo stato salvato era di una versione diversa del sorgente o dei test, quindi nessun riuso.
- Sopravvissuti preesistenti, fuori dalle funzioni toccate: `supportsTool` (riga 34), `shellCandidates` (111, 112, 114), `isEperm` (134), `parseForms` (217). Nessuna equivalenza dichiarata.
- CRAP massimo 9 (`checkSetAndHash`, `runMutators`). Test mirati: 305 su 305.
- `delivery.cjs check`: non eseguito, le modifiche sono avvenute nel clone candidato. Suite completa: non eseguita, spetta a percorso-leggero 06.
- Limite: la mutazione di `maxRetries` (3 -> 4) non e' vista da alcun test; il mutator non la genera.

## Riapertura F3
- Perche': sulla CI Windows (run 51896133186, commit d76d5c1) il test «nodeCheck: senza codice di uscita numerico -> 1» falliva (`0 !== 1`): l'ambiente da 4 MB blocca l'avvio solo su Linux.
- Correzione: solo il test. `process.execPath` punta per un momento a un file inesistente e torna al valore originale in `finally`; l'avvio impossibile da' status `null` su ogni sistema. Codice del wrapper e del bail-runner invariato.
- Prova del worker: con il ripiego di `nodeCheck` portato da 1 a 0 il test fallisce; modifica annullata.
- Primo giro di qualita' interrotto dal riavvio del container, senza ricevuta. Secondo giro completo (04:57:36 - 05:29:39 UTC, 32 minuti): `ub-quality.cjs` 452 uccisi su 458, i 6 sopravvissuti sono gli stessi di prima e in funzioni non toccate; `bail-runner.cjs` 23 su 23. Nessun ENOSPC.
- Dryer: vedi la riga aggiornata sopra; stesse 2 coppie, stessi motivi.
- Voce aperta: esito sulla CI Windows dopo la pubblicazione.
