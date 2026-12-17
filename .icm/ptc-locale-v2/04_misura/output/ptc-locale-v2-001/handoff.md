# Handoff fase 04_misura

## Commit misurato
`039e3fa`

## Sessione
Transcript `355bbe26-bae0-5fb2-84c3-0a128231c1b3.jsonl`, sessione dell'orchestratore.
Id dei `tool_use` usati per i token: non forniti nel brief, quindi non riportati (da integrare dall'orchestratore).

## Piani usati
Compito 3 (outputHash `7f2895b6b38a8d03`):

```json
{"version":1,"steps":[{"id":"runs","values":[".icm/ptc-locale/run.json",".icm/architetto-icm/run.json"]},{"id":"st","tool":"icmStatus","each":"runs","as":"f","args":{"run":{"ref":"f"}}}],"output":"st"}
```

Compito 1 (outputHash `ba7fecc82ec25bc3`) e compito 2 (outputHash `266c2a44287a2dc7`): piani identici alla v1; il testo JSON non è stato fornito nel brief.
Controllo C (outputHash `cc1762e36534562c`): lookup della prima riga di `GUIDA.md`; testo JSON del piano non fornito nel brief.

`concat` non è servita: nessun compito ha due liste da unire.

## Log azioni e motivi (Keep a Log)
- Aggiunto: `misura.md` con tabella v2, confronto v1, Soglia, Divergenza, Decisione, Limiti. Motivo: formato obbligatorio del contratto di fase.
- Annotato: le modifiche v2 al runner e al contratto hanno invalidato le ricevute ICM dei run `ptc-locale` (v1) e `architetto-icm`. Gli input sono cambiati, quindi è il comportamento atteso di ICM.
- Annotato: divergenza byte/token sul controllo C, causata probabilmente dai promemoria iniettati; asimmetria del budget sul compito 3 (diretta via Bash 0 letture, runner 1).
- Decisione: il runner resta per fan-out e aggregazioni; non per il lookup singolo; parametri confermati «per il momento».
- Nessun valore stimato o inventato; nessun comando eseguito.

## Orchestratore: dati della misura
- Piano compito 1: `{"version":1,"steps":[{"id":"docs","tool":"glob","args":{"pattern":"*.md","path":"docs"}},{"id":"heads","tool":"readFile","each":"docs","as":"f","args":{"path":{"ref":"f"},"startLine":1,"endLine":1}},{"id":"out","op":"pick","from":"heads","fields":["path","text"]}],"output":"out"}`
- Piano compito 2: `{"version":1,"limits":{"maxOutputBytes":65536},"steps":[{"id":"m","tool":"grep","args":{"pattern":"ICM","glob":"**/*.md","maxPerFile":100000}},{"id":"g","op":"group","from":"m","by":"path","aggregates":{"n":{"fn":"count"}}},{"id":"s","op":"sort","from":"g","by":[{"field":"n","order":"desc"},{"field":"key"}]},{"id":"t","op":"take","from":"s","n":10}],"output":"t"}`
- Piano controllo C: `{"version":1,"steps":[{"id":"h","tool":"readFile","args":{"path":"GUIDA.md","startLine":1,"endLine":1}}],"output":"h"}`
- tool_use per compito e modalità (costi dei gruppi da token-usage.cjs):
  - 1 runner: costi [749]; id toolu_01KFjGFpTg9of3e7GHZAvs23
  - 1 diretta: costi [325,748]; id toolu_016st8ye9caoR4gKgXwkRED2, toolu_01Pb2eFBboe1X6iaTmt6GoXo, toolu_01VkUa4TWzVWJVb44RxZZhFB, toolu_019z2iF5Rpbdq34T3oN6gJxm, toolu_01ReiMxZkcuxw7Bx31W7Cc7R, toolu_014JXur4q3itzVRWwRJxFMJy, toolu_01EKGrQrDRRnxdkKmtD3Q73w, toolu_015Gpdo2Vtp2ZW1MsV1qhqn5, toolu_01LeZkXSrHugUxqjgD8r8WCf, toolu_01EPmMR2EnPWYUqdrfjuS5QV, toolu_0158YXjZe8ugrqnf3rcSmhVT, toolu_017GQcw3WtnDtYfvbqUMEGth, toolu_01NTVy9WVapdNh4PQH3wxAaF
  - 2 runner: costi [231]; id toolu_01Fj5TWa78EhgiRZf8UAAvZs
  - 2 diretta: costi [1559]; id toolu_01LoLkrrqSTQee7ukCgTjKA9
  - 3 runner: costi [368]; id toolu_011RfThSxQ2CSfP9cwi5AQeb
  - 3 diretta: costi [2153]; id toolu_01KsVgFHg4AV4dysXWDDfube, toolu_0112YzFwgjk3jsCsxA9FdAhj
  - C runner: costi [67]; id toolu_01JYNF3itX9ccFGK3WBDzpNn
  - C diretta: costi [153]; id toolu_01FfYyVbRSUQ2oCUcpnTvCPq
