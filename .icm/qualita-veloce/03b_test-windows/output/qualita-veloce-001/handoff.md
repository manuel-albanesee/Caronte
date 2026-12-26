# Handoff 03b_test-windows

BASE_03b = 79f1a4c. Codice scritto dal worker nel clone candidato, diff letto e copiato dall'orchestratore.

## Aggiunto
- `tests/repository-setup.test.cjs`: «planRepository: root raggiunta da un link ha l'esclusione del repository» (regressione W2) e «planRepository: root fuori da un repository Git non ha esclusione» (caso negativo).

## Modificato
- `tests/light-path.test.cjs:15` (W1): `GIT_CONFIG_GLOBAL` vale `'NUL'` su win32 e `os.devNull` altrove. È configurazione, non un test condizionato.

## Corretto
- `repository-setup.cjs`, `findExclude` (W2): il toplevel di Git si confronta con la root canonicalizzata. Prima una root raggiunta da un link, o da un percorso breve di Windows, perdeva l'esclusione.

## Motivi
- W2 è un difetto del prodotto, quindi è corretto nel prodotto e non nel test.
- W4 non è qui: vedi «Spostamento di W4» nel contratto. È requisito obbligatorio di percorso-leggero 04_banco.

## Comandi ed esiti
- Regressione W2 senza correzione (riferito dal worker): rossa, atteso `.../.git/info/exclude`, ottenuto `null`. Con la correzione: verde.
- W1: nessun rosso possibile su Linux, il difetto esiste solo su Windows.
- `node --test` sui due file, rilanciato dall'orchestratore: 116 su 116.
- Casi negativi: fuori da Git `null` (nuovo test); sottocartella `null` (test già esistente «errore se il percorso exclude non e individuabile e root diversa dal toplevel»).
- crapper: massimo 8 (`downloadCheckout`, non toccata); `findExclude` 5,1.
- mutator su `repository-setup.cjs`, funzione toccata: 10 eliminati su 10, 0 non coperti, 0 timeout, su 98 siti del file; 70 secondi in tutto (02:33:46 - 02:34:56 UTC).
- `delivery.cjs check`: non eseguito, le modifiche sono avvenute nel clone candidato.
- Suite completa: non eseguita in questa fase (spetta a percorso-leggero 06).

## Mutanti
Nessun sopravvissuto.

## Dryer
Dryer: 0 coppie toccate, 0 motivate, 98 non toccate, log 64114eed2e62

## Voci aperte
- CI Windows: aperta. Commit d76d5c1, run 51896133186: tre test di questa fase rossi (vedi Riapertura F2). Esito dopo la correzione da registrare alla prossima pubblicazione; la CI verde è condizione per il merge su main.

## Limiti e voci da verificare
- L'efficacia di W1 e W2 su Windows non è ancora provata.
- Possono risultare non attuali le ricevute di altri run che dichiarano questi file (bench-kit, headroom-install-merge, ptc-bench, ptc-v3): non rigenerate.

## Riapertura F2
- Perché: su Windows (run 51896133186) tre test di `tests/repository-setup.test.cjs` confrontavano testi di percorso diversi per lo stesso file (nome breve 8.3 e nome lungo). Il prodotto era corretto.
- Correzione: solo il test. `sameFile` confronta i due percorsi risolti con `fs.realpathSync.native`; tre usi. `repository-setup.cjs` invariato.
- Prova negativa del worker: atteso `.git/config` al posto di `info/exclude`, 1 test rosso su 30; modifica annullata.
- Nuovo giro (05:30:32 - 05:33:08 UTC): mutator su tutto il file, 94 eliminati su 98. I 4 sopravvissuti sono in funzioni non toccate dalla fase (`git`, `mergeable`, `planRepository`, `collectExclusions`); `findExclude` non ne ha. Le sezioni «Comandi ed esiti» e «Mutanti» sopra riguardano il giro precedente, limitato alla funzione toccata.
