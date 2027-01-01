# M07.03 — modello puro di ammissione (verifica Lean in sospeso)

Base `c047ceb`. Questa ricevuta documenta lavoro preparato, non attesta il superamento del criterio di uscita: Lean/Lake non sono disponibili localmente e il job CI non è stato eseguito. `lean-unavailable.log` registra `spawnSync lake ENOENT`. Nessun task o microfase è considerato completato sulla base della sola verifica JavaScript.

## M07.03.01

`Caronte/Admission.lean` definisce un input con identità naturali già validate per revisione e profilo, e due booleani per appartenenza e risorsa. `admit` richiede entrambe le uguaglianze ed entrambi i booleani veri. È un'astrazione: non valida identità o prove di appartenenza, non verifica capacità delle risorse e non rappresenta filesystem, attestazioni, concorrenza, host o attivazione runtime. La funzione JavaScript `admission.cjs` è una controparte del modello, non la funzione di ammissione produttiva.

## M07.03.02

Il sorgente enuncia `admitted_matches`: se `admit` è vero, revisione e profilo coincidono con quelli della soluzione. La dimostrazione è scritta nel sorgente ma non è stata compilata né verificata dal kernel Lean in questo ambiente.

## M07.03.03

Il sorgente enuncia `historical_denial`: per ogni valore formale e modalità, comporre un diniego storico dà ancora diniego. Il modello include off, observe, enforce e modalità sconosciuta; la semantica dei vettori di composizione è confrontata con `contracts.cjs`. Anche questa dimostrazione attende la verifica reale Lean; non prova tutte le condizioni o le chiamate del runtime.

## M07.03.04

`Check.lean` elenca i due teoremi per la verifica degli assiomi; `check.cjs` compila e confronta l'output dell'eseguibile Lean con il JSON. Il job `lean` esistente in `.github/workflows/tests.yml` installa Lean 4.26.0 con hash fissato e invoca questo controllo. Il job di test esegue i test JavaScript: sette vettori di ammissione e sedici di composizione. Il JSON è stato predisposto, ma la sua effettiva corrispondenza all'output Lean resta da verificare in CI. I test simulati coprono anche un'eventuale divergenza dei nuovi vettori. La suite locale seguente ha dato 46 passati, 0 falliti, 0 saltati (`tests.log`):

```sh
node --test tests/admission-lean.test.cjs tests/budget-lean.test.cjs tests/formal-contracts.test.cjs
node formal/lean/check.cjs
```

Il secondo comando è fallito per assenza di Lake. Per chiudere M07.03 occorrono build e controllo assiomi reali senza `sorry`, confronto dei vettori e risultato CI riuscito sul commit esatto; il risultato JS non li sostituisce.

## SHA-256 dei materiali

```text
cece9e54905bd99992e16618f6abde06366533bb075db2ac5d4c71284f9b62b1  formal/lean/Caronte/Admission.lean
14340ffe835e991ae61d1b9832f5b782e7a60da6daa0c578b7011097832fe677  formal/lean/Caronte/AdmissionVectors.lean
6e9f295f900f7d328f35f3fb9bc5eeee61a5d142d83c47efb58bce776cb6cc40  formal/lean/AdmissionMain.lean
deb1ca7d475758b8630299c2ffe7b5cb08abb1c6dcf688648e6e2419af869ce5  formal/lean/admission-vectors.json
f03a72d2f40254e9aaa1b3e78f21c8322c64199046f2622e7bcf08be206b4290  formal/lean/admission.cjs
e87a1f3c8a0f4de08435d1b8e020037fe94021b7dfda999a69a7d5d692442c71  formal/lean/Check.lean
e93ff019f21a57e6ab6844d1299313130204db592ebd2561f47486eab92df7dd  formal/lean/check.cjs
7b676316a4d55fa0605cdc74b01942465993a0f75bdf31dcdf84ff03573232db  formal/lean/lakefile.lean
c8086890e5b468880cdcc84ec1fe0455c19af40fc1d363eb05e00ef912284a18  tests/admission-lean.test.cjs
40a8b0d95ce8e63dba9767f5b29c657040fb1e971d46caeeb50dec2687aaa1b3  tests/budget-lean.test.cjs
a7e04268e8917ca977e1f7593bec4a4f459b5ca38747c0c1b5f69e60d9759bd4  .claude/routing/formal/contracts.cjs

```

## Aggiornamento CI

La CI della PR 89, run [53145551750](https://github.com/manuel-albanesee/Caronte/actions/runs/53145551750/job/164572805756), job Lean `164572805756`, sul commit `a3b6f298fc52527b6c6abc9d86289b60da915483` riporta successo: «Prova Lean valida: teoremi compilati, solo assiomi del nucleo, vettori aggiornati.» Questo risultato è riferito a quel commit e integra, senza cancellarla, la registrazione del tentativo locale fallito. Il risultato riguarda il solo modello puro e non prova il filesystem o il runtime.
