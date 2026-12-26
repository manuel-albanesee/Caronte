# Handoff fase 01_test (formale-verifica)

REVIEW_ID: 4a94e6f6-6877-404e-954e-e763bc5211ce

## Esito

- `formal/properties.json` aggiornato: `F04.casi.T12` con 3 voci `{file,test}`, `F09.casi.T01` con 5 voci `{file,test}`. Nessun campo `difetto`. T30 invariato; T10, T11, T19, T21, T22 restano vuoti. Newline finale conservato.
- `validateProperties(...)` stampa `[]`.
- Test mirati dei due file: 8 pass, 0 fail (3 test T12 + 5 test T01).
- Nessun altro file modificato. Nessun commit.

## Copertura per criterio

- F04 T12, piano in ambito: CLI e MCP ptc_run danno lo stesso stdout; ptc_validate non legge i dati. Voce in properties.json.
- F04 T12, piano fuori ambito: CLI lo esegue, MCP run e validate danno E_SCOPE. Voce in properties.json.
- F04 T12, strict: diniego identico per ogni piano, per run e validate, in processo e via hook. Voce in properties.json.
- F09 T01: nessun diniego della base diventa permesso. Voce in properties.json.
- F09 T01: ogni permesso della base revocato è elencato con motivo. Voce in properties.json.
- F09 T01: ogni voce di REVOCATI è osservata davvero. Voce in properties.json.
- F09 T01: la fixture non è vuota e corrisponde alle righe. Voce in properties.json.
- F09 T01: il comparatore segnala un diniego diventato permesso sintetico. Voce in properties.json.

## Log azioni e motivi

- T12: CLI e MCP danno lo stesso stdout; validate non legge dati; in strict il diniego è identico. Il server MCP usa process.cwd(), quindi il test fa chdir solo durante la chiamata.
- T01: circa 44 righe congelate dalla base a5e3d1c; il conteggio è sulle righe reali della fixture. Nessun diniego diventato permesso. Permessi revocati solo per i profili con Bash e per il coordinatore, come voluto dalla PR 24. La PR 26 aggiunge solo un avviso e non cambia decisioni.

## Qualità

- crapper, dryer e mutator non applicati: il diff tocca solo `tests/` e JSON, nessun codice di produzione.
- Dryer: non applicato (nessun codice di produzione nel diff).

## Diff

- `formal/properties.json` (righe aggiunte in F04.casi.T12 e F09.casi.T01).
- `.icm/formale-verifica/01_test/output/formale-verifica-001/handoff.md` (questo file).
