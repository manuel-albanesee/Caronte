'use strict';
const it = document.documentElement.lang === "it";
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
const choices = document.querySelectorAll('.choices button');
const outcomes = document.querySelectorAll('.result p');
function selectOutcome(index) {
  choices.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  outcomes.forEach((outcome, i) => outcome.hidden = i !== index);
}
choices.forEach((button, i) => button.addEventListener('click', () => selectOutcome(i)));
selectOutcome(0);
