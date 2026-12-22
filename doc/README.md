# Caronte Software Factory

Specifiche di sviluppo e collaudo per estendere Caronte 2.4.0. I moduli Factory e i comandi proposti sono in fase di progettazione. Questa cartella contiene anche un dimostratore SQLite autonomo.

**Inizia dalla [guida](00-Guida.md)** per il caso di un pagamento inviato due volte. Segui la [roadmap P00–P13](15-Roadmap.md) per implementare gli incrementi. Per le pratiche di Lauren Tan consulta i [protocolli pstack](16-Pstack.md) e il [catalogo dei 22 playbook e 24 principi](17-Catalogo.md).

| Fase | Specifica e prova proposta |
|---|---|
| P00 | [Benchmark](14-Benchmark.md) · Eval in cieco, No Prose e otto scenari |
| P01 | [Dati e persistenza](11-Dati.md) · Registro delle decisioni |
| P02 | [Requisiti](01-Requisiti.md) · Reframe, Sharpen e criteri osservabili |
| P03 | [Pianificazione](02-Pianificazione.md) · Architect e selezione del playbook |
| P04 | [Esecuzione](03-Esecuzione.md) · Riesame delle premesse, Arena e Swarm |
| P05 | [Costi](04-Costi.md) · Budget comprensivo di review e integrazione |
| P06 | [Qualità](05-Qualita.md) · Interrogate e Blast Radius |
| P07 | [Rilasci](08-Rilasci.md) · PR, staging e ritorno alla versione precedente |
| P08 | [Memoria](06-Memoria.md) · Teseo, Why, Recall e analisi d'impatto |
| P09 | [Componenti](07-Componenti.md) · Riuso, compatibilità e revoche |
| P10 | [Provider](12-Provider.md) · Revisione indipendente tra modelli |
| P11 | [Controllo](10-Controllo.md) · Riepilogo delle decisioni e dei blocchi |
| P12 | [Apprendimento](09-Apprendimento.md) · Correct, Reflect e Automate Me |
| P13 | [Manutenzione](13-Manutenzione.md) · Analisi di runtime e tracce |

## Prova locale

Dalla radice del repository eseguire `python3 doc/check.py` oppure `py -3 doc/check.py` su Windows. La prova applica [la migrazione](001-init.sql) a un database temporaneo e verifica alcuni vincoli di integrità, concorrenza logica e budget. Non usa provider reali. I casi Mxx-yy e PS-xx nelle guide descrivono verifiche da implementare separatamente.
