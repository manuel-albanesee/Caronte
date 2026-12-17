# Riferimento upstream: Microsoft eXecution Container (MXC)

Repository upstream: https://github.com/microsoft/mxc

Clone locale usato per l'osservazione: `/home/user/microsoft/mxc`, ultimo commit `bdced11` del 2026-12-16 ("[IsolationSession] Test wxc-exec and the C ABI at a console (#2004)"). Stato letto il 2026-12-17.

## Scopo di MXC

MXC è un sistema di sandbox per l'esecuzione di codice non attendibile su Windows, Linux e macOS. Espone più backend di contenimento, tra cui:

- ProcessContainer (tier BaseContainer su Windows);
- IsolationSession;
- WSLC;
- Bubblewrap (Linux);
- altri backend indicati nel repository.

Sono previsti SDK per Rust, .NET e Node.

## Perché serve a Caronte

Caronte intende isolare i subagenti (vedi `docs/Caronte_Analisi_Funzionale_Isolamento_Subagenti.md` e `docs/Caronte_Piano_Implementazione_Isolamento_Subagenti.md`). MXC è il candidato per questo contenimento.

Il problema noto è documentato in `docs/Caronte_Evidenze_P1_MXC.md`: con la policy UI di default (`UiPolicy.Disable = true`) il figlio `node.exe` lanciato nel ProcessContainer termina con 0xC0000142 (STATUS_DLL_INIT_FAILED). Con `Disable = false` Node parte, mentre filesystem, ambiente e rete restano negati nei controlli. La causa precisa non è ancora confermata: l'ipotesi più forte è l'inizializzazione di user32 tramite `ConvertToGui`. Le varianti di policy UI granulari (fase 05) non sono ancora state eseguite sull'host di riferimento.

## Stato upstream osservato

- Data di osservazione: 2026-12-17.
- Ultimo commit: `bdced11`, 2026-12-16.
- Sviluppo attivo su IsolationSession, PTY di ProcessContainer, `wxc-exec` e matrici CI.

## Come riprodurre il problema

1. Clonare il repository: `git clone https://github.com/microsoft/mxc`.
2. Compilare dalla root con `build.bat` (Windows) oppure `build.sh` (Linux/macOS), secondo l'host.
3. La sonda di Caronte è in `tools/mxc-probe/` del repository Caronte, non in upstream. Dalla root di Caronte, su Windows con `dotnet` e rete per il restore NuGet, eseguire:

   ```
   node --test tests/mxc-probe.test.cjs
   ```

   Il test compila la sonda, esegue i casi A-E e N1-N9 e scrive `matrix.json`. Si salta con motivo se il sistema non è win32, manca `dotnet` o il backend non è supportato.

## Decisione sul codice

Il codice upstream non si modifica da Caronte finché lo sviluppo upstream è attivo. Eventuali correzioni vanno proposte upstream oppure in un fork dedicato. Il solo file aggiunto in questa fase è questo documento.

## Nessun segreto

Il documento non contiene token, credenziali o valori reali dell'ambiente.
