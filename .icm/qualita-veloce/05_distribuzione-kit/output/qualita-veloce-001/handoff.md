# Handoff 05_distribuzione-kit

BASE_05 = 8bb5c2c97c65b4e0d44ee90f26b0fdf70221bdf6. Codice scritto dal worker nel clone candidato (base dd38114), diff letto e copiato dall'orchestratore.

## Aggiunto
- `install.cjs`: `tools/ub-quality/bail-runner.cjs` tra gli asset extra.
- `tests/kit-extra-assets.test.cjs`: A13, ogni `require` relativo di un asset extra deve portare a un file distribuito; con caso negativo su un kit finto.

## Modificato
- Elenco `extra` del test, titolo e attesa di A10b (tre asset), commento accanto a `extraAssets`.

## Corretto
- F1: il wrapper di crapper e mutator non partiva nei progetti installati («Cannot find module './bail-runner.cjs'», osservato con un'installazione reale di prova). Difetto introdotto dalla fase 02 di questa catena.

## Motivi
- Solo percorsi esatti, nessun prefisso: `tools/ub-quality/altro.cjs` resta escluso.
- A13 non elenca file a mano, quindi segnala anche futuri moduli dimenticati.

## Criteri
- K1: A10b. K2: A10. K3: A11. K4: A13.
- K5: vedi l'esito rosso sotto. K6: comando sotto; nessun nuovo skip, todo, only o process.platform nel diff.
- K7: ricevuta v2 della fase. K8: `git diff --name-only` elenca, per il codice, solo i due file previsti.

## Comandi ed esiti
- Rosso prima della correzione (riferito dal worker, `node --test tests/kit-extra-assets.test.cjs` con `install.cjs` di partenza): 1 superato, 4 falliti (A10, A10b, A11, A13). A13 nomina `tools/ub-quality/bail-runner.cjs`. Scostamento da K5: A10 fallisce prima, al confronto dei byte (ENOENT sul file mancante), e non arriva al messaggio «Cannot find module»; il difetto provato è lo stesso.
- Verde, rilanciato dall'orchestratore: `node --test tests/kit-extra-assets.test.cjs tests/ptc-local-install.test.cjs`, 10 su 10.
- Giro di qualità 05:34:06 - 05:35:30 UTC. Crapper: nessuna funzione toccata con CRAP pari o superiore a 10.
- `delivery.cjs check`: non eseguito, le modifiche sono avvenute nel clone candidato.
- Suite completa: non eseguita in questa fase (spetta a percorso-leggero 06).

## Mutanti
- La riga toccata di `install.cjs` è una costante di modulo e il mutator non vi trova punti da mutare: sulla correzione il mutator non dà quindi una prova propria. La danno A10, A10b, A11 e A13, rossi senza la correzione.
- Sul resto del file, con i soli due test della fase: 79 eliminati, 66 sopravvissuti, 106 non coperti su 251, 1 timeout. Sono tutti in funzioni non toccate (soprattutto `install` e `cli`), provate da altri test non inclusi qui.

## Dryer
Dryer: 0 coppie toccate, 0 motivate, 98 non toccate, log 21de58b04e67

## Voci aperte
- CI Windows: da leggere dopo la pubblicazione.

## Limiti e voci da verificare
- Possono risultare non attuali le ricevute di altri run che dichiarano questi file (ptc-v3, residui, kit-difetti): non rigenerate.
