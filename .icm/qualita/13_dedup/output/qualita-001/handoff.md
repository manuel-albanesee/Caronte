# Handoff 13_dedup

- Esportato `inAllow` da isolation.cjs (module.exports).
- In isolated-delivery.cjs rimossa `pathAllowed`; l'unico uso (riga ~127) ora chiama `iso.inAllow`.
- Comportamento invariato; nessun test modificato; grep: pathAllowed non usato altrove nei .cjs.
