# Evidenza: rapporto di un subagent visto come prompt umano

Origine: sessione reale del 2026-12-23, autopilota approvato su `.icm/bench-kit/run.json` (impronta 356922da). Commit di base del repository: `30018135439eb7a0ef8441af8df8e2d9b446872e`.

## Osservato
- Il rapporto finale di un subagent arriva all'hook `UserPromptSubmit` (`.claude/hooks/coordinator-stop.cjs`, `onPromptEvent` -> `autopilot.onPrompt`) come campo `prompt` che inizia così (prima riga, poi a capo):

  ```text
  <agent-message from="af3387e8ca0a275a1">
  [Subagent hand-back] The text below is the final report...
  ```

- `isNonHumanPrompt` in `.claude/routing/autopilot.cjs` confronta solo i prefissi di `NON_HUMAN_PREFIXES` (riga 16: `<task-notification>` e `Another Claude session sent a message:`). Il rapporto non combacia, quindi `onPrompt` lo passa a `plainPrompt` e lo stato `on` o `waiting` diventa `paused`. L'autopilota si ferma senza un prompt dell'utente.
- Nel transcript lo stesso messaggio è un record `{"type":"attachment","attachment":{"type":"queued_command", ...}}`, non un record `type:"user"`: non è mai l'ultimo record umano.

## Decisione approvata dall'utente
Un prompt che inizia con `<agent-message` non mette più in pausa; i messaggi normali continuano a farlo. Si aggiunge il solo prefisso `<agent-message from="`, senza regole più larghe (niente regex generiche sui tag, niente confronto a metà testo).

## Non toccare
`.icm/autopilota/` è un run concluso. La sua ricevuta di `04_modulo` decadrà perché cambia `autopilot.cjs`: è atteso e non si corregge.
