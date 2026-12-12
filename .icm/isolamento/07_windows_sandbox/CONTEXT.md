# 07_windows_sandbox — P6: percorso assistito Windows Sandbox

Fornisci un percorso assistito opt-in con Windows Sandbox: input ripulito in sola lettura, lavoro nella VM, rete e appunti disattivati, raccolta manuale dell'esito. L'utente non è raggiungibile: annota le scelte nell'handoff.

## Da fare
1. `isolation-sandbox.cjs`: genera un profilo `.wsb` (XML) in una cartella indicata: `<Networking>Disable</Networking>`, `<ClipboardRedirection>Disable</ClipboardRedirection>`, `<vGPU>Disable</vGPU>`, `<PrinterRedirection>Disable</PrinterRedirection>`, `<AudioInput>Disable</AudioInput>`, `<VideoInput>Disable</VideoInput>`, `<ProtectedClient>Enable</ProtectedClient>`, cartella input mappata `<ReadOnly>true</ReadOnly>`, cartella output separata scrivibile e distinta dall'input; rifiuta percorsi relativi, input uguale a output, output dentro l'input, link/reparse point, caratteri XML non escapati (escape corretto), percorsi con la radice del repo o git-dir. Verifica la presenza di Windows Sandbox senza avviarlo (nessun side effect); se assente, stato `NON_VERIFICATO` con motivo.
2. Sottocomando `caronte isolate sandbox-profile <input> <output> [--out <cartella>]` in `isolate-cli.cjs` che usa il modulo; `NON_VERIFICATO` è l'esito quando la VM non è stata realmente avviata (V16): non dichiarare mai attestato ciò che non è stato eseguito.
3. `docs/Caronte_Guida_Windows_Sandbox.md`: provisioning, cosa il profilo disattiva, raccolta manuale dell'esito, comportamento senza canale di restituzione, limiti (Windows Pro/Enterprise, funzionalità da abilitare, volatilità), stato effettivo di verifica.
4. Test `tests/isolation-sandbox.test.cjs`: XML valido e con tutte le disattivazioni, input read-only, rifiuti elencati sopra, escape XML, `NON_VERIFICATO` senza avviare nulla. Cartelle temporanee, rimosse a fine test.

## Esito
Handoff con file, test, sezione "Scelte" e cosa NON è attestato.
