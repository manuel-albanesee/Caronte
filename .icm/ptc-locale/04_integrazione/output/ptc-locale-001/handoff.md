# Handoff 04_integrazione (ptc-locale-001)

## Esito
- c1: skill `.claude/skills/ptc-locale/SKILL.md` creata (opt-in, italiano, frontmatter `name`/`description`, due piani d'esempio validi: top 10 file per termine, titoli dei doc).
- c2: test `tests/ptc-local-skill.test.cjs` creato: frontmatter, contenuti chiave, ogni blocco ```json passa `validatePlan` e `--validate` via CLI. Eseguito localmente: 4/4 verdi.

## Keep a Log
- Letto contratto, sorgente del runner (export `validatePlan`) e misura: decisione favorevole, quindi la fase procede.
- Scritto il test prima della skill nello stesso passaggio; il rosso non è stato osservato separatamente (skill e test scritti prima della prima esecuzione).
- Correzione al contratto sez. 11: la skill dice «solo coordinatore» (la Bash dei worker è limitata a `delivery.cjs check`).
- Inclusi: soglia di convenienza (almeno 5 letture), dati di misura (26,6%, 68,3%, 75,1%; -137,5% sul lookup), costo di 1 lettura per chiamata interna, assenza di un'operazione di unione tra passi, non determinismo del piano vs determinismo dell'esecuzione (`--expect`).
- Il runner e gli altri file non sono stati toccati.

## Aperto
- Distribuzione nel kit e aggancio al budget: fasi 06 e 05.
- Suite completa e tool ub-quality: all'orchestratore.

## Orchestratore
- Diff letto: tre file nuovi (skill, test, handoff), nessun altro cambiamento.
- Test mirati: `node --test tests/ptc-local.test.cjs tests/ptc-local-skill.test.cjs` 23 pass, 0 fail. Suite completa `node --test tests/*.test.cjs`: 493 pass, 0 fail, 10 skipped.
- Entrambi gli esempi della skill eseguiti davvero via CLI: exit 0 e output corretto.
- Codice di produzione invariato: crapper non necessario (solo skill e test). Rosso non osservato dal worker: l'ordine test-first è solo nella stesura.
