# Controlli formali di Caronte

## A cosa serve
I controlli formali verificano le consegne con TLA+ e Z3. Oggi lavorano solo in osservazione: nessun controllo blocca il lavoro, registrano e mostrano cosa succederebbe. TLA+ e Z3 sono obbligatori: il planner non si può disattivare.

## Dove sta la policy
- Policy host: `~/.caronte/formal/policy.json`, oppure il percorso assoluto in `CARONTE_FORMAL_POLICY`. Deve stare fuori dal repository.
- File locale: `.claude/formal.local.json`. Può solo restringere la policy host: un valore più largo viene ignorato (FV_CONFIG_LOOSER). Non viene mai distribuito ed è in `.gitignore`.
- Senza policy host valgono i predefiniti, in osservazione.

## Campi (schemaVersion 1 obbligatorio)
| Campo | Valori | Predefinito |
|---|---|---|
| mode | off, observe, enforce | observe |
| requireIsolation | true, false | false |
| planner | required | required |
| solverTimeoutMs | 100..60000 | 1500 |
| maxTasks | 1..256 | 32 |
| maxReplans | 0..10 | 2 |
| lockWaitMs | 0..30000 | 1000 |
| drainTimeoutMs | 1000..600000 | 30000 |
| budgetMode | report, reserve | report |
| budgetLimitTokens | 10000..50000000 | 2000000 |
| budgetSlots | 1..256 | 16 |
| auditRetentionDays | 1..90 | 14 |

## Comando doctor
`caronte formal doctor [--json]` mostra modalità, fonti, digest, strumenti e diagnosi. Non avvia nessuno strumento.

Uscite: 0 nessun requisito attivo assente; 1 requisito attivo assente (in enforce: planner, strumenti o policy host) o kit non installato; 2 uso errato.
