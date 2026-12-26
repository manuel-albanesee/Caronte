# 01_codice - avviso non bloccante che invita ad attivare l'isolamento dei subagent

Run: `.icm/avviso-isolamento/run.json`, base Git `4b0dd22`. Precondizione: nessuna (prima fase).

## Obiettivo
Implementare D1-D10 di [decisione.md](../input/decisione.md): in modalità ECC completo, con
isolamento non attivo, la prima delega della sessione dal thread principale verso un agent che
non è un profilo del kit (né `Explore`) e senza riga `REVIEW_ID:` riceve solo un
`{"systemMessage": ...}`. Il deny e il resto del flusso non cambiano.

## Scelte confermate
- Hook: `.claude/hooks/validate-agent-brief.cjs`, in `main`, dopo `validate` riuscito e fuori
  dal `catch` che produce il deny (c9). Nessun `hookSpecificOutput` nell'uscita dell'avviso.
- `claimOnce(root, session, key)` in `.claude/routing/policy.cjs` (D7), chiave `isolationNoticeAt`.
- `noticeText`, `needsIsolationNotice`, `isolationNotice` esportate dall'hook con le firme di
  decisione.md. Testi esatti per linux, win32 e altri sistemi: quelli della sezione «Testo
  esatto». Su win32 non si consiglia `--backend mxc` (D11).
- Isolamento letto con `loadIsolation(root, env)` (`.claude/routing/isolation-guard.cjs`).

## Chi scrive cosa
Worker implementazione-sonnet (o ecc-tdd-guide), TDD: prima i test, poi il codice. L'orchestratore
prepara baseline e piano (`delivery.cjs plan`), esegue review, crapper e mutator in modalità
light (`NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`, test mirati della fase
come test command) e il check.

## File esatti
- `.claude/routing/policy.cjs`: solo `claimOnce` ed export.
- `.claude/hooks/validate-agent-brief.cjs`: tre funzioni, chiamata in `main`, export.
- `previous-files.json`: accoda in `sidebarHashes` l'sha256 del contenuto a `4b0dd22` dei due
  file sopra; nient'altro (D10).
- `tests/isolation-notice.test.cjs` (nuovo): casi 1-15. Fixture in directory temporanee, hook
  eseguito come in `fullEccHook` di `tests/routing.test.cjs`; isolamento attivo come in
  `tests/isolation-enforce.test.cjs`.
- Output di fase: `output/quality.json`, `output/review.json`,
  `output/avviso-isolamento-001/handoff.md` (con log azioni e motivi e riga `Dryer:`).
- Vietato toccare: `.claude/settings.json`, `.claude/settings.routing.example.json`,
  `install.cjs`, `tests/routing.test.cjs`, `tests/policy.test.cjs` (c4, c7).

## Criteri di accettazione
c1-c10 di decisione.md. Il verify controlla: file vietati identici alla base, hash in
`previous-files.json`, export presenti, inizio/fine e piattaforme di `noticeText`, poi
`node --test` su `tests/isolation-notice.test.cjs`, `tests/routing.test.cjs` e
`tests/policy.test.cjs` (stato diverso da 0: verify fallito), infine `quality-receipt.cjs check`
con il solo `tests/isolation-notice.test.cjs`, perché con i tre test il mutator si ferma prima
di mutare (`tests/routing.test.cjs` fallisce nella sua copia di lavoro).

## Casi limite
Stato assente (niente `session_id` o Git): nessun avviso e nessun deny. Eccezione interna:
`null`. Isolamento attivo con `error`: nessun avviso. Nome agent non conforme a
`/^[\w:.-]+$/`: `general-purpose`.

## Criterio di arresto
Fermati quando i test mirati passano, CRAP<10 sulle funzioni toccate, mutanti uccisi o motivati
come equivalenti e handoff scritto. Se un'asserzione esistente andrebbe cambiata, o la
visualizzazione del `systemMessage` richiede un'uscita diversa da D2, restituisci BLOCCATO.
