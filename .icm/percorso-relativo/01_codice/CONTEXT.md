# 01_codice - nota INPUT_FILES con percorso accettato e nota sulle classi diretta

Run: `.icm/percorso-relativo/run.json`, base Git `96ae9bf`. Precondizione: nessuna (prima fase).
I comandi si eseguono dalla root del progetto.

## Obiettivo
Implementare [decisione.md](../input/decisione.md) (D1-D4, codice indicato, A1-A4, T17a-d,
C1-C6) sui fatti di [fatti.md](../input/fatti.md). Il testo vincolante è decisione.md: qui solo
perimetro e controlli.

## Input
- Di lavoro: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md).
- Di riferimento (restano identici a `96ae9bf`): `.claude/routing/policy.cjs`,
  `.claude/routing/icm.cjs` (`filePath` è il giudice di D1) e i sette test
  `tests/{brief-reuse,attempts-hook,architect-profile,routing,isolation-notice,chain-profile,install-distribution}.test.cjs`.

## Differenza dal run nota-input-files
Qui alcune attese esistenti cambiano per scelta (A1-A4), quindi il vincolo «solo righe aggiunte»
su `tests/brief-errori.test.cjs` non vale. Lo sostituiscono i controlli sui titoli e sulle
asserzioni elencati sotto. Fuori da A1-A4 nessuna attesa cambia e nessuna asserzione si toglie
senza sostituto (C4).

## Chi scrive cosa
- Worker implementazione-sonnet, in TDD: prima A1-A4 e T17a-d, poi il codice.
- Orchestratore: piano e baseline, revisione del diff, crapper e mutator light sul solo
  `.claude/hooks/validate-agent-brief.cjs` con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`
  e `--test-command "node --test tests/brief-errori.test.cjs"`, ricevuta di qualità, check.
- Test mirati: `node --test tests/brief-errori.test.cjs tests/brief-reuse.test.cjs tests/attempts-hook.test.cjs tests/architect-profile.test.cjs tests/routing.test.cjs tests/isolation-notice.test.cjs tests/chain-profile.test.cjs tests/install-distribution.test.cjs`.
  Niente suite completa in locale.

## File esatti
- `.claude/hooks/validate-agent-brief.cjs`: le funzioni di decisione.md, esportando
  `relativeCandidate` e `suggestedPath`.
- `tests/brief-errori.test.cjs`: A1-A4 e T17a-d; titoli nella forma `test('<id> ...` della base.
- `previous-files.json`: in coda a `sidebarHashes[".claude/hooks/validate-agent-brief.cjs"]`
  l'impronta a `96ae9bf` (`f98ca30a3d36e074dff81339d2e4090deca603414d6c2c1a61bf659e8ba8030a`).
- `output/quality.json`, `output/review.json`, `output/percorso-relativo-001/handoff.md` con log di
  azioni e motivi e la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.

## Criteri di accettazione
Il verify (in `run.json`) fallisce se:
- i sette test, `policy.cjs`, `icm.cjs`, `.icm/brief-errori` o `.icm/nota-input-files` differiscono
  da `96ae9bf` o hanno file nuovi non tracciati;
- `validate`, `checkInputFiles` o `citedFile` (da `function <nome>(` alla prima riga `}`) differiscono;
- un titolo di test della base (T1-T16, T5b, T6b, T6c: prefisso fino al primo spazio) manca, non c'è
  un test `T17...`, il file non cita `relativeCandidate` e `suggestedPath`, le occorrenze di
  `assert.` scendono sotto la base, oppure compaiono `.skip(` o `.only(`;
- il modulo non esporta le due funzioni o
  `relativeCandidate('C:\\git\\test','C:\\git\\TEST\\prova.py',path.win32)` non dà `'prova.py'`;
- `sidebarHashes` non termina con l'impronta indicata o `previous-files.json` cambia altrove;
- l'handoff manca della riga `Dryer:`; i test mirati falliscono;
- `node .claude/routing/quality-receipt.cjs check .icm/percorso-relativo/01_codice --tests tests/brief-errori.test.cjs` fallisce.

## Criterio di arresto
Fermati con test mirati verdi, CRAP sotto 10, mutanti uccisi o motivati e handoff scritto.
BLOCCATO se servirebbe cambiare `validate`, `checkInputFiles`, `citedFile`, `policy.cjs`, `icm.cjs`,
un altro test o un'attesa fuori da A1-A4, oppure allentare un controllo.
