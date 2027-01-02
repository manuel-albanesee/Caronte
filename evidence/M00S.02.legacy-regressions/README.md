# M00S.02 — regressioni di policy storiche

Baseline locale su 6f9f8aa: 290 test, 219 pass, 71 fail, 0 skip. Dopo i correttivi: 294 test, 294 pass, 0 fail, 0 skip; i quattro test aggiuntivi comprendono dinieghi reali della guardia e controlli di matrice. I log completi sono `before.log` e `after.log`. Node v24.24.0 su Linux; eseguiti con:

```sh
node --test tests/attempts-hook.test.cjs tests/formal-baseline-routing.test.cjs tests/drain.test.cjs tests/inflight.test.cjs tests/delivery-equivalence.test.cjs tests/isolation-enforce.test.cjs tests/ptc-mcp-policy.test.cjs tests/web-rule.test.cjs tests/architect-profile.test.cjs tests/brief-reuse.test.cjs tests/light-admission.test.cjs tests/icm-stamp.test.cjs tests/autopilot-v2.test.cjs tests/formal-f09-t01-brief-matrix.test.cjs
node --test tests/formal-effects.test.cjs tests/formal-hook-boundary.test.cjs tests/formal-revocation.test.cjs
```

Il secondo comando registra 14 pass, 0 fail e 0 skip in `boundary.log`. Le fixture legacy simulano esplicitamente l'autorità host per isolare policy e macchina di stato, non attestano un'autorizzazione effettiva. I dinieghi reali e la prova locale del protocollo hook con bwrap restano separati. Client Claude nativo e wiring host non attestati; rinvio Windows/ICM locale invariato. Questa non è una riesecuzione completa della CI PR 76.

Recuperate parti compatibili da a7c2c80, a9e878e, 72f57de, e6a2907, 403e9c4, a128d1c, 5d1b445 e 2ef73ed. La modifica 92329d9 presuppone la rivalutazione della policy sotto lock introdotta successivamente e non è stata applicata; l'ammissione host di a9e878e richiede un modulo successivo assente, quindi la fixture storica è stata adattata alla guardia corrente.
