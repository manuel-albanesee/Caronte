# Handoff 06_doc (autopilota-001)

## Esito
- `docs/Caronte_Autopilota.md` (nuovo): approvazione, stati, limiti, ordine dei controlli, ricevuta, rischi. Una regola in `CLAUDE.md`, un paragrafo in `sviluppo-icm`, il punto 9 in `ub-mode`.

## Azioni e motivi
- Scritto da implementazione-haiku; testi confrontati dall'orchestratore con `autopilot.cjs` e `coordinator-stop.cjs`.
- Corretti in revisione: limite di Stop consecutivi confuso con stopCheck, garanzia eccessiva sulla falsificazione, ordine dei passi della ricevuta, prompt pianificati, Git pulito riferito ai soli file tracciati.
- Solo documentazione senza logica: crapper, dryer e mutator non si applicano.

## Rischi aperti
Quelli della sezione `## Rischi` della guida: nessuno provato in una sessione Claude vera.

## Ripresa
Prossima fase: 07_kit. Anche le due skill modificate entrano in `autopilotHashes`.
