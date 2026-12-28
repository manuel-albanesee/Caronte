# 01_codice - Java da tools.java e root con le maiuscole su disco

Run: `.icm/verify-java-maiuscole/run.json`, base Git `f905118d`.
Nessuna precondizione: è l'unica fase. I comandi si eseguono dalla root.

## Obiettivo
Implementare D1-D4 di [decisione.md](../input/decisione.md) con i criteri C1-C6. Il testo
vincolante è decisione.md: questo contratto rimanda, non riassume.

## Input
- Di lavoro: [decisione.md](../input/decisione.md).
- Di riferimento, da non modificare: `tools/formal-tools/formal-tools.cjs` (forma di `check()`:
  `{ ok, tools: { java, jar, z3 }, errors }`). Se servono cambi lì, BLOCCATO.

## Scelte (riferimenti, non riassunti)
- D1 `formal-setup.cjs` (`planFormal`): Java da `tools.java` (C1).
- D2 `canonicalRoot` in `repository-setup.cjs`, esportata (C2, C3).
- D3 `canonicalRoot` solo in `install.cjs` e in `ecc-setup.cjs` per `entry.projectPath`;
  `registeredEcc` divisa in funzioni piccole senza cambiare comportamento (C4, C5).
  `auto-update.cjs`, `rollback.cjs`, `update-cli.cjs` tornano come in f905118d (C6).
- D4 test mirati nel file nuovo `tests/install-verify.test.cjs`; `tests/repository-setup.test.cjs`
  torna come in f905118d; in `tests/install-distribution.test.cjs` cambia solo il finto check di
  `F09 T19: TLA+ e Z3...` (C6).
- `CHANGELOG.md`: nuova prima sezione `## ...` che nomina Java e maiuscole, con i limiti.

I quattro file che tornano come in f905118d sono già identici a f905118d e non sono tra gli
output della fase (la ricevuta rifiuta output senza righe cambiate); il verify li confronta
con f905118d.

## Chi scrive cosa
- Worker: implementazione-sonnet (o ecc-tdd-guide), in TDD: prima `tests/install-verify.test.cjs`
  e il finto check di F09 T19, poi il codice.
- Orchestratore: piano, revisione del diff, crapper e mutator sui file di codice del piano
  con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e
  `--test-command "node --test tests/install-verify.test.cjs"`; poi il check.
- Test mirati: `node --test tests/install-verify.test.cjs tests/install-distribution.test.cjs`;
  solo il primo entra in ricevuta, mutator e `--tests`.

## Output
- I file elencati in `run.json` per questa fase (senza `auto-update.cjs`, `rollback.cjs`,
  `update-cli.cjs`, `tests/repository-setup.test.cjs`, identici a f905118d).
- `output/quality.json`, `output/review.json`.
- `output/verify-java-maiuscole-001/handoff.md`: log di azioni e motivi e la riga
  `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.

## Check
Il verify in `run.json` fallisce se:
- `repository-setup.cjs` non esporta `canonicalRoot`, o con un `real` finto non restituisce
  `native` per sole maiuscole diverse, `realpathSync` per un percorso diverso o se `native` lancia;
- `install.cjs` non usa `canonicalRoot` o contiene ancora `fs.realpathSync(target)` o
  `fs.realpathSync(source)`; `ecc-setup.cjs` non usa `canonicalRoot` o contiene ancora
  `fs.realpathSync(entry.projectPath)`;
- `git diff --quiet f905118d -- auto-update.cjs rollback.cjs update-cli.cjs tests/repository-setup.test.cjs`
  non esce con 0 (file diversi da f905118d o git non disponibile);
- `tests/install-verify.test.cjs` manca o non nomina `canonicalRoot`, `planFormal` e
  `installed_plugins.json`;
- la prima sezione di `CHANGELOG.md` non contiene «Java» e «maiuscole»;
- l'handoff manca o non ha la riga `Dryer:` nel formato richiesto;
- `node --test tests/install-verify.test.cjs tests/install-distribution.test.cjs` fallisce;
- `node .claude/routing/quality-receipt.cjs check .icm/verify-java-maiuscole/01_codice --tests tests/install-verify.test.cjs`
  non è valido per righe `RIFIUTO` diverse dal debito della funzione `install` di
  `install.cjs` (CRAP, mutanti sopravvissuti o siti non coperti in `defn/install`), C5.
