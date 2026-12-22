# Handoff 03_misura (ptc-bench-v3-live-001)

## Log (Keep a Log)

- Added: `misura.md` con sintesi (righe di summaryLines identiche), tabella, ricette, verdetto, limiti.
- Added: sottosezione `### Misura v3 delle ricette (reale)` in `docs/Caronte_PTC_Benchmark.md`, dentro `## Limiti`, con le righe "risparmio C" e "decisione C" identiche.
- Changed: nel Protocollo v3 la frase su Pilota e Conferma (restano non eseguiti, misura A/C ridotta eseguita) e quella sul runner (ora in `tools/ptc-bench/live-v3.cjs`).
- Motivo: rispondere alla domanda sul risparmio reale delle ricette v3.

## Comandi per i numeri

Nessun comando eseguito dal worker (vincolo: nessuna shell). Numeri ricevuti dal brief dell'orchestratore, calcolati con `summaryLines` di `live-v3.cjs` e `metrics-v3.cjs`. Da verificare dall'orchestratore con il verify del manifest.

## Esito test documento

`node --test tests/ptc-bench-doc.test.cjs`: non eseguito dal worker; lo esegue l'orchestratore.

## Differenze rispetto alle conclusioni v2 nel documento

- v2: la PTC non fa risparmiare (breakEven nessuno) su un compito sintetico con 5 repliche; v3 conferma l'assenza di risparmio per le ricette (-15.5% costUsd, -39.8% modelEquivalent, decisione mantenere il nativo), ma su B01-B04 con 3 repliche.
- v3 aggiunge cause osservate, non misurate: descrizione di `ptc_run` con la sola ricetta grep_rank e contratto citato inesistente; nessuna riga C risolta con il solo `ptc_run`.
- Accuratezza uguale in A e C (83.3%), mentre in v2 ON era minore o uguale a OFF.
