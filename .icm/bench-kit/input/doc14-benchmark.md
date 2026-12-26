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
