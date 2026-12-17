# Handoff 01_esito_test
- Testato su Linux (kernel 6.18.44, Rust 1.93.1, mxc bdced11): build.sh --rust-only con fmt e clippy passato; cargo test: 3694 passati, 8 falliti (w365_lifecycle, IPv6 assente nel container), 26 ignorati.
- Saltato: bwrap, lxc, KVM, dotnet assenti; test SDK Node/.NET e backend Windows non eseguiti.
- Per Windows: eseguire il Runbook in docs/Caronte_Esito_Test_MXC.md e compilare la tabella; "Esito Windows: DA ESEGUIRE" finche' manca il risultato reale. Nessuna conclusione su ProcessContainer.
