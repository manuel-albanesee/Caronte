# M05.02 — ricetta di lettura v2

La ricetta `analysis`, versione 2, accetta da 1 a 32 fasi ordinate topologicamente. Ogni fase dichiara `id`, `dependsOn` e, facoltativamente, `reservation`. Tutte leggono gli snapshot dichiarati, usano il profilo di ricerca del catalogo, il worktree `main` e una verifica fissa; non sono supportati comandi, profili, accessi o output di progetto scelti per fase. Il piano conserva le prenotazioni come risorse esclusive. La versione 1 resta invariata.

Verifica locale: `CARONTE_FORMAL_TOOLS=/workspace/scratch/c50807a71934/formal-tools-dedicated node --test tests/m0502-compile.test.cjs tests/m0503-integration.test.cjs`: 6 superati, 0 falliti, 0 saltati. Il test v2 controlla manifest ICM, materializzazione e caricamento, dipendenze, prenotazioni, testimone Z3 reale, input invalidi e alterazione del piano. Il testimone viene controllato indipendentemente per esclusione e precedenza.

Limiti: la versione 2 richiede input strutturato esplicito; non interpreta requisiti nel testo libero. Non attesta esecuzione dei worker né correttezza semantica dei loro output. Gli adapter e gli schemi esterni limitati alla versione 1 richiedono un aggiornamento separato.

Integrazione M06.02: lo schema JSON espone anche v2 e il parser usa il costruttore validato; i vincoli tra fasi (ordine e unicità degli ID) sono verificati localmente dopo il parsing. Il provider nativo con schema vincolato resta non verificato. Il confronto held-out aggiuntivo usa un intento v2 esplicito, senza ricavarlo dal testo o modificare l'oracolo; i risultati storici v1 restano invariati. Test mirati M05.02/M05.03/M06.02/M06.03: 17 superati, 0 falliti, 0 saltati con Z3 reale.
