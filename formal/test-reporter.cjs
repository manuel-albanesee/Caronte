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

// Record {file, name, status} per i soli test di livello 0, altrimenti null
function toRecord(event, root = process.cwd()) {
  if (!event || !STATUS_EVENTS.has(event.type)) return null;
  const data = event.data;
  if (!data || data.nesting !== 0 || !data.file) return null;
  const file = path.relative(root, data.file).split('\\').join('/');
  return { file, name: data.name, status: statusOf(event) };
}

module.exports = async function* reporter(source) {
  for await (const event of source) {
    const record = toRecord(event);
    if (record) yield JSON.stringify(record) + '\n';
  }
};
module.exports.toRecord = toRecord;
