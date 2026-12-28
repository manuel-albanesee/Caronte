# Decisione: Java da tools.java e root con le maiuscole su disco

Prodotta da decisione-opus, trascritta da architetto-icm senza modifiche di merito. Base Git f905118d.
Revisione 2: D3 e D4 ristrette dal coordinatore a una modifica più piccola (brief del 2026-12-28); D1, D2 e i limiti restano.
Sintomo (timeline del proprietario): con Java 21 nel PATH `caronte install-project --verify` riporta `formal.java: "missing"` con il warning Java; aprendo il progetto da `C:\git\TEST` invece di `C:\git\test` riporta `changed: [".mcp.json", ".claude/settings.local.json"]` e `verified: false`.

## Decisioni
- **D1.** `formal-setup.cjs:8` legge `java` dal primo livello di `tools.check()`, ma il check vero lo dà in `tools.java` (percorso o null, `tools/formal-tools/formal-tools.cjs:243`). Si legge da lì.
- **D2.** `canonicalRoot(target, real = fs.realpathSync)` in `repository-setup.cjs`, esportata: `a = real(target)`; `n = real.native(target)`, se lancia si resta su `a`; restituisce `n` solo se `n` differisce da `a` per sole maiuscole, altrimenti `a`. Motivo: `realpathSync` su Windows conserva le maiuscole digitate, e i percorsi assoluti in `.mcp.json` e `settings.local.json` cambiano; `native` senza condizione trasformerebbe le unità mappate in UNC.
- **D3.** `canonicalRoot` si usa solo in `install.cjs` (righe 98, 99, 311 di f905118d) e in `ecc-setup.cjs:47` per `entry.projectPath`. Motivo: `install` rende già canonica la root e `installFromCheckout`, `updateProject` e `update-cli` passano da lì, quindi i percorsi scritti nascono tutti dentro `install`; a `ecc-setup.cjs:47` invece `root` ha ora le maiuscole del disco e un `projectPath` registrato con altre maiuscole non sarebbe più riconosciuto. `registeredEcc` (complessità 16) si divide in funzioni piccole senza cambiare comportamento, per stare sotto CRAP 10. `auto-update.cjs`, `rollback.cjs`, `update-cli.cjs` ed `ecc-setup.cjs:157` restano come in f905118d.
- **D4.** I test mirati stanno in un file nuovo e veloce, `tests/install-verify.test.cjs`: `canonicalRoot` (i tre casi di D2), stessa cartella aperta con altre maiuscole, `planFormal` con la forma vera di `check()`, registro dei plugin ECC (`installed_plugins.json`) con `projectPath` scritto con altre maiuscole. `tests/repository-setup.test.cjs` resta come in f905118d. `tests/install-distribution.test.cjs` cambia solo nel finto check di `F09 T19: TLA+ e Z3...` (java dentro `tools`) e resta fuori dalla ricevuta di qualità e da `--tests`: con lui la ricevuta richiede oltre 30 minuti (28 secondi a giro per mutante).

## Limiti
- I nomi corti 8.3 restano come sono.
- Chi ha installato da una grafia diversa da quella su disco vede una volta sola i due file da cambiare, e `install-project` li riscrive.
- In `auto-update.cjs` (`installFromCheckout`, `updateProject`) il confronto con la cartella del kit resta quello di f905118d; il rifiuto della cartella del kit con altre maiuscole arriva dal controllo dentro `install`.

## Criteri di accettazione
- **C1.** Con Java >= 11 `planFormal` dà `'present'` senza warning; senza Java `'missing'` con warning.
- **C2.** Su Windows installare da una grafia e verificare da un'altra dà `changed` vuoto.
- **C3.** Su Linux nessun cambio.
- **C4.** Il confronto con la cartella del kit in `install` usa `canonicalRoot` su entrambi i lati.
- **C5.** CRAP sotto 10 sulle funzioni toccate, `registeredEcc` e le sue parti comprese, salvo il debito `install` (funzione `install` di `install.cjs`); nessun mutante sopravvissuto non motivato.
- **C6.** `auto-update.cjs`, `rollback.cjs`, `update-cli.cjs` e `tests/repository-setup.test.cjs` identici a f905118d; ricevuta di qualità con `--tests tests/install-verify.test.cjs`.
