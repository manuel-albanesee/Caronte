# Decisione - nota INPUT_FILES con percorso accettato e nota sul modello più diretta (base 96ae9bf)

Prodotta da decisione-opus, registrata dall'orchestratore.

D1. Il giudice finale è `filePath` di icm.cjs, già importato nell'hook: la nota esce solo se `filePath(root, v, true)` non lancia. È la stessa chiamata di `checkInputFiles`, quindi il valore copiato passa.
D2. Il candidato è il primo file citato (`citedFile` invariata), reso relativo alla radice con barre `/`. Un assoluto nativo diventa `p.relative(root, file)` (su Windows ignora le maiuscole: `C:\git\TEST\prova.py` con radice `C:\git\test` dà `prova.py`). Un relativo diventa `p.normalize(file)`. Un assoluto Windows su POSIX dà null.
D3. Se nessun percorso è valido (inesistente, esterno, `../`, altro disco, assoluto estraneo) non esce nessuna nota: anche un segnaposto copiato alla lettera verrebbe rifiutato.
D4. Nuova nota sulle classi: comincia con l'azione, è legata a ROUTING e raggruppa per modello ed effort nell'ordine delle classi della policy. Posizione e resto del diniego non cambiano. Testo esatto con la policy attuale:
```
con il modello attuale, per la classe che indichi in ROUTING passa anche model nella chiamata: sonnet per build, regressione, revisione, sviluppo; sonnet con effort low per meccanica; haiku con effort low per ricerca, catena.
```

Codice di `.claude/hooks/validate-agent-brief.cjs` (esportare `relativeCandidate` e `suggestedPath`):
```js
// Percorso citato reso relativo alla radice, con barre /; null per un assoluto di un altro sistema.
function relativeCandidate(root, file, p = path) {
  if (!p.isAbsolute(file) && path.win32.isAbsolute(file)) return null;
  const rel = p.isAbsolute(file) ? p.relative(root, file) : p.normalize(file);
  return rel.split(p.sep).join('/');
}
// Valore per INPUT_FILES solo se filePath, lo stesso giudice del controllo, lo accetta come file esistente.
function suggestedPath(root, file) {
  const rel = relativeCandidate(root, file);
  try { filePath(root, rel, true); return rel; } catch { return null; }
}
function inputFilesNote(meta, input, root) {
  if (meta === SKIP || meta.INPUT_FILES !== undefined) return [];
  const file = citedFile(input);
  const rel = file === null ? null : suggestedPath(root, file);
  return rel === null ? [] : ['Se indichi i file, usa INPUT_FILES: ' + JSON.stringify([rel]) + ' a inizio riga.'];
}
// Tetti superati dal modello attuale, raggruppati per "modello[ con effort E]" nell'ordine della policy.
function ceilingGroups(x) {
  const groups = new Map();
  for (const [cls, rule] of Object.entries(x.policy.classes)) {
    if (!exceeds(x, cls)) continue;
    const key = rule.maxModel + (rule.maxEffort ? ' con effort ' + rule.maxEffort : '');
    groups.set(key, [...(groups.get(key) || []), cls]);
  }
  return [...groups].map(([key, list]) => key + ' per ' + list.join(', '));
}
function classNote(x) {
  const parts = ceilingGroups(x);
  return parts.length ? ['con il modello attuale, per la classe che indichi in ROUTING passa anche model nella chiamata: ' + parts.join('; ') + '.'] : [];
}
```
In `collectProblems`: `inputFilesNote(meta, st.sections.INPUT, root)`.

Alternative scartate: nota col solo formato (rifiutata se copiata); primo file citato che esiste (cambia `citedFile` e T14); FILE_TOKEN per gli assoluti POSIX (cambia il rilevamento); nota sul modello dentro ROUTING_ERROR (cambia i problemi letti da altri test); riscrivere i controlli di `filePath` nell'hook (due giudici divergono).

File: `.claude/hooks/validate-agent-brief.cjs`; `tests/brief-errori.test.cjs`; `previous-files.json` (accodare `f98ca30a3d36e074dff81339d2e4090deca603414d6c2c1a61bf659e8ba8030a` a `sidebarHashes[".claude/hooks/validate-agent-brief.cjs"]`). Fase 2: `CHANGELOG.md`. Non si toccano policy.cjs, icm.cjs, gli altri sette test, .icm/brief-errori, .icm/nota-input-files (nessun altro test cita la vecchia nota: verificato con grep).

Attese esistenti che cambiano in tests/brief-errori.test.cjs (solo queste):
- A1 NOTE_ALL: nuovo valore uguale al testo di D4. Gli usi restano come sono.
- A2 T4, `NOTE_ALL.includes('ricerca (haiku, effort low)')` diventa `NOTE_ALL.includes('haiku con effort low per ricerca, catena')`; il titolo di T4 si adegua alla nuova forma.
- A3 T14 e T15: all'inizio si creano nella radice del test b.js, a.js, prova.p1, prova.pytho e src/a.js (helper `write`). Le attese restano identiche.
- A4 T15: le righe che si aspettavano `["C:\\x\\prova.py"]` diventano `assert.deepEqual(filesNotes(root, 'leggi C:\\x\\prova.py'), [])`, perché confermavano il difetto. Titolo: «T15 nota da sola con percorso relativo; percorso Windows esterno senza nota».

Test nuovi, su Linux e Windows senza condizioni sul sistema:
- T17a nessuna nota: `leggi nuovo.py` (inesistente); `leggi ../prova.py`; `suggestedPath(root, path.join(path.dirname(root), 'prova.py'))` è null.
- T17b: `leggi src/../prova.py` dà [FILES_NOTE]; `suggestedPath(root, path.join(root, 'prova.py'))` è 'prova.py'.
- T17c: il JSON estratto dalla nota di T17b, messo in INPUT_FILES con FSR, ROUTING: revisione e model sonnet, passa `validate` senza errori.
- T17d `relativeCandidate`: ('C:\\git\\test','C:\\git\\TEST\\prova.py',path.win32) → 'prova.py'; ('C:\\git\\test','C:/git/test/src/a.js',path.win32) → 'src/a.js'; ('C:\\git\\test','C:\\x\\p.py',path.win32) → '../../x/p.py'; ('C:\\git\\test','D:\\x\\p.py',path.win32) → 'D:/x/p.py'; ('/r','C:\\x\\p.py',path.posix) → null; ('/r','src/../a.js',path.posix) → 'a.js'.

Criteri di accettazione:
- C1 Nessuna nota emessa viene rifiutata da `filePath(root, v, true)`; T17c lo prova con `validate`.
- C2 I casi di D2 e D3 sono provati su Linux e Windows.
- C3 `validate`, `checkInputFiles`, ammissioni, dinieghi, primo messaggio, error.reason e telemetria invariati.
- C4 Cambiano solo A1-A4; nessuna asserzione tolta senza sostituto.
- C5 CRAP sotto 10; mutanti sopravvissuti nelle funzioni toccate uccisi o motivati.
- C6 Nuova sezione del CHANGELOG in cima, vecchia intatta.

Test mirati: `node --test tests/brief-errori.test.cjs tests/brief-reuse.test.cjs tests/attempts-hook.test.cjs tests/architect-profile.test.cjs tests/routing.test.cjs tests/isolation-notice.test.cjs tests/chain-profile.test.cjs tests/install-distribution.test.cjs`
