# 03_misura - pertinenza sul repository reale (F3)

Run `ricerca-riuso-001`. Base: c785fa4, o il commit che registra la catena. Precondizione: 02_ricerca valida. Disegno in `.icm/ricerca-riuso/input/decisione.md`: leggi il punto 6 (richieste T1-T12, ruoli taratura e da parte, negative N1-N4, soglie), il punto 4 (le sole costanti ritarabili), il punto 7 (Q1-Q4) e il punto 9 (F3). Leggi anche l'handoff di 02. Budget: 12 turni.

## Obiettivo

Scrivere `tests/reuse-search-relevance.test.cjs` (Q1-Q4) sul repository reale e, se serve, ritarare le costanti di `tools/ptc-local/reuse-search.cjs`, così da superare le soglie del punto 6.

## Scelte confermate

- Il test contiene i testi delle 12 richieste e delle 4 negative copiati alla lettera dal punto 6; il verify li confronta. Non contiene asserzioni su posizioni esatte o su conteggi totali.
- Soglie del punto 6:
  - almeno 10 richieste su 12 con una funzione attesa nei primi 5;
  - almeno 3 su 4 tra le richieste da parte (T3, T8, T10, T11);
  - ogni negativa vuota, con uscita 1;
  - il primo posto in almeno 6 su 12 si riporta ma non blocca.
- Una richiesta è non valutabile se `declarationsOf` non trova nessuna delle funzioni attese. Con meno di 8 richieste valutabili il test fallisce; nessuna richiesta viene saltata in silenzio.
- Q3: `scanned.files >= 100` e `truncated === false`. Q4: ogni testo entro 2048 byte.
- Taratura: si cambiano solo i pesi, il fattore 1.95 e il glossario del punto 4, guardando soltanto le richieste di taratura. Le richieste da parte si eseguono una sola volta, dopo la taratura. Se falliscono, non aggiungi le loro parole al glossario: ti fermi e restituisci BLOCCATO (ritorno alla decisione).

## Chi scrive cosa

- Il worker (implementazione-sonnet) scrive `tests/reuse-search-relevance.test.cjs` e, solo per le costanti del punto 4, `tools/ptc-local/reuse-search.cjs`.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta. Se reuse-search.cjs cambia, 02_ricerca diventa non valida: l'orchestratore riesegue il check di 02 e poi quello di 03.
- Il worker restituisce il testo dell'handoff, `output/ricerca-riuso-001/handoff.md`, che contiene:
  - una tabella con una riga per T1-T12 e N1-N4 e le colonne richiesta, posizione, punteggio e soglia;
  - le costanti cambiate, con il motivo;
  - il tempo del test, atteso sotto 3 secondi;
  - il log Keep a Log;
  - la riga Dryer. Anche senza modifiche al codice, la riga Dryer è quella prodotta da quality-receipt.
- Vietati, punto 1 «Non toccati»: delivery.cjs, light-path.cjs, quality-receipt.cjs, validate-agent-brief.cjs, install.cjs, ptc-local.cjs, js-deps.cjs, CLAUDE.md, refactoring.md e bug-fix.md. Restano invariati anche js-symbols.cjs e i test di 01 e 02.

## File esatti

- Nuovo: `tests/reuse-search-relevance.test.cjs`. Eventualmente modificato: `tools/ptc-local/reuse-search.cjs`, solo nelle costanti.
- Test mirati: `node --test tests/reuse-search-relevance.test.cjs tests/reuse-search.test.cjs`. La ricevuta di qualità usa `--tests tests/reuse-search.test.cjs`.

## Criteri di accettazione

1. Q1-Q4 passano e i test di 01 e 02 restano verdi.
2. Se cambiano le costanti: CRAP < 10 e mutator light con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" mutator --test-command "node --test tests/reuse-search.test.cjs" tools/ptc-local/reuse-search.cjs`.
3. Il verify controlla:
   - i testi letterali di T1-T12 e N1-N4 nel test;
   - la tabella dell'handoff, con le righe T1-T12 e N1-N4 e le parole soglia, punteggio e posizione;
   - i tre file di test;
   - la ricevuta di qualità.

## Casi limite

- Se un test usa percorsi temporanei e li confronta con percorsi reali, usa `fs.realpathSync.native`: su Windows la cartella temporanea può avere un nome corto.
- La radice del repository si ricava da `__dirname`, non dalla cartella corrente.

## Criterio di arresto

Ti fermi quando le soglie del punto 6 sono raggiunte. Se le richieste da parte falliscono, o le valutabili sono meno di 8, restituisci BLOCCATO con la tabella e non ritari ancora.
