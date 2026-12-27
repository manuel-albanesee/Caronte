# Handoff 01_installazione: analisi-statica-001

## Criteri di accettazione

- `node --test tests/lint-tools.test.cjs`: 27 test verdi in circa 0,2 s, senza rete. Esito: verificato.
- Prova con lo strumento vero: `lint-tools.cjs install` e poi `check` escono con 0. Esito: verificato.

## Azioni e motivi

- Aggiunto: `eslint/package.json` e `package-lock.json` con versioni esatte e integrity per ogni voce. Motivo: `npm ci` rifiuta un pacchetto diverso da quello previsto.
- Aggiunto: `lint-tools.cjs` con cartella legata allo sha del lockfile. Motivo: una versione nuova non altera quella in uso.
- Aggiunto: `renameRetry` propria, senza `formal-tools.cjs` (E7). Motivo: quel file non viene distribuito con il kit.

## Duplicazioni motivate

- bab41fa264b0, 150f14a34f9e, d24e7748c7bf: aiuti di poche righe dei test (cartella temporanea, chiamata finta della CLI); ogni file di test si legge da solo.
- fb3c438e1d6e: gestione della riga di comando uguale a quella di `formal-tools.cjs`, che non viene distribuito (E7).

Dryer: 4 coppie toccate, 4 motivate, 119 non toccate, log 220f364d1933
