# Decisione: requisiti con versione (decisione-opus, 27/12/2026)

Scelta: un file Markdown per funzionalità in `docs/requisiti/`, criteri a riga singola e sezione `## Accettazioni` nello stesso file, con un digest per criterio. Il digest scade appena cambia il testo. Un modulo nuovo `.claude/routing/requirements.cjs` e due agganci in `.claude/routing/delivery.cjs`. L'accettazione è testo senza firma: il sistema rileva l'incoerenza, non la frode.

1. Formato. `docs/requisiti/<argomento-scelta>.md`, nome come per le decisioni. Front matter: id (`req-<data>-<nome>`), type: Requirement, description, status (attivo|superato), revision (intero positivo), validFrom, validTo, supersedes, sourceRef.
   Criteri: `^- ([A-Z]+-\d{2,})( \(ritirato\))?: (.{1,300})$` sotto `## Criteri`.
   Accettazioni: `^- ([A-Z]+-\d{2,}) r(\d+) ([0-9a-f]{12}) (\d{4}-\d{2}-\d{2}) review=([0-9a-f]{8})$` sotto `## Accettazioni`.
   Una riga che inizia con `- ` in queste sezioni e non rispetta la forma è un errore: `Errore: riga non valida in <file>: <riga>.`
   Digest = primi 12 hex di sha256(id + "\n" + testo normalizzato: NFC, CRLF in LF, spazi compressi, trim).
2. Piano: campo facoltativo `requirement: "docs/requisiti/x.md"`; gli ID di `criteria` devono essere criteri attivi del file. Caronte salva `requirementRef: {file, id, revision, digests}`; chi delega non lo scrive.
3. Accettazione: `requirements.cjs accept <REVIEW_ID>` in sola lettura stampa le righe da incollare (le incolla una delega). Solo se la review è `proven-pending-coordinator-review` e i digest del piano sono uguali a quelli del file attuale. Un criterio `untestable` non riceve accettazione. Vale il digest, non la revisione. Se ci sono più accettazioni dello stesso criterio conta l'ultima riga.
4. `requirements.cjs status [file...]` (senza file: tutti quelli di docs/requisiti tranne README). Righe esatte:
   - `AC-01 accettato (r2)`
   - `AC-02 da rivalutare: testo cambiato dopo l'accettazione r1`
   - `AC-04 mai accettato`
   - `AC-03 ritirato`
   - `Errore: AC-04 cambiato senza aumentare revision (accettato a r2, file a r2).`
   - `Errore: accettazione di AC-09 senza criterio corrispondente.`
   - `Errore: ID ripetuto AC-01 in docs/requisiti/x.md.`
   Esce 0 senza errori né criteri da rivalutare, altrimenti 1; uso errato 2. `mai accettato` non dà errore.
5. Testo cambiato a parità di revision: errore, e `plan` rifiuta con lo stesso messaggio. ID tolti: restano con `(ritirato)`, mai riusati.
6. Firme: normalizeText(text), criterionDigest(id,text), parseRequirement(text,file) -> {meta, criteria:[{id,text,retired}], acceptances:[{id,revision,digest,date,review}], errors}, checkRequirement(req) -> string[], statusOf(req) -> [{id,state,line}], planRequirement(root,spec) -> requirementRef|undefined, acceptanceLines(root,reviewId,today) -> string[], main(argv, io) -> codice.
   Messaggi: `Requisito non trovato: <file>.`; `Criterio <id> assente o ritirato nel requisito <file>.`; `Requisito cambiato dopo il piano: <id>; prepara un nuovo piano.`; `La review non è provata: nessuna accettazione.`; `requirement deve essere un file .md di docs/requisiti.`
7. TLA+ `RequirementAcceptance` in formal/suites/requirements.json: RQ_SAFE (accettato ⇒ digest dell'accettazione = digest del testo attuale, e il testo accettato è quello del piano provato). Mutanti: RQ_M1 `status` confronta la revisione invece del digest; RQ_M2 `accept` usa il digest del file attuale invece di quello del piano. Raggiungibilità: RQ_PROBE_NeverAccepted. Niente Z3: la tabella di statusOf è piccola e la copre un test esaustivo.
8. Fasi: 01 modello TLA+ (prima del codice, come nelle altre catene); 02 formato, parser, digest, stato e CLI status; 03 aggancio plan e accept; 04 documenti (CONSEGNA, GUIDA, CHANGELOG, docs/requisiti/README.md, file d'esempio vero, CI, confronto-formale, decisione).
9. Test più utile, da inizio a fine su repository temporaneo: r1 con AC-01, piano che lo cita, review provata, accept, righe incollate -> status 0; testo cambiato con revision 2 -> da rivalutare, 1; testo cambiato senza revision -> errore e plan rifiutato. Digest uguale con CRLF e LF.
10. Non ora: factory/requirements, estrazione, firme, database, scheduler, campi strutturati, citazione obbligatoria, scadenza quando cambia il test, scrittura diretta nel file, interruttori.
