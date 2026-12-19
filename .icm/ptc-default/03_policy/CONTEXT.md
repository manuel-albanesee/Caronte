# 03_policy: budget, enforcing e suggerimento di routing per il tool MCP ptc

## Obiettivo
Il tool `mcp__ptc__ptc_run` costa al coordinatore 1 lettura, come il runner CLI. I subagent non isolati possono usare `ptc_run` e `ptc_validate`; con l'isolamento strict restano negati. Il hook `coordinator-budget` intercetta `mcp__ptc__ptc_run` nel settings installato.

## Fatti verificati
- `.claude/routing/policy.cjs` (righe ~333-430):
  - il runner CLI conta 1 lettura per invocazione;
  - con `PTC_RUNNER = /ptc-local\.cjs/`, `coordinatorPre` nega un nuovo avvio a budget esaurito (riga ~375);
  - `pendingPtcRuns` somma i record di `<git-dir>/claude-routing-work/ptc-local/calls.jsonl` scritti dopo `ptcSeenAt`.
  Test: `tests/ptc-local-budget.test.cjs`.
- `.claude/routing/delivery.cjs` righe ~289-440: in modalità isolata il PreToolUse applica default-deny ai subagent. Ammette `mcp__fsr__*` in sola lettura (`FSR_READ_TOOLS`) e nega gli altri MCP (`tests/isolation-enforce.test.cjs`).
- Il matcher del hook `coordinator-budget` in PreToolUse NON sta in `install.cjs`. Sta in `.claude/settings.routing.example.json` (riga 41: `"^(Read|Grep|Bash|Edit|Write|MultiEdit|NotebookEdit|Skill)$"`), e `install.cjs` lo copia da `sample.hooks` nel settings del progetto. Un secondo `coordinator-budget` ha matcher `^(Agent|Task)$` (riga ~149) e non va toccato.
- La fase 02 ha registrato in `previous-files.json` (`ptcDefaultHashes`) gli hash delle versioni rilasciate di `policy.cjs`, `delivery.cjs` e `settings.routing.example.json`. Modificarli quindi non produce conflitti nella reinstallazione da CLI. Non toccare `previous-files.json`.
- `ptc-mcp.cjs` (fase 02, ristrutturato in 02b_dedup sopra il modulo condiviso `mcp-register.cjs` con export invariati) espone i nomi dei tool (`SERVER`, `READ_TOOLS`). Ogni chiamata a `ptc_run` del server scrive `calls.jsonl` come il CLI (fase 01).

## Decisioni (non rimetterle in discussione)
- Coordinatore: ogni chiamata `mcp__ptc__ptc_run` costa 1 lettura, qualunque sia il numero di chiamate interne, che restano soggette ai limiti del runner. A budget esaurito la chiamata è negata con lo stesso messaggio del CLI. `ptc_validate` non costa letture e non va nel matcher.
- Subagent fuori dall'isolamento strict: `mcp__ptc__ptc_run` e `mcp__ptc__ptc_validate` sono ammessi a tutti i profili, anche a quelli in sola lettura. In isolamento strict restano NEGATI (fail closed, perché il server legge la root reale e non la copia candidata), con un messaggio che lo spiega.
- Nessun altro `mcp__ptc__*` è ammesso: un nome sconosciuto con quel prefisso viene negato.
- Suggerimento di routing: dopo >= 3 letture del coordinatore nel turno (Read/Grep/Glob), il messaggio di soglia o il `routingHint` ricorda `mcp__ptc__ptc_run` (o la skill `ptc-locale`) per fan-out e aggregazioni su >= 5 letture. Non nega nulla.
- Una sola sorgente di verità per i nomi dei tool ptc e per il riconoscimento del runner (CLI o MCP), senza duplicazioni.

## Da fare (TDD, test prima del codice)
1. `tests/ptc-mcp-policy.test.cjs`, con fixture in directory temporanee (harness come `tests/ptc-local-budget.test.cjs` e `tests/isolation-enforce.test.cjs`; fixture copiate con `cpSync` e `dereference: true`; nessuna lettura di file reali tramite il runner). Casi:
   - `ptc_run` costa 1 lettura, `ptc_validate` è gratis, a budget esaurito la chiamata è negata;
   - un piano con 30 chiamate interne supera `maxReads` come per il CLI;
   - un worker non isolato (`ricerca-haiku`, `Explore`) è ammesso, in strict è negato;
   - `mcp__ptc__altro` è negato;
   - il suggerimento c'è dopo 3 letture e non prima;
   - il matcher installato: dopo `install(root, false, null, true)` in un progetto temporaneo, il PreToolUse `coordinator-budget` del settings generato intercetta `mcp__ptc__ptc_run`, non `mcp__ptc__ptc_validate`, e continua a intercettare `Read` e `Bash`. Gli altri hook restano uguali a quelli del sample.
2. Modifica `policy.cjs`, `delivery.cjs` e `.claude/settings.routing.example.json` (solo il matcher della riga 41).
3. Test mirati: `node --test --test-concurrency=1 tests/ptc-mcp-policy.test.cjs tests/ptc-local-budget.test.cjs tests/isolation-enforce.test.cjs`. I due test esistenti restano verdi; se li modifichi, motivalo nell'handoff.
4. Complessità <= 9 per ogni funzione nuova o toccata. crapper, dryer e mutator li esegue l'orchestratore.

## Fuori perimetro
`install.cjs`, `previous-files.json`, `ptc-mcp.cjs`, `fsr-mcp.cjs`, CLAUDE.md, skill, documentazione, `tools/ptc-local/*`.

## Esito
Handoff in `.icm/ptc-default/03_policy/output/ptc-default-001/handoff.md`. Contiene: azioni e motivi, test mirati con esito, mutanti attesi.
