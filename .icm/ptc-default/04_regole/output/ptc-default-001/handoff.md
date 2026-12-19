# Handoff 04_regole

Test scritti prima dei testi: `tests/protocol-opus-rule.test.cjs` (nuovo), `tests/ptc-local-skill.test.cjs` (esteso). Testi aggiornati: CLAUDE.md, SKILL.md ptc-locale (non piu opt-in, ne solo coordinatore; MCP preferito), GUIDA.md (sezione PTC locale), README.md, README.it.md.

## CLAUDE.md, righe cambiate

Riga 5, prima: «Restano al coordinatore i file di controllo (.icm, .claude/routing, .claude/hooks, settings) e le letture mirate.»
Riga 5, dopo: «Restano al coordinatore i file di controllo (.claude/routing, .claude/hooks, settings), di .icm solo stato e ricevute (`icm.cjs status|gate|check`, non manifest e contratti) e le letture mirate.»

Riga 11 (nuova, dopo «Cerca prima di leggere ...»): regola PTC di default (`mcp__ptc__ptc_run`, >= 5 letture, lookup singolo con Read/Grep, `CARONTE_PTC_MCP=off`).

Riga 17 (ora 18), prima, finale: «Puoi correggere i file .icm e scriverli direttamente solo se il profilo non è disponibile o l'isolamento strict lo impedisce.»
Dopo: manifest, contratti e input li scrive sempre architetto-icm (Opus); piano di consegna e scelte tecniche sempre decisione-opus (Opus); il coordinatore non li scrive ne corregge, nemmeno se il profilo manca o con strict: si ferma con BLOCCATO; registra il piano (delivery.cjs) e rilegge il verify.

## Note
Nessun cenno a suggerimento automatico alla terza lettura. Mutator non applicabile: solo testi e test. Esito check riportato dall'orchestratore dalla ricevuta.
