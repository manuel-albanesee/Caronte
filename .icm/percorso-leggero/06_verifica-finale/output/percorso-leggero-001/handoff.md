# Handoff fase 06 - verifica-finale

## Verificato
- suite completa sul commit `90f4bc4` (Linux, `node --test` su tutti i `tests/*.test.cjs` in quattro gruppi paralleli): 2085 test, 2075 passati, 0 falliti, 10 saltati. Baseline a `80d6f0e`: 1744 passati, 0 falliti, 11 saltati. La riesegue in un solo processo il verify di questa fase.
- Ricevute di qualità: `quality-receipt.cjs check` rieseguito per le fasi 01, 02, 03 e 04 sui file attuali, exit 0 per tutte.
- Esito di crapper, mutator e dryer, dalle ricevute complete (`--full`) delle fasi:

| Fase | File | mutator: eliminati / siti | Sopravvissuti | Non coperti | Dryer: toccate / motivate |
|---|---|---|---|---|---|
| 01 | quality-receipt.cjs | 380 / 380 | 0 | 0 | 3 / 3 |
| 01 | ub-quality.cjs | 452 / 458 | 6 | 0 | (stessa misura) |
| 02 | light-path.cjs | 274 / 274 | 0 | 0 | 1 / 1 |
| 03 | policy.cjs | 244 / 417 | 97 | 76 | 2 / 2 |
| 03 | validate-agent-brief.cjs | 87 / 133 | 28 | 18 | (stessa misura) |
| 04 | bench.cjs | 798 / 802 | 4 | 0 | 0 / 0 |

- I sopravvissuti e i siti non coperti stanno in funzioni non modificate dalla catena: il controllo della ricevuta rifiuta quelli nelle funzioni modificate se non sono motivati.
- crapper: CRAP sotto 10 per le funzioni modificate, controllato dalle ricevute.
- `policy.cjs` usa `light-path.cjs`; `bench.cjs` imposta `CARONTE_LIGHT`.

## Scostamento dal contratto
- Il passo 2 chiede `ub-quality.cjs --run --changed`. Il wrapper attuale non ha l'opzione `--changed` (riceve i file come argomenti) e il comando non è stato eseguito. Al suo posto valgono le misure complete sopra, fatte sugli stessi file di codice e legate alla loro impronta: un file cambiato dopo la misura farebbe fallire il controllo.

## Aperto (sezione 15 del disegno)
- P2: le ricevute dei run chiusi prima di questa catena (`autopilota`, `autopilota-agent-message`, `bench-kit`, `kit-difetti`) non sono state rigenerate.
- P4: cancellare `claude-routing-work` cancella anche i debiti. Limite dichiarato.
- P5: l'arrivo agli hook dell'`env` di `.claude/settings.json` non è verificato da un test.
- P6: runner diversi da node e codice fuori da `qualityExt` restano esclusi dal percorso leggero. Limite dichiarato.
- `hashGroups` e fase destinataria di `light:<X>`: limiti invariati.
- Test su Windows: da verificare nella CI dopo la pubblicazione; condizione per l'unione in `main`.
- Il benchmark non è stato rieseguito con i bracci nuovi.
