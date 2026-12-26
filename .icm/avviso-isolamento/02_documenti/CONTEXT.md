# 02_documenti - documentare l'avviso di isolamento

Run: `.icm/avviso-isolamento/run.json`, base Git `4b0dd22`. Precondizione: check di `01_codice`
con ricevuta valida.

## Obiettivo
Allineare la documentazione al comportamento consegnato in 01: quando compare l'avviso, che
compare una volta per sessione, che non blocca la delega e cosa fare su ogni piattaforma.

## Scelte confermate
- Linux: Sandlock (kernel 6.12 o successivo), `caronte isolate enable --backend sandlock`.
- Windows: Caronte in WSL2 con Sandlock. Il backend mxc (`wxc-exec.exe`, upstream
  `microsoft/mxc`, vedi `docs/Caronte_Riferimento_MXC_Upstream.md`) fa solo il probe: ogni
  esecuzione è BLOCCATA con `run-non-attestato`, quindi i test delle consegne non partono.
- Altri sistemi: nessun backend, controllare le richieste di permesso di Claude Code.
- Rischio aperto (decisione.md): la visualizzazione di un PreToolUse con solo `systemMessage`
  va provata in una sessione reale; dichiararlo, non presentarlo come garantito.

## Chi scrive cosa
Worker implementazione-haiku: solo i file sotto. Documentazione senza logica: crapper e mutator
non si applicano (motivo: nessun file di codice tra gli output).

## File esatti
- `GUIDA.md`, sezione `## Isolamento opzionale (opt-in)`: deve contenere `una volta per sessione`,
  `run-non-attestato`, `WSL2`, `wxc-exec.exe`, `microsoft/mxc`, `Sandlock`.
- `README.it.md`, sezione `## Isolamento degli agenti`: `una volta per sessione`, `WSL2`.
- `README.md`, sezione `## Agent isolation` (inglese): `once per session`, `WSL2`.
- `CHANGELOG.md`: nuova prima sezione `## <titolo>` in italiano con `una volta per sessione`.
- `docs/Caronte_Dossier_Accettazione_Isolamento.md`: `wxc-exec.exe`, `una volta per sessione`.
- `output/avviso-isolamento-001/handoff.md`: file toccati e motivi.
Non rinominare le intestazioni delle sezioni: il verify le cerca per titolo esatto.

## Criteri di accettazione
Le stringhe sopra presenti nelle sezioni indicate, handoff non vuoto, e passano i test che leggono
questi documenti: `tests/regole-sviluppo`, `routing`, `isolation-enforce`, `ptc-run-policy`,
`web-rule`, `quality-receipt`, `ub-quality` (`.test.cjs`).

## Casi limite
Non consigliare `--backend mxc` come rimedio su Windows. Non cambiare frasi già asserite dai test
documentali.

## Criterio di arresto
Fermati quando il verify della fase passa. Se un test documentale esistente richiede di cambiare
una frase in contrasto con questa fase, restituisci BLOCCATO.
