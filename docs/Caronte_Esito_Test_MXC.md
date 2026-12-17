# Esito test MXC (Microsoft eXecution Container)

Branch di lavoro: fase ICM `01_esito_test` del run `mxc-ptc`. Riferimento upstream: `docs/Caronte_Riferimento_MXC_Upstream.md`. Evidenze precedenti su Windows: `docs/Caronte_Evidenze_P1_MXC.md`.

## Avvertenza

I risultati di questo documento sono stati ottenuti su **Linux** in un container, senza Windows. Non dimostrano la fattibilità di MXC su un'istanza Windows e non dicono nulla su ProcessContainer, che è un backend solo Windows. La parte Windows è nel Runbook Windows e resta "DA ESEGUIRE".

## Ambiente reale usato (Linux)

| Voce | Valore |
| --- | --- |
| Kernel | Linux 6.18.44-fc-v2771 (container) |
| Repository mxc | `/home/user/microsoft/mxc`, commit `bdced11` (2026-12-16), sorgenti non modificati |
| Rust | 1.93.1 (rustc 01f6ddf75, cargo 083ac5135): toolchain fissata da `src/rust-toolchain.toml` (canale 1.93), scaricata da rustup. Il cargo di sistema era 1.97.0 |
| Node | v22.23.5 (README di mxc richiede Node 24 o successivo; test Node non eseguiti, vedi sotto) |
| dotnet | assente |
| bwrap (Bubblewrap) | assente |
| lxc / liblxc-dev | assente |
| /dev/kvm | assente |
| rtk | non trovato nel PATH: comandi lanciati direttamente |

## Esecuzione

Comandi lanciati da `/home/user/microsoft/mxc` (build) e `/home/user/microsoft/mxc/src` (test). Solo righe di esito, nessun log completo.

| Comando | Esito | Motivo / note |
| --- | --- | --- |
| `bash build.sh --rust-only` (build release dei pacchetti Linux `mxc-sdk`, `lxc`, `unix_test_proxy`, `mxc_ffi`, `cargo fmt --check`, `cargo clippy -D warnings`) | passato | Build e lint completati ("Rust build complete"). Il file non è eseguibile (`./build.sh` dà "Permission denied"), lanciato con `bash`. Avviso previsto su `liblxc-dev` assente |
| `cargo test -p mxc-sdk -p unix_test_proxy -p mxc_ffi --no-fail-fast` | 3694 passati, 8 falliti, 26 ignorati (somma di tutti i binari di test e doc-test) | Dettaglio sotto |
| unit test `mxc-sdk` (lib) | 2339 passati, 0 falliti, 11 ignorati | Gli ignorati richiedono root con subordinate range o strumenti LXC/Bubblewrap, o girano nella validazione di backend con watchdog esterno: **saltati**, non passati |
| test di integrazione `mxc-sdk` (contratti v0.9/v1.0/v1.1, proxy, state_aware, platform_support, streaming_bubblewrap, streaming_lxc, ecc.) | tutti passati, 0 falliti | Quelli `streaming_bubblewrap` e `streaming_lxc` passano con 20 e 15 test, ma senza bwrap/lxc installati non esercitano il backend reale: provano il codice che non lancia sandbox. Non vanno letti come prova di funzionamento di Bubblewrap o LXC |
| `streaming_processcontainer`, `streaming_wslc`, `isolation_session`, `sandbox`, `streaming` | 0 test eseguiti | Backend Windows: nessun test compilato per Linux |
| `w365_lifecycle` | 8 falliti, 1 ignorato | Fallimento d'ambiente: `Os { code: 97, "Address family not supported by protocol" }` alla creazione di un listener (`execution.rs:31`): il container non supporta IPv6. Stessa causa riprovando con `--features test-support` (richiesto dal target). Non è un difetto di MXC |
| `mxc_ffi` (lib + `tests/ffi.rs`) | 80 + 13 passati, 1 ignorato | |
| `unix_test_proxy` | 14 passati | |
| doc-test `mxc_sdk` | 32 passati | |
| Test dell'SDK Node (`sdk/node`) e suite `tests/` di mxc | non eseguiti | Fuori dal criterio di arresto della fase: richiedono Node 24 e backend (bwrap/lxc) assenti |
| Test .NET (`sdk/dotnet`) | saltati: dotnet assente | Non installato per criterio di arresto |
| Test con backend Bubblewrap, LXC, KVM, ProcessContainer, IsolationSession, WSLC | saltati: backend assenti o solo Windows | Mai conteggiati come passati |

Conteggio complessivo: **passati 3694, falliti 8, saltati/ignorati 26** (più le suite non eseguite elencate sopra). Gli 8 falliti sono tutti `w365_lifecycle`, causa d'ambiente (IPv6 assente).

## Conclusione

- Su Linux il codice Rust di mxc a `bdced11` compila e supera fmt e clippy. I test unitari e i contratti passano; l'unico gruppo fallito dipende dall'assenza di IPv6 nel container.
- Nessun backend di sandbox reale (Bubblewrap, LXC, KVM) è stato esercitato: mancano sul sistema. Il comportamento di isolamento non è stato misurato qui.
- **Questi risultati non dimostrano la fattibilità di MXC su Windows.** Non si dichiara qui ProcessContainer fattibile né non fattibile. Le sole evidenze su Windows sono quelle di `docs/Caronte_Evidenze_P1_MXC.md` (host build 26200: Node figlio con 0xC0000142 con `UiPolicy.Disable = true`, parte con `Disable = false`), mentre la fase 05 non ha avuto un host con PSEC.
- Per decidere serve l'esito del Runbook Windows.

## Esito CI GitHub Actions (windows-latest)

- Workflow `.github/workflows/tests.yml`: esegue `node --test tests/*.test.cjs` su ubuntu-latest e windows-latest (Node 22 e 24) a ogni push. Il test `tests/mxc-probe.test.cjs` gira quindi già su windows-latest.
- Run 50026238083 (branch claude/mxc-esito-test-ptc-poc, 2026-12-17), job 154212091300 "test (windows-latest, 22)": `ok 270 - sonda MXC: matrice A-D e varianti Node # SKIP Windows ProcessContainer non disponibile: PSEC non abilitato` (34 s: sonda compilata e interrogata).
- Significato: su un runner GitHub-hosted ProcessContainer non è disponibile, quindi i casi A-E e N1-N9 non vengono eseguiti e non c'è alcun dato sul problema 0xC0000142. La fattibilità di MXC resta non verificabile in questa CI: serve un host con PSEC (runner self-hosted o macchina reale). Coerente con upstream, dove i test E2E con sandbox reali sono condizionati a `MXC_E2E_PSEC_CAPABLE_HOST` e girano su pool dedicati.
- Altro fallimento della stessa CI, estraneo a MXC: su windows-latest il test `--run esegue i tool con cwd nella radice del progetto` di `tests/ub-quality.test.cjs` falliva (`1 !== 0`) perché usa tool finti `#!/bin/sh`. Ora è saltato su win32 con motivo esplicito. Resto della suite: 425 passati, 8 saltati.

## Runner self-hosted con PSEC

Workflow: `.github/workflows/mxc-windows-psec.yml` (`mxc-windows-psec`), job `probe` su `runs-on: [self-hosted, windows, psec]`. Esegue `node --test tests/mxc-probe.test.cjs`, fallisce se `matrix.json` manca (sonda saltata: PSEC non abilitato su questo runner) e carica come artefatti `matrix.json` e il log. Non è stato eseguito dalla sessione che lo ha scritto (container Linux); il test statico è `tests/mxc-windows-workflow.test.cjs`.

### Prerequisiti della macchina

- Windows 11 con PSEC abilitato, come da `docs/development/build-and-test/ci-validation-infrastructure.md` e `docs/backends/process-container/os-version-support.md` del clone mxc.
- Git installato.
- Runner GitHub installato come servizio.

### Registrazione

Settings > Actions > Runners > New self-hosted runner, poi dalla cartella del runner:

```
./config.cmd --url <repo> --labels self-hosted,windows,psec
```

Le label devono includere `self-hosted`, `windows` e `psec` (`--labels psec` aggiunge la sola `psec`; le altre sono predefinite). Installare e avviare il servizio (`./svc.cmd install`, `./svc.cmd start`).

### Sicurezza

- Il workflow parte solo con `workflow_dispatch`, con permessi `contents: read` e senza segreti.
- Non abilitare il runner su PR da fork. Usare un repository privato o un gruppo di runner dedicato.

### Uso e esito

```
gh workflow run mxc-windows-psec.yml --ref <branch>
```

L'esito si legge nel summary del run (righe SKIP/ok della sonda) e negli artefatti `mxc-probe` (`matrix.json`, `probe.log`). Riportare i risultati nella tabella del Runbook Windows qui sotto.

## Runbook Windows

Esito Windows: sonda eseguita su windows-latest (GitHub Actions) ma saltata per PSEC non abilitato; l'esito su un host con PSEC resta DA ESEGUIRE.

### Prerequisiti

Secondo il README e i file di build di mxc, più le evidenze P1:

- Windows 11 x64 o ARM64 (backend `processcontainer`). Le evidenze P1 sono su build 10.0.26200; la fase 05 su build 22631 ha risposto "ProcessContainer requires PSEC" con `IsSupported=false`. Verificare il requisito in `docs/backends/process-container/os-version-support.md` del clone mxc prima di partire.
- Rust 1.93 (`src/rust-toolchain.toml`, via rustup) con target MSVC (`x86_64-pc-windows-msvc` o `aarch64-pc-windows-msvc`) e Build Tools Visual Studio per MSVC.
- .NET SDK: `global.json` di mxc indica 10.0.100 con roll-forward `latestFeature`. La sonda di Caronte usa runtime .NET 8 con RollForward Major (evidenze P1: SDK 10.0.401).
- Node.js 24 o successivo e npm (README di mxc). Le evidenze P1 usano Node v25.8.0.
- Git e accesso a crates.io, NuGet e registry npm.

### Procedura

Da un prompt dei comandi o PowerShell:

```
git clone https://github.com/microsoft/mxc
cd mxc
git log -1 --format=%h
build.bat
```

Flag documentati di `build.bat`: `--debug`, `--release`, `--x64`, `--arm64`, `--all`, `--with-microvm`, `--with-wslc`, `--with-isolation-session`, `--with-hyperlight`, `--help`. Per il caso Caronte basta `build.bat` senza flag (build nativa dell'architettura rilevata, include `dotnet restore/build` dell'SDK .NET e il pacchetto npm).

Poi, dalla root del repository Caronte (non di mxc), su Windows con `dotnet` e rete per il restore NuGet:

```
node --test tests/mxc-probe.test.cjs
```

Il test compila la sonda `tools/mxc-probe`, esegue i casi A-E e N1-N9 (più le varianti di fase 05) e scrive `matrix.json` (fase 04: `.icm/isolamento/04_evidenze_mxc/output/isolamento-001/matrix.json`; fase 05: `.icm/isolamento/05_ui_granulare/output/isolamento-001/matrix.json`). Si salta con motivo se il sistema non è win32, manca `dotnet` o il backend non è supportato: in quel caso riportare il motivo nella riga "Ambiente".

### Tabella da compilare

Ambiente: build Windows ____ ; .NET SDK ____ ; Node ____ ; commit mxc ____ ; commit Caronte ____ ; `IsSupported` ____ ; PSEC presente si/no ____.

| Caso | Descrizione | UiPolicy.Disable | Exit code | 0xC0000142 si/no | Note |
| --- | --- | --- | --- | --- | --- |
| A | cmd: legge input, scrive in output | | | | |
| B | cmd: scrittura nell'input (sola lettura) | | | | |
| C | cmd: lettura di file esterno non concesso | | | | |
| D | cmd: variabile del genitore | | | | |
| E | curl.exe verso listener locale | | | | |
| N1 | node -e, RO cartella di node.exe | true (default) | | | |
| N2 | N1 + RO `%windir%` | true (default) | | | |
| N3 | N1 + RO System32 e SysWOW64 | true (default) | | | |
| N4 | N1 + ambiente esteso | true (default) | | | |
| N5 | N3 + ambiente esteso | true (default) | | | |
| N6 | `node --version` | true (default) | | | |
| N7 | deny-and-record su N1 | true (default) | | | |
| N8 | N1 + percorsi derivati da N7 | true (default) | | | |
| N9 | N1 con UI non disabilitata | false | | | |
| N9-check | controlli negativi con Node (file esterno, variabile, rete) | false | | | |
| N10-N12, P1/P2 (se eseguiti) | policy UI granulari e PowerShell (fase 05) | true / false | | | |

Esito Windows: DA ESEGUIRE (compilare la tabella e sostituire questa riga con data, host e verdetto solo dopo l'esecuzione reale).
