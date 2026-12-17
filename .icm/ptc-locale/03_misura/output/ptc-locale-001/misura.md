# Misura del runner della PTC locale

Commit misurato: `ca45937`. Misura eseguita dall'orchestratore con uno script deterministico fuori dal repository. Due esecuzioni hanno dato output identico byte per byte.

Conteggio dei byte nel contesto: argomenti dei tool più il loro output. Per il runner, il JSON del piano più l'output stampato. Per le letture dirette, gli argomenti di Glob, Read, Grep e Bash più il loro output, con le righe di Read in formato `cat -n`.

## Soglia (fissata prima)

Riduzione di almeno il 20% dei byte che entrano nel contesto, runner contro letture dirette. Se la mediana dei tre compiti resta sotto soglia, la catena si ferma e il runner non viene distribuito.

## Risultati per compito

| # | Compito | Byte runner | Byte diretti | Riduzione | Chiamate interne | Hash output runner |
|---|---------|------------:|-------------:|----------:|-----------------:|--------------------|
| 1 | Titoli (prima riga) dei 12 doc in `docs/` | 1774 | 2418 | 26,6% | 13 | `ba7fecc82ec25bc3` |
| 2 | Top 10 file per occorrenze di "ICM" nei `.md` (59 file con occorrenze) | 762 | 2404 | 68,3% | 1 | `266c2a44287a2dc7` |
| 3 | Stato di due run ICM (`ptc-locale-001`, `architetto-icm-001`) | 987 | 3969 | 75,1% | 24 | `6f780316fb3ca6a0` |
| C | Controllo: lookup singolo (prima riga di un file) | 304 | 128 | -137,5% | 1 | `feb20ef2aaf8d3c7` |

Equivalenti diretti:
- Compito 1: 1 Glob più 12 Read con limit 1.
- Compito 2: 1 Grep in modalità count, la forma diretta più compatta. Il modello poi ordina e sceglie da solo.
- Compito 3: 2 comandi `node .claude/routing/icm.cjs status`. Il runner ha fatto un glob dei 23 manifest in `.icm`, poi `icmStatus` su ciascuno, poi un filtro.
- Controllo: come atteso il runner non conviene, perché il piano costa più della lettura.

Mediana dei tre compiti: 68,3%.

## Decisione

Mediana 68,3% contro soglia 20%: soglia superata. Si prosegue con la fase 04.

L'utente ha confermato «per il momento» compiti, soglia, costo nel budget e limiti (maxCalls 50 fino a 200, deadlineMs 10000 fino a 30000, maxOutputBytes 16384 fino a 65536). Si riserva il diritto di rivalutarne la correttezza dopo la misura. Fino ad allora valgono questi parametri.

## Limiti della misura

- Si misurano byte, non token fatturati.
- I piani li ha scritti l'orchestratore, non il modello in una sessione reale.
- Un solo repository e un solo commit.
- Il diretto del compito 2 usa la modalità più compatta di Grep.
- Il costo di scrittura del piano è compreso nei byte del piano, ma non il ragionamento che lo produce.

## Osservazioni per la rivalutazione

- (a) Costo nel budget. Con «1 chiamata interna = 1 lettura», il compito 3 costa 24 letture contro le 2 dirette, pur riducendo i byte del 75%. Il compito 1 costa 13 letture, come le 13 dirette. Il budget penalizza il fan-out proprio dove il runner fa risparmiare byte.
- (b) La grammatica non ha un'operazione per unire i risultati di due passi distinti (per esempio due `icmStatus` mirati). Per questo il compito 3 è passato dal glob di tutti i manifest. Un'operazione di unione, oppure un `each` su una lista letterale, ridurrebbe le chiamate.
- (c) Il compito 1 ha la riduzione minore (26,6%): l'output contiene ancora tutti i titoli.
