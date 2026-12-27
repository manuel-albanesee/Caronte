# PR 21: chiusura del piano di verifica formale

Decisione prodotta da decisione-opus il 27/12/2026, ridotta dopo aver trovato la causa del punto 1.

1. Git muto su Windows: la ripetizione automatica (`gitRead`) è stata tolta. La causa era in un test della PR 9 che fermava processi altrui; è corretta nella PR 14 (`.icm/formale-processi`).
2. `01_mutanti`: soli test per i sopravvissuti veri del giro completo di crapper e mutator. Gli equivalenti si motivano nel rapporto.
3. `02_rapporto`: documento finale e test che lo confronta con `formal/properties.json`.

## Criteri
- 01: ogni sopravvissuto del giro completo su righe del piano è ucciso da un test oppure motivato nel rapporto; quelli su codice precedente al piano sono contati e dichiarati.
- 02: T01–T32 tutti presenti e uguali a `formal/properties.json`; piattaforme non qualificate dichiarate; CRAP di `install()` dichiarato come preesistente.
