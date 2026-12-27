'use strict';
const path = require('node:path');

const STATUS_EVENTS = new Set(['test:pass', 'test:fail']);

// Stato del test: skip e todo prevalgono su pass/fail
function statusOf(event) {
  const data = event.data;
  if (data.skip) return 'skip';
  if (data.todo) return 'todo';
  return event.type === 'test:pass' ? 'pass' : 'fail';
}

// Prima riga dell'errore: basta a capire il motivo senza aprire il rapporto del singolo test
function reasonOf(data) {
  const error = data.details?.error;
  const text = error?.cause?.message || error?.message;
  return typeof text === 'string' ? text.split('\n')[0].slice(0, 300) : undefined;
}

// Record {file, name, status, error} per i soli test di livello 0, altrimenti null
function toRecord(event, root = process.cwd()) {
  if (!event || !STATUS_EVENTS.has(event.type)) return null;
  const data = event.data;
  if (!data || data.nesting !== 0 || !data.file) return null;
  const file = path.relative(root, data.file).split('\\').join('/');
  const status = statusOf(event), error = status === 'fail' ? reasonOf(data) : undefined;
  return { file, name: data.name, status, ...(error && { error }) };
}

module.exports = async function* reporter(source) {
  for await (const event of source) {
    const record = toRecord(event);
    if (record) yield JSON.stringify(record) + '\n';
  }
};
module.exports.toRecord = toRecord;
