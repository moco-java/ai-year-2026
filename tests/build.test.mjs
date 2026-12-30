// 生成这一步的测试。人物、句子、数字全是编的；不碰真实记录，不开浏览器。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validate, repair, clean, cleanCand, compose, toJS, width, openers, ORDER } from '../skill/scripts/build.mjs';
import { idOf } from '../skill/scripts/rules.mjs';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skill', 'scripts');
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), '2026-build-test-')));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

// ---------- 一位虚构的花店老板 ----------
const YEAR = 2026, DAYS = 365;
const LINES = ['先别改，先告诉我为什么', '这个颜色再暖一点', '跑通了！我先去吃碗面', '能不能一页打印完', '再短一点，像人说话', '你确定吗？再算一遍', '这张价签看不清', '就用这一版'];
const seal = (m) => { m.data.id = m.cand.id = idOf(m.data.content, m.cand); return m; }; // 和采集时一样，编号按内容算
const came = (n) => Array.from({ length: DAYS }, (_, i) => +(i >= 60 && i < 60 + n)); // 从 3 月 2 日起连着来 n 天
const cn = (d) => `${+d.slice(5, 7)} 月 ${+d.slice(8)} 日`;

function make({ tools = ['Claude', 'Codex'], total = 400, months = [3, 4, 5, 6, 7, 8, 9, 10], long = true, weeks = true, away = true, tokens = true, best = 6 } = {}) {
  const quotes = [];
  let n = 1;
  for (const m of months) for (let k = 0; k < 6; k++) {
    const day = `${YEAR}-${String(m).padStart(2, '0')}-${String(2 + k * 4).padStart(2, '0')}`;
    quotes.push({ id: `q${quotes.length + 1}`, s: quotes.length === 13 ? 's2' : m === 4 ? 's1' : `x${m}`, n: (n += 5), at: `${cn(day)} 10:0${k}`, day, text: `${LINES[(m + k) % LINES.length]}${m === 3 ? '' : `，${m} 月版`}` }); // 采集时同样的话只留一句，这里也不重样
  }
  const from = '2026-03-02', to = '2026-10-28', two = tools.length === 2;
  const content = {
    from, to, tools,
    days: { count: 90, sub: `一共说了 ${total} 句话。`, daily: came(90), tokens: Array(DAYS).fill(5), notes: [{ text: '从 3 月 2 日算起，一共 241 天。', mark: [] }] },
    summary: { stats: [['90', '天', '和 AI 聊过'], [`${total}`, '句', '说过的话']], best: [['最热闹的一天', '5 月 6 日', '31 句']], cost: '' },
  };
  if (total >= 5) content.rewind = { total, days: [[cn(from), total]], first: ['3 月 2 日 09:12', '帮我写一张开业海报'], end: ['10 月 28 日 21:30', '就这样，收工'] };
  if (best) content.best = { items: Array.from({ length: best }, (_, i) => [`第 ${i + 1} 项`, '5 月 6 日', '31 句']) };
  if (tokens) content.tokens = { big: '9.6', unit: '亿 token', sub: '按官方接口价折算，约 2830 元（非实付）' };
  if (weeks) content.weeks = { tools, weeks: [['2026-03-02', ...(two ? [5, 6] : [11])], ['2026-03-09', ...(two ? [1, 2] : [3])]], peak: '2026-03-02', models: [['Claude Opus 5.5', 'claude', 14, 100]], partial: '这周还没过完' };
  if (long) content.long = { date: '5 月 6 日 20:11', count: 45, sub: '从 5 月 6 日到 5 月 7 日，聊了 2 天。', days: [19, 26] };
  if (away) content.away = { hours: 9, sub: '你离开了 8 个小时。', from: '23:10', to: '07:20', total: 490, lanes: 2, night: [[0, 30.5, 0, 0], [12, 80, 1, two ? 1 : 0]] };
  return seal({
    data: { year: YEAR, cutoff: '2026-10-28 21:30', content, sources: {}, warnings: [] },
    cand: {
      quotes,
      sessions: [
        { id: 's1', tool: 'claude', from: '2026-04-02', to: '2026-04-09', n: 30, title: '花束报价单', first: '每次报价要算半天', last: '这下 3 分钟就好了', end: '报价单已经能用，客人扫码就能看' },
        { id: 's2', tool: 'claude', from: '2026-05-06', to: '2026-05-07', n: 45, title: '节日备货表', first: '节日要备多少花', last: '就按这个订', end: '备货表做好了，一共 12 种花', longest: true },
      ],
      words: [{ id: 'w1', text: '再短一点', count: 31, quotes: quotes.filter((q) => q.text.includes('再短一点')).map((q) => q.id) }],
      longest: { session: 's2', quote: 'q14' }, avoid: ['阿梅'],
    },
  });
}
function storyFor({ data, cand }) {
  const has = cand.quotes.length > 20, w = cand.words[0].quotes;
  return {
    id: data.id, say: cand.quotes.filter((_, i) => i % 3 === 0).map((q) => q.id),
    done: [{ title: '报价不用再算半天', detail: '客人扫码就能看，3 分钟出一张', evidence: ['s1'] }],
    longEnd: '后来，每个节日都照它备货。', life: has ? 'q3' : null, word: has ? { id: 'w1', quotes: w.slice(0, 2) } : null,
    trust: has ? { first: 'q1', then: 'q44' } : null, wish: '愿新的一年，花开得比订单还快', avoid: [], drop: [], dropSessions: [],
  };
}
const clone = (x) => structuredClone(x);
const base = make(), good = storyFor(base), ID = base.data.id;
const none = { say: [], done: [], longEnd: null, life: null, word: null, trust: null, wish: '愿新的一年，花开得更久', avoid: [], drop: [], dropSessions: [] };
const apply = (change, m = base) => { const s = clone(good), k = clone(m); change?.(s, k); return [s, clean(k.data), cleanCand(k.cand)]; };
const check = (change, m) => validate(...apply(change, m)).map((p) => p.text);
const errors = (s, m) => validate(s, clean(m.data), cleanCand(m.cand)).map((p) => p.text);
const mix = (m, s) => compose(clean(m.data), cleanCand(m.cand), s);

test('照约定写的 story.json 一条问题都没有', () => assert.deepEqual(check(), []));

// ---------- 每条校验：一条该拦的，一条该放行的 ----------
// [名字, 该拦的写法, 报错里要有的字, 该放行的写法]
const RULES = [
  ['少字段', (s) => { delete s.life; }, /^life：少了这个字段，没有就写 null/, (s) => { s.life = null; }],
  ['多字段', (s) => { s.html = ''; }, /^html：没有这个字段，删掉/, null],
  ['要藏的写进了别的字段', (s) => { delete s.drop; s.drops = ['first']; }, /^drops：没有这个字段，要藏的只能写进 avoid、drop、dropSessions/, (s) => { s.drop = ['first']; }],
  ['编号是旧材料的', (s) => { s.id = 'old'; }, /^id：编号对不上.*重新读 digest\.md/, null],
  ['id 空着', (s) => { s.id = ''; }, new RegExp(`^id：应该是 ${ID}`), (s) => { s.id = ` ${ID} `; }],
  ['列表写成了别的', (s) => { s.say = 'q3'; }, /^say：要写成列表/, null],
  ['drop 写了不认识的', (s) => { s.drop = ['cover']; }, /^drop：不认识 "cover"/, (s) => { s.drop = ['first', 'end', 'longQuote']; }],
  ['drop 写了不是文字的', (s) => { s.drop = [['first']]; }, /^drop：不认识 \["first"\]/, null],
  ['drop 写了怪对象', (s) => { s.drop = [{ toString: 'first' }]; }, /^drop：不认识 \{"toString":"first"\}/, null],
  ['避开的词太短，不是文字', (s) => { s.avoid = [{ toString: '大伟' }]; }, /^avoid\[0\]：/, null],
  ['去掉的对话编号不存在，不是文字', (s) => { s.dropSessions = [['s1']]; }, /^dropSessions：没有 \["s1"\] 这个编号/, null],
  ['去掉的对话编号不存在', (s) => { s.dropSessions = ['s99']; }, /^dropSessions：没有 "s99" 这个编号/, (s) => { s.dropSessions = ['x9', 's2']; s.longEnd = null; }],
  ['证据是去掉的那场', (s) => { s.dropSessions = ['s1']; }, /^done\[0\]\.evidence：s1 你在 dropSessions 里去掉了/, (s) => { s.dropSessions = ['s1']; s.done = []; }],
  ['生活那句在去掉的那场里', (s) => { s.dropSessions = ['s1']; s.life = 'q8'; }, /^life：q8 是 s1 那场的.*换一句/, null],
  ['相处那句在去掉的那场里', (s) => { s.dropSessions = ['x3']; }, /^trust\.first：q1 是 x3 那场的/, (s) => { s.dropSessions = ['x3']; s.trust = s.life = null; }],
  ['生活那句也出现在去掉的那场里', (s, k) => { k.cand.quotes[2].also = ['s1']; s.dropSessions = ['s1']; }, /^life：q3 是 s1 那场的.*换一句/, (s, k) => { k.cand.quotes[2].also = ['x9']; }],
  ['词只在去掉的那几场里', (s, k) => { k.cand.words[0].sessions = ['x3', 's1']; s.dropSessions = ['x3', 's1']; }, /^word\.id：w1 只在你 dropSessions 去掉的对话里出现过/, (s, k) => { k.cand.words[0].sessions = ['x9', '']; s.dropSessions = ['x9']; }],
  ['最长那场去掉了还写结尾', (s) => { s.dropSessions = ['s2']; }, /^longEnd：这次没有.*写 null/, null],
  ['避开的词太短', (s) => { s.avoid = ['花']; }, /^avoid\[0\]：.*太短/, (s) => { s.avoid = ['大伟']; }],
  ['倒带编号不存在', (s) => { s.say.push('q900', 'q901'); }, /^say：没有这些编号："q900"、"q901"/, null],
  ['倒带编号重复', (s) => { s.say.push(s.say[0]); }, /^say：q1 写了不止一次/, null],
  ['倒带太少', (s) => { s.say = ['q1', 'q7', 'q13', 'q19', 'q25', 'q31', 'q37', 'q43']; }, /^say：只有 8 条，至少选 12 条/, (s, k) => { s.say = ['q1', 'q2']; k.cand.quotes.length = 4; s.life = s.trust = s.word = null; }],
  ['倒带太多', (s, k) => { while (k.cand.quotes.length < 90) k.cand.quotes.push({ ...k.cand.quotes[0], id: `x${k.cand.quotes.length}` }); s.say = k.cand.quotes.slice(0, 76).map((q) => q.id); }, /^say：有 76 条，最多 75 条/, (s, k) => { while (k.cand.quotes.length < 90) k.cand.quotes.push({ ...k.cand.quotes[0], id: `x${k.cand.quotes.length}` }); s.say = k.cand.quotes.slice(0, 75).map((q) => q.id); }],
  ['有个月一条没选', (s) => { s.say = s.say.filter((id) => +id.slice(1) > 12); }, /^say：3 月（有 6 条可选.*4 月.*一条都没选/, (s, k) => { k.cand.quotes = k.cand.quotes.filter((q) => !(q.day.startsWith('2026-03') && +q.id.slice(1) > 3)); s.say = s.say.filter((id) => +id.slice(1) > 6); }],
  ['去掉几场以后剩得不够', (s) => { s.say = ['q7']; }, /^say：只有 1 条，至少选 12 条/, (s) => { s.dropSessions = ['x3', 'x5', 'x6', 'x7', 'x8', 'x9', 'x10']; s.say = ['q7', 'q8', 'q9', 'q10']; s.life = s.trust = null; s.word = null; }],
  ['有个月全是要避开的', (s, k) => { for (const q of k.cand.quotes) if (q.day.startsWith('2026-05') && q.id !== 'q14') q.text += '大伟'; s.say = s.say.filter((x) => !(+x.slice(1) > 12 && +x.slice(1) < 19)); }, /^say：5 月（有 6 条可选/, (s, k) => { for (const q of k.cand.quotes) if (q.day.startsWith('2026-05') && q.id !== 'q14') q.text += '大伟'; s.say = s.say.filter((x) => !(+x.slice(1) > 12 && +x.slice(1) < 19)); s.avoid = ['大伟']; }],
  ['事情太多', (s) => { s.done = Array(4).fill(s.done[0]); }, /^done：有 4 件，最多 3 件/, (s) => { s.done = Array(3).fill(s.done[0]); }],
  ['事情不是对象', (s) => { s.done = ['报价单']; }, /^done\[0\]：要写成 \{ title, detail, evidence \}/, (s) => { s.done = []; }],
  ['事情少一项', (s) => { delete s.done[0].detail; }, /^done\[0\]\.detail：少了这个字段/, null],
  ['事情多一项', (s) => { s.done[0].date = '4 月'; }, /^done\[0\]\.date：没有这个字段/, null],
  ['没有证据', (s) => { s.done[0].evidence = []; }, /^done\[0\]\.evidence：是空的/, null],
  ['证据不存在', (s) => { s.done[0].evidence = ['s9', 's1']; }, /^done\[0\]\.evidence：没有这些编号："s9"/, (s) => { s.done[0].evidence = ['s1', 's2']; }],
  ['句子空着', (s) => { s.done[0].title = ' '; }, /^done\[0\]\.title：是空的/, null],
  ['标题超长', (s) => { s.done[0].title = '一二三四五六七八九'.replace(/./g, '花') + '花花花花花花花花'; }, /^done\[0\]\.title：有 17 个字，最多 16 个/, (s) => { s.done[0].title = '花'.repeat(16); }],
  ['说明超长', (s) => { s.done[0].detail = '花'.repeat(25); }, /^done\[0\]\.detail：有 25 个字，最多 24 个/, (s) => { s.done[0].detail = 'A price list that customers can scan'; }],
  ['写了 HTML', (s) => { s.done[0].title = '<b>报价单</b>'; }, /^done\[0\]\.title：有 HTML/, null],
  ['写了 Markdown', (s) => { s.wish = '愿**花**开得快'; }, /^wish：有 HTML、Markdown/, null],
  ['有换行', (s) => { s.wish = '愿花\n开得快'; }, /^wish：有 HTML、Markdown 或换行/, null],
  ['有表情', (s) => { s.wish = '愿花开得快🌸'; }, /^wish：有表情符号/, null],
  ['共用的空话', (s) => { s.wish = '愿你继续乘风破浪'; }, /^wish：「乘风破浪」是空话/, (s) => { s.wish = '愿新的一年，慢一点也没关系'; }],
  ['和别人比', (s) => { s.done[0].detail = '比绝大多数人都快'; }, /^done\[0\]\.detail：「绝大多数人」是空话/, null],
  ['证据里没有的数字', (s) => { s.done[0].detail = '一共出了 86 张'; }, /^done\[0\]\.detail：「86」在证据里找不到/, (s) => { s.done[0].detail = '现在 3 分钟出一张'; }],
  ['数字只对上一半', (s) => { s.done[0].evidence = ['s2']; s.done[0].detail = '用了 2 种花'; }, /「2」在证据里找不到/, (s) => { s.done[0].evidence = ['s2']; s.done[0].detail = '备了 12 种花'; }],
  ['全角数字', (s) => { s.done[0].detail = '一共出了８６张'; }, /「86」在证据里找不到/, (s) => { s.done[0].detail = '现在３分钟出一张'; }],
  ['中文大数字', (s) => { s.done[0].detail = '三百多个客人在用'; }, /「三百多」在证据里找不到/, (s) => { s.done[0].detail = '以前两天，现在喝杯茶的工夫'; }],
  ['几倍', (s) => { s.done[0].detail = '快了十倍'; }, /「十倍」在证据里找不到/, (s) => { s.done[0].detail = '客人千万别再等了'; }],
  ['数字带逗号', (s, k) => { k.cand.sessions[0].end = '1,200 张'; s.done[0].detail = '出了 1,200 张'; }, /^done\[0\]\.detail：数字不加逗号/, (s, k) => { k.cand.sessions[0].end = '1,200 张'; s.done[0].detail = '出了 1200 张'; }],
  ['进展里没有的数字', (s, k) => { k.cand.sessions[0].steps = [['2026-04-05', '报价单上线，86 家店在用']]; s.done[0].detail = '已经有 68 家店在用'; }, /^done\[0\]\.detail：「68」在证据里找不到/, (s, k) => { k.cand.sessions[0].steps = [['2026-04-05', '报价单上线，86 家店在用']]; s.done[0].detail = '已经有 86 家店在用'; }],
  ['数字只是进展前面的日期', (s, k) => { k.cand.sessions[0].steps = [['2026-04-15', '报价单已经上线']]; s.done[0].detail = '已经有 15 家店在用'; }, /^done\[0\]\.detail：「15」在证据里找不到/, (s, k) => { k.cand.sessions[0].steps = [['2026-04-05', '报价单已经上线，15 家店在用']]; s.done[0].detail = '已经有 15 家店在用'; }],
  ['数字不在分出去那支里', (s, k) => { k.cand.sessions[0].sides = [{ title: '', first: '', last: '', end: '', steps: [['2026-04-05', '报价单上线，86 家店在用']] }]; s.done[0].detail = '已经有 68 家店在用'; }, /^done\[0\]\.detail：「68」在证据里找不到/, (s, k) => { k.cand.sessions[0].sides = [{ title: '', first: '', last: '', end: '', steps: [['2026-04-05', '报价单上线，86 家店在用']] }]; s.done[0].detail = '已经有 86 家店在用'; }],
  ['数字只是分出去那支的日期', (s, k) => { k.cand.sessions[0].sides = [{ from: '2026-04-15', n: 15, title: '', first: '', last: '', end: '', doneSaid: '04-15 报价单可以了', steps: [['2026-04-15', '报价单已经上线']] }]; s.done[0].detail = '已经有 15 家店在用'; }, /^done\[0\]\.detail：「15」在证据里找不到/, (s, k) => { k.cand.sessions[0].sides = [{ title: '', first: '', last: '', end: '15 家店都换上了' }]; s.done[0].detail = '已经有 15 家店在用'; }],
  ['数字在别的对话的进展里', (s, k) => { k.cand.sessions[1].steps = [['2026-05-06', '备货表上线，86 家店在用']]; s.done[0].detail = '已经有 86 家店在用'; }, /^done\[0\]\.detail：「86」在证据里找不到/, (s, k) => { k.cand.sessions[1].steps = [['2026-05-06', '备货表上线，86 家店在用']]; s.done[0] = { ...s.done[0], detail: '已经有 86 家店在用', evidence: ['s1', 's2'] }; }],
  ['数字在别的对话的原话里', (s, k) => { k.cand.quotes[1].text = '备货表里列了 68 种花'; s.done[0].detail = '客人能看 68 种花的报价'; }, /^done\[0\]\.detail：「68」在证据里找不到/, (s, k) => { k.cand.quotes[7].text = '报价单里列了 68 种花'; s.done[0].detail = '客人能看 68 种花的报价'; }],
  ['数字在说了不放的那句里', (s, k) => { k.cand.quotes[13].text = '按 68 种来备'; s.drop = ['longQuote']; s.done[0] = { title: '备货不再靠猜', detail: '节日能备 68 样花', evidence: ['s2'] }; }, /^done\[0\]\.detail：「68」在证据里找不到/, (s, k) => { k.cand.quotes[13].text = '按 68 种来备'; s.done[0] = { title: '备货不再靠猜', detail: '节日能备 68 样花', evidence: ['s2'] }; }],
  ['数字只是做好了那句前面的日期', (s, k) => { k.cand.sessions[0].doneSaid = '04-08 第 47 版可以了'; s.done[0].detail = '前后改了 8 版，08 月定的'; }, /^done\[0\]\.detail：「8」「08」在证据里找不到/, (s, k) => { k.cand.sessions[0].doneSaid = '04-08 第 47 版可以了'; s.done[0].detail = '前后改了 47 版'; }],
  ['自己写的话涉及私事', (s) => { s.wish = '愿你早日还清房贷'; }, /^wish：涉及私事（「房贷」）/, null],
  ['提到家人', (s) => { s.wish = '愿你多陪陪孩子'; }, /^wish：提到了家人（「孩子」）/, null],
  ['采集给的人名', (s) => { s.done[0].title = '阿梅的报价单'; }, /^done\[0\]\.title：有要避开的「阿梅」/, null],
  ['AI 补的人名', (s) => { s.avoid = ['Lily']; s.wish = '愿 lily 花开'; }, /^wish：有要避开的「Lily」/, (s) => { s.avoid = ['Tim']; s.done[0].title = 'Victim saves time'; }],
  ['手机号', (s) => { s.done[0].detail = '打 13800138000'; }, /^done\[0\]\.detail：有密钥、手机号/, null],
  ['网址', (s) => { s.done[0].detail = '放在 flowers.example.com'; }, /^done\[0\]\.detail：有密钥、手机号、邮箱、网址/, null],
  ['原话里混进私事', (s, k) => { k.cand.quotes[0].text = '今天要去医院'; }, /^say 的 q1：涉及私事（「医院」）.*删掉或换一句/, null],
  ['最长那场的结尾没用后来开头', (s) => { s.longEnd = '每个节日都照它备货。'; }, /^longEnd：要用「后来」开头/, (s) => { s.longEnd = null; }],
  ['没有最长那页却写了结尾', (s, k) => { delete k.data.content.long; }, /^longEnd：这次没有.*写 null/, (s, k) => { delete k.data.content.long; s.longEnd = null; }],
  ['结尾的数字没有证据', (s) => { s.longEnd = '后来，备了 80 种花。'; }, /^longEnd：「80」在证据里找不到/, (s) => { s.longEnd = '后来，备了 12 种花。'; }],
  ['结尾的数字不在进展里', (s, k) => { k.cand.sessions[1].steps = [['2026-05-20', '备货表上线，86 家店在用']]; s.longEnd = '后来，它有 20 家店在用。'; }, /^longEnd：「20」在证据里找不到/, (s, k) => { k.cand.sessions[1].steps = [['2026-05-20', '备货表上线，86 家店在用']]; s.longEnd = '后来，它有 86 家店在用。'; }],
  ['第一句不上屏，结尾却用它开头', (s) => { s.drop = ['longQuote']; s.longEnd = '后来，它每个节日都用得上。'; }, /^longEnd：那场的第一句不上屏/, (s) => { s.longEnd = '后来，它每个节日都用得上。'; }],
  ['第一句放不了，结尾却用那开头', (s, k) => { delete k.cand.longest.quote; s.longEnd = '后来那成了每个节日都用的表。'; }, /^longEnd：那场的第一句不上屏/, (s, k) => { delete k.cand.longest.quote; s.longEnd = '后来，那张表每个节日都用。'; }],
  ['祝愿没用愿开头', (s) => { s.wish = '希望花开得快'; }, /^wish：要用「愿」开头/, (s) => { s.wish = '愿 2027 年，花开得比订单还快'; }],
  ['祝愿空着', (s) => { s.wish = null; }, /^wish：是空的/, null],
  ['祝愿超长', (s) => { s.wish = `愿${'花'.repeat(24)}`; }, /^wish：有 25 个字，最多 24 个/, (s) => { s.wish = `愿${'花'.repeat(23)}`; }],
  ['生活那句编号不存在', (s) => { s.life = '自己编一句'; }, /^life：没有 "自己编一句" 这个编号/, (s) => { s.life = null; }],
  ['生活那句太长', (s, k) => { k.cand.quotes[2].text = '花'.repeat(31); }, /^life：q3 有 31 个字，这里最多 30 个/, (s, k) => { k.cand.quotes[2].text = '花'.repeat(30); }],
  ['相处那对缺一句', (s) => { delete s.trust.then; }, /^trust\.then：少了这个字段/, (s) => { s.trust = null; }],
  ['相处那对编号不存在', (s) => { s.trust.then = 'q999'; }, /^trust\.then：没有 "q999".*把 trust 写成 null/, null],
  ['相处那对隔得太近', (s) => { s.trust = { first: 'q1', then: 'q6' }; }, /^trust：first（2026-03-02）要比 then（2026-03-22）早至少 30 天/, (s) => { s.trust = { first: 'q1', then: 'q8' }; }],
  ['相处那对写反了', (s) => { s.trust = { first: 'q44', then: 'q1' }; }, /^trust：first（.*早至少 30 天/, null],
  ['词的编号不存在', (s) => { s.word.id = 'w7'; }, /^word\.id：没有 "w7"/, (s) => { s.word = null; }],
  ['词本身要避开', (s, k) => { k.cand.words[0].text = '阿梅'; }, /^word 的 w1：有要避开的「阿梅」/, null],
  ['词的例句不是列表', (s) => { s.word.quotes = 'q5'; }, /^word\.quotes：要写成列表/, (s) => { s.word.quotes = []; }],
  ['词的例句太多', (s, k) => { s.word.quotes = k.cand.words[0].quotes.slice(0, 4); }, /^word\.quotes：有 4 条，最多 3 条/, (s, k) => { s.word.quotes = k.cand.words[0].quotes.slice(0, 3); }],
  ['例句里没有这个词', (s) => { s.word.quotes = ['q4']; }, /^word\.quotes\[0\]：q4 里没有「再短一点」/, null],
  ['同一句用在两页', (s) => { s.life = 'q1'; }, /^trust\.first：q1 已经用在 life/, (s) => { s.say.push('q3'); s.say = [...new Set(s.say)]; }],
  ['和脚本放的那句重复', (s) => { s.life = 'q14'; }, /^life：q14 已经用在 「聊得最多的一场对话」的开头/, (s) => { s.life = 'q15'; }],
  ['最长那场的开头说了不放，又选来用', (s) => { s.life = 'q14'; s.drop = ['longQuote']; }, /^life：q14 就是你在 drop 里去掉的那句，换一句/, (s) => { s.life = 'q15'; s.drop = ['longQuote']; }],
  ['词就是去掉的那句话', (s, k) => { k.cand.words[0].text = '先别改'; k.cand.quotes[7].text = '先别改！'; s.dropSessions = ['s1']; s.done = []; s.word.quotes = []; }, /^word\.id：「先别改」这句话你已经去掉了/, (s, k) => { k.cand.words[0].text = '先别改'; k.cand.quotes[7].text = '先别改！'; s.word.quotes = []; }],
  ['第一句里有要避开的', (s) => { s.avoid = ['开业']; }, /^drop：全年第一句里有要避开的「开业」，在 drop 里加上 "first"/, (s) => { s.avoid = ['开业']; s.drop = ['first']; }],
  ['第一句里有网址', (s, k) => { k.data.content.rewind.first[1] = '请把海报发到 example.com'; }, /^drop：全年第一句里有密钥、手机号、邮箱、网址或路径，在 drop 里加上 "first"/, (s, k) => { k.data.content.rewind.first[1] = '请把海报发到 example.com'; s.drop = ['first']; }],
  ['最后一句里有别人', (s, k) => { k.data.content.rewind.end[1] = '小周的那张也改好了'; }, /^drop：全年最后一句里像是提到了别人（「小周」），在 drop 里加上 "end"/, (s, k) => { k.data.content.rewind.end[1] = '小周的那张也改好了'; s.drop = ['end']; }],
  ['第一句里有全名', (s, k) => { k.data.content.rewind.first[1] = '张三说可以上线'; }, /^drop：全年第一句里像是提到了别人（「张三」），在 drop 里加上 "first"/, (s, k) => { k.data.content.rewind.first[1] = '方案说得不够清楚'; }],
  ['第一句里有命令行密钥', (s, k) => { k.data.content.rewind.first[1] = '--api-key applebear123'; }, /^drop：全年第一句里有密钥/, (s, k) => { k.data.content.rewind.first[1] = '--api-key 怎么传'; }],
  ['祝愿里有全名', (s) => { s.wish = '愿你和张三明年再写一本书'; }, /^wish：像是提到了别人（「张三」）/, (s) => { s.wish = '愿你和花店明年再开一家'; }],
  ['最长那场开头有别人', (s, k) => { k.cand.quotes[13].text = '给 Alice 看一眼'; }, /^drop：最长那场的开头里像是提到了别人（「Alice」），在 drop 里加上 "longQuote"/, (s, k) => { k.cand.quotes[13].text = '用 Excel 看一眼'; }],
  ['选的原话里有别人', (s, k) => { k.cand.quotes[2].text = '朋友说这个好看'; }, /^life 的 q3：像是提到了别人（「朋友」）/, null],
  ['结尾里有别人', (s) => { s.longEnd = '后来，老王每个节日都用它。'; }, /^longEnd：像是提到了别人（「老王」）/, (s) => { s.longEnd = '后来，同事每个节日都用它。'; }],
  ['祝愿里有别人', (s) => { s.wish = '愿 Alice 的花店也开张'; }, /^wish：像是提到了别人（「Alice」）/, (s) => { s.wish = '愿老天多给几个晴天'; }],
  ['有个月全是提到别人的', (s, k) => { for (const q of k.cand.quotes) if (q.day.startsWith('2026-05') && q.id !== 'q14') q.text = '小周说可以'; }, /^say 的 q13：像是提到了别人/, (s, k) => { for (const q of k.cand.quotes) if (q.day.startsWith('2026-05') && q.id !== 'q14') q.text = '小周说可以'; s.say = s.say.filter((x) => !(+x.slice(1) > 12 && +x.slice(1) < 19)); }],
  ['最长那场开头有要避开的', (s, k) => { k.cand.quotes[13].text = '大伟说的那个'; s.say = s.say.filter((x) => x !== 'q14'); s.avoid = ['大伟']; }, /^drop：最长那场的开头里有要避开的「大伟」/, (s, k) => { k.cand.quotes[13].text = '大伟说的那个'; s.say = s.say.filter((x) => x !== 'q14'); s.avoid = ['大伟']; s.drop = ['longQuote']; }],
];
for (const [name, bad, want, ok] of RULES) {
  test(`该拦：${name}`, () => { const e = check(bad); assert.ok(e.some((x) => want.test(x)), `没拦住，报的是：\n${e.join('\n') || '（没有问题）'}`); });
  if (ok) test(`该放行：${name}`, () => assert.deepEqual(check(ok), []));
}

test('自己写的话：具体的人拦得住，泛称、产品名、碰巧像名字的词不误伤', () => {
  const at = (title) => check((s) => { s.done[0].title = title; });
  for (const t of ['给小周做了传单', '小周的报价单', '老王不用再手算', '小李和小陈的排班表', '阿宝的菜单', '王总要的那张表', '刘老师的课表', '张三的报价单', '王小明说不用再手算', '和李四一起排班', '给 Alice 做了传单', 'Alice 的报价单']) assert.match(at(t).join(), /像是提到了别人/, t);
  for (const t of ['给同事做了传单', '给小伙伴做了排班表', '给小朋友做了识字卡', '老客户扫码就能看', '小店的报价单', '小程序上线了', '小周报自动出', '周总结不用手写', '小毛病一次修完', '老街地图做好了', '同学和朋友都能用', '用 Excel 就能打开', 'Notion 里一键整理', '客人用 iPhone 也能看']) assert.deepEqual(at(t), [], t);
});
test('问题一次列全，不是改一条再报一条', () => {
  const e = check((s) => { s.wish = '希望 **发财**'; s.done[0].detail = '一共 86 张'; s.life = 'q999'; s.word.id = 'w9'; s.trust.then = 'q2'; });
  for (const at of ['wish', 'done[0].detail', 'life', 'word.id', 'trust']) assert.ok(e.some((x) => x.startsWith(at)), at);
});
// 说了不放的一句 → 它在材料里的哪儿、story 里怎么说不放
const TABOO = '春季活动暂缓公布', HIDE = {
  全年第一句: (s, k, t) => { k.data.content.rewind.first[1] = t; s.drop = ['first']; }, 全年最后一句: (s, k, t) => { k.data.content.rewind.end[1] = t; s.drop = ['end']; }, 最长那场的开头: (s, k, t) => { k.cand.quotes[13].text = t; s.drop = ['longQuote']; },
  整场不用的一句: (s, k, t) => { k.cand.quotes[7].text = t; s.dropSessions = ['s1']; }, 整场不用的第一句: (s, k, t) => { k.cand.sessions[0].first = t; s.dropSessions = ['s1']; }, 整场不用的最后一句: (s, k, t) => { k.cand.sessions[0].last = `${t}…`; s.dropSessions = ['s1']; },
  整场不用的做好了那句: (s, k, t) => { k.cand.sessions[0].doneSaid = `04-08 ${t}`; s.dropSessions = ['s1']; }, 整场不用的分支: (s, k, t) => { k.cand.sessions[0].sides = [{ title: '', first: '', last: '', end: t, steps: [] }]; s.dropSessions = ['s1']; }, 整场不用的分支里的进展: (s, k, t) => { k.cand.sessions[0].sides = [{ title: '', first: '', last: '', end: '', steps: [['2026-04-08', t]] }]; s.dropSessions = ['s1']; }, 整场不用的进展: (s, k, t) => { k.cand.sessions[0].steps = [['2026-04-05', '价目表改好了'], ['2026-04-08', t]]; s.dropSessions = ['s1']; },
};
const FIELDS = { 'done[0].title': (s, t) => { s.done[0].title = t; }, 'done[0].detail': (s, t) => { s.done[0].detail = t; }, longEnd: (s, t) => { s.longEnd = `后来，${t}。`; }, wish: (s, t) => { s.wish = `愿${t}`; } };
const taboo = (where, at, hide, write) => (s, k) => { s.done[0] = { title: '备货不再靠猜', detail: '指南今天印好了', evidence: ['s2'] }; where?.(s, k, hide); FIELDS[at](s, write); };
for (const [name, where] of Object.entries(HIDE)) test(`说了不放的话，AI 自己写的句子里也不能带回来：${name}`, () => {
  for (const at of Object.keys(FIELDS)) for (const t of [TABOO, '春季活动，暂缓公布！', at === 'longEnd' ? '听说春季活动暂缓公布了' : '春季活动暂缓公布，真的']) {
    const e = check(taboo(where, at, TABOO, t)); assert.equal(e.length, 1, `${at}：${e.join('\n')}`); assert.ok(e[0].startsWith(`${at}：把说了不放的话又写进来了（「${TABOO}」）`), e[0]);
    const [s, d, c] = apply(taboo(where, at, TABOO, t)), r = repair(s, d, c), js = toJS(compose(d, c, r.story).content).replace(/[，！]/g, ''); assert.ok(!js.includes(TABOO), `${at}：${js}`); assert.equal(r.lost.length, 1);
    assert.deepEqual(r.story, { ...s, ...(at.startsWith('done') ? { done: [] } : at === 'wish' ? { wish: '愿新的一年，想做的事都有空做' } : { longEnd: null }) }, '别的照放');
    assert.deepEqual(check((x, k) => { taboo(where, at, TABOO, t)(x, k); x.drop = []; x.dropSessions = []; }), [], '没说不放，就能写');
  }
});
test('说了不放的话：只抄了一大段也算，英文也一样；那场的标题和结尾也不能整段抄', () => {
  const back = (hide, write) => check(taboo(HIDE['整场不用的一句'], 'done[0].detail', hide, write)), hit = /^done\[0\]\.detail：把说了不放的话又写进来了/;
  for (const [hide, write] of [['春季活动暂缓公布的事先别往外说', '春季活动暂缓公布'], ['就这周五之前，把海报贴到店门口', '周五之前把海报贴好'], ['Please keep the Spring Sale on hold', 'spring sale on hold 了'], ['现在能用了', '现在能用了，随时打印']]) { const e = back(hide, write); assert.equal(e.length, 1, write); assert.match(e[0], hit); }
  for (const [hide, write] of [['春季活动暂缓公布的事先别往外说', '春季活动暂缓公'], ['可以用了', '可以用了，随时打印']]) assert.deepEqual(back(hide, write), [], `${write}：刚好差一个字，不拦`);
  for (const f of ['title', 'end']) { const e = check((s, k) => { k.cand.sessions[0][f] = '报价单已经能用，客人扫码就能看'; s.dropSessions = ['s1']; s.done = [{ title: '备货不再靠猜', detail: '报价单已经能用，客人都会扫', evidence: ['s2'] }]; }); assert.equal(e.length, 1, f); assert.match(e[0], hit); }
});
test('去掉的那场里的进展、做好了那句：抄一大段就拦，做好了那句短的整句也拦；没写原话、形状不对的不崩', () => {
  const go = (more, detail) => check((s, k) => { Object.assign(k.cand.sessions[0], more); s.dropSessions = ['s1']; s.done = [{ title: '备货不再靠猜', detail, evidence: ['s2'] }]; }), hit = /^done\[0\]\.detail：把说了不放的话又写进来了/, steps = [['2026-04-05', '春季活动暂缓公布，先别往外说']];
  for (const [more, detail] of [[{ steps }, '听说春季活动暂缓公布了'], [{ doneSaid: '04-08 春季活动暂缓公布，好了' }, '听说春季活动暂缓公布了'], [{ doneSaid: '04-08 抽奖页好了' }, '抽奖页好了，都能玩']]) { const e = go(more, detail); assert.equal(e.length, 1, detail); assert.match(e[0], hit); }
  for (const [more, detail] of [[{ steps }, '春季活动定下来了'], [{ doneSaid: '04-08 好了' }, '备货表好了'], [{ doneSaid: true }, '备货表好了'], [{ doneSaid: '04-08 抽奖页好了' }, '那天就印好了']]) assert.deepEqual(go(more, detail), [], detail);
  for (const x of [null, 'x', 3, {}, [null], ['x'], [[]], [['2026-04-05']], [['2026-04-05', 3]]]) for (const more of [{ steps: x }, { doneSaid: x }, { sides: x }, { sides: [{ steps: x, doneSaid: x }] }]) { assert.deepEqual(go(more, '备货表好了'), [], JSON.stringify(more)); assert.deepEqual(check((s, k) => { Object.assign(k.cand.sessions[0], more); }), [], JSON.stringify(more)); }
});
test('说了不放的话：短句、碰巧几个字一样的不误伤', () => {
  const ok = (hide, title, detail) => assert.deepEqual(check((s, k) => { hide.forEach((t, i) => { k.cand.quotes[6 + i].text = t; }); k.cand.sessions[0].last = '可以用了'; s.dropSessions = ['s1']; s.done = [{ title, detail, evidence: ['s2'] }]; }), [], title + detail);
  ok(['好的', '收工', '继续', '再改改', '没问题了'], '收工再也不拖了', '改好的那版，扫码就可以用了'); ok(['要让客人扫码就能看菜单'], '客人扫码就能看', '不用再一个个回价钱');
  ok(['帮我写一张开业海报吧'], '贴出了一张开业海报', '再也没问题了'); ok(['OK', 'go on', 'Excel'], '用 Excel 就能打开', 'OK 的那版直接打印');
  // 一件事聊了两场，去掉其中一场：标题一样，不耽误写另一场
  assert.deepEqual(check((s, k) => { k.cand.sessions[0].title = '节日备货表'; s.dropSessions = ['s1']; s.done = [{ title: '节日备货表人人会用', detail: '备了 12 种花', evidence: ['s2'] }]; }), []);
});
test('年度词是英文：碰巧拼在别的词里的句子不算，自己列出来的照收，中文照旧', () => {
  const go = (word, listed, texts, quotes) => apply((s, k) => { k.cand.words[0] = { ...k.cand.words[0], text: word, quotes: listed }; for (const [id, x] of Object.entries(texts)) k.cand.quotes.find((q) => q.id === id).text = x; s.word.quotes = quotes; });
  const T = { q2: 'I make art', q4: 'Let us start', q5: 'Send Art here' }, list = (...a) => validate(...go(...a)).map((p) => p.text);
  assert.deepEqual(list('art', ['q2'], T, ['q2', 'q5']), [], '没列出来，但整个词对得上'); assert.deepEqual(list('art', ['q2', 'q4'], T, ['q4']), [], '这个词自己列出来的');
  assert.deepEqual(list('art', ['q2'], T, ['q2', 'q4']), ['word.quotes[1]：q4 里没有「art」，从这个词自己列出的编号里选']);
  const [s, d, c] = go('art', ['q2'], T, ['q4', 'q2', 'q5']), r = repair(s, d, c); assert.deepEqual(r.story.word, { id: 'w1', quotes: ['q2', 'q5'] }); assert.deepEqual(compose(d, c, r.story).content.word.quotes.map((x) => x[1]), ['I make art', 'Send Art here']);
  assert.deepEqual(list('再短', [], { q2: '标题再短一点' }, ['q2']), []); assert.deepEqual(list('ai味', [], { q2: '这句有 AI味' }, ['q2']), []);
});
test('写成什么怪样子都只报问题，不崩', () => {
  for (const x of [null, [], 'x', 3, {}]) assert.ok(errors(x, base).length);
  for (const k of Object.keys(good)) for (const v of [null, 0, '', 'x', [], [null], [[]], {}, { id: {} }, [{ title: 1, detail: [], evidence: 's1' }], true]) assert.ok(Array.isArray(check((s) => { s[k] = v; })), k);
});
test('--final：每一种坏写法都能丢掉那几处、做得出页面，合格的照放', () => {
  for (const [name, bad] of RULES) {
    const [s, d, c] = apply(bad), r = repair(s, d, c); assert.equal(r.story === null, /旧材料|id 空着|别的字段|drop 写了|去掉的对话编号|避开的词太短/.test(name), name);
    if (r.story) assert.deepEqual(validate(r.story, d, c).filter((p) => p.fix), [], name);
    const { order } = compose(d, c, r.story).content; assert.ok(order.includes('days') && order.at(-1) === 'ending', name); assert.ok(r.lost.length || /倒带太少|剩得不够|有个月/.test(name), name);
  }
  for (const k of Object.keys(good)) for (const v of [undefined, null, 0, '', 'x', [], [null], [[]], {}, { id: {} }, [{ title: 1, detail: [], evidence: 's1' }], ['q1', 'q1', 'q999'], true]) {
    const [s, d, c] = apply((x) => { if (v === undefined) delete x[k]; else x[k] = v; }), r = repair(s, d, c); toJS(compose(d, c, r.story).content); assert.equal(r.story === null, k === 'id' || (['avoid', 'drop', 'dropSessions'].includes(k) && !(Array.isArray(v) && !v.length) && !(k === 'avoid' && v?.[0] === 'q1')), `${k} = ${JSON.stringify(v)}`);
  }
  const [s, d, c] = apply((x) => { x.life = 'q999'; x.wish = '希望发财'; x.done.push({ title: '出了 86 张', detail: '好', evidence: ['s1'] }); }), { story, lost } = repair(s, d, c);
  assert.equal(lost.length, 3); assert.deepEqual([story.life, story.wish, story.done.length], [null, '愿新的一年，想做的事都有空做', 1]); assert.deepEqual(story.say, good.say);
  for (const x of [{ dropSessions: 's1' }, { drop: ['firts'] }, { avoid: ['梅'] }]) { const [s1] = apply((y) => Object.assign(y, x)), g = repair(s1, d, c); assert.equal(g.story, null); assert.match(g.lost.at(-1), /一句都没放/); }
  for (const x of [null, [], 'x', 3]) assert.equal(repair(x, d, c).story, null);
});
// 每一种坏写法，--final 只许动哪几处、动成什么样。[改动, 这样改的坏写法]，改动是 null 就是整份没法用
const WISH = '愿新的一年，想做的事都有空做', less = (...ids) => (x) => x.filter((id) => !ids.includes(id));
const ONLY = [
  [null, ['要藏的写进了别的字段', '编号是旧材料的', 'id 空着', 'drop 写了不认识的', 'drop 写了不是文字的', 'drop 写了怪对象', '避开的词太短，不是文字', '去掉的对话编号不存在，不是文字', '去掉的对话编号不存在', '避开的词太短']],
  [{}, ['倒带太少', '有个月一条没选', '去掉几场以后剩得不够', '有个月全是要避开的']], // 只是不够好，照样放
  [{ html: undefined }, ['多字段']], [{ say: () => [] }, ['列表写成了别的']], [{ say: less('q900', 'q901') }, ['倒带编号不存在']], [{ say: () => good.say }, ['倒带编号重复']], [{ say: (x) => x.slice(0, 75) }, ['倒带太多']], [{ say: less('q13', 'q16') }, ['有个月全是提到别人的']],
  [{ done: (x) => x.slice(0, 3) }, ['事情太多']], [{ done: () => good.done }, ['事情多一项']],
  [{ done: () => [] }, ['证据是去掉的那场', '事情不是对象', '事情少一项', '没有证据', '证据不存在', '句子空着', '标题超长', '说明超长', '写了 HTML', '和别人比', '证据里没有的数字', '数字只对上一半', '全角数字', '中文大数字', '几倍', '数字带逗号', '进展里没有的数字', '数字只是进展前面的日期', '数字不在分出去那支里', '数字只是分出去那支的日期', '数字在别的对话的进展里', '数字在别的对话的原话里', '数字在说了不放的那句里', '数字只是做好了那句前面的日期', '采集给的人名', '手机号', '网址']],
  [{ longEnd: () => null }, ['最长那场去掉了还写结尾', '最长那场的结尾没用后来开头', '没有最长那页却写了结尾', '结尾的数字没有证据', '结尾的数字不在进展里', '第一句不上屏，结尾却用它开头', '第一句放不了，结尾却用那开头', '结尾里有别人']],
  [{ wish: () => WISH }, ['写了 Markdown', '有换行', '有表情', '共用的空话', '自己写的话涉及私事', '提到家人', 'AI 补的人名', '祝愿没用愿开头', '祝愿空着', '祝愿超长', '祝愿里有全名', '祝愿里有别人']],
  [{ life: () => null }, ['少字段', '生活那句编号不存在', '生活那句太长', '和脚本放的那句重复', '最长那场的开头说了不放，又选来用', '选的原话里有别人']], [{ life: () => null, done: () => [] }, ['生活那句在去掉的那场里', '生活那句也出现在去掉的那场里']],
  [{ trust: () => null }, ['相处那对缺一句', '相处那对编号不存在', '相处那对隔得太近', '相处那对写反了', '同一句用在两页']], [{ trust: () => null, life: () => null }, ['相处那句在去掉的那场里']], [{ say: less('q1'), trust: () => null }, ['原话里混进私事']],
  [{ word: () => null }, ['词的编号不存在', '词本身要避开', '词就是去掉的那句话']], [{ word: () => null, life: () => null, trust: () => null, done: () => [] }, ['词只在去掉的那几场里']],
  [{ word: (w) => ({ ...w, quotes: [] }) }, ['词的例句不是列表', '例句里没有这个词']], [{ word: (w) => ({ ...w, quotes: w.quotes.slice(0, 3) }) }, ['词的例句太多']],
  [{ drop: () => ['first'] }, ['第一句里有要避开的', '第一句里有网址', '第一句里有全名', '第一句里有命令行密钥']], [{ drop: () => ['end'] }, ['最后一句里有别人']], [{ drop: () => ['longQuote'] }, ['最长那场开头有别人', '最长那场开头有要避开的']],
];
const TOUCH = { say: ['rewind'], done: ['done'], longEnd: ['long'], life: ['life'], word: ['word'], trust: ['trust'], drop: ['rewind', 'long'] }; // 哪个字段影响哪一页
test('--final：每一种坏写法只动坏的那一处，别的字段、别的页一个字都不变', () => {
  assert.deepEqual(ONLY.flatMap(([, names]) => names).sort(), RULES.map(([name]) => name).sort(), '每一种坏写法都要写明只许动哪里');
  for (const [change, names] of ONLY) for (const name of names) {
    const [s, d, c] = apply(RULES.find(([n]) => n === name)[1]), was = clone(s), { story } = repair(s, d, c); assert.deepEqual(s, was, `${name}：原来那份不能改`);
    if (!change) { assert.equal(story, null, name); continue; }
    const want = clone(was); for (const [k, f] of Object.entries(change)) if (f) want[k] = f(was[k]); else delete want[k]; assert.deepEqual(story, want, name);
    const a = compose(d, c, was).content, b = compose(d, c, story).content, touched = Object.keys(change).flatMap((k) => TOUCH[k] || []);
    for (const k of ORDER) if (!touched.includes(k)) assert.deepEqual(b[k], a[k], `${name}：${k}`);
    assert.deepEqual({ ...b.summary, done: 0, word: 0, wish: 0 }, { ...a.summary, done: 0, word: 0, wish: 0 }, name); for (const k of ['done', 'word', 'wish']) if (!(k in change)) assert.deepEqual(b.summary[k], a.summary[k], `${name}：总结图 ${k}`);
  }
});
test('--final：一个字段写成怪样子，别的字段都不变', () => {
  for (const k of Object.keys(good)) for (const v of [undefined, null, 0, '', 'x', [], [null], [[]], {}, { id: {} }, [{ title: 1, detail: [], evidence: 's1' }], ['q1', 'q1', 'q999'], true]) {
    const [s, d, c] = apply((x) => { if (v === undefined) delete x[k]; else x[k] = v; }), { story } = repair(s, d, c); if (story) assert.deepEqual({ ...story, [k]: 0 }, { ...good, [k]: 0 }, `${k} = ${JSON.stringify(v)}`);
  }
});
test('--final：好的坏的混在一起，好的一个不少', () => {
  const go = (bad) => { const [s, d, c] = apply(bad), r = repair(s, d, c); return { ...r, content: compose(d, c, r.story).content }; }, item = (title) => ({ ...good.done[0], title });
  assert.deepEqual(go((s) => { s.done = [item(''), item('扫码就能看价'), item('价签不再写错'), item('订单不用手抄')]; }).content.summary.done, ['扫码就能看价', '价签不再写错', '订单不用手抄'], '先丢坏的，再数是不是超过三件');
  assert.deepEqual(go((s) => { s.done = [item('扫码就能看价'), item('打 13800138000'), item('价签不再写错')]; }).content.summary.done, ['扫码就能看价', '价签不再写错']);
  assert.deepEqual(go((s) => { s.word.quotes = ['q4', 'q2', 'q7', 'q30']; }).story.word.quotes, ['q2', 'q7', 'q30']); assert.deepEqual(go((s) => { s.word.quotes = ['q2', 'q7', 'q2']; }).story.word.quotes, ['q2', 'q7'], '写重了留一个，不是两个都丢');
  const w = go((s) => { delete s.word.quotes; }); assert.deepEqual(w.story.word, { id: 'w1', quotes: [] }); assert.equal(w.content.word.text, '再短一点', '没写例句，词还在'); assert.deepEqual(go((s) => { delete s.word.quotes; delete s.word.id; }).story, { ...good, word: null });
  assert.deepEqual(go((s) => { s.word = { id: 'w9', quotes: ['q4', 'q4', 'q999'] }; }).story, { ...good, word: null });
  const both = (s, k) => { k.cand.quotes[2].text = '标题再短一点'; s.word.quotes = ['q2', 'q3']; }; assert.deepEqual(check(both), ['word.quotes[1]：q3 已经用在 life，换一句']); assert.deepEqual(go(both).story, { ...good, word: { id: 'w1', quotes: ['q2'] } }, '例句和别的页重了，只去掉那条例句');
  assert.deepEqual(go((s) => { s.word.why = '有劲儿'; s.trust.gap = 200; }).story, good, '多写的那一项删掉，那一页还在');
  // 要避开的词碰巧在默认的祝愿里：换成默认那句就行，不能把整份都丢了
  const a = go((s) => { s.avoid = ['新的一年']; }); assert.deepEqual(a.story, { ...good, avoid: ['新的一年'], wish: WISH }); assert.equal(a.lost.length, 1); assert.deepEqual(check((s) => { s.avoid = ['新的一年']; s.wish = WISH; }), []);
  const all = go((s) => { s.life = 'q999'; s.wish = '希望发财'; s.say.push('q900'); s.done.push(item('出了 86 张')); s.word.quotes.push('q4'); }); assert.deepEqual(all.story, { ...good, life: null, wish: WISH }); assert.equal(all.lost.length, 5);
});
test('--final：说「要藏什么」的三项少一个、名字写错，自动放的原话也不放', () => {
  const [, d, c] = apply(), auto = [base.data.content.rewind.first[1], base.data.content.rewind.end[1], base.cand.quotes[13].text];
  for (const k of ['avoid', 'drop', 'dropSessions']) for (const wrong of [null, `${k}s`, `my_${k}`]) {
    const s = clone(good); if (wrong) s[wrong] = ['first']; if (wrong !== `my_${k}`) delete s[k];
    const { story, lost } = repair(s, d, c), at = `${k} → ${wrong}`; assert.equal(story, null, at); assert.match(lost.at(-1), /一句都没放/, at);
    const js = toJS(compose(d, c, story).content); for (const t of auto) assert.ok(!js.includes(t), `${at}：${t}`);
  }
});
test('卡在边上：刚好够的放行，差一个的拦住', () => {
  const day = (n) => new Date(Date.UTC(YEAR, 2, 2 + n)).toISOString().slice(0, 10), fill = (n, head = '') => head + '花'.repeat(n - head.length), text = (id, x) => (s, k) => { k.cand.quotes.find((q) => q.id === id).text = x; };
  const gap = (n) => (s, k) => { s.trust = { first: 'q1', then: 'q8' }; k.cand.quotes[7].day = day(n); }, long = (n) => (s) => { s.longEnd = fill(n, '后来'); }, some = (n) => (s, k) => { s.say = k.cand.quotes.filter((_, i) => i % 4 === 0).map((q) => q.id).slice(-n); };
  const few = (n) => (s, k) => { k.cand.quotes.length = 7; s.say = ['q1', 'q2', 'q3', 'q7'].slice(0, n); s.life = s.trust = s.word = null; };
  // 5 月剩 n 条可选、一条没选；别的月份都够
  const may = (n) => (s, k) => { k.cand.quotes = k.cand.quotes.filter((q) => !['q18', 'q17'].slice(0, 6 - n).includes(q.id)); s.say = good.say.filter((id) => !['q13', 'q16'].includes(id)); };
  for (const [ok, bad, want] of [
    [gap(30), gap(29), /^trust：first（2026-03-02）要比 then（2026-03-31）早至少 30 天/], [gap(31), gap(-30), /^trust：first/], [may(4), may(5), /^say：5 月（有 5 条可选，如 q13、q14、q15）一条都没选/], [may(4), may(6), /^say：5 月（有 6 条可选/],
    [text('q1', fill(26)), text('q1', fill(27)), /^trust\.first：q1 有 27 个字，这里最多 26 个/], [text('q44', fill(26)), text('q44', fill(27)), /^trust\.then：q44 有 27 个字/], [text('q2', fill(26, '再短一点')), text('q2', fill(27, '再短一点')), /^word\.quotes\[0\]：q2 有 27 个字，这里最多 26 个/],
    [long(24), long(25), /^longEnd：有 25 个字，最多 24 个/], [some(12), some(11), /^say：只有 11 条，至少选 12 条/], [few(4), few(3), /^say：只有 3 条，至少选 4 条/],
  ]) { assert.deepEqual(check(ok), [], want.source); const e = check(bad); assert.equal(e.length, 1, e.join('\n')); assert.match(e[0], want); }
});
test('一个汉字算一个字，英文和数字算半个', () => { assert.equal(width('报价单'), 3); assert.equal(width('Price list'), 5); assert.equal(width('3 分钟'), 3); });

// ---------- 合成 ----------
const pages = (m, s) => mix(m, s).content;

test('两种工具都用、材料齐全：13 页，顺序固定', () => {
  const c = pages(base, good);
  assert.deepEqual(c.order, ORDER);
  assert.equal(c.days.line, '这一年，你来过 90 天'); assert.equal(c.away.line, '你不在时，AI 干了 9 小时');
  assert.deepEqual(c.rewind.outro, ['这台电脑上，你留下的第一句话', '后来的 399 句，都从这里开始']);
  assert.deepEqual(c.rewind.say.map((x) => x[0]), [...c.rewind.say.map((x) => x[0])].sort((a, b) => a - b));
  assert.equal(c.long.quote, base.cand.quotes[13].text); assert.equal(c.trust.gap, '218 天后');
  assert.deepEqual(c.word.quotes[0], ['3 月 6 日', '再短一点，像人说话']);
  assert.deepEqual(c.summary.done, ['报价不用再算半天']); assert.deepEqual(c.summary.word, ['再短一点', '年度词，31 句话里有它']);
  assert.equal(c.summary.next, '2027，见'); assert.equal(c.ending.thanks, '2026，辛苦了。'); assert.equal(c.ending.year, '2027'); assert.equal(c.cover.year, '2026');
});
const THIRTEEN = ['cover', 'rewind', 'days', 'best', 'tokens', 'weeks', 'done', 'long', 'life', 'word', 'trust', 'away', 'ending']; // 照约定手写一份，不拿代码里的比
test('页面顺序照约定来；中间缺几页，剩下的先后不变', () => {
  assert.deepEqual(pages(base, good).order, THIRTEEN); assert.deepEqual(ORDER, THIRTEEN);
  const m = clone(base); for (const k of ['days', 'weeks', 'away']) delete m.data.content[k]; assert.deepEqual(pages(m, { ...good, life: null, done: [] }).order, ['cover', 'rewind', 'best', 'tokens', 'long', 'word', 'trust', 'ending']);
  assert.deepEqual(pages(base, { ...good, word: null, drop: ['first'] }).order, ['cover', 'days', 'best', 'tokens', 'weeks', 'done', 'long', 'life', 'trust', 'away', 'ending']);
});
test('AI 选的时候没按时间排：倒带和例句都按先后放', () => {
  const T = (n) => base.cand.quotes[n - 1].text, say = ['q20', 'q46', 'q4', 'q1', 'q13'];
  for (const list of [say, [...say].reverse()]) assert.deepEqual(pages(base, { ...good, say: list }).rewind.say, [[6, T(1)], [21, T(4)], [66, T(13)], [101, T(20)], [231, T(46)]]);
  for (const list of [['q45', 'q2', 'q30'], ['q30', 'q45', 'q2']]) assert.deepEqual(pages(base, { ...good, word: { id: 'w1', quotes: list } }).word.quotes, [['3 月 6 日', T(2)], ['7 月 22 日', T(30)], ['10 月 10 日', T(45)]]);
  const r = pages(base, { ...good, say, drop: ['end'] }).rewind; assert.deepEqual(r.end, ['10 月 14 日 10:03', T(46)], '最晚那句当落点，不是写在最后的那句'); assert.equal(r.total, 232); assert.deepEqual(r.say.map((x) => x[0]), [6, 21, 66, 101]);
});
test('没人读的旧字段和约定之外的字段不进页面', () => {
  const m = clone(base); Object.assign(m.data.content, { letter: { lines: [] }, first: {}, after: {} }); m.data.content.weeks.lead = [1]; m.data.content.rewind.lens = []; m.data.content.days.debug = '不该出现';
  const js = toJS(pages(m, good));
  for (const k of ['letter', 'after', 'lens', 'more', 'lead', 'leadLine', 'kind', 'debug']) assert.ok(!js.includes(`"${k}"`), k);
  assert.ok(!('first' in pages(m, good)));
});
test('只有一种工具：没有的页不出现，页面里不提另一种', () => {
  const m = make({ tools: ['Codex'], weeks: false, long: false, away: false }), s = { ...storyFor(m), longEnd: null };
  m.cand.longest = null;
  assert.deepEqual(errors(s, m), []);
  const c = pages(m, s); assert.deepEqual(c.order, ['cover', 'rewind', 'days', 'best', 'tokens', 'done', 'life', 'word', 'trust', 'ending']);
  assert.ok(!toJS(c).includes('Claude'));
});
test('用得很少：AI 什么都没选到，只少页，不补内容', () => {
  const m = make({ tools: ['Claude'], total: 11, months: [10], long: false, weeks: false, away: false, best: 2 }); m.cand.quotes.length = 3; m.cand.words = [];
  const s = { ...none, id: m.data.id, say: ['q1', 'q2'] };
  assert.deepEqual(errors(s, m), []);
  const { content, why } = mix(m, s);
  assert.deepEqual(content.order, ['cover', 'rewind', 'days', 'tokens', 'ending']); assert.equal(why.best, '记录不够'); assert.equal(why.life, '没有选到合适的');
  assert.equal(content.summary.word, null); assert.deepEqual(content.summary.done, []);
});
test('只有一句话：三页，照样能过校验', () => {
  const m = make({ tools: ['Claude'], total: 1, months: [], long: false, weeks: false, away: false, tokens: false, best: 1 }); m.cand.words = [];
  const s = { ...none, id: m.data.id };
  assert.deepEqual(errors(s, m), []); assert.deepEqual(pages(m, s).order, ['cover', 'days', 'ending']);
});
test('只要数字：没有一句原话，也没有 AI 写的句子', () => {
  const c = pages(base, null), js = toJS(c);
  assert.deepEqual(c.order, ['cover', 'days', 'best', 'tokens', 'weeks', 'long', 'away', 'ending']);
  for (const t of [...base.cand.quotes.map((q) => q.text), '帮我写一张开业海报', '就这样，收工', good.done[0].title, good.wish]) assert.ok(!js.includes(t), t);
});
test('第一句不能上屏：整页不要，不拿别的句子顶', () => {
  const { content, why } = mix(base, { ...good, drop: ['first'] }); assert.ok(!content.order.includes('rewind') && !content.rewind); assert.match(why.rewind, /不适合上屏/);
  const m = clone(base); delete m.data.content.rewind.first; assert.ok(!pages(m, good).order.includes('rewind'));
});
test('最后一句不能上屏：从选好的里面最晚那句往回倒，序号和句数都照实', () => {
  const last = good.say.map((id) => base.cand.quotes.find((q) => q.id === id)).sort((a, b) => a.n - b.n).at(-1), all = base.data.content.rewind.total, old = pages(base, good).rewind;
  const gone = clone(base); delete gone.data.content.rewind.end;
  for (const r of [pages(base, { ...good, drop: ['end'] }).rewind, pages(gone, good).rewind]) {
    assert.deepEqual(r.end, [last.at, last.text]); assert.equal(r.total, last.n + 1); assert.ok(r.say.every(([n]) => n < last.n)); assert.equal(r.say.length, old.say.length - 1);
    assert.deepEqual(r.first, old.first); assert.ok(r.outro[1].includes(`${all - 1} 句`)); assert.ok(!JSON.stringify(r).includes(base.data.content.rewind.end[1]));
  }
  assert.deepEqual(errors({ ...good, drop: ['end'] }, base), []);
  const one = { ...good, drop: ['end'], say: [last.id] }; assert.ok(!mix(base, one).content.rewind);
});
test('--final：自动放的句子不合格，照 drop 的办法去掉，不上屏', () => {
  const go = (change) => { const [s, d, c] = apply((x, k) => change(k)), r = repair(s, d, c); return { ...compose(d, c, r.story).content, lost: r.lost, drop: r.story.drop }; };
  const a = go((k) => { k.data.content.rewind.first[1] = '请把海报发到 example.com'; }); assert.ok(!a.rewind && a.life && a.done); assert.deepEqual(a.drop, ['first']); assert.equal(a.lost.length, 1);
  const b = go((k) => { k.data.content.rewind.end[1] = '打 13800138000 找我'; }); assert.ok(!JSON.stringify(b).includes('13800138000')); assert.ok(good.say.map((id) => base.cand.quotes.find((q) => q.id === id).text).includes(b.rewind.end[1]));
  const l = go((k) => { k.cand.quotes[13].text = '老周那份也看不清'; }); assert.ok(l.long && !l.long.quote);
});
test('首尾两句说了不放：换到别的页也不放', () => {
  const m = clone(base); m.cand.quotes.find((q) => q.id === good.life).text = m.data.content.rewind.end[1];
  const list = (o) => validate({ ...good, ...o }, m.data, m.cand).map((x) => x.text || x).join('\n');
  assert.match(list({ drop: ['end'] }), new RegExp(`life：${good.life} 就是你在 drop 里去掉的那句`)); assert.doesNotMatch(list({}), /drop 里去掉的那句/);
});
test('drop 里写了 longQuote：只去掉那句，那一页还在', () => { const c = pages(base, { ...good, drop: ['longQuote'] }); assert.ok(c.order.includes('long') && !c.long.quote && c.long.end); });
test('没有「聊得最多的一场对话」那一页：它的开头可以用在别的页；整场去掉时说是因为私事', () => {
  const m = clone(base); delete m.data.content.long; const s = { ...good, longEnd: null, life: 'q14' }; assert.deepEqual(errors(s, m), []); assert.equal(pages(m, s).life.quote, base.cand.quotes[13].text); assert.equal(mix(m, s).why.long, '记录不够');
  assert.equal(mix(base, { ...good, longEnd: null, dropSessions: ['s2'] }).why.long, '涉及私事'); assert.equal(mix(base, good).why.long, undefined);
});
test('drop 里写了 longQuote：那句在哪一页都不放，倒带、首尾、换个编号也一样', () => {
  const text = base.cand.quotes[13].text, off = { ...good, say: [...good.say, 'q14'], drop: ['longQuote'] }; assert.ok(toJS(pages(base, { ...off, drop: [] }).rewind).includes(text)); assert.deepEqual(errors(off, base), []); assert.ok(!toJS(pages(base, off)).includes(text));
  const again = clone(base); again.cand.quotes[20].text = `${text}！`; assert.ok(!toJS(pages(again, { ...off, say: [...good.say, 'q21'] })).includes(text), '别的编号，只差标点');
  const first = clone(base); first.data.content.rewind.first[1] = text; assert.ok(!pages(first, off).rewind, '正好也是全年第一句，倒带整页不放'); const end = clone(base); end.data.content.rewind.end[1] = text; assert.ok(!toJS(pages(end, off)).includes(text));
});
test('整场去掉：倒带、例句、最长那场、首尾里都没有它的话', () => {
  const m = clone(base), s = (x) => ({ ...good, dropSessions: [x] });
  assert.ok(!pages(m, s('s2')).long, '最长那场去掉就整页不要');
  const c = pages(m, s('x3')); assert.ok(!c.rewind.say.some(([n]) => m.cand.quotes.find((q) => q.n === n).s === 'x3')); assert.ok(c.word.quotes.every(([d]) => !d.startsWith('3 月')));
  m.cand.quotes[0].n = 0; assert.ok(!pages(m, s('x3')).rewind, '第一句就在那一场里'); assert.ok(pages(m, s('x9')).rewind);
  // 首尾两句没进候选时，拿对话自己的第一句、最后一句对
  const f = clone(base); f.cand.sessions[0].first = '帮我写一张开业…'; assert.ok(!pages(f, s('s1')).rewind); assert.ok(pages(f, good).rewind);
  const l = clone(base); l.cand.sessions[0].last = '就这样，收工'; assert.notEqual(pages(l, s('s1')).rewind.end[1], '就这样，收工'); assert.equal(pages(l, good).rewind.end[1], '就这样，收工');
});
test('同一句出现在几场里，去掉其中一场：哪一页都不再出现', () => {
  const m = clone(base), text = m.cand.quotes[13].text = '只说过一次的那句话', s = { ...good, say: [...good.say, 'q14'], done: [], dropSessions: ['s1'] };
  assert.equal(pages(m, s).long.quote, text); assert.ok(JSON.stringify(pages(m, s).rewind.say).includes(text));
  // 编号记在留下的那场、另一场写在 also 里；或者反过来，编号就记在去掉的那场
  for (const q of [{ s: 's2', also: ['s1'] }, { s: 's1', also: ['s2'] }, { s: 's1' }]) {
    const x = clone(m); delete x.cand.quotes[13].also; Object.assign(x.cand.quotes[13], q); const c = pages(x, s); assert.ok(c.long && !c.long.quote, '页还在，只是不放那句'); assert.ok(!toJS(c).includes(text), JSON.stringify(q)); assert.deepEqual(errors(s, x), []);
  }
  // 换了一天、换了编号，出处里也没写到一起：只要是同样的话就不放，标点不同也算
  const d = clone(m); d.cand.quotes[7].text = `${text}。`; for (const k of ['first', 'end']) { const e = clone(d); e.data.content.rewind[k][1] = text; const js = toJS(pages(e, s)); assert.ok(!js.includes(text), k); assert.ok(toJS(pages(e, { ...s, dropSessions: [] })).includes(text), k); }
  const f = clone(base); f.cand.quotes[0].n = 0; f.cand.quotes[0].also = ['s1']; assert.ok(!pages(f, { ...good, say: good.say.slice(1), dropSessions: ['s1'] }).rewind, '全年第一句也一样');
  // 只写在 also 里的编号，也能写进 dropSessions
  const a = clone(base); a.cand.quotes[1].also = ['x77']; assert.deepEqual(errors({ ...good, dropSessions: ['x77'] }, a), []);
});
test('倒带里不重复放第一句和最后一句', () => {
  const m = clone(base); m.cand.quotes[0].n = 0; m.cand.quotes[1].n = 1; m.cand.quotes[46].n = 398; m.cand.quotes[47].n = 399;
  const c = pages(m, { ...good, say: ['q1', 'q2', 'q4', 'q47', 'q48'] }); assert.deepEqual(c.rewind.say.map((x) => x[0]), [1, 21, 398], '紧挨着的那两句照放');
});
test('原话里的半个表情、控制字符、行分隔符不会把页面弄坏', () => {
  const m = clone(base); m.data.content.rewind.first[1] = '开头\ud83c\u0000\u2028结尾🌸';
  const js = toJS(pages(m, good)), w = {}; new Function('window', js)(w);
  assert.equal(w.CONTENT.rewind.first[1], '开头 结尾🌸');
});
test('一条记录都没有：封面和结尾两页，不出现 0 和空标题', () => {
  const m = seal({ data: { year: YEAR, cutoff: '2026-12-29 16:40', content: { from: '2026-01-01', to: '2026-12-29', tools: [], summary: { stats: [], best: [], cost: '' } }, warnings: [] }, cand: { quotes: [], sessions: [], words: [], longest: null, avoid: [] } });
  for (const c of [pages(m, null), pages(m, { ...none, id: m.data.id })]) {
    assert.deepEqual(c.order, ['cover', 'ending']); assert.match(c.ending.line, /^这台电脑上还没有 2026 年的记录/); assert.deepEqual([c.from, c.to, c.summary.stats, c.summary.best], ['2026-01-01', '2026-12-29', [], []]);
  }
  m.data.content = {}; const c = pages(m, null); assert.deepEqual([c.from, c.to, c.tools], ['2026-01-01', '2026-12-29', []]);
  m.data.sources = { skipped: [{ file: 'x', why: '没有权限' }] }; assert.match(pages(m, null).ending.line, /^这次没有读到/, '读不了和没有记录要分开说');
  delete m.data.sources; m.data.content = { days: { count: 3 } }; assert.match(pages(m, null).ending.line, /^这次没有读到/, '有数据但坏了，也不能说没有记录');
  assert.ok(!pages(base, null).ending.line);
});
test('有记录但不够出页面：说记录还不多，不说没有记录', () => {
  const m = seal({ data: { year: YEAR, cutoff: '2026-12-29 16:40', empty: false, content: { from: '2026-05-06', to: '2026-12-29', tools: ['Claude'], summary: { stats: [], best: [], cost: '' } }, sources: {}, warnings: [] }, cand: { quotes: [], sessions: [], words: [], longest: null, avoid: [] } });
  const line = (x) => { const c = pages({ ...m, data: { ...m.data, ...x } }, null); assert.deepEqual(c.order, ['cover', 'ending']); return c.ending.line; };
  assert.equal(line({}), '这一年的记录还不多，新的一年，慢慢聊。');
  for (const empty of [true, undefined]) assert.match(line({ empty }), /^这台电脑上还没有 2026 年的记录/);
  assert.match(line({ sources: { skipped: [{ file: 'x', why: '没有权限' }] } }), /^这次没有读到/);
  const x = room(m, null).run(); assert.equal(x.code, 0, x.text); assert.match(x.text, /提醒：这一年的记录还不多，只有开头和结尾/); assert.ok(!/没有找到|还没有/.test(x.text));
});
test('有用量没有句数、有句数没有用量：各自缺的页不出', () => {
  const a = clone(base).data; for (const k of ['days', 'rewind', 'best', 'long', 'away']) delete a.content[k];
  assert.deepEqual(compose(clean(a), null, null).content.order, ['cover', 'tokens', 'weeks', 'ending']); assert.ok(!compose(clean(a), null, null).content.ending.line);
  const b = clone(base).data; delete b.content.tokens; delete b.content.weeks; assert.deepEqual(compose(clean(b), null, null).content.order, ['cover', 'days', 'best', 'long', 'away', 'ending']);
});

// ---------- 采集结果的形状：坏一个字段，只少那一页 ----------
const BAD = {
  rewind: { total: [4, 4.5, '400', null], days: [[], [['3 月 2 日']], [['3 月 2 日', -1]], [['3 月 2 日', 399]], [['3 月 2 日', 1e9]], Array(400).fill(['3 月 2 日', 1])], first: ['一句话', ['3 月 2 日 09:12', ''], ['3 月 2 日 09:12', '花'.repeat(47)]], end: [[]] },
  days: { count: [0, NaN, '90'], sub: ['', null], daily: [[], Array(364).fill(1), Array(365).fill(-1), came(89), came(90).map((v) => v * 1e9)], tokens: [Array(365).fill(NaN), null], notes: [[], [{ text: '' , mark: [] }], [{ text: '好', mark: [365] }], [{ text: '好' }], Array(5).fill({ text: '好', mark: [] })] },
  best: { items: [null, [['a', 'b', 'c'], ['a', 'b', 'c'], ['a', 'b']], [['a', 'b', 'c'], ['a', 'b', 'c'], ['a', '', 'c']], Array(7).fill(['a', 'b', 'c'])] },
  tokens: { big: ['0', '-3', 'NaN', '', 12, '1234567'], unit: ['', null], sub: [null, '花'.repeat(41)] },
  weeks: { tools: [[], ['a', 'b', 'c']], weeks: [[], [['2026-03-02', 0, 0]], [['2026-03-02', 1]], [['三月', 1, 2]], [['2026-03-02', 1, null]], Array(55).fill(['2026-03-02', 1, 2])], peak: ['', null, '2026-13-02', '2026-03-16'], models: [null, [['x', 'claude', 1]], [['x', 'claude', 1, 101]], [['x', 'claude', 1, 60], ['y', 'claude', 1, 60]], [['x'.repeat(65), 'claude', 1, 1]]], partial: ['', 3] },
  long: { date: [''], count: [0, -2], sub: [null], days: [[], [0], [1.5], [19, 25], [1e9]] },
  away: { hours: [0, 1.5, 1e9], sub: [''], from: ['3 点', null], to: ['7:20'], total: [0, null, 1441], lanes: [0, 13], night: [[], [[0, 0, 0, 0]], [[5, 3, 0, 0]], [[0, 10, 2, 0]], [[0, 10, 0, 2]], [[0, 900, 0, 0]], [[0, 10, 0]], Array(601).fill([0, 1, 0, 0]), [[0, 490, 0, 0], [0, 490, 1, 1]]] },
};
test('每一页的每个字段：不对就整页不要，说得出是哪个字段，别的页照常', () => {
  for (const [page, f] of Object.entries(BAD)) {
    assert.ok(pages(base, good)[page], page);
    for (const [k, values] of Object.entries(f)) for (const v of values) {
      const m = clone(base); m.data.content[page][k] = v; const { content, why } = mix(m, good), at = `${page}.${k} = ${JSON.stringify(v)?.slice(0, 40)}`;
      assert.ok(!content[page] && !content.order.includes(page), at); assert.match(why[page], new RegExp(`^数据不对：.*${k}`), at); assert.equal(content.order.length, 12, at);
    }
    for (const v of [[], 'x', 3, true]) { const m = clone(base); m.data.content[page] = v; assert.ok(!mix(m, good).content[page], page); }
  }
});
// [页, 刚好还行的, 多一点就不行的]：采集那边再长也不会超过这些，超了说明数据坏了
const hua = (n) => '花'.repeat(n), night = (...n) => ({ night: n }), LAST = [['a', 'b', 'c'], ['a', 'b', 'c']];
const EDGE = [
  ['rewind', { days: [[hua(8), 400]] }, { days: [[hua(9), 400]] }], ['rewind', { first: [hua(12), 'x'] }, { first: [hua(13), 'x'] }], ['rewind', { end: ['x', hua(46)] }, { end: ['x', hua(47)] }], ['rewind', { total: 5, days: [['x', 5]] }, { total: 4, days: [['x', 4]] }],
  ['rewind', { total: 1e6, days: Array(100).fill(['x', 1e4]) }, { total: 1e6 + 1, days: [...Array(100).fill(['x', 1e4]), ['x', 1]] }], ['days', { sub: hua(30) }, { sub: hua(31) }], ['days', { count: 1, daily: came(1) }, { count: 0, daily: came(0) }], ['days', { notes: [{ text: hua(30), mark: [364] }] }, { notes: [{ text: hua(31), mark: [364] }] }],
  ['best', { items: [[hua(12), hua(12), hua(20)], ...LAST] }, { items: [[hua(13), 'b', 'c'], ...LAST] }], ['best', { items: LAST.concat(LAST) }, { items: [['a', hua(13), 'c'], ...LAST] }], ['best', { items: LAST.concat(LAST.slice(1)) }, { items: [['a', 'b', hua(21)], ...LAST] }], ['tokens', { sub: hua(40), unit: hua(8), big: '999999.9' }, { unit: hua(9) }],
  ['weeks', { models: [['a', 'claude', 1, 60], ['b', 'codex', 1, 41]] }, { models: [['a', 'claude', 1, 60], ['b', 'codex', 1, 42]] }], ['weeks', { partial: hua(12) }, { partial: hua(13) }], ['weeks', { peak: '2026-03-09' }, { weeks: [['2026-3-2', 1, 2]], peak: '2026-3-2' }],
  ['long', { date: hua(12), sub: hua(40) }, { date: hua(13) }], ['long', { count: 366, days: Array(366).fill(1) }, { count: 367, days: Array(367).fill(1) }], ['long', { sub: hua(40) }, { sub: hua(41) }], ['away', { sub: hua(50) }, { sub: hua(51) }], ['away', { lanes: 12 }, { lanes: 13 }], ['away', { total: 1440 }, { total: 1441 }],
  ['away', night([0, 491, 0, 0]), night([0, 491.5, 0, 0])], ['away', night([0, 5, 1, 1]), night([0, 5, 2, 1])], ['away', { hours: 1, ...night([0, 180, 0, 0]) }, { hours: 1, ...night([0, 181, 0, 0]) }],
];
test('每一页的每个上限：刚好的照放，多一点就不要', () => {
  for (const [page, ok, bad] of EDGE) for (const [part, there] of [[ok, true], [bad, false]]) { const m = clone(base); Object.assign(m.data.content[page], part); assert.equal(!!clean(m.data).content[page], there, `${page} ${JSON.stringify(part).slice(0, 60)}`); }
});
test('候选里坏掉的那几条不要，别的照用', () => {
  const [q] = base.cand.quotes, c = cleanCand({ ...base.cand, quotes: [null, 'x', { ...q, id: 3 }, { ...q, n: '6' }, { ...q, n: -1 }, { ...q, at: '' }, { ...q, at: hua(13) }, { ...q, day: '3 月' }, { ...q, text: null }, q], sessions: [null, { title: '没有编号' }, base.cand.sessions[0]], words: [null, { id: 'w2', text: hua(11), count: 3 }, { id: 'w3', text: '好', count: '3' }, { id: 'w4', text: '好', count: 3 }], avoid: ['阿梅', null, ''], longest: 'x' });
  assert.deepEqual(c, { id: base.cand.id, longest: {}, avoid: ['阿梅'], quotes: [q], sessions: [base.cand.sessions[0]], words: [{ id: 'w4', text: '好', count: 3, quotes: [] }] });
});
test('句数大得离谱：加起来对得上也不放，免得页面一句句展开时卡死', () => {
  const r = clone(base); Object.assign(r.data.content.rewind, { total: 1e9, days: [['3 月 2 日', 1e9]] }); assert.match(mix(r, good).why.rewind, /^数据不对/);
  const y = clone(base); Object.assign(y.data.content.rewind, { total: 300 * 9000, days: Array(300).fill(['3 月 2 日', 9000]) }); assert.match(mix(y, good).why.rewind, /^数据不对：total/);
  const l = clone(base); Object.assign(l.data.content.long, { count: 1e9, days: [1e9] }); assert.match(mix(l, good).why.long, /^数据不对/);
  const ok = clone(base); Object.assign(ok.data.content.rewind, { total: 60000, days: Array(300).fill(['3 月 2 日', 200]) }); assert.equal(pages(ok, good).rewind.total, 60000);
});
test('哪一页意外出错：只丢那一页，别的照常', () => {
  const { content, why } = mix(base, { ...good, trust: { first: 'q999', then: 'q44' } }); assert.deepEqual(content.order, ORDER.filter((k) => k !== 'trust')); assert.match(why.trust, /^数据不对：/);
  const done = mix(base, { ...good, done: [null] }); assert.ok(!done.content.done && done.content.order.length === 12); assert.deepEqual(done.content.summary.done, []);
  const d = clone(base.data); Object.defineProperty(d.content, 'weeks', { get() { throw new Error('读不了'); } }); const c = clean(d); assert.equal(c.why.weeks, '数据不对：读不了'); assert.deepEqual(Object.keys(base.data.content).filter((k) => !c.content[k]), ['weeks']);
});
test('可以没有的字段没有时，那一页还在；极端但合理的数据照放', () => {
  const m = clone(base); delete m.data.content.weeks.partial; m.data.content.weeks.models = []; m.data.content.long.days = [45]; m.data.content.rewind.first[1] = 'Can you help me write a poster for the opening of my flower shop, something warm please?';
  m.data.content.days.notes.push({ text: '没来的 151 天，希望你歇好了。', mark: [0, 364], rest: true }); const c = pages(m, good); assert.deepEqual(c.order, ORDER); assert.ok(!('partial' in c.weeks)); assert.equal(c.days.notes[1].rest, true);
});
test('总结图里坏掉的那几项去掉，不带进页面', () => {
  const m = clone(base); Object.assign(m.data.content.summary, { stats: [['90', '天', '和 AI 聊过'], [null, '句', 'x']], best: 'x', instead: ['a'], cost: null });
  const { summary } = pages(m, good); assert.deepEqual(summary.stats, [['90', '天', '和 AI 聊过']]); assert.deepEqual(summary.best, []); assert.ok(!('instead' in summary)); assert.equal(summary.cost, '');
  Object.assign(m.data.content.summary, { stats: Array(4).fill(['90', '天', 'x']), best: Array(5).fill(['a', 'b', 'c']), instead: ['a', 'b', 'c'], cost: '约 2830 元' }); const s = pages(m, good).summary; assert.deepEqual([s.stats.length, s.best.length, s.instead, s.cost], [3, 4, ['a', 'b', 'c'], '约 2830 元']);
});
test('打开方式：三种系统都有，路径单独传，不拼进命令', () => {
  const f = 'C:\\Users\\a b&c\\2026-ai-report\\flow.html';
  assert.deepEqual(openers(f, 'win32'), [['rundll32.exe', ['url.dll,FileProtocolHandler', f]]]);
  assert.deepEqual(openers('/x y.html', 'darwin', '/Applications/B.app'), [['open', ['-a', '/Applications/B.app', '/x y.html']], ['open', ['/x y.html']]]);
  assert.deepEqual(openers('/x', 'linux')[0], ['xdg-open', ['/x']]);
});

// ---------- 从命令行走一遍：脚本复制到临时目录，配一份假模板 ----------
const SKILL = path.join(TMP, 'skill');
fs.cpSync(SCRIPTS, path.join(SKILL, 'scripts'), { recursive: true });
for (const n of ['flow.html', 'blocks.html', 'candy.html', 'stars.html', 'cat.html', 'guard.js', 'styles.js', 'share.js', 'art.js', 'thumbs/a.jpg', '.DS_Store']) { const f = path.join(SKILL, 'assets', n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, n); }
fs.writeFileSync(path.join(SKILL, 'assets', 'content.js'), 'window.CONTENT={"别人的数据":1}');
// 假的打开命令：只记下叫了谁、带了什么，默认都打不开。WORKS 里列出打得开的，BROWSER_APP 是 osascript 报的默认浏览器
const OPENERS = ['open', 'xdg-open', 'gio', 'wslview', 'osascript', 'rundll32.exe'];
function bin(names = OPENERS) {
  const dir = fs.mkdtempSync(path.join(TMP, 'fake-'));
  for (const n of names) fs.writeFileSync(path.join(dir, n), `#!/bin/sh\n${n === 'osascript' ? "echo osascript >> \"$OPENED\"; echo \"$BROWSER_APP\"; exit 0" : `id='${n}'; [ "$1" = -a ] && id="$id -a"; { printf '%s' '${n}'; printf '|%s' "$@"; echo; } >> "$OPENED"; case ",$WORKS," in *",$id,"*) exit 0;; esac; exit 1`}\n`, { mode: 0o755 });
  return dir;
}
const FAKE = bin();
// 起进程之前先改一处：换个系统、换个 Node 版本，或让某一步改名失败
const shim = (name, code) => { const f = path.join(TMP, `${name}.mjs`); fs.writeFileSync(f, code); return { NODE_OPTIONS: `--import=${pathToFileURL(f)}` }; };
const ON = (platform) => ({ ...shim('platform', "Object.defineProperty(process, 'platform', { value: process.env.AS });"), AS: platform });
let no = 0;
function room(m = base, s = good) {
  const dir = path.join(TMP, `r${++no}`), work = path.join(dir, 'work'), out = path.join(dir, 'out put'); fs.mkdirSync(work, { recursive: true });
  const put = (n, v) => fs.writeFileSync(path.join(work, n), typeof v === 'string' ? v : JSON.stringify(v));
  if (m) { m = seal(clone(m)); put('data.json', m.data); put('candidates.json', m.cand); } if (s) put('story.json', m ? { ...s, id: m.data.id } : s);
  // 家目录、临时目录都换成自己的：输出位置写不了时会去那里找地方，不能碰到真的
  for (const d of ['home', 'tmp', 'cwd']) fs.mkdirSync(path.join(dir, 'sys', d), { recursive: true });
  const sys = (d) => path.join(dir, 'sys', d);
  const seen = sys('opened'), own = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|CODEX|NODE_OPTIONS|WORKS)/.test(k)));
  const run = (args = ['--no-open'], env = {}, first = ['build', '--work', work, '--out', out]) => { fs.rmSync(seen, { force: true }); const r = spawnSync(process.execPath, [path.join(SKILL, 'scripts', 'run.mjs'), ...first, ...args], { encoding: 'utf8', timeout: 50000, cwd: sys('cwd'), env: { ...own, PATH: FAKE, OPENED: seen, HOME: sys('home'), USERPROFILE: sys('home'), TMPDIR: sys('tmp'), TEMP: sys('tmp'), TMP: sys('tmp'), ...env } });
    const opened = fs.existsSync(seen) ? fs.readFileSync(seen, 'utf8').trim().split('\n') : []; if (args.includes('--no-open')) assert.deepEqual(opened, [], '说了不打开，一个打开命令都不能叫');
    return { code: r.status, text: r.stdout + r.stderr, err: r.stderr, last: r.stdout.trim().split('\n').at(-1), opened }; };
  const content = (o = out) => { const w = {}; new Function('window', fs.readFileSync(path.join(o, 'content.js'), 'utf8'))(w); return w.CONTENT; };
  return { dir, work, out, put, run, content, sys };
}
const tree = (d) => fs.readdirSync(d, { recursive: true }).filter((f) => fs.statSync(path.join(d, f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(d, f), 'utf8')]);

test('做好了：退出码 0，最后一行是网页地址，模板里别人的数据没带出来', () => {
  const r = room(), x = r.run(); assert.equal(x.code, 0, x.text);
  assert.equal(x.last, path.join(r.out, 'flow.html')); assert.ok(fs.existsSync(path.join(r.out, 'thumbs', 'a.jpg')));
  assert.equal(r.content().days.count, 90); assert.ok(!fs.existsSync(path.join(r.out, '.DS_Store')));
  assert.doesNotMatch(x.text, /丢掉|提醒|没有这几页/, '没出问题就别提');
  assert.deepEqual(fs.readdirSync(r.dir).sort(), ['out put', 'sys', 'work'], '临时目录没清掉');
  if (process.platform !== 'win32') assert.equal(fs.statSync(r.out).mode & 0o77, 0, '里面有原话，只有本人能看');
});
test('校验没过：退出码 4，逐条列出，输出目录一个字节都没动', () => {
  const r = room(); r.run(); const before = tree(r.out);
  r.put('story.json', { ...good, wish: '希望发财', life: 'q999' }); const x = r.run();
  assert.equal(x.code, 4); assert.match(x.text, /没有生成网页：story\.json 有 2 处要改/); assert.match(x.text, /- life：/); assert.match(x.text, /- wish：/);
  assert.ok(!x.text.includes('flow.html'), '不能给出旧网页的地址'); assert.deepEqual(tree(r.out), before);
});
test('story.json 没写、写坏了：退出码 4，说清楚是哪种', () => {
  const a = room(base, null).run(); assert.equal(a.code, 4); assert.match(a.text, /还没有 .*story\.json/);
  const r = room(); r.put('story.json', '```json\n{}\n```'); const b = r.run(); assert.equal(b.code, 4); assert.match(b.text, /不是合格的 JSON/);
  r.put('story.json', `\ufeff${JSON.stringify(good)}`); assert.equal(r.run().code, 0, '带 BOM 的要能读');
});
test('没扫描、材料坏了、两份对不上：退出码 1，和 story.json 的问题分得开', () => {
  const a = room(null, good).run(); assert.equal(a.code, 1); assert.match(a.text, /还没有材料.*先执行 scan/);
  const r = room(), bad = (n, v, want) => { r.put('data.json', base.data); r.put('candidates.json', base.cand); if (v === undefined) fs.rmSync(path.join(r.work, n)); else r.put(n, v); for (const f of ['--no-open', '--final', '--plain'].slice(0, n === 'data.json' ? 3 : 2)) { const x = r.run(['--no-open', f]); assert.equal(x.code, 1, `${n} ${f}`); assert.match(x.text, want); assert.match(x.text, /执行 scan/); assert.ok(!fs.existsSync(r.out)); } };
  bad('data.json', '{"id":', /data\.json 读不了/); bad('data.json', '[]', /data\.json 不完整/); bad('candidates.json', undefined, /candidates\.json 不在了/); bad('candidates.json', '', /candidates\.json 读不了/); bad('candidates.json', '3', /对不上/);
  const m = clone(base); m.data.content.days.count = 99; bad('data.json', m.data, /对不上/); m.cand.quotes[0].text = '改过的话'; bad('candidates.json', m.cand, /对不上/); bad('candidates.json', { ...base.cand, id: 'other' }, /对不上/);
});
test('只要数字：不需要 story.json 和 candidates.json', () => {
  const r = room(base, null); fs.rmSync(path.join(r.work, 'candidates.json')); const x = r.run(['--plain', '--no-open']);
  assert.equal(x.code, 0, x.text); assert.ok(!r.content().order.includes('rewind')); assert.match(x.text, /倒带（没有用原话）/);
});
test('做过完整的，再说只要数字：整个输出目录里没有上一版的原话和 AI 写的话', () => {
  const r = room(); assert.equal(r.run().code, 0); fs.writeFileSync(path.join(r.out, '我的截图.jpg'), 'x'); const all = () => tree(r.dir).filter(([f]) => !/^work/.test(f)).map(([, v]) => v).join('\n'); assert.equal(r.content().order.length, 13);
  const text = (id) => base.cand.quotes.find((q) => q.id === id).text, words = [...[...good.say, good.life, good.trust.first, good.trust.then, ...good.word.quotes, 'q14'].map(text), '帮我写一张开业海报', '就这样，收工', '年度词，31 句话里有它', good.done[0].title, good.done[0].detail, good.longEnd, good.wish]; for (const w of words) assert.ok(all().includes(w), `第一版里要有：${w}`);
  const x = r.run(['--plain', '--no-open']); assert.equal(x.code, 0, x.text); assert.deepEqual(r.content().order, ['cover', 'days', 'best', 'tokens', 'weeks', 'long', 'away', 'ending']); for (const w of [...words, ...base.cand.quotes.map((q) => q.text)]) assert.ok(!all().includes(w), w);
  assert.deepEqual([r.content().summary.word, r.content().summary.done, r.content().summary.wish], [null, [], WISH]); assert.equal(fs.readFileSync(path.join(r.out, '我的截图.jpg'), 'utf8'), 'x'); assert.ok(fs.existsSync(path.join(r.work, 'story.json')), '材料和 story.json 还在，不是靠删掉它们');
});
test('--final：不合格的丢掉并说出来；整份没法用就只放数字', () => {
  const r = room(); r.put('story.json', { ...good, life: 'q999' }); assert.equal(r.run().code, 4);
  const x = r.run(['--final', '--no-open']); assert.equal(x.code, 0, x.text); assert.match(x.text, /不合格的已经丢掉：\n- life：没有 "q999"/); assert.ok(!r.content().life && r.content().word); assert.equal(x.last, path.join(r.out, 'flow.html'));
  for (const v of ['{坏的', { ...good, id: '000000000000' }, []]) { r.put('story.json', v); const y = r.run(['--final', '--no-open']); assert.equal(y.code, 0, y.text); assert.match(y.text, /这一份只有数字/); assert.ok(!r.content().rewind); }
  for (const v of [[['first']], [{ toString: 'first' }], [null]]) for (const k of ['drop', 'avoid', 'dropSessions']) { r.put('story.json', { ...good, [k]: v }); const at = `${k} ${JSON.stringify(v)}`, y = r.run(); assert.equal(y.code, 4, `${at}${y.text}`); const z = r.run(['--final', '--no-open']); assert.equal(z.code, 0, `${at}${z.text}`); assert.match(z.text, /这一份只有数字/); assert.ok(!r.content().rewind, at); }
  fs.rmSync(path.join(r.work, 'story.json')); assert.equal(r.run(['--final', '--no-open']).code, 0);
});
test('哪一页数据不对：照样做好，并提醒', () => {
  const m = clone(base); m.data.content.weeks.weeks[0][1] = null; m.data.content.away.night = []; const r = room(m), x = r.run();
  assert.equal(x.code, 0, x.text); assert.match(x.text, /提醒：每周 token、你不在时的数据不对，没有放/); assert.equal(r.content().order.length, 11);
});
test('拼某一页时脚本出错：网页照样做好，说得出少了哪页', () => {
  const f = path.join(SKILL, 'scripts', 'build.mjs'), old = fs.readFileSync(f, 'utf8'), hurt = old.replace('...TEXT.away(c.away.hours)', '...TEXT.nowhere(c.away.hours)'); assert.notEqual(hurt, old); fs.writeFileSync(f, hurt);
  try { const r = room(), x = r.run(); assert.equal(x.code, 0, x.text); assert.deepEqual(r.content().order, ORDER.filter((k) => k !== 'away')); assert.match(x.text, /没有这几页：你不在时（数据不对：.*nowhere/); assert.match(x.text, /提醒：你不在时的数据不对，没有放/); } finally { fs.writeFileSync(f, old); }
});
test('输出位置写不了：依次换下一个，说清楚用了哪个', () => {
  const r = room(); fs.mkdirSync(r.out); fs.writeFileSync(path.join(r.out, '论文.docx'), 'x');
  const cache = path.join(r.sys('home'), '.cache', '2026-ai-report'), a = r.run(); assert.equal(a.code, 0, a.text); assert.equal(a.last, path.join(cache, 'flow.html')); assert.match(a.text, /提醒：.*里有别的东西，不往里写。网页改放到/); assert.deepEqual(tree(r.out), [['论文.docx', 'x']]);
  fs.rmSync(cache, { recursive: true }); fs.writeFileSync(cache, '占着'); const b = r.run(); assert.equal(b.last, path.join(r.sys('cwd'), '2026-ai-report', 'flow.html')); assert.equal(fs.readFileSync(path.join(r.sys('cwd'), '2026-ai-report', '.gitignore'), 'utf8'), '*\n');
  fs.rmSync(path.join(r.sys('cwd'), '2026-ai-report'), { recursive: true }); fs.writeFileSync(path.join(r.sys('cwd'), '2026-ai-report'), '占着'); const c = r.run(); assert.equal(c.code, 0, c.text); assert.match(path.relative(r.sys('tmp'), c.last), /^year-2026-\w+.2026-ai-report.flow\.html$/); assert.equal(r.content(path.dirname(c.last)).days.count, 90);
  const d = r.run(['--no-open'], { TMPDIR: '/没有这个目录', TEMP: 'Z:\\没有', TMP: 'Z:\\没有' }); assert.equal(d.code, 1); assert.match(d.text, /找不到能写的文件夹：.*请允许写其中一个，或用 --out 指定/);
  assert.equal(fs.readFileSync(cache, 'utf8'), '占着');
});
test('没说材料在哪：用最新的那一份，不拿以前留下的', () => {
  const r = room(), home = path.join(r.sys('home'), '.cache', 'year-2026'), here = path.join(r.sys('cwd'), 'year-2026'), temp = path.join(r.sys('tmp'), 'year-2026-Ab12'), put = (d, n, t) => { const m = make(); Object.assign(m.data.content.days, { count: n, daily: came(n) }); seal(m); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'data.json'), JSON.stringify(m.data)); fs.writeFileSync(path.join(d, 'digest.md'), '05a0b96ceab1\n'); fs.utimesSync(path.join(d, 'data.json'), t, t); };
  const go = (env = {}) => { const x = r.run(['--plain', '--no-open'], env, ['build', '--out', r.out]); assert.equal(x.code, 0, x.text); return r.content().days.count; };
  put(home, 11, 1000); assert.equal(go(), 11); put(here, 22, 2000); assert.equal(go(), 22); put(temp, 33, 3000); assert.equal(go(), 33); put(home, 44, 4000); assert.equal(go(), 44);
  // 用户自己的同名文件夹，再新也不碰
  fs.rmSync(path.join(here, 'digest.md')); fs.writeFileSync(path.join(here, 'data.json'), '{"mine":1}'); assert.equal(go(), 44); fs.writeFileSync(path.join(here, 'digest.md'), '# 我的笔记\n'); assert.equal(go(), 44);
  { // 只有别人的同名文件夹：说还没扫描，不拿它来做
    const x = room(), own = path.join(x.sys('home'), '.cache', 'year-2026'); fs.mkdirSync(own, { recursive: true }); fs.writeFileSync(path.join(own, 'data.json'), JSON.stringify(make().data)); const y = x.run(['--plain', '--no-open'], {}, ['build', '--out', x.out]);
    assert.equal(y.code, 1); assert.match(y.text, /还没有材料，先执行 scan/); assert.ok(!fs.existsSync(path.join(x.out, 'content.js')));
  }
  // 系统临时目录大家都能写：别人放在那里的，再新也不用；Windows 问不出是谁的，就按时间挑
  put(temp, 55, 5000); assert.equal(go(), 55); const who = (code) => shim('who', `process.getuid = ${code};`); assert.equal(go(who('() => 1e9')), 44); assert.equal(go(who('undefined')), 55);
});
test('再做一次：自己的文件更新，用户放进去的东西还在', () => {
  const r = room(); r.run(); fs.writeFileSync(path.join(r.out, '我的截图.jpg'), 'x'); fs.mkdirSync(path.join(r.out, '分享')); fs.writeFileSync(path.join(r.out, '分享', 'b.txt'), 'y'); fs.writeFileSync(path.join(r.out, 'thumbs', 'mine.jpg'), 'z');
  r.put('story.json', { ...good, life: null }); const x = r.run(); assert.equal(x.code, 0, x.text);
  assert.ok(!r.content().life); for (const [f, v] of [['我的截图.jpg', 'x'], ['分享/b.txt', 'y'], ['thumbs/mine.jpg', 'z']]) assert.equal(fs.readFileSync(path.join(r.out, f), 'utf8'), v);
  assert.equal(r.run().code, 0); assert.equal(fs.readFileSync(path.join(r.out, '分享', 'b.txt'), 'utf8'), 'y', '第三次也要在'); assert.deepEqual(fs.readdirSync(r.dir).sort(), ['out put', 'sys', 'work']);
});
test('新版模板多出来的文件和用户的重名：两份都留着，并说出旧的在哪', () => {
  const r = room(); r.run(); fs.writeFileSync(path.join(r.out, 'new.js'), '用户的'); const extra = path.join(SKILL, 'assets', 'new.js'); fs.writeFileSync(extra, '我们的');
  try { const x = r.run(); assert.equal(x.code, 0); const old = /留在 (.*)$/m.exec(x.text)?.[1]; assert.ok(old, x.text); assert.equal(fs.readFileSync(path.join(old, 'new.js'), 'utf8'), '用户的'); assert.equal(fs.readFileSync(path.join(r.out, 'new.js'), 'utf8'), '我们的'); } finally { fs.rmSync(extra); }
});
test('输出目录是文件、在技能里：都不写；空文件夹可以用', () => {
  const f = room(); fs.writeFileSync(f.out, 'x'); assert.match(f.run().text, /是一个文件/); assert.equal(fs.readFileSync(f.out, 'utf8'), 'x');
  const s = f.run(['--no-open', '--out', path.join(SKILL, 'assets', 'sub')]); assert.match(s.text, /技能自己的文件夹/); assert.ok(!fs.existsSync(path.join(SKILL, 'assets', 'sub')));
  const e = room(); fs.mkdirSync(e.out); fs.writeFileSync(path.join(e.out, '.DS_Store'), ''); assert.equal(path.dirname(e.run().last), e.out);
});
test('技能里少了页面文件：退出码 1，说少了哪个，原来的网页还在', () => {
  const r = room(); r.run(); const before = tree(r.out), a = path.join(SKILL, 'assets', 'art.js'); fs.renameSync(a, `${a}.x`);
  try { const x = r.run(); assert.equal(x.code, 1); assert.match(x.text, /少了页面文件：art\.js/); assert.deepEqual(tree(r.out), before); } finally { fs.renameSync(`${a}.x`, a); }
});
test('写到一半失败：原来的网页还在，临时文件清掉', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  const r = room(); r.run(); const before = tree(r.out); fs.chmodSync(r.dir, 0o500);
  try { const x = r.run(); assert.match(x.text, /写不进/); assert.deepEqual(tree(r.out), before); } finally { fs.chmodSync(r.dir, 0o700); }
  assert.deepEqual(fs.readdirSync(r.dir).sort(), ['out put', 'sys', 'work']);
});
test('复制到一半失败：临时文件清掉，说得出原因', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  const r = room(), f = path.join(SKILL, 'assets', 'zz.js'); fs.writeFileSync(f, ''); fs.chmodSync(f, 0);
  try { const x = r.run(); assert.equal(x.code, 1); assert.match(x.text, /写不进 .*zz\.js/); assert.deepEqual(fs.readdirSync(r.dir).sort(), ['sys', 'work']); } finally { fs.rmSync(f); }
});
// 精准地让某一步改名失败。STUCK 写哪几步，WHERE 写只管哪个文件夹，空的就是全都管
const stuck = (steps, where = 'out put') => ({ ...shim('stuck', `import fs from 'node:fs'; const real = fs.renameSync;
  const step = (a, b) => (/-old$/.test(b) ? '挪开旧的' : /-old$/.test(a) ? '放回旧的' : /-old[\\\\/]/.test(a) ? '搬用户的' : '换上新的');
  fs.renameSync = (a, b) => { if (b.includes(process.env.WHERE) && process.env.STUCK.split(',').includes(step(a, b))) throw Object.assign(new Error('EPERM: ' + step(a, b)), { code: 'EPERM' }); return real(a, b); };`), STUCK: steps, WHERE: where });
const NEW = { ...good, wish: '愿第二版也好看' }, used = () => { const r = room(); r.run(); fs.writeFileSync(path.join(r.out, '我的截图.jpg'), 'x'); fs.mkdirSync(path.join(r.out, '分享')); fs.writeFileSync(path.join(r.out, '分享', 'b.txt'), 'y'); const before = tree(r.out); r.put('story.json', NEW); return { r, before, spare: path.join(r.sys('home'), '.cache', '2026-ai-report') }; };
test('换上新网页那一步失败：旧网页和用户的文件逐字节还在，新的放到别处并说清楚', () => {
  for (const steps of ['换上新的', '挪开旧的']) {
    const { r, before, spare } = used(), x = r.run(undefined, stuck(steps)); assert.equal(x.code, 0, x.text); assert.deepEqual(tree(r.out), before, steps); assert.deepEqual(fs.readdirSync(r.dir).sort(), ['out put', 'sys', 'work'], '备用的、临时的文件夹都不留');
    assert.ok(x.text.includes(`提醒：写不进 ${r.out}：EPERM: ${steps}。网页改放到 ${spare}`), x.text); assert.equal(x.last, path.join(spare, 'flow.html')); assert.equal(r.content(spare).summary.wish, NEW.wish); assert.doesNotMatch(x.text, /原来的网页现在在/);
  }
});
test('哪里都换不上：退出码 1，不给旧网页的地址，旧网页还在', () => {
  const { r, before, spare } = used(), x = r.run(undefined, stuck('换上新的', '')); assert.equal(x.code, 1); assert.match(x.text, /没有生成网页：找不到能写的文件夹：写不进 .*EPERM: 换上新的/); assert.ok(!x.text.includes('flow.html')); assert.deepEqual(tree(r.out), before); assert.deepEqual(fs.readdirSync(r.dir).sort(), ['out put', 'sys', 'work']); assert.ok(!fs.existsSync(spare));
});
test('换不上、也放不回去：说得出旧网页现在在哪，里面一个字节都不少', () => {
  for (const [where, code] of [['out put', 0], ['', 1]]) {
    const { r, before } = used(), x = r.run(undefined, stuck('换上新的,放回旧的', where)); assert.equal(x.code, code, x.text); const old = /原来的网页现在在 ([^；。\n]+)/.exec(x.text)?.[1]; assert.ok(old, x.text); assert.deepEqual(tree(old), before); assert.ok(!fs.existsSync(r.out)); assert.deepEqual(fs.readdirSync(r.dir).sort(), [path.basename(old), 'sys', 'work'].sort());
  }
});
test('新网页换上了，用户的文件搬不过来：旧文件夹整个留着，说出在哪', () => {
  const { r } = used(), x = r.run(undefined, stuck('搬用户的')); assert.equal(x.code, 0, x.text); assert.equal(r.content().summary.wish, NEW.wish); assert.equal(x.last, path.join(r.out, 'flow.html'));
  const old = /没能搬过来，留在 (.*)$/m.exec(x.text)?.[1]; assert.ok(old, x.text); assert.equal(fs.readFileSync(path.join(old, '我的截图.jpg'), 'utf8'), 'x'); assert.equal(fs.readFileSync(path.join(old, '分享', 'b.txt'), 'utf8'), 'y');
});
test('采集时的提醒跟着打印出来', () => {
  const m = clone(base); m.data.warnings = ['3 个文件读不了，数字可能偏少']; assert.match(room(m).run().text, /提醒：3 个文件读不了/);
});
test('打开浏览器：用替身验证，打不开也算做好了', { skip: process.platform === 'win32' }, () => {
  const bin = fs.mkdtempSync(path.join(TMP, 'bin-')), rec = path.join(bin, 'rec');
  const fake = (code) => { for (const n of ['open', 'xdg-open', 'gio', 'wslview', 'osascript']) fs.writeFileSync(path.join(bin, n), `#!/bin/sh\n${n === 'osascript' ? 'exit 1' : `printf '%s\\n' "$@" >> '${rec}'; exit ${code}`}\n`, { mode: 0o755 }); };
  fake(0); const r = room(), x = r.run([], { PATH: bin }); assert.equal(x.code, 0, x.text); assert.match(x.text, /已经用浏览器打开/); assert.equal(fs.readFileSync(rec, 'utf8').trim(), x.last);
  fake(1); const y = r.run([], { PATH: bin }); assert.equal(y.code, 0); assert.match(y.text, /没能自动打开/); assert.equal(y.last, x.last);
  fs.rmSync(rec); fake(0); r.put('story.json', { ...good, wish: '' }); assert.equal(r.run([], { PATH: bin }).code, 4); assert.ok(!fs.existsSync(rec), '校验没过不能打开旧网页');
});
test('打开浏览器：打不开就换下一个，打开了就停', { skip: process.platform === 'win32' }, () => {
  const APP = '/Applications/My Browser.app', page = (r) => path.join(r.out, 'flow.html');
  for (const [name, platform, has, works, app, want] of [
    ['macOS 默认浏览器打得开', 'darwin', OPENERS, 'open -a', APP, (f) => ['osascript', `open|-a|${APP}|${f}`]], ['macOS 默认浏览器打不开，换普通的 open', 'darwin', OPENERS, 'open', APP, (f) => ['osascript', `open|-a|${APP}|${f}`, `open|${f}`]], ['macOS 问不出默认浏览器', 'darwin', OPENERS, 'open', '', (f) => ['osascript', `open|${f}`]],
    ['Linux 第一个就打得开', 'linux', OPENERS, 'xdg-open,gio,wslview', '', (f) => [`xdg-open|${f}`]], ['Linux 没装 xdg-open', 'linux', ['gio', 'wslview', 'osascript'], 'gio,wslview', '', (f) => [`gio|open|${f}`]], ['WSL', 'linux', OPENERS, 'wslview', '', (f) => [`xdg-open|${f}`, `gio|open|${f}`, `wslview|${f}`]],
    ['macOS 全都打不开', 'darwin', OPENERS, '', APP, (f) => ['osascript', `open|-a|${APP}|${f}`, `open|${f}`]], ['Linux 全都打不开', 'linux', OPENERS, '', '', (f) => [`xdg-open|${f}`, `gio|open|${f}`, `wslview|${f}`]], ['一个打开命令都没有', 'linux', [], '', '', () => []],
  ]) {
    const r = room(), x = r.run([], { ...ON(platform), PATH: bin(has), WORKS: works, BROWSER_APP: app }); assert.equal(x.code, 0, `${name}：${x.text}`); assert.equal(x.last, page(r), name); assert.ok(fs.existsSync(x.last)); assert.deepEqual(x.opened, want(page(r)), name);
    assert.match(x.text, works ? /已经用浏览器打开/ : /没能自动打开浏览器，请双击/, name);
  }
});
test('说了 --no-open：正常做、--final、--plain 都不打开，也不去问默认浏览器', () => {
  const r = room(); for (const f of [[], ['--final'], ['--plain']]) { const x = r.run(['--no-open', ...f], { WORKS: 'open,open -a,xdg-open' }); assert.equal(x.code, 0, x.text); assert.deepEqual(x.opened, []); assert.doesNotMatch(x.text, /浏览器/); }
});
test('从头走一遍：scan → 写 story.json → build，两边的约定对得上', () => {
  const r = room(null, null), claude = path.join(r.dir, 'claude'), codex = path.join(r.dir, 'codex'), lines = [], day = (n) => new Date(YEAR, 2, 2 + n * 5, 10, 5);
  fs.mkdirSync(path.join(claude, 'projects', 'shop'), { recursive: true }); fs.mkdirSync(codex);
  for (let i = 0; i < 24; i++) {
    const at = (s) => new Date(+day(i) + s * 1000).toISOString(), sessionId = 'flower', say = `${LINES[i % 8]}，第 ${i + 1} 版`;
    lines.push({ type: 'user', uuid: `0000${String(i).padStart(4, '0')}-0001`, sessionId, timestamp: at(0), version: '2.1.200', entrypoint: 'cli', origin: { kind: 'human' }, message: { role: 'user', content: say } });
    lines.push({ type: 'assistant', uuid: `0000${String(i).padStart(4, '0')}-0002`, sessionId, timestamp: at(30), requestId: `r${i}`, message: { id: `m${i}`, role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: '改好了' }], usage: { input_tokens: 90000, output_tokens: 4000 } } });
  }
  fs.writeFileSync(path.join(claude, 'projects', 'shop', 'flower.jsonl'), lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  const scan = (dir) => r.run([], {}, ['scan', '--work', r.work, '--claude-dir', dir, '--codex-dir', codex, '--now', `${YEAR}-10-28T21:30`]), json = (n) => JSON.parse(fs.readFileSync(path.join(r.work, n), 'utf8'));
  const x = scan(claude); assert.equal(x.code, 0, x.text); assert.ok(x.text.includes(r.work), '要打印材料放在哪');
  const data = json('data.json'), cand = json('candidates.json'); assert.ok(cand.quotes.length > 5 && cand.quotes.every((q) => q.s), '每句原话都要带所属的对话');
  const why = clean(data).why; assert.deepEqual(Object.entries(why).filter(([, w]) => w.startsWith('数据不对')), [], '采集出来的每一页形状都对');
  r.put('story.json', { ...none, id: fs.readFileSync(path.join(r.work, 'digest.md'), 'utf8').split('\n')[0], say: cand.quotes.map((q) => q.id).slice(0, 75) });
  const y = r.run(); assert.equal(y.code, 0, y.text); const c = r.content(); assert.equal(c.days.count, 24); assert.ok(c.order.includes('rewind') && c.order.includes('tokens'));
  r.put('story.json', { ...none, id: data.id, say: [], dropSessions: [cand.longest?.session || cand.quotes[0].s] }); const z = r.run(); assert.equal(z.code, 0, z.text); assert.ok(!LINES.some((l) => JSON.stringify(r.content()).includes(l)), '整场去掉以后，一句原话都不剩');
  const empty = path.join(r.dir, 'empty'); fs.mkdirSync(path.join(empty, 'projects'), { recursive: true }); const e = scan(empty); assert.equal(e.code, 0, e.text); assert.match(e.text, /没有找到/);
  const b = r.run(['--plain', '--no-open']); assert.equal(b.code, 0, b.text); assert.deepEqual(r.content().order, ['cover', 'ending']); assert.match(r.content().ending.line, /还没有 2026 年的记录/);
});
test('命令写错：退出码 2', () => {
  const cli = (...a) => room(null, null).run([], {}, a);
  for (const [a, want] of [[[], /要写 scan 或 build/], [['make'], /没有 make/], [['build', '--plian'], /不认识 --plian/], [['build', '--out'], /--out 后面要写目录/], [['build', '--out', '--plain'], /--out 后面要写目录/], [['build', '--now', '2026-01-01'], /不认识 --now/], [['scan', '--now', '昨天'], /不是时间/], [['build', 'x'], /不认识 x/]]) {
    const r = cli(...a); assert.equal(r.code, 2, a.join(' ')); assert.match(r.err, want);
  }
});
test('参数写成 --名字=内容，带空格、中文、~：放到对的地方，按写的时间截止', () => {
  const r = room(null, null), home = r.sys('home'), cwd = r.sys('cwd'); for (const d of ['claude/projects/shop', 'codex']) fs.mkdirSync(path.join(cwd, d), { recursive: true });
  const say = (uuid, at, content) => JSON.stringify({ type: 'user', uuid, sessionId: 's', timestamp: new Date(at).toISOString(), version: '2.1.200', entrypoint: 'cli', origin: { kind: 'human' }, message: { role: 'user', content } });
  fs.writeFileSync(path.join(cwd, 'claude', 'projects', 'shop', 's.jsonl'), `${say('a1', `${YEAR}-12-28T17:44`, '截止前说的话')}\n${say('a2', `${YEAR}-12-28T17:46`, '截止后说的话')}\n`);
  const work = path.join(home, '年度 材料'), out = path.join(cwd, '中文 输出');
  const a = r.run([], {}, ['scan', '--work=~/年度 材料', '--claude-dir=claude', '--codex-dir', 'codex', `--now=${YEAR}-12-28T17:45`]); assert.equal(a.code, 0, a.text); assert.ok(a.text.includes(`材料在 ${work}`), a.text);
  const data = fs.readFileSync(path.join(work, 'data.json'), 'utf8'); assert.equal(JSON.parse(data).cutoff, `${YEAR}-12-28 17:45`); assert.equal(JSON.parse(data).content.days.count, 1); assert.ok(!fs.readFileSync(path.join(work, 'digest.md'), 'utf8').includes('截止后'));
  for (const args of [['--work=~/年度 材料', '--out=中文 输出'], ['--work', '~/年度 材料', '--out', '中文 输出']]) { fs.rmSync(out, { recursive: true, force: true }); const b = r.run(['--plain', '--no-open'], {}, ['build', ...args]); assert.equal(b.code, 0, b.text); assert.equal(b.last, path.join(out, 'flow.html')); assert.equal(r.content(out).days.count, 1); }
  assert.deepEqual(fs.readdirSync(home), ['年度 材料'], '不能建出一个叫 ~ 的文件夹'); assert.deepEqual(fs.readdirSync(cwd).sort(), ['claude', 'codex', '中文 输出'].sort());
});
test('开关后面多写了内容、该写的没写：退出码 2，说清楚是哪个，什么都不写、不打开', () => {
  for (const [args, want] of [[['build', '--plain=false'], /--plain 后面不带内容/], [['build', '--no-open=1'], /--no-open 后面不带内容/], [['build', '--final='], /--final 后面不带内容/], [['build', '--work='], /--work 后面要写目录/], [['build', '--work', ''], /--work 后面要写目录/], [['build', '--out='], /--out 后面要写目录/], [['scan', '--claude-dir='], /--claude-dir 后面要写目录/], [['scan', '--now='], /--now 后面要写时间/], [['scan', '--now'], /--now 后面要写时间/], [['scan', '--plain'], /scan 不认识 --plain/]]) {
    const r = room(), before = tree(r.work), x = r.run([], { WORKS: 'open,xdg-open' }, args); assert.equal(x.code, 2, args.join(' ')); assert.match(x.text, want); assert.match(x.text, /用法：/); assert.deepEqual(x.opened, []);
    assert.deepEqual(tree(r.work), before); for (const d of ['home', 'cwd', 'tmp']) assert.deepEqual(fs.readdirSync(r.sys(d)), [], `${args.join(' ')} 往 ${d} 里写了东西`);
  }
});
test('Node 太旧：两步都退 1，说要装哪个版本；18 可以用', () => {
  const as = (v) => ({ ...shim('version', "Object.defineProperty(process, 'versions', { value: { ...process.versions, node: process.env.NODE_AS } });"), NODE_AS: v });
  for (const cmd of ['scan', 'build']) { const x = room().run([], as('17.9.1'), [cmd]); assert.equal(x.code, 1); assert.match(x.text, /^失败：Node 17\.9\.1 太旧，装 22\.15 以上/); }
  const x = room().run(undefined, as('18.0.0')); assert.equal(x.code, 0, x.text);
});
test('脚本自己出错：退出码 1，把报错打出来，不说成是 story.json 的问题', () => {
  const f = path.join(SKILL, 'scripts', 'build.mjs'), old = fs.readFileSync(f, 'utf8'), hurt = old.replace('const order = ORDER.filter(', 'const order = ORDER.nowhere('); assert.notEqual(hurt, old); fs.writeFileSync(f, hurt);
  try { const r = room(), x = r.run(); assert.equal(x.code, 1); assert.match(x.text, /没有生成网页，脚本出错了：TypeError: .*nowhere/); assert.doesNotMatch(x.text, /story\.json/); assert.ok(!fs.existsSync(r.out)); } finally { fs.writeFileSync(f, old); }
});
test('整场不用时，分出去那支的首句、末句、做好了那句，短的整句抄进来也拦', () => {
  const T = '抽奖页先别说', side = { title: '', first: '', last: '', end: '' }, go = (more) => check((s, k) => { Object.assign(k.cand.sessions[0], more); s.dropSessions = ['s1']; s.done = [{ title: '备货不再靠猜', detail: `${T}，都能玩`, evidence: ['s2'] }]; });
  for (const more of [{ last: T }, { sides: [{ ...side, first: T }] }, { sides: [{ ...side, last: T }] }, { sides: [{ ...side, doneSaid: `04-08 ${T}` }] }]) assert.equal(go(more).length, 1, JSON.stringify(more));
});
