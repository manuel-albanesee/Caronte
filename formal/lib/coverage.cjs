'use strict';

const TLC_KINDS = ['regge', 'mutanti', 'raggiungibilita'];
const NOT_RUN = new Set(['skip', 'todo']);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const keyOf = (file, name) => JSON.stringify([file, name]);
const label = (e) => `${e.file} :: ${e.test}`;

const when = (cond, msg) => (cond ? [msg] : []);

// Errori di forma dei array tlc di una proprietà
function tlcShapeErrors(id, p) {
  return TLC_KINDS
    .filter((kind) => !isObject(p.tlc) || !Array.isArray(p.tlc[kind]))
    .map((kind) => `${id}: tlc.${kind} non è un array`);
}

// Errori di forma di una proprietà (titolo, tlc, z3, casi)
function shapeErrors(id, p) {
  if (!isObject(p)) return [`${id}: proprietà non valida`];
  return [
    ...when(typeof p.titolo !== 'string' || !p.titolo, `${id}: titolo mancante`),
    ...when(typeof p.z3 !== 'boolean', `${id}: z3 non booleano`),
    ...tlcShapeErrors(id, p),
    ...when(!isObject(p.casi), `${id}: casi non è un oggetto`),
  ];
}

const validEntry = (e) => isObject(e) && typeof e.file === 'string' && typeof e.test === 'string';

// Errori di una singola voce di copertura
function entryErrors(where, e, ids) {
  if (!validEntry(e)) return [`${where}: voce non valida`];
  const cited = [...ids].filter((id) => e.test.startsWith(`${id}:`) && e.difetto !== id);
  return [
    ...when(e.difetto !== undefined && !ids.has(e.difetto), `${where}: difetto ${e.difetto} non nel registro`),
    ...cited.map((id) => `${where}: il titolo cita ${id}, difetto assente o diverso`),
  ];
}

// Errori di una lista di voci di un caso (duplicati compresi)
function listErrors(where, list, ids) {
  const seen = new Set();
  return list.flatMap((e, i) => {
    const k = keyOf(e && e.file, e && e.test);
    const dup = seen.has(k);
    seen.add(k);
    return [...entryErrors(`${where}[${i}]`, e, ids), ...when(dup, `${where}[${i}]: voce duplicata`)];
  });
}

// Errori delle voci dei casi di una proprietà (duplicati compresi)
function caseErrors(id, casi, ids) {
  return Object.entries(casi).flatMap(([caso, list]) =>
    Array.isArray(list) ? listErrors(`${id}/${caso}`, list, ids) : [`${id}/${caso}: non è un array`]);
}

// Riferimenti ai casi TLC: {id, c}
function tlcRefs(props) {
  return Object.entries(props)
    .filter(([, p]) => isObject(p) && isObject(p.tlc))
    .flatMap(([id, p]) => TLC_KINDS
      .flatMap((kind) => (Array.isArray(p.tlc[kind]) ? p.tlc[kind] : []))
      .map((c) => ({ id, c })));
}

// Errori di collegamento con i casi TLC
function tlcLinkErrors(props, cases) {
  const refs = tlcRefs(props);
  const known = new Set(cases.map((c) => c.id));
  const used = new Set(refs.map((r) => r.c));
  return [
    ...refs.filter((r) => !known.has(r.c)).map((r) => `${r.id}: caso TLC ignoto ${r.c}`),
    ...[...known].filter((c) => !used.has(c)).map((c) => `caso orfano ${c}`),
  ];
}

// Errori di collegamento con le query Z3
function queryLinkErrors(props, queries) {
  const withQuery = new Set(queries.map((q) => q.property));
  return [
    ...queries
      .filter((q) => !(isObject(props[q.property]) && props[q.property].z3 === true))
      .map((q) => `query orfana ${q.id}`),
    ...Object.entries(props)
      .filter(([id, p]) => isObject(p) && p.z3 === true && !withQuery.has(id))
      .map(([id]) => `${id}: z3 senza query`),
  ];
}

// Errori di collegamento con i casi TLC e le query Z3
function linkErrors(props, cases, queries) {
  return [...tlcLinkErrors(props, cases), ...queryLinkErrors(props, queries)];
}

function rootErrors(props) {
  return [
    ...when(props.version !== 1, 'version diversa da 1'),
    ...when(typeof props.registry !== 'string' || !props.registry, 'registry mancante'),
    ...when(!isObject(props.properties), 'properties mancante'),
  ];
}

function propertyErrors(id, p, ids) {
  return [...shapeErrors(id, p), ...(isObject(p) && isObject(p.casi) ? caseErrors(id, p.casi, ids) : [])];
}

function validateProperties(props, cases, queries, findings) {
  if (!isObject(props)) return ['properties.json non è un oggetto'];
  const list = isObject(props.properties) ? props.properties : {};
  const ids = new Set(findings.map((f) => f.id));
  return [
    ...rootErrors(props),
    ...Object.entries(list).flatMap(([id, p]) => propertyErrors(id, p, ids)),
    ...linkErrors(list, cases, queries),
  ];
}

// Parsa una riga del reporter: {record} oppure {error}
function parseLine(line) {
  let r;
  try {
    r = JSON.parse(line);
  } catch {
    return { error: `riga non JSON: ${line}` };
  }
  if (!isObject(r) || typeof r.file !== 'string' || typeof r.name !== 'string' || typeof r.status !== 'string') {
    return { error: `campi mancanti: ${line}` };
  }
  return { record: r };
}

function indexResults(lines) {
  const index = new Map();
  const errors = [];
  for (const line of lines) {
    const { record, error } = parseLine(line);
    if (error) {
      errors.push(error);
      continue;
    }
    const k = keyOf(record.file, record.name);
    if (index.has(k)) errors.push(`chiave duplicata: ${k}`);
    index.set(k, record);
  }
  return { index, errors };
}

// Vero se la voce può coprire il caso: difetto assente o corretto
function countsAsCover(e, byId) {
  if (e.difetto === undefined) return true;
  const f = byId.get(e.difetto);
  return !!f && f.stato === 'corretto';
}

// Classifica una voce in base al record: ok | falliti | saltati | assenti
function classify(e, index) {
  const rec = index.get(keyOf(e.file, e.test));
  if (!rec) return 'assenti';
  if (rec.status === 'pass') return 'ok';
  return NOT_RUN.has(rec.status) ? 'saltati' : 'falliti';
}

// Motivo riportato dal test fallito, se c'è
const cause = (rec) => (rec?.error ? ` (${rec.error})` : '');

// Id dei difetti aperti che toccano la proprietà
function openDefects(prop, findings) {
  const cited = new Set();
  for (const list of Object.values(prop.casi)) {
    for (const e of list) if (e.difetto !== undefined) cited.add(e.difetto);
  }
  return findings
    .filter((f) => f.stato === 'aperto' && (f.proprieta === prop.id || cited.has(f.id)))
    .map((f) => f.id);
}

function judgeCode(prop, index, findings) {
  const byId = new Map(findings.map((f) => [f.id, f]));
  const out = { coperti: [], mancanti: [], aperti: openDefects(prop, findings), saltati: [], falliti: [], assenti: [] };
  for (const [caso, list] of Object.entries(prop.casi)) {
    let covered = false;
    for (const e of list) {
      const kind = classify(e, index);
      if (kind === 'ok') covered = covered || countsAsCover(e, byId);
      else out[kind].push(label(e) + cause(index.get(keyOf(e.file, e.test))));
    }
    out[covered ? 'coperti' : 'mancanti'].push(caso);
  }
  return out;
}

// Motivi leggibili della valutazione, nell'ordine del contratto
function reasons(modello, mutanti, codice) {
  const m = [];
  if (!modello.ok) m.push('modello non ok');
  if (!mutanti.ok) m.push('mutanti non ok');
  for (const c of codice.mancanti) m.push(`${c} senza test`);
  for (const d of codice.aperti) m.push(`difetto aperto ${d}`);
  for (const s of codice.saltati) m.push(`test saltato: ${s}`);
  for (const s of codice.falliti) m.push(`test fallito: ${s}`);
  for (const s of codice.assenti) m.push(`test assente: ${s}`);
  return m;
}

function propertyStatus({ modello, mutanti, codice }, strict) {
  const motivi = reasons(modello, mutanti, codice);
  const hard = !modello.ok || !mutanti.ok || codice.falliti.length > 0 || codice.assenti.length > 0;
  const soft = [codice.mancanti, codice.saltati, codice.aperti].some((l) => l.length > 0);
  return {
    stato: motivi.length === 0 ? 'verificata' : 'non verificata',
    fatale: hard || (!!strict && soft),
    motivi,
  };
}

module.exports = { validateProperties, indexResults, judgeCode, propertyStatus };
