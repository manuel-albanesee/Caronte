# Handoff 01_codice (riuso-delega-001)

Dryer: 3 coppie toccate, 3 motivate, 157 non toccate, log b82e7f56893d

## Criteri di accettazione
1. R1-R8 danno il messaggio esatto; sola lettura e architetto-icm non cambiano; `nessuno: <motivo>` di 3 parole è sempre accettato. Test: tests/brief-reuse.test.cjs.
2. La scelta è in `reuse.json` accanto a plan.json dopo authorize; un errore di registrazione non nega la delega.
3. Nei test esistenti il campo è stato aggiunto alle sole deleghe di scrittura, senza togliere asserzioni.

## Log di azioni e motivi
- validate-agent-brief.cjs: aggiunte reuseHint, parseReuseRef, parseReuse, insideRoot, checkReuseRef, checkReuse, recordReuse. Motivo: una regola per funzione, complessità sotto 10.
- L'hook non avvia la ricerca: la suggerisce soltanto, e solo quando nega.
- tests/attempts-hook, policy, routing: riga `RIUSO: nessuno: nessuna funzione nuova` nei brief di scrittura.
- denyReason: tolto il ternario annidato, stessi risultati e stessa precedenza. Motivo: problema vecchio dell'analisi statica nel file toccato, correggibile qui.
- brief-reuse.test.cjs: test di recordReuse dentro un repository Git. Motivo: due mutanti sopravvivevano perché i test precedenti giravano fuori da Git.

## Duplicazioni motivate
- eb9ad2883bf2, b147cbfec27d, 89fa1c43bc1f: tre righe che creano e tolgono una cartella temporanea nei test; ogni file di test resta autonomo come gli altri.

## Problemi dell'analisi statica esistenti
- 128e58abb3e5c337, 4393c45fae907aa2, efaae7da0d52c007: espressioni regolari del brief, già presenti e non toccate; cambiarle modifica la lettura di tutti i brief, quindi restano nell'elenco.
- fc9d36f457f23512, 2d30fa62bd162e74 (assegnazioni annidate in tests/routing.test.cjs, righe 52 e 53): si eseguono solo su Windows, qui la correzione non sarebbe provabile. L'argomento non usato alla riga 551 è stato invece tolto.
