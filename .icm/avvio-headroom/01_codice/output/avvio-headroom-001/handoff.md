# Handoff 01_codice, avvio-headroom-001

## Esito
`caronte start` chiede a Headroom l'aiuto di `wrap claude` e, se elenca `--no-rtk`, avvia con quell'opzione. Headroom fino alla 0.33.0 così non esegue più `rtk init --global` e non riscrive l'hook RTK autonomo nei settings utente. Il resto dell'avvio è uguale a prima.

- `caronte.cjs`: `start` è una riga. Il codice, diviso in funzioni piccole, sta in `headroom-setup.cjs`.
- `tests/headroom-start.test.cjs`: nuovo, T1-T9.
- `tests/routing.test.cjs`: il test di avvio confronta ora due chiamate esatte, la prova dell'aiuto e l'avvio. Nessuna asserzione tolta.

## Verifiche
- Prova vera (c4) su Linux, HOME temporanea, Headroom 0.28.0 e RTK 1.4.0, un finto `claude`: con il codice di prima `~/.claude/settings.json` riceve `rtk hook claude`; con questo Headroom scrive «Skipping CLI context tool» e l'hook non c'è.
- Headroom 0.46.0: l'aiuto non contiene l'opzione, che resta fuori.
- Mutator (light, funzioni toccate): sette sopravvissuti equivalenti, motivati in review.json.
  - c01477b89842: il nome trovato non è mai una stringa vuota.
  - 4576730f1f7e: nessun segnale vale 0.
  - f0f9a45ca73b: il percorso di Python è assoluto, mai vuoto.
  - 8bfa63e95424 ed e341731b3cfe: a quella riga l'opzione trovata precede `--`, quindi l'indice non è 0.
  - 8c4a7a5ff927 e f3cd5e643772: con testo vuoto o assente il risultato è la stessa stringa vuota.
- Gli altri sopravvissuti sono in funzioni non toccate di `caronte.cjs`.
- Lint: 0 nuovi. Restano tre problemi vecchi: 3321568a39caff00 (headroom-setup.cjs), fc9d36f457f23512 e 2d30fa62bd162e74 (tests/routing.test.cjs).

## Duplicazioni
Nessuna coppia toccata: il test usa `tempDir` e `put` di tests/helpers/formal-lab.cjs.

Dryer: 0 coppie toccate, 0 motivate, 177 non toccate, log b0b586ea404a

## Log di azioni e motivi
- `--no-rtk` al posto dell'alias `--no-context-tool`: copre anche la 0.21.8.
- `start` divisa perché non era caricabile nei test e superava il limite di complessità.
- Verify corretto una volta: T8 può saltare solo se Windows blocca l'eseguibile finto, come in routing.test.cjs.
- Tolta un'espressione ridondante segnalata dal mutator (`python ?? executable`).
- CI Windows: T8 contava anche la prova con cui il test controlla se l eseguibile finto è bloccato. Ora quella chiamata si toglie, le attese non cambiano.

## Limiti
- Un hook già scritto non viene tolto.
- `headroom wrap claude` lanciato senza Caronte non è protetto.
- Un avvio di Headroom in più, circa 0,3 s misurati su Linux.
- Suite completa locale non eseguita (scelta di manuel); la esegue la CI.
