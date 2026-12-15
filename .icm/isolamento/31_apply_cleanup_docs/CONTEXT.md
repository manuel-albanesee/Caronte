# 31_apply_cleanup_docs — apply, discard, ripresa, documentazione

Leggi `.icm/isolamento/DESIGN-L3.md` punti 6-7 e le fasi 29-30 già consegnate. Implementa in `.claude/routing/delivery.cjs` i comandi `apply <id> <report.json> --confirm` e `discard <id>` (solo coordinatore: rifiutano evento/ambiente da worker; aggiorna il messaggio d'uso della CLI), il cleanup dopo APPLIED/NOOP/RECOVERED, e documenta: sezione "Consegna isolata" in `.claude/routing/CONSEGNA.md`, righe V02, V03, V10 e stato in `docs/Caronte_Dossier_Accettazione_Isolamento.md` (V10 dal vivo con claude -p resta da fare al coordinatore: scrivi "da collaudare dal vivo" fino a esito reale), nota in README/GUIDA solo se già parlano della consegna.

Perimetro scrivibile: `.claude/routing/delivery.cjs`, `.claude/routing/CONSEGNA.md`, `docs/Caronte_Dossier_Accettazione_Isolamento.md`, `tests/isolation-candidate.test.cjs`, handoff `.icm/isolamento/31_apply_cleanup_docs/output/isolamento-001/handoff.md`.

Test: V03 apply (file reali uguali ai postimage, indice invariato); V02 report alterato dopo la firma -> BLOCCATO report-non-approvato; apply head-cambiato, conflitto, NOOP ripetuto; ripresa (candidateDir mancante -> errore, journal started -> RECOVERED); cleanup dopo APPLIED e `discard` che libera active.json; apply/discard negati a un worker.
