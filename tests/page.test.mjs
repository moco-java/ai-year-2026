// 网页共用的兜底 guard.js：内容坏了也要能放。页面真的放一遍在浏览器里验，这里只验坏掉的页有没有被拿掉。内容全是编的。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('../skill/assets/guard.js', import.meta.url), 'utf8');
// 一个够用的假浏览器：只实现 guard.js 用到的那几样。body 为 null 就是页面还没读到 <body>
const browser = ({ body = true, visible = true } = {}) => {
  const on = {}, timers = []; class El { constructor(tag) { this.tag = tag; this.childNodes = []; } append(...x) { this.childNodes.push(...x); } } class HTMLImageElement extends El {}
  const w = { HTMLImageElement, console: { warn() {} }, clearInterval: (t) => { timers[t] = null; }, setInterval: (f, ms) => timers.push([f, ms]) - 1, addEventListener: (k, f) => (on[k] ||= []).push(f),
    document: { body: body ? new El('body') : null, visibilityState: visible ? 'visible' : 'hidden', createElement: (t) => (t === 'img' ? new HTMLImageElement(t) : new El(t)) } };
  w.window = w; vm.createContext(w); vm.runInContext(code, w);
  const find = (id, e = w.document.body) => (!e ? null : e.id === id ? e : e.childNodes.reduce((r, x) => r || find(id, x), null));
  return { w, El, set: (c) => vm.runInContext(`window.CONTENT = ${JSON.stringify(c)}`, w), fire: (k, e = {}) => (on[k] || []).forEach((f) => f(e)), seconds: (n) => { for (let i = 0; i < n; i++) for (const t of timers) if (t && t[1] === 1000) t[0](); },
    plain: () => find('plain'), sections: () => find('plain').childNodes.map((s) => (s.childNodes.length ? s.childNodes.map((x) => `${x.tag}:${x.textContent}`) : `${s.tag}:${s.textContent}`)) };
};
const load = (content) => { const b = browser(); b.set(content); return JSON.parse(JSON.stringify(b.w.CONTENT ?? null)); };
const good = () => ({
  from: '2026-03-01', to: '2026-12-20', tools: ['Claude'], order: ['cover', 'rewind', 'days', 'weeks', 'long', 'away', 'ending'], cover: { year: '2026', title: '我的 AI 年度报告' },
  rewind: { total: 5, days: [['3 月 1 日', 2], ['3 月 2 日', 3]], say: [] }, days: { count: 2, daily: [0, 2, 3], tokens: [0, 10, 20], notes: [] },
  weeks: { tools: ['Claude'], weeks: [['2026-03-02', 30]], models: [] }, long: { count: 4, days: [1, 3] },
  away: { hours: 3, total: 8, lanes: 1, night: [[0, 3, 0, 0]] }, ending: { thanks: '', year: '2027', wish: '愿新的一年，想做的事都有空做' },
});

test('正常的内容一个字都不动', () => assert.deepEqual(load(good()), good()));

test('会让页面算到停不下来的，只拿掉那一页', () => {
  const big = [{ days: { count: 1e9 } }, { long: { days: [1e308] } }, { long: { count: 1e9 } }, { away: { lanes: 1e9 } }, { away: { night: [[0, 3, 7, 0]] } }, { weeks: { weeks: [['2026-03-02', 1], ['2026-03-09', ...Array(640).fill(1)]] } }];
  for (const x of big) { const [k, bad] = Object.entries(x)[0], c = good(); assert.equal(load({ ...c, [k]: { ...c[k], ...bad } })[k], undefined, JSON.stringify(x).slice(0, 60)); }
  const cases = { rewind: { days: [['3 月 1 日', 1e9]], total: 400 }, days: { daily: 'x' }, weeks: { weeks: Array.from({ length: 641 }, () => ['2026-03-02', 1]) }, long: { days: [1, -1] }, away: { night: [[0, null, 0, 0]] } };
  for (const [k, bad] of Object.entries(cases)) {
    const c = good(), out = load({ ...c, [k]: { ...c[k], ...bad } });
    assert.equal(out[k], undefined, k); assert.deepEqual(out.order, c.order.filter((x) => x !== k), k);
  }
});

test('总结图里坏掉的格子不放，别的照放', () => {
  const ok = { stats: [['3', '天', '和 AI 聊过']], best: [['最晚的一次', '5 月 1 日', '凌晨 1:00']], done: ['做了海报'], instead: ['最常聊天的时间', '上午 11 点', '9 句'], word: ['海报', '说了 4 次'], cost: '' };
  assert.deepEqual(load({ ...good(), summary: ok }).summary, ok);
  for (const k of ['stats', 'best', 'done']) for (const bad of [null, 'x', [null]]) assert.deepEqual(load({ ...good(), summary: { ...ok, [k]: bad } }).summary, { ...ok, [k]: [] });
  for (const k of ['instead', 'word']) { const { [k]: _, ...rest } = ok; assert.deepEqual(load({ ...good(), summary: { ...ok, [k]: 5 } }).summary, rest); }
  assert.equal(load({ ...good(), summary: 'x' }).summary, undefined);
});

test('顺序、封面、结尾坏了也能从头放到尾', () => {
  for (const order of [{}, null, 'x', [], ['没有这一页']]) assert.deepEqual(load({ ...good(), order }).order, good().order);
  const { cover, ending, ...rest } = good(), out = load(rest);
  assert.equal(out.cover.year, '2026'); assert.equal(out.ending.year, '2027'); assert.equal(out.order[0], 'cover'); assert.equal(out.order.at(-1), 'ending');
  for (const x of [null, 'x', []]) assert.equal(load(x), null);
});

test('页的顺序照内容里写的来，重复的只放一次；封面写了别的标题就用它的', () => {
  const c = good(), out = load({ ...c, order: ['cover', 'away', 'long', 'away', 'days', 'ending'], cover: { year: '2026', title: '小林的这一年' } });
  assert.deepEqual(out.order, ['cover', 'away', 'long', 'days', 'ending']); assert.deepEqual(out.cover, { year: '2026', title: '小林的这一年' });
});

test('每个上限：刚好到顶照放，多一点就拿掉那一页', () => {
  const night = (n) => Array.from({ length: n }, (_, i) => [i, i + 1, 0, 0]), week = (n) => Array.from({ length: n }, (_, i) => [`第 ${i} 周`, 1]), ones = (n) => Array(n).fill(1);
  const LIMITS = [
    ['rewind', (n) => ({ total: n, days: [['3 月 1 日', n]] }), 1e6], ['rewind', (n) => ({ total: n, days: ones(n).map(() => ['3 月 1 日', 1]) }), 366], ['days', (n) => ({ count: n }), 366], ['days', (n) => ({ daily: ones(n) }), 366], ['days', (n) => ({ tokens: ones(n) }), 366],
    ['weeks', (n) => ({ weeks: week(n) }), 54], ['long', (n) => ({ count: n }), 1e6], ['long', (n) => ({ days: ones(n) }), 366], ['long', (n) => ({ days: [n] }), 1e4], ['away', (n) => ({ total: n }), 8999], ['away', (n) => ({ lanes: n }), 12], ['away', (n) => ({ night: night(n) }), 600],
  ];
  for (const [k, make, max] of LIMITS) for (const [n, want] of [[max, true], [max + 1, false]]) { const c = good(); assert.equal(k in load({ ...c, [k]: { ...c[k], ...make(n) } }), want, `${k} ${Object.keys(make(1))} ${n}`); }
});

test('每个下限和类型：零、负数、小数、空的都拿掉那一页；用量是 0 的那几天照放', () => {
  const BAD = [
    ['rewind', { total: 0 }], ['rewind', { total: 6 }], ['rewind', { days: [] }], ['days', { count: 0 }], ['days', { count: 1.5 }], ['days', { daily: [0, 0] }], ['days', { daily: [2, -1] }], ['days', { tokens: null }], ['days', { tokens: [1, -1] }],
    ['weeks', { weeks: [] }], ['weeks', { weeks: [['2026-03-02', 0]] }], ['weeks', { weeks: [['2026-03-02', 30], ['2026-03-09', -1]] }], ['weeks', { weeks: [['2026-03-02', 30], ['2026-03-09']] }], ['weeks', { tools: null }],
    ['long', { count: 0 }], ['long', { days: [] }], ['long', { days: [1, 0] }], ['long', { days: [1.5] }], ['away', { total: 0 }], ['away', { lanes: 0 }], ['away', { night: null }], ['away', { night: [[3, 3, 0, 0]] }], ['away', { night: [[0, 3, 1, 0]] }], ['away', { night: [[0, 3, 0]] }], ['away', { night: [[-1, 3, 0, 0]] }],
  ];
  for (const [k, bad] of BAD) { const c = good(); assert.equal(k in load({ ...c, [k]: { ...c[k], ...bad } }), false, `${k} ${JSON.stringify(bad)}`); }
  for (const [k, ok] of [['rewind', { total: 4 }], ['days', { tokens: [0, 0, 0] }], ['days', { tokens: [] }], ['weeks', { weeks: [['2026-03-02', 30], ['2026-03-09', 0]] }], ['away', { night: [] }], ['away', { night: [[0, 0.5, 0, 0]] }]]) { const c = good(); assert.equal(k in load({ ...c, [k]: { ...c[k], ...ok } }), true, `${k} ${JSON.stringify(ok)}`); }
});

test('封面、结尾的年份跟着内容走；别的年份、没写年份也不崩', () => {
  for (const [from, year, next] of [['2024-01-01', '2024', '2025'], [undefined, '2026', '2027'], [5, '2026', '2027']]) { const { cover, ending, ...rest } = good(), out = load({ ...rest, from }); assert.equal(out.cover.year, year); assert.equal(out.ending.year, next); }
});

// 五种风格的内容都在这里有一份文字版，字段和真的一样
const FULL = {
  ...good(), order: ['cover', 'rewind', 'days', 'best', 'tokens', 'weeks', 'done', 'long', 'life', 'word', 'trust', 'away', 'ending'],
  rewind: { ...good().rewind, first: ['3 月 1 日', '帮我看看这张表'], outro: ['从这一句，', '一直说到今天。'] }, days: { ...good().days, line: '有 2 天，你来过这里。', sub: '一共说了 5 句话。', notes: [{ text: '最长连着来了 2 天' }] },
  best: { line: '这一年之最', items: [['聊得最多的一天', '3 月 2 日', '3 句'], ['最晚的一次', '3 月 1 日', '']] }, tokens: { line: '这一年一共用了', big: '3.2', unit: '亿 token', sub: '按公开价算大约 900 元' }, weeks: { ...good().weeks, modelLine: '全年用得最多的模型', models: [['Opus 5.6', 1, 1, 64], ['Sonnet 5.6', 1, 1, 36]] },
  done: { line: '这一年，你做成的', items: [['报名表不再靠手抄', '大家自己填']] }, long: { ...good().long, line: '聊得最久的一次', unit: '句', date: '3 月 2 日', quote: '先画个草图', sub: '前后 2 天', end: '后来，它挂在了墙上。' }, life: { date: '3 月 2 日', quote: '周末去看海', line: '工作以外的一句' },
  word: { line: '说得最多的词', text: '海报', sub: '说了 4 次', quotes: [['3 月 1 日', '海报再大一点']] }, trust: { line: '你和 AI 的相处方式，变了', first: ['3 月 1 日', '先别动，给我看看'], gap: '过了 200 天', then: ['12 月 1 日', '你来定'] }, away: { ...good().away, line: '你不在的时候，它还在干活', sub: '一共 8 小时' },
  ending: { thanks: '谢谢你', line: '下一年见', year: '2027', wish: '愿新的一年，想做的事都有空做' },
};
test('文字版：十三页的字一样不少，顺序也对', () => {
  const b = browser(); b.set(FULL); b.w.GUARD.plain('试一下');
  assert.deepEqual(b.sections(), [
    ['h1:2026', 'p:我的 AI 年度报告'], ['small:3 月 1 日', 'h2:帮我看看这张表', 'p:从这一句，', 'p:一直说到今天。'], ['h2:有 2 天，你来过这里。', 'p:一共说了 5 句话。', 'p:最长连着来了 2 天'],
    ['h2:这一年之最', 'p:聊得最多的一天　3 月 2 日　3 句', 'p:最晚的一次　3 月 1 日'], ['p:这一年一共用了', 'h2:3.2 亿 token', 'small:按公开价算大约 900 元'], ['h2:全年用得最多的模型', 'p:Opus 5.6　64%', 'p:Sonnet 5.6　36%'],
    ['h2:这一年，你做成的', 'h3:报名表不再靠手抄', 'p:大家自己填'], ['p:聊得最久的一次', 'h2:4 句', 'small:3 月 2 日', 'p:先画个草图', 'p:前后 2 天', 'p:后来，它挂在了墙上。'], ['small:3 月 2 日', 'h2:周末去看海', 'p:工作以外的一句'],
    ['p:说得最多的词', 'h2:海报', 'p:说了 4 次', 'small:3 月 1 日　海报再大一点'], ['p:你和 AI 的相处方式，变了', 'small:3 月 1 日', 'h3:先别动，给我看看', 'p:过了 200 天', 'small:12 月 1 日', 'h3:你来定'], ['h2:你不在的时候，它还在干活', 'p:一共 8 小时'], ['p:谢谢你', 'p:下一年见', 'h2:2027', 'h3:愿新的一年，想做的事都有空做'],
  ]);
});

test('文字版：缺了几项只少那几项，不出现 undefined 和空行；整页读不了也不影响别的页', () => {
  const b = browser(), c = JSON.parse(JSON.stringify(FULL)); for (const k of ['rewind', 'days', 'weeks', 'long', 'away']) c[k] = good()[k];
  Object.assign(c, { tokens: { big: '3.2' }, best: { line: '这一年之最', items: null }, done: { line: '这一年，你做成的', items: [null] }, word: {}, trust: { first: null }, weeks: { ...good().weeks, models: [['Opus 5.6'], [null, 1, 1, 3], ['Sonnet 5.6', 1, 1, 0]] } });
  b.set(c); b.w.GUARD.plain('试一下'); const all = b.sections();
  assert.deepEqual(all, [['h1:2026', 'p:我的 AI 年度报告'], ['h2:这一年之最'], ['h2:3.2'], ['p:Sonnet 5.6　0%'], ['h2:4'], ['small:3 月 2 日', 'h2:周末去看海', 'p:工作以外的一句'], ['p:谢谢你', 'p:下一年见', 'h2:2027', 'h3:愿新的一年，想做的事都有空做']]);
});

test('内容没加载：文字版说清楚怎么办，不是一片空白', () => {
  for (const c of [undefined, null, 'x']) { const b = browser(); if (c !== undefined) b.set(c); b.w.GUARD.plain('没有内容'); assert.deepEqual(b.sections(), ['h2:内容没有加载出来', 'p:请再运行一次技能，重新生成页面。']); }
});

test('第一帧画出来之前报错、脚本没加载、异步报错：都换成文字版，只换一次', () => {
  for (const go of [(b) => b.fire('error', { message: '画不出来', target: b.w }), (b) => b.fire('error', { target: Object.assign(new b.El('script'), { src: 'art.js' }) }), (b) => b.fire('unhandledrejection', { reason: '取不到显卡' })]) {
    const b = browser(); b.set(FULL); assert.equal(b.w.GUARD.down, false); go(b); assert.ok(b.plain()); assert.equal(b.w.GUARD.down, true); const n = b.w.document.body.childNodes.length; go(b); b.w.GUARD.plain('再来一次'); assert.equal(b.w.document.body.childNodes.length, n);
  }
});

test('图片没加载不算起不来；已经放起来了，之后报错也不换掉', () => {
  const a = browser(); a.set(FULL); a.fire('error', { target: new a.w.HTMLImageElement('img') }); assert.equal(a.plain(), null);
  const b = browser(); b.set(FULL); b.w.GUARD.ok(); b.fire('error', { message: '某一页的小毛病', target: b.w }); b.fire('unhandledrejection', { reason: 'x' }); b.seconds(60); assert.equal(b.plain(), null); assert.equal(b.w.GUARD.down, false);
});

test('8 秒还没画出第一帧就换文字版；标签页在后台不计时', () => {
  const a = browser(); a.set(FULL); a.seconds(7); assert.equal(a.plain(), null); a.seconds(1); assert.ok(a.plain()); a.seconds(20); assert.equal(a.w.document.body.childNodes.length, 2);
  const b = browser({ visible: false }); b.set(FULL); b.seconds(300); assert.equal(b.plain(), null); b.w.document.visibilityState = 'visible'; b.seconds(8); assert.ok(b.plain());
});

test('页面还没读到 body 就出错：等读到了再放文字版', () => {
  const b = browser({ body: false }); b.set(FULL); b.fire('error', { message: '太早了', target: b.w }); assert.equal(b.plain(), null); b.w.document.body = new b.El('body'); b.fire('DOMContentLoaded'); assert.equal(b.sections().length, 13);
});

test('一条一条放的列表多得离谱：只留前几条，那一页还在', () => {
  const many = (x) => Array(600).fill(x), c = { ...good(), word: { text: '海报', count: 9, quotes: many(['5 月 6 日', '海报放大']) }, done: { line: '', items: many(['海报', '贴出去了']) }, best: { line: '', items: many(['最晚的一次', '5 月 1 日', '1:00']) } };
  c.rewind = { ...c.rewind, say: many([2, '再短一点']), outro: many('x') }; c.days = { ...c.days, notes: many({ text: 'x', mark: [] }) }; c.weeks = { ...c.weeks, models: many(['Claude', 'claude', 1, 1]) }; c.summary = { stats: [], best: [], done: many('海报') };
  const o = load(c); assert.deepEqual([o.word.quotes, o.done.items, o.best.items, o.rewind.say, o.rewind.outro, o.days.notes, o.weeks.models, o.summary.done].map((x) => x.length), [3, 3, 6, 80, 6, 4, 8, 3]);
});
