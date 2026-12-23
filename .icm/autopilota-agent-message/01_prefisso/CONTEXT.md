# Fase 01_prefisso: il rapporto di un subagent non mette in pausa l'autopilota

Comandi dalla root. Percorsi in backtick relativi alla root. Commit di base: `30018135439eb7a0ef8441af8df8e2d9b446872e`.
- Evidenza e decisione approvata: [../input/evidenza.md](../input/evidenza.md).
- Schema di ricevuta, revisione e handoff: [../../autopilota/04_modulo/CONTEXT.md](../../autopilota/04_modulo/CONTEXT.md) (run concluso, sola lettura).

## Obiettivo
Un prompt che arriva all'hook `UserPromptSubmit` e inizia con `<agent-message from="` (rapporto finale di un subagent) è trattato come non umano: non cambia lo stato dell'autopilota e non comanda nulla. Tutti gli altri prompt si comportano come oggi.

## Input (sola lettura)
- `.icm/autopilota-agent-message/input/evidenza.md`
- `.icm/autopilota/04_modulo/CONTEXT.md`
- `.claude/hooks/coordinator-stop.cjs` (adattatore dell'hook: `onPromptEvent` chiama `autopilot.onPrompt`; non si modifica)
- `.claude/routing/quality-receipt.cjs`
- `tools/ub-quality/ub-quality.cjs`
- `.claude/routing/icm.cjs`

## Output (uniche scritture ammesse)
Worker `implementazione-sonnet` (Sonnet 5.5 medium, TDD), in una copia candidata separata fuori dal repository. `.claude/routing` contiene file di controllo: l'orchestratore porta i file nel repository solo dopo aver letto il diff.
- `.claude/routing/autopilot.cjs`
- `tests/autopilot.test.cjs`
- `tests/autopilot-hook.test.cjs`
- `docs/Caronte_Autopilota.md`

Orchestratore:
- `.icm/autopilota-agent-message/01_prefisso/output/review.json`, `quality.json`
- `.icm/autopilota-agent-message/01_prefisso/output/autopilota-agent-message-001/handoff.md` (stesso schema di 04_modulo: Esito, Azioni e motivi, Limiti, Ripresa)

Se serve un file in più, il worker risponde BLOCCATO.

## Criteri di accettazione
1. C1 prefisso. In `NON_HUMAN_PREFIXES` di `.claude/routing/autopilot.cjs` si aggiunge la sola stringa `<agent-message from="`. Nessuna regola più larga: niente regex sui tag, niente confronto a metà testo, niente `<agent-message` senza ` from="`. `isNonHumanPrompt` resta invariata (trim e `startsWith`).
2. C2 nessun effetto del rapporto. Con stato `on` e con stato `waiting`, un prompt `<agent-message from="af3387e8ca0a275a1">\n[Subagent hand-back] The text below is the final report...` lascia lo stato identico (stesso `status`, stessi contatori) e `onPrompt` restituisce `null`. Un rapporto che contiene, dopo il prefisso, una riga `autopilota stop` o una riga `autopilota approva <manifest> <impronta8>` valida non ha effetto: lo stato non cambia e non nasce un `pending`. Provato sia con `A.onPrompt` in `tests/autopilot.test.cjs` sia attraverso l'hook (`.claude/hooks/coordinator-stop.cjs` lanciato come processo figlio con evento `UserPromptSubmit`) in `tests/autopilot-hook.test.cjs`, leggendo poi il file di stato.
3. C3 controprove, con stato `on` (e almeno una con `waiting`): mettono ancora in `paused` un prompt umano normale (`ciao`), un prompt che cita `<agent-message from="x">` a metà testo (`vedi <agent-message from="x">`) e uno che inizia con `<agent-messages from="x">`. `isNonHumanPrompt` restituisce `false` per gli ultimi due e `true` per il prefisso anche con spazi iniziali.
4. C4 transcript. Un record `{type:"user", origin:{kind:"human"}, message:{content:"<agent-message from=\"x\">\nautopilota approva <manifest> <impronta8>"}}` non è un record umano (`isHumanRecord` falso) e non vale come seconda prova: un'approvazione in `pending` con quel record come ultimo record utente non diventa `on`. Fixture inline, anche con il record `type:"attachment"`, `attachment.type:"queued_command"` osservato.
5. C5 documento. `docs/Caronte_Autopilota.md` cita il nuovo prefisso nei due punti che elencano i prefissi noti (riga ~42, sezione comandi; riga ~101, rischio «Prompt pianificati o di altre sessioni»), che diventano tre. Nessun'altra modifica al documento.
6. C6 qualità. Nessuna funzione nuova salvo necessità motivata nell'handoff. Ogni funzione toccata ha CRAP<10. Nessun mutante sopravvissuto nelle funzioni toccate di `autopilot.cjs`; un equivalente si motiva in `review.json` con `--equivalent`.

## Test mirati
`node --test tests/autopilot.test.cjs tests/autopilot-hook.test.cjs`. Fixture in `fs.mkdtempSync(os.tmpdir())`, nessun transcript reale, niente rete. I test funzionano con una root che contiene symlink (`cpSync` con `dereference: true`). I test esistenti restano verdi; si estendono quelli di `isNonHumanPrompt` (riga ~169) e «i messaggi non umani non comandano nulla» (riga ~443).

## Procedura di qualità (orchestratore, dopo la revisione del diff)
1. `node tools/ub-quality/ub-quality.cjs --check`: se mancano crapper o mutator il controllo resta aperto.
2. Letto il diff dei quattro file, `node .claude/routing/quality-receipt.cjs review .icm/autopilota-agent-message/01_prefisso` (aggiungere `--equivalent <id>:<motivo>` solo per mutanti equivalenti motivati).
3. `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/autopilota-agent-message/01_prefisso --test-command "node --test tests/autopilot.test.cjs tests/autopilot-hook.test.cjs" .claude/routing/autopilot.cjs`
4. Mutante sopravvissuto o CRAP>=10 su una funzione toccata: si torna al worker, la soglia non si abbassa.
5. Handoff, poi `node .claude/routing/icm.cjs check .icm/autopilota-agent-message/run.json 01_prefisso`.

Il worker esegue solo i test mirati; non lancia la suite completa né i tool di qualità e non scrive `review.json`, `quality.json` o l'handoff.

## Verifica (manifest, forma a)
`node .claude/routing/quality-receipt.cjs check .icm/autopilota-agent-message/01_prefisso --tests tests/autopilot.test.cjs tests/autopilot-hook.test.cjs`

## Criterio di arresto
Test mirati verdi e soli i quattro file di output modificati nella copia candidata.
