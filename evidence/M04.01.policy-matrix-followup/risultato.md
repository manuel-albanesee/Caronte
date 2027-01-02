# M04.01 — matrice delle revoche e fixture autopilota

Base `31dac9d`. Prima: `node --test tests/formal-f09-t01-brief-matrix.test.cjs tests/autopilot-v2.test.cjs` ha dato 26 pass e 3 fail. La fixture storica `tests/fixtures/formal/f09-t01-decisions.json` è rimasta byte per byte invariata (SHA-256 `959f526dfa94c48c35ccb2b492f15fe2138230133aa081327ee26a3b419225a8`).

Il controllo di non regressione deny→allow rimane esatto e ora rifiuta anche decisioni assenti. Ogni revoca attuale è enumerata singolarmente e controllata contro il motivo esatto osservato: 18 richieste PTC worker incontrano la guardia host reale `host e verificatore non separati dal worker`; una richiesta PTC del coordinatore incontra il divieto esplicito di policy. La guardia precede anche i precedenti dinieghi PR 24: questa matrice non prova il successivo ramo di policy worker. Motivi o righe inattesi non sono accettati automaticamente.

Nel test isolato del budget autopilot la vecchia variabile `CARONTE_FORMAL_POLICY` non viene più letta; il fixture colloca la policy temporanea nel percorso derivato dall'home sostituita nel solo processo di test. Non simula il verificatore né la guardia di effetti. Il test di integrazione stop conserva la propria aspettativa e resta rosso: il registro osserva `unknown` anziché `cancelled`; la transizione corrente conserva la quota in assenza della prova esplicita `budgetNotStarted`. Non si dichiara risolta la discrepanza tra criterio e comportamento.

Dopo: le stesse suite più `tests/formal-effects.test.cjs` producono 38 pass, 1 fail (lo stop descritto), nessuno skip. Le prove degli effetti includono diniego senza policy/verificatore, mancato avvio di effetti protetti e controllo host non fidato. Nessun gate o policy di produzione è stato modificato.
