# Ricette della PTC locale di Caronte

Questo documento descrive le ricette del runner `tools/ptc-local` (PTC v3). Gli strumenti MCP sono soltanto `ptc_run` e `ptc_validate`, e accettano solo le ricette `icm_summary`, `file_stats` e `multi_grep`: ogni altra ricetta e ogni piano libero danno `E_SCOPE` (messaggio: operazione non ammessa via MCP). Il coordinatore non usa `ptc_run` (negato sempre) e tra i worker lo usano solo gli agent di sola lettura senza Bash. Le altre ricette e i piani liberi restano nel CLI `tools/ptc-local/ptc-local.cjs`, per debug e banchi di misura.

## Ricette disponibili

Ricette del runner (via MCP solo `icm_summary`, `file_stats` e `multi_grep`; le altre solo da CLI): grep_rank, file_stats, grep_count, multi_grep, file_headers, file_sections, log_summary, json_extract, config_compare, icm_summary, duplicate_detection, project_inventory, symbol_refs, dependency_scan.

`ptc_run` porta `_meta: {"anthropic/alwaysLoad": true}`: lo strumento e sempre caricato, senza un turno ToolSearch. Ogni ricetta ha una riga di scopo (`use`, max 60 caratteri) nella descrizione. Le ricette hanno un tetto di output di 32768 byte (i piani liberi restano a 16384); oltre, `E_OUTPUT_TOO_LARGE` indica il rimedio. `multi_grep` accetta `output: counts|text` (text restituisce le righe trovate). `icm_summary` accetta in `run` un percorso a `run.json`, una cartella o un run id (risolto in `.icm/<id>/run.json`).

`file_headers` accetta `match` (regex, stringa non vuota, altrimenti `E_SCHEMA`): tra le prime `lines` righe tiene solo quelle corrispondenti; un file senza righe corrispondenti da `[]`. Serve a leggere pochi campi da molti file (solo CLI: via MCP dà `E_SCOPE`), ad esempio `{"recipe":"file_headers","glob":".claude/agents/*.md","lines":6,"match":"^(name|model):"}`.

## Esempio eseguito

Esempio per il CLI (un piano libero via MCP darebbe `E_SCOPE`). Fixture: un file `docs/x.md` con prima riga `# X`.

```json
{
  "version": 1,
  "steps": [
    { "id": "files", "tool": "glob", "args": { "pattern": "docs/*.md" } },
    { "id": "heads", "tool": "readFile", "each": "files", "as": "f",
      "args": { "path": { "ref": "f" }, "startLine": 1, "endLine": 1 } },
    { "id": "titles", "op": "pick", "from": "heads", "fields": ["path", "text"] }
  ],
  "output": "titles"
}
```

Output atteso:

```json
[{"path":"docs/x.md","text":"# X"}]
```

## Interruttori

- `CARONTE_PTC_MCP=off`: l'installer non registra il server MCP e rimuove le voci `ptc`.
- `CARONTE_PTC_TELEMETRY=off`: nessun file di telemetria.
- `CARONTE_PTC_CACHE=off`: cache dei risultati disattivata.
- `CARONTE_PTC_HANDLES=off`: handle di sessione disattivati.

## Handle, apprendimento, errori, limiti

Gli handle si usano tramite `ptc_run` (`store:true` su una ricetta ammessa, poi get, slice, release). L'apprendimento (`learn.cjs`) propone candidati con soglie 20/3 e non promuove nulla in automatico: review e rollback sono manuali. Un risultato non completo termina con errore `E_INCOMPLETE` (exit 7). I limiti sono quelli del Contratto (sezioni 9 e 10). Recupero: rilanciare con un glob piu stretto o consultare `docs/Caronte_PTC_Locale_Contratto.md`.
