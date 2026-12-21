# File di controllo del run ptc-v3

I file di controllo (`.claude/routing/*`, `.claude/hooks/*`, `.claude/settings*`) non sono negli `outputs` di nessuna fase. Nessun worker di fase li modifica. Se una fase ne ha bisogno, lo riporta nell'handoff. La modifica la esegue il coordinatore, fuori dal perimetro della fase, prima del `check` della fase.

Riferimenti a HEAD c6d3983:
- `.claude/routing/policy.cjs`:
  - righe 333-366: `ptcRecord` e conteggio delle chiamate in `<git-dir>/claude-routing-work/ptc-local/calls.jsonl` (record `{at, calls, planHash}`);
  - costante `PTC_MCP_RUN = 'mcp__ptc__ptc_run'`;
  - riga 366: messaggio "Per fan-out o aggregazioni su più letture usa mcp__ptc__ptc_run.".
- `.claude/routing/delivery.cjs`, righe 291-297: `PTC_MCP_TOOLS = new Set(['mcp__ptc__ptc_run', 'mcp__ptc__ptc_validate'])`.
- `.claude/settings.routing.example.json`, riga 41: matcher `^(Read|Grep|Bash|Edit|Write|MultiEdit|NotebookEdit|Skill|mcp__ptc__ptc_run)$`.

| Fase | File di controllo | Modifica richiesta | Obbligatoria | Esegue |
| --- | --- | --- | --- | --- |
| 01_completezza | nessuno | - | no | - |
| 02_policy | `.claude/routing/policy.cjs` (riga 366 e testi della regola PTC) | Verificare che il messaggio e la regola non citino più una soglia numerica di letture. Se la citano, allinearli al nuovo testo del default. | no, solo se resta la soglia | coordinatore |
| 03_telemetria | `.claude/routing/policy.cjs` (righe 333-359, `ptcRecord` e `calls.jsonl`) | Nessuna, se la telemetria scrive in un file separato (scelta preferita). Se invece scrive in `calls.jsonl`, adeguare `ptcRecord` ed evitare il doppio conteggio delle chiamate. | no | coordinatore |
| 04_grep_rank | `.claude/routing/delivery.cjs` (`PTC_MCP_TOOLS`), `.claude/routing/policy.cjs` (`PTC_MCP_RUN`), `.claude/settings.routing.example.json` (matcher, riga 41) | Solo se la fase aggiunge o rinomina un tool MCP: registrare il nuovo nome nel Set, nella costante e nel matcher. | no, solo con un nuovo tool | coordinatore |
| 05_ricette_testo | nessuno | - | no | - |
| 06_ricette_strutturate | nessuno | - | no | - |
| 07_fsr | nessuno | - | no | - |
| 08_router | come 04 | Solo se il router espone un nuovo tool MCP o un nome diverso. | no, solo con un nuovo tool | coordinatore |
| 09_handle | come 04 | Solo se gli handle richiedono un nuovo tool MCP, ad esempio per leggere un handle. | no, solo con un nuovo tool | coordinatore |
| 10_cache | come 04 | Solo se la cache espone un nuovo tool MCP, ad esempio per invalidarla o leggerne le statistiche. | no, solo con un nuovo tool | coordinatore |
| 11_apprendimento | nessuno | - | no | - |
| 12_matrice | nessuno | - | no | - |
| 13_bench | nessuno | - | no | - |
| 14_distribuzione | `.claude/settings.routing.example.json` (matcher) e la distribuzione dei settings da parte di `install.cjs` | Se le fasi 04, 08, 09 o 10 hanno cambiato i nomi dei tool o i matcher: aggiornare il file di esempio. L'installer (output della fase) lo distribuisce. | no, solo se i nomi sono cambiati | coordinatore |
| 15_chiusura | nessuno | Una regressione che richiede un file di controllo resta una voce aperta nell'handoff e segue questa tabella. | no | coordinatore |

Regola: una modifica a un file di controllo non entra mai nel `plan.files` di una fase, perché il validatore dei piani (`.claude/routing/policy.cjs`) rifiuta i file che non sono in `stage.outputs`.
