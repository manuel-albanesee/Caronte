# 14 · Benchmark di partenza e collaudo finale · P00

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

## Domanda da misurare

A parità di requisito, ambiente e plafond, quante consegne corrette produce la Factory, quanto costano e quante volte deve intervenire un operatore? Congelare prima i criteri. Evitare di stimare la maturità complessiva con una percentuale priva di dati.

## Protocollo

1. Creare un repository dimostrativo per scenario, tag iniziale, fixture sintetiche, set di verifiche esterne al workspace del worker e un guasto noto che debba essere rilevato. Congelare dipendenze, sistema operativo, profilo, modello, tariffario, limiti, cache, indice FSR e versione del kit.
2. Eseguire A con il Core attuale e B con Core più Factory. In P00 registrare A e conservare tutto per B. Usare worktree separati e DB puliti. Per ogni coppia alternare l'ordine AB/BA quando entrambi sono disponibili. Evitare memoria condivisa tra prove.
3. Prima effettuare una prova deterministica con provider simulato. Poi avviare un pilota di tre repliche appaiate per scenario con provider reale autorizzato. Tre repliche servono a scoprire problemi di protocollo. Ampliare il campione prima di conclusioni statistiche. Registrare anche timeout, rifiuti, errori e costi mancanti.
4. Far valutare le proprietà osservabili da un verificatore indipendente. Registrare per ogni intervento umano motivo, durata e fase. Distinguere le approvazioni previste dalle correzioni tecniche.
5. Confrontare delta per coppia, mediana, estremi e numero di osservazioni. Tenere separati dati simulati e reali. Congelare un nuovo set riservato se il precedente è stato usato per ottimizzare il sistema.

## Otto scenari

| ID | Preparazione e compito | Guasto inserito | Prova di superamento |
|---|---|---|---|
| SF-01 | Landing con form e menu mobile | Focus irraggiungibile | Tastiera completa, messaggio di errore e invio osservato |
| SF-02 | CRUD su 20 prodotti | Aggiornamento concorrente | Nessuna perdita silenziosa e persistenza al riavvio |
| SF-03 | Cliente, operatore e amministratore | Accesso a oggetto di altro utente | Tutta la matrice ruolo × azione corrisponde alle regole |
| SF-04 | Ordine QR, due sessioni cassa | Doppio invio sincronizzato | Un pagamento e una transizione persistita |
| SF-05 | Abbonamento in sandbox | Evento duplicato o fuori ordine | Stato finale corretto senza doppio beneficio |
| SF-06 | Repository con modifiche locali | Cambio della baseline durante review | Consegna obsoleta respinta e modifiche locali intatte |
| SF-07 | Versione di staging difettosa | Interruzione dopo deploy | Riconciliazione, incidente e ripristino senza doppio deploy |
| SF-08 | Tre progetti, due slot | Un provider indisponibile e un budget esaurito | Il terzo progetto avanza senza contaminazioni |

## Registro proposto

```json
{"scenario":"SF-04","arm":"B","replica":1,"mode":"fake","fixture":"salice-v1","spec":"spec-1","accepted":1,"total":1,"criticalFailed":0,"elapsedMs":1200,"costMicro":null,"humanFixes":0,"approvals":1,"evidence":["trace-7"]}
```

Record illustrativo. Aggiungere runId, commit, OS, modello e riferimenti ai file di configurazione congelati prima di raccogliere dati reali.

## Criteri proposti per il pilota

- Autonomia = requisiti accettati senza correzioni umane / requisiti assegnati. Obiettivo sperimentale 90%. Una decisione commerciale prevista non conta come correzione tecnica.
- Accettazione della singola release = tutti i criteri del lotto approvato superati. Nessun requisito critico aperto. Il 90% di autonomia non autorizza il rilascio del 10% mancante.
- Contabilizzare costi dei tentativi falliti nel costo per requisito. Se un dato obbligatorio è sconosciuto indicare copertura e sospendere il confronto economico.
- Vincoli assoluti del pilota, zero effetti duplicati, zero attraversamenti fra clienti, zero superamenti dei limiti dichiarati rigidi e nessuna promozione senza autorizzazione.
- Interrompere il lotto se si viola un vincolo assoluto. Congelare evidenze, correggere e ripetere lo scenario e i casi correlati. Un confronto di costo è valido solo a qualità comparabile.

## Eval, No Prose e verifica delle misure

Confrontare A istruzioni complete, B istruzioni di dominio e C istruzioni minime. Lasciare identiche le protezioni obbligatorie. Nascondere il braccio a candidati e giudici con percorsi neutri. Controllare cache, lavoro effettivo, ripetizioni, errori ed eventuali limiti esterni prima di interpretare i tempi.

**Collaudo PS-14** — Scartare il presunto miglioramento se un braccio salta prove previste oppure riduce la copertura.

Riferimenti pstack · [no-prose](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/no-prose/SKILL.md) · [benchmark-checklist](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/benchmark-checklist/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)

## Misura del kit (bench-kit-001)

Il braccio B è una variante sperimentale non distribuita.

- C-A: veto
- B-A: non dimostrato
- B-C: stessa-qualita-migliore (indicazione, 5 lavori leggeri)

Controllo di rumore B-C sui lavori grandi (T5, T7, T8): non decide.
Righe scartate: 0
Sessioni fallite: 0
Protocollo: 9ac127f98b93

## Note di lettura (bench-kit-001)

I bracci sono: A Claude Code senza Caronte; B Caronte leggero, variante sperimentale non distribuita; C Caronte completo.

| Braccio | Lavori riusciti su 16 | Mutanti eliminati | Revisione (su 10) | Costo medio | Tempo medio |
|---|---|---|---|---|---|
| A | 16 | 21% | 6,69 | 0,085 USD | 22 s |
| B | 16 | 84% | 8,38 | 1,013 USD | 239 s |
| C | 14 | 78% | 7,56 | 1,528 USD | 339 s |

Perché ogni verdetto:

- C-A, veto: la correttezza di C è sotto A di 12,5 punti, oltre la soglia di -5 punti. Il veto dipende dalla stima puntuale; l'intervallo comprende lo zero e si basa su 2 sessioni su 16.
- B-A, non dimostrato: B dà test più solidi (mutanti eliminati +62,5 punti, intervallo da 35,3 a 87,9) e revisioni migliori (+1,69 punti, da 1,25 a 2,19), ma costa per riuscita circa 12 volte A, mentre il limite fissato è 2 volte. La correttezza è uguale.
- B-C, a parità di qualità B è migliore (solo indicazione, 5 lavori leggeri): il costo per riuscita di B è più basso del 59,8% (intervallo da -74,7% a -44,6%).

Le due sessioni non riuscite di C sono C-T6-r2 e C-T8-r2. Si sono fermate senza scrivere codice: una perché lo script di consegna rifiuta i test TypeScript con il runner node, l'altra per un comando non autorizzato nel progetto di prova. "Sessioni fallite: 0" conta solo le interruzioni tecniche e non include queste due.

Effetto soffitto: A ha risolto tutti i 16 lavori, quindi gli oracoli non distinguono i bracci sulla correttezza. Lavori più difficili potrebbero dare un quadro diverso.

Limiti:

- 8 lavori, solo TypeScript, 2 prove per lavoro.
- Appunti in /tmp visibili tra alcune sessioni.
- I permessi per rtk e per i controlli di qualità sono stati aggiunti dal banco solo a B e C.
- 2 sessioni sono state ripetute per il limite di utilizzo dell'account.

Spesa: 52,81 USD su 80 USD disponibili, pilota compreso.

## Rimisura dopo le correzioni (kit-difetti-001)

Rimisura separata di C su T6 e T8 dopo le correzioni del kit (commit `919582a`), con lo stesso protocollo (`9ac127f98b93`). La rimisura non modifica il verdetto di bench-kit-001.

| Sessione | Oracolo prima | Oracolo ora | Mutanti eliminati prima | Mutanti eliminati ora | Revisione prima (su 10) | Revisione ora (su 10) | Costo ora (USD) | Tempo ora (s) |
|---|---|---|---|---|---|---|---|---|
| C-T6-r1 | 1 | 1 | 100% | 100% | 10 | 9 | 1,46 | 255 |
| C-T6-r2 | 0 | 1 | 0% | 100% | 0 | 10 | 1,57 | 301 |
| C-T8-r1 | 1 | 1 | 57% | 71% | 9 | 7 | 1,87 | 393 |
| C-T8-r2 | 0 | 1 | 0% | 0% | 0 | 7 | 2,40 | 543 |

Lettura: le due sessioni che prima si fermavano senza codice ora riescono. I file fuori perimetro (`out_of_scope`) salgono da 0 a 1-4 per sessione: sono `docs/Caronte_Autopilota.md`, ora installato dal kit (1 per sessione), e i 3 file `.metrics/` lasciati dagli strumenti di qualità che C ora può eseguire (3 sessioni su 4). Gonfiano anche `diff_size`; il codice sta solo nei file del lavoro. Lo 0% di mutanti di C-T8-r2 è un limite della metrica: i suoi 9 test passano sul suo codice ma falliscono tutti sulla soluzione di riferimento (controllano testi d'errore esatti e una scelta sui tassi), quindi il banco non li può usare. In quella sessione `ub-quality.cjs --check` tramite `rtk proxy` è stato negato dai permessi.

Limiti: 2 lavori, 2 prove ciascuno, braccio C soltanto. La sessione `C-T8-r2~a2` è stata interrotta per il limite di utilizzo e ripetuta.

Spesa: 60,97 USD su 80 USD disponibili, pilota e rimisura compresi.
Dettaglio della rimisura (`costiUsd`): sessioni 7,299274 USD, interrotte 0,735248 USD, revisioni 0,125796 USD, totale 8,160318 USD.

## Bracci del banco con il percorso leggero

I bracci nuovi del banco sono tre.

- A: Claude Code senza Caronte, senza variabile.
- B: kit Caronte con `CARONTE_LIGHT=off` (solo catena ICM).
- C: kit Caronte con `CARONTE_LIGHT=on`, che è anche il comportamento predefinito del kit.

Le soglie del percorso leggero misurano l'estensione del piano (file, percorsi sensibili, ampiezza dell'OBIETTIVO), non la difficoltà. Per un lavoro difficile ma piccolo, chi delega sceglie la catena ICM, che è sempre ammessa.

Per ripetere la misura vecchia (bench-kit-001) usa il commit `38772e6`.

Il benchmark non è stato rieseguito con i bracci nuovi: i risultati qui sopra restano quelli dei bracci vecchi.

## Stato delle misure formali M08

La ricevuta `evidence/M08.02/README.md` registra le prove Linux preparatorie: 30 iterazioni dopo warm-up per gate e check, ma zero solve rispetto ai 20 e 40 solve della baseline M00. I p95 non sono comparabili e non sostengono una riduzione. Il confronto observe è limitato alla composizione pura; il pilota enforce, la misurazione di avvii non ammessi e prenotazioni residue e le prove Windows rimangono aperti. Il criterio proposto di indagare aumenti p95 superiori al 15% sul percorso caldo richiede prima percorsi equivalenti e misure comparabili.
