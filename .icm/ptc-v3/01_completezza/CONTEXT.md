# 01_completezza - Completezza dei dati e classifiche (P0.2, P0.3)

## Input
- `.icm/ptc-v3/input/piano-esecuzione-e-test.md`: sezione 1 (evidenze), sezione 3 (P0.2 test rank, P0.3 provenienza della completezza), sezione 8 (T08-T11, T29).
- `.icm/ptc-v3/input/analisi-integrale-estratto.md`: principi confermati (nessun conteggio parziale presentato come esatto).
- Codice da leggere a intervalli: `tools/ptc-local/ptc-local.cjs` (`LIMITS` r.11, `EXIT` r.13, `grepFile` ~350, `toolGrep` ~360, `opGroup` ~438, `applyOp` ~485, `executePlan` ~558).

## File modificabili
Coincidono con gli `outputs` della fase nel manifest; il piano di consegna non puo elencare altri file.
- Nuovi: `tools/ptc-local/coverage.cjs`, `tests/ptc-rank.test.cjs`, `tests/ptc-coverage.test.cjs`.
- Esistenti: `tools/ptc-local/ptc-local.cjs`, `docs/Caronte_PTC_Locale_Contratto.md` (codici di errore ed exit code), `tests/ptc-local.test.cjs`, `tests/ptc-local-grammar.test.cjs`, `tests/ptc-local-mutants.test.cjs` (questi tre solo se il comportamento cambia per scelta documentata, mai per indebolire asserzioni).
- Handoff: `.icm/ptc-v3/01_completezza/output/ptc-v3-001/handoff.md`.
- I file condivisi tra fasi sono dichiarati negli output di ogni fase che li tocca (il validatore dei piani rifiuta file non dichiarati). File di controllo (`.claude/routing`, `.claude/hooks`, `.claude/settings*`): fuori perimetro, vedi `.icm/ptc-v3/CONTROL_FILES.md`.

## Processo
1. TDD: scrivere prima `tests/ptc-rank.test.cjs` con i due casi del piano (runner da stdin `-`, piano grep -> group -> sort -> take(10)):
   - caso piccolo: atteso `[{key:'src/a.txt',n:2},{key:'src/b.txt',n:1}]`;
   - caso con 1001 righe che superano il cap di 1000: atteso `E_INCOMPLETE` oppure il risultato esatto, mai una classifica parziale con esito 0.
2. `coverage.cjs`: struttura delle cause di incompletezza separate dai dati (cap della lista, maxPerFile, file oltre 262144 byte, binari con NUL, troncamento del testo, MAX_WALK), funzioni pure di unione e propagazione attraverso gli operatori.
3. In `ptc-local.cjs`: `E_INCOMPLETE` in `EXIT` con exit code dedicato e documentato; gli operatori di aggregazione e ordinamento (group, sort, take, count, unique) su input incompleti falliscono con `E_INCOMPLETE`; anteprime (map, filter, take senza ordinamento) solo con una modalita esplicita che marca il risultato come anteprima. Piani v1 completi: output invariato.
4. Test T08-T11 e T29 in `tests/ptc-coverage.test.cjs` (titolo di ogni test che inizia con l'ID).

## Output
- I file elencati in "File modificabili" che la fase crea o modifica, piu `.icm/ptc-v3/01_completezza/output/ptc-v3-001/handoff.md` con: azioni e motivi (Keep a Log), exit code scelto, elenco delle cause di incompletezza, esito dei test mirati, mutanti sopravvissuti motivati se l'orchestratore li segnala.

## Verifica
`node --test --test-concurrency=1 tests/ptc-rank.test.cjs tests/ptc-coverage.test.cjs tests/ptc-local.test.cjs tests/ptc-local-grammar.test.cjs tests/ptc-local-mutants.test.cjs`

## Criteri di accettazione
- Nessun percorso del runner restituisce un aggregato calcolato su dati troncati con esito di successo.
- `E_INCOMPLETE` riporta le cause (tipo e conteggio), senza contenuti dei file.
- I test esistenti di `ptc-local` restano verdi senza indebolimenti.
- Fixture in directory temporanee (`os.tmpdir()`, `cpSync` con `dereference: true` se si copia), nessuna lettura di file reali del repo via runner: i test devono funzionare con root contenente symlink (mutator).
- Worker: esegue solo i test mirati del piano di consegna di decisione-opus. crapper e mutator li esegue l'orchestratore.
