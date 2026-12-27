# Handoff 01_modello: modello TLA+ RequirementAcceptance

Dryer: 0 coppie toccate, 0 motivate, 0 non toccate, log 000000000000

## Esito
Modello `formal/requirements/tla/RequirementAcceptance.tla` con quattro cfg (RQ_SAFE, RQ_M1, RQ_M2, RQ_PROBE_NeverAccepted), suite `formal/suites/requirements.json` e test `tests/formal-requirements.test.cjs`. Gate formale verde (T01 verificata), 4 test passano, nessuno saltato. RQ_SAFE: 43606 stati generati, 8127 distinti.

## Criteri di accettazione
- Gate formale `node formal/gate.cjs --suite formal/suites/requirements.json` con exit 0.
- RQ_SAFE regge; RQ_M1 e RQ_M2 violano `Safe`; RQ_PROBE_NeverAccepted viola `NeverAccepted` (lo stato accettato è raggiungibile).
- Niente Z3: `findings.json` vuoto, `expected.json` `[]`, `queries()` restituisce `[]`, `z3: false`.
- Nessun codice in `.claude/routing`, nessun fixture.

## Log di azioni e motivi
- Modello con testi {a,b,c}, revisione 1..3; Edit cambia il testo in ogni momento con o senza aumento di revisione. Motivo: il contratto lo richiede.
- Accept stampa la riga (`printed`) e Paste la incolla (`filed`) come azioni separate. Motivo: l'incolla può avvenire dopo un cambio del testo.
- `proved` raccoglie i digest provati dalla review. Motivo: serve a esprimere «quel testo è stato provato da un piano».
- Test copiato dalla forma di `tests/formal-criteria.test.cjs` senza le parti Z3 e computeCriteria; C01 salta se mancano i tool, come nell'esempio.
- Il commento in `queries.cjs` spiega perché è vuoto.

## Che cosa ha fatto scoprire il modello
Niente di inatteso: le due mutazioni (confronto per revisione, digest del file corrente) sono rilevate da `Safe` e l'accettazione è raggiungibile. Con Paste separata, la sicurezza dipende dal confronto digest in `status` e non dall'ordine accept/incolla.
