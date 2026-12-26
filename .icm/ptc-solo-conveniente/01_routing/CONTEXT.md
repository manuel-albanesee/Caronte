# 01_routing - diniego PTC al coordinatore e agli agent con Bash

Run: `.icm/ptc-solo-conveniente/run.json` (ptc-solo-conveniente-001), base Git `a5e3d1c`.
Precondizione: nessuna. Fonte unica delle scelte: `input/decisione.md` (D1, D2, D6).

## Obiettivo
Il codice nega `mcp__ptc__ptc_run` al coordinatore e i tool PTC agli agent con Bash o sconosciuti.

## Scelte confermate
- D1 `policy.cjs`, `coordinatorPre`: subito dopo `if (event.agent_id) return;` e prima di
  `readState`, ogni `mcp__ptc__ptc_run` e' negato con reason `ptc_scope` e testo esatto:
  `Il coordinatore non usa mcp__ptc__ptc_run: con Bash la misura non mostra vantaggio. Delega l'aggregazione (icm_summary, file_stats, multi_grep) a ricerca-haiku (ROUTING: ricerca) oppure usa Read, Grep o Glob.`
- Rimuovere `coordinatorPtcMcp` e la sua voce in `COORDINATOR_CHECKS`. Restano `pendingPtcRuns`
  e `coordinatorBash`. `ptc_validate` e `settings.routing.example.json` invariati.
- Ultima frase di `readBudgetError`, testo esatto:
  `Il coordinatore non usa mcp__ptc__ptc_run: per aggregazioni (icm_summary, file_stats, multi_grep) delega a un agent di sola lettura.`
- D2 `delivery.cjs`: `PTC_PROFILES` = `readingProfiles` senza `ricerca-web-haiku`, piu' `Explore`.
  In `enforcePtcMcp`, dopo il controllo strict, un agent fuori da `PTC_PROFILES` (sconosciuto
  compreso) e' negato con testo esatto:
  `Strumento PTC riservato agli agent di sola lettura senza Bash: negato a <agent_type> (<tool>).`
  `mcp__ptc__ptc_validate` segue lo stesso criterio.
- Togliere `mcp__ptc__ptc_run, mcp__ptc__ptc_validate` dal frontmatter `tools` dei 5 profili con
  Bash: implementazione-haiku, implementazione-sonnet, ecc-tdd-guide, ecc-build-error-resolver,
  ecc-java-build-resolver. Nient'altro cambia nel frontmatter.

## Chi scrive cosa
Worker implementazione-sonnet (TDD, ub-mode): codice, agent e test. Orchestratore: diff,
`review.json`, `quality.json` (crapper e mutator su `policy.cjs` e `delivery.cjs`, test mirati
come test command), handoff con riga `Dryer:` e check.

## File esatti
`.claude/routing/policy.cjs`, `.claude/routing/delivery.cjs`, i 5 file `.claude/agents/*.md`
citati, `tests/ptc-mcp-policy.test.cjs`. Test mirati: `tests/ptc-mcp-policy.test.cjs`,
`tests/ptc-local-budget.test.cjs` (quest'ultimo non si modifica).

## Criteri di accettazione
- c1 ptc_run del coordinatore: deny `ptc_scope` anche con reads 0, in nativeFlow e senza stato.
- c2 Il test (3) prova l'addebito di record con il CLI via Bash e con Read (non piu' via MCP).
- c3 Il test (7): ptcRun deny `ptc_scope`, reads resta 2, nessun additionalContext.
- c4 Il test (9): il messaggio corrisponde a /non usa mcp__ptc__ptc_run/ e non contiene «Per fan-out».
- c5 Tabella agent x tool (ptc_run e ptc_validate): ammessi ricerca-haiku, Explore, decisione-opus
  e i 4 reviewer ecc; negati i 5 profili con Bash, ricerca-web-haiku, general-purpose, `plugin:x`.
  In strict tutti negati.
- c6 Nessun file `.claude/agents/*.md` con Bash nei tools contiene `mcp__ptc__`.
- c7 Il test (8) sul matcher del budget resta intatto e passa.
- c8 Test mirati verdi; crapper CRAP<10 e mutator senza sopravvissuti non motivati sul codice toccato.

## Casi limite
Subagent (event.agent_id presente): nessun diniego `ptc_scope` dal coordinatore. agent_type
assente o vuoto: negato. Nessun test saltato, rimosso senza sostituto o reso piu' debole.

## Criterio di arresto
Stop quando c1-c8 sono veri e il verify della fase passa. Se un test esistente contraddice la
decisione, fermarsi e riportarlo nell'handoff invece di adattare la decisione.
