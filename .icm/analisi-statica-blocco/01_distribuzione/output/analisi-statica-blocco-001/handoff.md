# Handoff 01_distribuzione: analisi-statica-blocco-001

## Criteri di accettazione

- Ogni file di `tools/static-analysis` è un asset, `.caronte/lint/*` e `node_modules` no (D1). Esito: verificato, test verdi.
- Un'installazione in una cartella temporanea copia i file identici e `lint.cjs` si avvia (D2, D3). Esito: verificato, test verdi.
- L'aggiornamento automatico li include (D4). Esito: verificato, test verdi.

## Azioni e motivi

- Aggiunto: prefisso `tools/static-analysis/` in kitAsset e funzione `staticAnalysisFiles`, usata da `presentExtraAssets`. Motivo: un prefisso non lascia fuori i moduli nuovi e `install`, molto complessa, non si tocca.
- Cambiato: `snapshotAt` in auto-update.cjs legge anche tools/static-analysis ed è divisa in treeEntries, blobRequest e readBlobs. Motivo: senza, un aggiornamento non porterebbe lo strumento; le parti piccole si provano da sole.
- Corretto: due ternari annidati segnalati dal nuovo controllo sul codice appena scritto.

## Problemi vecchi nei file toccati

- 7f5db1369df70f82 (install.cjs, ternario annidato): dentro `install`, che questa fase non tocca.
- 9cc6cc92161a3d15 (auto-update.cjs, ternario annidato): in `applyCheckout`, non toccata; lo prende il comando di correzione.

## Duplicazioni motivate

- ddfb34c36014: aiuto `temporary`/`copyContent` di sei righe, uguale in kit-extra-assets; ogni file di test si legge da solo.

Dryer: 1 coppie toccate, 1 motivate, 133 non toccate, log 08efe7853447
