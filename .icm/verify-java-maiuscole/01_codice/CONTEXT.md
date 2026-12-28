# 01_codice - Java da tools.java e root con le maiuscole su disco

Run: `.icm/verify-java-maiuscole/run.json`, base Git `f905118d`.
Nessuna precondizione: è l'unica fase. I comandi si eseguono dalla root.

## Obiettivo
Implementare D1-D3 di [decisione.md](../input/decisione.md) con i criteri C1-C5. Il testo
vincolante è decisione.md: questo contratto rimanda, non riassume.

## Input
- Di lavoro: [decisione.md](../input/decisione.md).
- Di riferimento, da non modificare: `tools/formal-tools/formal-tools.cjs` (forma di `check()`:
  `{ ok, tools: { java, jar, z3 }, errors }`). Se servono cambi lì, BLOCCATO.

## Scelte (riferimenti, non riassunti)
- D1 `formal-setup.cjs` (`planFormal`): Java da `tools.java`; il finto check di
  `F09 T19: TLA+ e Z3...` in `tests/install-distribution.test.cjs` prende la forma vera (C1).
- D2 `canonicalRoot(target, real = fs.realpathSync)` in `repository-setup.cjs`, esportata,
  con test in `tests/repository-setup.test.cjs` sui tre casi: sole maiuscole diverse, percorso
  diverso (unità mappata e UNC), `native` che lancia (C2, C3).
- D3 i punti d'uso e le esclusioni elencati in decisione.md; il confronto con la cartella del
  kit usa `canonicalRoot` su entrambi i lati (C4). Le righe escluse restano come sono.
- `CHANGELOG.md`: nuova prima sezione `## ...` che nomina Java e maiuscole, con i limiti.

## Chi scrive cosa
- Worker: implementazione-sonnet (o ecc-tdd-guide), in TDD: prima i test di D2 e il finto
  check di D1, poi il codice.
- Orchestratore: piano, revisione del diff, crapper e mutator sui file di codice del piano
  con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e
  `--test-command "node --test tests/repository-setup.test.cjs tests/install-distribution.test.cjs"`;
  poi il check.
- Test mirati:
  `node --test tests/repository-setup.test.cjs tests/install-distribution.test.cjs`.

## Output
- I file elencati in `run.json` per questa fase.
- `output/quality.json`, `output/review.json`.
- `output/verify-java-maiuscole-001/handoff.md`: log di azioni e motivi e la riga
  `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.

## Check
Il verify in `run.json` fallisce se:
- `repository-setup.cjs` non esporta `canonicalRoot`, o con un `real` finto non restituisce
  `native` per sole maiuscole diverse, `realpathSync` per un percorso diverso o se `native` lancia;
- `install.cjs`, `auto-update.cjs`, `ecc-setup.cjs`, `rollback.cjs`, `update-cli.cjs` non
  usano `canonicalRoot` o contengono ancora le chiamate `fs.realpathSync(...)` sostituite da D3;
- la prima sezione di `CHANGELOG.md` non contiene «Java» e «maiuscole»;
- l'handoff manca o non ha la riga `Dryer:` nel formato richiesto;
- i test mirati falliscono;
- `node .claude/routing/quality-receipt.cjs check .icm/verify-java-maiuscole/01_codice --tests tests/repository-setup.test.cjs tests/install-distribution.test.cjs`
  non è valido per righe `RIFIUTO` diverse dal debito della funzione `install` di
  `install.cjs` (CRAP, mutanti sopravvissuti o siti non coperti in `defn/install`), C5.
