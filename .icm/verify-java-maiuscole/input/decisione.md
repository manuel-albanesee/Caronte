# Decisione: Java da tools.java e root con le maiuscole su disco

Prodotta da decisione-opus, trascritta da architetto-icm senza modifiche di merito. Base Git f905118d.
Sintomo (timeline del proprietario): con Java 21 nel PATH `caronte install-project --verify` riporta `formal.java: "missing"` con il warning Java; aprendo il progetto da `C:\git\TEST` invece di `C:\git\test` riporta `changed: [".mcp.json", ".claude/settings.local.json"]` e `verified: false`.

## Decisioni
- **D1.** `formal-setup.cjs:8` legge `java` dal primo livello di `tools.check()`, ma il check vero lo dà in `tools.java` (percorso o null, `tools/formal-tools/formal-tools.cjs:243`). Si legge da lì. Il finto check del test `F09 T19` (`tests/install-distribution.test.cjs`) prende la forma vera.
- **D2.** `canonicalRoot(target, real = fs.realpathSync)` in `repository-setup.cjs`, esportata: `a = real(target)`; `n = real.native(target)`, se lancia si resta su `a`; restituisce `n` solo se `n` differisce da `a` per sole maiuscole, altrimenti `a`. Motivo: `realpathSync` su Windows conserva le maiuscole digitate, e i percorsi assoluti in `.mcp.json` e `settings.local.json` cambiano; `native` senza condizione trasformerebbe le unità mappate in UNC.
- **D3.** La usano `install.cjs` (righe 98, 99, 311), `auto-update.cjs` (125, 126, 149, 150), `ecc-setup.cjs` (47 `projectPath`, 157), `rollback.cjs` 53, `update-cli.cjs` 61. Escluse: `auto-update.cjs:27` e `176`, `ecc-setup.cjs:48`, `repository-setup.cjs:43`, `icm.cjs`.

## Limiti
- I nomi corti 8.3 restano come sono.
- Chi ha installato da una grafia diversa da quella su disco vede una volta sola i due file da cambiare, e `install-project` li riscrive.

## Criteri di accettazione
- **C1.** Con Java >= 11 `planFormal` dà `'present'` senza warning; senza Java `'missing'` con warning.
- **C2.** Su Windows installare da una grafia e verificare da un'altra dà `changed` vuoto.
- **C3.** Su Linux nessun cambio.
- **C4.** Il confronto con la cartella del kit usa `canonicalRoot` su entrambi i lati.
- **C5.** CRAP sotto 10 sulle funzioni toccate salvo il debito `install` (funzione `install` di `install.cjs`), nessun mutante sopravvissuto non motivato.
