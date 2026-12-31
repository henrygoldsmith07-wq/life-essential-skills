// Execute the real Discover page code against the committed digest in a small
// DOM stub. Source-text checks cannot catch a render that throws or a view
// that silently shows nothing; this exercises the actual journey. No packages.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
let fail = 0;
const ok = (name, cond, extra) => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`);
};

class StubNode {}
class TextNode extends StubNode {
  constructor(t) { super(); this._text = String(t); }
  get textContent() { return this._text; }
}
class El extends StubNode {
  constructor(tag) {
    super();
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.attrs = {};
    this.listeners = {};
    this.dataset = {};
    this._text = '';
    this.hidden = false;
    this.value = '';
    this.disabled = false;
    this.open = false;
    const self = this;
    this.classList = {
      add: (...c) => c.forEach((x) => self._classes.add(x)),
      remove: (...c) => c.forEach((x) => self._classes.delete(x)),
      toggle: (c, on) => { const v = on === undefined ? !self._classes.has(c) : !!on; v ? self._classes.add(c) : self._classes.delete(c); return v; },
      contains: (c) => self._classes.has(c),
    };
    this._classes = new Set();
  }
  get className() { return [...this._classes].join(' '); }
  set className(v) { this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._text = String(v == null ? '' : v); }
  append(...items) { for (const it of items) this.children.push(it instanceof StubNode ? it : new TextNode(it)); }
  appendChild(it) { this.append(it); return it; }
  replaceChildren(...items) { this.children = []; this.append(...items); }
  get lastElementChild() { for (let i = this.children.length - 1; i >= 0; i--) if (this.children[i] instanceof El) return this.children[i]; return null; }
  get options() { return this.children.filter((c) => c instanceof El && c.tagName === 'OPTION'); }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'value') this.value = String(v);
    if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v);
  }
  getAttribute(k) { return this.attrs[k] == null ? null : this.attrs[k]; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  fire(t, ev = {}) { (this.listeners[t] || []).forEach((fn) => fn({ target: this, ...ev })); }
  contains(n) { return this === n || this.children.some((c) => c instanceof El && c.contains(n)); }
  querySelector(sel) { return sel === 'summary' ? (this.children.find((c) => c instanceof El && c.tagName === 'SUMMARY') || null) : null; }
  querySelectorAll(sel) { return sel === 'dd' ? this.descendants().filter((c) => c.tagName === 'DD') : []; }
  descendants() { return this.children.flatMap((c) => c instanceof El ? [c, ...c.descendants()] : []); }
  focus() {}
}
function makeDom() {
  const byId = {};
  const el = (id, tag = 'div') => (byId[id] = new El(tag));
  for (const id of ['results', 'meta', 'picks', 'picks-list', 'topics', 'count', 'more', 'f-confidence', 'f-day', 'f-source', 'f-search', 'toast', 'stats', 'source-list', 'reset', 'more-filters']) el(id);
  for (const id of ['f-confidence', 'f-day', 'f-source']) byId[id].append(new El('option'));
  for (let i = 0; i < 3; i++) byId['stats'].append(new El('dd'));
  byId['more-filters'].append(new El('summary'));
  const tabs = ['skills', 'facts', 'headlines', 'quiz', 'saved', 'papers'].map((view) => {
    const b = new El('button');
    b.dataset.view = view;
    return b;
  });
  const counts = ['skills', 'facts', 'headlines', 'quiz', 'saved'].map((name) => {
    const s = new El('span');
    s.dataset.count = name;
    return s;
  });
  const listeners = {};
  const document = {
    getElementById: (id) => byId[id] || null,
    createElement: (tag) => new El(tag),
    querySelectorAll: (sel) => sel === '.tabs button' ? tabs : sel === '[data-count]' ? counts : [],
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
    activeElement: { tagName: 'BODY' },
  };
  return { byId, tabs, counts, document, listeners };
}
const mainDom = makeDom();
const { byId, tabs, counts, document } = mainDom;
const docListeners = mainDom.listeners;

const FEED = read('research/data/feed.json');
if (!(FEED.sources || []).some((s) => s.ok === false && s.error)) {
  FEED.sources = [...(FEED.sources || []), { id: 'fixture-failed', name: 'Fixture source', group: 'Fixture', home: 'https://example.org', ok: false, count: 0, error: 'HTTP 429' }];
}
const FAILED_SOURCE = FEED.sources.find((s) => s.ok === false && s.error);
const PAPERS = read('research/data/papers.json');
const ARCHIVE = read('research/data/archive/index.json');
let lastHash = '';
const storage = new Map();
const sandbox = {
  document,
  Node: StubNode,
  URL,
  URLSearchParams,
  Date,
  console,
  setTimeout,
  clearTimeout,
  location: { hash: '', pathname: '/research/', search: '', protocol: 'http:' },
  history: { replaceState: (_a, _b, url) => { lastHash = String(url); } },
  navigator: { clipboard: { writeText: async () => {} } },
  localStorage: { getItem: (k) => storage.get(k) || null, setItem: (k, v) => storage.set(k, v) },
  fetch: async (url) => {
    let data;
    if (url === 'data/feed.json') data = FEED;
    else if (url === 'data/papers.json') data = PAPERS;
    else if (url === 'data/archive/index.json') data = ARCHIVE;
    else if (url.startsWith('data/archive/')) data = read(`research/data/${url.slice(5)}`);
    else throw new Error('unexpected fetch: ' + url);
    return { ok: true, status: 200, json: async () => data };
  },
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'research/research.js'), 'utf8'), sandbox, { filename: 'research.js' });
const flush = async (ms = 25) => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); await new Promise((r) => setTimeout(r, ms)); };
const cardCount = () => byId.results.descendants().filter((c) => c.classList.contains('card')).length;
const textOf = (id) => byId[id].textContent;

(async () => {
  (docListeners.DOMContentLoaded || []).forEach((fn) => fn());
  await flush();
  ok('init renders run statistics', /Updated/.test(textOf('meta')), textOf('meta').slice(0, 70));
  ok('run summary is readable, not raw model ids', !/nemotron|qwen|llama|@cf\//i.test(textOf('meta')) && /NVIDIA \d+/.test(textOf('meta')));
  ok('init renders cards from the real feed', cardCount() > 0, cardCount() + ' cards');
  ok('today’s picks render', byId.picks.hidden === false && byId['picks-list'].children.length >= 2);
  ok('source health renders', byId['source-list'].descendants().some((c) => c.tagName === 'LI'));
  ok('a failed source explains why in visible text', textOf('source-list').includes(`${FAILED_SOURCE.name} — unavailable today — ${FAILED_SOURCE.error}`), textOf('source-list').slice(-90));

  tabs.find((t) => t.dataset.view === 'facts').fire('click');
  await flush();
  ok('facts view renders', cardCount() > 0 && /Did you know\?/.test(textOf('results')));
  tabs.find((t) => t.dataset.view === 'headlines').fire('click');
  await flush();
  ok('headlines view renders', cardCount() > 0 && textOf('results').length > 200);
  tabs.find((t) => t.dataset.view === 'papers').fire('click');
  await flush();
  ok('all-papers view renders rows', byId.results.children.some((c) => c.classList.contains('paper') || c.tagName === 'DIV'));
  tabs.find((t) => t.dataset.view === 'skills').fire('click');
  await flush();
  const renderedButtons = byId.results.descendants().filter((c) => c.tagName === 'BUTTON');
  ok('every rendered button has an accessible name', renderedButtons.length > 0 && renderedButtons.every((b) => (b.getAttribute('aria-label') || '').trim() || b.textContent.trim()), renderedButtons.length + ' buttons');
  const newTabLinks = byId.results.descendants().filter((c) => c.tagName === 'A' && c.getAttribute('target') === '_blank');
  ok('new-tab links are noopener', newTabLinks.length > 0 && newTabLinks.every((a) => /noopener/.test(a.getAttribute('rel') || '')), newTabLinks.length + ' links');

  const save = byId.results.descendants().find((c) => c.tagName === 'BUTTON' && /Save/.test(c.textContent));
  if (save) save.fire('click');
  ok('save writes only to browser storage', storage.has('les-research-saved'), [...storage.keys()].join(','));
  tabs.find((t) => t.dataset.view === 'saved').fire('click');
  await flush();
  ok('saved view shows the kept card', cardCount() === 1 && /Nothing saved/.test(textOf('results')) === false);

  tabs.find((t) => t.dataset.view === 'quiz').fire('click');
  await flush();
  const buttons = () => byId.results.descendants().filter((c) => c.tagName === 'BUTTON');
  ok('quiz starts with a question', /Question 1 of/.test(textOf('results')));
  if (buttons().some((b) => /Show answer/.test(b.textContent))) {
    buttons().find((b) => /Show answer/.test(b.textContent)).fire('click');
    await flush(0);
    ok('quiz reveals the answer', /I knew it/.test(textOf('results')));
    buttons().find((b) => /I knew it/.test(b.textContent)).fire('click');
    await flush(0);
    ok('quiz advances', /Question 2 of/.test(textOf('results')));
  } else ok('quiz reveals the answer', false, 'no Show answer button');

  tabs.find((t) => t.dataset.view === 'skills').fire('click');
  await flush();
  byId['f-search'].value = 'sleep';
  byId['f-search'].fire('input');
  await flush(220);
  ok('search is shareable in the URL hash', lastHash.includes('q=sleep'), lastHash);
  byId['f-confidence'].value = 'high';
  byId['f-confidence'].fire('change');
  await flush();
  ok('evidence filter updates the shareable URL immediately', lastHash.includes('conf=high'), lastHash);
  byId['f-source'].value = 'PubMed';
  byId['f-source'].fire('change');
  await flush();
  ok('source filter updates the shareable URL immediately', lastHash.includes('src=PubMed'), lastHash);
  byId['f-day'].value = '2026-11-15';
  byId['f-day'].fire('change');
  await flush();
  ok('day filter updates the shareable URL immediately', lastHash.includes('day=2026-11-15'), lastHash);
  tabs.find((t) => t.dataset.view === 'facts').fire('click');
  await flush();
  ok('day, evidence and source filters are shareable', ['day=2026-11-15', 'conf=high', 'src=PubMed'].every((k) => lastHash.includes(k)), lastHash);

  // Untrusted feed text must stay text, and unsafe links must not render.
  const hostile = JSON.parse(JSON.stringify(FEED));
  hostile.items = hostile.items.slice(0, 2);
  hostile.items[0].ai.headline = '<img src=x onerror=alert(1)>';
  hostile.items[0].url = 'javascript:alert(1)';
  const hostileSandbox = { ...sandbox, document: { ...document, getElementById: (id) => byId[id] || null } };
  hostileSandbox.fetch = async (url) => ({ ok: true, status: 200, json: async () => url === 'data/feed.json' ? hostile : url === 'data/papers.json' ? PAPERS : ARCHIVE });
  vm.createContext(hostileSandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'research/research.js'), 'utf8'), hostileSandbox, { filename: 'research.js' });
  // The new IIFE registered its own listener on the shared document; fire it.
  (docListeners.DOMContentLoaded || []).slice(-1).forEach((fn) => fn());
  await flush();
  ok('hostile feed text is not parsed as HTML', byId.results.descendants().every((c) => c.tagName !== 'IMG'));
  ok('javascript: links are not rendered', byId.results.descendants().every((c) => c.getAttribute('href') !== 'javascript:alert(1)'));

  // A failed fetch must not be blamed on the publisher.
  const failSandbox = { ...sandbox, document: { ...document, getElementById: (id) => byId[id] || null } };
  failSandbox.fetch = async (url) => {
    if (url === 'data/feed.json') throw new Error('offline');
    return { ok: true, status: 200, json: async () => url === 'data/papers.json' ? PAPERS : ARCHIVE };
  };
  vm.createContext(failSandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'research/research.js'), 'utf8'), failSandbox, { filename: 'research.js' });
  (docListeners.DOMContentLoaded || []).slice(-1).forEach((fn) => fn());
  await flush();
  ok('a failed fetch is not reported as a digest that never ran', /could not be loaded/.test(textOf('results')) && /could not be loaded/.test(textOf('meta')));
  ok('a retry action is offered', byId.results.descendants().some((c) => c.tagName === 'BUTTON' && /try again/.test(c.textContent)));

  // A failed archive-day fetch must not leave a stale error that later hides
  // the real empty state (for example, a filter with no matches).
  const dayDom = makeDom();
  const daySandbox = {
    ...sandbox,
    document: dayDom.document,
    location: { hash: '', pathname: '/research/', search: '', protocol: 'http:' },
    history: { replaceState: () => {} },
  };
  vm.createContext(daySandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'research/research.js'), 'utf8'), daySandbox, { filename: 'research.js' });
  (dayDom.listeners.DOMContentLoaded || []).forEach((fn) => fn());
  await flush();
  dayDom.byId['f-day'].value = '2020-01-01';
  dayDom.byId['f-day'].fire('change');
  await flush();
  ok('a failed archive day explains the load error', /could not be loaded/.test(dayDom.byId.results.textContent), dayDom.byId.results.textContent.slice(0, 70));
  const feedDay = (FEED.items || []).find((i) => i.digest_date && i.ai).digest_date;
  dayDom.byId['f-day'].value = feedDay;
  dayDom.byId['f-day'].fire('change');
  await flush();
  dayDom.byId['f-search'].value = 'zzzz-no-match-zzzz';
  dayDom.byId['f-search'].fire('input');
  await flush(220);
  const emptyText = dayDom.byId.results.textContent;
  ok('a later empty filter shows the empty state, not a stale load error', /Nothing matches/.test(emptyText) && !/could not be loaded/.test(emptyText), emptyText.slice(0, 90));

  // A shared URL for an archive day can name a source that is not in today's
  // feed; the source filter must survive until that day's options are built.
  const feedSources = new Set((FEED.items || []).map((i) => i.source_name));
  let sharedDay = '';
  let sharedSrc = '';
  let sharedExpected = 0;
  for (const d of (ARCHIVE.days || []).map((x) => x.date)) {
    if ((FEED.items || []).some((i) => i.digest_date === d)) continue;
    let day;
    try { day = read(`research/data/archive/${d}.json`); } catch { continue; }
    const src = (day.items || []).map((i) => i.source_name).find((s) => s && !feedSources.has(s));
    if (src) {
      sharedDay = d;
      sharedSrc = src;
      sharedExpected = (day.items || []).filter((i) => i && i.ai && i.ai.life_skill && i.source_name === src).length;
      break;
    }
  }
  const shareDom = makeDom();
  const shareHash = [];
  const shareSandbox = {
    ...sandbox,
    document: shareDom.document,
    location: { hash: `#day=${encodeURIComponent(sharedDay)}&src=${encodeURIComponent(sharedSrc)}`, pathname: '/research/', search: '', protocol: 'http:' },
    history: { replaceState: (_a, _b, url) => { shareHash.push(String(url)); } },
  };
  vm.createContext(shareSandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'research/research.js'), 'utf8'), shareSandbox, { filename: 'research.js' });
  (shareDom.listeners.DOMContentLoaded || []).forEach((fn) => fn());
  await flush();
  const sharedParams = new URLSearchParams((shareHash[shareHash.length - 1] || '').replace(/^#/, ''));
  ok('a shared archive-day source filter is applied', shareDom.byId['f-day'].value === sharedDay && shareDom.byId['f-source'].value === sharedSrc, `${shareDom.byId['f-day'].value} / ${shareDom.byId['f-source'].value}`);
  ok('a shared archive-day source filter stays in the URL', sharedParams.get('src') === sharedSrc, shareHash[shareHash.length - 1]);
  const sharedCount = `Showing ${Math.min(24, sharedExpected)} of ${sharedExpected}`;
  ok('a shared archive-day source filter narrows the results', shareDom.byId.count.textContent === sharedCount, `${shareDom.byId.count.textContent} vs ${sharedCount}`);

  // An inapplicable shared source is dropped once the initial load settles.
  const badDom = makeDom();
  const badHash = [];
  const badSandbox = {
    ...sandbox,
    document: badDom.document,
    location: { hash: '#src=NoSuchSource', pathname: '/research/', search: '', protocol: 'http:' },
    history: { replaceState: (_a, _b, url) => { badHash.push(String(url)); } },
  };
  vm.createContext(badSandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'research/research.js'), 'utf8'), badSandbox, { filename: 'research.js' });
  (badDom.listeners.DOMContentLoaded || []).forEach((fn) => fn());
  await flush();
  const badParams = new URLSearchParams((badHash[badHash.length - 1] || '').replace(/^#/, ''));
  ok('an inapplicable shared source is dropped from the URL', badDom.byId['f-source'].value === '' && badParams.get('src') === null, badHash[badHash.length - 1]);

  // A slow archive-day response must not overwrite a newer day selection.
  const raceDaySlow = '2026-11-17';
  const raceDayFast = '2026-11-16';
  const raceExpected = (read(`research/data/archive/${raceDayFast}.json`).items || []).filter((i) => i && i.ai && i.ai.life_skill).length;
  const raceDom = makeDom();
  const raceSandbox = {
    ...sandbox,
    document: raceDom.document,
    location: { hash: '', pathname: '/research/', search: '', protocol: 'http:' },
    history: { replaceState: () => {} },
    fetch: async (url) => {
      let data;
      if (url === 'data/feed.json') data = FEED;
      else if (url === 'data/papers.json') data = PAPERS;
      else if (url === 'data/archive/index.json') data = ARCHIVE;
      else if (url === `data/archive/${raceDaySlow}.json`) {
        await new Promise((r) => setTimeout(r, 120));
        data = read(`research/data/archive/${raceDaySlow}.json`);
      } else if (url.startsWith('data/archive/')) data = read(`research/data/${url.slice(5)}`);
      else throw new Error('unexpected fetch: ' + url);
      return { ok: true, status: 200, json: async () => data };
    },
  };
  vm.createContext(raceSandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'research/research.js'), 'utf8'), raceSandbox, { filename: 'research.js' });
  (raceDom.listeners.DOMContentLoaded || []).forEach((fn) => fn());
  await flush();
  raceDom.byId['f-day'].value = raceDaySlow;
  raceDom.byId['f-day'].fire('change');
  raceDom.byId['f-day'].value = raceDayFast;
  raceDom.byId['f-day'].fire('change');
  await flush(220);
  const raceCount = `Showing ${Math.min(24, raceExpected)} of ${raceExpected}`;
  ok('a slow archive day does not overwrite a newer day selection', raceDom.byId.count.textContent === raceCount && raceDom.byId['f-day'].value === raceDayFast, `${raceDom.byId.count.textContent} vs ${raceCount}`);

  console.log(fail ? `FAIL ${fail} Discover UI contract(s)` : 'PASS Discover UI executes against real data');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAIL harness error: ' + (e && e.stack || e)); process.exit(1); });
