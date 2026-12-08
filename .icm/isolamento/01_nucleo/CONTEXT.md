# 01_nucleo — modulo di isolamento (P0, P2, P3 con backend simulato)

Obiettivo: nuovo modulo `isolation.cjs` (CommonJS, solo moduli node:, Node 22+) e test `tests/isolation.test.cjs`. Nessuna modifica ai moduli esistenti; la modalità normale non cambia.

Riferimenti: docs/Caronte_Piano_Implementazione_Isolamento_Subagenti.md (P0, P2, P3, V01-V08), Analisi Tecnica §3.2-3.3 (contratti probe/run/cancel, manifesto, percorsi e Git), Analisi Funzionale RF-01, RF-02, RF-08, RNF-01, RNF-06.

Esito atteso (esporta da isolation.cjs):
1. `exportCommit(repoRoot, rev, destDir, {allow})`: esporta i blob regolari del commit (default HEAD) con git (`ls-tree -r -z`, `cat-file`), senza .git, senza staging né ignorati. Rifiuta symlink (mode 120000), submodule (160000), percorsi con `..`/assoluti/drive, collisioni case-insensitive, nomi riservati Windows. Conserva byte e bit eseguibile.
2. `buildManifest(...)`: schemaVersion, runId, attemptId, base commit/tree, perimetro read/write, profilo, policy digest (SHA-256 canonico), versione backend. `digestTree(dir)` SHA-256 su percorsi+tipo+byte ordinati; `verifyScope(baseDir, candidateDir, allowedWrite)` ritorna file aggiunti/modificati/cancellati e blocca ogni modifica fuori perimetro.
3. `minimalEnv(allow, extra)`: ambiente in allowlist (niente variabili del genitore), con SystemRoot esplicito su Windows e TEMP/TMP privati.
4. Launcher: `probe(policy, backend)`, `run(spec, backend)`, `cancel(runId, attemptId)` con backend iniettabile. Adapter `sandlock` e `mxc` che fanno solo probe reale (binario assente → `BLOCCATO`, categoria `backend-mancante`) e dichiarano run non attestato; adapter `fake` (solo per test) che esegue processi con env minimo, timeout, limite output 2 MiB, stop dell'albero processi. Backend assente/probe fallito/spawn fallito → esito `BLOCCATO` con ruolo, fase, categoria, azione successiva, e MAI esecuzione alternativa non confinata. Codici d'uscita stabili per capability, annullamento, timeout.
5. Stato privato per run/attempt sotto una directory passata dal chiamante (nessun git-dir condiviso), scritto con mode 0o600, retry = nuovo attemptId.

Test (fixture sintetiche in tmpdir, nessun segreto reale): V01 (probe positivo/negativo, spawn non avviato con backend assente), V06 (staging e ignorati esclusi, git-dir assente dalla copia), V07 (spazi/Unicode ok; symlink, collisioni case, `..` rifiutati), V08 (timeout, cancel, albero terminato, retry distinto), RNF-01 con fixture: file esterno e variabile fittizia del genitore non visibili al figlio Node nel backend fake, ma visibili al controllo non confinato (P0). Test che richiedono OS/privilegi mancanti si saltano con motivo esplicito (skip = capacità non attestata).

Fuori scope: integrazione Claude (P4), delivery/icm (P5), Windows Sandbox (P6), CLI `caronte isolate`.

Stop: `node --test tests/isolation.test.cjs` verde e handoff in output con elenco API, test saltati e limiti.
