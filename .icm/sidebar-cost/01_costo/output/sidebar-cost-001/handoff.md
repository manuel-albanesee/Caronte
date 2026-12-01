# Handoff 01_costo — costo stimato per subagent

## File modificati
- .claude/skills/caronte-panel/hooks/view.js: `modelPrice`, `agentCost`, `cost` in `agentCards`, costo in `tokenRow`, riga `Costo stim.` espansa.
- .claude/skills/caronte-panel/hooks/register.js: il record salvato ricalcola `cost` con `agentCost(done.model, usage)` (la scheda base e' costruita dal roster attivo, senza usage finale, quindi il costo restava null).
- tests/panel.test.cjs: nuovo test 'the estimated cost per subagent...', esteso 'the project history restores...' (agent con model 'sonnet', atteso `$0,0003`).

## Criteri
| Criterio | Esito | Prova | Vincolo aperto |
| --- | --- | --- | --- |
| c1 | soddisfatto | test costo: sonnet-5-5 = 12, cache read 1M: opus-5-5 = 0,2, sonnet-5-5 = 0,1, fable-5-2 = 0,2, opus-4-7 = 0,5 (0,1x), haiku-5-5 cache write = 0,125; sconosciuto/assente/usage nullo = null; `agentCost` in view.js | nessuno |
| c2 | soddisfatto | test costo: alias sonnet/opus/haiku, `claude-haiku-4-5-20251001`, `claude-opus-4-7[1m]`, id con data in agentCards | nessuno |
| c3 | soddisfatto | test costo: riga `In ... Out ... · $12,00   Cache` compressa attiva, `· $0,0123 · Prof · Task` conclusa, `Costo stim.  $0,0123` espansa, altezza compressa uguale con costo e senza | nessuno |
| c4 | soddisfatto | test costo: `$ —` in compressa e `Costo stim.  —` in espansa senza modello; formato it-IT `$12,00` | schede senza usage mostrano solo `Token —` (nessun costo) |
| c5 | soddisfatto | test 'project history': dopo il ripristino `In 10 +Out 20 · $0,0003 · `; footer `project · costo stim. $1,75` invariato | history.js non modificato |

## Correzione contratto (cache read)
`modelPrice` ora e' [input, output, cacheRead] con cacheRead esplicito (opus-5-5 0,2; sonnet-5-5 0,1; fable-5-2/mythos-5-2 0,2; gli altri 0,1 x input); `agentCost` usa `read * cacheRead`. Test 'project history': 323/1e6 = `$0,0003` invariato. REVIEW_ID 30ebf130-0f17-429e-9180-6a73b871e7e8; delivery check non riprovato.

## Test
`node .claude/routing/delivery.cjs check f16ac303-39aa-47b6-86ea-b3fd6ec7572c` risponde "Nessun test mirato autorizzato"; eseguito al suo posto `node --test tests/panel.test.cjs`: 12 test, 12 pass, 0 fail. Suite completa non eseguita.
