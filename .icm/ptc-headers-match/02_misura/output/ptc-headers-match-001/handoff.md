# Handoff 02_misura (ptc-headers-match-001)

## Added

- `misura.md`: tabella prima/dopo delle mediane, summaryLines verbatim, R8 come controllo negativo, limiti, decisione.
- `docs/Caronte_PTC_Benchmark.md`: sottosezione `#### Correzione di R4` in fondo a `### Adozione e banco equo`, prima di `## Conclusione`.

## Changed

- `CLAUDE.md`: punto «PTC locale» senza `file_headers` e senza rinvio al run ptc-headers-match; pochi campi iniziali di molti file con Grep.
- `.claude/skills/ptc-locale/SKILL.md`: tolta `file_headers` (da tre operazioni, non più quattro; Grep per i campi iniziali).
- `docs/Caronte_PTC_Default.md`: allineata la frase sulla regola di CLAUDE.md (solo sola lettura senza Bash; `icm_summary`, `file_stats`, `multi_grep`).

## Comando e spesa

Eseguito dall'orchestratore: `PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --suite reali --profile lettura --reps 3 --cases R1,R3,R4,R5,R8 --budget-usd 2.5 --out .icm/ptc-headers-match/02_misura/output/ptc-headers-match-001/results.json`. Spesa costUsd da summary.txt: 1.6412 USD (`meta.spentUsd` non riletto dal worker).

## Decisione su file_headers

R4 mediana costUsd: A 0.0552, C 0.0731, quindi `keep` falso: `file_headers` tolta da CLAUDE.md e SKILL.md. Motivo: in 2 sessioni su 3 C ha usato `file_headers` con lines 20 senza match (17 KB), nella terza Grep; `match` mai usato.

## Test mirati

Non eseguiti dal worker (nessun comando di shell consentito). Li esegue l'orchestratore, insieme al check della fase e al ricontrollo della ricevuta ptc-adoption 04.

## Seguito

La descrizione di `ptc_run` in `tools/` non è stata toccata: una nuova fase deve togliere `file_headers` dalla frase della descrizione. Qualità: esente (solo documentazione e configurazione testuale, nessuna logica).
