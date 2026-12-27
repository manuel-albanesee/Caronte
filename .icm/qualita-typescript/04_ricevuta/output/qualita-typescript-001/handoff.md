# Handoff 04_ricevuta: qualita-typescript-001

## Criteri di accettazione

- Test mirati verdi: `node --test tests/quality-receipt-runners.test.cjs`, 13 test, 0 falliti. Esito: verificato.
- Suite formale con `--strict`: T01 e T02 verificate, exit 0.

## Azioni e motivi

- SUPPORTED ammette anche `.mts` e `.cts`, perche' i progetti TypeScript con moduli ES o CommonJS espliciti usano queste estensioni.
- `check` rilancia i test con il runner della ricevuta (node, vitest o jest) e non piu' sempre `node --test`, perche' la verifica deve eseguire lo stesso comando che ha prodotto la ricevuta.
- L'impronta del mutator include il runner solo per vitest e jest (nome e versione): per node la chiave resta assente, cosi' le ricevute esistenti non cambiano.
- Il typecheck e' facoltativo; diventa obbligatorio (ricevuta v2) se esiste tsconfig.json e tra gli output c'e' un file ts, tsx, mts o cts, perche' senza tsconfig non c'e' nulla da controllare.
- Le ricevute node con soli JavaScript restano invariate, per compatibilita' con quelle gia' emesse.
- Test aggiunti per i mutanti sopravvissuti: forma del typecheck (un campo sbagliato alla volta), testCommand non valido in v2, toolsDir da UB_TOOLS_DIR; copertura di fingerprintReasons (accettata se nulla cambia, rifiutata se cambia la versione di vitest).

## Difetti trovati

- D-check: `check` non rilanciava col runner della ricevuta. Trovato per lettura del codice, poi riprodotto dal mutante M1 di TLA+ in 5 stati.
- Nessun difetto nuovo da TLA+ sul progetto corretto.


## Duplicazioni motivate

- c31f9fcd5259: aiuto `put` di quattro righe, uguale in `tests/quality-receipt.test.cjs`; ogni file di test del repository si legge da solo, senza moduli condivisi.
- b2b2f72916e1 e d62296e9074c: creazione di una cartella temporanea, simile a `architect-profile` e `chain-profile`; stesso motivo.
- Test: `planTests` legge ora ogni runner del registro e rifiuta un piano con runner diversi (C11). Il file di test è sceso da 18,5 a circa 6 secondi con controlli diretti al posto di repository temporanei.

Dryer: 3 coppie toccate, 3 motivate, 116 non toccate, log daa6c98ea819
