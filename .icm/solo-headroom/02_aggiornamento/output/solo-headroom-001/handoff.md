# Handoff 02_aggiornamento (solo-headroom-001)

Dryer: 0 coppie toccate, 0 motivate, 167 non toccate, log 56f3789f36a8

## Esito
`caronte update` non aggiorna più RTK, aggiorna un Headroom esterno installato con uv o pip (anche --user) e, se non può, mostra versione e comando. Ritira l'hook RTK dei settings utente.

## Log di azioni e motivi
- dependencies.cjs: riconoscimento di uv solo se `uv tool list` contiene headroom-ai. Motivo: `pip --user` usa la stessa cartella di uv e prima non veniva aggiornato.
- Aggiornamento pip fermato se Headroom è in uso. Motivo: su Windows il file aperto non si può sostituire.
- update-cli.cjs: messaggi e ritiro dell'hook RTK utente con copia.

- tests/dependencies.test.cjs: uvRun usa la piattaforma reale. Motivo: due test fallivano solo su Windows perché cercavano `headroom` al posto di `headroom.exe`.

## Prove reali
- Headroom 0.28.0 da pip in un venv e con --user portato alla 0.46.0 (nel caso --user la versione da installare è stata fornita a mano, perché GitHub limitava le richieste).

## Mutator
Sopravvissuti nelle funzioni toccate: nessuno. Resta fd2e17edb7bf in describeFormal, funzione non toccata.

## Limiti
Non provato su un Windows reale.
