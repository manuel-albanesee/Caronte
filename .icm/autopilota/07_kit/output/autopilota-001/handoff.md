# Handoff 07_kit (autopilota-001)

## Esito
- Le installazioni ferme a 9b69fd9 si aggiornano senza falsi conflitti; un file personalizzato dà ancora il conflitto. `install.cjs` identico a 9b69fd9.
- `previous-files.json`: 4 impronte aggiunte come array in `sidebarHashes`. `tests/ptc-v3-install.test.cjs` fissato a `c6d3983..9b69fd9`. `tests/autopilot-install.test.cjs` nuovo.
- Suite completa: 1480 test, 1470 passati, 0 falliti, 10 saltati.

## Azioni e motivi
- La prima stesura estraeva `knownHashes` e cambiava una riga in `install()`: ricevuta di qualità rifiutata. Soglia e ricevuta non modificate; decisione-opus ha scelto la soluzione di soli dati e architetto-icm ha aggiornato manifest e contratto della fase.
- Nessuna ricevuta di qualità per questa fase: solo dati e test, senza logica di prodotto. Con soli test ub-quality non lancia crapper e mutator e il check rifiuta.

## Debito registrato
- `install()` in `install.cjs`: CRAP 258.3, CC 151, copertura 83%, 58 mutanti sopravvissuti, preesistenti. `planAsset`, `readTarget` e `plan` sono annidate e i tool non le vedono separate. Proposta: un run dedicato che le estragga e rinomini `sidebarHashes`, ormai usato come gruppo generico.
- `cli()` in `install.cjs`: CRAP 564.7, copertura 33%, preesistente.

## Limiti della catena
Autopilota mai provato in una sessione Claude vera: vedi `docs/Caronte_Autopilota.md`, sezione Rischi.
