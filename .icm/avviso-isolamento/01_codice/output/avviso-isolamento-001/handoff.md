# Handoff 01_codice

Base 4b0dd22. Codice e test di implementazione-sonnet, un test di implementazione-haiku; diff letto dall'orchestratore. Il codice è stato scritto prima dei test in un unico passaggio: non è TDD stretto.

## Azioni e motivi
- `claimOnce` in policy.cjs segna una chiave una volta per sessione e conserva le altre.
- L'hook validate-agent-brief emette solo `{systemMessage}` dopo una validazione riuscita: nessuna decisione sui permessi.
- Testo Windows: consiglia WSL2 con Sandlock, perché l'adapter mxc non esegue ancora i test (issue 25).
- `main` scomposto in denyReason, denyOutput, blockTelemetry e hookOutput, perché non era provato nello stesso processo (CRAP 132). Testo e chiavi del diniego invariati.

## Criteri
- c1-c6, c9: tests/isolation-notice. c4: tests/routing e tests/policy non modificati. c7, c8: controllati dal verify. c10: sotto.

## Verifiche (modalità light: solo funzioni modificate e test mirati)
- `node --test` su isolation-notice, routing e policy: nel verify della fase.
- Crapper: massimo 8.0 sulle funzioni toccate; `main` 6.0, provato solo da processo separato.
- Mutator sulle funzioni nuove o toccate: 27 eliminati, 1 sopravvissuto equivalente (63ba2401fb4c: root è valorizzata solo se event lo è), 1 non coperto (c5c2ba044ea3 in main, provato dai test end-to-end).
- Con routing.test.cjs nel comando di test il mutator non parte (un test fallisce nella sua copia di lavoro, causa non indagata): la ricevuta usa solo isolation-notice.
- Suite completa: non eseguita, su richiesta dell'utente.

## Rischio aperto
- Non è provato in una sessione reale che Claude Code mostri il `systemMessage` di questo hook.

## Dryer
Le due coppie toccate (ee2b3ea7247d, 819b2b049d3e) sono cleanEnv, sei righe ripetute tra file di test autonomi: i test esistenti non si modificano in questa fase.
Dryer: 2 coppie toccate, 2 motivate, 98 non toccate, log 34dc1a98ce4e
