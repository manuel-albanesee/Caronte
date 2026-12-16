# Handoff 02_correzioni_backend

Punti realizzati (con test di regressione; non eseguiti da me, solo dal check finale):
1. isolation.cjs: CONIN$/CONOUT$ riservati, nomi 8.3 rifiutati. Test in tests/isolation.test.cjs.
2. isolation.cjs: SECRET_PATH esteso (.git-credentials, .docker, .kube, kubeconfig, tfvars/tfstate, service-account json, .yarnrc.yml; .env.example consentito). Test.
3. isolation.cjs: cleanGitEnv esportata; git() con ambiente pulito, fsmonitor off, hooksPath nullo, literal-pathspecs. isolated-delivery la riusa. Test.
4. isolated-delivery.cjs: acquireRepoLock sostituisce il lock stale con rename e verifica del contenuto; ripristino se catturato un lock nuovo. Test.
5. isolated-delivery.cjs: applyCandidate BLOCCATO parametri-non-validi con allowedWrite vuoto e file in scope. prepare() dei test ora passa allowedWrite. Test.
6. isolated-delivery.cjs: validateReceipt con expectedRunId opzionale. Test.
7. isolate-cli.cjs: messaggio di disable con chiavi rimosse, CARONTE_ISOLATION_TOOLS che resta, avviso di riavvio. Test in tests/isolate-cli.test.cjs.
8. Dossier: bozza rimossa, V10 corretta, V07 con classe definita, conteggi 305/303/2, 322/315/7, 305/301/4 chiariti, sezione Fughe note e accettate, descrizione disable allineata, voci obsolete tolte.

Non realizzati: nessuno. Nessun file di guardia, hook o policy toccato.
