# Handoff 03_policy-integration

## Aggiunto
- `.claude/settings.json`: `CARONTE_LIGHT=off`, solo per questo repository (non distribuito).
- `.claude/routing/policy.json`: blocco `lightPath` con le soglie confermate (balanced 4 file/2 di codice, strict 2/1).
- Metadati di INPUT `LAVORO_LEGGERO` e `RIMEDIO`.
- `tests/policy.test.cjs`: 25 test, tutti in coda; nessuna asserzione esistente cambiata.

| Criteri | Test |
|---|---|
| c1 | T1-T6, T11-T13, T15 |
| c3 | T9 |
| c4 | T10, T15 |
| c5, c6 | T7, T16, T19 |
| c7 | T14 |
| c9 | T17 |
| c11 | T18 |
| c8 | test in-process su load, checkModel, checkWriteLimits, routingHint, inputMetadata, validate |

## Modificato
- `checkRouting` e l'hook del brief passano dal gate del percorso leggero dopo i limiti di scrittura.
- Funzioni lunghe divise per stare sotto CRAP 10, a comportamento invariato: `load`, `checkWriteLimits`, `routingHint` (policy.cjs); `inputMetadata`, `writeContext`, `validate` (hook).
- Testi cambiati: il messaggio «manca ICM_RUN/ICM_STAGE» ora indica anche il percorso leggero; il suggerimento di `routingHint` cita la stessa scelta.

## Corretto
- Ordine delle chiamate: una delega negata dai limiti di scrittura non lascia un `light.json` (T18).

## Motivi
- Il repository di Caronte usa sempre la catena ICM: per questo il percorso leggero è spento qui e acceso nella configurazione distribuita.

## Comandi ed esiti (orchestratore)
- `node --test tests/policy.test.cjs tests/light-path.test.cjs`: 123 riusciti, 0 falliti.
- crapper: massimo 9 (`stageContext`) sulle 40 funzioni toccate.
- mutator, primo giro: 157 sopravvissuti e 128 non coperti su 555, ricevuta rifiutata. Secondo giro: 127 e 94 su 550, rifiutata per 2 sopravvissuti nel codice toccato. Terzo giro: 125 e 94 su 550, 331 uccisi, ricevuta valida.
- `quality-receipt.cjs check`: exit 0.
- `delivery.cjs check`: non eseguito, le modifiche sono avvenute nel clone candidato. I test sono coperti dal comando sopra e dal verify.
- Suite completa: non eseguita in questa fase (spetta alla 06).

## Mutanti
- Nessun sopravvissuto nel codice toccato e nessuna equivalenza da motivare. I 125 sopravvissuti e i 94 non coperti sono in funzioni preesistenti che la fase non tocca.

## Dryer
Dryer: non controllato (ricevuta v1); misura manuale: 95 coppie nel repository, 0 nei file di produzione della fase, 3 con `tests/policy.test.cjs`.
- 502-506 con `tests/rtk-allow.test.cjs` 19-23 e con `tests/dependencies.test.cjs` 12-16: nuove. Motivo: helper di 5 righe che crea una cartella temporanea; ogni file di test resta autonomo.
- 39-49 con `tests/web-rule.test.cjs` 17-25: preesistente, codice non toccato.
- La misura diventa verificata con la ricevuta v2 (qualita-veloce, fase 04).

## Limiti e voci da verificare
- I test sono stati scritti dopo il codice: l'esito rosso iniziale non è stato misurato. Per gli ultimi due mutanti il rosso è stato mostrato applicando la mutazione.
- P5 verificata da T17: l'ambiente dell'hook arriva al gate.
- Il test del banco di prova resta da sistemare nella fase 04 e qui non è stato né eseguito né toccato.
- Un rimedio ammesso dal gate ma negato da `authorize` lascia aperto un `light.json`: si può ripetere con lo stesso piano, un altro piano è rifiutato.
- Una soglia `strict` personalizzata sostituisce l'intero oggetto: senza `maxCode` il percorso leggero è sempre negato.
- `tests/light-path.test.cjs` cambierà per Windows (W1): la ricevuta si rigenera in qualita-veloce, fase 04.

# Rivalidazione qualita-veloce-001 (2026-12-26)

Ricevuta rigenerata in v2, base `f23a33a50e64419b6349bbb295421c3aba1886c2`, perché qualita-veloce 03b ha cambiato `tests/light-path.test.cjs` (W1) e la ricevuta precedente era v1.
- File misurati: `policy.cjs`, `validate-agent-brief.cjs`, `tests/policy.test.cjs`. `tests/light-path.test.cjs` è un input di questa fase: resta nel comando di test ed è misurato in 02.
- crapper: nessuna funzione toccata a 10 o più. Restano sopra soglia funzioni preesistenti e non toccate (per esempio `checkFsr`, `stopCheck`, `workTree`), poco coperte da questi due test.
- mutator, righe toccate: `policy.cjs` 101 eliminati su 101, `validate-agent-brief.cjs` 56 su 56, 0 timeout. I 94 siti non coperti (76 e 18) sono in funzioni non toccate.
- Mutanti: nessun sopravvissuto.

Dryer: 2 coppie toccate, 2 motivate, 96 non toccate, log 1478f11b6976
- be9168d9569a (`tests/policy.test.cjs:502-506`, `tests/rtk-allow.test.cjs:19-23`) e 50ec43cc282e (`tests/dependencies.test.cjs:12-16`, `tests/policy.test.cjs:502-506`): helper di cinque righe per una cartella temporanea. Le suite sono autonome.

## Giro completo (2026-12-26, 07:01 - 07:32 UTC)
- Perché: la ricevuta precedente era incrementale e decade quando cambia un altro file di codice del repository; la correzione F1 a `install.cjs` l'ha fatta decadere. Codice di questa fase invariato. In modalità completa la ricevuta non dipende più dagli altri file.
- mutator su tutto il file: `policy.cjs` 244 eliminati, 97 sopravvissuti, 76 non coperti su 417; `validate-agent-brief.cjs` 87, 28, 18 su 133; 1 timeout. Sopravvissuti e non coperti sono tutti in funzioni non toccate; nel codice toccato nessuno.
- La riga Dryer sopra è quella di questo giro: stesse 2 coppie, stessi motivi.
