# 02_documenti: decisione registrata e documenti su RIUSO

Fase della catena `riuso-delega-001`, dopo `01_codice`. Fonte: `input/decisione.md`, sezione «Documenti»; il comportamento descritto è quello del validatore consegnato in 01 (contratto `01_codice/CONTEXT.md`).

## Obiettivo

La decisione registrata e i documenti dicono che ogni delega di scrittura dichiara `RIUSO:` in INPUT, che il validatore controlla solo forma, file e simbolo, e che `nessuno: <motivo>` è sempre accettato.

## Input

- `input/base.txt`, `input/decisione.md`.
- `.claude/hooks/validate-agent-brief.cjs` (solo lettura, esito della 01: messaggi e suggerimento).
- `docs/decisioni/README.md` (formato e ciclo di vita delle decisioni), `tools/ptc-local/decision-search.cjs`.

## Chi scrive cosa

- Il worker scrive i documenti e l'handoff `02_documenti/output/riuso-delega-001/handoff.md` con il log di azioni e motivi.
- Fase esente da crapper, mutator e ricevuta propria: solo documentazione e configurazione senza logica. Il verify ricontrolla la ricevuta di qualità della 01.

## File esatti

- Nuovo: `docs/decisioni/riuso-scelta-scritta-nella-delega.md`, frontmatter come il README (id nuovo, `status: attiva`, `supersedes: dec-20261226-riuso-suggerimento`). Decisione: ogni delega di scrittura dichiara RIUSO; il validatore controlla solo forma, file e simbolo; non valuta la scelta; `nessuno: <motivo>` è sempre accettato. Conseguenza: se diventa un rito vuoto si passa all'avviso con una nuova decisione. L'utente si cita «manuel» in minuscolo o «l'utente».
- Da modificare (tutti devono cambiare rispetto alla base):
  - `docs/decisioni/riuso-suggerimento-mai-vincolo.md`: `status: superata`, `validTo: AAAA-MM-GG`, id invariato, come dice il README.
  - `.claude/routing/CONSEGNA.md`, sezione «Metadati del brief»: RIUSO, forma, chi è esente, `RIUSO: nessuno: nessuna funzione nuova` per correzioni meccaniche, test e documenti.
  - `CLAUDE.md`: RIUSO nell'elenco dei metadati del brief.
  - `GUIDA.md`: una riga su RIUSO.
  - `CHANGELOG.md`: voce su RIUSO.
  - `previous-files.json`: aggiornato per i file del kit cambiati, JSON valido.
  - `docs/confronto-formale.md`: voce «Scelta di riuso nella delega: controllo sintattico senza stato né concorrenza. Bastano i test di esempio; un modello formale non aggiunge garanzie.»
  - `.claude/skills/procedure/references/feature.md`: la ricerca già citata porta a RIUSO.
- TESTS e FLOOR: `tests/decision-search.test.cjs`, `tests/kit-extra-assets.test.cjs`.
- Da non toccare (KEEP): `.claude/routing/delivery.cjs`, `.claude/routing/policy.cjs`, `.claude/routing/telemetry.cjs`, `.claude/routing/icm.cjs`, `tools/ptc-local/reuse-search.cjs`, `package.json`. Non si toccano neppure `.claude/hooks/validate-agent-brief.cjs` e `tests/brief-reuse.test.cjs`, già consegnati in 01: una modifica rende obsoleta la ricevuta della 01 che il verify ricontrolla.

Nota: «modelli di brief nelle skill se elencano i metadati» resta fuori da questa fase; se il worker ne trova uno lo segnala nell'handoff come lavoro successivo, senza modificarlo.

## Il verify controlla

File presenti, nuovo e modificati, KEEP, FLOOR, niente skip/todo/only nei TESTS, `node --test` dei TESTS; frontmatter delle due decisioni (`superata` con `validTo`, `supersedes` uguale all'id vecchio, nuova `attiva`); RIUSO citato in CONSEGNA, CLAUDE, GUIDA, CHANGELOG e feature.md; la voce del confronto formale; `previous-files.json` JSON valido; nessun «Manuel» nella nuova decisione; `node tools/ptc-local/decision-search.cjs --check` esce con 0; infine `quality-receipt.cjs check .icm/riuso-delega/01_codice --tests tests/brief-reuse.test.cjs tests/attempts-hook.test.cjs tests/isolation-notice.test.cjs`.

## Limiti

- Nessun file di codice. Nessuna nuova regola oltre a quelle della decisione.

## Criteri di accettazione

1. La nuova decisione supera la vecchia nel formato del README e `decision-search.cjs --check` passa.
2. I documenti elencati descrivono RIUSO in modo coerente con i messaggi della 01.
3. La ricevuta di qualità della 01 resta valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Non eseguire la suite completa né i check.
