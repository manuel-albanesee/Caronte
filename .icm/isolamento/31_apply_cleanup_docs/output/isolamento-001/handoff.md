# Handoff fase 31

File modificati: tests/isolation-candidate.test.cjs (8 test nuovi + controllo residui), docs/Caronte_Dossier_Accettazione_Isolamento.md (righe V02, V03, V10).

Esito per criterio:
- C1: scritti i test V03 apply (APPLIED con M/A/D, indice invariato, apply.json, copia rimossa; NOOP; head-cambiato), V02 (report con digest alterato, criterio mancante/sconosciuto, verdict diverso, senza --confirm), V10 (discard, discard/apply su piano non isolato, enforce-worker nega apply/discard). Esito di esecuzione: vedi ricevuta del check.
- C2: righe V02, V03, V10 del dossier aggiornate; la classe e SIMULATO, nessuna attestazione reale nuova.
- C3: nessuna cartella residua nella radice temporanea verificata da un test in coda.

Difetti trovati in delivery.cjs: nessuno osservato (non ho potuto eseguire node --test, solo il check).
Nota: l'alterazione del report "dopo la firma" non e raggiungibile da CLI perche apply firma il report in lettura; coperte le alterazioni di contenuto.
