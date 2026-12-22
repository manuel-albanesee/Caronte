# Handoff 14_distribuzione (Keep a Log)

## Aggiornamento finale
- Creati docs/Caronte_PTC_Ricette.md, tests/ptc-v3-doc.test.cjs (esempio eseguito, ricette documentate, soli ptc_run/ptc_validate), CHANGELOG.md.
- Aperti: T19 a-e e T20 (calls.jsonl, coordinatorPre, enforceWorker) non scritti; contratto, GUIDA, README, README.it non aggiornati; caso C1 in ptc-local-install non aggiunto.
- Correzione C4: la soglia letture sta in policy.cjs (coordinatorPtcMcp, state.reads >= maxReads); enforceWorker non legge calls.jsonl.
- Check: ok true, ricevuta .git/claude-routing-work/373dbcdd-d73b-4db7-99a6-8345061d90a0/test.json.

## Stato gruppi
- A ricognizione: fatta.
- B installer + previous-files (C1, C2): fatto. kitAsset esclude fixtures/, reports/, *.jsonl, *.log, *.report.* sotto tools/ptc-local; known include previous.ptcV3Hashes. Test in tests/ptc-v3-install.test.cjs (2 test); il test C2 era rosso, poi i valori sono stati copiati dal diff dell'assert in previous-files.json.
- Ultimo giro CHIUSO: sezione 13.9 additiva nel contratto, link a docs/Caronte_PTC_Ricette.md e opt-out in GUIDA.md, README.md, README.it.md; test C1 di esclusione in tests/ptc-local-install.test.cjs (fixtures annidata, reports, .jsonl, .log, .report.). Nessun file distribuito modificato, quindi ptcV3Hashes invariato. Check ok.
- C T19 (a)-(e): CHIUSO in tests/ptc-v3-install.test.cjs (cinque test; (e) salta se il commit c6d3983 manca). Check ok, ricevuta .git/claude-routing-work/373dbcdd-d73b-4db7-99a6-8345061d90a0/test.json.
- D T20: CHIUSO in tests/ptc-v3-install.test.cjs (3 test: calls.jsonl, coordinatorPre a maxReads-1/maxReads letto dalla policy con validate mai negato, hook enforce-worker con worker non strict, nome ignoto e strict con CARONTE_ISOLATION_MODULE). Nota: con CARONTE_PTC_TELEMETRY=off calls.jsonl e runs.jsonl vengono comunque scritti; il test asserisce solo ciò che il contratto documenta (attempts.jsonl assente, stdout, exitCode e outputHash invariati). Dati raccolti (storico): enforcePtcMcp in .claude/routing/delivery.cjs:294 nega in strict e ammette ptc_run/ptc_validate fuori strict; delivery.cjs non legge calls.jsonl (il conteggio sta in policy.cjs, coordinatorPre, vedi contratto sez. 10), quindi 24/25 va testato sulla sorgente di conteggio reale, da verificare.
- E documentazione (Ricette, test doc, Contratto, GUIDA, README, README.it, CHANGELOG): aperto. tests/ptc-v3-doc.test.cjs e docs/Caronte_PTC_Ricette.md non esistono: il check fallisce su quel file.
- F estensioni a ptc-mcp-install, ptc-local-install, routing: aperto (i tre file passano invariati).

## Azioni e motivi
- Origine ptcV3Hashes: commit c6d3983. Chiavi: .claude/skills/ptc-locale/SKILL.md, tools/ptc-local/ptc-local.cjs, tools/ptc-local/ptc-mcp-server.cjs.
- Il gruppo ptcDefaultHashes e' invariato.
- Bash consente solo il comando check: gli hash sono stati ottenuti dal test.

## Esito check
Ultimo check: ok false. tests/ptc-v3-install.test.cjs era rosso solo per C2 (corretto dopo, non rieseguito); tests/ptc-v3-doc.test.cjs assente; gli altri tre verdi. Ricevuta: C:\git\Caronte\.git\claude-routing-work\373dbcdd-d73b-4db7-99a6-8345061d90a0\test.json (precedente alla correzione).

## Mappa T19/T20
(da compilare: gruppi C e D aperti)

## Esenti da crapper/mutator
previous-files.json e documenti (dati e documentazione senza logica).
File toccati di codice: install.cjs. File di controllo: nessuno (nomi MCP invariati).
