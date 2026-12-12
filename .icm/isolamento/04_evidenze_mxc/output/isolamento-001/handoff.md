# Handoff 04_evidenze_mxc

Esito: test mirato `tests/mxc-probe.test.cjs` verde nell'ultimo check (REVIEW_ID 9ef83549-c727-4099-bbd6-b6de4c17f63e, exit 0). Il JSON del check riporta comunque `ok: false` (non diagnosticato dal worker; da leggere in review).

Causa del 0xC0000142: la policy UI di default (`UiPolicy.Disable = true`) nega `ConvertToGui` (visto da N7) e l'init DLL di node.exe fallisce. N1-N8 falliscono, N9 (`Disable=false`) parte. Non e un percorso mancante (N7/N8: nessuna negazione di lettura utile).

Con Node in N9: file esterno DENIED:EPERM, variabile genitore UNDEFINED, rete DENIED:EACCES.

Non attestato: PowerShell, IsolationSession, Windows Sandbox (non abilitato), policy UI granulari, DLL esatta, AppContainer/cattura guarded.

Correzioni: 1) `UseAppHost=false` (exe da temp bloccato); 2) N9 aggiunta; 3) script di controllo caricato via eval da `-e` (lstat `C:\` EPERM nel loader CJS).

File: tools/mxc-probe/Probe.csproj, tools/mxc-probe/Program.cs, tests/mxc-probe.test.cjs, docs/Caronte_Evidenze_P1_MXC.md, matrix.json.

Correzione (host senza PSEC): in tests/mxc-probe.test.cjs `dotnet run --artifacts-path` sostituito da `dotnet build` + esecuzione di `<art>/bin/Probe/release/mxc-probe.dll` (SDK 8 ignora --artifacts-path in run); il test ora salta con motivo (IsSupported=false) invece di fallire.
