# Handoff fase 09_hardening_consegna

## File
- isolated-delivery.cjs (correzioni 1-7)
- tests/isolated-delivery.test.cjs (test adeguati + 9 nuovi)

## Test
- node --test tests/isolated-delivery.test.cjs: 25 pass, 0 fail
- node --test tests/isolation.test.cjs: 18 pass, 0 fail
- delivery check f7b1c43d-...: "Nessun test mirato autorizzato per questo piano." Nessuna ricevuta emessa dal check; riferimento ricevuta assente.
- Suite completa non eseguita. Non verificato per ogni test che fallisca senza la propria correzione (ablazione non eseguita).

## Scelte
- host.key (32 byte, 0600, flag wx) in stateDir; creata da writeTestReceipt/signReport, solo letta da applyCandidate. Chiave assente o firma errata = BLOCCATO.
- Firma report obbligatoria in applyCandidate; in validateReviewReport solo se passata key.
- .gitattributes/.gitmodules/.gitignore ammessi solo con percorso esatto in allowedWrite.
- nlink>1 rifiutato per ogni file del candidato.
- Cambio di solo modo registrato come 'M' e controllato contro allowedWrite (non osservabile su win32).
- Hook di test: freezeCandidate hooks.afterPatch.
- Rollback: git apply --reverse dalla copia privata; il report di rollback riguarda i file in scope, l'indice puo restare diverso.
- Test esistenti modificati solo per la nuova API: prepare (report firmato, expectedCandidateDigest, criteriaIds, stateDir), V11 ricevuta (opzioni con key e digest attesi; il caso "forged" ora verifica solo valid=false perche la firma precede il controllo digest), V12 report (key, report ri-firmati con signReport, casi criteri vuoti).

## API cambiate
- validateReceipt(receipt, {expectedCandidateDigest, expectedPatchDigest, key}) (prima: (receipt, candidateDigest))
- validateReviewReport(report, {patchDigest, candidateDigest, criteriaIds, key}): criteri attesi o valutati vuoti = non valido
- applyCandidate: nuovi parametri expectedCandidateDigest, criteriaIds, stateDir; nuove categorie chiave-host-mancante, id-non-validi, journal-fuori-cartella; evidenza rollbackVerified
- freezeCandidate({..., hooks}): errore su modifica durante il congelamento
- nuovi export: signReport, loadHostKey, receiptDigestOf
- writeTestReceipt: crea host.key, aggiunge signature
- confinedSpawnSync invariata

## Corretti
1 firma HMAC e digest attesi dal chiamante; 2 criteri dal piano; 3 ID_RE e contenimento journal; 4 copia privata + rollback; 5 digest prima/dopo patch; 6 env GIT_* rimosso, attributesFile/hooksPath nulli; 7 hardlink e solo-modo.

## Residui
- Un worker non confinato dello stesso utente puo leggere host.key: serve confinamento.
- Il worker va terminato prima del congelamento (il controllo prima/dopo rileva ma non impedisce).
- Test dei punti 5-7 su win32: solo-modo saltato.
- Gli hook afterStarted/afterGitApply/afterPatch sono solo per test.
