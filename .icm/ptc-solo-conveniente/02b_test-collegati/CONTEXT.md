# 02b_test-collegati - test collegati allineati a D1 e D2

Run: `.icm/ptc-solo-conveniente/run.json` (ptc-solo-conveniente-001), base Git `a5e3d1c`.
Precondizione: check di 02_server con ricevuta valida. Fonte: `input/decisione.md` (D1, D2, D6).
Comandi dalla root. Solo test, nessun codice di produzione: crapper e mutator non hanno soggetti
(nessun file di codice consegnato), quindi niente `quality.json` e `review.json` per questa fase.

## Obiettivo
Quattro test fuori dai contratti 01 e 02 descrivono ancora il comportamento vecchio e falliscono
per scelta voluta: riscriverli sul nuovo comportamento senza indebolirli.

## File esatti (sono anche i test mirati)
`tests/ptc-matrix.test.cjs`, `tests/ptc-v3-install.test.cjs`, `tests/ptc-mcp-install.test.cjs`.
Vietato toccare `.claude/`, `tools/`, gli altri test e le altre fasi.

## Criteri di accettazione
- c1 ptc-matrix T20 (riga ~354): con `coordinator-budget.cjs` il coordinatore ha `mcp__ptc__ptc_run`
  sempre negato con reason ptc_scope (testo D1, `/non usa mcp__ptc__ptc_run/`) a reads 0, 24 e 25;
  `ptc_validate` mai negato a 25 e a 1000, con reads invariato; il confine 24 passa / 25 negato
  resta provato con Bash `node tools/ptc-local/ptc-local.cjs piano.json`, che resta contato.
  Titolo aggiornato al nuovo comportamento.
- c2 ptc-v3-install «T20 coordinatore» (riga ~151): `coordinatorPre` lancia il testo D1 per ptc_run
  a 0, maxReads-1 e maxReads; ptc_validate non lancia a maxReads; il confine maxReads-1 ammesso /
  maxReads negato (`/letture/`) e provato con il comando Bash del CLI.
- c3 ptc-v3-install «T20 worker» (riga ~174), via `enforce-worker.cjs`: run e validate ammessi
  (null) a ricerca-haiku; negati a ecc-tdd-guide e a un agent sconosciuto (`plugin:x`) con il
  testo D2 `/riservato agli agent di sola lettura senza Bash/`; coordinatore senza agent_id null;
  strict nega entrambi a ricerca-haiku con `/Modalità isolata/`; `mcp__ptc__altro` negato.
- c4 ptc-mcp-install (riga ~154): le regole ptc stanno nella riga tools di esattamente 7 profili
  (Explore, ricerca-haiku, decisione-opus e i 4 reviewer ecc di `agentNames`, elenco esplicito) e
  mancano negli altri 8 (5 profili con Bash, catena-icm, architetto-icm, ricerca-web-haiku).
  Il test di `ptcDefaultHashes` e `agentNames` restano invariati.
- c5 Nessun test saltato, `todo` o indebolito: ogni asserzione tolta ha una sostituta almeno
  altrettanto forte sulla nuova regola (elencarle nell'handoff, vecchia -> nuova).
- c6 I tre file passano con `node --test`; fixture in directory temporanee, nessun file reale scritto.

## Chi scrive cosa
Worker implementazione-sonnet: i tre test. Orchestratore: diff, handoff
`02b_test-collegati/output/ptc-solo-conveniente-001/handoff.md` (log azioni e motivi, elenco c5,
motivo dell'esenzione da crapper e mutator) e check.

## Criterio di arresto
Stop quando c1-c6 sono veri e il verify passa. Se un test richiede di cambiare codice di
produzione per passare, fermarsi e riportare BLOCCATO con il test e l'asserzione.
