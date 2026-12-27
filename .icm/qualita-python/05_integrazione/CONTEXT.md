# 05_integrazione: CI, documenti, skill e previous-files.json

Fase della catena `qualita-python-001`. Dipende da 04_ricevuta. Fonte: `input/decisione.md` con `input/emendamenti.md` (E8 passo CI formale, E10 lavoro lint della CI).

## Obiettivo

Integrare nella CI e nella documentazione quanto prodotto da 01-04.

## Input

`input/base.txt`, `input/decisione.md`, `input/emendamenti.md`, gli handoff di 01_modelli, 02_runner, 03_ruff e 04_ricevuta, e i file elencati sotto.

## Chi scrive cosa

- Il worker scrive i file di questa fase e l'handoff `05_integrazione/output/qualita-python-001/handoff.md`, con la riga Dryer (anche a zero) e il log.
- Questa fase non ha quality-receipt, quality.json né review.json. Motivo: nessun file di codice, solo CI, documenti, skill e previous-files.json. Crapper e mutator non si applicano; il verify non richiede la ricevuta.

## File esatti

- Da modificare:
  - `.github/workflows/tests.yml`
  - `CHANGELOG.md`, `GUIDA.md`
  - `.claude/routing/CONSEGNA.md`
  - `.claude/skills/ub-mode/SKILL.md`, `.claude/skills/correggi-lint/SKILL.md`
  - `docs/decisioni/analisi-statica-eslint-ruff-spotbugs.md`
  - `docs/confronto-formale.md`
  - `previous-files.json`
- Adattabili se si rompono (FLOOR), perché leggono questi documenti o previous-files.json:
  - `tests/claude-md-corto.test.cjs`, `procedure-skill.test.cjs`, `kit-extra-assets.test.cjs`
  - `tests/routing.test.cjs`, `rtk-allow.test.cjs`, `regole-sviluppo.test.cjs`, `ptc-run-policy.test.cjs`
  - `tests/ptc-mcp-install.test.cjs`, `ptc-v3-install.test.cjs`, `autopilot-install.test.cjs`, `formal-baseline-routing.test.cjs`
- Il verify esegue anche `tests/kit-static-analysis.test.cjs`, che è di 03_ruff.
- `install.cjs` non cambia: i .txt di `tools/static-analysis/` sono già distribuiti.

## Firme e formati controllati dal verify

- `tests.yml` contiene:
  - `formal/gate.cjs --suite formal/suites/py-quality.json`, con il passo ts-quality ancora presente;
  - `lint-tools.cjs install`;
  - un riferimento a ruff nel lavoro lint.
- Il lavoro test non installa nulla (E10).
- `GUIDA.md`, `CHANGELOG.md`, `CONSEGNA.md` e `ub-mode/SKILL.md` documentano pytest. `correggi-lint/SKILL.md` documenta ruff.
- La decisione in `docs/decisioni/` nomina `ruff-baseline.json` e `lintPython`. `docs/confronto-formale.md` nomina `py-quality`.
- `previous-files.json` `sidebarHashes` contiene, per `.claude/routing/CONSEGNA.md` e `.claude/skills/ub-mode/SKILL.md`, l'hash sha256 della versione base (LF o originale), così l'aggiornamento riconosce la versione precedente.
- `node --test` sui test adattabili e su `tests/kit-static-analysis.test.cjs` passa.

## Limiti

- Non toccare i file in KEEP del verify, tra cui `CLAUDE.md`, `install.cjs`, `package.json`, `.caronte/lint/eslint-baseline.json`, né il codice delle fasi 01-04.
- Se un test adattabile si rompe per i documenti, adattalo senza ridurre test o assert.
- Se si rompe `tests/kit-static-analysis.test.cjs` (output di 03_ruff), restituisci BLOCCATO. Modificarlo qui renderebbe obsoleta la ricevuta di 03_ruff: se va adattato, lo decide l'orchestratore.
- Nessuno skip nuovo.

## Criteri di accettazione

1. La CI esegue la suite formale py-quality e installa ruff nel lavoro lint.
2. Documenti e skill descrivono pytest, Ruff, le baseline per analizzatore e lintPython in modo coerente con decisione ed emendamenti.
3. previous-files.json riconosce le versioni base dei file aggiornati.
4. Handoff con riga Dryer e log.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto.
