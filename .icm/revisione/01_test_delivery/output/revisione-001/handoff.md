# Handoff 01_test_delivery

## C1 - FSR e HOME_PRIVATE (tests/isolation-enforce.test.cjs, tests/web-rule.test.cjs)
- Nome FSR aggiornato a `mcp__fsr__search_capabilities` nel test (3), nel test (5) e in web-rule (e).
- Test (3): consentiti i sei strumenti di sola lettura, negati submit/discover/publish_capability.
- Nuovo test (REV): Read/Grep/Glob su HOME_PRIVATE (via os.homedir()) negati con "dati privati dell'utente"; skills/x/SKILL.md e src/a.js consentiti.
- Non provato: nessuna esecuzione dei test prima del check (l'esito e' nella ricevuta del check).

## C2 - applyIsolated (tests/isolation-candidate.test.cjs)
- (a) report dentro la copia candidata rifiutato, repo invariato, nessun apply.json.
- (b) receipt.runId alterato: status != 0, nessun APPLIED/NOOP/RECOVERED, repo invariato. Non distinto se il rifiuto viene dalla firma o dal controllo runId.
- (c) frozen.json con other.txt fuori da spec.files: errore /fuori dal piano/, repo invariato.
- (d) Percorso integrale di check ("Il candidato e' cambiato durante il check") NON provato: testato solo deriveVerifyCopy(...).candidateDigest uguale al congelato e diverso dopo la modifica del candidato.
- delivery.cjs non modificato.
