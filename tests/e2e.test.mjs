// 从用户会走的入口，把整条路走一遍：run.mjs scan → AI 写 story.json → run.mjs build。
// 每个用例是一台虚构的电脑：家目录是临时的，目录参数一个不传，读哪里、写哪里全由脚本自己定。人物、句子、数字全是编的。
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skill', 'scripts'), TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), '2026-e2e-test-')));
const open = (d) => { try { fs.chmodSync(d, 0o700); for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) open(path.join(d, e.name)); } catch { /* 没有就算了 */ } };
test.after(() => { open(TMP); fs.rmSync(TMP, { recursive: true, force: true }); });
// Mac 上走用户真正走的 run.sh（系统自带的脚本程序）；YEAR_RUN=node 时改用 Node 跑同一套
const VIA_NODE = process.env.YEAR_RUN === 'node' || process.platform !== 'darwin', ENTRY = VIA_NODE ? [process.execPath, path.join(SCRIPTS, 'run.mjs')] : ['/bin/bash', path.join(SCRIPTS, 'run.sh')];
const POSIX = process.platform !== 'win32' && process.getuid?.() !== 0;

let seq = 0; const uid = () => `${(++seq).toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`, iso = (t) => new Date(t).toISOString();
const at = (day, h = 10, m = 0) => `2026-${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+08:00`;
const human = (sid, t, text) => ({ type: 'user', uuid: uid(), timestamp: iso(t), sessionId: sid, version: '2.1.200', entrypoint: 'cli', origin: { kind: 'human' }, message: { role: 'user', content: text } });
const ai = (sid, t, text, n = 90000) => ({ type: 'assistant', uuid: uid(), timestamp: iso(t), sessionId: sid, requestId: uid(), message: { id: uid(), model: 'claude-opus-5-5', content: [{ type: 'text', text }], usage: { input_tokens: n, output_tokens: 2000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
const cx = {
  meta: (id, t) => ({ timestamp: iso(t), type: 'session_meta', payload: { id, source: 'cli', originator: 'codex-tui', thread_source: 'user' } }), turn: (t) => ({ timestamp: iso(t), type: 'turn_context', payload: { model: 'gpt-6.1-sol' } }),
  human: (t, text) => ({ timestamp: iso(t), type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ type: 'text', text }] } } }), ai: (t, text) => ({ timestamp: iso(t), type: 'event_msg', payload: { type: 'item_completed', item: { type: 'AgentMessage', content: [{ type: 'text', text }] } } }),
  spent: (t, total) => { const u = { input_tokens: total, output_tokens: 1000, cached_input_tokens: 0, total_tokens: total + 1000 }; return { timestamp: iso(t), type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: u, last_token_usage: u } } }; },
};
const ZH = ['先别改，先告诉我为什么', '这个颜色再暖一点', '跑通了！我先去吃碗面', '能不能一页打印完', '再短一点，像人说话', '你确定吗？再算一遍', '这张价签看不清', '就用这一版'];
const EN = ['Tell me why before you change it', 'Make it a little warmer', 'It works! Going for noodles', 'Can this fit on one page', 'Shorter, like a person wrote it', 'Are you sure? Check once more', 'I cannot read this label', 'Ship this version'];
const DAYS = Array.from({ length: 24 }, (_, i) => `${String(3 + Math.floor(i / 3)).padStart(2, '0')}-${String(3 + (i % 3) * 9).padStart(2, '0')}`); // 3 月到 10 月，每月三天
// 一个人一年的记录：每天一场，每场三句
const claudeYear = (say = ZH, tag = '版') => Object.fromEntries(DAYS.map((d, i) => { const s = `shop-${tag}-${i}`; return [`projects/-home-lin/${s}.jsonl`, [0, 1, 2].flatMap((k) => [human(s, at(d, 10 + k), `${say[(i + k) % 8]}，${tag}${i + 1}`), ai(s, at(d, 10 + k, 5), '改好了')])]; }));
const codexYear = (say = ZH, tag = '稿') => Object.fromEntries(DAYS.map((d, i) => { const id = `codex-${tag}-${i}`; return [`sessions/2026/${d.replace('-', '/')}/rollout-${id}.jsonl`, [cx.meta(id, at(d, 15)), cx.turn(at(d, 15)), ...[0, 1, 2].flatMap((k) => [cx.human(at(d, 15, 1 + k * 5), `${say[(i + k) % 8]}，${tag}${i + 1}`), cx.ai(at(d, 15, 3 + k * 5), '改好了')]), cx.spent(at(d, 15, 20), 80000)]]; }));

// files：相对家目录的路径 → 一组行。env 里的 HOME 换成这台虚构电脑的
function computer(files, { name = `用户 ${++seq}`, env = {}, cwd } = {}) {
  const home = path.join(TMP, name); fs.mkdirSync(home, { recursive: true });
  const put = (o) => { for (const [f, body] of Object.entries(o)) { const p = path.join(home, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof body === 'string' ? body : body.map((x) => `${JSON.stringify(x)}\n`).join('')); } }; put(files);
  const tmp = path.join(home, 'tmp'), here = cwd ? path.join(home, cwd) : home; fs.mkdirSync(tmp); fs.mkdirSync(here, { recursive: true });
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|CODEX)/.test(k)));
  const run = (...a) => { const r = spawnSync(ENTRY[0], [ENTRY[1], ...a], { cwd: here, encoding: 'utf8', timeout: 60000, env: { ...clean, HOME: home, USERPROFILE: home, TMPDIR: tmp, TEMP: tmp, TMP: tmp, TZ: 'Asia/Shanghai', ...env } }); return { code: r.status, out: r.stdout, text: r.stdout + r.stderr }; };
  const work = path.join(home, '.cache', 'year-2026'), report = path.join(home, '2026-ai-report');
  const json = (n, d = work) => JSON.parse(fs.readFileSync(path.join(d, n), 'utf8')), content = (d = report) => JSON.parse(fs.readFileSync(path.join(d, 'content.js'), 'utf8').replace(/^window\.CONTENT=/, '').replace(/;\s*$/, ''));
  return { home, put, run, work, report, json, content, scan: (now = '2026-11-02T21:30', ...a) => run('scan', '--now', now, ...a), build: (...a) => run('build', '--no-open', ...a) };
}
const texts = (x, k) => (typeof x === 'string' ? (k === 'cost' ? [] : [x]) : x && typeof x === 'object' ? Object.entries(x).flatMap(([n, v]) => texts(v, n)) : []); // 页面上所有的字；没有费用时 cost 是空的
const under = (o, dir) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`${dir}/${k}`, v]));
// 一个老实的 AI：照说明把能选的都选上
function story(pc, more = {}, dir) {
  const cand = pc.json('candidates.json', dir), id = fs.readFileSync(path.join(dir || pc.work, 'digest.md'), 'utf8').split('\n')[0], months = new Map(); for (const q of cand.quotes) (months.get(q.day.slice(0, 7)) || months.set(q.day.slice(0, 7), []).get(q.day.slice(0, 7))).push(q.id);
  const say = [...months.values()].flatMap((l) => l.slice(0, 4)).slice(0, 75), w = cand.words[0], s = cand.sessions[0];
  const v = { id, say, done: s ? [{ title: '价签一眼就能看清', detail: '客人不用再问多少钱', evidence: [s.id] }] : [], longEnd: null, life: null, word: w ? { id: w.id, quotes: [] } : null, trust: null, wish: '愿新的一年，花开得比订单还快', avoid: [], drop: [], dropSessions: [], ...more };
  fs.writeFileSync(path.join(dir || pc.work, 'story.json'), JSON.stringify(v)); return cand;
}
const tree = (d) => fs.readdirSync(d, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath || e.path, e.name)).sort();
const print = (d) => crypto.createHash('sha1').update(tree(d).map((f) => `${f} ${fs.statSync(f).mtimeMs} ${fs.readFileSync(f).toString('base64')}`).join('\n')).digest('hex');
const everything = (...dirs) => dirs.flatMap(tree).filter((f) => /\.(md|json|js)$/.test(f) && !/(art|share|styles|guard)\.js$/.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');

// ---------- 不同的人 ----------
const PEOPLE = {
  '只用 Claude': [under(claudeYear(), '.claude'), ['Claude']], '只用 Codex': [under(codexYear(), '.codex'), ['Codex']], '两个都用': [{ ...under(claudeYear(), '.claude'), ...under(codexYear(), '.codex') }, ['Claude', 'Codex']],
  '只说英文': [{ ...under(claudeYear(EN, 'v'), '.claude'), ...under(codexYear(EN, 'n'), '.codex') }, ['Claude', 'Codex']], '用了好几套 Codex 配置': [{ ...under(codexYear(), '.codex'), ...under(codexYear(EN, 'n'), '.codex-work') }, ['Codex']],
};
for (const [who, [files, tools]] of Object.entries(PEOPLE)) test(`${who}：从头走到网页，一个目录参数都不用写`, () => {
  const pc = computer(files), before = print(path.join(pc.home, tools[0] === 'Codex' ? '.codex' : '.claude')), a = pc.scan(); assert.equal(a.code, 0, a.text); assert.ok(a.out.includes(pc.work), '要打印材料放在哪'); assert.doesNotMatch(a.text, /提醒/);
  story(pc); const b = pc.build(); assert.equal(b.code, 0, b.text); assert.equal(b.out.trim().split('\n').at(-1).includes(path.join(pc.report, 'flow.html')), true, b.out);
  const c = pc.content(); assert.deepEqual(c.tools, tools); assert.equal(c.days.count, 24); assert.equal(c.rewind.total, 72 * Object.keys(files).length / 24);
  for (const k of ['cover', 'rewind', 'days', 'best', 'tokens', 'weeks', 'done', 'ending']) assert.ok(c.order.includes(k), `少了 ${k}`); assert.equal(c.order[0], 'cover'); assert.equal(c.order.at(-1), 'ending');
  if (tools.length === 1) assert.ok(!JSON.stringify(c).includes(tools[0] === 'Claude' ? 'Codex' : 'Claude'), '页面里提到了没用过的那个工具');
  assert.equal(print(path.join(pc.home, tools[0] === 'Codex' ? '.codex' : '.claude')), before, '原来的对话记录一个字节都不能动');
});

const FEW = {
  '一条记录都没有，两个目录也没有': [{}, ['cover', 'ending'], /没有 2026 年的记录/], '装了但没用过': [{ '.claude/settings.json': '{}', '.codex/config.toml': '' }, ['cover', 'ending'], /没有 2026 年的记录/],
  '只有去年的记录': [{ '.claude/projects/p/a.jsonl': [human('a', '2025-05-06T10:00:00+08:00', ZH[0]), ai('a', '2025-05-06T10:01:00+08:00', '好')] }, ['cover', 'ending'], /没有 2026 年的记录/],
  '只说过一句话': [{ '.claude/projects/p/a.jsonl': [human('a', at('05-06'), ZH[0])] }, ['cover', 'days', 'ending'], null], '记录全是坏的': [{ '.claude/projects/p/a.jsonl': '{"type":"user","mess\n{{{\n' }, ['cover', 'ending'], /没有读到 2026 年的记录/],
};
for (const [who, [files, order, say]] of Object.entries(FEW)) test(`${who}：照样有网页，不出现 0 和空话`, () => {
  const pc = computer(files), a = pc.scan(); assert.equal(a.code, 0, a.text); const b = pc.build('--plain'); assert.equal(b.code, 0, b.text);
  const c = pc.content(); assert.deepEqual(c.order, order); if (say) assert.match(c.ending.line, say); assert.doesNotMatch(texts(c).join('\n'), /undefined|NaN|null|\[object|^0$|^$/m);
});

// 一份都没读到的几种：照说明走，不写 story.json、不加 --plain。真的没有，和有却读不了，网页上要说得不一样
const deny = (...dirs) => (pc) => dirs.forEach((d) => fs.chmodSync(path.join(pc.home, d), 0)), oldNode = path.join(TMP, 'old-node.cjs'); fs.writeFileSync(oldNode, "delete require('zlib').createZstdDecompress;"); // 装成不会解压的旧 Node
const NONE = {
  '两个工具都没有记录': [{ '.claude/settings.json': '{}' }, {}, null, null], '唯一的记录文件坏了': [{ '.claude/projects/p/a.jsonl': '{"type":"user","mess\n{{{\n' }, {}, null, /有 2 行记录是坏的/],
  '突然断电，记录文件里全是空的': [{ '.codex/sessions/2026/05/06/rollout-a.jsonl': '\0'.repeat(4096) }, {}, null, null, true],
  '所有记录都没有权限读': [{ ...under(claudeYear(), '.claude'), ...under(codexYear(), '.codex') }, {}, deny('.claude/projects', '.codex/sessions'), /Claude 有 1 个[^\n]*没有权限[^]*Codex 有 1 个[^\n]*没有权限/],
  'Node 太旧，记录又都压缩过': [Object.fromEntries(['a', 'b', 'c'].map((x) => [`.codex/sessions/2026/05/06/rollout-${x}.jsonl.zst`, 'x'])), { NODE_OPTIONS: `--require=${oldNode}` }, null, /Codex 有 3 个[^\n]*Node [\d.]+ 读不了，装 22\.15 以上/],
};
for (const [who, [files, env, before, told, quiet]] of Object.entries(NONE)) test(`${who}：不用写 story.json 就做得出来，只有封面和结尾，没有和没读到分得开`, { skip: (!!before && !POSIX) || (!!env.NODE_OPTIONS && !VIA_NODE) }, () => {
  const pc = computer(files, { env }); before?.(pc); const a = pc.scan(), lost = !!told || !!quiet, digest = fs.readFileSync(path.join(pc.work, 'digest.md'), 'utf8'); assert.equal(a.code, 0, a.text); assert.match(a.out, lost ? /^没有读到 2026 年的记录/ : /^没有找到 2026 年的记录/); assert.match(digest, lost ? /^没有读到/m : /^没有找到/m);
  const b = pc.build(); assert.equal(b.code, 0, b.text); const c = pc.content(); assert.deepEqual(c.order, ['cover', 'ending']); assert.match(c.ending.line, lost ? /^这次没有读到 2026 年的记录/ : /^这台电脑上还没有 2026 年的记录/);
  for (const t of [a.text, digest, b.text]) if (told) assert.match(t, told); else assert.doesNotMatch(t, /提醒：(Claude|Codex|有)/); // 少了什么、怎么补，三处都要说
  if (lost) assert.doesNotMatch(a.text + digest + b.text + JSON.stringify(c), /没有找到|还没有/); assert.doesNotMatch(texts(c).join('\n'), /undefined|NaN|null|\[object|^0$|^$/m);
});

// ---------- 时间 ----------
test('过了年才跑：1 月的话不算，十二月最后一天算，封面还是 2026', () => {
  const pc = computer({ ...under(claudeYear(), '.claude'), '.claude/projects/p/eve.jsonl': [human('eve', at('12-31', 23, 58), '赶在今年最后一刻，再改一次'), ai('eve', at('12-31', 23, 59), '好')], '.claude/projects/p/new.jsonl': [human('new', '2027-01-01T00:01:00+08:00', '新年第一句'), human('new', '2027-01-03T10:00:00+08:00', '这是明年的话')] });
  assert.equal(pc.scan('2027-01-05T10:00').code, 0); story(pc); const b = pc.build(); assert.equal(b.code, 0, b.text); const c = pc.content(), all = everything(pc.work, pc.report);
  assert.equal(c.cover.year, '2026'); assert.equal(c.ending.year, '2027'); assert.equal(c.to, '2026-12-31'); assert.equal(c.rewind.total, 73); assert.equal(c.days.daily[364], 1); assert.doesNotMatch(all, /新年第一句|这是明年的话/);
});

// ---------- 再来一次 ----------
test('再跑一次：旧的 story.json 不会被拿来用，网页换成新的，用户放进去的东西还在', () => {
  const pc = computer(under(claudeYear(), '.claude')); pc.scan(); story(pc, { wish: '愿第一次的愿望都实现' }); assert.equal(pc.build().code, 0); fs.writeFileSync(path.join(pc.report, '我的笔记.txt'), '别删');
  pc.put({ '.claude/projects/p/more.jsonl': [human('more', at('11-01'), '又想到一个新点子')] }); assert.equal(pc.scan().code, 0); assert.ok(fs.existsSync(path.join(pc.work, 'story.last.json')));
  const no = pc.build(); assert.equal(no.code, 4, no.text); assert.match(no.text, /story\.json/); assert.equal(pc.content().rewind.total, 72, '没做成时，原来的网页要还在');
  fs.renameSync(path.join(pc.work, 'story.last.json'), path.join(pc.work, 'story.json')); const old = pc.build(); assert.equal(old.code, 4); assert.match(old.text, /编号对不上/);
  story(pc); assert.equal(pc.build().code, 0); const c = pc.content(); assert.equal(c.rewind.total, 73); assert.doesNotMatch(JSON.stringify(c), /第一次的愿望/); assert.equal(fs.readFileSync(path.join(pc.report, '我的笔记.txt'), 'utf8'), '别删');
});

test('AI 怎么都填不对：--final 一定做得出来；用户只要数字：一句原话都没有', () => {
  const pc = computer(under(claudeYear(), '.claude')); pc.scan(); story(pc, { say: ['q9999'], done: 'x', wish: '加油' }); assert.equal(pc.build().code, 4); const f = pc.build('--final'); assert.equal(f.code, 0, f.text); assert.ok(pc.content().order.length >= 5);
  assert.equal(pc.build('--plain').code, 0); const t = JSON.stringify(pc.content()); for (const x of ZH) assert.ok(!t.includes(x), x); assert.equal(pc.content().rewind, undefined);
});

// ---------- 目录 ----------
test('改过配置目录的：CLAUDE_CONFIG_DIR、CODEX_HOME 指到的要读，以前留在默认位置的也读', () => {
  const name = '换了位置', pc = computer({ ...under(claudeYear(), '我的 claude'), ...under(codexYear(), 'x codex'), ...under(claudeYear(EN, 'old'), '.claude'), ...under(codexYear(EN, 'old'), '.codex') }, { name, env: { CLAUDE_CONFIG_DIR: path.join(TMP, name, '我的 claude'), CODEX_HOME: path.join(TMP, name, 'x codex') } });
  const a = pc.scan(); assert.equal(a.code, 0, a.text); assert.ok(a.out.includes('我的 claude') && a.out.includes('x codex')); assert.ok(a.out.includes('.claude') && a.out.includes('.codex')); assert.equal(pc.json('data.json').content.rewind.total, 288); assert.match(everything(pc.work), /Tell me why/);
});

test('默认位置写不了：两步都自己换地方，第二步认得第一步换到了哪，还会提醒别提交到仓库', { skip: !POSIX }, () => {
  const pc = computer(under(claudeYear(), '.claude'), { cwd: '我的 项目' }); fs.mkdirSync(path.join(pc.home, '.cache'), { mode: 0o500 }); fs.chmodSync(pc.home, 0o500);
  const a = pc.scan(), work = path.join(pc.home, '我的 项目', 'year-2026'); assert.equal(a.code, 0, a.text); assert.ok(a.out.includes(work), a.out); assert.doesNotMatch(a.text, /--work/, '没用过的参数不要提'); assert.equal(fs.readFileSync(path.join(work, '.gitignore'), 'utf8'), '*\n');
  story(pc, {}, work); const b = pc.build(), report = path.join(pc.home, '我的 项目', '2026-ai-report'); assert.equal(b.code, 0, b.text); assert.ok(b.out.includes(report), b.out); assert.equal(pc.content(report).rewind.total, 72);
});

test('只剩系统临时目录能写：也做得出来', { skip: !POSIX }, () => {
  const pc = computer(under(claudeYear(), '.claude'), { cwd: '只读' }); fs.mkdirSync(path.join(pc.home, '.cache'), { mode: 0o500 }); fs.chmodSync(path.join(pc.home, '只读'), 0o500); fs.chmodSync(pc.home, 0o500);
  const a = pc.scan(); assert.equal(a.code, 0, a.text); const [dir] = fs.readdirSync(path.join(pc.home, 'tmp')).filter((x) => x.startsWith('year-2026-')); assert.ok(dir && a.out.includes(dir)); story(pc, {}, path.join(pc.home, 'tmp', dir)); const b = pc.build(); assert.equal(b.code, 0, b.text);
  const file = /\S*2026-ai-report\/flow\.html/.exec(b.out.split('\n').filter((l) => l.includes('flow.html')).at(-1))[0]; assert.ok(tree(path.join(pc.home, 'tmp')).some((f) => f.endsWith(file.split('/tmp/').at(-1))), file);
});

test('一处都写不了：两步都退 1，说清楚试过哪里、怎么办，不留半份', { skip: !POSIX }, () => {
  const pc = computer(under(claudeYear(), '.claude'), { cwd: '只读' }); pc.scan('2026-11-02T21:30', '--work', path.join(pc.home, 'keep')); for (const d of ['只读', 'tmp']) fs.chmodSync(path.join(pc.home, d), 0o500); fs.mkdirSync(path.join(pc.home, '.cache'), { mode: 0o500 }); fs.chmodSync(pc.home, 0o500);
  const a = pc.scan(); assert.equal(a.code, 1); assert.match(a.text, /没有地方能写/); const b = pc.build('--plain', '--work', path.join(pc.home, 'keep')); assert.equal(b.code, 1, b.text); assert.match(b.text, /没有生成网页/); assert.ok(!fs.existsSync(pc.report));
});

test('读不了其中一个工具：另一个照做，提醒一路带到最后', { skip: !POSIX }, () => {
  const pc = computer({ ...under(claudeYear(), '.claude'), ...under(codexYear(), '.codex') }); fs.chmodSync(path.join(pc.home, '.codex', 'sessions'), 0);
  const a = pc.scan(); assert.equal(a.code, 0, a.text); assert.match(a.text, /提醒.*\.codex.*没有权限/); story(pc); const b = pc.build(); assert.equal(b.code, 0, b.text); assert.match(b.text, /\.codex.*没有权限/); assert.equal(pc.content().rewind.total, 72);
});

test('读不了 Claude、Codex 正常：照做 Codex 的，页面里不提 Claude，提醒带到最后', { skip: !POSIX }, () => {
  const pc = computer({ ...under(claudeYear(), '.claude'), ...under(codexYear(), '.codex') }); fs.chmodSync(path.join(pc.home, '.claude', 'projects'), 0);
  const a = pc.scan(); assert.equal(a.code, 0, a.text); assert.match(a.text, /提醒.*\.claude.*没有权限/); story(pc); const b = pc.build(); assert.equal(b.code, 0, b.text); assert.match(b.text, /\.claude.*没有权限/); const c = pc.content(); assert.equal(c.rewind.total, 72); assert.doesNotMatch(JSON.stringify(c), /Claude/);
});

test('Node 太旧：没压缩的照算，压缩过的说清楚少了几个', { skip: !VIA_NODE }, () => {
  const pc = computer({ ...under(claudeYear(), '.claude'), '.codex/sessions/2026/05/06/rollout-a.jsonl.zst': 'x', '.codex/archived_sessions/rollout-b.jsonl.zst': 'x' }, { env: { NODE_OPTIONS: `--require=${oldNode}` } });
  const a = pc.scan(); assert.equal(a.code, 0, a.text); story(pc); const b = pc.build(); assert.equal(b.code, 0, b.text); assert.equal(pc.content().rewind.total, 72); for (const x of [a, b]) assert.match(x.text, /Codex 有 2 个文件或目录没读到，数字可能偏少.*22\.15 以上/);
});

// ---------- 隐私 ----------
test('埋下的私事、名字、密钥、号码：不管 AI 怎么选，材料和网页里一处都没有', () => {
  const key = 'sk-ant-api03-Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2Rr1', phone = '13900001234', mail = 'lin.shop@example.org', secret = [
    ['kid', ['小满发烧了，要带她去医院', '今天先不弄了']], ['sad', ['我妈确诊了，怎么办', '能不能帮我查查']], ['key', [`把 ${key} 配进去`, `电话 ${phone}，邮箱 ${mail}`, 'export API_TOKEN=Qwer7788Tyui9900Opas']], ['name', ['跟张晓雯说一声，明天再弄', '周建国确认了']],
  ];
  const files = Object.fromEntries(secret.map(([n, list], i) => [`.claude/projects/p/${n}.jsonl`, list.flatMap((t, k) => [human(n, at(DAYS[i * 5], 20, k * 3), t), ai(n, at(DAYS[i * 5], 20, k * 3 + 1), `好的，关于「${t}」`)])]));
  const pc = computer({ ...under(claudeYear(), '.claude'), ...files }); assert.equal(pc.scan().code, 0); const cand = pc.json('candidates.json');
  const bad = new RegExp([key.slice(0, 16), 'Qwer7788', phone, mail.split('@')[0], '发烧', '确诊', '医院', '晓雯', '建国'].join('|'));
  assert.doesNotMatch(fs.readFileSync(path.join(pc.work, 'digest.md'), 'utf8'), bad); assert.doesNotMatch(JSON.stringify([cand.quotes, cand.sessions, cand.words]), bad);
  fs.writeFileSync(path.join(pc.work, 'story.json'), JSON.stringify({ id: cand.id, say: cand.quotes.map((q) => q.id).slice(0, 75), done: [{ title: `替张晓雯配好 ${phone}`, detail: '小满发烧那天做的', evidence: [cand.sessions[0].id] }], longEnd: null, life: null, word: null, trust: null, wish: '愿小满不再发烧', avoid: [], drop: [], dropSessions: [] }));
  assert.equal(pc.build().code, 4); assert.equal(pc.build('--final').code, 0); assert.doesNotMatch(everything(pc.report), bad);
});

test('材料和网页只有自己能打开', { skip: !POSIX }, () => {
  const pc = computer(under(claudeYear(), '.claude')); pc.scan(); story(pc); pc.build();
  for (const d of [pc.work, pc.report]) assert.equal(fs.statSync(d).mode & 0o077, 0, `${d} 别人也能进`); for (const f of tree(pc.work).filter((x) => !x.endsWith('story.json'))) assert.equal(fs.statSync(f).mode & 0o077, 0, `${f} 别人也能读`);
});

test('脚本不联网；能起的别的程序就那几个', () => {
  const src = (f) => fs.readFileSync(path.join(SCRIPTS, f), 'utf8'), WIN = ['run.ps1', 'win.html']; // Windows 那两个文件在本机两头通信，另外看
  for (const f of fs.readdirSync(SCRIPTS).filter((x) => !WIN.includes(x))) assert.doesNotMatch(src(f), /from '(node:)?(https?|http2|net|tls|dgram|dns)'|\bfetch\(|XMLHttpRequest|new WebSocket|NSURLSession|dataWithContentsOfURL/, f);
  assert.deepEqual([...new Set([...src('year.js').matchAll(/\btask\(('[^']+'|\w+)/g)].map((m) => m[1]))].sort(), ["'/bin/ps'", "'/usr/bin/env'", "'/usr/bin/osascript'", 'JSC', 'cmd'], 'Mac 上只起这几个：查内存、打开浏览器、帮忙读文件');
  for (const f of WIN) assert.doesNotMatch(src(f).replace(/https?:\/\/(127\.0\.0\.1|www\.microsoft\.com)/g, ''), /https?:\/\/[\w$]|Invoke-WebRequest|Net\.WebClient|DownloadFile|DownloadString|0\.0\.0\.0|IPAddress\]::Any\b/i, f);
});
// 有的技能平台上架前会机器扫一遍，这几样有一处就不让过。真的不该有，也顺手挡住看着像的
const RISKY = [[/Function\s*\(/, '拼出来再执行的代码'], [/\beval\b/, '拼出来再执行的代码'], [/unsafe-eval|importScripts/, '拼出来再执行的代码'], [/child_process|(^|[^.\w])exec\s*\(/m, '执行外部命令'], [/(A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/, '像 AWS 密钥（图片编码里也可能碰巧出现，无损重存一次就没了）'], [/:\/\/[^\s/:@"'`]+:[^\s@/"'`]+@/, '带密码的地址']];
test('技能里没有拼出来再执行的代码、外部命令和像密钥的东西', () => {
  for (const [bad, i] of [['new Function("x")', 0], ['(0, eval)(x)', 1], ["import { spawn } from 'node:child_process'", 3], [' exec(t)', 3], [`AKIA${'A'.repeat(16)}`, 4], [`mysql://a:${'b'}@c`, 5]]) assert.match(bad, RISKY[i][0]);
  const root = path.resolve(SCRIPTS, '..'), files = fs.readdirSync(root, { recursive: true }).filter((x) => /\.(m?js|html|sh|ps1|md|svg)$/.test(x)); assert.ok(files.length > 15);
  for (const f of files) for (const [re, what] of RISKY) { const m = re.exec(fs.readFileSync(path.join(root, f), 'utf8')); assert.ok(!m, `${f}：${what} ${m?.[0].slice(0, 12)}`); }
});

// ---------- 说了不放的，绕一圈也不能回来 ----------
const plan = (t) => ({ '.claude/projects/p/plan.jsonl': t.flatMap((x, k) => [human('plan', at('05-07', 20, k * 3), x), ai('plan', at('05-07', 20, k * 3 + 1), '记下了')]) });
test('整场不用的对话：AI 又把里面的话写成「做成的事」和祝愿，--final 以后网页里一处都没有', () => {
  const pc = computer({ ...under(claudeYear(), '.claude'), ...plan(['春季活动先往后推两周', '海报上的日期都要换', '周五之前别往外说这件事']) }); assert.equal(pc.scan().code, 0);
  const cand = pc.json('candidates.json'), s = cand.quotes.find((q) => q.text === '春季活动先往后推两周').s, other = cand.sessions.find((x) => x.id !== s).id, done = (title, detail) => ({ title, detail, evidence: [other] }), good = done('价签一眼就能看清', '客人不用再问多少钱');
  story(pc, { dropSessions: [s], done: [done('春季活动先往后推两周', '大家都知道了'), good, done('海报重新排过', '海报上的日期，都要换！')], wish: '愿周五之前别往外说这件事' });
  const no = pc.build(); assert.equal(no.code, 4, no.text); for (const k of ['done[0].title', 'done[2].detail', 'wish']) assert.ok(no.text.includes(`- ${k}：把说了不放的话又写进来了`), no.text); assert.match(no.text, /有 3 处要改/);
  const yes = pc.build('--final'); assert.equal(yes.code, 0, yes.text); assert.doesNotMatch(everything(pc.report), /往后推两周|日期，?都要换|别往外说/); const c = pc.content(); assert.deepEqual(c.done.items, [[good.title, good.detail]]); assert.deepEqual(c.summary.done, [good.title]); assert.ok(c.rewind.say.length > 10 && c.word, '别的照放');
});
test('做过完整的，再说只要数字：不用删材料，网页里没有上一版的原话和 AI 写的话', () => {
  const pc = computer({ ...under(claudeYear(), '.claude'), ...plan(['周末想去看那部动画电影', '帮我找找附近几点有', '那就订晚上那场']) }); assert.equal(pc.scan().code, 0); const cand = pc.json('candidates.json'), movie = cand.quotes.find((q) => q.text === '周末想去看那部动画电影');
  story(pc, { life: movie.id }); assert.equal(pc.build().code, 0); const c = pc.content(), mine = [...c.rewind.say.map((x) => x[1]), c.rewind.first[1], c.rewind.end[1], movie.text, c.summary.word[1], ...c.done.items.flat(), c.summary.wish]; for (const x of mine) assert.ok(everything(pc.report).includes(x), x);
  const b = pc.build('--plain'); assert.equal(b.code, 0, b.text); const all = tree(pc.report).filter((f) => !/\.(jpg|png)$/.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n'); for (const x of mine) assert.ok(!all.includes(x), x);
  const p = pc.content(); for (const k of ['rewind', 'done', 'life', 'word', 'trust']) assert.ok(!p.order.includes(k) && !p[k], k); assert.equal(p.days.count, c.days.count); assert.ok(fs.existsSync(path.join(pc.work, 'story.json')) && fs.existsSync(path.join(pc.work, 'candidates.json')));
});
