# M00.02 — Percorsi di delega alla baseline

Confine provider: il codice riceve eventi Agent/Task dal client esterno; non contiene il client né l'invocazione interna del provider. Campi osservati: subagent_type, prompt, model ed effort. L'inventario completo dei chiamanti è in evidence/M00.02.02/callers.log. La fixture di tests/dispatch-baseline.test.cjs esercita due profili indipendenti e il passaggio validate → stageContext → checkRouting → state.authorize.

| Percorso | Primo effetto persistente osservabile, subordinato alle condizioni | Punto di diniego |
|---|---|---|
| Scrittura ICM | gateCheck può scrivere plan-replans.json durante judge per un piano dichiarato e poi plan-result.json; seguono eventuali effetti di refresh e la transazione authorize. Il piano di consegna è stato creato prima della richiesta. | Validazione, gate ICM, checkRouting e attempts.guard; authorize rivaluta la policy sotto lock prima del grant. |
| Lettura ICM | stageContext chiama gate, che può aggiornare i file diagnostici del planner come sopra anche senza grant di scrittura. | stageContext/gate e checkRouting, prima di ogni autorizzazione di scrittura. |
| Leggero | Senza ICM non c'è gate del planner; checkRouting invoca light-path.evaluate, il cui refresh può regolare debiti preesistenti prima dell'authorize; quest'ultimo transaziona i suoi effetti e il grant. | needsEarlyGate/writeGate, controlli di classe e modello, guard e callback di authorize. |
| Architetto | stageContext non apre un gate; dopo i controlli registerArchitectRun può scrivere il registro dei run abilitati. | checkArchitectRun, checkArchitectCapability e checkRouting; enforceArchitectWrite controlla successivamente il run registrato e il percorso. |
| Catena | Se il brief indica ICM_STAGE, stageContext apre il gate e può scrivere stato diagnostico; senza fase si limita a caricare il manifest. I comandi successivi possono scrivere ricevute ICM. | stageContext e checkRouting; enforceWorker limita i comandi consentiti alla catena. |
| Diagnosi | In caso di errore hookOutput chiama blockTelemetry prima di raccogliere problemi aggiuntivi; la telemetria può scrivere se configurata. collectProblems usa readStage anziché gate e non ripete l'effetto del planner. | denyOutput restituisce permissionDecision deny; il diniego segue l'errore originale. |

Le scritture diagnostiche non sono grant, ma precedono alcune decisioni: vanno considerate nel disegno delle fasi successive. La tabella distingue effetti condizionali; non pretende che ogni richiesta li produca tutti. Riferimenti: validate-agent-brief.cjs validate, stageContext, hookOutput; formal/planner.cjs judge, checkReplan, gateCheck; policy.cjs checkRouting; light-path.cjs evaluate; delivery.cjs authorize/registerArchitectRun; state.cjs authorize.
