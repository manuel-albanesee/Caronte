# Handoff 01_stile (sidebar-style-001)

## File modificati
- .claude/skills/caronte-panel/hooks/view.js
- tests/panel.test.cjs
- register.js: NON modificato.

## Cambi in view.js
- Nuove costanti `orange` #FF9F40 e `slate` #7F929C.
- `tokenRow` restituisce segmenti [testo, colore]: costo arancione, `In x   Out y` slate, cache muted, `Token —` muted.
- `cardLines` ha il parametro `rich`; per gli stati finali (completed/failed/killed) la parola di stato e' tolta e resta il simbolo.
- Conclusa compatta: riga 1 `▸ ✓ profilo · task` arancione, riga 2 `$costo · In x   Out y`.
- Espansa: `▾ ✓ profilo` arancione per le finali; Input/Output slate, `Costo stim.` arancione.
- `head` in `drawPanel` usa `Button({ key, onPress, children: [Text({ color, weight: 'bold', ... })] })` al posto di `label`.

## Criteri
| Criterio | Esito | Prova | Vincolo aperto |
|---|---|---|---|
| c1 | soddisfatto | 'card colors: ...' (riga 1 `▸ ✓ Prof · Task`, riga 2 `$0,022 · In 1000   Out 2000`); 'a card header is a button...' (niente Concluso/operazioni) | nessuno |
| c2 | soddisfatto | 'card colors: ...' (orange su costo e Costo stim., slate su In/Out e Input, `#9EB5C2` su cache) | colore reale non verificabile fuori dal terminale |
| c3 | soddisfatto | 'card colors: ...' (Button con key `card-:d`, figlio Text con color orange); stub `button` e `text` aggiornati | colore reale non verificabile fuori dal terminale |
| c4 | soddisfatto | 'card colors: ...' (attiva con usage, usage maggiore da $0,022 a $0,044, senza usage `Token —`); 'the compact layout adapts...' (struttura attiva invariata) | nessuno |
| c5 | soddisfatto | 'the live panel shows and updates the cost while the agent is running' (running: `Token —`, poi $0,022, poi $0,044 ai tick) | nessuno |
| c6 | soddisfatto | 'card colors: ...' (conclusa di 2 righe piu' separatore); test di paginazione, giorni, espansione e costo esistenti passano | nessuno |

## Asserzioni esistenti modificate
- Stub `text` (conserva `color`), stub `button` (rende `children`) e helper `lines`: un Text con Text annidati e' una riga unica. Motivo: i segmenti colorati e le intestazioni Button con figli.
- 'the compact layout...': `✓ Concluso` diventa `▸ ✓ Prof\d · Task\d`; `3 operazioni` diventa `doesNotMatch(/operazioni|Concluso/)`. Motivo: data e operazioni non stanno piu' nella riga compatta.
- 'the estimated cost per subagent...': `$costo · In x Out y · Prof · Task` diventa `Prof · Task\n$costo · In x   Out y\n`. Motivo: profilo e task sono passati in riga 1.
- 'a card header is a button...': `.label` diventa `lines(header)`; `/^▸ ✓ Concluso · .* · 3 operazioni$/` diventa `/^▸ ✓ Prof0 · Verifica completa/` piu' doesNotMatch Concluso/operazioni; espansa `/^▾ ✓ Prof0$/`. Motivo: layout e figli Button.
- 'the live panel toggles...': `.label` diventa l'helper `head` (`lines(control(...))`). Motivo: figli Button.
- 'checkpoint completion...': `/Concluso/` diventa `/▸ ✓ ecc:writer/`. Motivo: parola tolta.
- 'the project history restores...': regex diventata `/▸ ✓ Subagent · Controllo parser\n.*In 10 +Out 20/` e `/\$0,0003 · In 10 +Out 20/`. Motivo: nuovo layout senza coda ` · profilo · task`.

## Indagine sul refresh live (decisione 7)
Verificato in `register.js`:
- Il clock chiama `refresh` ogni 900 ms.
- `refresh` esce solo se il pannello e' chiuso e non c'e' una revisione pendente.
- `updateBoard` rilegge `$.agent.list()` e passa da `agentCards`, che ricalcola `usage` e `cost` da `agent.usage` a ogni giro.
- `summary` include costo e token, quindi un cambio di usage invalida il render.
- Il test sul percorso live lo dimostra. Per le riprese la somma passa da `combineUsage` in `turn.complete`.
- Cambiato: nulla in register.js.

## Test
- Tentativo di `delivery.cjs check` non eseguito: il brief prevedeva "Nessun test mirato autorizzato" e di non ritentarlo. Ricevuta non ottenuta.
- Comando usato: `node --test tests/panel.test.cjs`
- Esito: 17 test, 17 pass, 0 fail (15 esistenti piu' 2 nuovi).
- Suite completa: non eseguita.
