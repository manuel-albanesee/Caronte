'use strict';
const byId = id => document.getElementById(id);
const it = document.documentElement.lang === 'it';
const reasons = it ? [
  'Nessuna modifica agli input dichiarati. Il risultato è ancora valido.',
  'Il parser è cambiato. Ripeti il test mirato.',
  'Il test è cambiato. Esegui la nuova versione.',
  'Il file è fuori dal piano. Se è una dipendenza, aggiungilo agli input.'
] : [
  'Declared inputs are unchanged. The result still applies.',
  'The parser changed. Rerun the targeted test.',
  'The test changed. Run the new version.',
  'This file is outside the plan. If it is a dependency, declare it as an input.'
];
const cases = document.querySelectorAll('[data-case]');
cases.forEach((button, index) => button.addEventListener('click', () => {
  cases.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  const stale = index === 1 || index === 2;
  byId('diff').textContent = index ? '+ ' + button.textContent + '　// ' + (it ? 'commento' : 'comment') : (it ? 'Nessuna modifica' : 'No changes');
  byId('checks').textContent = stale ? 'stale' : 'pass';
  byId('fresh').textContent = stale ? 'obsolete' : 'current';
  byId('reason').textContent = reasons[index];
  document.querySelector('.output').classList.toggle('current', !stale);
}));
document.querySelectorAll('.copy').forEach(button => button.addEventListener('click', async () => {
  const block = button.previousElementSibling;
  try {
    await navigator.clipboard.writeText(block.textContent);
    button.textContent = it ? 'Copiato' : 'Copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(block);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    button.textContent = it ? 'Copia a mano' : 'Copy manually';
  }
  setTimeout(() => button.textContent = it ? 'Copia' : 'Copy', 2300);
}));
const locale = byId('locale');
const target = locale.href;
function syncLocale(){ locale.href = target + location.hash; }
syncLocale();
window.addEventListener('hashchange', syncLocale);
const filters = document.querySelectorAll('[data-group]');
filters.forEach(button => button.addEventListener('click', () => {
  filters.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  document.querySelectorAll('.group').forEach(group => {
    group.hidden = button.dataset.group !== '0' && group.id !== 'group' + button.dataset.group;
  });
}));
