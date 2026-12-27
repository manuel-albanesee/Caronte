# 05_integrazione: CI, documenti, skill, previous-files.json e percorso leggero per pytest

Fase della catena `qualita-python-001`. Dipende da 04_ricevuta. Fonte: `input/decisione.md` con `input/emendamenti.md` (E8 passo CI formale, E10 lavoro lint della CI).

## Obiettivo

Integrare nella CI e nella documentazione quanto prodotto da 01-04, e ammettere pytest e `.py` nel percorso leggero (`policy.cjs`, `policy.json`, `tests/policy.test.cjs`) con una ricevuta di qualità propria.

## Input

`input/base.txt`, `input/decisione.md`, `input/emendamenti.md`, gli handoff di 01_modelli, 02_runner, 03_ruff e 04_ricevuta, e i file elencati sotto.

## Chi scrive cosa

- Il worker scrive i file di questa fase e l'handoff `05_integrazione/output/qualita-python-001/handoff.md`, con la riga Dryer reale per `policy.cjs` (`Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`) e il log.
- L'orchestratore scrive quality.json, review.json e la ricevuta. Esegue crapper e mutator solo su `.claude/routing/policy.cjs`, con il test mirato `node --test tests/policy.test.cjs` e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`. I mutanti sopravvissuti si uccidono con test in `tests/policy.test.cjs` o si motivano come equivalenti nell'handoff.

## Perché le policy sono qui

Le modifiche a `policy.cjs`, `policy.json` e `tests/policy.test.cjs` erano output di 04_ricevuta e sono state spostate qui. In `policy.cjs` cambiano solo due costanti fuori dalle funzioni, quindi il mutator misura tutto il file (420 punti). Con i test mirati di 04 (oltre dieci minuti a giro) il mutator durerebbe ore; con il solo `tests/policy.test.cjs` (12 secondi) dura minuti e prova la stessa logica. I test mirati di 04 restano invariati, `tests/policy.test.cjs` compreso, perché la memoria delle misure di 04 vale solo con lo stesso comando.

- Le modifiche ai tre file sono già nel worktree. Sono anche input di 04_ricevuta: se qui vanno cambiati ancora, la ricevuta di 04 diventa obsoleta e serve un nuovo check di 04 prima del check di questa fase.
- `tests/routing.test.cjs` resta tra i test eseguiti dal verify e in FLOOR, ma non è un test mirato della ricevuta.

## File esatti

- Da modificare:
  - `.github/workflows/tests.yml`
  - `CHANGELOG.md`, `GUIDA.md`
  - `.claude/routing/CONSEGNA.md`
  - `.claude/skills/ub-mode/SKILL.md`, `.claude/skills/correggi-lint/SKILL.md`
  - `docs/decisioni/analisi-statica-eslint-ruff-spotbugs.md`
  - `docs/confronto-formale.md`
  - `previous-files.json`
  - `.claude/routing/policy.cjs`, `.claude/routing/policy.json` (pytest e `.py` nel percorso leggero)
  - `tests/policy.test.cjs` (test mirato della ricevuta)
- Solo da eseguire, input e FLOOR, perché leggono questi documenti o previous-files.json:
  - `tests/claude-md-corto.test.cjs`, `procedure-skill.test.cjs`, `kit-extra-assets.test.cjs`
  - `tests/routing.test.cjs`, `rtk-allow.test.cjs`, `regole-sviluppo.test.cjs`, `ptc-run-policy.test.cjs`
  - `tests/ptc-mcp-install.test.cjs`, `ptc-v3-install.test.cjs`, `autopilot-install.test.cjs`, `formal-baseline-routing.test.cjs`
- Questi test non sono cambiati rispetto alla base e quindi non sono output: quality-receipt rifiuta un output .cjs senza righe cambiate. Se uno si rompe per i documenti, restituisci BLOCCATO: prima l'architetto lo deve aggiungere agli output.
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
- `policy.json` `lightPath.qualityRunners` è node, vitest, jest e pytest; `qualityExt` contiene `.py`. I valori predefiniti in `policy.cjs` contengono `'pytest'` e `'.py'` sulla riga di `qualityRunners` e di `qualityExt`.
- `node --test` sui test elencati, su `tests/policy.test.cjs` e su `tests/kit-static-analysis.test.cjs` passa; per `tests/policy.test.cjs` test( e righe con assert. non scendono rispetto alla base.
- Esistono quality.json, review.json e l'handoff con la riga Dryer.
- `quality-receipt.cjs check .icm/qualita-python/05_integrazione --tests tests/policy.test.cjs` passa.

## Limiti

- Non toccare i file in KEEP del verify, tra cui `CLAUDE.md`, `install.cjs`, `package.json`, `.caronte/lint/eslint-baseline.json`, né il codice delle fasi 01-04.
- Se un test di `tests/policy.test.cjs` si rompe, adattalo senza ridurre test o assert.
- Se si rompe `tests/kit-static-analysis.test.cjs` (output di 03_ruff), restituisci BLOCCATO. Modificarlo qui renderebbe obsoleta la ricevuta di 03_ruff: se va adattato, lo decide l'orchestratore.
- Nessuno skip nuovo.

## Criteri di accettazione

1. La CI esegue la suite formale py-quality e installa ruff nel lavoro lint.
2. Documenti e skill descrivono pytest, Ruff, le baseline per analizzatore e lintPython in modo coerente con decisione ed emendamenti.
3. previous-files.json riconosce le versioni base dei file aggiornati.
4. Il percorso leggero ammette pytest e .py.
5. Handoff con riga Dryer e log; ricevuta valida con il test mirato `tests/policy.test.cjs`.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto.
