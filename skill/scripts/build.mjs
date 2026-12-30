// 校验 AI 写的 story.json，和采集结果合成 content.js，连同页面模板一起放进输出目录，再用浏览器打开。
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SENSITIVE, HOME_JOB, MONEY, KIN, OTHERS, TOOLS, BANNED, mask, calls, core, hasWord, idOf } from './rules.mjs';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const PAGE = 'flow.html';
const NEED = [PAGE, 'blocks.html', 'candy.html', 'stars.html', 'cat.html', 'guard.js', 'styles.js', 'share.js', 'art.js', 'thumbs'];
const MARK = '.2026.json'; // 记下哪些文件是我们写的，更新时只动这些
const JUNK = /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/i;

// 页面先后顺序只由这里决定。每一页有没有材料看下面的 compose
export const ORDER = ['cover', 'rewind', 'days', 'best', 'tokens', 'weeks', 'done', 'long', 'life', 'word', 'trust', 'away', 'ending'];
const NAME = { cover: '封面', rewind: '倒带', days: '来过多少天', best: '之最', tokens: '一共多少 token', weeks: '每周 token', done: '做成的事', long: '聊得最多的一场对话', life: '生活', word: '年度词', trust: '从第一天到后来', away: '你不在时', ending: '结尾' };

// 页面上固定的话，全在这里
const TEXT = {
  cover: (y) => ({ year: String(y), title: '我的 AI 年度报告' }),
  rewind: (all) => ({ intro: '把这一年，倒回第一句话。', outro: ['这台电脑上，你留下的第一句话', `后来的 ${all - 1} 句，都从这里开始`] }),
  days: (n) => ({ line: `这一年，你来过 ${n} 天` }),
  best: { line: '这一年的之最' },
  tokens: { line: '你和 AI 来来回回读过、写过的字，都在这里' },
  weeks: { line: '每周用了多少 token', modelLine: '用得最多的模型' },
  done: { line: '这一年，你做成的事' },
  long: { line: '聊得最多的一场对话', unit: '句' },
  life: { line: '忙归忙，你也会聊聊喜欢的事' },
  word: (n) => ({ line: '这一年，你常挂在嘴边的词', sub: `有 ${n} 句话里说到它。` }),
  trust: (n) => ({ line: '你和 AI 的相处方式，变了', gap: `${n} 天后` }),
  away: (h) => ({ line: `你不在时，AI 干了 ${h} 小时` }),
  ending: (y) => ({ thanks: `${y}，辛苦了。`, year: String(y + 1), wish: '新年快乐！' }), // 中间那句由各风格自带，只有一页内容都没有时才给 line
  nothing: (y, unread, few) => (unread ? `这次没有读到 ${y} 年的记录，新的一年，从第一句话开始。` : few ? '这一年的记录还不多，新的一年，慢慢聊。' : `这台电脑上还没有 ${y} 年的记录，新的一年，从第一句话开始。`),
  summary: (y) => ({ title: '我的 AI 年度报告', doneTitle: '这一年做成的', next: `${y + 1}，见` }),
  wordNote: (n) => `年度词，${n} 句话里有它`,
  wish: '愿新的一年，想做的事都有空做', // 没有 AI 写的祝愿时用
};

// 失败分两种：story = AI 改 story.json 就能过；other = 改 story.json 没用
export class BuildError extends Error {
  constructor(kind, message, list = []) { super(message); this.kind = kind; this.list = list; }
}
const other = (m) => new BuildError('other', m);

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isStr = (x) => typeof x === 'string' && x.trim() !== '';
const isNum = (x) => Number.isFinite(x) && x >= 0;
const isInt = (x) => Number.isInteger(x) && x >= 0;
const isDay = (x) => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(Date.parse(x));
const cnDay = (d) => `${+d.slice(5, 7)} 月 ${+d.slice(8)} 日`;
const gapDays = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
// 一个汉字算 1，英文字母、数字、半角标点算半个：版面放不放得下看的是宽度
export const width = (t) => Math.ceil([...t].reduce((n, c) => n + (c.codePointAt(0) > 0x2e80 ? 1 : 0.5), 0));
// 比「是不是同一段话」用：标点、空格、大小写不算；一段是连着的八个字（英文十五六个字母）
const bare = (t) => t.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
const chunks = (t) => [...t].map((_, i, a) => a.slice(i, i + 16).reduce((s, x) => (width(s) < 8 ? s + x : s), '')).filter((s) => width(s) >= 8);

// ---------- 每一页的形状 ----------
// 模板直接读这些字段，少一个、类型不对、太长，页面会停在半路或挤成一团，所以整页不要。字段名带 ? 的可以没有；没列在这里的字段不会带进页面
const txt = (max) => (x) => isStr(x) && width(x) <= max;
const listOf = (ok, min = 0, max = Infinity) => (x) => Array.isArray(x) && x.length >= min && x.length <= max && x.every(ok);
const tuple = (...oks) => (x) => Array.isArray(x) && x.length === oks.length && oks.every((ok, i) => ok(x[i]));
const isClock = (x) => typeof x === 'string' && /^\d\d:\d\d$/.test(x);
const LIMIT = { title: 16, detail: 24, longEnd: 24, wish: 24, life: 30, trust: 26, word: 26, quote: 46 };
const sum = (a) => a.reduce((x, y) => x + y, 0);
// 页面会按句数一句一句展开，数字离谱就会卡死；一个人一天说不到一万句，一年说不到一百万句
const isDaily = (x) => isInt(x) && x <= 1e4, isTotal = (x) => isInt(x) && x <= 1e6;
const yearSize = (y) => Math.round((Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 864e5);
const SHAPES = {
  rewind: { total: (x) => isTotal(x) && x >= 5, days: (x, p, y) => listOf(tuple(txt(8), isDaily), 1, yearSize(y))(x) && sum(x.map((d) => d[1])) === p.total, 'first?': tuple(txt(12), txt(LIMIT.quote)), 'end?': tuple(txt(12), txt(LIMIT.quote)) },
  days: { count: (x) => isInt(x) && x >= 1, sub: txt(30), daily: (x, p, y) => listOf(isDaily, yearSize(y), yearSize(y))(x) && x.filter(Boolean).length === p.count, tokens: (x, _, y) => listOf(isNum, yearSize(y), yearSize(y))(x),
    notes: (x, _, y) => listOf((n) => isObj(n) && txt(30)(n.text) && listOf((i) => isInt(i) && i < yearSize(y), 0, yearSize(y))(n.mark), 1, 4)(x) },
  best: { items: listOf(tuple(txt(12), txt(12), txt(20)), 3, 6) },
  tokens: { big: (x) => isStr(x) && /^\d{1,6}(\.\d)?$/.test(x) && +x > 0, unit: txt(8), sub: txt(40) },
  weeks: { tools: listOf(txt(12), 1, 2), weeks: (x, p) => listOf((w) => Array.isArray(w) && w.length === p.tools?.length + 1 && isDay(w[0]) && w.slice(1).every(isNum), 1, 54)(x) && x.some((w) => w[1] || w[2]), peak: (x, p) => isDay(x) && Array.isArray(p.weeks) && p.weeks.some((w) => w?.[0] === x),
    models: (x) => listOf(tuple(txt(32), isStr, isNum, (n) => isNum(n) && n <= 100), 0, 8)(x) && sum(x.map((m) => m[3])) <= 101 /* 四舍五入会多一点 */, 'partial?': txt(12) },
  long: { date: txt(12), count: (x) => isTotal(x) && x > 0, sub: txt(40), days: (x, p) => listOf((n) => isDaily(n) && n > 0, 1, 366)(x) && sum(x) === p.count },
  // 画出来的每一段加起来，不会比写的小时数还多（多给两小时，留给四舍五入）；离开超过一天的采集时就不用
  away: { hours: (x) => isInt(x) && x > 0 && x <= 1e4, sub: txt(50), from: isClock, to: isClock, total: (x) => isNum(x) && x > 0 && x <= 1440, lanes: (x) => isInt(x) && x >= 1 && x <= 12,
    night: (x, p, _, tools) => listOf((n) => tuple(isNum, isNum, isInt, isInt)(n) && n[0] < n[1] && n[1] <= p.total + 1 && n[2] < p.lanes && n[3] < tools.length, 1, 600)(x) && sum(x.map((n) => n[1] - n[0])) <= (p.hours + 2) * 60 },
};
const fields = (k) => Object.keys(SHAPES[k]).map((f) => f.replace('?', ''));
const wrong = (k, page, y, tools) => (isObj(page) ? Object.entries(SHAPES[k]).filter(([f, ok]) => { const v = page[f.replace('?', '')]; return !(v == null ? f.endsWith('?') : ok(v, page, y, tools)); }).map(([f]) => f.replace('?', '')) : ['整页']);

// 哪一页意外出错，只丢那一页，别的照常
const guard = (why, k, f) => { try { f(); } catch (x) { why[k] = `数据不对：${x.message}`; } };

// 采集结果里形状不对的页先拿掉，后面校验和合成都只看干净的
export function clean(data) {
  if (!isObj(data) || !isObj(data.content) || !Number.isInteger(data.year) || !isStr(data.id)) throw other('data.json 不完整，重新执行 scan');
  const c = data.content, y = data.year, out = { tools: (Array.isArray(c.tools) ? c.tools : []).filter(txt(12)).slice(0, 2) }, why = {};
  for (const k of Object.keys(SHAPES)) guard(why, k, () => {
    if (c[k] == null) return;
    const f = wrong(k, c[k], y, out.tools);
    if (f.length) why[k] = k === 'best' && Array.isArray(c.best.items) && c.best.items.length < 3 ? '记录不够' : `数据不对：${f.join('、')}`;
    else out[k] = Object.fromEntries(fields(k).filter((x) => c[k][x] != null).map((x) => [x, c[k][x]]));
  });
  out.from = isDay(c.from) ? c.from : `${y}-01-01`; out.to = [c.to, String(data.cutoff).slice(0, 10)].find(isDay) || `${y}-12-31`;
  const s = isObj(c.summary) ? c.summary : {}, three = tuple(txt(12), txt(12), txt(20)), some = (x, n) => (Array.isArray(x) ? x.filter(three).slice(0, n) : []);
  out.summary = { stats: some(s.stats, 3), best: some(s.best, 4), ...(three(s.instead) ? { instead: s.instead } : {}), cost: txt(40)(s.cost) ? s.cost : '' };
  return { id: data.id, year: y, content: out, why, unread: !!(data.sources?.skipped?.length || data.sources?.torn), few: data.empty === false, warnings: (Array.isArray(data.warnings) ? data.warnings : []).filter(isStr) };
}
export function cleanCand(c) {
  if (!isObj(c)) throw other('candidates.json 不完整，重新执行 scan');
  const list = (x, ok) => (Array.isArray(x) ? x.filter((v) => isObj(v) && isStr(v.id) && ok(v)) : []);
  return {
    id: c.id, longest: isObj(c.longest) ? c.longest : {}, avoid: (Array.isArray(c.avoid) ? c.avoid : []).filter(isStr),
    quotes: list(c.quotes, (q) => isInt(q.n) && txt(12)(q.at) && isDay(q.day) && isStr(q.text)), sessions: list(c.sessions, () => true),
    words: list(c.words, (w) => txt(10)(w.text) && isInt(w.count)).map((w) => ({ ...w, quotes: Array.isArray(w.quotes) ? w.quotes : [] })),
  };
}

// ---------- 校验 story.json：一次把问题列全，每条说清在哪、怎么改 ----------
const KEYS = { id: ['照抄 digest.md 第一行的编号'], say: ['没有就写 []', []], done: ['没有就写 []', []], longEnd: ['没有就写 null', null], life: ['没有就写 null', null], word: ['没有就写 null', null], trust: ['没有就写 null', null], wish: ['写一句「愿……」', TEXT.wish], avoid: ['没有就写 []', []], drop: ['没有就写 []', []], dropSessions: ['没有就写 []', []] };
const DROP = { first: '全年第一句', end: '全年最后一句', longQuote: '最长那场的开头' };
const MARKUP = /[<>`]|\n|\*\*|&[a-z]+;|^\s*#|\]\(/i;
const EMOJI = /\p{Extended_Pictographic}/u;
const LINK = /https?:|www\.|\b[a-z0-9-]+\.(com|cn|net|org|io|dev|app|ai|me)\b|(^|\s)[~.]?\/\w|[a-z]:\\/i;
// 具体的人：小周、张三、王总、Alice；「同事」「客人」这种泛称不算
function person(t, own) {
  // 英文名和产品名长得一样：AI 写的中文句子里见到就算，原话里只看「给 Alice」这种
  const en = t.match(own && /\p{Script=Han}/u.test(t) ? /(?<![A-Za-z])[A-Z][a-z]{2,}(?![A-Za-z])/g : /(?<=[跟和给找问让叫等帮陪约请替诉告知]\s*)[A-Z][a-z]{2,}(?![A-Za-z])/g) || [];
  return calls(t) || en.find((x) => !TOOLS.has(x)) || '';
}
// rules.mjs 的 BANNED 之外，再拦和别人比的、形容得很满的
const HYPE = /击败|超过了?\s*\S{0,6}的人|绝大多数人|顶尖|传奇|奇迹|非凡|不凡|卓越|辉煌|璀璨|震撼|惊人|极致|毅力|汗水|见证了|书写|你就是个?|你一定(会|能)/;
// 十以上的中文数字、几倍、百分之几；「两天」「一场」这种说法放行
const CN_NUM = /百分之[零一二两三四五六七八九十百点几]+|[一二两三四五六七八九十几百千]+倍|[一二两三四五六七八九几][十百千万亿][零一二两三四五六七八九十百千万亿几多]*|十[一二三四五六七八九几多]/g;

// 中间的进展、本人说做好了的那句，还有分出去的几支里的：只要话，不要前面的日期，不然「15 家分馆」会拿 10 月 15 日当证据
const middle = (s) => [isStr(s?.doneSaid) ? s.doneSaid.replace(/^\d\d-\d\d /, '') : '', ...(Array.isArray(s?.steps) ? s.steps.map((x) => x?.[1]) : []), ...(Array.isArray(s?.sides) ? s.sides.flatMap((x) => [x?.title, x?.first, x?.last, x?.end, ...middle(x)]) : [])].filter((x) => isStr(x) && x);
// 会用到的几样东西：哪些原话还能用、脚本自动放的三句还在不在
function context(story, data, cand) {
  const c = data.content, arr = (k) => (Array.isArray(story?.[k]) ? story[k] : []), drop = new Set(arr('drop')), off = new Set(arr('dropSessions'));
  const from = (q) => [q.s, ...(Array.isArray(q.also) ? q.also : [])]; // 同一句可能出现在几场里
  const quotes = new Map(cand.quotes.map((q) => [q.id, q]));
  const total = c.rewind?.total, ends = { first: cand.quotes.find((q) => q.n === 0), end: cand.quotes.find((q) => q.n === total - 1), longQuote: quotes.get(cand.longest.quote) };
  // 要藏的认文字，不认编号：说了不放的三句、去掉的那几场里的话，换一天、换一页、换个编号再出现也不放
  const shy = new Set([...Object.keys(ends).filter((k) => drop.has(k)).flatMap((k) => [c.rewind?.[k]?.[1], ends[k]?.text]), ...cand.quotes.filter((q) => from(q).some((s) => off.has(s))).map((q) => q.text)].filter(isStr).map(core));
  const hidden = (q) => !!q && shy.has(core(q.text));
  // AI 自己写的句子里也不能把这些话带回来。整句在里面，五个字起才算：「好的」「可以用了」谁都会说；只对上一段，要连着八个字：同一件事的两场对话里，「客人扫码就能看」这样六七个字一样很平常
  const offs = cand.sessions.filter((s) => off.has(s.id)), whole = [...shy, ...offs.flatMap((s) => [s, ...(Array.isArray(s.sides) ? s.sides : []).filter((x) => x && typeof x === 'object')]).flatMap((s) => [s.first, s.last, isStr(s.doneSaid) ? middle({ doneSaid: s.doneSaid })[0] : null])].filter(isStr).map(bare).filter((t) => width(t) >= 5), all = [...whole, ...offs.flatMap((s) => [s.title, s.end, ...middle(s)]).filter(isStr).map(bare)];
  const echo = (t) => { const x = bare(t); return whole.find((w) => x.includes(w)) || chunks(x).find((s) => all.some((w) => w.includes(s))); };
  const avoid = [...cand.avoid, ...arr('avoid').filter((w) => isStr(w) && [...w.trim()].length >= 2).map((w) => w.trim())], hit = (t) => avoid.find((w) => hasWord(t, w));
  // 首尾两句不一定在候选里，在不在要去掉的那几场，还要拿对话的第一句、最后一句比一下
  const same = (a, b) => isStr(a) && b.startsWith(a.replace(/…$/, '')), gone = (k, text) => hidden(ends[k]) || hidden({ text }) || cand.sessions.some((s) => off.has(s.id) && same(k === 'end' ? s.last : s.first, text));
  const lost = c.rewind ? ['first', 'end'].filter((k) => !c.rewind[k] || drop.has(k) || gone(k, c.rewind[k][1])) : [];
  const long = c.long && !off.has(cand.longest.session), start = long ? ends.longQuote : null, top = start && !gone('longQuote', start.text) ? start : null;
  return { c, arr, drop, off, quotes, from, hidden, echo, hit, lost, reel: !!c.rewind && !lost.includes('first'), long: !!long, top, middle: (q) => q.n > 0 && q.n < total - 1 };
}

// 返回 [{ text 给 AI 看的话, fix 用 --final 时怎么丢掉这一处 }]；没有 fix 的只是不够好，照样能放
export function validate(story, data, cand) {
  if (!isObj(story)) return [{ text: 'story.json 要写成一个对象 { … }' }];
  const e = [], bad = (at, say, fix) => e.push({ text: `${at}：${say}`, fix });
  const nil = (k) => (s) => { s[k] = null; }, cut = (k, v) => (s) => { s[k] = s[k].filter((x) => x !== v); }, reset = (k) => (s) => { s[k] = structuredClone(KEYS[k][1]); };
  // 说「哪些不能上屏」的三项少了、名字写错了、写坏了，都猜不出本来要藏什么：--final 时不能当成没有要藏的，所以标 hide
  const hide = (at, say) => e.push({ text: `${at}：${say}`, hide: true }), HIDE = ['avoid', 'drop', 'dropSessions'];
  for (const [k, [how]] of Object.entries(KEYS)) if (!(k in story)) (HIDE.includes(k) ? hide : bad)(k, `少了这个字段，${how}`, k === 'id' ? undefined : reset(k));
  for (const k of Object.keys(story)) if (!Object.hasOwn(KEYS, k)) { if (/drop|avoid|hid/i.test(k)) hide(k, `没有这个字段，要藏的只能写进 ${HIDE.join('、')}`); else bad(k, '没有这个字段，删掉', (s) => { delete s[k]; }); }
  // 编号对不上说明整份是照旧材料填的，别的问题逐条列出来也没用
  if (isStr(story.id) && story.id.trim() !== data.id) return [{ text: `id：编号对不上，写的是 ${story.id}，这次的材料是 ${data.id}。材料已经更新，重新读 digest.md，整份重填`, stale: true }];
  if ('id' in story && !isStr(story.id)) bad('id', `应该是 ${data.id}`);

  for (const k of ['say', 'done', 'avoid', 'drop', 'dropSessions']) if (k in story && !Array.isArray(story[k])) (k === 'say' || k === 'done' ? bad : hide)(k, '要写成列表，没有就写 []', reset(k));
  const X = context(story, data, cand), { c, arr, quotes, hidden, echo, hit } = X, y = data.year;
  const sessions = new Map(cand.sessions.map((s) => [s.id, s])), words = new Map(cand.words.map((w) => [w.id, w]));
  arr('avoid').forEach((w, i) => { if (!isStr(w) || [...w.trim()].length < 2) hide(`avoid[${i}]`, `${JSON.stringify(w)} 太短，会误伤别的句子，写至少两个字`); });
  for (const x of X.drop) if (!isStr(x) || !Object.hasOwn(DROP, x)) hide('drop', `不认识 ${JSON.stringify(x)}，只能写 ${Object.entries(DROP).map(([k, v]) => `${k}（${v}）`).join('、')}`);
  for (const x of X.off) if (!sessions.has(x) && !cand.quotes.some((q) => X.from(q).includes(x))) hide('dropSessions', `没有 ${JSON.stringify(x)} 这个编号，只能写 digest.md 里的 s 编号`);

  // 会上屏的字都过这一关：脚本自动放的、AI 选的、AI 自己写的（own）。原话里连「朋友」「他」也不放，AI 写的可以有泛称
  const issues = (t, own) => {
    const s = SENSITIVE.exec(t) || (own && HOME_JOB.exec(t)), m = MONEY.exec(t), w = hit(t), p = person(t, own) || (!own && OTHERS.exec(t)?.[0]);
    return [s && `涉及私事（「${s[0]}」）`, m && `有钱数（「${m[0]}」）`, w && `有要避开的「${w}」`, (mask(t) !== t || LINK.test(t)) && '有密钥、手机号、邮箱、网址或路径', p && `像是提到了别人（「${p}」）`].filter(Boolean);
  };
  const safe = (t, at, how, fix, own) => { for (const x of issues(t, own)) bad(at, `${x}，${how}`, fix); };
  const quote = (id, at, max, how, fix) => {
    const q = quotes.get(id);
    if (!q) { bad(at, `没有 ${JSON.stringify(id)} 这个编号。只能写 digest.md 里的 q 编号，不能自己写句子；${how}`, fix); return null; }
    const s = X.from(q).find((x) => X.off.has(x)); if (hidden(q)) bad(at, `${id} ${s ? `是 ${s} 那场的，你在 dropSessions 里去掉了` : '就是你在 drop 里去掉的那句'}，换一句；${how}`, fix);
    if (width(q.text) > max) bad(at, `${id} 有 ${width(q.text)} 个字，这里最多 ${max} 个，换一句短的`, fix);
    safe(q.text, `${at} 的 ${id}`, `换一句；${how}`, fix);
    return q;
  };
  const write = (t, at, max, proof, fix, start) => { // AI 自己写的句子
    if (!isStr(t)) { bad(at, '是空的，写一句话', fix); return; }
    if (width(t) > max) bad(at, `有 ${width(t)} 个字，最多 ${max} 个，删短（英文和数字两个算一个字）`, fix);
    if (start && !t.startsWith(start)) bad(at, `要用「${start}」开头`, fix);
    if (MARKUP.test(t)) bad(at, '有 HTML、Markdown 或换行，只写一行纯文字', fix);
    if (EMOJI.test(t)) bad(at, '有表情符号，去掉', fix);
    const h = BANNED.find((x) => t.includes(x)) || HYPE.exec(t)?.[0]; if (h) bad(at, `「${h}」是空话，换成具体发生的事`, fix);
    const kin = KIN.find((k) => t.includes(k)); if (kin) bad(at, `提到了家人（「${kin}」），换个说法`, fix);
    safe(t, at, '换个说法', fix, true);
    const back = echo(t); if (back) bad(at, `把说了不放的话又写进来了（「${back}」），换一件事写，或换个说法`, fix);
    const flat = (x) => x.normalize('NFKC').replace(/(?<=\d),(?=\d{3})/g, ''), known = flat(proof);
    const nums = [...(flat(t).match(/\d+(\.\d+)?/g) || []).filter((n) => !new RegExp(`(?<![\\d.])${n.replace('.', '\\.')}(?!\\.?\\d)`).test(known)), ...(t.match(CN_NUM) || []).filter((n) => !known.includes(n))];
    if (nums.length) bad(at, `「${[...new Set(nums)].join('」「')}」在证据里找不到，去掉这个数，或照对话里原样写`, fix);
    if (/\d[,，]\d{3}(?!\d)/.test(t)) bad(at, '数字不加逗号', fix);
  };
  const said = (s) => [s?.title, s?.first, s?.last, s?.end, ...middle(s), ...(s ? cand.quotes.filter((q) => X.from(q).includes(s.id) && !hidden(q)).map((q) => q.text) : [])].filter(isStr).join('\n'); // 材料里会截短，同一场里选进来的原话是完整的
  const only = (o, keys, at, fix, less = {}) => {
    if (!isObj(o)) { bad(at, `要写成 { ${keys.join(', ')} }`, fix); return false; }
    for (const k of keys) if (!(k in o)) bad(`${at}.${k}`, '少了这个字段', less[k] || fix);
    for (const k of Object.keys(o)) if (!keys.includes(k)) bad(`${at}.${k}`, '没有这个字段，删掉', () => { delete o[k]; });
    return true;
  };

  // 脚本自动放上去的三句不合格，让 AI 写进 drop，不偷偷换
  const auto = X.reel ? ['first', 'end'].filter((k) => !X.lost.includes(k)).map((k) => [k, c.rewind[k][1]]) : []; if (X.top) auto.push(['longQuote', X.top.text]);
  for (const [k, t] of auto) { const x = issues(t); if (x.length) bad('drop', `${DROP[k]}里${x.join('、')}，在 drop 里加上 "${k}"`, (s) => { s.drop.push(k); }); }

  // 倒带
  const say = arr('say'), missing = say.filter((x) => !quotes.has(x)), twice = say.filter((x, i) => say.indexOf(x) !== i);
  if (missing.length) bad('say', `没有这些编号：${missing.map((x) => JSON.stringify(x)).join('、')}。只能写 digest.md 里的 q 编号，删掉或换掉`, (s) => { s.say = s.say.filter((x) => quotes.has(x)); });
  if (twice.length) bad('say', `${[...new Set(twice)].map(String).join('、')} 写了不止一次，各留一个`, (s) => { s.say = [...new Set(s.say)]; });
  for (const id of new Set(say)) if (quotes.has(id) && !hidden(quotes.get(id))) safe(quotes.get(id).text, `say 的 ${id}`, '删掉或换一句', cut('say', id));
  if (say.length > 75) bad('say', `有 ${say.length} 条，最多 75 条`, (s) => { s.say = s.say.slice(0, 75); });
  if (X.reel) {
    const usable = cand.quotes.filter((q) => X.middle(q) && !hidden(q) && !issues(q.text).length), got = usable.filter((q) => say.includes(q.id));
    // 材料少的人凑不够 12 条；也给 AI 留一半的余地，不逼它把不合适的放上去
    const min = Math.min(12, Math.ceil(usable.length / 2));
    if (got.length < min) bad('say', `只有 ${got.length} 条，至少选 ${min} 条（全年第一句和最后一句不算，已经自动放了）`);
    const by = {}; for (const q of usable) (by[q.day.slice(0, 7)] ||= []).push(q.id);
    const none = Object.entries(by).filter(([m, ids]) => ids.length >= 5 && !got.some((q) => q.day.startsWith(m)));
    if (none.length) bad('say', `${none.map(([m, ids]) => `${+m.slice(5)} 月（有 ${ids.length} 条可选，如 ${ids.slice(0, 3).join('、')}）`).join('，')}一条都没选，每个月至少放一条`);
  }

  // 做成的事
  arr('done').forEach((d, i) => {
    const at = `done[${i}]`, fix = cut('done', d); if (!only(d, ['title', 'detail', 'evidence'], at, fix)) return;
    const ids = Array.isArray(d.evidence) ? d.evidence : [], none = ids.filter((x) => !sessions.has(x)), off = ids.filter((x) => X.off.has(x));
    if ('evidence' in d && !ids.length) bad(`${at}.evidence`, '是空的，写上证明它做成了的对话编号，例如 ["s12"]；没有证据就删掉这件', fix);
    if (none.length) bad(`${at}.evidence`, `没有这些编号：${none.map((x) => JSON.stringify(x)).join('、')}。只能写 digest.md 里的 s 编号`, fix);
    if (off.length) bad(`${at}.evidence`, `${off.join('、')} 你在 dropSessions 里去掉了，这件事不能写`, fix);
    const proof = ids.map((x) => said(sessions.get(x))).join('\n');
    if ('title' in d) write(d.title, `${at}.title`, LIMIT.title, proof, fix);
    if ('detail' in d) write(d.detail, `${at}.detail`, LIMIT.detail, proof, fix);
  });
  if (arr('done').length > 3) bad('done', `有 ${story.done.length} 件，最多 3 件，留最重要的`, (s) => { s.done = s.done.slice(0, 3); }); // 放在最后：--final 先丢坏的，剩下的才截到 3 件

  if ('longEnd' in story && story.longEnd !== null) {
    if (!X.long) bad('longEnd', '这次没有「聊得最多的一场对话」这一页，写 null', nil('longEnd'));
    else if (!X.top && isStr(story.longEnd) && /^后来[，,\s]*(?:它|[这那](?=[成变就是真已上]))/.test(story.longEnd)) bad('longEnd', '那场的第一句不上屏，单说「它」没人知道是什么，直接写出是什么东西', nil('longEnd'));
    else write(story.longEnd, 'longEnd', LIMIT.longEnd, said(sessions.get(cand.longest.session)), nil('longEnd'), '后来');
  }
  // 默认那句是固定的话，不查：要避开的词碰巧在里面时，换成它还是不合格，--final 会把整份都丢掉
  if ('wish' in story && story.wish !== TEXT.wish) write(story.wish, 'wish', LIMIT.wish, `${y} ${y + 1}`, reset('wish'), '愿');

  // 每句原话除了倒带，只能出现在一页
  const used = new Map(X.top ? [[X.top.id, '「聊得最多的一场对话」的开头']] : []);
  const once = (q, at, fix) => { if (!q) return; if (used.has(q.id)) bad(at, `${q.id} 已经用在 ${used.get(q.id)}，换一句`, fix); else used.set(q.id, at); };
  if ('life' in story && story.life !== null) once(quote(story.life, 'life', LIMIT.life, '没有合适的就写 null', nil('life')), 'life', nil('life'));
  if ('trust' in story && story.trust !== null && only(story.trust, ['first', 'then'], 'trust', nil('trust'))) {
    const [a, b] = ['first', 'then'].map((k) => { if (!(k in story.trust)) return null; const q = quote(story.trust[k], `trust.${k}`, LIMIT.trust, '没有合适的一对就把 trust 写成 null', nil('trust')); once(q, `trust.${k}`, nil('trust')); return q; });
    if (a && b && gapDays(a.day, b.day) < 30) bad('trust', `first（${a.day}）要比 then（${b.day}）早至少 30 天，换一对，或把 trust 写成 null`, nil('trust'));
  }
  if ('word' in story && story.word !== null && only(story.word, ['id', 'quotes'], 'word', nil('word'), { quotes: (s) => { if (s.word) s.word.quotes = []; } })) { // 没写例句就当没有，词还能放
    const w = words.get(story.word.id), list = Array.isArray(story.word.quotes), ids = list ? story.word.quotes : [], setQ = (f) => (s) => { if (s.word) s.word.quotes = f(s.word.quotes); };
    if ('id' in story.word && !w) bad('word.id', `没有 ${JSON.stringify(story.word.id)} 这个编号，只能写 digest.md 里的 w 编号；没有合适的就把 word 写成 null`, nil('word'));
    if (w && Array.isArray(w.sessions) && w.sessions.length && w.sessions.every((x) => X.off.has(x))) bad('word.id', `${w.id} 只在你 dropSessions 去掉的对话里出现过，换一个词，或把 word 写成 null`, nil('word'));
    if (w && hidden(w)) bad('word.id', `「${w.text}」这句话你已经去掉了，换一个词，或把 word 写成 null`, nil('word'));
    if (w) safe(w.text, `word 的 ${w.id}`, '换一个词，或把 word 写成 null', nil('word'));
    if ('quotes' in story.word && !list) bad('word.quotes', '要写成列表，没有就写 []', setQ(() => []));
    ids.forEach((id, i) => {
      const at = `word.quotes[${i}]`, fix = setQ((x) => x.filter((v) => v !== id)); if (hidden(quotes.get(id))) return; // 整场不用的，合成时自动去掉
      if (ids.indexOf(id) !== i) { bad(at, `${id} 写了不止一次，留一个`, setQ((x) => [...new Set(x)])); return; }
      const q = quote(id, at, LIMIT.word, '没有就写 []', fix); once(q, at, fix);
      if (q && w && !w.quotes.includes(id) && !hasWord(q.text.toLowerCase(), w.text.toLowerCase())) bad(at, `${id} 里没有「${w.text}」，从这个词自己列出的编号里选`, fix);
    });
    if (ids.length > 3) bad('word.quotes', `有 ${ids.length} 条，最多 3 条`, setQ((x) => x.slice(0, 3)));
  }
  return e;
}

// --final 用：不合格的那几项丢掉，其余照放。整份对不上、或者分不清要藏什么，就返回 null，当成只要数字
export function repair(story, data, cand) {
  if (!isObj(story)) return { story: null, lost: ['story.json 要写成一个对象 { … }'] };
  if (!isStr(story.id)) return { story: null, lost: ['没写 id，不知道是不是照这次的材料填的'] }; // 照旧材料填的编号，指的是另一句话
  const s = structuredClone(story), lost = [];
  for (let i = 0; i < 8; i++) { // 丢掉一处可能露出另一处，多跑几遍
    const list = validate(s, data, cand); if (list.some((p) => p.stale)) return { story: null, lost: list.map((p) => p.text) };
    const h = list.filter((p) => p.hide); if (h.length) return { story: null, lost: [...h.map((p) => p.text), '分不清哪些原话不能放，所以一句都没放'] };
    const todo = list.filter((p) => p.fix); if (!todo.length) return { story: s, lost };
    for (const p of todo) { p.fix(s); lost.push(p.text); }
  }
  return { story: null, lost };
}

// ---------- 合成 content.js ----------
export function compose(data, cand, story) { // story 为 null 就是只要数字：没有原话，也没有 AI 写的句子
  const y = data.year, X = context(story, data, cand || cleanCand({})), { c, quotes, hidden } = X, P = {}, why = { ...data.why };
  const page = (k, make) => guard(why, k, () => { const p = make(); if (p) P[k] = p; });
  P.cover = TEXT.cover(y);
  page('rewind', () => {
    if (!story || !c.rewind) return null;
    // 第一句不能放，这一页就没有落点，整页不要。最后一句不能放（常常是昨天的私事），就从选好的里面最晚那句往回倒，序号照实写
    const say = [...new Set(story.say)].map((id) => quotes.get(id)).filter((q) => X.middle(q) && !hidden(q)).sort((a, b) => a.n - b.n).map((q) => [q.n, q.text]);
    const late = X.lost.includes('end') ? quotes.get([...new Set(story.say)].filter((id) => say.some(([n]) => n === quotes.get(id)?.n)).sort((a, b) => quotes.get(b).n - quotes.get(a).n)[0]) : null;
    if (late) say.pop();
    if (X.lost.includes('first')) why.rewind = `${DROP.first}不适合上屏`;
    else if (!say.length) why.rewind = '没有能放的原话';
    else return { ...c.rewind, ...(late ? { total: late.n + 1, end: [late.at, late.text] } : {}), ...TEXT.rewind(c.rewind.total), say };
    return null;
  });
  page('days', () => c.days && { ...c.days, ...TEXT.days(c.days.count) });
  page('best', () => c.best && { ...c.best, ...TEXT.best });
  page('tokens', () => c.tokens && { ...c.tokens, ...TEXT.tokens });
  page('weeks', () => c.weeks && { ...c.weeks, ...TEXT.weeks });
  page('done', () => story?.done.length && { ...TEXT.done, items: story.done.map((d) => [d.title, d.detail]) });
  if (c.long && !X.long) why.long = '涉及私事';
  page('long', () => X.long && { ...c.long, ...TEXT.long, ...(story && X.top ? { quote: X.top.text } : {}), ...(story?.longEnd ? { end: story.longEnd } : {}) });
  page('life', () => { const q = story?.life && quotes.get(story.life); return q && { date: q.day, quote: q.text, ...TEXT.life }; });
  page('word', () => { const w = story?.word && cand.words.find((x) => x.id === story.word.id); return w && { text: w.text, count: w.count, ...TEXT.word(w.count), quotes: story.word.quotes.map((id) => quotes.get(id)).filter((q) => !hidden(q)).sort((a, b) => a.n - b.n).map((q) => [cnDay(q.day), q.text]) }; });
  page('trust', () => { if (!story?.trust) return null; const [a, b] = [story.trust.first, story.trust.then].map((id) => quotes.get(id)); return { first: [a.at, a.text], then: [b.at, b.text], ...TEXT.trust(gapDays(a.day, b.day)) }; });
  page('away', () => c.away && { ...c.away, ...TEXT.away(c.away.hours) });
  P.ending = { ...TEXT.ending(y), ...(Object.keys(P).length === 1 ? { line: TEXT.nothing(y, data.unread || Object.values(why).some((w) => w.startsWith('数据不对')), data.few) } : {}) };

  const order = ORDER.filter((k) => P[k]);
  for (const k of ORDER) if (!P[k]) why[k] ||= !['rewind', 'done', 'life', 'word', 'trust'].includes(k) || (story && k === 'rewind') ? '记录不够' : story ? '没有选到合适的' : '没有用原话';
  const content = { from: c.from, to: c.to, tools: c.tools, order, ...Object.fromEntries(order.map((k) => [k, P[k]])),
    summary: { ...c.summary, ...TEXT.summary(y), word: P.word ? [P.word.text, TEXT.wordNote(P.word.count)] : null, done: (P.done?.items || []).map((d) => d[0]), wish: story?.wish || TEXT.wish } };
  return { content, why };
}

// 半个表情、控制字符会让页面的「保存图片」报错
const tidy = (s) => s.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
export const toJS = (content) => `window.CONTENT=${JSON.stringify(content, (_, v) => (typeof v === 'string' ? tidy(v) : v)).replace(/[\u2028\u2029]/g, ' ')};\n`;

// ---------- 放进输出目录 ----------
function walk(dir, rel = '') { // 所有文件的相对路径，空文件夹也算一项
  const out = [];
  for (const x of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${x.name}` : x.name, sub = x.isDirectory() ? walk(dir, r) : [];
    out.push(...(sub.length ? sub : [r]));
  }
  return out;
}
const inside = (a, b) => { const r = path.relative(b, a); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

// 真实路径。目录还没建时从上一级找起，不然同一个目录第一次和第二次打印出来的地址不一样
function real(p) {
  try { return fs.realpathSync(p); } catch (x) { const up = path.dirname(p); if (x.code !== 'ENOENT' || up === p) throw x; return path.join(real(up), path.basename(p)); }
}

// 先看清输出目录能不能动。返回真实路径和上次由我们写的文件
function inspect(out, assets) {
  let dir = path.resolve(out), st;
  try { dir = real(dir); st = fs.statSync(dir, { throwIfNoEntry: false }); } catch (x) { throw other(`看不了输出目录 ${dir}：${x.message}`); }
  const from = real(assets);
  if (inside(dir, from) || inside(from, dir)) throw other(`输出目录不能放在技能自己的文件夹里：${dir}`);
  if (!st) return { dir, mine: null };
  if (!st.isDirectory()) throw other(`${dir} 是一个文件，不是文件夹`);
  let mine = null;
  try { const m = JSON.parse(fs.readFileSync(path.join(dir, MARK), 'utf8')); if (Array.isArray(m.files)) mine = new Set(m.files); } catch { /* 没有记号，当成别人的文件夹 */ }
  if (!mine && fs.readdirSync(dir).some((n) => !JUNK.test(n))) throw other(`${dir} 里有别的东西，不往里写`);
  return { dir, mine: mine || new Set() };
}

// 新的一整份换上去；用户自己放在里面的文件搬到新目录，搬不走的连旧目录一起留着
function swap(fresh, dir, mine) {
  if (!mine) { fs.renameSync(fresh, dir); return ''; }
  const old = `${fresh}-old`;
  fs.renameSync(dir, old);
  try { fs.renameSync(fresh, dir); } catch (x) { try { fs.renameSync(old, dir); } catch { throw new Error(`${x.message}；原来的网页现在在 ${old}`); } throw x; }
  let left = 0;
  try {
    for (const f of walk(old)) if (!mine.has(f)) {
      const to = path.join(dir, f);
      if (fs.existsSync(to)) { left++; continue; }
      fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(path.join(old, f), to);
    }
  } catch { left++; }
  if (left) return `旧文件夹里有不是网页自带的文件没能搬过来，留在 ${old}`;
  try { fs.rmSync(old, { recursive: true, force: true }); } catch { return `上一次的网页没删干净，可以手动删掉 ${old}`; }
  return '';
}

function install(js, out, assets) {
  const { dir, mine } = inspect(out, assets), parent = path.dirname(dir);
  let fresh = '';
  try {
    fs.mkdirSync(parent, { recursive: true });
    fresh = fs.mkdtempSync(path.join(parent, `.${path.basename(dir)}-`)); // 和输出目录放在一起，才能一步换上去
    fs.cpSync(assets, fresh, { recursive: true, dereference: true, filter: (f) => f === assets || !path.basename(f).startsWith('.') });
    fs.writeFileSync(path.join(fresh, 'content.js'), js); // 模板目录里万一留着调试用的 content.js，这里会盖掉
    fs.writeFileSync(path.join(fresh, '.gitignore'), '*\n'); // 可能落在某个代码仓库里，里面有原话，别被提交进去
    fs.writeFileSync(path.join(fresh, MARK), JSON.stringify({ files: [...walk(fresh), MARK] }));
    fs.chmodSync(fresh, 0o700);
    return { dir, note: swap(fresh, dir, mine) };
  } catch (x) {
    throw other(`写不进 ${dir}：${x.message}`);
  } finally { if (fresh) fs.rmSync(fresh, { recursive: true, force: true }); }
}

// 默认位置写不了（沙盒、权限、里面是别人的东西）就换下一个，用了哪个说清楚
function place(js, outs, assets) {
  const lack = NEED.filter((n) => !fs.existsSync(path.join(assets, n))), errors = [];
  if (lack.length) throw other(`技能里少了页面文件：${lack.join('、')}。重新安装一次这个技能`);
  for (const o of outs) {
    try { const { dir, note } = install(js, typeof o === 'function' ? o() : o, assets); return { dir, notes: [errors.length ? `${errors.join('；')}。网页改放到 ${dir}` : '', note] }; } catch (x) { errors.push(x.message); }
  }
  throw other(`找不到能写的文件夹：${errors.join('；')}。请允许写其中一个，或用 --out 指定`);
}

// ---------- 打开 ----------
// macOS 上 .html 常被改成用编辑器打开，所以先问系统默认浏览器是哪个
function macBrowser() {
  try { return execFileSync('osascript', ['-l', 'JavaScript', '-e', 'ObjC.import("AppKit"); $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("https://example.com")).path.js'], { timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim(); } catch { return ''; }
}
export function openers(file, platform = process.platform, browser = platform === 'darwin' ? macBrowser() : '') {
  if (platform === 'darwin') return [...(browser ? [['open', ['-a', browser, file]]] : []), ['open', [file]]];
  if (platform === 'win32') return [['rundll32.exe', ['url.dll,FileProtocolHandler', file]]]; // 不经过 cmd，路径里有空格、& 也没事
  return [['xdg-open', [file]], ['gio', ['open', file]], ['wslview', [file]]];
}
const launch = ([cmd, args]) => new Promise((done) => {
  const p = spawn(cmd, args, { stdio: 'ignore', detached: true }), t = setTimeout(() => done(true), 6000); // 有的浏览器在前台跑，不退出就是已经打开
  const end = (ok) => { clearTimeout(t); done(ok); };
  p.on('error', () => end(false)); p.on('exit', (code) => end(code === 0)); p.unref();
});
async function openPage(file) { if (globalThis.YEAR) return globalThis.YEAR.open(file); for (const x of openers(file)) if (await launch(x)) return true; return false; }

// ---------- 入口 ----------
function read(file) { // 分得清「没有」和「坏了」
  let t; try { t = fs.readFileSync(file, 'utf8'); } catch (x) { return { gone: x.code === 'ENOENT', error: x.message }; }
  try { return { value: JSON.parse(t.replace(/^\ufeff/, '')) }; } catch (x) { return { error: x.message }; }
}
export async function build({ work, outs, plain = false, final = false, open = true, assets = ASSETS, log = console.log }) {
  const at = (n) => path.join(work, n), again = '，重新执行 scan';
  const d = read(at('data.json')); if (!('value' in d)) throw other(d.gone ? `${work} 里还没有材料，先执行 scan` : `${at('data.json')} 读不了（${d.error}）${again}`);
  const data = clean(d.value), k = read(at('candidates.json')), lost = [];
  if (!('value' in k) && !plain) throw other(`${at('candidates.json')} ${k.gone ? '不在了' : `读不了（${k.error}）`}${again}`);
  if ('value' in k && (k.value?.id !== data.id || idOf(d.value.content, k.value) !== data.id)) throw other(`data.json 和 candidates.json 对不上，可能是没写完或被改过${again}`);
  const cand = 'value' in k ? cleanCand(k.value) : null;

  let story = null;
  if (!plain && Object.keys(SHAPES).some((p) => data.content[p])) { // 一条记录都没有时，没有什么可写的
    const s = read(at('story.json')), gone = s.gone ? `还没有 ${at('story.json')}，先读 digest.md，把它写出来` : `${at('story.json')} 不是合格的 JSON：${s.error}。检查引号、逗号，不要带 \`\`\` 和注释`;
    if (!final) {
      if (!('value' in s)) throw new BuildError('story', gone);
      story = s.value; const list = validate(story, data, cand); if (list.length) throw new BuildError('story', `story.json 有 ${list.length} 处要改`, list.map((p) => p.text));
    } else if (!('value' in s)) lost.push(gone);
    else { const r = repair(s.value, data, cand); story = r.story; lost.push(...r.lost); }
  }
  const { content, why } = compose(data, cand, story), { dir, notes } = place(toJS(content), outs, assets), file = path.join(dir, PAGE);
  log(`网页做好了，一共 ${content.order.length} 页：${content.order.map((p) => NAME[p]).join('、')}`);
  if (content.ending.line) log(`提醒：${content.ending.line.split('，')[0]}，只有开头和结尾`);
  const none = content.ending.line ? [] : ORDER.filter((p) => !content[p]); if (none.length) log(`没有这几页：${none.map((p) => `${NAME[p]}（${why[p]}）`).join('、')}`);
  if (lost.length) log(`${story ? 'story.json 里不合格的已经丢掉' : 'story.json 没法用，这一份只有数字'}：\n${lost.map((l) => `- ${l}`).join('\n')}`);
  const broken = Object.entries(why).filter(([, w]) => w.startsWith('数据不对')).map(([p]) => NAME[p]);
  for (const w of [...data.warnings, broken.length ? `${broken.join('、')}的数据不对，没有放` : '', ...notes].filter(Boolean)) log(`提醒：${w}`);
  if (open) log(await openPage(file) ? '已经用浏览器打开' : '没能自动打开浏览器，请双击打开下面这个文件');
  log(file);
  return { file, content };
}
