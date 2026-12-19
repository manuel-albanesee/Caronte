# 05_verifica: dossier e prova end to end della PTC di default

## Obiettivo
`docs/Caronte_PTC_Default.md` documenta lo stato finale con evidenze tracciabili. Un test ne verifica la struttura, e la verifica della fase riesegue tutti i test mirati del run.

## Fatti
- Le fasi 01-04 hanno consegnato il server MCP `ptc`, la registrazione di default con opt-out `CARONTE_PTC_MCP=off`, budget ed enforcing, le regole A (PTC di default) e B (piano e catena da Opus). Gli handoff 01-04 sono negli input.
- Qualità (crapper, dryer, mutator), suite completa, prova dal vivo con `claude -p` e CI li esegue il coordinatore, che passa comandi ed esiti nel brief della fase. In questa fase il worker lascia nel repository solo il dossier e il suo test.
- Il contratto `docs/Caronte_PTC_Locale_Contratto.md` dichiara i residui ReDoS e TOCTOU. La misura sta in `.icm/ptc-locale/03_misura/output/ptc-locale-001/misura.md`.

## Da fare (test prima del dossier)
1. `tests/ptc-default-doc.test.cjs` legge `docs/Caronte_PTC_Default.md` e verifica:
   - la presenza delle sezioni (titoli `##`): «Cosa è attivo di default», «Come funziona», «Come si disattiva» (deve citare `CARONTE_PTC_MCP=off`), «Matrice dei profili» (con coordinatore, subagent non isolati e isolamento strict), «Limiti noti» (con ReDoS e TOCTOU), «Evidenze», «Cosa non è di default» (con la PTC dell'API);
   - che ogni percentuale (`/\d+(,\d+)?\s?%/`) del dossier compaia anche nel file di misura o in un handoff 01-04, così nessun numero è inventato;
   - che i comandi citati nella sezione «Evidenze» nominino solo test esistenti nel repository.
2. Scrivi il dossier in italiano, nello stile dei dossier in `docs/`. Ogni affermazione su un esito viene dagli handoff o dal brief.
3. Test mirati: il comando del verify (tutti i test del run, in serie).

## Fuori perimetro
Codice, test esistenti, CLAUDE.md, `.claude/*`.

## Esito
Handoff in `.icm/ptc-default/05_verifica/output/ptc-default-001/handoff.md`.
