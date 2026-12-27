# Handoff 01_modelli

Dryer: 0 coppie toccate, 0 motivate, 180 non toccate, log dc2f6398c3bc

## Log di azioni e motivi (Keep a Log)
### Added
- `formal/suites/java-quality.json`, `formal/java-quality/{properties,findings,cases,expected}.json`: suite con la forma di py-quality; chiavi T01 e T02.
- `formal/java-quality/tla/CoverageFreshness.tla` e `CF_SAFE/CF_M1/CF_M2.cfg`: lancio con clean, mvn (esito 0 anche senza test, E1) e lettura dei report surefire e jacoco; il modello ripete due lanci. M1 niente clean, M2 report surefire vecchio accettato (il clean non lo toglie).
- `formal/java-quality/queries.cjs`: 5 query Z3 sul multinsieme con chiave path|ruleId|classe|metodo (riga fuori dalla chiave); 3 sul modello, 2 mutanti (insieme, chiave con la riga).
- `tests/formal-java-quality.test.cjs`: struttura e sha, testi, TLC (skip condizionato `!haveTlc && 'tlc assente'`), Z3 (`!haveZ3 && 'z3 assente'`).
### Motivi
- Aggiunto lo stuttering `Finished` al modello TLA per evitare il deadlock a fine lanci.
- In M2 il lettore ignora jacoco: serve a rendere il report surefire vecchio l'unico motivo dell'accettazione.
### Mutanti equivalenti
- Nessuno motivato (il mutator e eseguito dall'orchestratore).
