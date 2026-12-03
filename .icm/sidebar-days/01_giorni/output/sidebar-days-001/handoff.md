# Handoff 01_giorni (sidebar-days-001)

## File modificati
- .claude/skills/caronte-panel/hooks/view.js (nuovo export `dayLabel`; `drawPanel` con `now` opzionale, ordinamento e intestazioni per giorno, paginazione con intestazione ripetuta)
- tests/panel.test.cjs (2 asserzioni adattate, 3 test nuovi)

## Criteri
| Criterio | Esito | Prova | Vincolo aperto |
|---|---|---|---|
| c1 dayLabel Oggi/Ieri/data it-IT, giorno locale, now iniettabile | soddisfatto | test 'dayLabel names today, yesterday and older days on the local calendar day' | nessuno |
| c2 raggruppamento per giorno, 'Etichetta · N', attive in cima | soddisfatto | test 'cards are grouped by execution day with a header, active cards on top, and no header below 12 rows' | nessuno |
| c3 paginazione per scheda intera, intestazione ripetuta, nessuna pagina termina con intestazione, schede raggiungibili | soddisfatto | test 'the day header repeats on the page that continues a day and no page ends with a header' (12 schede raggiunte, pagina inizia con intestazione, non finisce con intestazione, 'Ieri · 6' ripetuta) | l'intestazione dell'ultimo giorno delle attive non e' ripetuta in cima alla prima pagina delle concluse se e' lo stesso giorno (scelta per evitare duplicati) |
| c4 senza start/recordedAt nessuna intestazione; sotto 12 righe nessuna | soddisfatto | stesso test del c2 (schede 'x','y' senza data; scheda con solo recordedAt; 10 righe senza 'Oggi · ') | schede senza giorno ereditano il giorno della precedente in ordine di input; se nessuna ha giorno, nessuna intestazione. Sotto 24 colonne le intestazioni compaiono se le righe sono >= 12 (troncate) |
| c5 interfaccia invariata, costo/espansione/layout funzionano | soddisfatto | test esistenti (cost, expand, 'pagination uses real card heights', 'project history', compact layout) tutti passanti; ritorno `{ tree, page, pageCount }` verificato nel compact layout | nessuno |

## Asserzioni esistenti modificate
1. Test 'the panel displays live activity...': `assert.match(second page, /Token —/)` sostituita con la ricerca di 'Token —' su tutte le pagine piu' l'attesa dell'intestazione 'gio 01/01/1970 · 7' ripetuta sulla pagina 2. Motivo: le intestazioni (start piccoli = 1970) occupano righe e spostano la scheda senza token su un'altra pagina.
2. Test 'the compact layout...': il conteggio delle righe dopo SUBAGENT per la sola scheda attiva passa da 5 a 6. Motivo: una riga in piu' per l'intestazione del giorno.

## Test
Il comando delivery check non e' stato usato (nessun test mirato autorizzato nel brief). Eseguito: `node --test tests/panel.test.cjs` -> 15 test, 15 pass, 0 fail. Suite completa non eseguita.
