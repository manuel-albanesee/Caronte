# Fase 01_doc: riferimento al repo upstream MXC

Comandi dalla root del progetto.

Scrivi `docs/Caronte_Riferimento_MXC_Upstream.md` (italiano). Contenuto: link https://github.com/microsoft/mxc, scopo di MXC (sandbox per codice non attendibile, backend ProcessContainer/IsolationSession/ecc., SDK Rust/.NET/Node), perche' serve a Caronte (isolamento subagenti, vedi docs/Caronte_Evidenze_P1_MXC.md, errore 0xC0000142 del figlio Node), stato dello sviluppo upstream osservato il 2026-12-17 (ultimo commit bdced11, 2026-12-16, sviluppo attivo: IsolationSession, ProcessContainer, wxc-exec), e come usarlo per riprodurre il problema di esecuzione (clone, build.bat/build.sh, sonda tools/mxc-probe). Decisione: il codice upstream non si modifica qui finche' lo sviluppo e' attivo; eventuali fix vanno proposti upstream o in un fork. Nessun segreto. Scrivi anche `.icm/mxc-doc/01_doc/output/mxc-doc-001/handoff.md` con 3 righe di esito.
