# 02_avviso - avviso a inizio sessione e /correggi-lint

Run `analisi-statica-avviso-001`, PR B2. Base: `../input/base.txt`. La decisione è `../input/decisione.md`, fase 2, «Testo dell'avviso» e «/correggi-lint». Dipende da `01_elenco`. I percorsi del repository sono relativi alla root, da cui si eseguono i comandi.

## Obiettivo
A inizio sessione, se c'è testo, un hook SessionStart passa a Claude l'avviso di `lint.cjs notice` con la richiesta di riferirlo all'utente. La skill `/correggi-lint` corregge l'elenco un gruppo alla volta.

## Input
- `../input/base.txt`, `../input/decisione.md` e l'handoff della fase 01 (`../01_elenco/output/analisi-statica-avviso-001/handoff.md`).
- In sola lettura: `tools/static-analysis/lint-backlog.cjs`, `tools/static-analysis/lint.cjs`, `.claude/hooks/sync-dependencies.cjs` (modello di hook), `install.cjs`, `.claude/skills/ub-mode/SKILL.md`, `.claude/skills/implementa/SKILL.md`, `tests/kit-static-analysis.test.cjs`.
- Da modificare: `.claude/settings.routing.example.json`.

## Chi scrive cosa
- Il worker (ecc-tdd-guide) scrive l'hook, la skill, l'esempio di settings, il test e l'handoff `output/analisi-statica-avviso-001/handoff.md`, con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta con `--tests tests/lint-notice.test.cjs`. Lancia crapper e mutator ed esegue `check`.

## File esatti
- `.claude/hooks/lint-notice.cjs` (nuovo, piccolo). Trova il progetto da `CLAUDE_PROJECT_DIR`; in sua assenza usa il campo `cwd` dell'evento JSON letto da stdin. Lancia `node <progetto>/tools/static-analysis/lint.cjs notice` con `timeout: 3000`, scritto letteralmente così perché il verify cerca `timeout: 3000`. Non fallisce mai: esce sempre 0.
  - Se c'è testo, stampa una sola riga JSON: `{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"<richiesta di riferire l'avviso all'utente> <testo di notice>"}}`. `additionalContext` contiene il testo di notice e qualcosa in più.
  - Se non c'è testo, manca `lint.cjs` o lo stdin non è JSON: stdout vuoto e uscita 0.
- `.claude/settings.routing.example.json`: aggiungi in coda a `hooks.SessionStart`, dopo la voce esistente che resta identica, una sola voce:
  ```json
  {"matcher":"^(startup|resume)$","hooks":[{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/lint-notice.cjs"],"timeout":5}]}
  ```
  Il resto del file resta uguale alla base: il verify lo confronta come JSON con la versione del commit base.
- `.claude/skills/correggi-lint/SKILL.md` (nuovo). Il frontmatter inizia con `---`, poi `name: correggi-lint` e subito dopo `description:`. Il testo descrive la procedura della decisione e contiene letteralmente: `lint.cjs groups --max 5`, `testsFor`, `lint.cjs prune`, `implementazione-sonnet` (alta e media), `implementazione-haiku` (bassa), `crapper`, `mutator`, `eslint-exceptions.json` (falso allarme, solo con l'ok dell'utente), `10 gruppi` (arresto) e il formato del commit `lint(<gravità>): <percorso> - <n> problemi (<regole>)`. Arresto: elenco vuoto, 10 gruppi, stop dell'utente, 3 gruppi saltati di fila. Un gruppo si salta dopo due correzioni fallite.
- Test: `tests/lint-notice.test.cjs` (nuovo).

## Installatore (verificato)
`install.cjs` copia per cartella `.claude/hooks/` e `.claude/skills/`. Unisce gli hook dell'esempio per nome di file: toglie le voci con lo stesso nome e accoda quelle nuove (righe 242-247). La nuova voce SessionStart arriva quindi anche nei progetti già installati senza modifiche. `install.cjs` è tra i file che il verify vieta di modificare: se un test dimostra il contrario, fermati e segnalalo come BLOCCATO nell'handoff.

## Controlli del verify
- I file `lint-notice.cjs` e `correggi-lint/SKILL.md` sono nuovi rispetto alla base.
- L'hook, lanciato in una cartella senza `lint.cjs` con stdin `{}`, esce 0 senza output. Con stdin `x` esce 0.
- Con `CLAUDE_PROJECT_DIR` pari alla root e una home vuota, l'uscita è il JSON sopra. Ripetuto con la stessa home, stdout vuoto.
- Senza `CLAUDE_PROJECT_DIR` e con stdin `{"hook_event_name":"SessionStart","source":"startup","cwd":"<root>"}`, l'uscita è di nuovo il JSON.
- La CLI `lint.cjs notice`, con una home vuota, deve produrre testo: l'elenco del repository non è vuoto.

## Limiti
- Il verify rifiuta modifiche, rispetto alla base, a `install.cjs`, `auto-update.cjs`, `package.json`, `CLAUDE.md`, `.caronte/lint/eslint-baseline.json`, `.claude/routing/icm.cjs`, `delivery.cjs`, `quality-receipt.cjs`, `lint-receipt.cjs`, `.claude/hooks/delegation-context.cjs` e `tools/ub-quality/ub-quality.cjs`.
- In `tests/lint-notice.test.cjs` non sono ammessi `skip`, `todo` od `only`. In `tests/kit-static-analysis.test.cjs` il numero di `test(` e di righe con `assert.` non scende.
- Non toccare i file della fase 01 (`lint-backlog.cjs`, `lint.cjs`) né quelli della fase 03.

## Criteri di accettazione
- Passa `node --test tests/lint-notice.test.cjs tests/kit-static-analysis.test.cjs`. La ricevuta di qualità è valida.

## Criterio di arresto
Fermati quando passano i controlli sopra, i test mirati sono verdi e l'handoff contiene la riga Dryer.
