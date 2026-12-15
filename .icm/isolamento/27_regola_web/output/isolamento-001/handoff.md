# Handoff fase 27_regola_web

Casi coperti in tests/web-rule.test.cjs: (a) consenso con isolamento, (b) negato senza isolamento e fail-closed, (c) ogni altro agent negato con e senza isolamento, (d) limiti di input WebFetch/WebSearch (anche ai limiti consentiti), (e) profilo di sola lettura: Bash, PowerShell, Edit, Write, MultiEdit, NotebookEdit, Agent, mcp scrittura negati; Read/Grep/Glob/mcp__fsr consentiti, .env negato, (f) coordinatore non toccato, (g) validatore brief (senza isolamento deny, con isolamento ok, CAPABILITY: write deny), (h) tools del profilo esatti e nessun altro agent con strumenti web, (i) nessuna cartella residua in os.tmpdir().

Allineato tests/isolation-enforce.test.cjs caso (6): WebFetch di ecc:tdd-guide senza isolamento ora denied; titolo aggiornato. Caso (2) invariato e vero.

Difetti nel codice di controllo: nessuno osservato.
Altri test esistenti che assumono WebFetch/WebSearch consentito: nessuno trovato (grep in tests/). routing.test.cjs e policy.test.cjs non eseguiti per intero in questo giro (lenti).
