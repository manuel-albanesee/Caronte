# Fase 04_misura: byte, token fatturati e letture di budget, v2 contro v1

Comandi dalla root. Input vincolanti:
- `.icm/ptc-locale/03_misura/output/ptc-locale-001/misura.md`: compiti 1-3, controllo C e valori v1;
- gli handoff delle fasi 01, 02 e 03 di questo run;
- `docs/Caronte_PTC_Locale_Contratto.md` (sezioni 2, 3, 10 e 12 aggiornate), `tools/ptc-local/ptc-local.cjs`, `tools/ptc-local/token-usage.cjs`, `.claude/routing/policy.cjs`.

## Cosa fare
Ripetere la misura v1 sugli stessi compiti con la grammatica v2, aggiungendo token fatturati e letture di budget con la regola nuova.
- Compiti 1, 2, 3 e controllo C identici alla v1 per contenuto atteso. Il compito 3 (stato di 2 run) va riscritto come un unico piano con `values` + `each` + `icmStatus`. Almeno un compito, di preferenza l'1, usa `concat` se riduce passi o byte; se non serve, lo si scrive nella misura.
- Ogni compito si esegue in modalità `runner` e `diretta` nello stesso commit, con l'hash del commit annotato.

## Divisione del lavoro
- Orchestratore: esegue le due modalità nella propria sessione, perché solo il thread principale ha budget e transcript misurabili. Annota per ogni esecuzione gli id dei `tool_use` e ricava i token con `node tools/ptc-local/token-usage.cjs <transcript> --tool-use <id>`. Raccoglie byte restituiti, `calls` dal log del runner e letture contate da `policy.cjs`, poi passa i numeri al worker.
- Worker (implementazione-sonnet, Sonnet 5.5 medium): scrive `misura.md` e l'handoff dai numeri ricevuti. Non inventa né stima valori mancanti: in quel caso restituisce BLOCCATO con il dato richiesto.

## Formato obbligatorio di `misura.md`
- Tabella con intestazione esatta `| Compito | Modalità | Byte | Token fatturati | Letture budget | Chiamate interne |`.
  - Una riga per compito e modalità, con compito `1`, `2`, `3`, `C` e modalità `runner` o `diretta`.
  - Celle numeriche intere. "Token fatturati" = `cost` del gruppo `tool_use` del compito; se una modalità usa più gruppi, è la somma.
- Sezione `v1` con byte e chiamate della v1 accanto ai valori v2.
- Sezione `Soglia`: riduzione mediana dei byte e dei token fatturati sui compiti 1-3; la soglia resta il 20% sulla mediana.
- Sezione `Divergenza`: se il criterio dei byte e quello dei token danno esiti diversi su un compito, lo si scrive con la causa probabile. Se non accade, lo si dichiara esplicitamente.
- Sezione `Decisione`: il runner resta, cambia o va ritirato per tipo di compito, con motivazione dai numeri.
- La riga `| 3 | runner |` deve avere `1` in "Letture budget". Se la regola della fase 02 dà un valore diverso, la fase fallisce e si torna alla 02.

## Vincoli
Documentazione senza logica: niente tool di qualità (motivo: nessun codice prodotto in questa fase). Nessuna modifica a runner, policy o test.

## Handoff
`.icm/ptc-locale-v2/04_misura/output/ptc-locale-v2-001/handoff.md`: commit misurato, piani usati (testo JSON) con `outputHash`, id delle sessioni e dei tool_use usati per i token, log azioni e motivi.

## Criterio di arresto
`misura.md` completo nel formato richiesto e verify della fase superato.
