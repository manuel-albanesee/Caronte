# Handoff 04_documenti

Base a5e3d1c. Testi di implementazione-sonnet (due deleghe, la prima ha raggiunto il limite di turni) e una correzione di implementazione-haiku; diff letto dall'orchestratore.

## Azioni e motivi
- CLAUDE.md, SKILL.md, README, README.it, GUIDA, Default, Ricette e Contratto descrivono la regola imposta dal codice: chi usa la PTC, `ptc_scope`, le tre ricette, `E_SCOPE`.
- Benchmark: una nota sulle suite non più ripetibili via MCP; nessun numero cambiato.
- CHANGELOG: sezione «PTC solo dove conviene».
- previous-files.json: accodati gli hash a5e3d1c dei 9 file distribuiti che cambiano.
- In Ricette il codice `ptc_scope` è stato tolto perché tests/ptc-v3-doc ammette in quel documento solo i nomi dei due strumenti. Nessun test modificato.

## Esenzione
Sola documentazione e un file di configurazione senza logica: crapper, dryer e mutator non richiesti.

## Verifiche
- verify della fase (icm.cjs check): esito nella ricevuta.
