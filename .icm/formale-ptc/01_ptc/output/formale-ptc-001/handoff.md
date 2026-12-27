# Handoff 01_ptc (formale-ptc-001)

## Esito
Completata. R4 è corretto: cache e handle della PTC ricontrollano l'autorizzazione di ogni percorso, non solo il contenuto. Nuovo modulo `tools/ptc-local/authorize.cjs`.

## Criteri coperti
- F04 T10: link fuori dalla cartella esclusi dai conteggi; riferimenti dinamici verso `.env` negati; nomi speciali di Windows negati ovunque.
- F04 T11: cache calda con un input diventato link verso un segreto: voce scartata; handle di un'altra sessione negati.
- F04 T12: stesso piano da comando e da server, stesso risultato.
- F04 T30: link fuori dalla cartella con contenuto identico: negato.

## Log azioni e motivi
- Un percorso che non si può verificare entro il budget vale come cambiato, mai come autorizzato.
- Il Worker ha un limite di memoria di 256 MB.
- `formal-baseline-tools.test.cjs` non cambia: R4 passa perché il registro dei difetti lo dichiara corretto.
- Il mutator ha mostrato casi non provati su deposito, cache e Worker: aggiunti sette test e altre suite alla verifica.
- La ricevuta di qualità è prodotta in un clone dello stesso contenuto, per lavorare in parallelo.
- La CI Windows ha mostrato che con una radice scritta con un nome corto (`RUNNER~1`) ogni file risultava fuori dalla cartella: ora radice e file si confrontano nella stessa forma, con un test dedicato.

## Mutator: sopravvissuti equivalenti
- Nessuno.

Dryer: 0 coppie toccate, 0 motivate, 119 non toccate, log 686813d6c3c9
