import { ferryman, ferrymanWidth } from './ferryman.js';
import { tokenFields, usageTotals } from './history.js';
import { githubProfile, wordmarkRows } from './wordmark.js';

const aqua = '#74E4D9';
const ink = '#EFF7FC';
const muted = '#9EB5C2';
const dim = '#54717C';
const red = '#FF9B99';
const good = '#A8EAA2';
const warm = '#FFCA80';
const orange = '#FF9F40';
const slate = '#7F929C';
const background = '#000000';
const number = new Intl.NumberFormat('it-IT');
const dollars = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const date = new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' });
const checkLabels = {
  pass: 'Test mirati passati',
  fail: 'Test mirati da correggere',
  stale: 'Test da rieseguire',
  'not-run': 'Test mirati da eseguire',
};

const statuses = new Map([
  ['pending', ['○ In coda', warm]],
  ['running', ['● Attivo', aqua]],
  ['waiting', ['◷ In attesa', warm]],
  ['idle', ['◷ Disponibile', muted]],
  ['completed', ['✓ Concluso', good]],
  ['failed', ['× Fallito', red]],
  ['killed', ['■ Interrotto', red]],
]);

export const isActive = status => ['pending', 'running', 'waiting'].includes(status);

const dayFormat = new Intl.DateTimeFormat('it-IT', {
  weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric',
});
const validStamp = value => Number.isFinite(value) && value > 0;
const dayStart = stamp => {
  const day = new Date(stamp);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate());
};

export function dayLabel(timestamp, now = Date.now()) {
  const day = dayStart(timestamp);
  const today = dayStart(now);
  if (day.getTime() === today.getTime()) return 'Oggi';
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (day.getTime() === yesterday.getTime()) return 'Ieri';
  return dayFormat.format(day);
}

// Chiave del giorno locale della scheda (start, poi recordedAt) o null se manca.
function cardDay(card) {
  const stamp = [card.start, card.recordedAt].find(validStamp);
  return stamp ? { key: dayStart(stamp).getTime(), stamp } : null;
}

function label(value) {
  return String(value ?? '').slice(0, 160).replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ').trim();
}

// Listino in USD per milione di token (fonte: skill claude-api, cache 2026-11-03): [input, output, cacheRead].
// cacheRead e' esplicito per opus-5-5, sonnet-5-5, fable-5-2 e mythos-5-2; per gli altri vale 0,1 x input.
// Cache write = 1,25 x input. Semplificazioni accettate: nessuna tariffa maggiorata per prompt oltre
// 100K token su haiku-5-5, nessun fast mode, cache write sempre con TTL di 5 minuti.
export const modelPrice = new Map([
  ...['fable-5-2', 'mythos-5-2'].map(id => [id, [8, 40, 0.2]]),
  ...['fable-5-1', 'fable-5', 'mythos-5-1', 'mythos-5'].map(id => [id, [10, 50, 1]]),
  ['opus-5-5', [4, 20, 0.2]],
  ...['opus-5', 'opus-4-8', 'opus-4-7', 'opus-4-6'].map(id => [id, [5, 25, 0.5]]),
  ['sonnet-5-5', [2, 10, 0.1]], ['sonnet-5', [2, 10, 0.2]], ['sonnet-4-6', [3, 15, 0.3]],
  ['haiku-5-5', [0.1, 0.5, 0.01]], ['haiku-4-5', [1, 5, 0.1]],
]);
const modelAlias = new Map([['opus', 'opus-5-5'], ['sonnet', 'sonnet-5-5'], ['haiku', 'haiku-5-5']]);

export function agentCost(model, usage) {
  if (typeof model !== 'string' || !Array.isArray(usage) || usage.length < 4) return null;
  const id = model.trim().replace(/^claude-/, '').replace(/\[1m\]$/, '').replace(/-\d{8}$/, '');
  const price = modelPrice.get(modelAlias.get(id) ?? id);
  if (!price || !usage.every(value => Number.isFinite(value))) return null;
  const [input, output, read, write] = usage;
  const [inputRate, outputRate, readRate] = price;
  return (input * inputRate + output * outputRate + read * readRate + write * inputRate * 1.25) / 1e6;
}

export const cardCost = card => Number.isFinite(card.cost) ? card.cost : agentCost(card.model, card.usage);

const costText = cost => '$' + (Number.isFinite(cost) ? dollars.format(cost) : ' —');

export function combineUsage(previous = [], usage) {
  const sum = usageTotals([...previous, usage]);
  return [Object.fromEntries(tokenFields.map((field, index) => [field, sum[index]]))];
}

function checkpoints(plan) {
  if (!plan) return null;
  if (plan.chain) {
    const { done, total, current, failed } = plan.chain;
    if (!(total > 0)) return null;
    return { done, total, percent: Math.floor(done * 100 / total), chain: true, current, failed };
  }
  const total = plan.tests ? 3 : 2;
  const done = 1 + Number(plan.tests > 0 && plan.checks === 'pass') + Number(!!plan.reviewed);
  return { done, total, percent: Math.floor(done * 100 / total), tests: plan.tests, checks: plan.checks };
}

export function agentCards(agents, calls, plans, operations = new Map()) {
  return agents.map(agent => ({
    cost: agentCost(agent.model, usageTotals(agent.usage)),
    id: agent.id,
    status: agent.status,
    start: agent.startTime,
    profile: label(agent.type) || 'Subagent',
    task: label(agent.description),
    activity: label([...calls.get(agent.id)?.values() ?? []].at(-1) ||
      (agent.label !== agent.description ? agent.label : '')),
    model: label(agent.model).replace(/^claude-/, '').replace(/-\d{8}$/, ''),
    usage: usageTotals(agent.usage),
    operations: [...operations.get(agent.id) ?? []].map(label),
    progress: checkpoints(plans.get(agent.id)),
  })).sort((a, b) => Number(isActive(b.status)) - Number(isActive(a.status)) || b.start - a.start);
}

// Segmenti [testo, colore]: costo arancione, In/Out #7F929C, cache muted.
function tokenRow(card, compact) {
  if (!card.usage) return [['Token —', muted]];
  const [input, output, read, write] = card.usage.map(value => number.format(value));
  const parts = [[costText(cardCost(card)), orange], [' · ', slate], [`In ${input}   Out ${output}`, slate]];
  if (!compact) parts.push([`   Cache ↓ ${read}   ↑ ${write}`, muted]);
  return parts;
}

export const cardKey = card => (card.session ?? '') + ':' + card.id;

function wrap(value, width) {
  const size = Math.max(1, width);
  const rows = [];
  let current = '';
  for (let word of String(value).split(/\s+/).filter(Boolean)) {
    while (word.length > size) {
      if (current) rows.push(current);
      current = '';
      rows.push(word.slice(0, size));
      word = word.slice(size);
    }
    if (!current) current = word;
    else if (current.length + 1 + word.length <= size) current += ' ' + word;
    else {
      rows.push(current);
      current = word;
    }
  }
  if (current) rows.push(current);
  return rows;
}

function chainSuffix(progress) {
  if (!progress.chain) return '';
  if (progress.failed) return ' · fallita: ' + progress.failed;
  return progress.current ? ' · ' + progress.current : '';
}

function testDetail(progress) {
  const { done, tests, checks } = progress;
  const passed = Number(tests > 0 && checks === 'pass');
  const reviewed = done - 1 - passed === 1;
  if (checks === 'fail' || checks === 'stale') return [checkLabels[checks], red];
  if (reviewed) return [tests > 0 ? 'Test passati · diff rivisto' : 'Diff rivisto', good];
  if (tests > 0) return [checkLabels[checks] || checkLabels['not-run'], warm];
  return ['In attesa di revisione del diff', warm];
}

// Una scheda e' un blocco di righe indivisibile, senza il separatore finale.
// L'intestazione e' prodotta da head(testo, colore) perche' e' l'elemento cliccabile.
function cardLines(card, line, narrow, head, expanded = false, width = 38, rich = parts => line(parts.map(part => part[0]).join(''))) {
  const [fullStatus, stateColor] = statuses.get(card.status) || ['○ Stato in aggiornamento', muted];
  const color = card.status === 'completed' ? muted : stateColor;
  const active = isActive(card.status);
  // Stati finali: solo il simbolo, senza la parola.
  const status = ['completed', 'failed', 'killed'].includes(card.status) ? fullStatus.split(' ')[0] : fullStatus;
  if (expanded) {
    const rows = [head('▾ ' + status + (active ? ' · ' : ' ') + card.profile, color)];
    for (const row of wrap(card.task, width)) rows.push(line(row));
    if (card.model) rows.push(line('Modello ' + card.model, muted));
    const stamp = active ? card.start : card.recordedAt;
    if (stamp) rows.push(line((active ? 'Avvio ' : 'Registrata ') + date.format(stamp), muted));
    if (active && card.activity) rows.push(line('› ' + card.activity, muted));
    for (const operation of card.operations ?? []) rows.push(line('› ' + operation, muted));
    if (active) {
      if (card.progress) {
        const { done, total, percent } = card.progress;
        const filled = Math.floor(done * 10 / total);
        rows.push(line(`${'━'.repeat(filled)}${'─'.repeat(10 - filled)} ${percent}% · ${done}/${total}${chainSuffix(card.progress)}`, orange));
      } else {
        rows.push(line('────────── —', orange));
      }
    }
    if (card.progress && !card.progress.chain) rows.push(line(...testDetail(card.progress)));
    if (card.usage) {
      const [input, output, read, write] = card.usage.map(value => number.format(value));
      rows.push(line('Input        ' + input, slate), line('Output       ' + output, slate),
        line('Cache read   ' + read, ink), line('Cache write  ' + write, ink),
        rich([['Costo stim.  ', ink], [Number.isFinite(cardCost(card)) ? '$' + dollars.format(cardCost(card)) : '—', orange]]));
    } else {
      rows.push(line('Token —', muted));
    }
    return rows;
  }
  if (!active) {
    const who = [card.profile, card.task].filter(Boolean).join(' · ');
    return [head('▸ ' + status + (who ? ' ' + who : ''), color), rich(tokenRow(card, true))];
  }
  const rows = [head('▸ ' + status + ' · ' + card.profile + (card.model && !narrow ? ' · ' + card.model : ''), color)];
  if (card.task) rows.push(line(card.task));
  if (card.activity) rows.push(line('› ' + card.activity, muted));
  if (card.progress) {
    const { done, total, percent, checks } = card.progress;
    const filled = Math.floor(done * 10 / total);
    const bar = '━'.repeat(filled) + '─'.repeat(10 - filled);
    rows.push(line(`${bar} ${percent}% · ${done}/${total}${chainSuffix(card.progress)}`, orange));
    if (['fail', 'stale'].includes(checks)) rows.push(line(checkLabels[checks], red));
  } else {
    rows.push(line('────────── —', orange));
  }
  rows.push(rich(tokenRow(card, narrow)));
  return rows;
}

function drawWordmark(Text, width, height) {
  const art = wordmarkRows(width, height);
  const artWidth = Math.max(...art.map(row => row.reduce((length, part) => length + part.text.length, 0)));
  const margin = Math.floor((width - artWidth) / 2);
  const top = Math.floor((height - art.length) / 2);
  return Array.from({ length: height }, (_, index) => Text({
    wrap: 'truncate-end',
    children: [' '.repeat(margin), ...(art[index - top] ?? []).map(part =>
      Text({ color: part.color, children: [part.text] }))],
  }));
}

export function drawPanel({ Box, Text, Button, Link, Svg }, {
  columns, rows, cards, page, openArtwork, changePage, logoSource, projectTotals = { tokens: [0, 0, 0, 0], usd: null },
  expanded = new Set(), toggleCard = () => {}, now = Date.now(),
}) {
  const width = Math.max(1, (columns || 40) - 2);
  const narrow = (columns || 40) < 24;
  const bodyRows = Math.max(1, rows || 16);
  // Giorno effettivo: proprio, altrimenti quello della scheda precedente; senza giorno nessuna intestazione.
  const dayOf = new Map();
  const dayStamp = new Map();
  const dayCount = new Map();
  let previousDay = null;
  for (const card of cards) {
    const own = cardDay(card);
    const key = own ? own.key : previousDay;
    previousDay = key;
    dayOf.set(card, key);
    if (key !== null) {
      dayCount.set(key, (dayCount.get(key) ?? 0) + 1);
      if (own && !dayStamp.has(key)) dayStamp.set(key, own.stamp);
    }
  }
  const sorted = [...cards].sort((a, b) => {
    const ka = dayOf.get(a) ?? -Infinity;
    const kb = dayOf.get(b) ?? -Infinity;
    if (ka !== kb) return kb - ka;
    const byActive = Number(isActive(b.status)) - Number(isActive(a.status));
    if (byActive) return byActive;
    return (validStamp(b.start) ? b.start : 0) - (validStamp(a.start) ? a.start : 0);
  });
  const activeCards = sorted.filter(card => isActive(card.status));
  const doneCards = sorted.filter(card => !isActive(card.status));
  const withDays = bodyRows >= 12;
  const dayRow = key => line(`${dayLabel(dayStamp.get(key) ?? key, now)} · ${dayCount.get(key)}`, aqua, true);
  const needsHeader = (card, running) => withDays && dayOf.get(card) !== null && dayOf.get(card) !== running;
  const compactLogo = activeCards.length > 0;
  const logoRows = compactLogo ? (bodyRows >= 12 ? 2 : 1) : Math.round(bodyRows * 0.2);
  const footerRows = Math.round(bodyRows * 0.2);
  const statsRows = Math.max(0, bodyRows - logoRows - footerRows);
  const artRows = compactLogo ? 0 : Math.max(0, logoRows - 1 - Number(logoRows > 2));
  const line = (value, color = ink, bold = false) => Text({
    color, weight: bold ? 'bold' : 'regular', wrap: 'truncate-end', children: [value],
  });
  const rule = line('─'.repeat(width), dim);
  const logo = [];
  if (compactLogo) {
    if (logoRows > 1) logo.push(line('CARONTE', aqua, true));
  } else if (artRows && logoSource && Svg) {
    logo.push(Svg({
      key: 'ferryman-svg', source: logoSource, alt: 'Traghettatore di Caronte',
      width: width * 8, height: artRows * 16,
    }));
  } else if (artRows) {
    logo.push(...drawWordmark(Text, width, artRows));
  }
  if (logoRows) logo.push(Link({ href: githubProfile }));
  if (!compactLogo && logoRows > 2) logo.push(rule);
  const children = [Box({ key: 'logo', flexDirection: 'column', height: logoRows, children: logo })];

  const separator = line('─'.repeat(Math.min(46, width)), dim);
  const head = (card, value, color) => Button({
    key: 'card-' + cardKey(card), onPress: () => toggleCard(cardKey(card)),
    children: [Text({ color, weight: 'bold', wrap: 'truncate-end', children: [value] })],
  });
  const rich = parts => Text({
    color: slate, wrap: 'truncate-end', children: parts.map(([value, color]) => Text({ color, children: [value] })),
  });
  const block = card => [...cardLines(card, line, narrow, (value, color) => head(card, value, color),
    expanded.has(cardKey(card)), width, rich), separator];
  const budget = Math.max(0, statsRows - 1);
  const fixed = [];
  let fixedDay = null;
  for (const card of activeCards) {
    const need = needsHeader(card, fixedDay);
    const next = [...(need ? [dayRow(dayOf.get(card))] : []), ...block(card)];
    if (fixed.length + next.length > budget) break;
    fixed.push(...next);
    fixedDay = dayOf.get(card);
  }
  const room = bodyRows < 12 ? 0 : budget - fixed.length;
  // Pagine per scheda intera con le altezze reali; una scheda troppo alta resta sola in una pagina.
  // L'intestazione del giorno apre ogni pagina che continua un giorno e conta nell'altezza.
  const fill = capacity => {
    const result = [];
    let current = [];
    let used = 0;
    let running = fixedDay;
    for (const entry of doneBlocks) {
      let need = needsHeader(entry.card, running);
      if (current.length && used + entry.rows.length + Number(need) > capacity) {
        result.push(current);
        current = [];
        used = 0;
        running = null;
        need = needsHeader(entry.card, running);
      }
      const key = dayOf.get(entry.card);
      if (need) current.push([dayRow(key)]);
      current.push(entry.rows);
      used += entry.rows.length + Number(need);
      if (key !== null) running = key;
    }
    if (current.length) result.push(current);
    return result;
  };
  const doneBlocks = room >= 1 ? doneCards.map(card => ({ card, rows: block(card) })) : [];
  let pages = fill(room);
  let capacity = room;
  if (pages.length > 1) {
    capacity = Math.max(1, room - 1);
    pages = fill(capacity);
  }
  const paginate = pages.length > 1;
  const pageCount = Math.max(1, pages.length);
  const currentPage = Math.min(page, pageCount - 1);
  const shown = (pages[currentPage] ?? []).flat().slice(0, capacity);
  const visibleDetails = cards.length ? [...fixed, ...shown] :
    [line('In attesa di una delega', muted)];
  const header = `SUBAGENT ${activeCards.length}/${cards.length}` + (width >= 31 ? ' attivi' : '') +
    (pageCount > 1 ? (width >= 31 ? ' · pag ' : ' · ') + `${currentPage + 1}/${pageCount}` : '');
  const metrics = [Box({ flexDirection: 'row', justifyContent: 'space-between', children: [
    line(header, aqua, true),
    ...(width >= 23 ? [Button({ key: 'open-art', label: 'ASCII', onPress: openArtwork })] : []),
  ] })];
  if (paginate) {
    metrics.push(
      ...visibleDetails,
      Box({ flexDirection: 'row', justifyContent: 'center', gap: 1, children: [
        Button({ key: 'stats-prev', label: '↑', dimColor: currentPage === 0, onPress: () => changePage(currentPage - 1) }),
        line(`${currentPage + 1}/${pageCount}`, muted),
        Button({ key: 'stats-next', label: '↓', dimColor: currentPage === pageCount - 1, onPress: () => changePage(currentPage + 1) }),
      ] }),
    );
  } else {
    metrics.push(...visibleDetails);
  }
  children.push(Box({ key: 'metrics', flexDirection: 'column', height: statsRows, children: metrics }));
  const [input, output, read, write] = projectTotals.tokens.map(value => number.format(value));
  const amount = projectTotals.usd === null ? '—' : '$' + dollars.format(projectTotals.usd);
  const costSuffix = width >= 30 ? ` · costo stim. ${amount}` : ` · ${amount}`;
  const name = label(projectTotals.projectName ?? 'Progetto').trim();
  const nameSpace = width - costSuffix.length;
  const costName = name.length <= nameSpace ? name : name.slice(0, Math.max(0, nameSpace - 1)) + '…';
  const cost = line(name && nameSpace > 0 ? costName + costSuffix : `Costo stim. ${amount}`, warm, true);
  const inOut = line(`In ${input}  Out ${output}`);
  const cache = line(`Cache ↓ ${read}  ↑ ${write}`);
  const footer = footerRows >= 6 ? [
    rule, cost, line(`Input        ${input}`), line(`Output       ${output}`),
    line(`Cache read   ${read}`), line(`Cache write  ${write}`),
  ] : footerRows >= 3 ? [
    ...(footerRows > 3 ? [rule] : []), cost, inOut, cache,
  ] : [cost, line(`In ${input} Out ${output} ↓ ${read} ↑ ${write}`)].slice(0, footerRows);
  children.push(Box({ key: 'totals', flexDirection: 'column', justifyContent: 'flex-end', height: footerRows, children: footer }));
  const tree = Box({ flexDirection: 'column', paddingX: 1, backgroundColor: background, children });
  return { tree, page: currentPage, pageCount };
}

export function artworkWindow(columns, offset) {
  const width = Math.min(ferrymanWidth, Math.max(1, (columns || 40) - 2));
  const last = ferrymanWidth - width;
  const start = Math.min(last, Math.max(0, offset));
  const step = Math.max(1, width - 4);
  return {
    start, end: start + width, width, last,
    left: Math.max(0, start - step), right: Math.min(last, start + step),
  };
}

export function drawArtwork({ Box, Text, Button }, columns, offset, changeView) {
  const { start, end, width, last, left, right } = artworkWindow(columns, offset);
  const children = [
    Button({ key: 'close-art', label: 'Subagent', onPress: () => changeView(null) }),
  ];
  if (last) {
    children.push(Box({ flexDirection: 'row', gap: 1, children: [
      Button({
        key: 'art-left', label: '←', dimColor: start === 0,
        onPress: () => changeView(left),
      }),
      Button({
        key: 'art-right', label: '→', dimColor: start === last,
        onPress: () => changeView(right),
      }),
      Text({ color: muted, wrap: 'truncate-end', children: [`${start + 1}–${end}/${ferrymanWidth}`] }),
    ] }));
  }
  for (const row of ferryman) {
    children.push(Text({ color: warm, wrap: 'truncate-end', children: [row.slice(start, end).padEnd(width)] }));
  }
  return Box({ flexDirection: 'column', paddingX: 1, backgroundColor: background, children });
}
