# 05_ui_granulare — policy UI granulari di MXC per il figlio Node, PowerShell nel container

Scopo: capire se Node può partire nel ProcessContainer MXC senza usare `UiPolicy.Disable = false` in blocco, mantenendo bloccati clipboard, iniezione di input e oggetti UI esterni. Provare anche PowerShell nel container. Prosegue la fase 04 (causa del 0xC0000142: `ConvertToGui` negata dalla policy UI di default).

Fatti (da `docs/Caronte_Evidenze_P1_MXC.md`, da leggere per intero):
- Host Windows 11 build 26200, utente non admin, .NET SDK 10 (sonda su .NET 8 con RollForward Major), Node 25.8, `Microsoft.Mxc.Sdk` 1.2.0.
- Con UI di default (`Disable = true`) Node esce 0xC0000142 (N1–N8). Con `Ui = new UiPolicy { Disable = false }` (N9) Node parte e restano negati file esterno, variabile del genitore, rete loopback.
- `MxcContainer.Probe` elenca `UiCapabilities` tutte true: CanBlockClipboardRead/Write, InputInjection, InputMethodChanges, ExternalUiObjects, GlobalUiNamespace, DesktopSwitching, LogoffOrShutdown, SystemParameterChanges, DisplaySettingsChanges. Sono capacità disponibili, non lo stato applicato in N9.
- Il README dell'SDK dice che clipboard e iniezione di input hanno policy separate. La sonda attuale non le imposta.
- Il loader CJS di Node fa `lstat` su `C:\` (EPERM): lo script va caricato con `-e "eval(require('fs').readFileSync(...))"`.
- Eseguire `.exe` da temp è bloccato su questo host: `UseAppHost=false`.

Esito atteso:
1. Leggere i tipi reali di `UiPolicy` nell'SDK 1.2.0 (README del pacchetto NuGet, XML doc o reflection) e riportare i campi granulari e i loro default. Nessuna supposizione: citare la fonte.
2. Estendere `tools/mxc-probe/Program.cs` con varianti aggiuntive in una sola esecuzione: N10..Nk = Node con `Disable=false` e ogni restrizione granulare disponibile impostata al valore più restrittivo; varianti con singola restrizione per capire quale serve a Node. Dove possibile verificare dall'interno che clipboard, iniezione input e oggetti UI esterni siano davvero negati (prova negativa osservata, non solo configurata). Se non verificabile dall'interno, registrare "configurato, non verificato".
3. Casi PowerShell (`powershell.exe` e, se presente, `pwsh.exe`) con la stessa policy base e con la migliore policy UI trovata: lettura input, scrittura output, scrittura negata, file esterno negato, variabile del genitore assente. Registrare exit code ed eventuali blocchi.
4. Ripetere V04/V05 con Node nella configurazione migliore: file esterno, variabile del genitore, rete loopback negati.
5. Aggiornare `tests/mxc-probe.test.cjs` in modo che registri le nuove varianti in `matrix.json` senza asserire quelle ancora aperte, e asserisca i controlli negativi per ogni variante in cui Node parte. Salta con motivo se non win32, senza `dotnet` o backend non supportato.
6. Aggiornare `docs/Caronte_Evidenze_P1_MXC.md` con una sezione per la fase 05: tabella delle nuove varianti, configurazione minima che fa partire Node, cosa resta bloccato, cosa NON è attestato. Separare osservato da dedotto. Scrivere l'handoff in `.icm/isolamento/05_ui_granulare/output/isolamento-001/handoff.md` con la decisione raccomandata (adottare o no la configurazione) e i rischi residui.

Fuori scope: modifiche a `isolation.cjs` e ad altri moduli, MCP/P4, Windows Sandbox, installazioni o impostazioni dell'host, UAC, modalità Allow/permissive, tier AppContainer.
Sicurezza: solo fixture sintetiche in cartella temporanea; nessuna lettura di dati reali dell'utente; la sonda non deve interagire con la clipboard o l'input reali oltre a un token fittizio.
Stop: test mirato verde (skip motivati) e sezione di report scritta. Al massimo due correzioni dopo la prima esecuzione, poi riporta con le evidenze raccolte. Nessun bin/obj nel repository.
