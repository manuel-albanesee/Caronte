# Handoff 03_misura (ricerca-riuso-001)

Test e taratura di implementazione-sonnet, regola nuova di decisione-opus (punto 10). Diff letto dal coordinatore.

## Azioni e motivi

- Una sola modifica in taratura: «atomically» nel glossario, avverbio di «atomic» che la radice non ricollegava.
- Prima misura: 11 su 12, 4 su 4 da parte, ma N1 e N4 davano risultati per una sola parola nota. Serviva una regola, non prevista: decisa al punto 10.
- Regola `majorityKnown`: un risultato sostenuto da una sola parola vale solo se più della metà delle parole della richiesta esiste nel progetto.
- Le richieste da parte T3, T8, T10 e T11 erano già state viste, quindi dopo la regola si è usato un insieme nuovo, P1-P4 e M1-M4, eseguito una volta sola. Dopo quella misura non è cambiato nulla.

## Misura

Soglia 15,2 per tutte le richieste, su 176 file.

| Richiesta | Insieme | Posizione | Punteggio | Primo risultato |
|---|---|---|---|---|
| T1 leggi un file JSON | taratura | 1 | 32,1 | readJson |
| T2 write a file atomically | taratura | 1 | 43,1 | atomicWrite |
| T3 calcola l'hash sha256 di un buffer | da parte | 2 | 51,6 | sha256Text |
| T4 run a git command and return stdout | taratura | fallita | - | fingerprint |
| T5 percorso reale seguendo i symlink | taratura | 1 | 64,5 | realResolve |
| T6 tokenize JavaScript source | taratura | 1 | 27,6 | tokenize |
| T7 estrai le dipendenze require e import | taratura | 1 | 67,9 | extractDeps |
| T8 canonical JSON serialization | da parte | 4 | 22,1 | canonicalJson |
| T9 valida un piano PTC | taratura | 1 | 29,8 | validatePlan |
| T10 find the git directory | da parte | 1 | 44,7 | resolveGitDir |
| T11 crea una cache con limite | da parte | 1 | 34,8 | createCache |
| T12 node flags to run TypeScript tests | taratura | 1 | 104,4 | nodeTypeScriptFlags |
| P1 commento sopra una dichiarazione | cieca | 1 | 41,8 | commentAbove |
| P2 dividi un identificatore in parole | cieca | 1 | 55,8 | splitIdent |
| P3 check whether a path is inside a root directory | cieca | fallita | - | findToolInPathDir |
| P4 list files by walking a directory tree | cieca | 2 | 29,1 | treeFile |

- Negative N1, N2, N3, N4: tutte vuote, uscita 1. Negative cieche M1, M2, M3, M4: tutte vuote.
- Totale: 14 richieste su 16 riuscite, 8 negative su 8 vuote. Insieme cieco: 3 su 4 e 4 su 4.
- Fallimenti dichiarati: T4 e P3. Le funzioni attese hanno nomi brevi (`git`, `inside`) e quasi nessun commento, quindi altre con più parole in comune le superano.
- Richieste e glossario hanno lo stesso autore: la misura è indicativa, non statistica.
- Tempo: circa 0,6 secondi per ricerca. L'intero test di pertinenza, 24 ricerche, dura circa 10 secondi.

## Verifiche

- `node --test` su reuse-search-relevance, reuse-search e js-symbols: superati.
- Crapper: massimo 7,1. Mutator: 207 eliminati su 213, gli stessi 6 equivalenti della fase 02 (6d1e24fcf5e5, ec546ade4be7, 37c6d0a9ecd3, c99aaeb4b3f3, 3772bbe0d8b7, cab8e536fd75).
- Suite completa: non eseguita qui, la esegue la CI della PR. `delivery.cjs check` non disponibile nel container.

## Dryer

I test della fase 02 aggiornati qui (R18-R21) sono coperti dalla ricevuta della fase 02, che motiva le sue tre coppie.

Dryer: 0 coppie toccate, 0 motivate, 105 non toccate, log f8b70701888a
