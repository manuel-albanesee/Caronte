# M01.04.01 — pubblicazione dopo il solve

Il gate calcola il candidato prima della pubblicazione. Dopo un SAT verificato pubblica, sotto lo stesso lock, soluzione e contatore di ripianificazione; il contatore storico viene acquisito alla prima pubblicazione. A parità di input e revisione viene restituito il testimone vincitore, anche se il solver successivo ne propone un altro. Il risultato diagnostico non è usato come autorità. Un errore del solver non pubblica né consuma tentativi.

La suite registra 39 test superati senza skip, compresi Z3 reale e una gara tra processi nel gate con solver simulato. Il riferimento non è ancora propagato fino all'autorizzazione e il blocco dei task avviati resta pendente in M01.04.04.
