# Handoff fase 22_enforce_worker

Diff: nuovo file tests/isolation-enforce.test.cjs (nessun altro file di codice toccato).

Casi coperti (isolamento attivo con modulo valido fuori dal progetto, impronta via moduleDigest; hook lanciato come processo):
1. Bash/PowerShell con corpus di bypass (rm -rf, node -e, bash -c, sh -c, python -c, npm test, redirezioni, check del runner senza piano) per ecc:tdd-guide, ecc-tdd-guide, ricerca-haiku, general-purpose: deny.
2. mcp__filesystem__write_file, WebFetch, WebSearch: deny.
3. mcp__fsr__*: consentito.
4. Read/Grep/Glob su .env, .env.local, x.pem, .aws/credentials, .ssh/config: deny; .env.example e file normali: consentiti.
5. Fail-closed: modulo mancante/relativo/inesistente/dentro il repo, impronta mancante/errata, richiesta solo nei settings locali: deny anche per strumenti leciti.
6. ECC nativo con mcp__x: deny in isolamento; senza isolamento invariato; thread principale (senza agent_id) non toccato.
7. Nessuna cartella residua in os.tmpdir() (t.after + verifica).

Esito: node --test tests/isolation-enforce.test.cjs = 7/7 pass.
Difetti trovati in delivery.cjs: nessuno.
Nota: `delivery.cjs check <REVIEW_ID>` risponde "Nessun test mirato autorizzato per questo piano." (nessuna delega attiva con grant.agent per questo worker): ricevuta non prodotta, da generare dall'orchestratore.
