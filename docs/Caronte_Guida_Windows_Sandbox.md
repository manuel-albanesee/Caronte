# Guida: percorso assistito con Windows Sandbox (P6)

Percorso opt-in e manuale. Caronte genera soltanto un profilo `.wsb`: non avvia mai la VM e non esegue codice. Stato della verifica V16: **ESEGUITO (assistito, manuale)** il 2026-12-14 su Windows 11 Pro build 22631: la VM e lo script `verifica.ps1` sono stati avviati a mano dall'utente, non da Caronte; nessuna attestazione automatica dell'isolamento (limiti nella sezione Limiti).

## Provisioning
1. Windows 10/11 Pro, Enterprise o Education con virtualizzazione abilitata.
2. Abilita la funzionalita "Windows Sandbox" (Funzionalita di Windows, oppure `Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM` da amministratore) e riavvia.
3. Prepara due cartelle assolute e distinte: una di **input** gia ripulita (copia dei soli file necessari, senza `.git`, segreti o link) e una di **output** vuota.
4. Genera il profilo:

   `caronte isolate sandbox-profile <input> <output> [--out <cartella>]`

   Senza `--out` il profilo viene creato in una cartella temporanea nuova. Un file esistente non e mai sovrascritto.
5. Apri tu il file `caronte-sandbox.wsb` con doppio clic. Caronte non lo avvia.

## Cosa disattiva il profilo
Rete (`Networking`), appunti (`ClipboardRedirection`), `vGPU`, stampanti, ingresso audio e video sono `Disable`; `ProtectedClient` e `Enable`. L'input e mappato `ReadOnly=true` in `C:\Users\WDAGUtilityAccount\Desktop\caronte-input`; l'output e scrivibile in `...\caronte-output`. Nessuna `LogonCommand`: nulla parte da solo.

## Rifiuti (BLOCCATO, codice 78)
Percorsi relativi, input uguale a output, output dentro input o viceversa, link simbolici/giunzioni (reparse point), cartelle `.git` o che la contengono, radice del repository (o un suo antenato), cartella del profilo sovrapposta alle due cartelle. I caratteri XML (`& < > " '`) nei percorsi sono escapati.

## Raccolta manuale dell'esito
Dentro la VM lavora solo su `caronte-input` (sola lettura) e scrivi i risultati in `caronte-output`. Chiusa la VM, il contenuto non mappato va perso; sull'host, ispeziona a mano la cartella di output come input non attendibile prima di usarla (nessun eseguibile, nessun link, controlla il diff).

## Senza canale di restituzione
Se non puoi o non vuoi mappare l'output, non c'e alcun canale: l'esito resta nella VM e va perso alla chiusura. Caronte non ha un percorso automatico di rendicontazione; l'esito del lavoro non e quindi attestato e va considerato `NON_VERIFICATO`.

## Limiti
- Rete tutto-o-niente: `Networking` e `Enable` o `Disable`, senza elenco di host. La fase `install` con rete limitata (`--net-allow`) NON e disponibile su Windows Sandbox; solo il backend Sandlock la offre.
- Solo Windows con la funzionalita abilitata; il rilevamento di Caronte e passivo (presenza di `WindowsSandbox.exe`) e non prova che la VM funzioni.
- `ProtectedClient` e le altre opzioni dipendono dalla build di Windows; non ne e stata verificata l'applicazione effettiva.
- L'output della VM e dati non attendibili: la cartella scrivibile e un canale d'uscita possibile per contenuto ostile.
- V16 eseguito una sola volta, in modo assistito e manuale, su una build (22631). Esito letto da `esito.json` (dato non attendibile): rete non raggiungibile, input in sola lettura, output scrivibile, appunti scrivibili dentro il guest (non prova ne esclude il passaggio verso l'host, non testato dal lato host). Nessun canale di restituzione verificato da Caronte; `ProtectedClient` non verificato; altre build/host non provati.
