# 02_rapporto - rapporto finale della verifica formale (PR 21)

Run `.icm/formale-finale/run.json` (runId `formale-finale-001`). Comandi dalla root. Dipende da `01_mutanti`.
Input: `../input/decisione.md` (punto 3, criterio 02), `../01_mutanti/output/formale-finale-001/handoff.md` e
`../../../formal/properties.json` (sola lettura, riferimento del confronto).

## Scopo
`docs/Caronte_Verifica_formale_Rapporto.md` chiude il piano di verifica formale: elenca T01-T32 con i valori di
`formal/properties.json`, dichiara le piattaforme non qualificate, dichiara il CRAP di `install()` come preesistente e
riporta i sopravvissuti motivati e il conteggio di quelli su codice precedente al piano dalla fase 01.
`tests/formal-report.test.cjs` legge il rapporto e `formal/properties.json` e fallisce se un caso manca, risulta in piu
o diverge.

## Chi scrive cosa
- implementazione-haiku: `docs/Caronte_Verifica_formale_Rapporto.md`, `tests/formal-report.test.cjs`, handoff
  `output/formale-finale-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore: revisione del diff e verify.

## Ricevuta di qualita
Assente per scelta: la fase produce un documento e un test, nessun file di codice, quindi crapper e mutator non hanno
codice toccato da misurare.

## File esatti
Solo gli outputs del manifest. `formal/properties.json` non e un output: se il rapporto e properties.json divergono per
un dato reale, fermarsi e chiedere invece di correggerlo.

## Test mirati
`node --test tests/formal-report.test.cjs`

## Criteri
T01-T32 tutti presenti e uguali a `formal/properties.json`; piattaforme non qualificate dichiarate; CRAP di `install()`
dichiarato preesistente; sopravvissuti della fase 01 riportati con motivo; il test fallisce su un caso tolto o alterato.
Verify: `node --test tests/formal-report.test.cjs`.

## Arresto
Fermarsi quando il test mirato passa; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
