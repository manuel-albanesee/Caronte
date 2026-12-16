const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const view = import('../.claude/skills/caronte-panel/hooks/view.js');
const mod = import('../.claude/skills/caronte-panel/hooks/register.js');

test('the interactive startup banner uses the same wordmark as the terminal sidebar', async () => {
  const { showLogo } = require('../terminal-ui.cjs');
  const { wordmark } = await import('../.claude/skills/caronte-panel/hooks/wordmark.js');
  let output;
  await showLogo({ isTTY: true, columns: 80, write: value => { output = value; } });
  const lines = output.replace(/\x1b\[[0-9;]+m/g, '').split('\n');
  assert.deepEqual(lines.slice(1, 12), wordmark.map(row => '  ' + row));
  assert.match(lines[12], /github\.com\/manuel-albanesee/);
});

const box = props => props;
const text = props => ({ children: props.children, color: props.color });
const button = props => ({ ...props, children: props.children ?? [props.label] });
const link = props => ({ ...props, children: [props.label || props.href] });
function lines(node) {
  if (typeof node === 'string') return [node];
  // Un Text con Text annidati e' una sola riga a segmenti colorati.
  if (node.color !== undefined && node.children.some(child => typeof child !== 'string')) {
    return [node.children.flatMap(lines).join('')];
  }
  return node.children.flatMap(lines);
}

function control(node, key) {
  return node.key === key ? node : node.children?.map(child => control(child, key)).find(Boolean);
}

test('the panel displays live activity, cumulative token categories and missing data', async () => {
  const { agentCards, drawPanel } = await view;
  const cards = agentCards([
    {
      id: 'done', type: 'ecc:reviewer', status: 'completed', startTime: 2,
      description: 'Review completed',
    },
    {
      id: 'live', type: 'ecc:writer', status: 'running', startTime: 1,
      description: 'Update\u001b\u202E parser', model: 'claude-sonnet-5-5',
      usage: [
        { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 40 },
        { input_tokens: 2, output_tokens: 3, cache_read_input_tokens: 4, cache_creation_input_tokens: 5 },
      ],
    },
  ], new Map([['live', new Map([['call', 'Lettura']])]]), new Map());
  assert.deepEqual(cards.map(card => card.id), ['live', 'done']);
  assert.deepEqual(cards[0].usage, [12, 23, 34, 45]);
  const draw = (columns, rows, page = 0, changePage = () => {}) =>
    drawPanel({ Box: box, Text: text, Button: button, Link: link }, { columns, rows, cards, page, changePage });
  const wide = lines(draw(40, 36).tree).join('\n');
  assert.match(wide, /ASCII/);
  assert.match(wide, /› Lettura/);
  assert.match(wide, /Cache ↓ 34 +↑ 45/);
  assert.match(wide, /Token —/);
  assert.doesNotMatch(wide, /[\u001b\u202E]|\b100%/);

  for (const [columns, rows] of [[24, 16], [40, 36], [80, 45]]) {
    const { tree } = draw(columns, rows);
    const [logo, metrics, totals] = tree.children;
    assert.equal(tree.backgroundColor, '#000000');
    assert.equal(logo.height, 2);
    assert.equal(totals.height, Math.round(rows * 0.2));
    assert.equal(logo.height + metrics.height + totals.height, rows);
    assert.equal(logo.children.at(-1).href, 'https://github.com/manuel-albanesee');
    assert.match(lines(metrics).join('\n'), /SUBAGENT 1(?:\/2| attivi)/);
  }

  let page = 0;
  const many = [...cards, ...Array.from({ length: 5 }, (_, index) => ({
    ...cards[1], id: 'old' + index, task: 'Old ' + index,
  }))];
  const drawMany = (current, changePage = () => {}) => drawPanel(
    { Box: box, Text: text, Button: button, Link: link },
    { columns: 40, rows: 16, cards: many, page: current, changePage },
  );
  const first = drawMany(page, value => { page = value; });
  assert.ok(first.pageCount > 1);
  control(first.tree, 'stats-next').onPress();
  const second = drawMany(page);
  assert.equal(second.page, 1);
  assert.deepEqual(lines(first.tree.children[0]), lines(second.tree.children[0]));
  // Le intestazioni di giorno occupano righe: la scheda senza token puo' stare su una pagina successiva.
  const reached = Array.from({ length: first.pageCount }, (_, index) => lines(drawMany(index).tree.children[1]).join('\n'));
  assert.ok(reached.some(text => /Token —/.test(text)));
  assert.match(reached[1], /gio 01\/01\/1970 · 7/);
  assert.equal(draw(40, 36, page).page, 0);
});

test('the compact layout adapts to active delegations, card kind and terminal size', async () => {
  const { drawPanel } = await view;
  const stamp = new Date(2026, 0, 2, 3, 4).getTime();
  const done = index => ({
    id: 'd' + index, status: 'completed', start: index, profile: 'Prof' + index, task: 'Task' + index,
    activity: '', model: 'opus', usage: [1, 2, 3, 4], operations: ['a', 'b', 'c'], progress: null,
    recordedAt: stamp,
  });
  const live = (index, checks) => ({
    id: 'a' + index, status: 'running', start: 100 + index, profile: 'Writer', task: 'Live' + index,
    activity: 'Lettura', model: 'sonnet-5', usage: [10, 20, 30, 40], operations: [],
    progress: { done: 2, total: 3, percent: 66, tests: 1, checks },
  });
  const draw = (columns, rows, cards, page = 0) => drawPanel(
    { Box: box, Text: text, Button: button, Link: link }, { columns, rows, cards, page, changePage: () => {} });
  const body = tree => lines(tree.children[1]);
  const sizes = [[22, 20], [40, 10], [60, 40]];

  for (const [columns, rows] of sizes) {
    for (const total of [0, 2, 10]) {
      const cards = [...(total ? [live(0, 'pass')] : []), ...Array.from({ length: total }, (_, i) => done(i))]
        .slice(0, total);
      const result = draw(columns, rows, cards);
      assert.deepEqual(Object.keys(result).sort(), ['page', 'pageCount', 'tree']);
      const [logo, metrics, totals] = result.tree.children;
      assert.equal(logo.height + metrics.height + totals.height, rows);
      assert.ok(totals.height <= Math.ceil(rows * 0.2));
      assert.ok(result.pageCount >= 1 && result.page < result.pageCount);
      if (cards.length) assert.ok(logo.height <= 2);
      else assert.equal(logo.height, Math.round(rows * 0.2));
    }
  }

  const wideDone = Array.from({ length: 10 }, (_, i) => done(i));
  const wide = draw(60, 40, [live(0, 'pass'), ...wideDone]);
  const shown = page => new Set(body(draw(60, 40, [live(0, 'pass'), ...wideDone], page).tree)
    .join('\n').match(/Task\d/g));
  assert.ok(wide.pageCount > 1);
  const seen = new Set();
  for (let page = 0; page < wide.pageCount; page++) {
    const text = body(draw(60, 40, [live(0, 'pass'), ...wideDone], page).tree).join('\n');
    assert.match(text, /Live0/);
    assert.match(text, new RegExp(`pag ${page + 1}/${wide.pageCount}`));
    for (const task of shown(page)) seen.add(task);
    const completed = text.match(/▸ ✓ Prof\d · Task\d/g)?.length ?? 0;
    assert.equal(completed, text.match(/Task\d/g)?.length ?? 0);
  }
  assert.equal(seen.size, 10);
  assert.match(body(wide.tree).join('\n'), /SUBAGENT 1\/11 attivi · pag 1\/\d/);
  assert.doesNotMatch(body(wide.tree).join('\n'), /operazioni|Concluso/);
  assert.doesNotMatch(body(wide.tree).join('\n'), /› a/);

  const only = body(draw(60, 40, [live(0, 'pass')]).tree);
  const header = only.findIndex(row => /SUBAGENT/.test(row));
  assert.equal(only.slice(header + 1).filter(row => !/─{5}/.test(row) && row !== 'ASCII').length, 6); // 5 righe della scheda + l'intestazione del giorno
  assert.doesNotMatch(only.join('\n'), /Test da|correggere/);
  for (const checks of ['fail', 'stale']) {
    assert.match(body(draw(60, 40, [live(0, checks)]).tree).join('\n'),
      checks === 'fail' ? /Test mirati da correggere/ : /Test da rieseguire/);
  }
  assert.match(body(draw(60, 40, [live(0, 'pass')]).tree).join('\n'), /Cache ↓ 30/);
  assert.match(body(draw(60, 40, [live(0, 'pass')]).tree).join('\n'), /sonnet-5/);
  const small = body(draw(22, 20, [live(0, 'pass')]).tree).join('\n');
  assert.doesNotMatch(small, /sonnet-5|Cache/);
  assert.match(small, /In 10 +Out 20/);

  const low = body(draw(60, 10, [live(0, 'pass'), done(1)]).tree).join('\n');
  assert.match(low, /SUBAGENT 1\/2/);
  assert.match(low, /Live0/);
  assert.doesNotMatch(low, /Task1|Concluso/);
});

test('the estimated cost per subagent follows the price list, aliases and missing data', async () => {
  const { agentCost, agentCards, drawPanel } = await view;
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
  near(agentCost('claude-sonnet-5-5', [1e6, 1e6, 0, 0]), 12);
  near(agentCost('opus-5-5', [0, 0, 1e6, 0]), 0.2);
  near(agentCost('sonnet-5-5', [0, 0, 1e6, 0]), 0.1);
  near(agentCost('fable-5-2', [0, 0, 1e6, 0]), 0.2);
  near(agentCost('opus-4-7', [0, 0, 1e6, 0]), 0.5);
  near(agentCost('haiku-5-5', [0, 0, 0, 1e6]), 0.125);
  near(agentCost('sonnet', [1e6, 1e6, 0, 0]), 12);
  near(agentCost('opus', [1e6, 0, 0, 0]), 4);
  near(agentCost('haiku', [1e6, 0, 0, 0]), 0.1);
  near(agentCost('claude-haiku-4-5-20251001', [1e6, 1e6, 0, 0]), 6);
  near(agentCost('claude-opus-4-7[1m]', [1e6, 0, 0, 0]), 5);
  assert.equal(agentCost('gpt-9', [1, 1, 1, 1]), null);
  assert.equal(agentCost(undefined, [1, 1, 1, 1]), null);
  assert.equal(agentCost('sonnet', null), null);

  const usage = [{ input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }];
  const agents = [
    { id: 'priced', type: 'w', status: 'running', startTime: 3, description: 'Priced', model: 'claude-sonnet-5-5-20260101', usage },
    { id: 'unknown', type: 'w', status: 'completed', startTime: 2, description: 'Unknown', usage },
  ];
  const cards = agentCards(agents, new Map(), new Map());
  near(cards.find(card => card.id === 'priced').cost, 12);
  assert.equal(cards.find(card => card.id === 'unknown').cost, null);
  assert.equal(cards.find(card => card.id === 'priced').model, 'sonnet-5-5');

  const draw = (columns, list, expanded = new Set()) => lines(drawPanel(
    { Box: box, Text: text, Button: button, Link: link },
    { columns, rows: 40, cards: list, page: 0, changePage: () => {}, expanded }).tree.children[1]);
  const stamp = new Date(2026, 0, 2, 3, 4).getTime();
  const done = { ...cards[1], recordedAt: stamp, profile: 'Prof', task: 'Task' };
  const doneCost = { ...done, cost: 0.0123 };
  const compact = draw(60, [cards[0]]).join('\n');
  assert.match(compact, /\$12,00 · In 1\.000\.000 +Out 1\.000\.000 +Cache ↓ 0/);
  assert.match(draw(22, [cards[0]]).join('\n'), /\$12,00 · In 1\.000\.000/);
  assert.match(draw(60, [doneCost]).join('\n'), /Prof · Task\n\$0,0123 · In 1\.000\.000 +Out 1\.000\.000\n/);
  assert.match(draw(60, [done]).join('\n'), /Prof · Task\n\$ — · In 1\.000\.000 +Out 1\.000\.000\n/);

  // Scheda salvata senza campo cost: 1000 x 2 + 2000 x 10 = 22000 / 1e6 = 0,022 USD.
  const small = [1000, 2000, 0, 0];
  const { cost: _omitted, ...bare } = done;
  const legacy = { ...bare, model: 'sonnet-5-5', usage: small };
  const nulled = { ...legacy, cost: null };
  const live = { ...legacy, status: 'running', start: 1, task: 'T '.repeat(200) };
  assert.ok(!('cost' in legacy));
  assert.match(draw(60, [legacy]).join('\n'), /Prof · Task\n\$0,022 · In 1000 +Out 2000\n/);
  assert.match(draw(60, [nulled]).join('\n'), /Prof · Task\n\$0,022 · In 1000 +Out 2000\n/);
  assert.match(draw(22, [legacy]).join('\n'), /\$0,022 · In 1000/);
  assert.match(draw(22, [{ ...legacy, task: 'x'.repeat(300) }]).join('\n'), /\$0,022 · In 1000/);
  assert.match(draw(22, [live]).join('\n'), /\$0,022 · In 1000/);
  assert.match(draw(60, [{ ...legacy, model: 'gpt-9' }]).join('\n'), /\$ — · In 1000/);
  assert.match(draw(60, [{ ...legacy, model: '' }]).join('\n'), /\$ — · In 1000/);
  assert.match(draw(60, [{ ...legacy, usage: null }]).join('\n'), /Token —/);
  assert.equal(draw(60, [legacy]).length, draw(60, [{ ...legacy, usage: null }]).length);
  assert.match(draw(60, [legacy], new Set([':unknown'])).join('\n'), /Costo stim\. +\$0,022/);
  const compactHeight = list => draw(60, list).length;
  assert.equal(compactHeight([doneCost]), compactHeight([done]));
  const open = draw(60, [doneCost], new Set([':unknown'])).join('\n');
  assert.match(open, /Cache write +0\nCosto stim\. +\$0,0123/);
  assert.match(draw(60, [done], new Set([':unknown'])).join('\n'), /Costo stim\. +—/);
});

function cardKeys(node) {
  if (typeof node === 'string') return [];
  return [...(node.key?.startsWith('card-') ? [node.key] : []), ...(node.children ?? []).flatMap(cardKeys)];
}

test('a card header is a button that expands the card with every detail and collapses it again', async () => {
  const { drawPanel } = await view;
  const stamp = new Date(2026, 0, 2, 3, 4).getTime();
  const task = 'Verifica completa del parser con un testo molto lungo che deve andare a capo senza essere troncato';
  const done = index => ({
    id: 'd' + index, status: 'completed', start: index, profile: 'Prof' + index, task: index ? 'Task' + index : task,
    activity: '', model: 'opus', usage: [1, 2, 3, 4], operations: ['Lettura', 'Modifica', 'Comando'],
    progress: { done: 3, total: 3, percent: 100, tests: 1, checks: 'pass' }, recordedAt: stamp,
  });
  const draw = (columns, rows, cards, expanded = new Set(), toggleCard, page = 0) => drawPanel(
    { Box: box, Text: text, Button: button, Link: link },
    { columns, rows, cards, page, changePage: () => {}, expanded, toggleCard });
  const body = tree => lines(tree.children[1]).join('\n');

  const toggled = [];
  const collapsed = draw(30, 40, [done(0)], undefined, key => toggled.push(key));
  const header = control(collapsed.tree, 'card-:d0');
  assert.match(lines(header).join(''), /^▸ ✓ Prof0 · Verifica completa/);
  assert.doesNotMatch(lines(header).join(''), /Concluso|operazioni/);
  header.onPress();
  assert.deepEqual(toggled, [':d0']);
  assert.doesNotMatch(body(collapsed.tree), /› Lettura|Cache write|▾/);

  const expanded = draw(30, 40, [done(0)], new Set([':d0']), key => toggled.push(key));
  const open = control(expanded.tree, 'card-:d0');
  assert.match(lines(open).join(''), /^▾ ✓ Prof0$/);
  const rows = lines(expanded.tree.children[1]);
  const text2 = rows.join('\n');
  assert.match(text2, /Modello opus/);
  assert.match(text2, /Registrata /);
  assert.deepEqual(rows.filter(row => row.startsWith('› ')), ['› Lettura', '› Modifica', '› Comando']);
  assert.match(text2, /Input +1\nOutput +2\nCache read +3\nCache write +4/);
  assert.match(text2, /Test passati · diff rivisto/);
  const start = rows.findIndex(row => row.startsWith('Verifica'));
  const wrapped = rows.slice(start, rows.findIndex(row => row.startsWith('Modello')));
  assert.ok(wrapped.length > 1);
  assert.ok(wrapped.every(row => row.length <= 28));
  assert.equal(wrapped.join(' '), task);
  open.onPress();
  assert.deepEqual(toggled, [':d0', ':d0']);
});

test('pagination uses real card heights so no card is split and every card stays reachable', async () => {
  const { drawPanel } = await view;
  const done = index => ({
    id: 'd' + index, status: 'completed', start: index, profile: 'P', task: 'Task' + index, activity: '',
    model: 'opus', usage: [1, 2, 3, 4], operations: ['a', 'b', 'c'], progress: null, recordedAt: 1000 + index,
  });
  const cards = Array.from({ length: 6 }, (_, index) => done(index));
  const draw = (rows, expanded, page) => drawPanel({ Box: box, Text: text, Button: button, Link: link },
    { columns: 60, rows, cards, page, changePage: () => {}, expanded });
  for (const [rows, open] of [[40, [0, 2, 4]], [20, [0, 1, 2, 3, 4, 5]], [30, [5]]]) {
    const expanded = new Set(open.map(index => ':d' + index));
    const count = draw(rows, expanded, 0).pageCount;
    assert.ok(count > 1);
    const reached = [];
    for (let page = 0; page < count; page++) {
      const result = draw(rows, expanded, page);
      assert.equal(result.page, page);
      const keys = cardKeys(result.tree);
      assert.ok(keys.length >= 1);
      reached.push(...keys);
      const shown = lines(result.tree.children[1]).join('\n');
      assert.equal(shown.match(/Task\d/g)?.length ?? 0, keys.length);
      const full = keys.filter(key => expanded.has(key.slice(5)));
      if (rows >= 40) assert.equal(shown.match(/Cache write/g)?.length ?? 0, full.length);
    }
    assert.deepEqual([...new Set(reached)].sort(), cards.map(card => 'card-:' + card.id).sort());
  }
});

test('the live panel toggles the expansion per card and clears it when the session ends', async () => {
  const { register } = await mod;
  const hooks = new Map();
  register((event, match, handler) => hooks.set(event, handler || match));
  let tick;
  let redraws = 0;
  const agents = [{
    id: 'worker', type: 'ecc:writer', status: 'running', startTime: 1,
    description: 'Update the parser', usage: [{ input_tokens: 7, output_tokens: 8 }],
  }];
  const api = {
    agent: { list: async () => agents },
    session: {
      id: async () => 'session', root: async () => '/project', repo: async () => null,
      info: async () => ({}), usage: async () => ({}),
    },
    fs: { stat: async () => { throw Error('Unavailable'); }, read: async () => { throw Error('missing'); } },
    command: { register: async () => {} },
    clock: { every: (period, callback) => { tick = callback; } },
    ui: {
      open: async () => ({ isPlaced: true }),
      panes: async () => [],
      resolve: () => ({ Box: box, Text: text, Button: button, Link: link }),
      invalidate: () => { redraws++; },
    },
  };
  const next = async () => ({});
  const tree = () => hooks.get('ui.render')(api, {
    requestId: 'caronte-panel', props: { bodyColumns: 40, scroll: { bodyRows: 36 } },
  }, next);
  await hooks.get('session.start')(api, { isInteractive: true, surface: 'terminal' }, next);
  await hooks.get('tool.run')(api, { agentId: 'worker', tool_use_id: 'c', tool: 'Read' }, async () => {
    await tick();
    return {};
  });
  const head = node => lines(control(node, 'card-:worker')).join('');
  let current = await tree();
  assert.match(head(current), /^▸ ● Attivo/);
  const before = redraws;
  control(current, 'card-:worker').onPress();
  assert.equal(redraws, before + 1);
  current = await tree();
  assert.match(head(current), /^▾ ● Attivo/);
  assert.match(lines(current).join('\n'), /› Lettura[\s\S]*Input +7\nOutput +8\nCache read +0\nCache write +0/);
  control(current, 'card-:worker').onPress();
  assert.match(head(await tree()), /^▸/);
  control(await tree(), 'card-:worker').onPress();
  await hooks.get('session.end')(api, {}, next);
  await tick();
  current = await tree();
  assert.match(head(current), /^▸ ● Attivo/);
  assert.equal(lines(current).join('\n').match(/Cache write/g).length, 1);
});

function texts(node) {
  return typeof node === 'string' || !node?.children ? [] :
    [...(node.color ? [node] : []), ...node.children.flatMap(texts)];
}

test('card colors: orange header and cost, slate In/Out, muted cache, Text children inside the Button', async () => {
  const { drawPanel } = await view;
  const orange = '#FF9F40';
  const slate = '#7F929C';
  const base = { profile: 'Prof', task: 'Task', activity: '', model: 'sonnet-5-5', operations: [], progress: null };
  const done = { ...base, id: 'd', status: 'completed', start: 1, recordedAt: 1000, usage: [1000, 2000, 5, 6] };
  const live = { ...base, id: 'l', status: 'running', start: 2, usage: [1000, 2000, 5, 6] };
  const draw = (cards, expanded = new Set()) => drawPanel(
    { Box: box, Text: text, Button: button, Link: link },
    { columns: 60, rows: 40, cards, page: 0, changePage: () => {}, expanded }).tree;
  const all = tree => texts(tree);
  const tree = draw([done]);
  const header = control(tree, 'card-:d');
  assert.equal(header.key, 'card-:d');
  assert.equal(header.children[0].color, '#9EB5C2'); // conclusa: grigio chiaro, non verde
  assert.equal(lines(header).join(''), '▸ ✓ Prof · Task');
  const rows = lines(tree.children[1]);
  const at = rows.indexOf('▸ ✓ Prof · Task');
  assert.equal(rows[at + 1], '$0,022 · In 1000   Out 2000');
  assert.equal(rows[at + 2].startsWith('─'), true); // conclusa compatta: 2 righe + separatore
  assert.ok(all(tree).some(node => node.color === orange && lines(node)[0] === '$0,022'));
  assert.ok(all(tree).some(node => node.color === slate && lines(node)[0] === 'In 1000   Out 2000'));
  const open = draw([done], new Set([':d']));
  const costRow = all(open).find(node => node.children.length === 2 && lines(node)[0].startsWith('Costo stim.'));
  assert.equal(costRow.children[0].color, '#EFF7FC');
  assert.equal(costRow.children[0].children[0], 'Costo stim.  ');
  assert.equal(costRow.children[1].color, orange);
  assert.equal(costRow.children[1].children[0], '$0,022');
  // Solo l'importo e' arancione: scheda conclusa, attiva ed espansa.
  const oranges = tree => all(tree).filter(node => node.color === orange);
  const doneOrange = oranges(tree);
  assert.deepEqual(doneOrange.map(node => lines(node)[0]), ['$0,022']);
  assert.deepEqual(oranges(open).map(node => lines(node)[0]), ['$0,022']);
  // Attiva: importo e barra di avanzamento (vuota senza progress).
  assert.deepEqual(oranges(draw([live])).map(node => lines(node)[0]), ['────────── —', '$0,022']);
  assert.equal(control(open, 'card-:d').children[0].color, '#9EB5C2');
  assert.equal(control(draw([{ ...live }], new Set([':l'])), 'card-:l').children[0].color !== orange, true);
  assert.ok(all(open).some(node => node.color === slate && /^Input/.test(lines(node)[0])));
  const full = draw([{ ...live, usage: [1000, 2000, 5, 6] }]);
  assert.ok(all(full).some(node => node.color === '#9EB5C2' && /^ +Cache/.test(lines(node)[0])));
  assert.ok(all(full).some(node => node.color === orange && lines(node)[0] === '$0,022'));
  // Attiva con usage maggiore: nuovo importo; senza usage: Token —.
  const bigger = lines(draw([{ ...live, usage: [2000, 4000, 5, 6] }]).children[1]).join('\n');
  assert.match(bigger, /\$0,044 · In 2000/);
  assert.match(lines(draw([{ ...live, usage: null }]).children[1]).join('\n'), /Token —/);
});

test('completed headers are light grey, failed stay red, and the progress bar is always orange on active cards', async () => {
  const { drawPanel } = await view;
  const orange = '#FF9F40';
  const red = '#FF9B99';
  const base = { profile: 'Prof', task: 'Task', activity: '', model: 'sonnet-5-5', operations: [], progress: null,
    usage: [1, 2, 3, 4] };
  const draw = (cards, columns = 60, expanded = new Set()) => drawPanel(
    { Box: box, Text: text, Button: button, Link: link },
    { columns, rows: 40, cards, page: 0, changePage: () => {}, expanded }).tree;
  const done = { ...base, id: 'd', status: 'completed', start: 1, recordedAt: 1000 };
  const failed = { ...base, id: 'f', status: 'failed', start: 1, recordedAt: 1000 };
  const live = { ...base, id: 'l', status: 'running', start: 2 };
  const bars = tree => texts(tree).filter(node => /^[━─]{10} /.test(lines(node)[0]));
  assert.equal(control(draw([done], 60, new Set([':d'])), 'card-:d').children[0].color, '#9EB5C2');
  assert.equal(control(draw([failed]), 'card-:f').children[0].color, red);
  assert.equal(control(draw([failed], 60, new Set([':f'])), 'card-:f').children[0].color, red);
  assert.equal(bars(draw([done])).length, 0);
  assert.equal(bars(draw([done], 60, new Set([':d']))).length, 0);
  for (const columns of [60, 22]) {
    for (const expanded of [new Set(), new Set([':l'])]) {
      const [bar] = bars(draw([live], columns, expanded));
      assert.equal(lines(bar)[0], '────────── —');
      assert.equal(bar.color, orange);
      for (const [percent, done_] of [[66, 2], [100, 3]]) {
        const progress = { done: done_, total: 3, percent, tests: 0, checks: 'not-run' };
        const [filled] = bars(draw([{ ...live, progress }], columns, expanded));
        assert.match(lines(filled)[0], new RegExp(`${percent}% · ${done_}/3`));
        assert.equal(filled.color, orange);
      }
    }
  }
});

test('the live panel shows and updates the cost while the agent is running', async () => {
  const { register } = await mod;
  const hooks = new Map();
  register((event, match, handler) => hooks.set(event, handler || match));
  let tick;
  const agent = {
    id: 'worker', type: 'ecc:writer', status: 'running', startTime: 1, model: 'sonnet-5-5',
    description: 'Update the parser',
  };
  const api = {
    agent: { list: async () => [agent] },
    session: {
      id: async () => 'session', root: async () => '/project', repo: async () => null,
      info: async () => ({}), usage: async () => ({}),
    },
    fs: { stat: async () => { throw Error('Unavailable'); }, read: async () => { throw Error('missing'); } },
    command: { register: async () => {} },
    clock: { every: (period, callback) => { tick = callback; } },
    ui: {
      open: async () => ({ isPlaced: true }), panes: async () => [],
      resolve: () => ({ Box: box, Text: text, Button: button, Link: link }),
      invalidate: () => {},
    },
  };
  const next = async () => ({});
  const render = async () => lines(await hooks.get('ui.render')(api, {
    requestId: 'caronte-panel', props: { bodyColumns: 40, scroll: { bodyRows: 36 } },
  }, next)).join('\n');
  await hooks.get('session.start')(api, { isInteractive: true, surface: 'terminal' }, next);
  await tick();
  assert.match(await render(), /Token —/);
  agent.usage = [{ input_tokens: 1000, output_tokens: 2000 }];
  await tick();
  assert.match(await render(), /\$0,022 · In 1000 +Out 2000/);
  agent.usage = [{ input_tokens: 2000, output_tokens: 4000 }];
  await tick();
  assert.match(await render(), /\$0,044 · In 2000 +Out 4000/);
});

test('the terminal wordmark preserves the full 3D artwork when it fits', async () => {
  const { drawPanel } = await view;
  const { wordmark } = await import('../.claude/skills/caronte-panel/hooks/wordmark.js');
  const draw = (columns, rows) => drawPanel({ Box: box, Text: box, Button: button, Link: link }, {
    columns, rows, cards: [], page: 0,
  }).tree.children[0];
  const full = draw(49, 65).children.slice(0, -2);
  assert.equal(wordmark.length, 11);
  assert.equal(Math.max(...wordmark.map(row => row.length)), 47);
  assert.deepEqual(full.map(row => lines(row).join('')), wordmark);
  assert.ok(full[0].children.some(child => child.color === '#FFCD7F'));
  assert.ok(full.at(-1).children.some(child => child.color === '#512318'));
  assert.match(lines(draw(24, 16)).join(''), /CARONTE/);
  const compact = draw(40, 36).children.slice(0, -2);
  assert.equal(compact.length, 5);
  assert.match(lines(compact[0]).join(''), /###.*##.*###.*##.*#### ####/);
  assert.ok(compact[0].children.some(child => child.color === '#FFCD7F'));
  assert.ok(compact[4].children.some(child => child.color === '#7D3418'));
});

test('the ASCII view preserves every column and row of the artwork at any panel width', async () => {
  const { drawArtwork } = await view;
  const { ferryman, ferrymanWidth } = await import('../.claude/skills/caronte-panel/hooks/ferryman.js');
  assert.ok(ferryman.every(row => row.length === ferrymanWidth));

  for (const columns of [14, 40, 82, 102, 130]) {
    const assembled = ferryman.map(() => '');
    let offset = 0;
    let covered = 0;
    while (covered < ferrymanWidth) {
      const tree = drawArtwork({ Box: box, Text: text, Button: button, Link: link }, columns, offset, value => { offset = value; });
      const viewport = lines(tree).slice(-ferryman.length);
      const overlap = covered - offset;
      for (const [index, row] of viewport.entries()) assembled[index] += row.slice(overlap);
      assert.ok(offset + viewport[0].length > covered);
      covered = offset + viewport[0].length;
      if (covered < ferrymanWidth) tree.children[1].children.find(node => node.key === 'art-right').onPress();
    }
    assert.deepEqual(assembled, ferryman.map(row => row.padEnd(ferrymanWidth)));
  }
});

test('the logo uses the complete SVG on graphical surfaces and keeps a text fallback', async () => {
  const { register } = await mod;
  const hooks = new Map();
  register((event, match, handler) => hooks.set(event, handler || match));
  const logoPath = '.claude/skills/caronte-panel/assets/ferryman.svg';
  const source = readFileSync(path.join(__dirname, '..', logoPath), 'utf8');
  assert.match(source, /viewBox="0 0 2000 1800"/);
  assert.equal([...source.matchAll(/<text\s/g)].length, 94);
  let reads = 0;
  const api = {
    session: { root: async () => '/project' },
    fs: { read: async file => {
      assert.equal(file, '/project/' + logoPath);
      reads++;
      return source;
    } },
    ui: { resolve: () => ({ Box: box, Text: text, Button: button, Link: link, Svg: box }) },
  };
  const render = surface => hooks.get('ui.render')(api, {
    surface, requestId: 'caronte-panel', props: { bodyColumns: 40, scroll: { bodyRows: 36 } },
  });
  const terminal = (await render('terminal')).children[0];
  assert.equal(control(terminal, 'ferryman-svg'), undefined);
  assert.equal(reads, 0);
  for (const surface of ['desktop', 'vscode']) {
    const logo = (await render(surface)).children[0];
    assert.deepEqual(control(logo, 'ferryman-svg'), {
      key: 'ferryman-svg', source, alt: 'Traghettatore di Caronte', width: 304, height: 80,
    });
    assert.equal(logo.children.at(-2).href, 'https://github.com/manuel-albanesee');
  }
  assert.equal(reads, 1);
});

test('checkpoint completion follows the session, agent and review evidence in a linked worktree', async () => {
  const { register } = await mod;
  const hooks = new Map();
  register((event, match, handler) => hooks.set(event, handler || match));
  const id = '4449f241-0594-4f5e-b1d4-6868881cd5e3';
  const folder = '/git/worktrees/w/claude-routing-work';
  const active = folder + '/active.json';
  const receipt = folder + '/' + id + '/test.json';
  const review = folder + '/' + id + '/review.json';
  const files = new Map([
    ['/linked/w/.git', 'gitdir: ../../main/.git/worktrees/w\r\n'],
    [active, JSON.stringify({ id, agent: 'worker', session: 'other' })],
    [folder + '/' + id + '/plan.json', JSON.stringify({ id, tests: [{}] })],
  ]);
  let tick;
  let paneOpen;
  let opens = 0;
  let session = 'session';
  let redraws = 0;
  const agents = [{ id: 'worker', type: 'ecc:writer', status: 'running', startTime: 1 }];
  const api = {
    agent: { list: async () => agents },
    session: {
      id: async () => session, root: async () => '/linked/w', repo: async () => null,
      info: async () => ({}), usage: async () => ({}),
    },
    fs: {
      stat: async path => {
        if (path === '/linked/w/.git') return { kind: 'file', size: 36 };
        assert.equal(path, '/linked/w/../../main/.git/worktrees/w');
        return { kind: 'dir', realPath: '/git/worktrees/w' };
      },
      read: async path => {
        if (!files.has(path)) throw Error('missing receipt');
        return files.get(path);
      },
    },
    command: { register: async command => assert.equal(command.name, 'caronte-panel') },
    clock: { every: (period, callback) => { tick = callback; } },
    ui: {
      open: async args => {
        assert.equal(args.id, 'caronte-panel');
        paneOpen = { id: args.id, isPlaced: ++opens > 1 };
        return { isPlaced: paneOpen.isPlaced };
      },
      close: async args => {
        assert.equal(args.id, 'caronte-panel');
        paneOpen = false;
      },
      panes: async () => paneOpen ? [paneOpen] : [],
      resolve: () => ({ Box: box, Text: text, Button: button, Link: link }),
      invalidate: () => { redraws++; },
    },
  };
  const result = {};
  const next = async () => result;
  const command = (args = '') => hooks.get('command.run')(api, { args });
  const tree = () => hooks.get('ui.render')(api, {
    requestId: 'caronte-panel', props: { bodyColumns: 40 },
  }, next);
  const render = async () => lines(await tree()).join('\n');

  assert.equal(await hooks.get('session.start')(api, { isInteractive: true, surface: 'terminal' }, next), result);
  assert.equal(opens, 1);
  assert.equal(paneOpen.isPlaced, false);
  await tick();
  assert.equal(redraws, 0);
  await command();
  assert.equal(paneOpen.isPlaced, true);
  await tick();
  assert.match(await render(), /─{10} —/);
  files.set(active, JSON.stringify({ id, agent: 'worker', session }));
  await tick();
  assert.match(await render(), /33% · 1\/3/);
  control(await tree(), 'open-art').onPress();
  assert.match(await render(), /(?:\${10}|[.:%#=]{3})/);
  assert.doesNotMatch(await render(), /33% · 1\/3/);
  (await tree()).children[0].onPress();
  assert.match(await render(), /33% · 1\/3/);
  await command('ascii');
  assert.match(await render(), /49–86\/97/);
  await command('left');
  assert.match(await render(), /15–52\/97/);
  await command('right');
  assert.match(await render(), /49–86\/97/);
  await command('ascii');
  assert.match(await render(), /33% · 1\/3/);

  const call = { agentId: 'worker', tool_use_id: 'call', tool: 'Read' };
  const toolResult = { result: 'output unchanged' };
  assert.equal(await hooks.get('tool.run')(api, call, async event => {
    assert.equal(event, call);
    await tick();
    assert.match(await render(), /› Lettura/);
    return toolResult;
  }), toolResult);
  files.set(receipt, JSON.stringify({ ok: true }));
  await tick();
  assert.match(await render(), /66% · 2\/3/);
  assert.doesNotMatch(await render(), /› Lettura/);

  files.delete(active);
  files.set(review, JSON.stringify({ checks: 'stale', changed: ['src.js'] }));
  await tick();
  assert.match(await render(), /Test da rieseguire/);
  assert.doesNotMatch(await render(), /100%/);

  assert.equal(await hooks.get('turn.complete')(api, {
    agentId: 'worker', reason: 'answer', usage: { input_tokens: 20, output_tokens: 30 },
  }, next), result);
  const [worker] = agents.splice(0);
  await tick();
  assert.match(await render(), /▸ ✓ ecc:writer/);
  assert.match(await render(), /In 20 +Out 30/);
  await command();
  assert.equal(paneOpen, false);
  await command();
  assert.equal(paneOpen.isPlaced, true);

  session = 'new';
  agents.push(worker);
  await hooks.get('session.end')(api, {}, next);
  await tick();
  assert.match(await render(), /─{10} —/);
  assert.doesNotMatch(await render(), /In 20/);
  paneOpen = false;
  assert.equal(await hooks.get('ui.close')(api, {}, next), result);
  const count = redraws;
  agents.length = 0;
  await tick();
  assert.equal(redraws, count);
});

test('the project history restores completed activity and counts resumed turns and costs once', async () => {
  const { register } = await mod;
  const files = new Map();
  const agent = { id: 'agent-alpha', status: 'running', startTime: 1, description: 'Controllo parser', model: 'sonnet' };
  const usage = (input, output, read, write) => ({
    input_tokens: input, output_tokens: output, cache_read_input_tokens: read, cache_creation_input_tokens: write,
  });
  const next = async () => ({});
  function launch(id, root, roster = [], repoRoot = root) {
    const hooks = new Map();
    register((event, match, handler) => hooks.set(event, handler || match));
    let cost;
    let mtime = 0;
    const api = {
      agent: { list: async () => roster },
      session: { id: async () => id, root: async () => root, repo: async () => ({ root: repoRoot }), usage: async () => ({ cost }) },
      fs: {
        stat: async file => {
          if (file === repoRoot + '/.git') return { kind: 'dir', realPath: file };
          throw Error('Unavailable');
        },
        write: async (file, data) => files.set(file, { data, mtimeMs: ++mtime }),
        read: async file => files.get(file).data,
        list: async dir => [...files.entries()].filter(([file]) => file.startsWith(dir + '/'))
          .map(([file, { data, mtimeMs }]) => ({ name: path.basename(file), kind: 'file', size: data.length, mtimeMs })),
      },
      command: { register: async () => {} },
      clock: { every: () => {} },
      ui: {
        open: async () => ({ isPlaced: true }),
        resolve: () => ({ Box: box, Text: text, Button: button, Link: link }),
        invalidate: () => {},
      },
    };
    const emit = (event, data) => hooks.get(event)(api, data, next);
    return {
      emit,
      measure: usd => emit('session.measure', { cost: cost = { usd } }),
      start: interactive => emit('session.start', { isInteractive: interactive, surface: 'terminal' }),
      render: async () => lines(await emit('ui.render', {
        requestId: 'caronte-panel', props: { bodyColumns: 42, scroll: { bodyRows: 38 } },
      })).join('\n'),
    };
  }
  const first = launch('first', '/project', [agent]);
  await first.start(false);
  await first.emit('tool.run', { agentId: agent.id, tool_use_id: 'read', tool: 'Read' });
  const child = { turnId: 'child', agentId: agent.id, reason: 'answer', usage: usage(10, 20, 30, 40) };
  await first.emit('turn.complete', child);
  await first.emit('turn.complete', child);
  await first.emit('turn.complete', { turnId: 'main', usage: usage(5, 6, 7, 8) });
  await first.measure(0.75);
  await first.emit('session.end', {});

  const resumed = launch('first', '/project');
  await resumed.start(true);
  let panel = await resumed.render();
  assert.match(panel, /▸ ✓ Subagent · Controllo parser\n.*In 10 +Out 20/);
  assert.doesNotMatch(panel, /› Lettura/);
  // 10 in x 2 + 20 out x 10 + 30 read x 0,1 + 40 write x 2,5 = 323 / 1e6 USD, ripristinato dallo storico.
  assert.match(panel, /\$0,0003 · In 10 +Out 20/);
  await resumed.measure(1.25);
  const second = launch('second', '/project');
  await second.start(true);
  await second.emit('turn.complete', { turnId: 'main', usage: usage(1, 2, 3, 4) });
  await second.measure(0.50);
  panel = await second.render();
  assert.match(panel, /project · costo stim\. \$1,75/);
  assert.match(panel, /Input +16[\s\S]*Output +28[\s\S]*Cache read +40[\s\S]*Cache write +52/);
  const other = launch('second', '/other-project');
  await other.start(true);
  assert.match(await other.render(), /In attesa di una delega[\s\S]*costo stim\. —[\s\S]*Input +0/);
  const windows = launch('windows', 'C:\\git\\worktrees\\feature', [], 'C:\\git\\TEST');
  await windows.start(true);
  await windows.measure(0.25);
  assert.match(await windows.render(), /TEST · costo stim\. \$0,25/);
});

test('dayLabel names today, yesterday and older days on the local calendar day', async () => {
  const { dayLabel } = await view;
  const now = new Date(2026, 11, 1, 0, 30).getTime();
  assert.equal(dayLabel(new Date(2026, 11, 1, 23, 59).getTime(), now), 'Oggi');
  assert.equal(dayLabel(new Date(2026, 10, 30, 23, 59).getTime(), now), 'Ieri');
  assert.equal(dayLabel(new Date(2026, 10, 29, 12).getTime(), now), 'dom 29/11/2026');
  assert.equal(dayLabel(new Date(2026, 11, 1, 0, 1).getTime(), new Date(2026, 11, 1, 23).getTime()), 'Oggi');
});

test('cards are grouped by execution day with a header, active cards on top, and no header below 12 rows', async () => {
  const { drawPanel } = await view;
  const now = new Date(2026, 11, 1, 15).getTime();
  const card = (id, status, start, extra = {}) => ({
    id, status, start, profile: 'P' + id, task: 'T' + id, activity: '', model: 'opus',
    usage: [1, 2, 3, 4], operations: [], progress: null, ...extra,
  });
  const cards = [
    card('old', 'completed', new Date(2026, 10, 20, 9).getTime()),
    card('yes1', 'completed', new Date(2026, 10, 30, 9).getTime()),
    card('live', 'running', new Date(2026, 11, 1, 14).getTime()),
    card('yes2', 'completed', new Date(2026, 10, 30, 18).getTime()),
    card('today', 'completed', new Date(2026, 11, 1, 8).getTime()),
  ];
  const draw = (columns, rows, list, page = 0) => drawPanel(
    { Box: box, Text: text, Button: button, Link: link }, { columns, rows, cards: list, page, changePage: () => {}, now });
  const body = tree => lines(tree.children[1]);
  const isHead = row => / · \d+$/.test(row) && !/SUBAGENT/.test(row);
  const rows1 = body(draw(60, 40, cards).tree);
  assert.deepEqual(rows1.filter(isHead), ['Oggi · 2', 'Ieri · 2', 'ven 20/11/2026 · 1']);
  const at = id => rows1.findIndex(row => row.includes('P' + id));
  assert.ok(rows1.indexOf('Oggi · 2') < at('live') && at('live') < at('today'));
  assert.ok(at('today') < rows1.indexOf('Ieri · 2') && rows1.indexOf('Ieri · 2') < at('yes2'));
  assert.ok(at('yes2') < at('yes1') && at('yes1') < rows1.indexOf('ven 20/11/2026 · 1'));

  const undated = body(draw(60, 40, [card('x', 'completed', undefined), card('y', 'completed', undefined)]).tree);
  assert.equal(undated.filter(isHead).length, 0);
  assert.ok(undated.some(row => row.includes('Px')));
  const recorded = body(draw(60, 40, [card('r', 'completed', undefined, { recordedAt: now - 1000 })]).tree);
  assert.ok(recorded.includes('Oggi · 1'));

  const low = body(draw(60, 10, [cards[2], cards[4]]).tree).join('\n');
  assert.doesNotMatch(low, /Oggi · /);
});

test('the day header repeats on the page that continues a day and no page ends with a header', async () => {
  const { drawPanel } = await view;
  const now = new Date(2026, 11, 1, 15).getTime();
  const done = (index, day) => ({
    id: 'd' + index, status: 'completed', start: new Date(2026, 10, day, 10, index).getTime(),
    profile: 'Pf' + index, task: 'Tk' + index, activity: '', model: 'opus',
    usage: [1, 2, 3, 4], operations: [], progress: null,
  });
  const cards = [
    ...Array.from({ length: 6 }, (_, i) => done(i, 30)),
    ...Array.from({ length: 6 }, (_, i) => done(10 + i, 28)),
  ];
  const draw = page => drawPanel({ Box: box, Text: text, Button: button, Link: link },
    { columns: 50, rows: 16, cards, page, changePage: () => {}, now });
  const count = draw(0).pageCount;
  assert.ok(count > 2);
  const isHead = row => /^(Oggi|Ieri|\S{3} \d\d\/\d\d\/\d{4}) · \d+$/.test(row);
  const seen = new Set();
  let repeated = 0;
  for (let page = 0; page < count; page++) {
    const rows = lines(draw(page).tree.children[1]).filter(row => row !== 'ASCII' && !/^SUBAGENT/.test(row));
    const content = rows.filter(row => !/^[↑↓]$|^\d+\/\d+$/.test(row) && !/^─+$/.test(row));
    assert.ok(isHead(content[0]), 'page ' + page + ' starts with a day header');
    assert.ok(!isHead(content.at(-1)), 'page ' + page + ' does not end with a header');
    repeated += rows.filter(row => row === 'Ieri · 6').length;
    for (const task of rows.join('\n').match(/Tk\d+/g) ?? []) seen.add(task);
  }
  assert.equal(seen.size, 12);
  assert.ok(repeated >= 2, 'header repeated on the continuing page');
});

async function chainBoard(files, agents) {
  const { register } = await mod;
  const hooks = new Map();
  register((event, match, handler) => hooks.set(event, handler || match));
  let tick;
  let paneOpen;
  let opens = 0;
  const api = {
    agent: { list: async () => agents },
    session: {
      id: async () => 'session', root: async () => '/repo', repo: async () => null,
      info: async () => ({}), usage: async () => ({}),
    },
    fs: {
      stat: async () => { throw Error('Unavailable'); },
      read: async file => {
        if (!files.has(file)) throw Error('missing');
        return files.get(file);
      },
    },
    command: { register: async () => {} },
    clock: { every: (period, callback) => { tick = callback; } },
    ui: {
      open: async args => {
        paneOpen = { id: args.id, isPlaced: ++opens > 1 };
        return { isPlaced: paneOpen.isPlaced };
      },
      close: async () => { paneOpen = false; },
      panes: async () => paneOpen ? [paneOpen] : [],
      resolve: () => ({ Box: box, Text: text, Button: button, Link: link }),
      invalidate: () => {},
    },
  };
  const next = async () => ({});
  await hooks.get('session.start')(api, { isInteractive: true, surface: 'terminal' }, next);
  await hooks.get('command.run')(api, { args: '' });
  return async () => {
    await tick();
    return lines(await hooks.get('ui.render')(api, { requestId: 'caronte-panel', props: { bodyColumns: 60 } }, next)).join('\n');
  };
}

function chainFiles(manifest, receipts) {
  const dir = manifest.slice(0, -'/run.json'.length);
  const files = new Map([
    ['/repo/' + manifest, JSON.stringify({ runId: 'r1', stages: [{ id: '01_a' }, { id: '02_b' }, { id: '03_c' }, { id: '04_d' }] })],
  ]);
  for (const [stage, status, at] of receipts) {
    files.set('/repo/' + dir + '/.state-r1/' + stage + '.json', JSON.stringify({ status, at }));
  }
  return files;
}

const chainAgent = (description, status = 'running') => ({
  id: 'chain', type: 'catena-icm', status, startTime: Date.parse('2026-01-01T10:00:00Z'), description,
});
const chainManifestPath = '.icm/x/run.json';
const chainLater = '2026-01-01T10:05:00Z';
const chainEarlier = '2026-01-01T09:00:00Z';
const chainReceipt = (files, stage, status, at) =>
  files.set('/repo/.icm/x/.state-r1/' + stage + '.json', JSON.stringify({ status, at }));

test('the ICM chain bar shows 0%, half and 100% from the passed stage receipts', async () => {
  const agents = [chainAgent('Catena [ICM:' + chainManifestPath + ']')];
  const files = chainFiles(chainManifestPath, []);
  const render = await chainBoard(files, agents);
  assert.match(await render(), /─{10} 0% · 0\/4 · 01_a/);
  chainReceipt(files, '01_a', 'pass', chainLater);
  chainReceipt(files, '02_b', 'pass', chainLater);
  assert.match(await render(), /━{5}─{5} 50% · 2\/4 · 03_c/);
  chainReceipt(files, '03_c', 'pass', chainLater);
  chainReceipt(files, '04_d', 'pass', chainLater);
  assert.match(await render(), /━{10} 100% · 4\/4/);
});

test('the ICM chain ignores receipts older than the agent start and reports failed stages', async () => {
  const agents = [chainAgent('Catena [ICM:' + chainManifestPath + ']')];
  const files = chainFiles(chainManifestPath, [['01_a', 'pass', chainEarlier], ['02_b', 'pass', chainEarlier]]);
  const render = await chainBoard(files, agents);
  assert.match(await render(), /0% · 0\/4 · 01_a/);
  chainReceipt(files, '01_a', 'pass', chainLater);
  chainReceipt(files, '02_b', 'fail', chainLater);
  assert.match(await render(), /25% · 1\/4 · fallita: 02_b/);
});

test('invalid ICM manifests and agents without marker keep the card without a bar', async () => {
  for (const manifest of ['../x/run.json', '/abs/run.json', 'C:/abs/run.json', '.icm/x/other.json', 'run.json']) {
    const files = chainFiles(chainManifestPath, [['01_a', 'pass', chainLater]]);
    const render = await chainBoard(files, [chainAgent('Catena [ICM:' + manifest + ']')]);
    const output = await render();
    assert.match(output, /─{10} —/, manifest);
    assert.doesNotMatch(output, /\d+% ·/, manifest);
  }
  const render = await chainBoard(chainFiles(chainManifestPath, [['01_a', 'pass', chainLater]]), [chainAgent('Catena senza marcatore')]);
  assert.match(await render(), /─{10} —/);
});
