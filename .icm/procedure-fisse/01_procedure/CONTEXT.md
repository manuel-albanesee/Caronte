# 01_procedure: skill procedure, test e rimandi

Run: `.icm/procedure-fisse/run.json` (runId `procedure-fisse-001`), fase `01_procedure`.
Profilo `implementazione-sonnet`, classe `sviluppo`. Comandi dalla root del repository:
`node .claude/routing/icm.cjs gate .icm/procedure-fisse/run.json 01_procedure` prima della fase,
`node .claude/routing/icm.cjs check .icm/procedure-fisse/run.json 01_procedure` dopo gli output (solo orchestratore).

## Obiettivo

Aggiungere la skill `procedure` (SKILL.md e i riferimenti bug-fix, feature, refactoring) e il test
`tests/procedure-skill.test.cjs`, copiando byte per byte i testi già decisi; far rimandare `/implementa`
alla procedura con la frase decisa; aggiungere in testa al CHANGELOG la sezione «Procedure fisse»;
aggiungere a `previous-files.json` lo sha256 della versione base di `implementa/SKILL.md`.

Precondizione: la fase parte dopo la chiusura del run `.icm/stop-correzioni`, che aggiunge a
`.claude/routing/CONSEGNA.md` la sezione «### Stop dopo due correzioni fallite» e una sezione al CHANGELOG.
Prima di quella chiusura il test procedure-skill fallisce per l'intestazione mancante: è atteso e non
si corregge in questa fase.

## Input

Lavoro (testi decisi, da copiare senza modifiche):
- `../input/SKILL.md`
- `../input/references/bug-fix.md`
- `../input/references/feature.md`
- `../input/references/refactoring.md`
- `../input/procedure-skill.test.cjs`
- `../input/modifiche.md` (due blocchi ```text: frase per implementa e sezione del CHANGELOG)
- `../input/base-implementa.md` (copia di `.claude/skills/implementa/SKILL.md` prima della modifica)

Riferimento (letti dal test, non si modificano):
- `../../../.claude/routing/CONSEGNA.md`
- `../../../.claude/skills/ub-mode/SKILL.md`
- `../../../.claude/routing/skill-suggest.cjs`
- `../../../tests/helpers/fsr-index.cjs`
- `../../../tests/skill-suggest.test.cjs`, `../../../tests/routing.test.cjs`,
  `../../../tests/kit-extra-assets.test.cjs`, `../../../tests/claude-md-corto.test.cjs`

File modificati come output (stato attuale da leggere prima di scrivere):
- `../../../.claude/skills/implementa/SKILL.md`
- `../../../CHANGELOG.md`
- `../../../previous-files.json`

Fuori perimetro: qualsiasi altro file, in particolare CONSEGNA.md, CLAUDE.md, ub-mode, i test esistenti,
gli helper dei test, `.claude/routing/*.cjs`, le cartelle `.state-*` e gli output di altri run.

## Processo

Ruoli: il worker (implementazione-sonnet) esegue i passi 1-5; l'orchestratore rilegge il diff, scrive
l'handoff ed esegue `icm.cjs check`.

1. Copia con `cp` (nessuna riscrittura a mano) da `.icm/procedure-fisse/input/`:
   `SKILL.md` e `references/{bug-fix,feature,refactoring}.md` in `.claude/skills/procedure/` con la
   stessa struttura, e `procedure-skill.test.cjs` in `tests/procedure-skill.test.cjs`. La cartella
   `.claude/skills/procedure/` contiene solo questi quattro file.
2. In `.claude/skills/implementa/SKILL.md` aggiungi in coda al secondo paragrafo, dopo
   `Soltanto l’orchestratore può eseguire la suite intera e può farlo dopo questa verifica.`, uno spazio
   e la frase del primo blocco di `modifiche.md`, sulla stessa riga. Nient'altro cambia nel file.
3. In `CHANGELOG.md` inserisci il secondo blocco di `modifiche.md` subito dopo `# Changelog` e la riga
   vuota, prima della sezione oggi in testa; il blocco termina con una riga vuota.
4. In `previous-files.json` aggiungi in coda a `sidebarHashes[".claude/skills/implementa/SKILL.md"]` lo
   sha256 dei byte di `input/base-implementa.md`
   (`node -e "console.log(require('crypto').createHash('sha256').update(require('fs').readFileSync('.icm/procedure-fisse/input/base-implementa.md')).digest('hex'))"`).
   Mantieni il formato JSON con indentazione di 2 spazi e a capo finale.
5. Test mirati del worker, solo questi:
   `node --test tests/procedure-skill.test.cjs tests/skill-suggest.test.cjs tests/routing.test.cjs tests/kit-extra-assets.test.cjs tests/claude-md-corto.test.cjs`
6. Se un test fallisce non modificare i testi decisi né i test esistenti: fermati con `BLOCCATO`,
   riportando il test e il messaggio. In particolare l'assenza di «### Stop dopo due correzioni fallite»
   in CONSEGNA.md indica che stop-correzioni non è chiuso.
7. Qualità: esenzione motivata da crapper, dryer e mutator. Gli output non contengono file di codice
   da consegnare scritti dal worker: sono documentazione Markdown, una lista di hash in JSON senza
   logica e un file di test già deciso e copiato byte per byte. Nessuna quality-receipt per la fase.
   L'handoff riporta l'esenzione e il log delle azioni (Keep a Log).

## Output

- `.claude/skills/procedure/SKILL.md`
- `.claude/skills/procedure/references/bug-fix.md`
- `.claude/skills/procedure/references/feature.md`
- `.claude/skills/procedure/references/refactoring.md`
- `tests/procedure-skill.test.cjs`
- `.claude/skills/implementa/SKILL.md`
- `CHANGELOG.md`
- `previous-files.json`
- `.icm/procedure-fisse/01_procedure/output/procedure-fisse-001/handoff.md` (scritto dall'orchestratore)

## Criteri di accettazione

- C1: i quattro file della skill e il test coincidono con le copie in `input/` (a meno di CRLF); la
  cartella della skill non contiene altri file.
- C2: `implementa/SKILL.md` è uguale a `input/base-implementa.md` con la sola frase decisa aggiunta
  dopo uno spazio in coda al secondo paragrafo.
- C3: la prima sezione di `CHANGELOG.md` dopo `# Changelog` è esattamente il secondo blocco di
  `modifiche.md`, seguita dalla sezione successiva; «## Procedure fisse» compare una sola volta.
- C4: `sidebarHashes[".claude/skills/implementa/SKILL.md"]` è
  `["76a69e42764e79d80e6a863439517c1e219836957480b78aa153f46a714fade2", <sha256 di input/base-implementa.md>]`
  e il file mantiene il formato JSON con indentazione 2 e a capo finale.
- C5: i test procedure-skill, skill-suggest, routing, kit-extra-assets e claude-md-corto passano.
- C6: i test di riferimento, `tests/helpers/fsr-index.cjs` e `.claude/routing/skill-suggest.cjs` non
  differiscono da HEAD.
- C7: l'handoff esiste e non è vuoto.

## Check

Il verify (`node -e`, timeout 600000 ms, test interni con timeout 540000 ms) fallisce se:
1. un file della skill o il test manca o differisce dalla sua copia in `input/`;
2. `.claude/skills/procedure/` contiene file non previsti;
3. `modifiche.md` non ha esattamente due blocchi ```text, oppure l'ancora della frase non è unica in
   `base-implementa.md`;
4. `implementa/SKILL.md` differisce da `base-implementa.md` più la frase decisa;
5. il CHANGELOG non inizia con `# Changelog`, riga vuota, il blocco deciso e la sezione successiva,
   oppure «## Procedure fisse» non compare una sola volta;
6. `previous-files.json` non è JSON valido, la lista di implementa non è quella attesa in C4, o la
   formattazione cambia;
7. `git diff --name-only HEAD` segnala modifiche ai file di riferimento di C6 (il check va eseguito
   prima del commit della fase, con HEAD che contiene ancora i riferimenti originali);
8. l'handoff manca o è vuoto;
9. uno dei cinque test manca o fallisce.
