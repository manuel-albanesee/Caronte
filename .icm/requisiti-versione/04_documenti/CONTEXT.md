# 04_documenti: documenti, esempio vero, CI e decisione

Fase della catena `requisiti-versione-001`. Dipende da 03_piano-accettazione. Fonte: `input/decisione.md`, punti 1-8 e 10. Solo documentazione e configurazione senza logica: niente crapper né mutator; il verify ricontrolla la ricevuta di 03.

## Obiettivo

Documentare il formato dei requisiti e i comandi `status` e `accept`, aggiungere un requisito vero che passa `status`, la suite formale in CI e la decisione registrata.

## Input

- `input/base.txt`, `input/decisione.md`, l'handoff di 03, `.claude/routing/requirements.cjs`, `formal/suites/requirements.json`.
- Convenzioni delle decisioni: `docs/decisioni/README.md`; fonte del requisito d'esempio: `docs/decisioni/criteri-legati-a-test-rosso-prima-verde-dopo.md`; i documenti esistenti tra gli output.

## Chi scrive cosa

- Il worker scrive i file di questa fase e l'handoff `04_documenti/output/requisiti-versione-001/handoff.md` con il log di azioni e motivi. Nessun file di codice.

## File esatti

- Da modificare o creare: `.claude/routing/CONSEGNA.md`, `GUIDA.md`, `CHANGELOG.md`, `docs/requisiti/README.md`, `docs/requisiti/criteri-legati-ai-test.md`, `docs/decisioni/requisiti-versione-file-markdown-digest.md`, `.github/workflows/tests.yml`, `docs/confronto-formale.md`, `previous-files.json`, `.claude/skills/sviluppo-icm/SKILL.md`.
- `previous-files.json` resta JSON valido (oggetto) e si aggiorna secondo la convenzione dei gruppi di hash precedenti descritta in `CHANGELOG.md`; `.claude/skills/sviluppo-icm/SKILL.md` cita RIUSO nelle deleghe di scrittura. Entrambi devono risultare modificati rispetto alla base, come ogni output.
- Test eseguiti dal verify: `tests/requirements-plan.test.cjs`, `tests/requirements.test.cjs`, `tests/autopilot.test.cjs`, `tests/formal-requirements.test.cjs`.
- Da non toccare (KEEP): `.claude/routing/telemetry.cjs`, `.claude/routing/policy.cjs`, `.claude/routing/icm.cjs`, `.claude/routing/quality-receipt.cjs`, `.claude/routing/light-path.cjs`, `.claude/routing/state.cjs`, `.claude/routing/criteria-proof.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`; nemmeno `requirements.cjs`, `delivery.cjs` e `autopilot.cjs`.

## Formati controllati dal verify

- File `docs/requisiti/<argomento-scelta>.md`. Front matter tra righe `---`, righe `chiave: valore` (`validTo` e `supersedes` possono essere vuoti): `id` (`req-<aaaammgg>-<nome>`), `type: Requirement`, `description`, `status` (`attivo`|`superato`), `revision` (intero positivo), `validFrom`, `validTo`, `supersedes`, `sourceRef`.
- Sotto `## Criteri` ogni criterio è una riga `^- ([A-Z]+-\d{2,})( \(ritirato\))?: (.{1,300})$`. Sotto `## Accettazioni` ogni riga è `^- ([A-Z]+-\d{2,}) r(\d+) ([0-9a-f]{12}) (\d{4}-\d{2}-\d{2}) review=([0-9a-f]{8})$`. Una riga `- ` di queste sezioni che non corrisponde dà `Errore: riga non valida in <file>: <riga>.`
- Digest = primi 12 hex di sha256(id + "\n" + testo normalizzato); normalizzazione: NFC, CRLF in LF, spazi compressi, trim. Conta il digest, non la revision; con più accettazioni dello stesso criterio vale l'ultima riga. Un ID tolto resta con `(ritirato)` e non si riusa.
- `docs/requisiti/criteri-legati-ai-test.md`: requisito vero della funzione dei criteri legati ai test, `type: Requirement`, id `req-<aaaammgg>-<nome>`, almeno due criteri attivi, nessun errore; `node .claude/routing/requirements.cjs status` con quel file e senza file esce con 0 (`mai accettato` è ammesso).
- `docs/requisiti/README.md`: formato, `## Criteri`, `## Accettazioni`, `(ritirato)`, `requirements.cjs accept` e `requirements.cjs status`.
- `CONSEGNA.md`: campo `requirement` del piano, `requirementRef`, `requirements.cjs accept` e i messaggi. `GUIDA.md`: `docs/requisiti` e `requirements.cjs status`. `CHANGELOG.md`: voce che cita `docs/requisiti`.
- `tests.yml`: `node formal/gate.cjs --suite formal/suites/requirements.json` e i nuovi test. `docs/confronto-formale.md`: il modello `RequirementAcceptance`.
- `.claude/skills/sviluppo-icm/SKILL.md` contiene `RIUSO`; `previous-files.json` è JSON valido.
- `docs/decisioni/requisiti-versione-file-markdown-digest.md` secondo `docs/decisioni/README.md`: `type: Decision`, `status: attiva`, `sourceRef` verso `.icm/requisiti-versione/input/decisione.md`.

## Limiti e criteri di accettazione

- Fuori scope (punto 10): factory, estrazione, firme, database, scheduler, campi strutturati, citazione obbligatoria, scadenza al cambio del test, scrittura diretta, interruttori.
- Test verdi, ricevuta di qualità di 03 ancora valida, handoff scritto.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Non eseguire la suite completa né i check: li esegue l'orchestratore.
