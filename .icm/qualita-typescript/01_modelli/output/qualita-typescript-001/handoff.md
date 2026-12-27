# Handoff fase 01_modelli: suite ts-quality

## Criteri di accettazione

- `node formal/gate.cjs --suite formal/suites/ts-quality.json` esce 0 con 6 casi TLC e 8 query: soddisfatto.
- `node --test tests/formal-ts-quality.test.cjs tests/formal-gate.test.cjs tests/formal-z3-queries.test.cjs`: 52 test verdi, meno di 1 s: soddisfatto.
- Il mutante T02_select_mut_no_js_map dichiara `dropUnresolved` in modo esplicito: soddisfatto.
- sha di formal/ts-quality/expected.json rigenerati dalle query (cambia solo no_js_map): soddisfatto.
- runTlc usa `path.join(d.cwd, tlaDir)`; il gate esporta `loadData`: soddisfatto.
- Senza suite 27 casi, 184 query, tlaDir formal/tla; con suite 6 casi, 8 query: soddisfatto.
- Errori di --suite (valore, file, JSON, null, chiavi, assoluto, `..`) danno exit 2 con il nome: soddisfatto.
- rules.cjs congelato in profondità con tabelle e prefissi attesi: soddisfatto.
- keptModel coincide con C9 su tutte le 4608 combinazioni: soddisfatto.
- Le 8 query con z3 vero danno l'esito atteso (skip se mancano gli strumenti): soddisfatto.

## Azioni e motivi

- Aggiunto: `dropUnresolved` in formal/ts-quality/queries.cjs. Motivo: il mutante nascondeva un secondo cambio (unresolved senza REL_JS_TO_TS); il ternario su noJsMap è sparito.
- Cambiato: sha di no_js_map in expected.json. Motivo: il testo della query è cambiato; ordine e campi uguali.
- Cambiato: `path.join(d.cwd, tlaDir)` in formal/gate.cjs. Motivo: portabilità del separatore.
- Aggiunto: `loadData` agli export del gate. Motivo: il test lo carica direttamente.
- Aggiunto: tests/formal-ts-quality.test.cjs con dipendenze finte; mai java né gate predefinito; z3 vero una sola volta. Motivo: eseguito sotto mutazione, deve restare sotto 2 s.

## Che cosa hanno trovato i modelli

- TLC: 6 casi in circa 13 s (QR_SAFE 281984 stati, 6,4 s); nessun difetto nuovo nel progetto della ricevuta.
- M1 riproduce D-check in 5 stati.
- M4 mostra che senza runner nell'impronta il riuso attesta un runner mai eseguito.
- Z3: 8 query sotto 1 s, safe unsat al primo giro.
- Il mutante no_ts_ext riproduce D5.
- Scoperta: la sola mancanza della mappa .js verso .ts è innocua se un import non risolto tiene il test, quindi la regola «non risolto si tiene» è la vera protezione.

## Duplicazioni motivate

- 1a99d9662c0c: lettore SMT dei test, simile a quello di `tests/formal-z3-queries.test.cjs`; ogni file di test si legge da solo, senza moduli condivisi.

Dryer: 1 coppie toccate, 1 motivate, 118 non toccate, log ffc123a91a04
