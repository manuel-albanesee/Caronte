# Evidenze P1: MXC ProcessContainer e il figlio Node (0xC0000142)

Fase ICM `04_evidenze_mxc`. Sonda riproducibile in `tools/mxc-probe/`, test in `tests/mxc-probe.test.cjs`, matrice grezza in `.icm/isolamento/04_evidenze_mxc/output/isolamento-001/matrix.json`. Solo fixture sintetiche (token e variabile fittizi) in una cartella temporanea creata dalla sonda e poi rimossa. Nessun segreto reale.

## Host e versioni

| Voce | Valore |
| --- | --- |
| OS | Windows 11 Enterprise, build 10.0.26200, utente non amministratore |
| .NET SDK | 10.0.401 (runtime della sonda: .NET 8.0.31 con RollForward Major) |
| Node | v25.8.0, `C:\Program Files\nodejs\node.exe` |
| Microsoft.Mxc.Sdk | 1.2.0 (NuGet) |
| Backend | `GetPlatformSupport`: IsSupported, metodi ProcessContainer e IsolationSession. ProcessContainer: tier BaseContainer; capacità CaptureDenials, FilesystemDeniedPaths, FilesystemEnumeratePaths, IngressHostLoopbackAllow, IdentitylessLoopbackProxy |

## Matrice osservata

Policy di base per tutti i casi: filesystem deny-by-default con soli percorsi indicati, rete e UI negate se omesse, nessuna modalità Allow. Nei casi N la cartella output è in lettura/scrittura e la cartella `input` (con lo script di controllo) in sola lettura.

| Caso | Descrizione | Esito |
| --- | --- | --- |
| A | cmd: legge input, scrive in output | exit 0, `result.txt` creato con il token |
| B | cmd: scrittura nell'input (RO) | exit 1, "Accesso negato", file assente |
| C | cmd: lettura di file esterno non concesso | exit 1, "Accesso negato", contenuto non trapelato |
| D | cmd: variabile del genitore | `UNDEFINED` |
| E | curl.exe verso listener locale | exit 7, 0 connessioni al listener |
| N1 | node -e, RO cartella di node.exe | exit -1073741502 (0xC0000142), nessun output |
| N2 | N1 + RO `%windir%` | 0xC0000142 |
| N3 | N1 + RO System32 e SysWOW64 | 0xC0000142 |
| N4 | N1 + ambiente esteso (SystemRoot, windir, SystemDrive reali; ProgramData, ALLUSERSPROFILE, APPDATA, USERPROFILE sulla cartella output; PATH minimo) | 0xC0000142 |
| N5 | N3 + ambiente esteso | 0xC0000142 |
| N6 | `node --version` (solo avvio runtime), come N1 | 0xC0000142 |
| N7 | deny-and-record (Block) su N1 | tier BaseContainer, cattura nativa disponibile, guarded non disponibile: cattura eseguita senza elevazione. Exit 0xC0000142, 3 negazioni (sotto) |
| N8 | N1 + percorsi derivati da N7 | nessun percorso derivabile (insieme vuoto): equivale a N1, 0xC0000142 |
| N9 | N1 con `UiPolicy.Disable = false` | exit 0, stdout `ok`: Node parte |
| N9-check | controlli negativi con Node in N9 | vedi sotto |

Controlli negativi con Node (N9-check, stessa policy di N9): file esterno fittizio `DENIED:EPERM`, variabile del genitore `UNDEFINED`, connessione al listener locale `DENIED:EACCES`, 0 connessioni ricevute dal listener.

## Causa del 0xC0000142

Individuata con prova indiretta ma forte: la policy UI di default (`UiPolicy.Disable = true`) fa fallire l'inizializzazione di una DLL del runtime Node.

Prove:
- N7 (deny-and-record) registra tre negazioni, nessuna su un percorso utile: scrittura su `C:\WINDOWS` (tipo file), lettura di una chiave registro `Console` dell'utente (tipo other), e `ConvertToGui` (tipo ui, accesso unknown). Nessun percorso di lettura mancante: N8 non ha percorsi da aggiungere.
- Ipotesi percorso/ambiente scartate: N2, N3 (System32, SysWOW64, windir leggibili) e N4, N5 (ambiente esteso) non cambiano l'esito. N6 mostra che il fallimento è già nell'avvio del runtime, prima di qualsiasi script.
- `ConvertToGui` è la conversione del thread a GUI fatta all'inizializzazione di user32. cmd.exe e curl.exe non la richiedono e partono; node.exe sì, e viene negata dalla policy UI: da qui STATUS_DLL_INIT_FAILED.
- Prova di controllo: N9 cambia solo la policy UI (`Disable = false`) e Node parte (exit 0, `ok`). Non è stata variata nessun'altra cosa.

Limite: la sonda non ha ispezionato quale DLL fallisca (assunzione user32, coerente con `ConvertToGui`).

## Impostazione UI nella sonda

- Casi base (A-E, N1-N8): `Ui` non impostata, quindi default dell'SDK (`Disable = true`).
- N9: `request.Ui = new UiPolicy { Disable = false }`, nient'altro. Clipboard e iniezione di input hanno policy separate (README SDK) che la sonda NON imposta: restano ai default dell'SDK, non verificati.
- `MxcContainer.Probe` (N7) elenca `UiCapabilities` tutte a true (CanBlockClipboardRead/Write, InputInjection, InputMethodChanges, ExternalUiObjects, GlobalUiNamespace, DesktopSwitching, LogoffOrShutdown, SystemParameterChanges, DisplaySettingsChanges): sono capacità di blocco disponibili sull'host, non lo stato applicato in N9.

## Compromesso di sicurezza e cosa resta da verificare

`Disable = false` allenta la barriera UI del container. Con N9 filesystem, ambiente e rete restano negati (controlli sopra), ma non è provato che le restrizioni UI granulari (clipboard, iniezione input, oggetti UI esterni, namespace UI globale, ecc.) restino attive. Da verificare prima di adottarlo: se esistono policy UI granulari che permettano a Node di partire mantenendo bloccate clipboard/input/oggetti esterni, e quali valori di default valgano in N9.

## Attestato e non attestato

Attestato (riproducibile con la sonda, su questo host):
- A-D con cmd.exe: lettura input, scrittura output, scrittura in input negata, file esterno negato, variabile del genitore assente.
- E: connessione a listener locale non riuscita con curl.exe (nessuna connessione ricevuta).
- Node figlio: 0xC0000142 in N1-N8; parte con UI non disabilitata (N9).
- Con Node in N9: file esterno, variabile del genitore e rete negati (V04/V05).
- Cattura delle negazioni in tier BaseContainer senza elevazione.
- Nota: il loader CJS di Node fa `lstat` su `C:\` (EPERM nel container), quindi `node script.js` fallisce; la sonda carica lo script con `-e "eval(require('fs').readFileSync(...))"`. Rilevante per l'integrazione.

NON attestato:
- PowerShell nel container (non provato).
- IsolationSession (riportato disponibile dal probe, mai eseguito).
- Windows Sandbox: non abilitato (serve admin e riavvio), non verificato.
- Quale DLL esatta fallisca e comportamento con policy UI granulari.
- Tier AppContainer/cattura guarded (richiederebbe UAC: non eseguita).
- Rete verso destinazioni diverse dal loopback; esiti su altri host/build.
- Integrazione in `isolation.cjs` e P4: fuori ambito.

## Rieseguire

Dalla radice del repository, su Windows con `dotnet` e rete per il restore NuGet:

```
node --test tests/mxc-probe.test.cjs
```

Il test compila la sonda con `dotnet run --project tools/mxc-probe -c Release --artifacts-path <tmpdir>` (nessun bin/obj nel repository; `UseAppHost=false` perché l'esecuzione di `.exe` da temp è bloccata su questo host), asserisce A-D e le negazioni dei casi Node che partono, e scrive `matrix.json`. Salta con motivo se non win32, senza `dotnet` o con backend non supportato. Nella consegna ICM: `node .claude/routing/delivery.cjs check 9ef83549-c727-4099-bbd6-b6de4c17f63e`.


## Fase 05: policy UI granulari e PowerShell

Stato: sonda estesa e compilata; varianti NON eseguite su questo host (Windows build 22631, PSEC assente: `MxcContainer` risponde "ProcessContainer requires PSEC", `IsSupported=false`). L'evidenza reale va raccolta sull'host build 26200 con `node --test tests/mxc-probe.test.cjs`; la matrice viene scritta in `.icm/isolamento/05_ui_granulare/output/isolamento-001/matrix.json`.

### Campi reali dei tipi UI (SDK `Microsoft.Mxc.Sdk` 1.2.0)

Fonte: reflection su `~/.nuget/packages/microsoft.mxc.sdk/1.2.0/lib/net8.0/Microsoft.Mxc.Sdk.dll` (script fuori dal repo) e README del pacchetto (nella stessa cartella). Il pacchetto non ha XML doc; il README dice solo che `UiPolicy.Disable` ha default `true` e che clipboard e input injection sono autorizzati separatamente. Il significato dei valori e' dedotto dai nomi, non documentato.

| Tipo | Campo | Valori / default (letto da istanza di default) |
| --- | --- | --- |
| `ContainerRequest.Ui` (`UiPolicy`) | `Disable` | bool, default `true` |
| `UiPolicy` | `Clipboard` | enum `ClipboardPolicy` {None, Read, Write, All}, default `None` |
| `UiPolicy` | `AllowInputInjection` | bool, default `false` |
| `Containment.ProcessContainer.Ui` (`ProcessContainerUiPolicy`) | `Isolation` | enum `ProcessContainerUiIsolation` {Desktop, Handles, Atoms, Container}, default `Container` |
| `ProcessContainerUiPolicy` | `DesktopSystemControl` | bool, default `false` |
| `ProcessContainerUiPolicy` | `SystemSettings` | enum `ProcessContainerSystemSettings` {All, Parameters, Display, None}, default `None` |
| `ProcessContainerUiPolicy` | `Ime` | bool, default `false` |
| `UiCapabilitySupport` | `CanBlock*` (10 bool) | solo capacita' riportate da `Probe`, gia' nel doc |

Non verificato: cosa faccia ciascun valore di `Isolation` e come `UiPolicy.Disable` si componga con `ProcessContainerUiPolicy`; quale policy neghi `ConvertToGui`.

### Varianti aggiunte alla sonda

Filesystem, ambiente e rete restano come N1 (deny-by-default). Per ogni variante in cui il figlio parte la sonda esegue i controlli file esterno / variabile del genitore / rete loopback (caso `<id>-check`).

| Id | Configurazione | Esito |
| --- | --- | --- |
| N10 | `Ui = {Disable=false, Clipboard=None, AllowInputInjection=false}` (N9 con campi granulari espliciti) | non eseguito su questo host (PSEC assente) |
| N11-Container/Atoms/Handles/Desktop | `Ui` di default (`Disable=true`) + `Containment.ProcessContainer.Ui.Isolation=<v>` | non eseguito su questo host (PSEC assente) |
| N12-Container/Atoms/Handles/Desktop | N10 + `ProcessContainer.Ui.Isolation=<v>` | non eseguito su questo host (PSEC assente) |
| P1 / P1d | `powershell.exe -Command`, UI come N10 / UI di default; ro: input, System32, %windir% | non eseguito su questo host (PSEC assente) |
| P2 / P2d | `pwsh.exe` (se nel PATH), come sopra, + ro cartella di pwsh | non eseguito su questo host (PSEC assente) |

Nota: `ProcessContainer.Filesystem/Network` non sono impostati nelle varianti N11/N12; i percorsi restano sulla `ContainerRequest`, come in N1-N9. Se `Containment.ProcessContainer` li ignorasse o li trattasse diversamente, N11/N12 non sono confrontabili con N1: da verificare sull'host 26200.

### Osservato / dedotto / non attestato

- Osservato (fase 04, host 26200, gia' sopra): N1-N8 con UI di default 0xC0000142; N9 (`Disable=false`) fa partire Node, con file esterno, variabile del genitore e rete negati.
- Osservato in fase 05 su questo host: solo build riuscita e test saltato con motivo "backend MXC non supportato: IsSupported=false".
- Dedotto: la configurazione minima che fa partire Node resta N9 fino a esecuzione di N10-N12; se N10 parte con `Clipboard=None` e `AllowInputInjection=false`, N9 equivale a N10 con i default dell'SDK.
- Non attestato: se una configurazione con `Disable=true` e solo `Isolation` diversa faccia partire Node; se PowerShell parta nel container; che clipboard e input injection siano effettivamente bloccati in N9/N10 (la sonda non interagisce con clipboard o input reali).
