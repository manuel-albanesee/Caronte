# Handoff 05_regole

## Frasi aggiunte
- CLAUDE.md (ub-mode): bullet "sempre crapper e mutator" con comando, NODE_OPTIONS, test con symlink, mutanti sopravvissuti, mutator non eseguito = fase aperta; bullet worker Sonnet 5.5 medium dentro fase ICM.
- .claude/skills/ub-mode/SKILL.md: punti 5 e 6 (stesse regole); rinumerati 7 e 8.
- GUIDA.md: paragrafo worker/mutator nella policy di delega; sezione PTC locale con 1 lettura per invocazione, values, concat, token-usage.cjs, numeri v2.
- ptc-locale/SKILL.md: op concat e passo values, budget 1 lettura per invocazione, due esempi json (values+each+icmStatus, concat); rimossa la frase sull'assenza di unione.

## Test
- Nuovo tests/regole-sviluppo.test.cjs (6 test); aggiunto un test a tests/ptc-local-skill.test.cjs. Scritti prima, rossi (6 fail), poi verdi.
- node --test tests/regole-sviluppo.test.cjs tests/ptc-local-skill.test.cjs tests/ub-quality.test.cjs: 22 pass, 0 fail.

## Log
- Crapper/mutator non applicati: solo documentazione e test di contenuto, nessun codice di prodotto.
- Routing e auto-update non eseguiti dal worker (verify dell'orchestratore).

## Orchestratore
- Diff letto su CLAUDE.md, skill ub-mode, GUIDA.md, skill ptc-locale e test di contenuto: regole coerenti con le richieste dell'utente.
- Verify della fase (regole, skill, ub-quality, routing, auto-update): pass. Suite completa: 571 pass, 0 fail, 10 skipped.
- Nessun codice di prodotto: crapper e mutator non applicabili (motivo nel contratto).
