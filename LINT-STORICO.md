# Rilievi lint nelle prove storiche M00S

Il job GitHub 163209400195 e il controllo locale rispetto a `main` segnalano 17 rilievi nei seguenti snapshot. I file e i loro riferimenti sono conservati: le ricevute e gli stati ICM registrano percorsi, hash e firme della prova originale. Questi rilievi restano visibili al controllo lint e non sono una baseline di esclusione.

| File | Rilievi (riga: regola) |
| --- | --- |
| `.icm/caronte-m00s/01_policy/output/snapshot/config.cjs` | 109, 118, 119: `sonarjs/no-nested-conditional`; 165: `no-unused-vars` |
| `.icm/caronte-m00s/02_effetti/output/snapshot/delivery.cjs` | 390: `sonarjs/no-nested-conditional` |
| `.icm/caronte-m00s/02_effetti/output/snapshot/validate-agent-brief.cjs` | 11: `sonarjs/super-linear-regex` |
| `evidence/M00S.01.01/config-snapshot.cjs` | 109: `sonarjs/no-nested-conditional` |
| `evidence/M00S.01.02/config-snapshot.cjs` | 109, 118, 119: `sonarjs/no-nested-conditional` |
| `evidence/M00S.01.03/config-snapshot.cjs` | 109, 118, 119: `sonarjs/no-nested-conditional` |
| `evidence/M00S.01.04/config-snapshot.cjs` | 109, 118, 119: `sonarjs/no-nested-conditional`; 165: `no-unused-vars` |
