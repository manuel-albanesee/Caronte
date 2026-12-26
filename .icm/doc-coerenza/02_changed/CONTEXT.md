# Fase 02_changed: togliere l'opzione inesistente `--changed` da CLAUDE.md e dalla skill ub-mode

Comandi dalla root del progetto. Run `doc-coerenza-001`, base Git `8a6ec4d`, branch `claude/project-thread-8vk9qd`. Manifest: `../run.json`. Fase indipendente da `01_docs` (`dependsOn: []`, nessun file in comune tra i suoi output e gli input di `01_docs`).

## Obiettivo

`CLAUDE.md` e `.claude/skills/ub-mode/SKILL.md` dicono che l'orchestratore lancia i tool di qualità «sui soli file cambiati (`--changed`)». L'opzione non esiste in `tools/ub-quality/ub-quality.cjs`: l'utente ha deciso di correggere i testi, non di implementarla. I file si passano come argomenti; con `--receipt` il mutator si limita da solo alle funzioni toccate dal diff della fase.

## Input

Riferimento (fatti che giustificano le modifiche, non si modificano):

- `../../../tools/ub-quality/ub-quality.cjs`: `parseRunArgs` riconosce solo `--test-command`, `--receipt`, `--workers`, `--all-tests` e `--full`; ogni altro argomento, compreso `--changed`, finisce tra i file (e poi viene scartato). `loadReview` legge `output/review.json` della cartella di fase solo quando c'è `--receipt`.
- `../../../tests/regole-sviluppo.test.cjs`: legge `CLAUDE.md` e la skill ub-mode e richiede «sempre crapper e mutator».
- `../../../tests/routing.test.cjs`: installazione e aggiornamento del kit, usa `previous-files.json`.
- `../../../tests/ub-quality.test.cjs`: comportamento di `ub-quality.cjs`.

Lavoro (output della fase, si modificano): `../../../CLAUDE.md`, `../../../.claude/skills/ub-mode/SKILL.md`, `../../../previous-files.json`.

Fuori perimetro: `tools/ub-quality/ub-quality.cjs` (non si implementa `--changed`), i file di `01_docs` (`TECHNICAL.md`, `GUIDA.md`, `INSTALL_PROMPT.md`), i contratti e le ricevute di fasi chiuse, ogni altro file.

## Processo

Testi decisi da decisione-opus, da applicare alla lettera. Ogni riga attuale si sostituisce per intero con il testo nuovo; nessun'altra riga cambia.

T1, `CLAUDE.md` riga 34, nuovo testo:

```text
- Il worker esegue solo i test mirati del piano. Dopo la revisione del diff l'orchestratore lancia la suite completa e i tool di qualità; ai tool passa come argomenti i file di codice del piano. Con `--receipt <dir-fase>` il mutator prova solo le funzioni che contengono righe cambiate nel diff della fase (`output/review.json`) e, se il diff manca o non individua le funzioni, tutto il file; `--full` disattiva riuso e limite alle funzioni.
```

T2, `.claude/skills/ub-mode/SKILL.md` riga 162, nuovo testo:

```text
2. Il worker esegue solo i test mirati del piano. Dopo la revisione del diff l'orchestratore lancia la suite completa e i tool di qualita' (crapper CRAP<10, dryer >= 0.8, mutator); ai tool passa come argomenti i file di codice del piano. Con `--receipt <dir-fase>` il mutator prova solo le funzioni che contengono righe cambiate nel diff della fase (`output/review.json`) e, se il diff manca o non individua le funzioni, tutto il file; `--full` disattiva riuso e limite alle funzioni.
```

T3, `previous-files.json`: in coda all'elenco `sidebarHashes[".claude/skills/ub-mode/SKILL.md"]`, dopo `3c9b7e124993e38356c8260a2c5e32e7c5280f28d945a7e8ba9def7ca6ebabea`, aggiungere `88ec8d1d308c4abed944173c7e7d7eb7a7b7ac82c61e0c8dd86811235ce3d8fa` (hash di SKILL.md alla base `8a6ec4d`: serve all'aggiornamento dei progetti già installati). Il file resta JSON valido e nient'altro cambia.

Ruoli: il worker (`implementazione-sonnet`, classe `sviluppo`) modifica solo i tre file ed esegue solo i test mirati `node --test tests/regole-sviluppo.test.cjs tests/routing.test.cjs tests/ub-quality.test.cjs`. Il coordinatore rivede il diff Git dei tre file, scrive l'handoff ed esegue `check`.

Qualità: esenzione da crapper, dryer e mutator. Motivo: documentazione e un elenco di hash in un file JSON, nessuna logica e nessun file di codice tra gli output.

## Output

- `../../../CLAUDE.md` con T1, `../../../.claude/skills/ub-mode/SKILL.md` con T2, `../../../previous-files.json` con T3.
- `output/doc-coerenza-001/handoff.md`, scritto dal coordinatore: esito, file cambiati dal diff, esito dei test mirati, log di azioni e motivi.

## Criteri di accettazione

- C1: `CLAUDE.md` cambia solo alla riga 34.
- C2: `SKILL.md` cambia solo alla riga 162.
- C3: i due hash sono presenti in coda, in ordine; JSON valido; nient'altro cambia in `previous-files.json`.
- C4: nessun `--changed` nei due testi; i contratti ICM chiusi (compreso `../01_docs/CONTEXT.md`) non sono toccati (controllo del coordinatore sul diff).
- C5: passano `tests/regole-sviluppo.test.cjs`, `tests/routing.test.cjs` e `tests/ub-quality.test.cjs`.

## Check

`node .claude/routing/icm.cjs check .icm/doc-coerenza/run.json 02_changed` esegue il `verify` del manifest: un solo comando `node -e` senza shell che fallisce se la riga 34 di `CLAUDE.md` non è T1 o la riga 162 della skill non è T2; se in uno dei due file restano «--changed», «sui soli file cambiati» o «lento al primo giro», o manca «sempre crapper e mutator»; se, rispetto a `git show 8a6ec4d:<file>`, cambia il numero di righe o un'altra riga; se `sidebarHashes[".claude/skills/ub-mode/SKILL.md"]` non termina con i due hash in ordine, il JSON non è valido o differisce dalla base per altro che il nuovo hash; se `parseRunArgs` non tratta più `--changed` come file (opzione implementata) o non gestisce più `--receipt` e `--full`; se l'handoff manca o è vuoto; se uno dei tre test (eseguito con `spawnSync`, timeout 150 s ciascuno) fallisce. Sui file della base `8a6ec4d` il verify fallisce.
