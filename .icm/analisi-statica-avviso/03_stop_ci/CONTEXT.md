# 03_stop_ci - stop dopo due fallimenti lint, lavoro CI e documentazione

Run `analisi-statica-avviso-001`, PR B2. Base: `../input/base.txt`. La decisione è `../input/decisione.md`, fase 3. Dipende da `02_avviso`. I percorsi del repository sono relativi alla root, da cui si eseguono i comandi.

## Obiettivo
Lo stop dopo due correzioni fallite (`attempts.cjs`) conta anche i fallimenti lint con la stessa chiave. La CI ha un lavoro `lint` su Linux e Windows. La documentazione descrive l'avviso e `/correggi-lint`. `previous-files.json` riconosce le versioni base dei file del kit cambiati.

## Input
- `../input/base.txt`, `../input/decisione.md` e l'handoff della fase 02 (`../02_avviso/output/analisi-statica-avviso-001/handoff.md`).
- In sola lettura: `tools/ub-quality/ub-quality.cjs` (scrive `lint-failed.json`), `.claude/routing/lint-receipt.cjs` (forma della lint completa), `.claude/routing/light-path.cjs`, `install.cjs`.
- Da modificare: `.claude/routing/attempts.cjs`, `.github/workflows/tests.yml`, `CHANGELOG.md`, `GUIDA.md`, `.claude/routing/CONSEGNA.md`, `docs/decisioni/analisi-statica-eslint-ruff-spotbugs.md`, `previous-files.json`, `tests/attempts.test.cjs`. `tests/attempts-hook.test.cjs` si può modificare se serve.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) scrive i file sopra, i test e l'handoff `output/analisi-statica-avviso-001/handoff.md`, con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta con `--tests tests/attempts.test.cjs`. Lancia crapper e mutator su `attempts.cjs` ed esegue `check`.

## attempts.cjs (formato verificato)
- La firma resta `guard(root, plan, premiseText, deps = {})`, esportata, con `deps.dir` come cartella dei piani. Ogni piano sta in `<dir>/<uuid>/` con `plan.json` e `review.json`. L'ordine è per mtime di `review.json`, con la finestra esistente.
- Per ogni piano precedente che condivide file di codice con il piano nuovo, leggi `<dir>/<uuid>/quality/output/lint-failed.json`. Il formato, scritto da ub-quality, è `{"version":1,"keys":["lint:<percorso>:<regola>"],"logSha256":"<64 hex>"}`. La stringa `lint-failed.json` deve comparire nel sorgente.
- Blocco (caso 37): se la stessa chiave compare in almeno due piani, `guard` lancia l'errore come per i test. Una sola occorrenza non blocca.
- Azzeramento (caso 38): la chiave si azzera solo con un piano successivo che ha in `<dir>/<uuid>/quality/output/quality.json` un campo `lint` completo e non ha la chiave in `lint-failed.json`. Completo vuol dire che contiene tutti i campi della forma di `lint-receipt.cjs`: `analyzer`, `tool`, `rulesSha256`, `command`, `exit`, `base`, `files`, `new`, `old`, `excepted`, `log`, `logSha256`. Puoi importare la forma da `./lint-receipt.cjs`, ma non modificare quel file. Una lint senza `files` non azzera.
- Il verify usa piani finti:
  - id `0000000<n>-0000-4000-8000-000000000000`;
  - `plan.json` `{id, files:["src/a.cjs","tests/a.test.cjs"], tests:[{runner:"node",file:"tests/a.test.cjs"}]}`;
  - `review.json` `{changed:["src/a.cjs"], checks:"fail"|"pass", diff:"present", testEvidence:[{runner:"node",file:"tests/a.test.cjs",outcome:"pass",exitCode:0}]}`, con mtime 1000, 2000, 3000 e 4000.
  
  Sequenza, con chiamata `guard(cwd, {id:<uuid 9>, ...}, undefined, {dir})` dopo ogni piano:
  1. piano 1 fail con la chiave: non blocca;
  2. piano 2 fail con la stessa chiave: blocca;
  3. piano 3 pass con lint incompleta: blocca ancora;
  4. piano 4 pass con lint completa e senza la chiave: non blocca.
  
  I test esistenti sui fallimenti dei test non cambiano comportamento.

## tests.yml
Aggiungi un lavoro di primo livello `  lint:` accanto a `test` e `formal`, che restano. Matrice `ubuntu-latest` e `windows-latest`. Passi: `node tools/static-analysis/lint-tools.cjs install`, poi `node tools/static-analysis/lint.cjs check --base <base della PR o del push> --json`. Le stringhe `lint-tools.cjs install`, `lint.cjs check`, `--base` e `--json` devono stare dentro il blocco del lavoro `lint`.

## Documentazione
- `.claude/routing/CONSEGNA.md`: aggiungi alla sezione «Stop dopo due correzioni fallite» che contano anche i fallimenti lint con la stessa chiave di `lint-failed.json` e quando la chiave si azzera.
- `GUIDA.md`, `CHANGELOG.md` e `docs/decisioni/analisi-statica-eslint-ruff-spotbugs.md`: descrivi l'avviso a inizio sessione e `/correggi-lint`, citandolo letteralmente come `correggi-lint`.

## previous-files.json
In `sidebarHashes`, per `tools/static-analysis/lint.cjs`, `.claude/settings.routing.example.json`, `.claude/routing/attempts.cjs` e `.claude/routing/CONSEGNA.md`, aggiungi all'array lo sha256 hex della versione del commit base: `git show <base>:<file>`, sui byte grezzi o con CRLF normalizzato a LF. Segui il formato e lo strumento già usati nel repository, senza togliere gli hash esistenti.

## Limiti
- Il verify rifiuta modifiche, rispetto alla base, a `install.cjs`, `auto-update.cjs`, `package.json`, `CLAUDE.md`, `.caronte/lint/eslint-baseline.json`, `.claude/routing/icm.cjs`, `delivery.cjs`, `quality-receipt.cjs`, `lint-receipt.cjs`, `.claude/hooks/delegation-context.cjs` e `tools/ub-quality/ub-quality.cjs`.
- Tutti i file elencati come da modificare devono risultare cambiati rispetto alla base, `tests/attempts.test.cjs` compreso.
- Nei due test il numero di `test(` e di righe con `assert.` non scende. Non toccare i file delle fasi 01 e 02.

## Criteri di accettazione
- Passa `node --test tests/attempts.test.cjs tests/attempts-hook.test.cjs`. La ricevuta di qualità è valida.

## Criterio di arresto
Fermati quando passano i controlli sopra, i test mirati sono verdi e l'handoff contiene la riga Dryer.
