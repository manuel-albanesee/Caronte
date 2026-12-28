# Handoff 01_codice (verify-java-maiuscole-001)

Dryer: 0 coppie toccate, 0 motivate, 167 non toccate, log 04357283829f

## Log di azioni e motivi
- formal-setup.cjs: Java letto da `tools.java`. Motivo: il vero check lo restituisce lì; il finto check del test aveva la forma sbagliata e nascondeva l'errore.
- repository-setup.cjs: `canonicalRoot`, maiuscole del disco solo se la differenza è di sole maiuscole. Motivo: su Windows realpathSync conserva quelle digitate; la variante native trasformerebbe un'unità mappata in UNC.
- install.cjs: root e cartella del kit passano da `canonicalRoot`.
- ecc-setup.cjs: projectPath del registro confrontato con `canonicalRoot`; `registeredEcc` divisa in funzioni piccole, stesso comportamento.
- Primo giro con modifiche anche in auto-update, rollback e update-cli: tolte, perché tutti passano da `install`.
- tests/install-verify.test.cjs: file veloce, così il mutator dura un minuto invece di mezz'ora.

## Mutator
Nessun sopravvissuto nelle funzioni toccate, salvo `install`.

## Debito accettato
`install` in install.cjs: CRAP oltre il limite e mutanti sopravvissuti già prima. Qui cambiano due righe.

## Analisi statica
0 problemi nuovi. Vecchio, dentro `install`: 7f5db1369df70f82 (ternario annidato).

## Limiti
- Il test delle maiuscole è saltato su Linux; gira su Windows nella CI.
- Gli hook del kit non sono attivi nel container: niente `delivery.cjs check`.
