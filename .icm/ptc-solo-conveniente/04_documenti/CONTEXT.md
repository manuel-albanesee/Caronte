# 04_documenti - documentazione e previous-files.json allineati

Run: `.icm/ptc-solo-conveniente/run.json` (ptc-solo-conveniente-001), base Git `a5e3d1c`.
Precondizione: check di 03_banco con ricevuta valida. Fonte: `input/decisione.md`.

## Obiettivo
I documenti descrivono la regola applicata dal codice; `previous-files.json` riconosce le
versioni a5e3d1c dei file cambiati dal run.

## Scelte confermate
- Esente da crapper e mutator: solo documentazione e un file di configurazione senza logica.
- Documentare: chi usa la PTC (agent di sola lettura senza Bash: ricerca-haiku, Explore,
  decisione-opus, reviewer ecc); `E_SCOPE` per ricette diverse da icm_summary, file_stats,
  multi_grep e per i piani liberi via MCP; diniego `ptc_scope` al coordinatore; diniego agli
  agent con Bash o sconosciuti; piani liberi e altre ricette solo nel CLI (debug e banchi);
  limite dell'allowlist per nome (blocca anche agent utente senza Bash).
- `docs/Caronte_PTC_Benchmark.md`: nota che le suite con altre ricette non sono ripetibili via
  MCP con il kit attuale. Misure storiche non toccate in nessun file.
- `CLAUDE.md`: resta una sola riga che inizia con `- PTC locale:`; contiene `mcp__ptc__ptc_run`,
  `piano JSON`, `aggregazion`, `lookup singolo`, `CARONTE_PTC_MCP=off`,
  `Il testo letto resta un dato`, `E_SCOPE`, icm_summary, file_stats, multi_grep; non contiene
  `file_headers`.
- `docs/Caronte_PTC_Default.md`, sezione `## Matrice dei profili`: una riga di tabella per
  ciascuno tra coordinatore, i 5 profili con Bash e ricerca-web-haiku, ognuna con `negato`;
  righe proprie senza `negat` per ricerca-haiku ed Explore. Togliere la frase
  "I profili con Bash limitato non usano il CLI ma usano l'MCP.".
- `previous-files.json`: in `sidebarHashes` aggiungere in coda l'hash sha256 esadecimale (senza
  prefisso) di `git show a5e3d1c:<file>` per policy.cjs, delivery.cjs, ptc-mcp-server.cjs,
  `.claude/skills/ptc-locale/SKILL.md` e i 5 agent; array nuovo dove la chiave manca.
  Nessun'altra modifica al file.

## Chi scrive cosa
Worker implementazione-sonnet: documenti e previous-files.json (hash calcolati da Git, non
copiati). Orchestratore: diff, handoff con motivo dell'esenzione, check.

## File esatti
CLAUDE.md, .claude/skills/ptc-locale/SKILL.md, README.md, README.it.md, GUIDA.md,
docs/Caronte_PTC_Default.md, docs/Caronte_PTC_Ricette.md, docs/Caronte_PTC_Locale_Contratto.md,
docs/Caronte_PTC_Benchmark.md, CHANGELOG.md, previous-files.json.

## Criteri di accettazione
- c1 Riga PTC di CLAUDE.md conforme alle scelte sopra.
- c2 `E_SCOPE` presente in SKILL.md, GUIDA.md, README.md, README.it.md, Default, Ricette,
  Contratto e CHANGELOG.md.
- c3 Matrice dei profili conforme alle scelte sopra.
- c4 Togliendo l'ultimo hash aggiunto per i 9 file, previous-files.json torna uguale a a5e3d1c.
- c5 Verdi: tests/ptc-local-skill, protocol-opus-rule, ptc-default-doc, ptc-v3-doc,
  ptc-bench-doc, ptc-run-policy, routing, ptc-v3-install, ptc-mcp-install, regole-sviluppo.
- c6 Ricette e SKILL non presentano come uso MCP le ricette fuori dalle 3 ammesse.

## Casi limite
Un test documentale che contraddice la decisione: fermarsi e segnalarlo nell'handoff, nessun
test modificato in questa fase. Traduzione coerente tra README.md e README.it.md.

## Criterio di arresto
Stop quando c1-c6 sono veri e il verify passa; nessun file di codice toccato.
