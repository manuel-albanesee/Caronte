# Handoff 07_windows_sandbox (P6)

## File
- isolation-sandbox.cjs (nuovo): generatore .wsb, rilevamento passivo, rifiuti.
- isolate-cli.cjs: sottocomando `sandbox-profile <input> <output> [--out]`.
- tests/isolation-sandbox.test.cjs (nuovo), docs/Caronte_Guida_Windows_Sandbox.md (nuova).

## Test
`node --test tests/isolation-sandbox.test.cjs tests/isolate-cli.test.cjs`: 23 pass, 0 fail. Suite completa non eseguita.

## Scelte
- Senza `--out` si usa una cartella temporanea nuova (mai il repo); rimossa se la generazione fallisce.
- File esistente mai sovrascritto (flag wx). Rifiuti = BLOCCATO, exit 78.
- Il repo e rifiutato se coincide con o sta dentro l'input/output (anche antenati); `.git` rifiutato come segmento o contenuto.
- Cartelle ospite fisse sotto Desktop di WDAGUtilityAccount. Nessuna LogonCommand.
- Stato sempre NON_VERIFICATO, anche con WindowsSandbox.exe presente.
- Il tag XML e `vGPU` come da contratto.

## Non attestato
Avvio reale della VM e applicazione effettiva delle opzioni (V16); presenza di Windows Sandbox su questo host non verificata oltre il test iniettato; comportamento con reparse point diversi da symlink/junction.
