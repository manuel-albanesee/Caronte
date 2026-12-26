# 02_aggancio - aggancio all'hook, documenti e hash precedenti

Run: `.icm/stop-correzioni/run.json`, base Git `553e31a`, branch `claude/project-thread-pmjyhj`.
Precondizione: ricevuta valida di `01_modulo`. `.claude/routing/attempts.cjs` e
`tests/attempts.test.cjs` sono input di questa fase e non cambiano. Se cambiano, la ricevuta di
01 decade e il gate di questa fase fallisce.

## Obiettivo
Chiamare `attempts.guard` dall'hook `validate-agent-brief.cjs` con le sole tre righe della sezione
«Aggancio» di [decisione.md](../input/decisione.md), provarne il comportamento con
`tests/attempts-hook.test.cjs` e documentare lo stop con i testi esatti della sezione «Testi».

## Scelte confermate
- Hook, tre righe e nient'altro:
  - `const attempts = require('../routing/attempts.cjs');` accanto agli altri require `../routing/`;
  - `'PREMESSA'` in coda all'elenco predefinito delle chiavi di `inputMetadata`
    (`..., 'RIMEDIO', 'PREMESSA']`);
  - `  if (write) attempts.guard(root, plan, meta.PREMESSA);` subito prima di
    `  if (write) authorize(root, constraints.REVIEW_ID, event);` in `validate`.
- Testi: i tre blocchi `text` di decisione.md, inseriti senza modifiche.
  - CONSEGNA.md: nuova sottosezione in coda a «Debito e rimedio», subito prima di
    `## Consegna isolata (opt-in)`.
  - CLAUDE.md: la riga in coda a `## Consegna`, subito prima della riga vuota che precede
    `## Catena ICM`.
  - CHANGELOG.md: nuova prima sezione, subito dopo `# Changelog` e la riga vuota.
- `previous-files.json`: accoda in `sidebarHashes` lo sha256 del contenuto a `553e31a` di
  `.claude/hooks/validate-agent-brief.cjs` e di `.claude/routing/CONSEGNA.md`, nient'altro.
- policy, delivery, icm, light-path, quality-receipt e autopilot restano invariati. ESCALATION
  non sblocca lo stop.

## Chi scrive cosa
- Worker implementazione-sonnet (Sonnet, effort medium), TDD: prima `tests/attempts-hook.test.cjs`,
  poi l'aggancio. Scrive anche `CLAUDE.md`, `CHANGELOG.md` e `previous-files.json` se il piano li
  accetta. Esegue solo i test mirati del piano.
- Orchestratore: baseline e piano (`delivery.cjs plan`). `.claude/routing/CONSEGNA.md` lo applica
  l'orchestratore, esattamente con il testo di decisione.md. Anche le tre righe dell'hook le applica
  l'orchestratore, esattamente come scritte, se `delivery.cjs` rifiuta
  `.claude/hooks/validate-agent-brief.cjs` come file di controllo. Poi esegue la review con
  `quality-receipt.cjs review .icm/stop-correzioni/02_aggancio --base 553e31a`, crapper e mutator
  sull'hook con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e test command
  `node --test tests/attempts-hook.test.cjs`, scrive l'handoff e lancia il check.

## File esatti
- `.claude/hooks/validate-agent-brief.cjs`: le tre righe.
- `tests/attempts-hook.test.cjs` (nuovo), con questi casi:
  - `inputMetadata` riconosce `PREMESSA` e ne rifiuta il duplicato;
  - con due correzioni fallite su disco, `validate` (o l'hook) nega la delega con il messaggio
    Blocco e non crea `active.json`;
  - con una PREMESSA valida la delega passa.

  Riusa la preparazione dei test di routing esistenti, ma senza modificare
  `tests/routing.test.cjs`. Le fixture stanno in directory temporanee e il test deve funzionare
  con una root che contiene symlink.
- `.claude/routing/CONSEGNA.md`, `CLAUDE.md`, `CHANGELOG.md`: i testi esatti.
  `tests/claude-md-corto.test.cjs` limita CLAUDE.md a 11500 byte; alla base è di 10978.
- `previous-files.json`: i due hash.
- Output di fase: `output/quality.json`, `output/review.json` e
  `output/stop-correzioni-001/handoff.md`, con il log di azioni e motivi e la riga `Dryer:`.
- Vietato toccare: `.claude/routing/attempts.cjs`, `delivery.cjs`, `icm.cjs`, `light-path.cjs`,
  `quality-receipt.cjs`, `autopilot.cjs`, `policy.cjs`, `.claude/settings.json`, `install.cjs` e i
  test esistenti.

## Criteri di accettazione
Il verify fallisce se una delle condizioni seguenti non vale:
1. I file vietati sono identici a `553e31a` e sotto `tests/` cambiano solo i due test nuovi.
2. L'sha256 di `attempts.cjs` coincide con quello nella ricevuta di `01_modulo`.
3. Nell'hook le tre righe compaiono una volta ciascuna, nelle posizioni indicate. Tolte le tre
   righe, il file è identico alla base.
4. CONSEGNA.md, CLAUDE.md e CHANGELOG.md sono uguali alla base più i blocchi di decisione.md,
   inseriti nelle posizioni indicate.
5. Gli hash in `previous-files.json` sono quelli calcolati da `553e31a` e il resto del file è
   identico alla base.
6. Passa `node --test` su:
   - `tests/attempts.test.cjs`
   - `tests/attempts-hook.test.cjs`
   - `tests/routing.test.cjs`
   - `tests/policy.test.cjs`
   - `tests/isolation-notice.test.cjs`
   - `tests/claude-md-corto.test.cjs`
   - `tests/regole-sviluppo.test.cjs`
7. Passa
   `node .claude/routing/quality-receipt.cjs check .icm/stop-correzioni/02_aggancio --tests tests/attempts-hook.test.cjs`.
   Il codice della fase è il solo hook. Usa solo il test nuovo, perché `tests/routing.test.cjs`
   fallisce nella copia di lavoro del mutator.

## Casi limite
Senza piano (`plan` null), `guard` non interviene e la decisione resta ad `authorize`. Senza Git,
`stateDir` restituisce null e `guard` non nega. Una `PREMESSA` ripetuta in INPUT viene rifiutata da
`inputMetadata`.

## Criterio di arresto
Fermati quando i test mirati passano, CRAP<10, i mutanti sulle righe toccate sono uccisi o
motivati e l'handoff è scritto. Restituisci BLOCCATO in questi casi:
- l'aggancio richiede più delle tre righe;
- un test esistente andrebbe cambiato;
- CLAUDE.md supererebbe 11500 byte.
