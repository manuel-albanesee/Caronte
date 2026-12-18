# Fase 05_budget: le chiamate interne del runner entrano nel budget del coordinatore (TDD, ub-mode)

Comandi dalla root. Input vincolanti:
- `docs/Caronte_PTC_Locale_Contratto.md`, sezione 10, punti 2-4;
- il lato runner di `calls.jsonl`, già implementato in `tools/ptc-local/ptc-local.cjs` (fase 02). Formato e git-dir sono nell'handoff della fase 02.

Questa fase completa l'aggancio che la fase 02 ha lasciato fuori perché tocca file di controllo. Non modificare il runner: è un input della fase 02, che resta valida.

## Comportamento richiesto
1. Stato di sessione: `readState` in `.claude/routing/policy.cjs` aggiunge il campo `ptcSeenAt` (epoch ms).
   - Se il campo manca, alla prima valutazione si inizializza all'istante corrente senza conteggio retroattivo. Lo storico di `calls.jsonl`, condiviso fra sessioni, non va addebitato.
2. Accumulo in `coordinatorPre`, solo per il thread principale (`event.agent_id` assente), a ogni `Read`, `Grep` e `Bash`:
   - legge `<git-dir>/claude-routing-work/ptc-local/calls.jsonl`, con la git-dir risolta come fa `stateDir`;
   - somma a `state.reads` i `calls` dei record con `at` maggiore di `ptcSeenAt`. Il costo è di 1 lettura per chiamata interna (sezione 10, punto 3);
   - porta `ptcSeenAt` al massimo `at` visto e salva lo stato.
   - File assente, illeggibile o con righe malformate: le righe malformate si saltano, il resto è fail open, e non c'è mai un deny dovuto all'errore.
3. Azzeramenti: dove oggi `reads` torna a 0, `ptcSeenAt` avanza all'istante dell'azzeramento. Questo vale per `newTurn` e per `coordinatorPost` dopo `Agent` o `Task`. Le chiamate precedenti alla delega o al turno non si riportano oltre.
4. Restano invariate:
   - l'uscita anticipata per `Skill`;
   - la finestra `nativeFlow` in balanced. Nella finestra non si conta, ma `ptcSeenAt` avanza comunque, per evitare addebiti ritardati.
5. Deny:
   - `Read` e `Grep` mantengono la regola attuale: deny `coordinator_budget` se `state.reads`, dopo l'accumulo e il +1, supera `maxReads`.
   - `Bash` non aggiunge +1 per sé. Prima accumula i record nuovi, poi:
     - nega con `coordinator_budget` solo se il comando invoca il runner (`tools/ptc-local/ptc-local.cjs`) e `state.reads` è già maggiore o uguale a `maxReads`;
     - non blocca gli altri comandi Bash (git, RTK, `icm.cjs`), che restano governati dagli hook esistenti.
   - Il messaggio indica di delegare a ricerca-haiku, come oggi.
6. Matcher: in `.claude/settings.routing.example.json` il matcher PreToolUse di `coordinator-budget` include `Bash`. Gli altri hook e gli altri matcher restano invariati.

Riferimento numerico (`.claude/routing/policy.json`): `maxReads` vale 25 in balanced e 10 in strict.

## Divisione del lavoro (vincolo del kit)
`.claude/routing/*`, `.claude/hooks/*` e `.claude/settings*.json` sono file di controllo: `delivery.cjs` rifiuta le scritture dei worker su questi percorsi.
1. Il worker (ecc-tdd-guide), con CAPABILITY write solo su `tests/ptc-local-budget.test.cjs` e sull'handoff, scrive prima i test, che devono risultare rossi. Riporta nell'handoff l'esito rosso e il motivo di ogni fallimento.
2. L'orchestratore implementa `.claude/routing/policy.cjs` e `.claude/settings.routing.example.json` finché i test diventano verdi, senza modificare i test.
3. Un revisore in sola lettura controlla il diff. Non modificare `.claude/hooks/coordinator-budget.cjs`: la logica sta in `policy.cjs`, come prescrive il contratto.

## Test minimi in `tests/ptc-local-budget.test.cjs` (`node:test`)
Usa lo stile di `tests/policy.test.cjs` ("soglie del coordinatore"): progetto temporaneo con git-dir propria, `budget.run(evento, env)` e policy balanced.
- Un record `{calls: 30}` successivo a `ptcSeenAt`, seguito da un `Read` non esente: deny `coordinator_budget` (30 > 25). In strict: 10.
- Doppio conteggio: due `Read` consecutivi dopo lo stesso record addebitano i 30 una sola volta, e il secondo `ptcSeenAt` è uguale al primo.
- Prima valutazione senza `ptcSeenAt` e con record vecchi nel file: nessun addebito.
- File assente, file con riga malformata e file illeggibile: nessun deny dovuto all'errore. Per "illeggibile" usa una cartella al posto del file, non `chmod`: i test possono girare come root. In tutti i casi, nessun deny dovuto all'errore, e le righe valide si contano.
- Azzeramento: dopo `Agent` (PostToolUse) o un nuovo turno, i record precedenti non si contano più.
- `Bash` con il runner a budget esaurito: deny. Un `Bash` generico (es. `git status`) a budget esaurito: nessun deny da questo hook. Un `Bash` non aggiunge +1.
- Evento con `agent_id`: nessun accumulo e nessun deny.
- Il matcher PreToolUse di `coordinator-budget` in `.claude/settings.routing.example.json` contiene `Bash` e mantiene `Read` e `Grep`.

## Vincoli
- Non modificare `tests/policy.test.cjs`, `tests/routing.test.cjs` né il runner: sono regressioni nel `verify`.
- Nessun processo figlio aggiuntivo nel hook oltre a quello già usato per la git-dir. Riusa la risoluzione esistente.
- Qualità (la esegue l'orchestratore dopo la revisione, `--changed`): CRAP < 10 per funzione su `policy.cjs`, mutator limitato ai file del piano.
- Limiti noti, da riportare nell'handoff senza risolverli:
  - `calls.jsonl` è condiviso fra sessioni dello stesso repository, quindi due sessioni parallele si addebitano a vicenda;
  - il file cresce senza rotazione.

## Handoff
Scrivi `.icm/ptc-locale/05_budget/output/ptc-locale-001/handoff.md` con:
- log di azioni e motivi;
- esito rosso dei test del worker;
- esito verde dopo l'implementazione dell'orchestratore;
- divergenze dal contratto;
- limiti noti.

## Criterio di arresto
Fermati quando `node --test tests/ptc-local-budget.test.cjs tests/policy.test.cjs tests/ptc-local.test.cjs tests/routing.test.cjs` è verde e l'handoff è scritto. Non modificare altri file.
