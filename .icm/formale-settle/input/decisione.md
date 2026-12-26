# Decisione PR 4 (decisione-opus, 26/12/2026): settle con vera prova di qualità (P06b/R3)
Difetti R3a, R3b; casi T23, T24, T26 (F11). Due fasi ICM. File di produzione: solo .claude/routing/light-path.cjs (distribuito: hash precedente in previous-files.json, sidebarHashes). quality-receipt.cjs e icm.cjs invariati.
Principio: la chiusura registrata resta storica (dopo il settle una modifica non riapre il debito, test 19); la validità attuale è solo diagnostica in status.
## Fase 01_marker (R3b, T24 sui marker)
File: light-path.cjs, tests/light-path.test.cjs, tests/formal-baseline-routing.test.cjs (solo se serve), tests/fixtures/formal/findings.json (R3b corretto), formal/properties.json, previous-files.json.
- readMarker(root,id,nome) -> {present, ok, data, reason}: JSON.parse protetto, poi forma.
- MARKER_SHAPE, validatori puri:
  - quality-ok.json {esito:'ok', sha: hex64}; void.json {reason:'deleted'|'baseline'};
  - superseded.json {by}: UUID, diverso da id, light.json di by con remediates===id;
  - settled.json v1 (senza version) {esito:'icm', manifest, stage, receiptSha256 hex64, at ISO}: chiude come storica;
  - settled.json v2: v1 + {version:2, scope:{debt, owner, root, base, files[], tests[], stageDir}, attempt:{transferredSha256, icmAt}, artifacts:{quality, review, icmReceipt, policy} hex64}; chiude solo se scope.debt===id e manifest/stage coincidono con transferred.json.
- markerState(root,id) -> {closed, storica, problemi[]} al posto di OWN_MARKS.some(has); transferOwner e hasOwn usano il marker valido, non l'esistenza.
- Messaggio: «<id>/<nome>: marker malformato (<motivo>); il debito non è considerato chiuso.» mostrato da status. Motivi: JSON non valido; campo <k> mancante o di tipo errato; scope di un altro debito; versione <v> non supportata.
Test: R3b; T24a per ognuno dei quattro marker non JSON e con campo errato (debito aperto, messaggio in status); T24b settled v2 di un altro debito; superseded con by non UUID; v1 ben formato chiude con storica true.
## Fase 02_prova (R3a, T23, T24, T26), dipende da 01
File: gli stessi più .claude/routing/CONSEGNA.md (distribuito: hash precedente).
- Via CHECK_MARK e receiptOf. _deps = {check: qr.check} esportato, sostituibile solo dai test.
- settle(root,id): transferred.json valido -> fase del manifest con ricevuta ICM valida -> <dir fase>/output/quality.json e review.json leggibili -> i file di codice del debito stanno negli output della fase e in quality.json -> review.baseRef === 'light:' + rootOf(root,id) -> _deps.check(root, <dir fase>, <test node del piano>, {}) ok -> salva settled v2. Controlli economici prima, check (che esegue i test) per ultimo.
- buildProof con sha di quality.json, review.json, ricevuta ICM, .claude/routing/policy.json; attempt.icmAt = at della ricevuta.
- proofCurrent(root,id) -> {ok, motivi}: confronta gli sha con i valori attuali, solo per status.
Messaggi (tutti finiscono con «; il debito resta aperto.»):
- settle <id>: la fase <stage> di <manifest> non ha una ricevuta ICM valida (<motivo>)
- settle <id>: file di codice del debito non coperti dalla fase o da quality.json: <file>
- settle <id>: review della fase con base <b>, attesa <base>; rigenera con review <dir> --base <base> e poi check <dir>
- settle <id>: prova di qualità non valida (quality-receipt.cjs check <dir>): <motivi>
Test: T23/R3a verify che stampa «quality-receipt.cjs check» ed esce 0 con qr.check reale: settle rifiuta, settled.json assente, debt() ancora x; T24c output cambiato: ricevuta ICM non valida; T24d dopo il settle cambiano policy.json o quality.json: debito chiuso, proofCurrent.ok false col motivo; T24e base diversa rifiutata; file del debito fuori dagli output e test assenti rifiutati; T26 rimedio leggero chiuso con close e rimedio ICM chiuso con settle, prova v2 completa (qualità reale se costruibile, altrimenti _deps.check iniettato e motivato). I test «19 settle» esistenti creano quality.json e review.json nella fixture e iniettano _deps.check; tutte le asserzioni restano; «verify senza» e «ricevuta assente» passano ai messaggi nuovi.
findings.json: R3a e R3b a corretto. properties.json F11: T23, T24, T26 con i test nuovi; T25, T22, T32 restano vuoti.
CONSEGNA.md, punto sul debito: «Il verify della fase è `node .claude/routing/quality-receipt.cjs check <dir-fase>` e la base si scrive `review <dir-fase> --base light:<id>`. Subito dopo il check lancia `node .claude/routing/light-path.cjs settle <id>`: settle riesegue il controllo di qualità sulla directory di fase e scrive la chiusura solo se la ricevuta ICM è valida e la qualità copre i file di codice del debito, con la base attesa e i test del piano. Il testo del comando non vale come prova. Un marker malformato non chiude il debito.»
## Criteri
CRAP sotto 10 per ogni funzione toccata, mutator senza sopravvissuti non motivati (solo funzioni toccate), nessun test saltato. Test mirati: tests/light-path.test.cjs tests/formal-baseline-routing.test.cjs.
