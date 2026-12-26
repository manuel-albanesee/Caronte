# Handoff 01_docs

Testi applicati da implementazione-sonnet; diff Git letto per intero dall'orchestratore.

## Aggiunto
- `GUIDA.md`: sezioni «Percorso leggero» (M7) e «Autopilota ICM» (M8).
- `CHANGELOG.md`: sette sezioni in coda, senza versioni. Le sezioni esistenti sono identiche byte per byte.

## Modificato
- `GUIDA.md`: data (G0), task minimi (M1), esempio e nota del contratto di delega (M2), elenco dei metadati (M3), modalità `strict` (M4), righe ICM delle due tabelle (M5, L1), worker di sviluppo (M6), regola d'uso della PTC (M9), limiti della misura 63,8% e 82,9% (M10).

## Motivi
- La guida imponeva ICM a ogni scrittura, mentre `light-path.cjs` ammette LAVORO_LEGGERO entro le soglie.
- La guida negava e insieme riportava un risparmio della PTC: ora la misura v2 ha i suoi limiti ed è seguita dall'esito del benchmark in sessioni reali.
- Crapper, dryer e mutator esenti: solo documentazione Markdown senza logica.

## Comandi ed esiti (orchestratore)
- `node --test tests/regole-sviluppo.test.cjs tests/ptc-run-policy.test.cjs`: superati, 0 falliti.
- Verify del manifest: fallito prima delle modifiche (104 motivi). L'esito dopo le modifiche è nella ricevuta della fase.
- Suite completa: non eseguita in locale, affidata alla CI della pull request.

## Limiti
- `delivery.cjs check` non eseguibile: «Nessun test mirato autorizzato per questo piano». L'autorizzazione al worker è registrata da un hook del kit, non installato nel container cloud. Nessuna ricevuta di consegna; i test mirati li ha eseguiti l'orchestratore.
- Per lo stesso motivo RTK e l'indice FastSkillRetrieval non erano disponibili.
- `.claude/routing/CONSEGNA.md` non riporta il passo ub-quality tra review e check nella chiusura del debito; la guida lo riporta. File fuori dal perimetro della fase.
- Le ricevute di altri run che dichiarano `GUIDA.md` o `CHANGELOG.md` possono risultare non attuali: non rigenerate.
