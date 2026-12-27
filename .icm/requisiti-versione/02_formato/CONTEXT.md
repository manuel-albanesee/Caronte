# 02_formato: formato, parser, digest, stato e CLI status

Fase della catena `requisiti-versione-001`. Dipende da 01_modello. Fonte: `input/decisione.md`, punti 1, 4, 5, 6 e 9.

## Obiettivo

Nuovo modulo `.claude/routing/requirements.cjs` che legge un requisito Markdown, calcola i digest dei criteri, rileva le incoerenze e stampa lo stato con righe e codici esatti. Il testo dell'accettazione non è firmato: il sistema rileva l'incoerenza, non la frode.

## Input

- `input/base.txt`, `input/decisione.md`, l'handoff di 01_modello, `formal/requirements/properties.json` e `tests/formal-requirements.test.cjs`.

## Chi scrive cosa

- Il worker lavora in TDD (ub-mode). Scrive i file di questa fase e l'handoff `02_formato/output/requisiti-versione-001/handoff.md`, con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive quality.json, review.json e la ricevuta; esegue crapper e mutator su `requirements.cjs` con i test mirati (RT) e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.

## File esatti

- Nuovi: `.claude/routing/requirements.cjs`, `tests/requirements.test.cjs`.
- Test mirati (RT): `tests/requirements.test.cjs` e `tests/requirements-plan.test.cjs`; anche `tests/formal-requirements.test.cjs` si esegue nel verify.
- `tests/requirements-plan.test.cjs` non è un output di 02: lo crea 03. `.claude/routing/requirements.cjs` è condiviso tra 02 e 03, e a modulo finito i soli test di 02 non coprono le funzioni aggiunte in 03: a modulo finito la ricevuta di 02 si rifà con i test di entrambe le fasi (`tests/requirements.test.cjs` e `tests/requirements-plan.test.cjs` nel `testCommand` e nel mutator). Finché `tests/requirements-plan.test.cjs` non esiste, il verify controlla la ricevuta con il solo `tests/requirements.test.cjs`; da quando esiste, lo richiede.
- FLOOR (input, mai output; si eseguono, e test( e righe con assert. non scendono rispetto alla base): `tests/routing.test.cjs`, `tests/delivery-check.test.cjs`, `tests/delivery-guards.test.cjs`, `tests/delivery-equivalence.test.cjs`, `tests/grant-state.test.cjs`, `tests/apply-binding.test.cjs`, `tests/isolated-delivery.test.cjs`, `tests/light-path.test.cjs`.
- Da non toccare (KEEP): `.claude/routing/telemetry.cjs`, `.claude/routing/policy.cjs`, `.claude/routing/icm.cjs`, `.claude/routing/quality-receipt.cjs`, `.claude/routing/light-path.cjs`, `.claude/routing/state.cjs`, `.claude/routing/criteria-proof.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`, `.claude/routing/delivery.cjs`, `.claude/routing/autopilot.cjs` (li modifica la fase 03).
- Righe skip, todo o only nuove rispetto alla base vietate (skip ammesso solo con motivo win32 o junction nella stessa riga).

## Formato

- File `docs/requisiti/<argomento-scelta>.md`. Front matter tra righe `---`, righe `chiave: valore` (`validTo` e `supersedes` possono essere vuoti): `id` (`req-<aaaammgg>-<nome>`), `type: Requirement`, `description`, `status` (`attivo`|`superato`), `revision` (intero positivo), `validFrom`, `validTo`, `supersedes`, `sourceRef`.
- Sotto `## Criteri` ogni criterio è una riga `^- ([A-Z]+-\d{2,})( \(ritirato\))?: (.{1,300})$`. Sotto `## Accettazioni` ogni riga è `^- ([A-Z]+-\d{2,}) r(\d+) ([0-9a-f]{12}) (\d{4}-\d{2}-\d{2}) review=([0-9a-f]{8})$`. Una riga `- ` di queste sezioni che non corrisponde dà `Errore: riga non valida in <file>: <riga>.`
- Digest = primi 12 hex di sha256(id + "\n" + testo normalizzato); normalizzazione: NFC, CRLF in LF, spazi compressi, trim. Conta il digest, non la revision; con più accettazioni dello stesso criterio vale l'ultima riga. Un ID tolto resta con `(ritirato)` e non si riusa.

## Firme e messaggi controllati dal verify

- `normalizeText(text)`; `criterionDigest(id, text)` (normalizza il testo).
- `parseRequirement(text, file)` dà `{meta, criteria:[{id, text, retired}], acceptances:[{id, revision, digest, date, review}], errors}`; `meta.revision` e `revision` sono numeri; `errors` è `[]` su un file valido; CRLF e LF danno gli stessi criteri.
- `checkRequirement(req)` dà le righe d'errore; `statusOf(req)` dà `[{id, state, line}]` in ordine di file.
- `main(argv, io)` restituisce il codice; da riga di comando `node .claude/routing/requirements.cjs status [file...]`, file relativi alla cartella corrente, che è la radice; senza file tutti i `.md` di `docs/requisiti` tranne `README.md`. Righe esatte (stdout o stderr):
  - `AC-01 accettato (r2)`; `AC-02 da rivalutare: testo cambiato dopo l'accettazione r1`; `AC-04 mai accettato`; `AC-03 ritirato`;
  - `Errore: AC-04 cambiato senza aumentare revision (accettato a r2, file a r2).` (testo cambiato alla stessa revision);
  - `Errore: accettazione di AC-09 senza criterio corrispondente.`; `Errore: ID ripetuto AC-01 in docs/requisiti/x.md.`
- Uscita 0 senza errori né criteri da rivalutare (`mai accettato` non è un errore), altrimenti 1; uso errato (comando sconosciuto) 2.
- Il verify prova `normalizeText` e `criterionDigest` contro sha256, il parse di un file con criterio ritirato e accettazione, CRLF contro LF, `statusOf` e la CLI su file valido, CRLF, da rivalutare, con i tre errori, con riga non valida (`- AC-1: corto`), senza file con un README non conforme, e un comando sconosciuto.

## Limiti e criteri di accettazione

- Niente `accept`, `planRequirement` né modifiche a `delivery.cjs` (fase 03). Nessuna scrittura nel file di requisito.
- Test esaustivo della tabella di `statusOf` (digest uguale o diverso, revision accettata uguale o minore, ritirato, mai accettato). Niente `tests/fixtures`: file in cartelle temporanee.
- Handoff con riga Dryer, ricevuta di qualità valida.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Non eseguire la suite completa né i check: li esegue l'orchestratore.
