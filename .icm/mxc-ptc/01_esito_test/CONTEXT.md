# Fase 01_esito_test: test di mxc e documento di esito

Comandi dalla root di Caronte. Il clone di mxc e' in /home/user/microsoft/mxc (fuori dal repo, commit bdced11, 2026-12-16): puoi compilare e lanciare test li', ma NON modificare il suo codice sorgente e non scrivere nel repo Caronte oltre ai file di output.

## Cosa fare
1. Su questa macchina (Linux, container, senza Windows) ricostruisci cosa e' testabile: leggi /home/user/microsoft/mxc/AGENTS.md, README.md, build.sh e docs/ per i comandi di build e test dei backend Linux. Toolchain visti: cargo/rustc e node 22 presenti; dotnet, bwrap e lxc non presenti (verifica, non assumere). La rete consente crates.io e registry.npmjs.org ma non altri host.
2. Compila (`./build.sh --rust-only` o equivalente) e lancia i test unitari/di integrazione eseguibili su Linux (es. `cargo test` sui crate che non richiedono Windows). Salva solo le righe di esito (passati/falliti/saltati e motivo), non log interi. Un test che richiede backend assente (bwrap, lxc, KVM) si registra come "saltato: <motivo>", mai come passato.
3. Scrivi `docs/Caronte_Esito_Test_MXC.md` (italiano) con: ambiente reale usato (kernel, toolchain con versioni, commit mxc), tabella test (comando, esito, motivo), conclusione. REGOLA: i risultati Linux NON dimostrano la fattibilita' su Windows; il documento deve dirlo nella conclusione e non dichiarare ProcessContainer fattibile o non fattibile.
4. Nello stesso documento aggiungi la sezione "Runbook Windows" per l'istanza Windows dell'utente, con comandi esatti verificati sulle fonti (README/docs di mxc e docs/Caronte_Evidenze_P1_MXC.md): prerequisiti (Windows 11, .NET SDK, Node, Rust/MSVC secondo mxc), clone di https://github.com/microsoft/mxc, `build.bat` (con i flag documentati), `node --test tests/mxc-probe.test.cjs` dalla root di Caronte, e una tabella vuota da compilare (caso A-E, N1-N9, 0xC0000142 si/no, con UiPolicy.Disable true/false). Indica la sezione "Esito Windows: DA ESEGUIRE" finche' non c'e' un risultato reale.
5. Scrivi `.icm/mxc-ptc/01_esito_test/output/mxc-ptc-001/handoff.md` (3-5 righe: cosa testato, cosa saltato, cosa resta per Windows).

## Criterio di arresto
Fermati dopo la prima esecuzione completa della suite eseguibile; non ripetere cicli di build/rilancio e non cercare di installare dotnet, bwrap o lxc. Un solo tentativo per ogni comando che fallisce per ambiente mancante.
