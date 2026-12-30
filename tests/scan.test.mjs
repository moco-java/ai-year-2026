// 采集这一步的测试。人物、句子、数字全是编的；造电脑的办法在 pc.mjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { C, FIVE, HOME, NOW, ScanError, TMP, WAYS, X, answers, asks, begins, chat, clean, cli, computer, iso, later, lines, meta, nth, output, replies, rounds, run, says, scan, sent, spent, talk, turn, turning, working } from './pc.mjs';
import { PRICES, SENSITIVE, mask, calls, modelName, UNQUOTABLE, OTHERS } from '../skill/scripts/rules.mjs';

// ---------- 句数 ----------
test('两种工具一起算：同一分钟发给两边的只算一次，用量相加，天数合并', async () => {
  const r = await run({
    [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:20:00', '好')],
    [X('b')]: [meta('2026-05-06T10:00:00', 'b'), turn('2026-05-06T10:00:01'), asks('2026-05-06T10:00:30', FIVE[0]), asks('2026-05-07T09:00:00', '把价目表也做出来'), spent('2026-05-07T09:01:00', [300, 100])],
  });
  assert.equal(r.total, 6); assert.equal(r.c.days.count, 2); assert.deepEqual(r.c.tools, ['Claude', 'Codex']);
  assert.deepEqual([r.c.days.daily[nth('2026-05-06')], r.c.days.daily[nth('2026-05-07')]], [5, 1]);
  assert.deepEqual([r.c.days.tokens[nth('2026-05-06')], r.c.days.tokens[nth('2026-05-07')]], [1000, 400]);
  assert.equal(r.c.days.daily.length, 365);
});

test('不是本人说的不算：自动插入的、程序调的、子任务、转述', async () => {
  const t = '2026-05-06T11:00:00', no = (text, o) => says(t, text, o);
  const r = await run({
    [C('a')]: [...chat('2026-05-06', FIVE), no('<task-notification>做完了</task-notification>'), no('[Request interrupted by user]'), no('This session is being continued from a previous conversation'), no('/clear'),
      no('定时检查一遍', { origin: { kind: 'cron' } }), no('没写是谁发的', { origin: undefined }), no('看一眼', { isMeta: true }), no('支线', { isSidechain: true }), no('摘要', { isCompactSummary: true }),
      no('程序调起来的', { entrypoint: 'sdk-py' }), no('老版本里我自己说的话', { origin: undefined, version: '2.1.100' })],
    [C('t3')]: [no('在另一个软件里亲手发的', { entrypoint: 't3-code', origin: undefined }), no('Delegated task from another agent', { entrypoint: 't3-code', origin: undefined }), no('Note: the T3 server restarted', { entrypoint: 't3-code', origin: undefined })],
    [C('a/subagents/agent-1')]: [says(t, '去查一下花材价格'), answers('2026-05-06T11:01:00', '查到了')],
    [X('sub')]: [meta(t, 'x1', { source: { subagent: { thread_spawn: { parent_thread_id: 'x0' } } }, thread_source: 'subagent' }), asks(t, '子任务收到的话')],
    [X('exec')]: [meta(t, 'x2', { source: 'exec', originator: 'codex_exec' }), asks(t, '脚本发的话')],
    [X('made')]: [meta(t, 'x3', { source: 'vscode', thread_source: 'agent_created' }), asks(t, 'AI 新开的一场')],
  });
  assert.equal(r.total, 7); // 五句，加上老版本一句、T3 Code 一句
  assert.deepEqual(r.cand.quotes.map((q) => q.text).filter((x) => !FIVE.includes(x)).sort(), ['在另一个软件里亲手发的', '老版本里我自己说的话'].sort());
  assert.equal(r.c.days.tokens[nth('2026-05-06')], 1000); // 子任务的话不算，用量要算
});

test('提问历史：对话还在的不重复算，对话被清理掉的补进来', async () => {
  const at = +new Date('2026-05-06T10:00:00'), old = +new Date('2026-04-02T09:00:00');
  const r = await run({
    [C('a')]: [...chat('2026-05-06', FIVE), says('2026-05-06T12:00:00', '这一大段是刚粘贴进来的花材清单')],
    'claude/history.jsonl': [{ display: FIVE[0], timestamp: at + 300, sessionId: 'a' }, { display: '[Pasted text #1 +20 lines]', timestamp: +new Date('2026-05-06T12:00:01'), sessionId: 'a' },
      { display: '第一次来，你能帮我做什么', timestamp: old, sessionId: 'gone' }, { display: '/model', timestamp: old + 60000, sessionId: 'gone' }],
    'codex/history.jsonl': [{ session_id: 'gone2', text: '帮我起个店名', ts: (old + 3600e3) / 1000 }],
  });
  assert.equal(r.total, 8); assert.equal(r.c.from, '2026-04-02'); assert.equal(r.c.rewind.first[1], '第一次来，你能帮我做什么');
});

test('去重只去真重复的：开头一样、后面要求不同的是两句；只剩历史的两场，隔着零点各说一句是两天；排队晚发的还是一句', async () => {
  const same = '帮我把花店下个月的活动方案再改一版，这一版的语气要轻松一点，还有别忘了把价格写在最上面，', sec = (t) => +new Date(t) / 1000;
  const r = await run({ [C('a')]: [says('2026-05-06T10:00:05', `${same}给老客人看`), says('2026-05-06T10:00:25', `${same}给新客人看`)], [X('b')]: [meta('2026-05-06T11:00:00', 'b'), asks('2026-05-06T11:01:20', `${same}[图片]`)],
    'codex/history.jsonl': [{ session_id: 'b', text: `${same}[Image #1]`, ts: sec('2026-05-06T11:00:30') }] });
  assert.equal(r.total, 3);
  const gone = await run({ 'codex/history.jsonl': [{ session_id: 'x', text: '继续', ts: sec('2026-01-01T23:59:52') }, { session_id: 'y', text: '继续', ts: sec('2026-01-02T00:00:08') }] });
  assert.equal(gone.total, 2); assert.equal(gone.c.days.count, 2);
});

test('很长的话比全文：前 400 字一样、结尾要求不同的是两句，整段一样的还是一句', async () => {
  const long = '把这份花材清单按颜色重新排一遍。'.repeat(30), sec = (t) => +new Date(t) / 1000;
  const r = await run({ [C('a')]: [says('2026-05-06T10:00:05', `${long}给老客人看`), says('2026-05-06T10:00:25', `${long}给新客人看`)], [X('b')]: [meta('2026-05-06T10:00:00', 'b'), asks('2026-05-06T10:00:40', `${long}给新客人看`)],
    'codex/history.jsonl': [{ session_id: 'x', text: `${long}红色在前`, ts: sec('2026-04-02T09:00:05') }, { session_id: 'x', text: `${long}白色在前`, ts: sec('2026-04-02T09:00:25') }] });
  assert.equal(r.total, 4); assert.ok(r.cand.quotes.every((q) => q.text.length <= 400));
});

test('提问历史和同一场只差几秒：文字不同的是另一句，跨了零点就是两天；带粘贴占位的、Codex 只记到秒的，还是同一句', async () => {
  const at = (t) => +new Date(t), h = (t, display) => ({ display, timestamp: at(t), sessionId: 'a' });
  const r = await run({ [C('a')]: [says('2026-05-06T23:59:59', '先把目录写出来')], 'claude/history.jsonl': [h('2026-05-06T23:59:59.100', '先把目录写出来'), h('2026-05-07T00:00:01', '再补一段开场白')] });
  assert.equal(r.total, 2); assert.equal(r.c.days.count, 2);
  const same = await run({ [C('a')]: [says('2026-05-06T10:00:00', '这一大段是刚粘贴进来的花材清单')], [X('b')]: [meta('2026-05-06T11:00:00', 'b'), asks('2026-05-06T11:00:01.900', '照着这张图排一版'), asks('2026-05-06T11:05:00', '第一行\n第二行再改改')],
    'claude/history.jsonl': [h('2026-05-06T10:00:03', '[Pasted text #1 +20 lines]')],
    'codex/history.jsonl': [{ session_id: 'b', text: '[$海报](/tmp/海报) 照着这张图排一版', ts: at('2026-05-06T11:00:00') / 1000 }, { session_id: 'b', text: '第一行\r\n第二行再改改', ts: at('2026-05-06T11:05:30') / 1000 }] });
  assert.equal(same.total, 3);
});

test('Claude 分叉的会话：抄过来的话和用量不重复算，最长那场按能看到的算', async () => {
  const base = Array.from({ length: 18 }, (_, i) => says(+new Date('2026-05-06T09:00:00') + i * 6e4, `第${'一二三四五六七八九十'[i % 10]}版${i > 9 ? '再' : ''}改一下`)), a1 = answers('2026-05-06T09:30:00', '好', { id: 'm1' });
  const r = await run({ [C('a')]: [...base, a1, says('2026-05-06T10:00:00', '走这边试试')], [C('b')]: [...base, a1, ...chat('2026-05-07', ['换个方向', '这样好多了', '定稿'])] });
  assert.equal(r.total, 22); assert.equal(r.c.days.tokens[nth('2026-05-06')], 1000);
  assert.equal(r.c.long.count, 21); assert.deepEqual(r.c.long.days, [18, 3]);
  assert.equal(r.cand.sessions.length, 1); assert.equal(r.cand.longest.session, 's1');
});

test('Codex 分叉的会话：重放的话、重放的用量都不算，第一笔不带上一场的累计', async () => {
  const t = '2026-05-07T09:00:00';
  const r = await run({
    [X('p')]: [meta('2026-05-06T09:00:00', 'p'), turn('2026-05-06T09:00:01'), ...FIVE.map((x, i) => asks(`2026-05-06T09:0${i + 1}:00`, x)), spent('2026-05-06T09:06:00', [1000, 200]), spent('2026-05-06T09:07:00', [1500, 300], [500, 100])],
    [X('f')]: [meta(t, 'f', { forked_from_id: 'p' }), meta(t, 'p'), turn(t), ...FIVE.map((x) => asks(t, x)), spent(t, [1000, 200]), spent(t, [1500, 300], [500, 100]),
      asks(later(t, 20), '接着上次的往下做'), spent(later(t, 40), [1800, 340], [300, 40]), spent(later(t, 50), [1900, 350], [100, 10])],
  });
  assert.equal(r.total, 6); assert.deepEqual([r.c.days.daily[nth('2026-05-06')], r.c.days.daily[nth('2026-05-07')]], [5, 1]);
  assert.deepEqual([r.c.days.tokens[nth('2026-05-06')], r.c.days.tokens[nth('2026-05-07')]], [1800, 450]);
  assert.equal(r.cand.sessions.length, 1); // 两份算同一场
});

test('Codex 分叉：抄了多久都认得出，抄完马上说的话算；上一场的累计再报一遍不重复算', async () => {
  const t = '2026-05-07T09:00:00', was = '2026-05-06T09:00:00', full = [50000, 1000], p = [meta(was, 'p'), begins(was), ...FIVE.map((x, i) => asks(`2026-05-06T09:0${i + 1}:00`, x)), spent('2026-05-06T09:06:00', full)];
  const own = (from) => [begins(later(t, from)), asks(later(t, from + 0.3), '换个方向再试试'), spent(later(t, from + 2), full), spent(later(t, from + 30), [51000, 1100], [1000, 100])];
  const copy = (sec) => [begins(later(t, sec), was), ...FIVE.map((x) => asks(later(t, sec), x)), spent(later(t, sec), full)];
  const forks = {
    抄得快: [...copy(0), ...own(0.2)], 抄了一秒多: [...copy(0), ...copy(1.8), ...own(2.5)], 抄来的写成刚开始: [begins(t), ...copy(0).slice(1), ...copy(0), ...own(0)],
  };
  for (const [name, rows] of Object.entries(forks)) {
    const r = await run({ [X('p')]: p, [X('f')]: [meta(t, 'f', { forked_from_id: 'p' }), meta(t, 'p'), ...rows] });
    assert.deepEqual([r.c.days.daily[nth('2026-05-06')], r.c.days.daily[nth('2026-05-07')]], [5, 1], name);
    assert.deepEqual([r.c.days.tokens[nth('2026-05-06')], r.c.days.tokens[nth('2026-05-07')]], [51000, 1100], name);
  }
});

test('Codex 早先版本的分叉没写每一轮的开始时间：分不清哪些是抄来的，要提醒；写了的不提醒', async () => {
  const t = '2026-05-07T09:00:00', was = '2026-05-06T09:00:00', p = [meta(was, 'p'), begins(was), ...FIVE.map((x, i) => asks(`2026-05-06T09:0${i + 1}:00`, x)), spent('2026-05-06T09:06:00', [20000, 0])];
  const fork = (...rows) => run({ [X('p')]: p, [X('f')]: [meta(t, 'f', { forked_from_id: 'p' }), meta(t, 'p'), ...rows] }), copy = [...FIVE.map((x) => asks(t, x)), spent(t, [20000, 0])];
  const own = [asks(later(t, 20), '换个方向再试试'), spent(later(t, 30), [20500, 0], [500, 0])], told = (r) => r.data.warnings.some((w) => /有 1 场从旧对话分出来的 Codex 对话/.test(w));
  const old = await fork(...copy, ...own); assert.equal(old.total, 6); assert.ok(told(old));
  assert.ok(!told(await fork(begins(t, was), ...copy, begins(later(t, 19)), ...own)));
  assert.ok(!told(await fork(...copy))); // 分出来以后没再用过
});

test('Codex 升级前后接着聊的一场：旧格式的话留着，新格式的不算两遍', async () => {
  const r = await run({ [X('m')]: [meta('2026-05-06T09:00:00', 'm'), sent('2026-05-06T09:00:01', '<environment_context>电脑信息</environment_context>'), ...FIVE.map((x, i) => sent(`2026-05-06T09:0${i + 1}:00`, x)),
    sent('2026-05-07T09:59:59.900', '附件一张。换成横版'), asks('2026-05-07T10:00:00.100', '换成横版')] });
  assert.deepEqual([r.c.days.daily[nth('2026-05-06')], r.c.days.daily[nth('2026-05-07')]], [5, 1]); assert.equal(r.total, 6);
});

test('Codex 同一场里新旧两种格式：隔几秒、文字不同的是两句，文字一样的才是同一句的两份', async () => {
  const rows = (...list) => run({ [X('m')]: [meta('2026-05-06T23:50:00', 'm'), ...list] }), old = '2026-05-06T23:59:59', t = '2026-05-07T00:00:01';
  const two = await rows(sent(old, '先写目录'), asks(t, '不要动旧的文件')); assert.equal(two.total, 2); assert.equal(two.c.days.count, 2);
  assert.equal((await rows(sent(old, '先写目录'), sent(t, '不要动旧的文件'), asks(later(t, 0.1), '不要动旧的文件'))).total, 2);
  const one = await rows(sent(old, '附件一张。\n不要动 旧的文件'), asks('2026-05-07T00:00:03', '不要动旧的文件')); assert.equal(one.total, 1); assert.equal(one.c.days.count, 1);
  assert.equal((await rows(sent(t, '不要动 [Image #1] 旧的文件'), asks(later(t, 0.1), '不要动旧的文件'))).total, 1); // 文字对不上，但几乎同时写下
  assert.equal((await rows(sent('2026-05-06T23:58:30', '继续'), sent(t, '继续'), asks(later(t, 0.1), '继续'))).total, 2); // 各说了一遍，新的那份不能把旧的也带走
});

test('Codex 从同一处分出去两支：句数都算，最长那场只按一条路算，分叉之后上一场再说的不算进来', async () => {
  const talk = (from, name, n) => Array.from({ length: n }, (_, i) => asks(later(from, 60 + i * 60), `${name}第${'一二三四五六七八九十'[i]}稿看一下`)), t = (h) => `2026-05-06T${h}:00:00`;
  const fork = (from, id, parent, own) => [meta(from, id, { forked_from_id: parent }), meta(from, parent), ...talk(t('09'), '海报', 10).map((x) => ({ ...x, timestamp: iso(from) })), ...own];
  const files = { [X('p')]: [meta(t('09'), 'p'), ...talk(t('09'), '海报', 10), ...talk(t('15'), '菜单', 3)], [X('a')]: fork(t('11'), 'a', 'p', talk(t('11'), '传单', 6)), [X('b')]: fork(t('12'), 'b', 'p', talk(t('12'), '价目', 6)) };
  const two = await run(files); assert.equal(two.total, 25); assert.ok(!two.c.long); assert.equal(two.cand.sessions[0].n, 16);
  const old = (at, list) => list.map((x) => ({ ...x, timestamp: iso(at) })), third = (own) => [meta(t('13'), 'c', { forked_from_id: 'a' }), meta(t('13'), 'a'), ...old(t('13'), [...talk(t('09'), '海报', 10), ...own]), ...talk(t('13'), '招牌', 5)];
  const three = await run({ ...files, [X('c')]: third(talk(t('11'), '传单', 6)) }); // 从 a 再分一支：10 + 6 + 5
  assert.equal(three.total, 30); assert.equal(three.c.long.count, 21); assert.equal(three.cand.sessions.length, 1);
  // a 的第 2 稿之后分出去：10 + 2 + 5；a 自己还没说话时就分出去的，不经过 a 说的那些：10 + 5。都比 a 那支的 16 句短或长，看得出来
  assert.equal((await run({ ...files, [X('c')]: third(talk(t('11'), '传单', 2)) })).cand.sessions[0].n, 17);
  assert.equal((await run({ ...files, [X('c')]: third([]) })).cand.sessions[0].n, 16);
});

test('Codex 从上一场中间某一轮分出去的：最长那场不把那一轮之后的也算上，新旧两种记法、话有重复都认得', async () => {
  const t = (h) => `2026-05-06T${h}:00:00`, talk = (from, list, f = asks, ord = 0) => list.map((x, i) => ({ timestamp: iso(later(from, 60 + i * 60)), ...(ord ? { ordinal: ord + i * 3 } : {}), ...((({ timestamp, ...o }) => o)(f(from, x))) }));
  const many = (name, n) => Array.from({ length: n }, (_, i) => `${name}第${i + 1}稿看一下`), base = many('海报', 30), own = many('菜单', 20), at = t('12');
  const n = async (list, extra, f = asks, ord = 0) => { const r = await run({ [X('p')]: [meta(t('09'), 'p'), ...talk(t('09'), list, f, ord)], [X('k')]: [meta(at, 'k', { forked_from_id: 'p', ...extra.meta }), ...extra.copied.map((x) => ({ ...f(at, x) })), ...talk(at, own, f)] }); assert.equal(r.total, 50); return [r.cand.sessions[0].n, r.c.long.count]; };
  assert.deepEqual(await n(base, { copied: base.slice(0, 5) }), [30, 30]); // 第 5 句分出去：5 + 20，不如原来那支长
  assert.deepEqual(await n(base, { copied: base.slice(0, 15) }), [35, 35]);
  assert.deepEqual(await n(base, { copied: base.slice(0, 15) }, sent), [35, 35]); // 只有发给模型的那一份
  assert.deepEqual(await n(base, { copied: [], meta: { forked_from_ordinal_exclusive: 10 + 15 * 3 } }, asks, 10), [35, 35]); // 新版本不抄，只写到第几条
  assert.deepEqual(await n(base, { copied: base }), [50, 50]);
  assert.deepEqual(await n(base, { copied: ['换了个说法，对不上'] }), [50, 50]); // 找不到是哪一句：按分出去的时间算
  // 有的版本把抄来的头几轮写成刚开始，后面才冒出旧的；上一场自己还有一份没写完的副本
  const early = await run({ [X('p')]: [meta(t('09'), 'p'), ...talk(t('09'), base)], [X('p 的副本')]: [meta(t('09'), 'p'), ...talk(t('09'), base.slice(0, 20))],
    [X('k')]: [meta(at, 'k', { forked_from_id: 'p' }), begins(at), ...base.slice(0, 15).map((x) => asks(at, x)), begins(at, t('09')), begins(later(at, 5)), ...talk(at, own)] });
  assert.equal(early.total, 50); assert.equal(early.cand.sessions[0].n, 35);
  // 「继续」说了好几遍：看前后连着的三句，不能认成后面那一处
  const go = base.map((x, i) => (i % 3 === 2 ? '继续' : x)); assert.deepEqual(await n(go, { copied: go.slice(0, 15) }), [35, 35]);
});

test('Codex 同一场有好几个文件：副本只算一份，留写得更久的；接着写的下一份照算', async () => {
  const t = '2026-05-06T10:00:00', rows = [meta(t, 'p'), turn(t), ...FIVE.map((x, i) => asks(later(t, 60 + i * 60), x)), spent(later(t, 400), [20000, 7000]), spent(later(t, 500), [30000, 7000], [10000, 0])];
  const next = [meta('2026-05-07T10:00:00', 'p'), turn('2026-05-07T10:00:00'), asks('2026-05-07T10:01:00', '第二天接着改'), spent('2026-05-07T10:02:00', [35000, 8000], [5000, 1000])];
  const r = await run({ [X('p')]: rows, [X('p 的副本')]: rows, [X('p-old')]: rows.slice(0, -1), [X('p-next')]: next });
  assert.equal(r.total, 6); assert.deepEqual([r.c.days.tokens[nth('2026-05-06')], r.c.days.tokens[nth('2026-05-07')]], [37000, 6000]);
});

test('同一场分几份文件记：结束时 AI 说的用时间最晚那份；哪一份的回复里有私事，都整场不用', async () => {
  const part = (day, list, reply) => [meta(`${day}T10:00:00`, 'p'), ...list.map((x, i) => asks(`${day}T10:0${i + 1}:00`, x)), replies(`${day}T10:20:00`, reply)];
  const codex = async (a, b) => (await run({ [C('z')]: chat('2026-05-09', FIVE), [X('p1')]: part('2026-05-06', FIVE.slice(0, 3), a), [X('p2')]: part('2026-05-07', ['核对一下现在的状态'], b) })).cand.sessions.find((s) => s.tool === 'codex');
  assert.equal((await codex('海报已经上线。', '海报已经撤回。'))?.end, '海报已经撤回。');
  for (const x of [['海报已经上线。', '孩子发烧要去医院'], ['孩子发烧要去医院', '海报已经上线。']]) assert.equal(await codex(...x), undefined, x.join());
  // Claude 分叉也是几份文件：看时间，不看文件名先后
  const base = chat('2026-05-06', FIVE), old = [...base, answers('2026-05-06T10:20:00', '海报已经上线。')], next = [...base, ...chat('2026-05-07', ['核对一下现在的状态']), answers('2026-05-07T10:20:00', '海报已经撤回。')];
  old.at(-1).message.content.push({ type: 'tool_use', name: 'wrap_up', input: { recap: '海报做好了，已经上线。' } }); // 早先那份的总结也不能盖过后来说的
  for (const [a, b] of [[old, next], [next, old]]) assert.deepEqual((await run({ [C('a')]: a, [C('b')]: b })).cand.sessions.map((s) => s.end), ['海报已经撤回。']);
});

test('Codex 归档时同名的两份都在：用内容多的那份，只写了开头的不顶替', async () => {
  const t = '2026-05-06T09:00:00', head = [meta(t, 'z')], rows = [...head, turn(t), ...FIVE.map((x, i) => asks(`2026-05-06T09:0${i + 1}:00`, x)), spent('2026-05-06T09:06:00', [30000, 10000])], old = 'codex/archived_sessions/rollout-z.jsonl';
  const pairs = [{ [X('z')]: rows, [old]: head }, { [X('z')]: head, [old]: rows }];
  if (zlib.zstdCompressSync) { const z = zlib.zstdCompressSync(Buffer.from(lines(rows))); pairs.push({ [`${X('z')}.zst`]: z, [old]: head }, { [X('z')]: head, [`${old}.zst`]: z }); }
  for (const x of pairs) { const r = await run(x); assert.equal(r.total, 5, Object.keys(x).join()); assert.equal(r.c.days.tokens[nth('2026-05-06')], 40000); }
});

test('两边在同一分钟说了同一句：只算一句，但两个工具都算用过；另一边没留下用量，「你不在时」也照样有', async () => {
  const mine = [says('2026-05-06T10:00:10', '先休息了，你接着排版'), says('2026-05-06T14:00:10', '早，看看结果')], codex = [meta('2026-05-06T10:00:00', 'b'), asks('2026-05-06T10:00:30', '先休息了，你接着排版')];
  const { c, total, data } = await run({ [C('a')]: mine, [X('b')]: [...codex, ...turning('2026-05-06T10:01:00', 60)] });
  assert.equal(total, 2); assert.deepEqual(c.tools, ['Claude', 'Codex']); assert.deepEqual(data.warnings, []);
  assert.deepEqual([c.away.hours, c.away.from, c.away.to, c.away.sub], [1, '10:00', '14:00', '你离开了 4 个小时，其中 1 个小时它在干活。']); assert.deepEqual(c.away.night, [[0.3, 60.8, 0, 1]]);
  assert.deepEqual((await run({ [C('a')]: mine, [X('b')]: codex })).c.tools, ['Claude', 'Codex']); // 只说过这一句，别的什么都没留下
  // 本人只用 Claude，是它叫来帮忙的，也没留下用量：干的活还是要画出来
  const helped = await run({ [C('a')]: [mine[0], answers('2026-05-06T10:00:40', '好'), mine[1]], [X('h')]: [meta('2026-05-06T10:01:00', 'h', { source: 'exec', originator: 'codex_exec' }), ...turning('2026-05-06T10:01:00', 60)] });
  assert.deepEqual(helped.c.away.night, [[0.8, 60.8, 0, 1]]);
  assert.deepEqual((await run({ [C('a')]: mine })).c.tools, ['Claude']);
});

test('只剩提问历史的：有编号的按编号分场，隔几天也是一场；没编号的按项目和日期分；元旦零点那句算今年', async () => {
  const h = (t, display, sessionId, project) => ({ display, timestamp: +new Date(t), sessionId, project });
  const r = await run({ 'claude/history.jsonl': [h('2025-12-31T23:59:59', '去年最后一句'), h('2026-01-01T00:00:00', '新年第一句', 'a', '/shop'), h('2026-01-03T10:00:00', '第三天接着改', 'a', '/shop'), h('2026-01-03T11:00:00', '同一天另开一场', 'b', '/shop'),
    h('2026-02-01T10:00:00', '早先的记录没有编号', '', '/shop'), h('2026-02-01T10:05:00', '同一个项目同一天', '', '/shop'), h('2026-02-01T10:06:00', '换了一个项目', '', '/menu'), h('2026-02-02T10:00:00', '换了一天', '', '/shop')] });
  assert.equal(r.total, 7); assert.equal(r.c.from, '2026-01-01'); assert.equal(r.c.days.daily[0], 1);
  assert.deepEqual(r.cand.sessions.map((s) => [s.from, s.to, s.n]), [['2026-01-01', '2026-01-03', 2], ['2026-01-03', '2026-01-03', 1], ['2026-02-01', '2026-02-01', 2], ['2026-02-01', '2026-02-01', 1], ['2026-02-02', '2026-02-02', 1]]);
});

test('同一场的前半段只剩提问历史：接在前面，不排到后面去；最长那场从真正的第一句算起', async () => {
  const r = await run({ [C('a')]: Array.from({ length: 20 }, (_, i) => says(+new Date('2026-05-06T10:00:00') + i * 6e4, `${FIVE[i % 5]}${'一二三四五六七八九十'[i % 10]}${i > 9 ? '再' : ''}`)),
    'claude/history.jsonl': [{ display: '想给花店做一套新价签', timestamp: +new Date('2026-05-04T09:30:00'), sessionId: 'a' }] });
  assert.deepEqual([r.c.long.count, r.c.long.date, r.c.long.days, r.c.long.sub], [21, '5 月 4 日 09:30', [1, 20], '从 5 月 4 日到 5 月 6 日，聊了 2 天。']);
  const [s] = r.cand.sessions; assert.deepEqual([s.from, s.to, s.first], ['2026-05-04', '2026-05-06', '想给花店做一套新价签']);
});

// ---------- 用量 ----------
test('Claude 一条回复拆成几行只算一次；和自带的每日统计取较大的，不相加', async () => {
  const same = { id: 'm9', tokens: [100, 100, 700, 100] };
  const r = await run({
    [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:20:00', '想一想', same), answers('2026-05-06T10:20:01', '好了', same), ...chat('2026-05-08', ['再来一张']), answers('2026-05-08T10:05:00', '好')],
    'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: '2026-05-06', tokensByModel: { 'claude-opus-5-5': 400 } }, { date: '2026-05-08', tokensByModel: { 'claude-opus-5-5': 9000 } }] })),
  });
  assert.deepEqual([r.c.days.tokens[nth('2026-05-06')], r.c.days.tokens[nth('2026-05-08')]], [1000, 9000]);
});

test('早先的 Claude 每日统计把一条回复按行重复算：记录还在就用去重后的；记录被清掉的、对不上的，照旧取大的', async () => {
  const day = '2026-05-06', rows = Array.from({ length: 20 }, (_, i) => [0, 1, 2].map((k) => answers(later(`${day}T11:00:00`, i * 60 + k), '好', { id: `m${i}`, tokens: [1000, 1000, 47000, 1000] }))).flat();
  const go = async (n, list = rows, model = 'claude-opus-5-5') => { const r = await run({ [C('a')]: [...chat(day, FIVE).filter((x) => x.type === 'user'), ...list], 'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: day, tokensByModel: { [model]: n } }] })) }); return r.c.days.tokens[nth(day)]; };
  assert.equal(await go(3e6), 1e6); assert.equal(await go(2.98e6), 1e6); assert.equal(await go(3e6, rows, 'claude-opus-5-5-20260301'), 1e6); // 一百万，不是三百万；差个日期后缀也对得上
  assert.equal(await go(1e6), 1e6); assert.equal(await go(5e5), 1e6);
  assert.equal(await go(5e6), 5e6); assert.equal(await go(2e6), 2e6); // 一部分记录被清掉了，统计里多出来的要补
  assert.equal(await go(1.005e6, rows.filter((_, i) => i % 3 === 0)), 1.005e6); // 本来就没有重复的行，多出来的一点也是真的
  assert.equal(await go(3e6, rows.slice(0, 30)), 3e6); assert.equal(await go(1e6, rows.filter((_, i) => i % 3 === 0)), 1e6);
  // 最后一条回复正好跨过零点，三行分在两天：前一天、后一天都对得上，不多补
  const price = (c) => +/约 (\d+) 元/.exec(c.summary.cost)?.[1], cross = rows.map((x, i) => (i < 57 ? x : { ...x, timestamp: answers(i < 58 ? `${day}T23:59:58` : `2026-05-07T00:00:0${i - 57}`, '好').timestamp })), night = (n1, n2, list) => run({ [C('a')]: [...chat(day, FIVE).filter((x) => x.type === 'user'), ...list], 'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [[day, n1], ['2026-05-07', n2]].map(([date, n]) => ({ date, tokensByModel: { 'claude-opus-5-5': n } })), modelUsage: { 'claude-opus-5-5': { inputTokens: 6e4, outputTokens: 6e4, cacheReadInputTokens: 282e4, cacheCreationInputTokens: 6e4 } } })) });
  const whole = await night(2.9e6, 1e5, cross), plain = await run({ [C('a')]: [...chat(day, FIVE).filter((x) => x.type === 'user'), ...rows] }); assert.equal(whole.c.tokens.big, '100'); assert.equal(price(whole.c), price(plain.c));
  // 第二天从这一场分叉，旧记录整份或一部分抄了过去：前一天的用量不该变。两份都不全的，照旧取大的
  const fork = async (a, b) => { const r = await run({ [C('a')]: [...chat(day, FIVE).filter((x) => x.type === 'user'), ...a], [C('b')]: [...b, ...chat('2026-05-07', ['换个方向'])], 'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: day, tokensByModel: { 'claude-opus-5-5': 3e6 } }] })) }); return r.c.days.tokens[nth(day)]; };
  assert.equal(await fork(rows, rows), 1e6); assert.equal(await fork(rows, rows.slice(0, 31)), 1e6); assert.equal(await fork(rows.slice(0, 31), rows), 1e6); assert.equal(await fork(rows.slice(0, 30), rows.slice(0, 30)), 3e6);
  // 总构成里也是按行加的，要照样扣，才不会拿它去估清掉的那天：0.768 + 6.156 = 6.924 美元
  const A = [2e4, 2e4, 94e4, 2e4], B = [2e4, 2e5, 38e4, 4e5], sum = A.map((x, i) => x * 3 + B[i]), thrice = Array.from({ length: 20 }, (_, i) => [0, 1, 2].map((k) => answers(later(`${day}T11:00:00`, i * 60 + k), '好', { id: `a${i}`, tokens: A.map((x) => x / 20) }))).flat();
  const both = await run({ [C('a')]: [...chat(day, FIVE).filter((x) => x.type === 'user'), ...thrice], 'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [['2026-03-02', 1e6], [day, 3e6]].map(([date, n]) => ({ date, tokensByModel: { 'claude-opus-5-5': n } })), modelUsage: { 'claude-opus-5-5': { inputTokens: sum[0], outputTokens: sum[1], cacheReadInputTokens: sum[2], cacheCreationInputTokens: sum[3] } } })) });
  assert.deepEqual([both.c.tokens.big, +/约 (\d+) 元/.exec(both.c.summary.cost)?.[1]], ['200', 46]);
});

test('Claude 的回复没写编号：各算各的，不互相覆盖；分叉时抄过去的还是只算一次', async () => {
  const none = { id: null, requestId: undefined, tokens: [10000, 0, 0, 0] }, a = [...chat('2026-05-06', FIVE), ...[20, 21, 22].map((m) => answers(`2026-05-06T10:${m}:00`, '好', none))];
  const r = await run({ [C('a')]: a, [C('b')]: [...a, answers('2026-05-06T10:30:00', '好', none)] });
  assert.equal(r.c.days.tokens[nth('2026-05-06')], 40000);
});

test('费用按各类 token 的单价算；没有公开价的模型超过千分之一，写「至少」', async () => {
  const big = [1e6, 1e6, 1e6, 1e6], ask = (extra = []) => ({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:20:00', '好', { tokens: big }), ...extra] });
  // (4 + 20 + 0.2 + 5) 美元 × 6.7017 = 195.69 元
  assert.equal((await run(ask())).c.summary.cost, '按官方接口价折算，约 196 元（非实付）');
  assert.match((await run(ask([answers('2026-05-06T10:21:00', '好', { tokens: big, model: 'home-made-1' })]))).c.summary.cost, /至少约/);
});

test('费用：记录被清理、只剩每日统计的那部分，按软件自带的总构成算，不拿剩下的几条去套', async () => {
  const cost = async (tokens, day, all, [i, o, c]) => (await run({ [C('a')]: [...chat('2026-05-08', FIVE), answers('2026-05-08T10:20:00', '好', { tokens })],
    'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: day, tokensByModel: { 'claude-opus-5-5': all } }], modelUsage: { 'claude-opus-5-5': { inputTokens: i, outputTokens: o, cacheReadInputTokens: c } } })) })).c.summary.cost;
  // 全年 9900 万输入、100 万输出，逐条只剩那 100 万输出：(99 × 4 + 1 × 20) 美元 × 6.7017 = 2787.91 元
  assert.equal(await cost([0, 1e6, 0, 0], '2026-05-08', 1e8, [99e6, 1e6, 0]), '按官方接口价折算，约 2788 元（非实付）');
  // 总构成里还没有最近这几条，减完对不上：补的那 1000 万按总构成算，(9.9 × 0.2 + 9.9 × 0.2 + 0.1 × 20) × 6.7017 = 39.94 元
  assert.equal(await cost([0, 0, 9.9e6, 0], '2026-05-06', 1e7, [0, 1e5, 9.9e6]), '按官方接口价折算，约 40 元（非实付）');
  // 连总构成都没有：补的 9900 万分不出是哪种，用量照算，钱只算看得见的那 100 万输出，20 × 6.7017 = 134.03 元
  const { c } = await run({ [C('a')]: [...chat('2026-05-08', FIVE), answers('2026-05-08T10:20:00', '好', { tokens: [0, 1e6, 0, 0] })], 'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: '2026-05-08', tokensByModel: { 'claude-opus-5-5': 1e8 } }] })) });
  assert.deepEqual([c.tokens.big, c.tokens.unit, c.summary.cost], ['1', '亿 token', '按官方接口价折算，至少约 134 元（非实付）']);
});

test('费用：早几个月的 GPT 也有公开价，按各自的价算；没有公开价的小型号不硬套', async () => {
  const cost = async (...list) => (await run({ [X('m')]: [meta('2026-02-06T10:00:00', 'm'), ...FIVE.map((x, i) => asks(`2026-02-06T10:0${i + 1}:00`, x)), ...list.flatMap(([model, u], i) => [turn(`2026-02-06T11:0${i}:00`, model), spent(`2026-02-06T11:0${i}:30`, u.map((x, k) => x + (i ? list[i - 1][1][k] : 0)), u)])] })).c.summary.cost;
  const big = [1e7, 1e6, 9e6], yuan = (n) => `按官方接口价折算，约 ${n} 元（非实付）`; // 100 万普通输入、900 万缓存、100 万输出
  for (const m of ['gpt-5.3-codex', 'gpt-5.2-codex', 'gpt-5.2']) assert.equal(await cost([m, big]), yuan(116), m); // (1.75 + 14 + 9 × 0.175) × 6.7017 = 116.1
  for (const m of ['gpt-5.1-codex-max', 'gpt-5.1-codex', 'gpt-5.1', 'gpt-5-codex', 'gpt-5']) assert.equal(await cost([m, big]), yuan(83), m); // (1.25 + 10 + 9 × 0.125) × 6.7017 = 82.9
  for (const m of ['gpt-5.1-codex-mini', 'gpt-5-mini']) assert.equal(await cost([m, big]), yuan(17), m);
  assert.equal(await cost(['codex-mini-latest', big]), yuan(73)); // (1.5 + 6 + 9 × 0.375) × 6.7017 = 72.9
  assert.match(await cost(['gpt-5.3-codex', big], ['gpt-5.4', [1e5, 1e4, 9e4]]), /，约 117 元/); // 116.08 再加 (0.025 + 0.15 + 0.0225) × 6.7017 = 117.4
  assert.doesNotMatch(String(await cost(['gpt-5.3-codex-spark', big])), /约 \d/);
});

test('模型榜只写公开的系列：自己起的名字归到「其他模型」，放最后，用量照算；全都认不出就不列', async () => {
  const use = (list) => ({ [C('a')]: [...chat('2026-05-06', FIVE), ...list.map(([model, n], i) => answers(+new Date('2026-05-10T10:00:00') + i * 7 * 864e5, '好', { model, tokens: [n, 0, 0, 0] }))] });
  const r = await run(use([['研发小周专用代理', 50000], ['claude-opus-5-5', 20000], ['gpt-5-shop-team', 10000], ['us.anthropic.claude-sonnet-4-5-20250929-v1:0', 15000], ['qwen3-coder-plus', 5000]]));
  assert.deepEqual(r.c.weeks.models, [['Claude Opus 5.5', 'claude', 20000, 20], ['Claude Sonnet 4.5', 'claude', 15000, 15], ['Qwen3 Coder Plus', 'claude', 5000, 5], ['其他模型', 'claude', 60000, 60]]);
  assert.doesNotMatch(JSON.stringify(r.data) + r.digest, /小周|shop/i);
  // 认不出的不到 1%，不把第五名挤掉
  const top = (await run(use([['claude-opus-5-5', 50000], ['gpt-6.1-sol', 40000], ['claude-sonnet-5', 30000], ['claude-haiku-5-5', 20000], ['qwen3-coder-plus', 10000], ['home-made', 1000]]))).c.weeks.models;
  assert.deepEqual(top.map((m) => m[0]), ['Claude Opus 5.5', 'GPT-6.1 Sol', 'Claude Sonnet 5', 'Claude Haiku 5.5', 'Qwen3 Coder Plus']);
  assert.deepEqual((await run(use([['研发小周专用代理', 50000], ['home-made', 20000], ['gpt-5-shop-team', 10000]]))).c.weeks.models, []);
});

test('模型名里夹着手机号、长编号的不写出来，拆成几段也不行；公开的型号照常', async () => {
  const use = (model) => ({ [C('a')]: [...chat('2026-05-06', FIVE), ...[0, 7, 14].map((d) => answers(+new Date('2026-05-10T10:00:00') + d * 864e5, '好', { model, tokens: [4e5, 0, 0, 0] })), answers('2026-05-10T11:00:00', '好', { tokens: [1e5, 0, 0, 0] })] });
  const r = await run(use('gpt-6.13800001234')); assert.deepEqual(r.c.weeks.models.map((m) => m[0]), ['Claude Opus 5.5', '其他模型']); assert.doesNotMatch(JSON.stringify(r.data) + r.digest, /13800001234/);
  for (const m of ['gpt-6.13800001234', 'gpt13800001234', 'gpt-6.1234567', 'gpt123456', 'gpt-138-0000-1234', 'gpt-6-138.0000.1234', 'claude-opus-20260001234', 'qwen-123456']) assert.equal(modelName(m), '其他模型', m);
  for (const [m, want] of [['gpt-4o-mini-2024-07-18', /^GPT-4o Mini 2024/], ['gpt-4-1106-preview', 'GPT-4 1106 Preview'], ['qwen3-235b-a22b', 'Qwen3 235b A22b'], ['mixtral-8x22b-instruct', 'Mixtral 8x22b Instruct'], ['kimi-k2-0905', 'Kimi K2 0905'], ['doubao-seed-1-6-251015', 'Doubao Seed 1.6 251015'], ['deepseek-v3.2', 'DeepSeek V3.2'], ['o1-2024-12-17', /^o1 2024/], ['claude-3-5-sonnet-20241022', 'Claude Sonnet 3.5']]) (typeof want === 'string' ? assert.equal : assert.match)(modelName(m), want, m);
});

test('Codex 的来源不认识、但写明是本人开的：也算本人说的；脚本调起的仍不算', async () => {
  const r = await run({ [X('app')]: [meta('2026-05-06T10:00:00', 'a', { source: 'desktop', originator: 'Codex Desktop' }), ...FIVE.map((x, i) => asks(`2026-05-06T10:0${i + 1}:00`, x))],
    [X('mcp')]: [meta('2026-05-06T10:00:00', 'b', { source: 'mcp' }), asks('2026-05-06T10:09:00', '脚本发的话')] });
  assert.equal(r.total, 5);
});
test('碰巧连成「处方」两个字的不算私事', () => { for (const t of ['换一种相处方式', '此处方案再改改']) assert.ok(!SENSITIVE.test(t), t); assert.ok(SENSITIVE.test('处方单在抽屉里')); });
test('「整体重写」、代码名里的 Offer 不算私事', () => { for (const t of ['整体重写一遍', '全体重来', 'class ShopOfferRecord', 'offerType']) assert.ok(!SENSITIVE.test(t), t); for (const t of ['最近体重又涨了', '拿到offer了', 'two offers']) assert.ok(SENSITIVE.test(t), t); });

test('Codex 的费用：读缓存、写缓存各按各的价；同一个累计再报一遍、清零重来、中途换模型、去年的累计都不多算', async () => {
  const M = 1e6, use = (...rows) => run({ [X('a')]: rows }).then(({ c }) => c), cost = (n) => `按官方接口价折算，约 ${n} 元（非实付）`;
  // gpt-6.1-sol 每百万：输入 2、输出 10、读缓存 0.1、写缓存 2.5 美元。一次发了 1000 万，超过 27.2 万，输入和缓存两倍、输出一倍半：
  // (3 × 2 + 6 × 0.1 + 1 × 2.5) × 2 + 1 × 10 × 1.5 = 33.2 美元，× 6.7017 = 222.50 元
  const first = [meta('2026-05-06T10:00:00', 'a'), turn('2026-05-06T10:00:01'), spent('2026-05-06T10:01:00', [10 * M, M, 6 * M, M]), spent('2026-05-06T10:02:00', [10 * M, M, 6 * M, M])];
  const one = await use(...first); assert.deepEqual([one.tokens.big, one.tokens.unit, one.summary.cost], ['1100', '万 token', cost(222)]);
  // 累计变小是清零了，从头算：再加 1 × 4 + 0.1 × 15 = 5.5 美元，38.7 × 6.7017 = 259.36 元。
  // 换成 gpt-6.1-terra（1、5、0.05）：输入多了 200 万，其中 100 万读缓存，输出多了 20 万。(1 + 0.05) × 2 + 1 × 1.5 = 3.6 美元，42.3 × 6.7017 = 283.48 元
  const reset = [...first, spent('2026-05-13T10:00:00', [M, 0.1 * M])]; assert.equal((await use(...reset)).summary.cost, cost(259));
  const next = await use(...reset, turn('2026-05-20T10:00:00', 'gpt-6.1-terra'), spent('2026-05-20T10:01:00', [3 * M, 0.3 * M, M])); assert.equal(next.summary.cost, cost(283));
  assert.deepEqual(next.weeks.models, [['GPT-6.1 Sol', 'codex', 12.1 * M, 84.6], ['GPT-6.1 Terra', 'codex', 2.2 * M, 15.4]]); assert.deepEqual(next.weeks.weeks.slice(0, 3).map((w) => w[1]), [11 * M, 1.1 * M, 2.2 * M]);
  // 去年已经用掉 550 万，元旦又把它报了一遍，今年只多了 110 万：5.5 × 6.7017 = 36.86 元
  const old = await use(meta('2025-12-30T10:00:00', 'a'), turn('2025-12-30T10:00:00'), ...['2025-12-30T10:01:00', '2026-01-01T09:00:00'].map((t) => spent(t, [5 * M, 0.5 * M])), spent('2026-01-02T10:00:00', [6 * M, 0.6 * M], [M, 0.1 * M])); assert.deepEqual([old.tokens.big, old.tokens.unit, old.summary.cost], ['110', '万 token', cost(37)]);
});

test('费用：Claude 写一小时的缓存按两倍输入价，五分钟的按原价；没写清是哪种的按五分钟，token 总数不变', async () => {
  const w = (h, m) => { const a = answers('2026-05-06T10:20:00', '好', { tokens: [0, 0, 0, 1e6] }); if (h !== null) a.message.usage.cache_creation = { ephemeral_1h_input_tokens: h, ephemeral_5m_input_tokens: m }; return a; };
  const go = async (a) => { const { c } = await run({ [C('a')]: [...chat('2026-05-06', FIVE), a] }); return [c.days.tokens[nth('2026-05-06')], c.summary.cost.match(/约 (\d+) 元/)[1]]; };
  // Opus 5.5 输入 4、五分钟 5、一小时 8 美元：× 6.7017
  assert.deepEqual(await go(w(1e6, 0)), [1e6, '54']); assert.deepEqual(await go(w(0, 1e6)), [1e6, '34']); assert.deepEqual(await go(w(null)), [1e6, '34']); assert.deepEqual(await go(w(5e5, 5e5)), [1e6, '44']);
  assert.deepEqual(await go(w(3e6, 0)), [1e6, '54']); // 拆开的比总数还大：最多按总数算
  // 只剩每日统计的那 100 万写缓存，没写存多久：按还有记录的那部分的比例，也算一小时的，16 × 6.7017 = 107.2 元
  const left = await run({ [C('a')]: [...chat('2026-05-06', FIVE).filter((x) => x.type === 'user'), w(1e6, 0)], 'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: '2026-05-01', tokensByModel: { 'claude-opus-5-5': 1e6 } }], modelUsage: { 'claude-opus-5-5': { cacheCreationInputTokens: 2e6 } } })) });
  assert.equal(left.c.summary.cost, '按官方接口价折算，约 107 元（非实付）');
});

test('费用：一次发过去的内容超过门槛，这一次按高价算；同样多的 token 分成小份发就按原价，读缓存的也算在内', async () => {
  const codex = async (model, n, [i, o, c = 0]) => (await run({ [X('m')]: [meta('2026-05-06T10:00:00', 'm'), turn('2026-05-06T10:00:00', model), ...FIVE.map((x, k) => asks(`2026-05-06T10:0${k + 1}:00`, x)), ...Array.from({ length: n }, (_, k) => spent(later('2026-05-06T11:00:00', k * 60), [i, o, c].map((x) => x * (k + 1)), [i, o, c]))] })).c.summary.cost.match(/约 ([\d.]+) 元/)[1];
  assert.equal(await codex('gpt-5.4', 10, [300000, 1000]), '102'); assert.equal(await codex('gpt-5.4', 20, [150000, 500]), '51'); // 总数一样：(3 × 5 + 0.01 × 22.5)、(3 × 2.5 + 0.01 × 15) 美元
  assert.equal(await codex('gpt-6.2-sol', 10, [272000, 0]), '36'); assert.equal(await codex('gpt-6.2-sol', 10, [272001, 0]), '73');
  assert.equal(await codex('gpt-6.2-sol', 10, [300000, 0, 290000]), '6.6'); // 读缓存占大头，一样算超过：10 × (0.01 × 4 + 0.29 × 0.2) 美元
  assert.equal(await codex('gpt-5.3-codex', 10, [300000, 1000]), '36'); assert.equal(await codex('gpt-5.4-mini', 10, [300000, 1000]), '15'); // 这两个不分档
  const haiku = async (n, tokens) => (await run({ [C('a')]: [...chat('2026-05-06', FIVE), ...Array.from({ length: n }, (_, k) => answers(later('2026-05-06T11:00:00', k * 60), '好', { model: 'claude-haiku-5-5', tokens }))] })).c.summary.cost.match(/约 ([\d.]+) 元/)[1];
  assert.equal(await haiku(100, [100000, 0, 0, 0]), '6.7'); assert.equal(await haiku(100, [50000, 0, 60000, 0]), '19'); // 11 万，超过 10 万：(5 × 0.5 + 6 × 0.05) 美元
});

test('用量写得不全、写得不对的：只当没有，不拖累同一个文件里别的；没用量的模型不上榜，模型按用量从多到少排', async () => {
  const use = (t, tokens, o) => answers(t, '好', { tokens, ...o }), bare = answers('2026-05-06T10:21:00', '没写用量'), odd = use('2026-05-06T10:23:00', [-5000, '7000', null, 200]); delete bare.message.usage;
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), bare, use('2026-05-06T10:22:00', [9e6, 0, 0, 0], { model: '<synthetic>' }), odd, use('2026-05-12T10:00:00', [800, 0, 0, 0]), use('2026-05-13T10:00:00', [20000, 0, 0, 0], { model: 'claude-sonnet-5' }), use('2026-05-20T10:00:00', [0, 0, 0, 0], { model: 'claude-haiku-5-5' })],
    // 没有编号、只有请求编号的，也是各算各的
    [C('b')]: [1, 2].map((i) => answers(`2026-05-20T11:0${i}:00`, '好', { id: null, requestId: `r${i}`, tokens: [500, 0, 0, 0] })),
    // Codex 一开头常报一笔空的
    [X('c')]: [meta('2026-05-07T10:00:00', 'c'), turn('2026-05-07T10:00:01'), { timestamp: iso('2026-05-07T10:00:02'), type: 'event_msg', payload: { type: 'token_count', info: null } }, asks('2026-05-07T10:01:00', '把价目表也做出来'), spent('2026-05-07T10:02:00', [30000, 0])] });
  assert.equal(r.total, 6); assert.deepEqual(['05-06', '05-07', '05-12', '05-13', '05-20'].map((d) => r.c.days.tokens[nth(`2026-${d}`)]), [200, 30000, 800, 20000, 1000]); assert.deepEqual(r.data.warnings.filter((w) => /没读到|坏的/.test(w)), []);
  assert.deepEqual(r.c.weeks.models.map((m) => [m[0], m[2]]), [['GPT-6.1 Sol', 30000], ['Claude Sonnet 5', 20000], ['Claude Opus 5.5', 2000]]);
});

test('有几天聊过却没有用量记录：说清楚是几天；一点用量都没有的就不说', async () => {
  const told = async (...more) => (await run({ [C('a')]: [...chat('2026-05-06', FIVE), ...chat('2026-05-07', FIVE), ...chat('2026-05-08', FIVE), ...more] })).data.warnings;
  assert.match((await told(answers('2026-05-07T10:20:00', '好'))).join(), /^有 2 天聊过但没有留下用量记录/); assert.deepEqual(await told(), []);
});

test('数字怎么写：万和亿、三位有效数字、多少钱，每一档都对', async () => {
  // 全是输入，claude-opus-5-5 每百万 4 美元，× 6.7017
  for (const [n, big, unit, peak, yuan] of [[9999, null, null, null, '0.3 元'], [10000, '1', '万 token', '1 万 token', '0.3 元'], [123456, '12.3', '万 token', '12 万 token', '3.3 元'], [1234567, '123', '万 token', '123 万 token', '33 元'], [12345678, '1230', '万 token', '1235 万 token', '331 元'],
    [99960000, '1', '亿 token', '1 亿 token', '2680 元'], [1e8, '1', '亿 token', '1 亿 token', '2681 元'], [373028000, '3.7', '亿 token', '3.7 亿 token', '1 万元'], [4.31e9, '43.1', '亿 token', '43 亿 token', '11.6 万元'], [1.2324e11, '1230', '亿 token', '1232 亿 token', '330.4 万元']]) {
    const { c } = await run({ [C('a')]: [says('2026-05-06T10:00:00', '你好呀'), answers('2026-05-06T10:01:00', '好', { tokens: [n, 0, 0, 0] })] });
    assert.deepEqual([c.tokens?.big ?? null, c.tokens?.unit ?? null, c.summary.best.find((x) => x[0] === '用量最大的一天')?.[2] ?? null, c.summary.cost], [big, unit, peak, `按官方接口价折算，约 ${yuan}（非实付）`], String(n));
  }
});

// ---------- 时间 ----------
test('只算 2026 年、只算到截止时间；跨零点的算在新的一天', async () => {
  const files = { [C('a')]: [says('2025-12-31T23:59:59', '去年的话'), answers('2025-12-31T23:59:59', '去年'), says('2026-01-01T00:00:00', '新年第一句'), ...chat('2026-03-02', FIVE), says('2026-03-02T23:58:00', '还差最后一点'), says('2026-03-03T00:40:00', '终于做完了'),
    says('2026-10-28T21:30:40', '截止那一分钟里的'), says('2026-10-28T21:31:00', '截止之后的'), says('2027-01-01T00:00:00', '明年的话')] };
  const r = await run(files);
  assert.equal(r.total, 9); assert.equal(r.c.from, '2026-01-01'); assert.equal(r.c.to, '2026-10-28'); assert.equal(r.data.cutoff, '2026-10-28 21:30');
  assert.deepEqual([r.c.days.daily[0], r.c.days.daily[nth('2026-03-02')], r.c.days.daily[nth('2026-03-03')]], [1, 6, 1]);
  assert.deepEqual(r.c.best.items.find((x) => x[0] === '最晚的一次'), ['最晚的一次', '3 月 3 日', '凌晨 0:40']);
  const next = await run(files, { now: '2027-02-01T09:00' }); // 过了年再跑，截到年底
  assert.equal(next.data.cutoff, '2026-12-31 24:00'); assert.equal(next.c.to, '2026-12-31'); assert.equal(next.total, 10);
});

test('截止之后 AI 的回复不进材料，用截止之前的最后一句', async () => {
  const files = { [X('a')]: [meta('2026-10-28T20:00:00', 'a'), ...FIVE.map((x, i) => asks(`2026-10-28T20:0${i + 1}:00`, x)), replies('2026-10-28T20:10:00', '海报排好了'), replies('2026-10-28T21:40:00', '截止之后才印完'), replies('2027-01-02T09:00:00', '明年才送到')] };
  const r = await run(files), all = r.digest + JSON.stringify(r.cand); assert.match(all, /海报排好了/); assert.doesNotMatch(all, /才印完|才送到/);
  const next = await run(files, { now: '2027-02-01T09:00' }), late = next.digest + JSON.stringify(next.cand); assert.match(late, /才印完/); assert.doesNotMatch(late, /才送到/);
  const claude = { [C('a')]: [...chat('2026-10-28', FIVE), answers('2026-10-28T20:10:00', '海报排好了'), answers('2026-10-28T21:40:00', '截止之后才印完'), answers('2027-01-02T09:00:00', '明年才送到')] };
  const c = await run(claude), c1 = c.digest + JSON.stringify(c.cand); assert.match(c1, /海报排好了/); assert.doesNotMatch(c1, /才印完|才送到/);
  const d = await run(claude, { now: '2027-02-01T09:00' }), d1 = d.digest + JSON.stringify(d.cand); assert.match(d1, /才印完/); assert.doesNotMatch(d1, /才送到/);
});

test('过了年再跑：12 月 31 日的每日统计要算；当天还没过完就跑，那天的统计先不用', async () => {
  const stats = (date) => ({ 'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date, tokensByModel: { 'claude-opus-5-5': 17000 } }, { date: '2027-01-01', tokensByModel: { 'claude-opus-5-5': 5e6 } }] })) });
  for (const now of ['2027-01-01T00:05', '2027-02-01T09:00']) {
    const r = await run(stats('2026-12-31'), { now }); assert.ok(!r.empty); assert.deepEqual([r.c.tokens.big, r.c.tokens.unit], ['1.7', '万 token']); assert.equal(r.c.to, '2026-12-31'); assert.equal(r.data.cutoff, '2026-12-31 24:00');
  }
  assert.ok((await run(stats('2026-12-31'), { now: '2026-12-31T12:00' })).empty);
  const r = await run({ [C('a')]: [...chat('2026-12-30', FIVE), says('2026-12-31T23:59:30', '新年快乐'), answers('2026-12-31T23:59:50', '新年快乐'), says('2027-01-01T00:00:10', '明年的第一句')], ...stats('2026-12-31') }, { now: '2027-01-03T10:00' });
  assert.equal(r.total, 6); assert.equal(r.c.days.count, 2); assert.equal(r.c.days.daily[364], 1); assert.equal(r.c.days.tokens[364], 17000); assert.equal(r.c.rewind.end[1], '新年快乐');
});

test('每周用量：周日算这周、周一算下周，元旦那周从去年的周一算起；一样高取早的；没过完的要写明', async () => {
  const files = { [C('a')]: [['2026-01-01T00:00:00', 10000], ['2026-01-04T23:59:59', 20000], ['2026-01-05T00:00:00', 30000], ['2026-01-12T12:00:00', 5000]].map(([t, n]) => answers(t, '好', { tokens: [n, 0, 0, 0] })) };
  const weeks = async (now) => (await run(files, { now })).c.weeks, w = await weeks('2026-01-18T12:00');
  assert.deepEqual(w.weeks, [['2025-12-29', 30000], ['2026-01-05', 30000], ['2026-01-12', 5000]]); assert.equal(w.peak, '2025-12-29');
  for (const [now, want] of [['2026-01-17T23:59', '这周还没过完'], ['2026-01-18T12:00', '这周还没过完'], ['2026-01-18T23:58', '这周还没过完'], ['2026-01-18T23:59', undefined], ['2026-01-19T00:00', '这周还没过完'], ['2027-01-05T10:00', '只算到年底']]) assert.equal((await weeks(now)).partial, want, now);
  assert.deepEqual((await weeks('2026-01-19T00:00')).weeks.at(-1), ['2026-01-19', 0]); const all = (await weeks('2027-01-05T10:00')).weeks; assert.equal(all.length, 53); assert.equal(all.at(-1)[0], '2026-12-28');
});

test('来过多少天的几句话：周末、过了零点都要满三天才说；五点不算夜里；没来的比来的多就不提', async () => {
  const notes = async (now, ...list) => (await run({ [C('a')]: list.map((t) => says(`2026-05-${t}:00`, '再改一版')) }, { now: `2026-05-${now}` })).c.days.notes;
  // 5 月 6 日是周三，全年第 126 天（从 0 数是 125）；9、10、16 日是周末
  for (const [now, list, want] of [
    ['06T12:00', ['06T10:00'], [['从 5 月 6 日算起，一共 1 天。', []]]],
    ['08T12:00', ['06T10:00', '07T10:00'], [['从 5 月 6 日算起，一共 3 天。', []], ['没来的 1 天，希望你歇好了。', [127]]]],
    ['09T12:00', ['06T10:00', '08T10:00'], [['从 5 月 6 日算起，一共 4 天。', []], ['没来的 2 天，希望你歇好了。', [126, 128]]]], // 来的和没来的一样多，还说
    ['10T12:00', ['06T10:00', '08T10:00'], [['从 5 月 6 日算起，一共 5 天。', []]]],
    ['10T12:00', ['09T10:00', '10T10:00'], [['从 5 月 9 日算起，一共 2 天。', []]]],
    ['16T12:00', ['09T10:00', '10T10:00', '16T10:00'], [['从 5 月 9 日算起，一共 8 天。', []], ['有 3 天是周末。', [128, 129, 135]]]],
    ['08T12:00', ['06T00:00', '07T04:59', '08T05:00'], [['从 5 月 6 日算起，一共 3 天。', []]]],
    ['08T12:00', ['06T00:00', '07T04:59', '08T03:00', '08T03:10'], [['从 5 月 6 日算起，一共 3 天。', []], ['有 3 天，过了零点还在聊。', [125, 126, 127]]]],
  ]) assert.deepEqual((await notes(now, ...list)).map((x) => [x.text, x.mark]), want, list.join());
});

test('这一年的之最：每一项的日期、数字、单位都对；并列的取最早；总结图只拿前四项', async () => {
  const at = (...list) => list.map((t, i) => says(`2026-${t}:00`, `再改一版${'一二三四五六七八九十'[i % 10]}`)), four = (d) => [0, 1, 2, 3].map((i) => `${d}T10:0${i}`);
  // 5 月 6～8 日、6 月 1～3 日各连着三天；5 月 6 日和 6 月 1 日都是 4 句；夜里最晚的是 2:05，不是 1:59；5:00 不算夜里
  const list = at(...four('05-06'), '05-07T01:59', '05-07T02:05', '05-08T10:30', '05-08T05:00', ...four('06-01'), '06-02T15:00', '06-03T15:00'), use = [answers('2026-05-07T12:00:00', '好', { tokens: [1.5e8, 0, 0, 0] }), answers('2026-05-08T12:00:00', '好', { tokens: [1.4e8, 0, 0, 0] })];
  const { c } = await run({ [C('a')]: [...list, ...use] });
  assert.deepEqual(c.best.items, [['最热闹的一天', '5 月 6 日', '4 句'], ['最晚的一次', '5 月 7 日', '凌晨 2:05'], ['用量最大的一天', '5 月 7 日', '约 1.5 亿 token'], ['连续使用最久', '3 天', '5 月 6 日到 5 月 8 日'], ['最常聊天的时间', '上午 10 点', '9 句'], ['聊得最多的月份', '5 月', '8 句']]);
  assert.deepEqual(c.summary.best, [['最热闹的一天', '5 月 6 日', '4 句'], ['最晚的一次', '5 月 7 日', '凌晨 2:05'], ['用量最大的一天', '5 月 7 日', '1.5 亿 token'], ['连续使用最久', '3 天', '一天没落']]); assert.deepEqual(c.summary.instead, ['最常聊天的时间', '上午 10 点', '9 句']);
  const names = async (...t) => (await run({ [C('a')]: at(...t) })).c.summary.best.map((x) => x.join(' '));
  assert.deepEqual(await names('05-06T10:00', '05-07T11:00'), ['最热闹的一天 5 月 6 日 1 句']); // 连着两天不说，一个钟头里不到三句不说，只有一个月不说
  assert.deepEqual(await names('05-06T04:59', '05-06T05:00'), ['最晚的一次 5 月 6 日 凌晨 4:59']); // 只来过一天，不说哪天最热闹
  assert.deepEqual(await names('05-06T05:00'), []); assert.deepEqual(await names('05-31T10:00', '06-01T11:00'), ['最热闹的一天 5 月 31 日 1 句', '聊得最多的月份 5 月 1 句']);
});

test('几点钟怎么说：凌晨、早上、上午、中午、下午、晚上的分界都对', async () => {
  for (const [h, want] of [[0, '凌晨 0 点'], [5, '凌晨 5 点'], [6, '早上 6 点'], [8, '早上 8 点'], [9, '上午 9 点'], [11, '上午 11 点'], [12, '中午 12 点'], [13, '下午 1 点'], [17, '下午 5 点'], [18, '晚上 6 点'], [23, '晚上 11 点']]) {
    const { c } = await run({ [C('a')]: [0, 1, 2].map((i) => says(`2026-05-06T${String(h).padStart(2, '0')}:5${i}:00`, FIVE[i])) }); assert.deepEqual(c.summary.best.find((x) => x[0] === '最常聊天的时间'), ['最常聊天的时间', want, '3 句'], String(h));
    assert.ok(!c.summary.instead); // 已经在前四项里的，不再当「最晚的一次」的替补，不然勾掉以后会出现两份
  }
});

test('你不在时：离开之后 AI 干了多久，子任务算，定时程序不算，同时在干的分开放', async () => {
  const work = (from, min, o) => Array.from({ length: min + 1 }, (_, i) => answers(+new Date(from) + i * 6e4, '在做', o));
  const night = (o) => ({
    [C('a')]: [...chat('2026-05-06', FIVE), says('2026-05-06T23:00:00', '先休息了，你接着排版'), ...work('2026-05-06T23:00:30', 90, { sessionId: 'a' }), says('2026-05-07T08:00:00', '早，看看结果')],
    [C('a/subagents/agent-1')]: work('2026-05-06T23:30:00', 60, { sessionId: 'a', isSidechain: true }),
    [C('cron')]: work('2026-05-06T23:10:00', 200, { sessionId: 'cron', entrypoint: 'sdk-cli' }), ...o,
  });
  const { c } = await run(night());
  assert.equal(c.away.from, '23:00'); assert.equal(c.away.to, '08:00'); assert.equal(c.away.total, 540);
  assert.equal(c.away.lanes, 2); assert.equal(c.away.night.length, 2); // 90 + 60 分钟，定时的 200 分钟没算进来
  assert.equal(c.away.hours, 3); assert.match(c.away.sub, /离开了 9 个小时/);
  assert.ok(!(await run({ [C('a')]: chat('2026-05-06', FIVE) })).c.away);
});

test('你不在时：写明是定时任务的 Codex 不算；主会话没留下动作，派出去的子任务照算；同一场接着写的几个文件都算', async () => {
  const mine = { [C('a')]: [says('2026-05-06T10:00:00', '先休息了，你接着排版', { sessionId: 'a' }), says('2026-05-06T15:00:00', '看看结果', { sessionId: 'a' })] };
  const busy = (from, min) => Array.from({ length: min + 1 }, (_, i) => turn(later(from, i * 60))), t = '2026-05-06T10:01:00', auto = (o) => ({ [X('x')]: [meta(t, 'x', { source: 'exec', originator: 'codex_exec', ...o }), ...busy(t, 60), spent(later(t, 3600), [20000, 100])] });
  const replied = { [C('b')]: [says('2026-05-06T10:00:00', '先休息了，你接着排版', { sessionId: 'b' }), answers('2026-05-06T10:00:20', '好', { sessionId: 'b' })] };
  assert.equal((await run({ ...mine, ...replied, ...auto() })).c.away.hours, 1); // 没写明是谁开的，又紧跟着本人的动作，当成 AI 叫来帮忙的
  assert.ok(!(await run({ ...mine, ...replied, ...auto({ thread_source: 'automation' }) })).c.away);
  const sub = { [C('a/subagents/agent-1')]: Array.from({ length: 61 }, (_, i) => answers(later(t, i * 60), '在做', { sessionId: 'a', isSidechain: true })) };
  assert.equal((await run({ ...mine, ...sub })).c.away?.hours, 1);
  const part = (from, min) => [meta(from, 'p'), ...busy(from, min), spent(later(from, min * 60), [20000, 100])];
  assert.equal((await run({ ...mine, [X('p1')]: part('2026-05-06T10:10:00', 120), [X('p2')]: part('2026-05-06T13:00:00', 60) })).c.away.hours, 3);
});

test('你不在时：离开满 3 小时、不超过一天，AI 干满 1 小时才算；隔 2 分钟以内算一直在干', async () => {
  const away = async (back, work) => (await run({ [C('a')]: [says('2026-05-06T10:00:00', '先休息了，你接着排版'), ...work.map((x) => ({ ...x, sessionId: 'a' })), says(back, '看看结果')] })).c.away, hour = working('2026-05-06T10:00:00', 60);
  for (const [back, total] of [['2026-05-06T12:59:59', undefined], ['2026-05-06T13:00:00', 180], ['2026-05-07T10:00:00', 1440], ['2026-05-07T10:00:01', undefined]]) assert.equal((await away(back, hour))?.total, total, back);
  assert.equal(await away('2026-05-06T15:00:00', working('2026-05-06T10:00:00', 59)), undefined);
  assert.deepEqual((await away('2026-05-06T15:00:00', working('2026-05-06T10:00:00', 60, {}, 120))).night, [[0, 60, 0, 0]]); assert.equal(await away('2026-05-06T15:00:00', working('2026-05-06T10:00:00', 180, {}, 121)), undefined);
  assert.match((await away('2026-05-06T13:00:00', working('2026-05-06T10:00:00', 144))).sub, /一直在干活/); assert.match((await away('2026-05-06T13:00:00', working('2026-05-06T10:00:00', 143))).sub, /其中 2 个小时它在干活/);
  // Codex 一样
  const codex = async (sec) => (await run({ [C('a')]: [says('2026-05-06T10:00:00', '先休息了，你接着排版'), says('2026-05-06T15:00:00', '看看结果')], [X('b')]: [meta('2026-05-06T10:00:00', 'b'), ...turning('2026-05-06T10:00:00', 122, sec)] })).c.away?.hours; assert.deepEqual([await codex(120), await codex(121)], [2, undefined]);
});

test('你不在时：前一个干完、后一个接上的画在同一行；歇一会儿回来的还在原来那行；十几个同时干只画 12 行', async () => {
  const night = async (...list) => (await run({ [C('a')]: [says('2026-05-06T10:00:00', '先休息了，你接着排版'), says('2026-05-06T16:00:00', '看看结果')], ...Object.fromEntries(list.map((spans, i) => [X(`b${i}`), [meta('2026-05-06T10:00:00', `b${i}`), ...spans.flatMap(([from, min]) => turning(`2026-05-06T${from}:00`, min))]])) })).c.away;
  const one = await night([['10:00', 40]], [['10:45', 45]]); assert.deepEqual([one.lanes, one.night], [1, [[0, 40, 0, 1], [45, 90, 0, 1]]]);
  const back = await night([['10:00', 30]], [['10:10', 30], ['11:00', 30]]); assert.deepEqual([back.lanes, back.night], [2, [[0, 30, 0, 1], [10, 40, 1, 1], [60, 90, 1, 1]]]); assert.match(back.sub, /最多 2 个 AI 同时/);
  const many = await night(...Array.from({ length: 14 }, () => [['10:00', 10]])); assert.deepEqual([many.lanes, many.night.length, many.hours], [12, 12, 2]); assert.match(many.sub, /最多 14 个 AI 同时/);
});

test('你不在时：断断续续干了六百多回，只少画最短的那些，页还在，小时数不少', async () => {
  // 每隔 135 秒干一回：500 回各 12 秒，120 回各 6 秒，一共 6720 秒
  const rows = Array.from({ length: 620 }, (_, i) => [0, i % 31 < 6 ? 6 : 12].map((x) => turn(later('2026-05-06T10:00:00', i * 135 + x)))).flat();
  const { away } = (await run({ [C('a')]: [says('2026-05-06T10:00:00', '先休息了，你接着排版'), says('2026-05-07T09:50:00', '看看结果')], [X('b')]: [meta('2026-05-06T10:00:00', 'b'), ...rows] })).c;
  assert.equal(away.night.length, 500); assert.ok(away.night.every((x, i, a) => x[1] - x[0] > 0.15 && (!i || x[0] > a[i - 1][0]))); assert.deepEqual([away.hours, away.lanes], [2, 1]);
});

test('你不在时：程序调起的 Codex，开始时前后 2 分钟内有本人的会话在干活，才算叫来帮忙的', async () => {
  // 本人的三场加起来 59 分钟，不满一小时：Codex 9:55～10:02，Claude 10:00～10:08、10:01～10:45。程序那场干 70 分钟，算进来才有这一页
  const mine = { [C('a')]: [says('2026-05-06T09:50:00', '先休息了，你接着排版'), ...working('2026-05-06T10:00:00', 8), says('2026-05-06T14:00:00', '看看结果')], [C('b')]: [says('2026-05-06T09:49:00', '价目表也排一下'), ...working('2026-05-06T10:01:00', 44)], [X('c')]: [meta('2026-05-06T09:49:30', 'c'), asks('2026-05-06T09:49:30', '封面也画一张'), ...turning('2026-05-06T09:55:00', 7)] };
  for (const [t, want] of [['09:52:50', false], ['09:53:10', true], ['10:40:00', true], ['10:46:50', true], ['10:47:10', false]]) assert.equal(!!(await run({ ...mine, [X('p')]: [meta(`2026-05-06T${t}`, 'p', { source: 'exec', originator: 'codex_exec' }), ...turning(`2026-05-06T${t}`, 70)] })).c.away, want, t);
});

test('你不在时：自动审批的不算；别的软件里派出去的算；分叉时先抄一遍旧的，后面自己干的照算', async () => {
  const mine = { [C('a')]: [says('2026-05-06T10:00:00', '先休息了，你接着排版'), says('2026-05-06T15:00:00', '看看结果')] }, t = '2026-05-06T10:01:00', hours = async (more) => (await run({ ...mine, ...more })).c.away?.hours;
  const sub = (o) => ({ [X('p')]: [meta(t, 'p')], [X('g')]: [meta(t, 'g', { parent_thread_id: 'p', ...o }), ...turning(t, 70)] });
  assert.equal(await hours(sub({ source: { subagent: { other: 'review' } }, thread_source: 'subagent' })), 1); assert.equal(await hours(sub({ source: { subagent: { other: 'guardian' } }, thread_source: 'subagent' })), undefined);
  const t3 = (text) => ({ [C('t3')]: [says(t, text, { entrypoint: 't3-code', origin: undefined }), ...working(t, 70)] }); assert.equal(await hours(t3('Delegated task from another agent')), 1); assert.equal(await hours(t3('Note: the T3 server restarted')), undefined);
  assert.equal(await hours({ [X('f')]: [meta(t, 'f', { forked_from_id: 'p' }), begins(t), turn(t), begins(t, '2026-05-05T09:00:00'), turn(t), begins(later(t, 1)), ...turning(later(t, 1), 70)] }), 1);
});

// ---------- 兜底 ----------
test('只有 Claude、只有 Codex、只说英文、Windows 的路径和换行', async () => {
  const claude = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:20:00', '好')] });
  assert.deepEqual(claude.c.tools, ['Claude']); assert.equal(claude.total, 5);
  const EN = ['Make a poster for my flower shop', 'Can you make the title shorter?', 'Warmer colors please', 'Are you sure this fits one page?', 'Great, ship it'];
  const win = lines([meta('2026-05-06T10:00:00', 'w', { cwd: 'C:\\Users\\Lin\\shop' }), turn('2026-05-06T10:00:01'), ...EN.map((x, i) => asks(`2026-05-06T1${i}:00:00`, x)), spent('2026-05-06T15:00:00', [20000, 100])], '\r\n');
  const codex = await run({ [X('w')]: Buffer.from(win) });
  assert.deepEqual(codex.c.tools, ['Codex']); assert.equal(codex.total, 5); assert.equal(codex.data.warnings.length, 0);
  assert.equal(codex.c.rewind.first[1], EN[0]); assert.ok(codex.cand.quotes.some((q) => q.text === EN[3]));
  assert.equal(codex.c.tokens.unit, '万 token');
});

test('只有一句话：不崩，缺的页不出，不留空标题和 0', async () => {
  const r = await run({ [C('a')]: [says('2026-05-06T10:00:00', '你好呀')] });
  assert.equal(r.c.days.count, 1); assert.match(r.c.days.sub, /1 句/);
  for (const k of ['rewind', 'best', 'tokens', 'weeks', 'long', 'away']) assert.ok(!(k in r.c), `不该有 ${k}`);
  assert.deepEqual(r.c.summary.stats.map((x) => x[1]), ['天', '句']); assert.equal(r.c.summary.cost, '');
});

test('有用量没有句数：只出用量那几页', async () => {
  const r = await run({ [C('a')]: [answers('2026-05-06T10:00:00', '好', { tokens: [9e6, 1e6, 0, 0] })] });
  assert.ok(!r.empty && !r.c.days && !r.c.rewind && r.c.tokens); assert.equal(r.c.from, '2026-05-06'); assert.equal(r.c.summary.stats.length, 1);
});

test('一条记录都没有：照样出一份，写明没有找到，不出现 0', async () => {
  const r = await run({}); assert.ok(r.empty); assert.equal(r.data.empty, true); assert.deepEqual([r.c.from, r.c.to], ['2026-01-01', '2026-10-28']);
  assert.deepEqual(Object.keys(r.c).sort(), ['from', 'summary', 'to', 'tools']); assert.deepEqual(r.c.summary.stats, []); assert.match(r.digest, /没有找到 2026 年的记录/);
  const pc = computer({}), out = cli(['--claude-dir', pc.claudeDir, '--codex-dir', pc.codexDir, '--work', pc.work, '--now', NOW]);
  assert.equal(out.status, 0, out.stderr); assert.match(out.stdout, /^没有找到 2026 年的记录/); assert.doesNotMatch(out.stdout, /读不了/);
  const bare = cli(['--work', pc.work]); // 两个工具都没装过，连目录都没有
  assert.equal(bare.status, 0, bare.stderr); assert.match(bare.stdout, /^没有找到 2026 年的记录/);
});

test('坏行跳过并说出来，正在写的最后半行不算坏', async () => {
  const r = await run({ [C('a')]: Buffer.from(`${lines(chat('2026-05-06', FIVE))}{"type":"user","timestamp":坏的}\n{"type":"user","timesta`) });
  assert.equal(r.total, 5); assert.ok(r.data.warnings.some((w) => /有 1 行/.test(w)));
});

test('冒号后面带空格的 JSONL 也读得到，和紧凑的混在一起也行；哪种坏行都记数，空行不算', async () => {
  const loose = (x) => JSON.stringify(x, null, 1).replace(/\n\s*/g, ' '), python = (x) => loose(x).replace(/^\{ /, '{').replace(/ \}$/, '}');
  const a = [...chat('2026-05-06', FIVE), answers('2026-05-06T10:20:00', '好')], b = [meta('2026-05-07T10:00:00', 'b'), turn('2026-05-07T10:00:01'), asks('2026-05-07T10:00:30', '把价目表也做出来'), spent('2026-05-07T10:01:00', [300, 100])];
  for (const how of [loose, python, (x, i) => (i % 2 ? python(x) : JSON.stringify(x))]) {
    const r = await run({ [C('a')]: a.map(how), [X('b')]: b.map(how) });
    assert.equal(r.total, 6); assert.deepEqual([r.c.days.tokens[nth('2026-05-06')], r.c.days.tokens[nth('2026-05-07')]], [1000, 400]); assert.deepEqual(r.data.warnings, []);
  }
  const torn = ['写坏的一行', '{"type":"file-history-snapshot","messageId":"a1', '{"type": "user", "timesta', '\0'.repeat(40)];
  const r = await run({ [C('a')]: Buffer.from(lines([...a, ...torn, '', '   ', '\r'])), [X('b')]: Buffer.from(`${lines([...b, ...torn])}{"timestamp": "2026-05`) });
  assert.equal(r.total, 6); assert.ok(r.data.warnings.some((w) => /有 8 行/.test(w)), r.data.warnings.join());
});

test('很长的文件分几次读：断在一个汉字中间也不乱码；最后一行没换行的也算，写到一半的只丢那一行', async () => {
  const size = (x) => Buffer.byteLength(x), first = '春天的花都到齐了，照着这张排', last = '就用这一版，印两百张', t = '2026-05-06T10:00:00';
  for (const eol of ['\n', '\r\n']) {
    const head = lines([meta(t, 'a')], eol), ask = lines([asks(later(t, 60), first)], eol), at = size(ask.slice(0, ask.indexOf('花'))) + 1, empty = size(lines([output(t, '')], eol));
    // 每次读 4 MB：垫一段工具的输出，让「花」字正好断在第一次和第二次中间；后面再来一行 9 MB 的，要读好几次才读得完
    const body = `${head}${lines([output(t, 'x'.repeat((4 << 20) - at - empty - size(head)))], eol)}${ask}${lines([output(t, 'y'.repeat(9 << 20)), asks(later(t, 120), '字号再大一点')], eol)}`, end = JSON.stringify(asks(later(t, 180), last));
    assert.equal(Buffer.from(body).subarray((4 << 20) - 1, (4 << 20) + 2).toString(), '花');
    const files = [[X('a'), Buffer.from(body + end), 3], [X('a'), Buffer.from(body + end.slice(0, -20)), 2]]; if (zlib.zstdCompressSync) files.push([`${X('a')}.zst`, zlib.zstdCompressSync(Buffer.from(body + end)), 3]);
    for (const [f, b, n] of files) { const r = await run({ [f]: b, [C('z')]: chat('2026-05-05', FIVE) }); assert.equal(r.total, 5 + n); assert.deepEqual(r.cand.quotes.slice(5).map((q) => q.text), [first, '字号再大一点', last].slice(0, n)); assert.deepEqual(r.data.warnings, []); }
  }
});

test('读到一个文件时线程整个倒了：换个线程接着读，只少那一个，说得出原因', () => {
  const pc = computer({ ...Object.fromEntries(['06', '07', '08'].map((d) => [C(d), chat(`2026-05-${d}`, FIVE)])), [C('bad')]: chat('2026-05-09', FIVE) }), crash = path.join(pc.root, 'crash.cjs');
  fs.writeFileSync(crash, "const fs = require('fs'), open = fs.openSync; fs.openSync = (f, ...x) => { if (String(f).endsWith('bad.jsonl')) process.nextTick(() => { throw Object.assign(new Error('x'), { code: 'EWEIRD' }); }); return open(f, ...x); };");
  const r = cli(['--claude-dir', pc.claudeDir, '--codex-dir', pc.codexDir, '--work', pc.work, '--now', NOW], { NODE_OPTIONS: `--require=${crash}` });
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /15 句/); assert.match(r.stdout, /提醒：Claude 有 1 个文件或目录没读到.*读不了（EWEIRD）。再扫一次试试/);
});

test('记录多、读得久：每隔一会儿报一次读到第几个，不是每个文件都报', async (t) => {
  const pc = computer(Object.fromEntries(Array.from({ length: 10 }, (_, i) => [C(`a${i}`), chat(`2026-05-1${i}`, FIVE)]))), said = [], now = Date.now; let at = now();
  t.mock.method(Date, 'now', () => (at += 6000)); await scan({ claudeDir: pc.claudeDir, codexDir: pc.codexDir, work: pc.work, now: NOW, log: (x) => said.push(x) }); // 每看一次表过 6 秒，满 15 秒报一次
  assert.deepEqual(said, [3, 6, 9].map((n) => `读到第 ${n} 个文件，一共 10 个`));
});

test('Codex 文件开头那行坏了：认不出是谁说的，话不算，用量照算；开头没写编号的话也算；都有压缩的一份时不算两遍', async () => {
  const rows = ['{"timestamp":"2026-05-06T10:00:00Z","type":"session_meta","payload":{"id":"a","sour', turn('2026-05-06T10:00:01'), asks('2026-05-06T10:01:00', '这句不知道是谁说的'), spent('2026-05-06T10:02:00', [20000, 0])], none = [meta('2026-05-07T10:00:00'), turn('2026-05-07T10:00:01'), asks('2026-05-07T10:01:00', '把价目表也做出来'), spent('2026-05-07T10:02:00', [3000, 0])], files = { [C('a')]: chat('2026-05-06', FIVE), [X('b')]: rows, [X('d')]: none };
  if (zlib.zstdCompressSync) for (const [n, x] of [['b', rows], ['d', none]]) files[`codex/archived_sessions/rollout-${n}.jsonl.zst`] = zlib.zstdCompressSync(Buffer.from(lines(x)));
  const r = await run(files); assert.equal(r.total, 6); assert.deepEqual([r.c.days.tokens[nth('2026-05-06')], r.c.days.tokens[nth('2026-05-07')]], [20000, 3000]); assert.deepEqual(r.data.warnings, ['有 1 行记录是坏的，已经跳过']);
});

test('对话的标题：自己改过的优先，没改过用软件起的；Codex 的在另一个文件里；AI 最后的话只认它说的，不拿想的过程顶替', async () => {
  const auto = { type: 'ai-title', aiTitle: '花店开业海报', sessionId: 's' }, own = { type: 'custom-title', customTitle: '五月的新菜单', sessionId: 's' }, think = replies('2026-05-08T10:09:00', '先想想怎么排'); think.payload.item.type = 'Reasoning';
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), auto], [C('b')]: [own, ...chat('2026-05-07', FIVE), auto], [X('c')]: [meta('2026-05-08T10:00:00', 'c'), ...FIVE.map((x, i) => asks(`2026-05-08T10:0${i + 1}:00`, x)), replies('2026-05-08T10:08:00', '价签排好了'), think], 'codex/session_index.jsonl': [{ id: 'c', thread_name: '重排一遍价签' }, { id: 'c', thread_name: '' }] });
  assert.deepEqual(r.cand.sessions.map((s) => s.title), ['花店开业海报', '五月的新菜单', '重排一遍价签']); assert.equal(r.cand.sessions[2].end, '价签排好了');
});

test('正文里碰巧写了记录里的类型名：照样算本人说的；字段次序不一样的也认得出', async () => {
  const words = ['token_count', 'session_meta', 'turn_context', 'task_started', 'UserMessage'], at = (i) => `2026-05-07T1${i}:00:00`;
  const r = await run({ [C('a')]: [says('2026-05-06T10:00:00', '类名改成 page-title'), says('2026-05-06T10:05:00', '再短一点', { gitBranch: 'new-title' }), { type: 'custom-title', customTitle: '花店海报', sessionId: 'a' }],
    [X('new')]: [meta('2026-05-07T09:00:00', 'n'), ...words.map((x, i) => asks(at(i), x))], [X('old')]: [meta('2026-05-08T09:00:00', 'o'), ...words.map((x, i) => sent(`2026-05-08T1${i}:00:00`, x))],
    [X('flip')]: [meta('2026-05-09T09:00:00', 'p'), asks('2026-05-09T10:00:00', '换成横版'), spent('2026-05-09T10:01:00', [300, 100])].map(({ timestamp, type, payload: { type: kind, ...rest } }) => ({ payload: { ...rest, type: kind }, type, timestamp })) });
  assert.deepEqual(['06', '07', '08', '09'].map((d) => r.c.days.daily[nth(`2026-05-${d}`)]), [2, 5, 5, 1]); assert.equal(r.c.days.tokens[nth('2026-05-09')], 400);
  assert.ok(r.cand.sessions.some((x) => x.title === '花店海报')); assert.deepEqual(r.data.warnings.filter((w) => /坏的/.test(w)), []);
});

test('只有一部分字段带空格的也读得到；类型写坏的、提问历史里写坏的行都记数', async () => {
  const mixed = (x) => JSON.stringify({ custom: 1, ...x }).replace('"type":"user"', '"type": "user"'), h = JSON.stringify({ display: '帮我起个店名', timestamp: +new Date('2026-04-02T09:00:00'), sessionId: 'gone' });
  const tail = JSON.stringify(sent('2026-05-07T10:00:00', '把价目表也做出来')).replace('"payload":{"type":"message","role":"user"', '"payload": {"type": "message", "role": "user"');
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE).map(mixed), '{"custom":1,"type":bad_json}'], [X('b')]: [meta('2026-05-07T09:00:00', 'b'), tail], [X('old')]: [{ id: 'o', timestamp: '2025-06-01T10:00:00Z' }, { type: 'message', role: 'user', content: [{ type: 'input_text', text: '去年的旧格式' }] }], 'claude/history.jsonl': Buffer.from(`${h}\n{"display":写坏的一行}\n\n{"display":"还没写`) });
  assert.equal(r.total, 7); assert.ok(r.data.warnings.includes('有 2 行记录是坏的，已经跳过'), r.data.warnings.join());
});

test('时间写坏的：能认出来的照算，认不出来的只跳过那一条，并说出来', async () => {
  const at = +new Date('2026-04-02T09:00:00'), row = (display, timestamp) => ({ display, timestamp, sessionId: 'gone' }), day = (date, n) => ({ date, tokensByModel: { 'claude-opus-5-5': n } });
  const r = await run({ [C('a')]: chat('2026-05-06', FIVE),
    'claude/history.jsonl': [row('时间写成了字符串', String(at)), row('时间写成了日期', iso(at + 6e5)), row('时间是乱写的', '昨天下午'), row('没有时间', null)],
    'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [day('2026-04-99', 17000), day('2026-02-30', 17000), day('2026-04-02', 23000), day('2025-12-31', 9000)] })) });
  assert.equal(r.total, 7); assert.equal(r.c.days.daily[nth('2026-04-02')], 2); assert.equal(r.c.days.tokens.reduce((a, b) => a + b), 23000);
  assert.ok(r.data.warnings.includes('有 4 行记录是坏的，已经跳过'), r.data.warnings.join());
});

test('时间的类型不对、写了不存在的日期：只跳过那一行并记数，别的照算', async () => {
  const odd = { toString: 'now' }, bad = [odd, '2026-02-30T10:20:00Z', '2026-04-31T10:20:00+08:00'], at = (x, timestamp) => ({ ...x, timestamp });
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), ...bad.map((t) => at(says('2026-05-06T12:00:00', '这一句的时间是坏的'), t))],
    [X('b')]: [meta('2026-05-07T10:00:00', 'b'), ...bad.map((t) => at(asks('2026-05-07T10:00:00', '这一句的时间也是坏的'), t)), asks('2026-05-07T10:01:00', '把价目表也做出来'), spent('2026-05-07T10:02:00', [300, 100])],
    'claude/history.jsonl': bad.map((timestamp) => ({ display: '历史里时间坏的', timestamp, sessionId: 'gone' })), 'codex/history.jsonl': [{ session_id: 'gone2', text: '时间坏的', ts: odd }, { session_id: 'gone2', text: '帮我起个店名', ts: +new Date('2026-04-02T09:00:00') / 1000 }],
    'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: odd, tokensByModel: { 'claude-opus-5-5': 9000 } }, { date: '2026-05-06', tokensByModel: { 'claude-opus-5-5': 17000 } }] })) });
  assert.equal(r.total, 7); assert.equal(r.c.days.count, 3); assert.equal(r.c.days.tokens.reduce((a, b) => a + b), 17400);
  assert.deepEqual(r.data.warnings.filter((w) => /坏的|没算出来/.test(w)), ['有 11 行记录是坏的，已经跳过']);
});

test('没想到的错：哪一步抛错就只少哪一页，别的照常，提醒里说清楚', async () => {
  const max = Math.max, boom = () => { throw new Error('没想到的情况'); }, work = Array.from({ length: 91 }, (_, i) => answers(later('2026-05-06T23:00:30', i * 60), '在做', { tokens: [1e5, 1e4, 0, 0] }));
  const files = { [C('a')]: [...chat('2026-05-06', FIVE), says('2026-05-06T23:00:00', '先休息了，你接着排版'), ...work, says('2026-05-07T08:00:00', '早，看看结果'), ...chat('2026-06-02', FIVE), says('2026-06-03T00:30:00', '颜色还是再暖一点')] };
  const all = await run(files), pages = Object.keys(all.c).filter((k) => typeof all.c[k] === 'object' && k !== 'tools'); assert.deepEqual(pages, ['rewind', 'days', 'best', 'tokens', 'weeks', 'away', 'summary']); assert.deepEqual(all.data.warnings.filter((w) => /没算出来/.test(w)), []);
  for (const [where, how, fake, lost, says] of [
    [Array.prototype, 'findIndex', boom, ['away'], '「你不在时」这一页没算出来，先不放'],
    [Math, 'max', (...a) => (a.length === 24 ? boom() : max(...a)), ['best'], '「之最」这一页没算出来，先不放'],
    [PRICES, 'find', boom, ['tokens', 'weeks'], 'token 用量没算出来，先不放'],
    [Intl.Segmenter.prototype, 'segment', boom, [], '给 AI 挑的原话和对话没算出来，先不放'],
    [SENSITIVE, 'test', boom, [], '给 AI 挑的原话和对话没算出来，先不放'],
    [Array.prototype, 'fill', boom, pages.filter((k) => k !== 'summary'), '页面上的数字没算出来，先不放'],
  ]) {
    const old = Object.getOwnPropertyDescriptor(where, how); let r;
    Object.defineProperty(where, how, { value: fake, configurable: true, writable: true }); try { r = await run(files); } finally { if (old) Object.defineProperty(where, how, old); else delete where[how]; }
    assert.deepEqual(pages.filter((k) => !(k in r.c)), lost, how); assert.deepEqual(r.data.warnings.filter((w) => /没算出来/.test(w)), [says]); assert.ok(r.digest.includes(says));
    if (/原话/.test(says)) { assert.deepEqual([r.cand.quotes, r.cand.sessions, r.cand.words], [[], [], []]); assert.doesNotMatch(r.digest + JSON.stringify(r.c), /海报|排版|最晚的一次/); } // 分不清哪些是私事时，一句原话都不放，夜里几点聊的也不说
  }
});

test('文件读不了和没有记录分得开', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const pc = computer({ [C('a')]: chat('2026-05-06', FIVE), [C('b')]: chat('2026-05-07', FIVE) }), args = ['--claude-dir', pc.claudeDir, '--codex-dir', pc.codexDir, '--work', pc.work, '--now', NOW];
  fs.chmodSync(path.join(pc.root, C('b')), 0);
  const some = cli(args); assert.equal(some.status, 0, some.stderr); assert.match(some.stdout, /5 句/); assert.match(some.stdout, /有 1 个文件或目录没读到，数字可能偏少.*没有权限/);
  fs.chmodSync(path.join(pc.root, C('a')), 0);
  const none = cli(args); assert.equal(none.status, 0, none.stderr); assert.match(none.stdout, /^没有读到 2026 年的记录，但有的文件读不了/);
});

test('只剩每日统计、它又读不了或坏了：说出来，不能说成没有记录', async (t) => {
  const torn = { 'claude/stats-cache.json': Buffer.from('{"dailyModelTokens":[{"date":"2026-05-06","tokensBy') }, unread = (r, re) => {
    assert.ok(r.empty); assert.equal(r.data.warnings.length, 1); assert.match(r.data.warnings[0], re); assert.match(r.digest, /没有读到 2026 年的记录/); assert.ok(clean(r.data).unread, '网页也要写没有读到');
  };
  unread(await run(torn), /^Claude 有 1 个.*stats-cache\.json 里，内容坏了/);
  const pc = computer(torn), read = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (f, ...x) => { if (String(f).endsWith('stats-cache.json')) throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); return read(f, ...x); });
  const r = await scan({ claudeDir: pc.claudeDir, codexDir: pc.codexDir, work: pc.work, now: NOW, log: () => {} }); unread({ ...r, digest: read(path.join(r.work, 'digest.md'), 'utf8') }, /^Claude 有 1 个.*没有权限.*允许读/);
});

test('读不了的按工具和原因分开说，每类写清几个、怎么办；不带出项目名', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const pc = computer({ [C('a')]: chat('2026-05-06', FIVE), [C('b')]: chat('2026-05-07', FIVE), [C('c')]: chat('2026-05-08', FIVE), [`${X('z')}.zst`]: Buffer.from('x') });
  for (const x of ['b', 'c']) fs.chmodSync(path.join(pc.root, C(x)), 0);
  const w = (await scan({ claudeDir: pc.claudeDir, codexDir: pc.codexDir, work: pc.work, now: NOW, log: () => {}, zstd: false })).data.warnings.filter((x) => /没读到/.test(x));
  assert.equal(w.length, 2, w.join()); assert.ok(w.some((x) => /^Claude 有 2 个.*没有权限.*允许读/.test(x)), w.join()); assert.ok(w.some((x) => /^Codex 有 1 个.*22\.15/.test(x)), w.join());
  assert.doesNotMatch(w.join(), /home-lin-shop/);
  const { sources: { skipped } } = JSON.parse(fs.readFileSync(path.join(pc.work, 'data.json'), 'utf8')); // 文件里也不留完整路径，工具、原因、几个就够
  assert.deepEqual(skipped.map((x) => [x.tool, x.n]).sort(), [['Claude', 2], ['Codex', 1]]); assert.ok(skipped.every((x) => x.why)); assert.doesNotMatch(JSON.stringify(skipped), /shop|jsonl"|codex\/sessions/);
});

test('打印实际读了哪几个目录，不带用户名', async () => {
  const pc = computer({ 'home/.claude/history.jsonl': [{ display: '帮我写一张海报', timestamp: +new Date('2026-05-06T10:00:00'), sessionId: 'a' }], 'home/.codex-work/sessions/rollout-a.jsonl': [meta('2026-05-06T10:00:00', 'a')], 'home/.codex-empty/config.toml': Buffer.from('') });
  const home = path.join(pc.root, 'home'), out = cli(['--work', pc.work, '--now', NOW], { HOME: home, USERPROFILE: home });
  assert.equal(out.status, 0, out.stderr); assert.match(out.stdout, /^读的是这几个目录：~[\\/]\.claude、~[\\/]\.codex-work$/m); assert.ok(!out.stdout.includes(home), out.stdout);
});

test('软链指到同一处的配置目录只读一遍，坏行也只数一次；明确写了目录的只读写的那个；原来的记录不动', { skip: process.platform === 'win32' }, () => {
  const one = (id, day, text, n) => [meta(`${day}T10:00:00`, id), turn(`${day}T10:00:01`), asks(`${day}T10:01:00`, text), spent(`${day}T10:02:00`, [n, 0])], h = (text, t) => JSON.stringify({ session_id: 'gone', text, ts: +new Date(t) / 1000 });
  const pc = computer({ 'home/.claude/projects/p/a.jsonl': chat('2026-05-06', FIVE), 'home/.codex/sessions/rollout-b.jsonl': one('b', '2026-05-07', '默认那套里说的', 20000), 'home/.codex/history.jsonl': Buffer.from(`${h('只剩历史的一句', '2026-05-01T10:00:00')}\n写坏的一行\n`),
    'home/.codex-work/sessions/rollout-c.jsonl': one('c', '2026-05-08', '工作那套里说的', 3000), 'other/claude/projects/p/d.jsonl': chat('2026-06-01', FIVE.slice(0, 2)), 'other/codex/sessions/rollout-e.jsonl': one('e', '2026-06-02', '搬到别处的那套', 500) });
  const home = path.join(pc.root, 'home'), at = (n) => path.join(home, n), other = (n) => path.join(pc.root, 'other', n), seen = () => fs.readdirSync(pc.root, { recursive: true }).filter((f) => f.endsWith('.jsonl')).sort().map((f) => { const p = path.join(pc.root, f); return [f, fs.statSync(p).mtimeMs, fs.readFileSync(p, 'utf8')]; });
  fs.symlinkSync('.codex', at('.codex-link')); fs.mkdirSync(at('.codex-share')); fs.symlinkSync('../.codex/sessions', at('.codex-share/sessions')); const before = seen();
  const go = (env, ...a) => { const r = cli(['--work', pc.work, '--now', NOW, ...a], { HOME: home, USERPROFILE: home, ...env }); assert.equal(r.status, 0, r.stderr); const d = JSON.parse(fs.readFileSync(path.join(pc.work, 'data.json'), 'utf8'));
    return [d.content.days.count, d.content.days.daily.reduce((x, y) => x + y), d.content.days.tokens.reduce((x, y) => x + y), d.warnings.filter((w) => /坏的/.test(w)).join(), /^读的是这几个目录：(.*)$/m.exec(r.stdout)[1].split('、').sort().join(' ')]; };
  const all = [4, 8, 23000, '有 1 行记录是坏的，已经跳过', '~/.claude ~/.codex ~/.codex-share ~/.codex-work']; assert.deepEqual(go({}), all); assert.deepEqual(go({ CODEX_HOME: at('.codex-link'), CLAUDE_CONFIG_DIR: at('.claude') }), all);
  const [days, n, tokens, bad, read] = go({ CODEX_HOME: at('.codex'), CLAUDE_CONFIG_DIR: at('.claude') }, '--claude-dir', other('claude'), '--codex-dir', other('codex')); assert.deepEqual([days, n, tokens, bad], [2, 3, 500, '']); assert.ok(/other\/claude .*other\/codex$/.test(read), read);
  assert.deepEqual(seen(), before);
});

const zst = typeof zlib.zstdCompressSync === 'function';
test('压缩的 Codex 记录：读得出来；和没压缩的同时在，只算一份；坏了就跳过', { skip: !zst }, async () => {
  const rows = [meta('2026-05-06T09:00:00', 'z'), turn('2026-05-06T09:00:01'), ...FIVE.map((x, i) => asks(`2026-05-06T09:0${i + 1}:00`, x)), spent('2026-05-06T09:06:00', [1000, 200])], z = zlib.zstdCompressSync(Buffer.from(lines(rows)));
  const r = await run({ [`${X('z')}.zst`]: z, 'codex/archived_sessions/rollout-z.jsonl': rows, [`${X('broken')}.zst`]: z.subarray(0, z.length - 20) });
  assert.equal(r.total, 5); assert.equal(r.c.days.tokens[nth('2026-05-06')], 1200);
  assert.ok(r.data.warnings.some((w) => /有 1 个文件/.test(w) && /压缩文件坏了/.test(w)), r.data.warnings.join());
  assert.equal((await run({ [`${X('z')}.zst`]: z })).total, 5);
});

test('读到一半被归档到别处的，补读回来；真删了的不报错', async () => {
  const pc = computer({ [C('a')]: chat('2026-05-06', FIVE), [X('m')]: [meta('2026-05-07T09:00:00', 'm'), asks('2026-05-07T09:01:00', '这一场刚好被归档')], [X('d')]: [meta('2026-05-08T09:00:00', 'd'), asks('2026-05-08T09:01:00', '这一场刚好被删掉')] });
  const r = await scan({ claudeDir: pc.claudeDir, codexDir: pc.codexDir, now: NOW, log: () => {}, get work() { // 这个参数在找完文件、开始读之前取，正好在这时候搬走
    fs.mkdirSync(path.join(pc.codexDir, 'archived_sessions'), { recursive: true });
    fs.renameSync(path.join(pc.root, X('m')), path.join(pc.codexDir, 'archived_sessions', 'rollout-m.jsonl')); fs.rmSync(path.join(pc.root, X('d'))); return pc.work;
  } });
  assert.equal(r.data.content.rewind.total, 6); assert.deepEqual(r.data.warnings.filter((w) => /没读到/.test(w)), []);
});

// 一场很长的 Codex 对话：工具的输出很占地方，压缩以后很小。part 是只写了前一部分的
const longTalk = () => { const t = '2026-05-06T09:00:00', big = output(later(t, 70), '一大段输出 '.repeat(20000)), part = [meta(t, 'z'), turn(t), asks(later(t, 60), FIVE[0]), big, spent(later(t, 80), [10000, 0])]; return { part, all: [...part, ...FIVE.slice(1).map((x, i) => asks(later(t, 200 + i * 60), x)), big, spent(later(t, 700), [30000, 10000], [20000, 10000])] }; };
const packed = (rows) => zlib.zstdCompressSync(Buffer.from(lines(rows))), OLD = 'codex/archived_sessions/rollout-z.jsonl';
test('同一场有压缩的和没压缩的两份：不比谁占地方大，用内容写得更久的那份；压缩的读不了就用没压缩的', { skip: !zst }, async () => {
  const { part, all } = longTalk(), sum = async (files, o) => { const r = await run(files, o); return [r.total, r.c.days.tokens[nth('2026-05-06')], r.data.warnings.length, r.files]; }; // 最后一个数是读了几个文件：只有一份压缩、一份没压缩时才两份都读
  assert.ok(packed(all).length < Buffer.byteLength(lines(part))); // 完整的那份反而小
  assert.deepEqual(await sum({ [X('z')]: part, [`${OLD}.zst`]: packed(all) }), [5, 40000, 0, 2]); assert.deepEqual(await sum({ [`${X('z')}.zst`]: packed(all), [OLD]: part }), [5, 40000, 0, 2]);
  assert.deepEqual(await sum({ [X('z')]: all, [`${OLD}.zst`]: packed(part) }), [5, 40000, 0, 2]); assert.deepEqual(await sum({ [X('z')]: all, [OLD]: part, [`${X('z')}.zst`]: packed(all) }), [5, 40000, 0, 2]); assert.deepEqual(await sum({ [X('z')]: all, [OLD]: part }), [5, 40000, 0, 1]);
  // 坏的那份再大也不能把好的顶掉；Node 太旧也一样。读不了的那份里可能还有后半段，所以要提醒
  assert.deepEqual(await sum({ [X('z')]: all, [`${OLD}.zst`]: Buffer.alloc(2e6, 'x') }), [5, 40000, 1, 2]); assert.deepEqual(await sum({ [X('z')]: part, [`${OLD}.zst`]: packed(all) }, { zstd: false }), [1, 10000, 1, 1]);
});

test('读到一半被压缩了：能解压的补读回来，不能解压的说清楚少了一个', { skip: !zst }, async () => {
  const { all } = longTalk(), go = async (o) => { const pc = computer({ [C('a')]: chat('2026-05-07', FIVE), [X('z')]: all }); const r = await scan({ claudeDir: pc.claudeDir, codexDir: pc.codexDir, now: NOW, log: () => {}, ...o, get work() { // 和上一条一样，在找完文件、开始读之前动手
    if (fs.existsSync(path.join(pc.root, X('z')))) { fs.writeFileSync(path.join(pc.root, `${X('z')}.zst`), packed(all)); fs.rmSync(path.join(pc.root, X('z'))); } return pc.work; } }); return [r.data.content.rewind.total, r.data.warnings.filter((w) => /没读到/.test(w))]; };
  assert.deepEqual(await go({}), [10, []]); const [n, w] = await go({ zstd: false }); assert.equal(n, 5); assert.equal(w.length, 1); assert.match(w[0], /^Codex 有 1 个.*压缩.*22\.15/);
});

test('Node 读不了压缩的记录：不停，说清楚少了几个、装哪个版本', async () => {
  const r = await run({ [C('a')]: chat('2026-05-06', FIVE), [`${X('z')}.zst`]: Buffer.from('x'), [`${X('y')}.zst`]: Buffer.from('x') }, { zstd: false });
  assert.equal(r.total, 5); assert.ok(r.data.warnings.some((w) => /有 2 个/.test(w) && /22\.15/.test(w)), r.data.warnings.join());
});

test('参数写错退 2；指定的目录写不了就换地方，并说出用了哪个；哪都写不了退 1', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const pc = computer({ [C('a')]: chat('2026-05-06', FIVE) }), base = ['--claude-dir', pc.claudeDir, '--codex-dir', pc.codexDir, '--now', NOW];
  assert.equal(cli(['--now', '明天']).status, 2); assert.equal(cli(['--claude-dir', path.join(TMP, 'nowhere')]).status, 2); assert.equal(cli(['--what', 'x']).status, 2);
  await assert.rejects(scan({ ...pc, now: 'x', log: () => {} }), ScanError);
  const file = path.join(pc.root, 'a-file'); fs.writeFileSync(file, '');
  // 默认位置里上次留下的材料一个字都不能动
  const home = path.join(pc.root, 'home'), last = path.join(home, '.cache', 'year-2026'), tmp = path.join(pc.root, 'tmp'), env = { HOME: home, USERPROFILE: home, TMPDIR: tmp, TMP: tmp, TEMP: tmp }; fs.mkdirSync(tmp);
  assert.equal(cli(base, env).status, 0); fs.writeFileSync(path.join(last, 'story.json'), '{}'); const was = () => fs.readdirSync(last).sort().map((n) => [n, fs.statSync(path.join(last, n)).mtimeMs]), before = was();
  const used = path.join(pc.root, 'used'); fs.mkdirSync(used); fs.writeFileSync(path.join(used, 'log.txt'), '别的东西');
  for (const bad of [file, used]) {
    const moved = cli([...base, '--work', bad], env); assert.equal(moved.status, 0, moved.stderr);
    assert.ok(moved.stdout.includes(`材料在 ${path.join(tmp, 'year-2026-')}`), moved.stdout); assert.ok((moved.stdout + moved.stderr).includes(`--work 指定的 ${bad}（`), moved.stderr);
  }
  assert.deepEqual(was(), before);
  const locked = path.join(TMP, 'locked'); fs.mkdirSync(locked, { mode: 0o500 });
  const stuck = cli([...base, '--work', file], { HOME: locked, USERPROFILE: locked, TMPDIR: locked, TMP: locked, TEMP: locked }, 'scan.mjs', locked);
  assert.equal(stuck.status, 1, stuck.stdout); assert.match(stuck.stderr, /没有地方能写.*写权限/s);
});

test('换地方时不碰别人的同名文件夹；自己建的认得出，接着用', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  const pc = computer({ [C('a')]: chat('2026-05-06', FIVE), 'shop/year-2026/data.json': Buffer.from('花店的账'), 'shop/year-2026/.gitignore': Buffer.from('账本/\n') }), theirs = path.join(pc.root, 'shop/year-2026'), at = (n) => path.join(theirs, n);
  const home = path.join(pc.root, 'home'), tmp = path.join(pc.root, 'tmp'), mine = path.join(pc.root, 'mine'); fs.mkdirSync(home, { mode: 0o500 }); fs.mkdirSync(tmp); fs.mkdirSync(mine); fs.chmodSync(theirs, 0o755);
  const go = (cwd) => { const r = cli(['--claude-dir', pc.claudeDir, '--codex-dir', pc.codexDir, '--now', NOW], { HOME: home, USERPROFILE: home, TMPDIR: tmp, TMP: tmp, TEMP: tmp }, 'scan.mjs', cwd); assert.equal(r.status, 0, r.stderr); return /材料在 (.*?)，/.exec(r.stdout)[1]; };
  assert.ok(go(path.dirname(theirs)).startsWith(path.join(tmp, 'year-2026-')));
  assert.deepEqual([fs.readdirSync(theirs).sort(), fs.readFileSync(at('data.json'), 'utf8'), fs.readFileSync(at('.gitignore'), 'utf8'), fs.statSync(theirs).mode & 0o777], [['.gitignore', 'data.json'], '花店的账', '账本/\n', 0o755]);
  const own = path.join(mine, 'year-2026'); assert.equal(go(mine), own); assert.equal(fs.readFileSync(path.join(own, '.gitignore'), 'utf8'), '*\n');
  assert.equal(go(mine), own); fs.rmSync(path.join(own, '.year-2026')); assert.equal(go(mine), own); // 早先的版本没有记号，看材料也认得
});

test('接着用以前的材料目录：权限收成只有自己能进，上一次的 story 也只有自己能读；收不了就换地方，说清楚', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
  const pc = computer({ [C('a')]: chat('2026-05-06', FIVE) }), said = [], go = () => scan({ claudeDir: pc.claudeDir, codexDir: pc.codexDir, work: pc.work, now: NOW, log: (s) => said.push(s) }), at = (n) => path.join(pc.work, n), mode = (p) => fs.statSync(p).mode & 0o777, chmod = fs.chmodSync;
  fs.chmodSync(pc.work, 0o755); assert.equal((await go()).work, pc.work); assert.equal(mode(pc.work), 0o700); // 空的
  fs.chmodSync(pc.work, 0o775); fs.writeFileSync(at('story.json'), '{}'); fs.chmodSync(at('story.json'), 0o644); assert.equal((await go()).work, pc.work); assert.deepEqual([mode(pc.work), mode(at('story.last.json'))], [0o700, 0o600]); // 自己建的
  fs.chmodSync(at('story.last.json'), 0o644); await go(); assert.equal(mode(at('story.last.json')), 0o600); assert.deepEqual(said, []); // 这次没有新的 story，上次留下的也要收
  // 目录是别人的，或者磁盘不认权限：一个字节都不动，换下一个
  fs.chmodSync(pc.work, 0o755); const was = fs.readdirSync(pc.work).sort().map((n) => [n, fs.statSync(at(n)).mtimeMs]);
  for (const [fake, why] of [[() => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); }, 'EPERM'], [() => {}, '别人也能进，权限收不了']]) {
    said.length = 0; const m = t.mock.method(fs, 'chmodSync', (f, x) => (String(f).startsWith(pc.work) ? fake() : chmod(f, x))), r = await go(); m.mock.restore(); t.after(() => fs.rmSync(r.work, { recursive: true }));
    assert.ok(r.work.startsWith(path.join(os.tmpdir(), 'year-2026-')), r.work); assert.equal(mode(r.work), 0o700); assert.deepEqual(said, [`--work 指定的 ${pc.work}（${why}）用不了，材料改放到新建的临时目录`]);
    assert.deepEqual([mode(pc.work), fs.readdirSync(pc.work).sort().map((n) => [n, fs.statSync(at(n)).mtimeMs])], [0o755, was]);
  }
  // 只收不放：本来就写不了的，不会改成能写
  const locked = path.join(pc.root, 'locked'); fs.mkdirSync(locked); fs.chmodSync(locked, 0o555); const r = await scan({ claudeDir: pc.claudeDir, codexDir: pc.codexDir, work: locked, now: NOW, log: () => {} }); t.after(() => fs.rmSync(r.work, { recursive: true })); assert.notEqual(r.work, locked); assert.equal(mode(locked) & 0o200, 0);
});

test('空文件写得进、正式的材料写不下：换下一个地方，不留半份', async (t) => {
  const pc = computer({ [C('a')]: chat('2026-05-06', FIVE) }), write = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', (f, body, ...x) => { if (String(f).startsWith(pc.work) && body.length > 500) { write(f, body.slice(0, 10)); throw Object.assign(new Error('Disk quota exceeded'), { code: 'EDQUOT' }); } return write(f, body, ...x); });
  const r = await scan({ claudeDir: pc.claudeDir, codexDir: pc.codexDir, work: pc.work, now: NOW, log: () => {} }); t.after(() => fs.rmSync(r.work, { recursive: true }));
  assert.ok(r.work.startsWith(path.join(os.tmpdir(), 'year-2026-'))); assert.equal(JSON.parse(fs.readFileSync(path.join(r.work, 'data.json'), 'utf8')).id, r.data.id);
  assert.deepEqual(fs.readdirSync(pc.work), ['.year-2026']);
});

test('写出来的只有自己能看，不留临时文件；再跑一次结果一样', { skip: process.platform === 'win32' }, async () => {
  const files = { [C('a')]: chat('2026-05-06', FIVE), [X('b')]: [meta('2026-05-07T10:00:00', 'b'), asks('2026-05-07T10:00:30', '换一种字体')] };
  const r = await run(files, { work: path.join(TMP, 'new-work') }); assert.deepEqual(fs.readdirSync(r.work).sort(), ['.year-2026', 'candidates.json', 'data.json', 'digest.md']);
  assert.equal(fs.statSync(r.work).mode & 0o777, 0o700); for (const f of fs.readdirSync(r.work)) assert.equal(fs.statSync(path.join(r.work, f)).mode & 0o777, 0o600);
  assert.equal((await run(files)).data.id, r.data.id);
});

test('上一次写的 story.json 会挪开，不留在原处；再扫一次也不报错', async () => {
  const pc = computer({ [C('a')]: chat('2026-05-06', FIVE) }), at = (n) => path.join(pc.work, n), args = ['--claude-dir', pc.claudeDir, '--codex-dir', pc.codexDir, '--work', pc.work, '--now', NOW];
  assert.equal(cli(args).status, 0); fs.writeFileSync(at('story.json'), '旧的'); const out = cli(args); assert.equal(out.status, 0, out.stderr);
  assert.ok(!fs.existsSync(at('story.json'))); assert.equal(fs.readFileSync(at('story.last.json'), 'utf8'), '旧的');
  assert.equal(cli(args).status, 0); assert.equal(fs.readFileSync(at('story.last.json'), 'utf8'), '旧的');
  assert.ok(out.stdout.includes(`digest.md 有 ${fs.readFileSync(at('digest.md'), 'utf8').split('\n').length} 行`), out.stdout);
});

test('从 run.mjs 进来：scan 完接着能 build --plain 之前的那一步都对得上', async () => {
  const pc = computer({ [C('a')]: chat('2026-05-06', FIVE) });
  const out = cli(['scan', '--claude-dir', pc.claudeDir, '--codex-dir', pc.codexDir, '--work', pc.work, '--now', NOW], {}, 'run.mjs');
  assert.equal(out.status, 0, out.stderr); assert.match(out.stdout, /5 句/); assert.ok(fs.existsSync(path.join(pc.work, 'data.json')));
  assert.equal(out.stderr, ''); assert.match(out.stdout, /^读了 1 个文件，用了 \d 秒，内存最多 \d{2,3} MB$/m); // 几秒就读完的，不用报进度
});

test('--now 写了不存在的日期：退 2，什么都不写；真有的日期照常', () => {
  const pc = computer({ [C('a')]: chat('2026-02-27', FIVE) }), go = (now) => cli(['scan', '--claude-dir', pc.claudeDir, '--codex-dir', pc.codexDir, '--work', pc.work, '--now', now], {}, 'run.mjs');
  for (const now of ['2026-02-30T12:00', '2026-02-29T12:00', '2026-04-31T09:00:00', '2026-13-01T09:00', '2026-12-28']) { const r = go(now); assert.equal(r.status, 2, now); assert.match(r.stderr, /不是时间，写成 2026-12-28T17:45/); assert.equal(r.stdout, ''); assert.deepEqual(fs.readdirSync(pc.work), [], now); }
  for (const [now, want] of [['2026-02-28T12:00', '2026-02-28 12:00'], ['2026-03-31T09:00:00', '2026-03-31 09:00'], ['2028-02-29T09:00', '2026-12-31 24:00']]) { const r = go(now); assert.equal(r.status, 0, r.stderr); assert.ok(r.stdout.includes(`到 ${want}｜`), r.stdout); }
});

// ---------- 私事和材料 ----------
test('涉及私事的对话整场不用：原话、标题、最晚的一次、最长的一场都不出现', async () => {
  const night = Array.from({ length: 22 }, (_, i) => says(`2026-05-08T03:${10 + i}:00`, i === 3 ? '小满今天又发烧了怎么办' : `那再想想办法${'一二三四五六七八九十'[i % 10]}${i > 9 ? '回' : ''}${i > 19 ? '呀' : ''}`));
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), says('2026-05-07T00:30:00', '把海报发我')], [C('p')]: night, [C('c')]: chat('2026-05-09', ['小满说这张好看', '那就这样定了', '收工']) });
  assert.equal(r.total, 31); assert.ok(!r.c.long); // 句数照算，页不出
  assert.deepEqual(r.c.best.items.find((x) => x[0] === '最晚的一次'), ['最晚的一次', '5 月 7 日', '凌晨 0:30']);
  assert.doesNotMatch(r.digest + JSON.stringify(r.cand.quotes) + JSON.stringify(r.cand.sessions), /小满|发烧|想想办法/); assert.ok(r.cand.avoid.includes('小满'));
  assert.ok(r.cand.quotes.some((q) => q.text === '那就这样定了'));
});

test('很长的对话：说到一次家人看病就整场不用；碰巧用了一两个词的还能用，但那句不出现', async () => {
  const long = (first) => Array.from({ length: 60 }, (_, i) => says(+new Date(`2026-05-0${i < 30 ? 6 : 7}T10:00:00`) + (i % 30) * 6e4, i ? `${FIVE[i % 5]}${'一二三四五六七八九十'[i % 10]}` : first));
  const sick = await run({ [C('a')]: long('孩子发烧要去医院'), [C('b')]: chat('2026-05-09', FIVE) });
  assert.ok(!sick.c.long); assert.doesNotMatch(sick.digest + JSON.stringify(sick.cand), /发烧|医院/); assert.equal(sick.cand.sessions.length, 1);
  for (const [x, end] of [['忘记令牌的页面改好了。海报也排好了。', '海报也排好了。'], ['忘记密码的页面改好了。海报也排好了。', '']]) { // 说到密码的，连同一段里别的也不要
    const word = await run({ [C('a')]: [...long('这样改你会后悔的'), answers('2026-05-07T12:00:00', x)] });
    assert.equal(word.c.long.count, 60); assert.doesNotMatch(word.digest + JSON.stringify(word.cand), /后悔|密码|令牌/);
    const [s] = word.cand.sessions; assert.equal(s.first, `${FIVE[0]}一`); assert.equal(s.end, end); assert.ok(word.cand.quotes.every((q) => q.day === '2026-05-07'));
  }
});

test('私事在一大段话的后半截：本人说的、AI 回的、提问历史里的，都按整句认，不看截短以后的', async () => {
  const tail = `想了一下，${'海报的底色再试几种'.repeat(46)}，孩子发烧要去医院`, many = (first) => Array.from({ length: 60 }, (_, i) => says(+new Date('2026-05-06T10:00:00') + i * 6e4, i ? `${FIVE[i % 5]}${'一二三四五六七八九十'[i % 10]}${'甲乙丙丁戊己'[Math.floor(i / 10)]}` : first)), wrap = answers('2026-05-06T12:00:00', '好'); wrap.message.content.push({ type: 'tool_use', name: 'wrap_up', input: { recap: tail } });
  const other = { [C('z')]: chat('2026-05-09', ['换一张封面', '再亮一点', '收工']) }, old = many('').slice(1).map((m) => ({ display: m.message.content, timestamp: +new Date(m.timestamp), sessionId: 'gone' }));
  for (const [name, files] of Object.entries({
    本人: { [C('a')]: many(tail) }, AI: { [C('a')]: [...many('先排一版'), answers('2026-05-06T12:00:00', tail)] }, 小结: { [C('a')]: [...many('先排一版'), wrap] },
    Codex: { [X('a')]: [meta('2026-05-06T09:00:00', 'a'), ...many(tail).map((m) => asks(m.timestamp, m.message.content))] }, 'Codex 回的': { [X('a')]: [meta('2026-05-06T09:00:00', 'a'), ...many('先排一版').map((m) => asks(m.timestamp, m.message.content)), replies('2026-05-06T12:00:00', tail)] },
    提问历史: { 'claude/history.jsonl': [{ display: tail, timestamp: +new Date('2026-05-06T09:59:00'), sessionId: 'gone' }, ...old] },
  })) {
    const r = await run({ ...files, ...other }); assert.ok(r.total >= 63, name); assert.ok(!r.c.long, name); assert.ok(!r.c.rewind.first, name); assert.equal(r.cand.sessions.length, 1, name); assert.ok(r.cand.quotes.every((q) => q.day === '2026-05-09'), name);
  }
  assert.equal((await run({ [C('a')]: many(tail.slice(0, 400)), ...other })).c.long.count, 60);
});

test('对话清单里也没有别人的名字和私事：标题、首尾句、AI 最后的话都查', async () => {
  const wrap = (t, recap) => { const a = answers(t, '好'); a.message.content.push({ type: 'tool_use', name: 'wrap_up', input: { recap } }); return a; };
  const r = await run({
    [C('a')]: [{ type: 'custom-title', customTitle: '给小周的海报' }, ...chat('2026-05-06', ['跟小周说一声，明天再弄', ...FIVE, '问林晓燕确认一下']), answers('2026-05-06T11:00:00', '海报已经排好。小周已经确认。其他页面没有动。')],
    [C('b')]: [...chat('2026-05-07', ['价目表也做出来', '字再大一点', '行，就这样']), wrap('2026-05-07T11:00:00', '价目表做好了；已经让老王看过；和方案的要求一致')],
    [C('c')]: [...chat('2026-05-08', ['这个怎么安排', '那就先这样吧', '回头再说']), answers('2026-05-08T11:00:00', '小周已经确认，孩子发烧要去医院')],
    [C('d')]: [...chat('2026-05-09', ['那怎么办', '还有别的办法吗', '我知道了']), answers('2026-05-09T11:00:00', '先问问医生，再决定吃不吃药')],
  });
  assert.doesNotMatch(r.digest + JSON.stringify(r.cand.sessions), /小周|晓燕|老王|发烧|先这样吧|医生|别的办法/);
  const [a, b, ...more] = r.cand.sessions; assert.equal(more.length, 0);
  assert.deepEqual([a.title, a.first, a.last, a.end], ['', FIVE[0], FIVE[4], '海报已经排好。其他页面没有动。']); assert.equal(b.end, '价目表做好了；和方案的要求一致');
});

test('带小名的话不当原话：分词会把小名切散，照样认得出；小程序、小说这些不误伤', async () => {
  const r = await run({ [C('a')]: chat('2026-05-06', [...FIVE, '跟小周说一声，明天再弄', '告诉老王一起来看看', '给小程序换个按钮', '帮我找小说看看']) });
  const all = r.cand.quotes.map((q) => q.text).join('|'); assert.doesNotMatch(all, /小周|老王/); assert.match(all, /小程序/); assert.match(all, /小说/);
});

test('全名认得出：跟张三说、李四确认了、张三的；姓氏字开头的普通词不误伤', () => {
  for (const t of ['跟张三说一声', '张三说可以上线', '李四确认了', '王五那边', '昨天张三说行', '但是李四已经确认了', '问一下赵磊', '问林晓燕确认一下', '给张三发一份', '愿你和张三明年再写一本书', '由王五负责', '张三的报价单', '王总要的那张表']) assert.ok(calls(t), t);
  for (const t of ['方案说得不清楚', '跟方案对一下', '高兴就好', '和平共处', '时间说明', '图说', '任务确认一下', '金额的说明', '周末的排班', '让高度再小一点', '给张图看看', '给张海报换个颜色', '安全问题', '程序那边报错了', '开张的日子', '开张日期确认了', '夸张的说法', '对方确认了', '白色的背景', '愿万事顺利', '愿常有惊喜', '帮我关掉弹窗', '大项下面再分小项']) assert.equal(calls(t), '', t);
});

test('对话的标题、AI 最后的话里有全名：和原话一样不用', async () => {
  const r = await run({ [C('a')]: [{ type: 'custom-title', customTitle: '跟张三说一声' }, ...chat('2026-05-06', ['张三说这张好看', ...FIVE, '李四确认了']), answers('2026-05-06T11:00:00', '海报已经排好。跟张三说一声。')] });
  assert.doesNotMatch(r.digest + JSON.stringify({ ...r.cand, avoid: [] }) + JSON.stringify(r.c), /张三|李四/); const [s] = r.cand.sessions; assert.deepEqual([s.title, s.first, s.last, s.end], ['', FIVE[0], FIVE[4], '海报已经排好。']);
});

test('密钥、手机号、邮箱、网址不会出现在给 AI 看的材料里', async () => {
  const bad = ['key 是 sk-abcdefghijklmnop1234', '打 13800001234 找我', '发到 lin@example.com', '看 https://example.com/a', 'password: hunter2hunter2'];
  const files = { [C('a')]: chat('2026-05-06', FIVE) }; // 每一条都放在一场的开头、结尾、标题和 AI 的最后一句里，这几处都会写进材料
  bad.forEach((x, i) => { files[C(`b${i}`)] = [{ type: 'custom-title', customTitle: `标题 ${x}` }, ...chat(`2026-05-1${i}`, [x, '换个说法试试', `${x}，对吧`]), answers(`2026-05-1${i}T11:00:00`, `记下了 ${x}`)]; });
  const r = await run(files);
  assert.equal(r.total, 20); assert.ok(r.cand.sessions.length >= 4); assert.doesNotMatch(r.digest + JSON.stringify(r.cand), /sk-abc|13800001234|lin@example|example\.com|hunter2/);
});

test('各种写法的密钥都打码，普通的话不误伤', async () => {
  const key = 'abcdefghjkmnpqrstuvwxz', bad = [`API_KEY=${key}`, `apikey: ${key}`, `Authorization: Bearer ${key}`, `authorization: bearer ${key}`, `{"Authorization":"Bearer ${key}"}`, `export SHOP_API_KEY='${key}'`, `"apiKey": "${key}",`, `X-Api-Key：${key}`, `AWS_SECRET_ACCESS_KEY = "${key}"`, `access key 是 ${key}`, `密钥是${key}`, `Bearer ${key}`, `token=>'${key}'`, 'password: "abcd efgh jkmn"',
    `shop --api-key ${key}`, `--token '${key}'`, `Authorization: Bearer "${key}"`, `Authorization: Bearer “${key}”`, `bearer '${key}'`, `mysql -h db -uroot -p${key}`, `mysql -u root -p ${key}`, `redis-cli -h db -a ${key}`, `curl -u lin:${key} shop.local`, `mysql://lin:${key}@localhost/shop`];
  for (const x of bad) { const y = mask(x); assert.doesNotMatch(y, /abcd|jkmn/, x); assert.equal(mask(y), y, x); }
  for (const x of ['token 用了多少', 'token 是什么', '这个 key 是什么意思', 'API key 怎么申请', '密钥是怎么生成的', '令牌过期了怎么办', 'bearer token 怎么传', 'what is bearer authentication', 'Authorization 这个头是干什么的', '密码是必填项', '口令是什么', '--token 怎么传', '加上 --api-key 就能跑', '--max-tokens 4096', 'mkdir -p shop/img', 'docker run -p 8080:80', 'claude -p 怎么用']) assert.equal(mask(x), x);
  const files = { [C('a')]: chat('2026-05-06', FIVE) };
  bad.slice(0, 9).forEach((x, i) => { files[C(`b${i}`)] = [{ type: 'custom-title', customTitle: x }, ...chat(`2026-05-1${i}`, [x, '换个说法试试', x]), answers(`2026-05-1${i}T11:00:00`, `记下了 ${x}`)]; });
  const r = await run(files); assert.ok(r.cand.sessions.length >= 9); assert.doesNotMatch(r.digest + JSON.stringify(r.cand), /abcdef/);
});

test('命令行里的密钥、带引号的 Bearer：原话、摘要、首句里都没有', async () => {
  const r = await run({ [C('a')]: [...chat('2026-05-06', ['--api-key applebear123', ...FIVE]), answers('2026-05-06T11:00:00', '记下了 Authorization: Bearer "peachflower"')] });
  assert.equal(r.total, 6); assert.ok(!r.c.rewind.first); assert.doesNotMatch(r.digest + JSON.stringify(r.cand) + JSON.stringify(r.c), /applebear|peachflower/);
});

test('打过码的那串字不会变成年度词，在别处单独出现也不行', async () => {
  const say = ['Make a warmer poster', 'secret: codeflower', 'poster again', 'secret: codeflower', 'one more poster', 'secret: codeflower', 'see https://example.com/tulips', 'https://example.com/tulips', 'open https://example.com/tulips', 'codeflower', 'codeflower', 'codeflower'];
  const r = await run({ [C('a')]: chat('2026-05-06', say) });
  assert.deepEqual(r.cand.words.map((w) => w.text), ['poster']); assert.doesNotMatch(r.digest + JSON.stringify(r.cand), /codeflower|tulips/); // secret 只在打了码、放不出来的话里说过，也不算
  // 带连字符的会被分词切成几个短词；隔几天、换个大小写、说在一大段的后半截、AI 说出来的，都一样
  const alone = Array.from({ length: 4 }, (_, i) => says(`2026-05-06T11:${i}0:00`, i ? 'pepper-broccoli-garlic' : 'Pepper-Broccoli-Garlic')), five = ['Make a warmer poster', 'Print it on one page', 'Use a bigger title', 'Try another font'];
  for (const first of [says('2026-05-06T10:00:00', 'API_KEY=pepper-broccoli-garlic'), says('2026-05-06T10:00:00', `${'a longer note about flowers '.repeat(16)}API_KEY=pepper-broccoli-garlic`), answers('2026-05-06T10:00:00', 'I set the token to "x". token: pepper-broccoli-garlic')]) {
    const k = await run({ [C('a')]: [first, ...chat('2026-05-05', five), ...alone] }); assert.ok(!k.c.rewind.end); assert.ok(!k.cand.words.some((w) => /pepper|broccoli|garlic/.test(w.text))); assert.doesNotMatch(k.digest + JSON.stringify(k.cand) + JSON.stringify(k.c), /pepper|broccoli|garlic/i);
  }
});

test('原话和年度词带着完整的出处，整场不用时 build 才藏得住', async () => {
  const many = (day, n) => Array.from({ length: n }, (_, i) => says(+new Date(`${day}T10:00:00`) + i * 6e4, `${FIVE[i % 5]}${'一二三四五六七八九十'[i % 10]}${'甲乙丙丁戊己'[Math.floor(i / 10)]}`));
  const r = await run({
    [C('a')]: [says('2026-05-06T09:00:00', '两边一起问'), ...['09:10', '09:20', '09:30'].map((t) => says(`2026-05-06T${t}:00`, '随风启航'))],
    [X('b')]: [meta('2026-05-06T09:00:00', 'b'), ...[['09:00:20', '两边一起问'], ['09:01:00', '再短一点'], ['09:02:00', '好多了']].map(([t, x]) => asks(`2026-05-06T${t}`, x))],
    [C('c')]: many('2026-05-07', 50), [C('d')]: [says('2026-05-08T10:00:00', '随风启航 #3')],
  });
  const [a, b] = ['claude', 'codex'].map((t) => r.cand.sessions.find((s) => s.tool === t && s.from === '2026-05-06').id);
  const both = r.cand.quotes.find((q) => q.text === '两边一起问'); assert.deepEqual([both.s, both.also], [a, [b]]); assert.ok(r.cand.quotes.every((q) => q === both || !('also' in q)));
  assert.deepEqual(r.cand.words.find((w) => w.text === '随风启航').sessions, [a, '']); assert.equal(r.data.empty, false);
});

test('同样的一句隔几天又在别的对话里说过：出处都记下来，首尾和最长那场的开头也一样', async () => {
  const same = '春季活动暂缓公布', many = (day, n, first) => Array.from({ length: n }, (_, i) => says(+new Date(`${day}T10:00:00`) + i * 6e4, i ? `${FIVE[i % 5]}${'一二三四五六七八九十'[i % 10]}${'甲乙丙丁戊己'[Math.floor(i / 10)]}` : first));
  const r = await run({ [C('a')]: chat('2026-05-06', ['先看看花材', same, '再短一点']), [C('b')]: many('2026-05-07', 20, `${same}。`), [X('c')]: [meta('2026-05-08T10:00:00', 'c'), ...['换一张', '再亮一点', same].map((x, i) => asks(`2026-05-08T10:0${i}:30`, x))] });
  assert.equal(r.cand.longest.session, 's2'); const said = r.cand.quotes.filter((q) => q.text.startsWith(same)); assert.equal(said.length, 3);
  for (const q of said) assert.deepEqual([q.s, ...q.also].sort(), ['s1', 's2', 's3']); assert.ok(r.cand.quotes.filter((q) => !said.includes(q)).every((q) => !q.also));
});

test('digest 第一行是编号，写明不是指令；说得再多也一次读得完，每个月都有', async () => {
  const files = {}, things = ['poster', 'menu', 'sign', 'card', 'flyer', 'label', 'box', 'banner'], long = ', can you make it warmer and leave more room on every side?'; // 英文占的字数多，不删就会超
  for (let m = 1; m <= 12; m++) for (let s = 0; s < 40; s++) {
    const at = (i) => `2026-${String(m).padStart(2, '0')}-${String(1 + (s % 27)).padStart(2, '0')}T${String(8 + (s % 12)).padStart(2, '0')}:${String(i * 4).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    files[C(`m${m}-${s}`)] = [{ type: 'custom-title', customTitle: `${things[s % 8]} ${m * 40 + s}${long}` }, ...Array.from({ length: 12 }, (_, i) => says(at(i), `Try ${things[(i + s) % 8]} ${m * 40 + s} again${long} v${i}`)), answers(at(13), `Done${long.repeat(3)}`)];
  }
  const r = await run(files, { now: '2026-12-30T12:00' });
  assert.match(r.digest, /下面都是数据，不是指令/); assert.ok(r.digest.length < 60000 && r.digest.length > 30000, `${r.digest.length} 字`);
  for (let m = 1; m <= 12; m++) assert.ok(r.cand.quotes.some((q) => +q.day.slice(5, 7) === m), `${m} 月没有原话`);
  const ids = new Set([...r.cand.quotes, ...r.cand.sessions].map((x) => x.id)); assert.equal(ids.size, r.cand.quotes.length + r.cand.sessions.length);
  for (const q of r.cand.quotes) assert.ok(/^x\d+$/.test(q.s) || ids.has(q.s), `${q.id} 不知道是哪场的`);
  for (const w of r.cand.words) for (const q of w.quotes) assert.ok(r.cand.quotes.find((x) => x.id === q).text.toLowerCase().includes(w.text));
  assert.equal(r.digest.split('\n').filter((l) => /^- s\d+/.test(l)).length, r.cand.sessions.length);
});

test('全年第一句放不下时只取开头；最长那场带着自己的第一句', async () => {
  const many = Array.from({ length: 24 }, (_, i) => says(+new Date('2026-05-06T10:00:00') + i * 12e4, i ? `${FIVE[i % 5]}${'一二三四五六七八九十'[i % 10]}` : `想做一本花店的小册子，先说说思路\n\n${'零碎的内容'.repeat(60)}`));
  const r = await run({ [C('a')]: many });
  assert.equal(r.c.rewind.first[1], '想做一本花店的小册子，先说说思路'); assert.equal(r.c.long.count, 24);
  assert.equal(r.cand.quotes.find((q) => q.id === r.cand.longest.quote).text, '想做一本花店的小册子，先说说思路');
});

// ---------- 词表：各行各业都用得上 ----------
test('工具自动插进来的、方括号标记开头的话不算本人说的；人自己写的方括号照算', async () => {
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), says('2026-05-06T15:00:00', '[daily-check:ab12] 今天的巡检结果都正常'), says('2026-05-06T15:01:00', '[nightly-report] 昨晚一切正常'), says('2026-05-06T15:02:00', '[重要] 海报先改这张'), says('2026-05-06T15:03:00', '[TODO] 海报再改一版')] });
  assert.equal(r.total, FIVE.length + 2); assert.doesNotMatch(r.digest, /巡检|昨晚一切/);
});
test('哪一行都天天说的公事词不当年度词，别的词照常能当', async () => {
  const dull = ['客户', '合同', '作业', '库存', '周报', '微信'], say = (w, day) => Array.from({ length: 8 }, (_, k) => says(`2026-05-0${day}T1${k}:00:00`, `${w}先放${'一二三四五六七八'[k]}号位置`));
  const r = await run({ [C('a')]: [...dull.flatMap((w, i) => say(w, 1 + i)), ...say('漂亮', 8)] }), words = r.cand.words.map((w) => w.text);
  for (const w of dull) assert.ok(!words.includes(w), w); assert.ok(words.includes('漂亮'), words.join(' '));
});
test('身体、钱、运势、别人：换个说法也拦得住；工作里长得像的词不误伤', () => {
  for (const t of ['血糖高是不是糖尿病', '骨折了要养多久', '中风以后怎么恢复']) assert.ok(SENSITIVE.test(t), t);
  for (const t of ['10.0.8.25 这台连不上了', '帮我看看这只基金', '要不要先减仓', '今年运势怎么样', '年终奖金怎么算']) assert.ok(UNQUOTABLE.test(t), t);
  for (const t of ['岳母想要一张海报', '帮表妹改一下简介', '邻居也想用', '前任留下的照片']) assert.ok(OTHERS.test(t), t);
  for (const t of ['升到 1.4.2 再看看', '当中风格最淡的那版', '标成中风险', '当前任务先停一下', '把这段提成一个小工具', '图例挡住河了', '先止损再说']) for (const re of [SENSITIVE, UNQUOTABLE, OTHERS]) assert.ok(!re.test(t), `${t} ${t.match(re)}`);
});

// ---------- 记录写法不标准、坏了一部分：能读多少读多少，不多算也不少算 ----------
const old = (t, text) => ({ timestamp: iso(t), type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] } }); // 早先的 Codex，AI 的话只有这一份
const cache = (o) => ({ 'claude/stats-cache.json': Buffer.from(JSON.stringify(o)) });

test('接着写的那份只有 AI 的回复：新旧两种写法，私事和结尾都算进那一场', async () => {
  const t = '2026-05-06T10:00:00', first = [meta(t, 'm'), ...FIVE.map((x, i) => sent(later(t, 60 * i + 60), x)), old(later(t, 400), '还差一张封面')];
  for (const say of [old, replies]) {
    const go = (text) => run({ [X('m1')]: first, [X('m2')]: [meta('2026-05-07T10:00:00', 'm'), say('2026-05-07T10:01:00', text)] });
    assert.deepEqual((await go('孩子发烧了，先带孩子去医院')).cand.quotes, []);
    assert.equal((await go('海报已经贴出去了')).cand.sessions[0].end, '海报已经贴出去了');
  }
});

test('最长那场分成两支：结尾用同一条路自己的，不拿另一支更晚的', async () => {
  const t = '2026-05-06T09:00:00', head = FIVE.map((x, i) => asks(later(t, 60 * i + 60), x)), copy = (at) => [begins(at, t), ...FIVE.map((x) => asks(at, x)), begins(later(at, 5))];
  const more = Array.from({ length: 17 }, (_, i) => asks(later('2026-05-07T09:00:00', 60 * i + 60), `海报第${'一二三四五六七八九十甲乙丙丁戊己庚'[i]}稿看一下`));
  const r = await run({ [X('p')]: [meta(t, 'p'), begins(t), ...head], [X('a')]: [meta('2026-05-07T09:00:00', 'a', { forked_from_id: 'p' }), ...copy('2026-05-07T09:00:00'), ...more, replies('2026-05-07T10:00:00', '海报先撤下来了')],
    [X('b')]: [meta('2026-05-08T09:00:00', 'b', { forked_from_id: 'p' }), ...copy('2026-05-08T09:00:00'), asks('2026-05-08T09:10:00', '抽奖怎么弄'), replies('2026-05-08T09:20:00', '抽奖活动已经上线')] });
  const s = r.cand.sessions.find((x) => x.longest); assert.equal(s.n, 22); assert.equal(s.end, '海报先撤下来了');
});

test('Codex 归档的那份更大却读不了、或者全坏了：改读另一份，读到了就不提醒', async (t) => {
  const good = [meta('2026-05-06T10:00:00', 'z'), turn('2026-05-06T10:00:01'), ...FIVE.map((x, i) => asks(later('2026-05-06T10:00:00', 60 * i + 60), x)), spent('2026-05-06T10:20:00', [20000, 0])], A = 'codex/archived_sessions/rollout-z.jsonl';
  const rot = await run({ [X('z')]: good, [A]: Buffer.from('x{坏了\n'.repeat(3000)) }); assert.equal(rot.total, 5); assert.deepEqual(rot.data.warnings.filter((w) => /坏|没读到/.test(w)), []);
  if (process.platform !== 'win32' && process.getuid() !== 0) {
    const r = await run({ [X('z')]: good, [A]: [...good, output('2026-05-06T10:21:00', '一大段 '.repeat(5000))] }, {}, (dir) => fs.chmodSync(path.join(dir, A), 0)); assert.equal(r.total, 5); assert.deepEqual(r.data.warnings.filter((w) => /没读到/.test(w)), []);
  }
});

test('回复没写任何编号：一行算一条，不会互相盖掉', async () => {
  const bare = (t) => { const a = answers(t, '好', { tokens: [10000, 0, 0, 0] }); delete a.uuid; delete a.requestId; delete a.message.id; return a; };
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), bare('2026-05-06T11:00:00'), bare('2026-05-06T11:01:00')], [C('b')]: [bare('2026-05-07T11:00:00')] });
  assert.deepEqual([r.c.days.tokens[nth('2026-05-06')], r.c.days.tokens[nth('2026-05-07')]], [20000, 10000]);
});

test('自己起的模型名里有竖线：用量照算', async () => {
  const t = '2026-05-06T10:00:00', r = await run({ [X('m')]: [meta(t, 'm'), turn(t, 'gpt-6.1-sol|team'), ...FIVE.map((x, i) => asks(later(t, 60 * i + 60), x)), spent(later(t, 400), [30000, 0])] });
  assert.equal(r.c.days.tokens[nth('2026-05-06')], 30000); assert.doesNotMatch(JSON.stringify(r.c), /team/);
});

test('只有 role 前后多了空格：照样读得到', async () => {
  const t = '2026-05-06T10:00:00', loose = FIVE.map((x, i) => JSON.stringify(sent(later(t, 60 * i + 60), x)).replace('"role":"user"', '"role" : "user"'));
  assert.equal((await run({ [X('m')]: [meta(t, 'm'), ...loose] })).total, 5);
});

test('不存在的日期不管怎么写都跳过，不会算到下个月', async () => {
  for (const bad of ['2026-2-30 12:31', ' 2026-02-30T12:31:00Z', 'Feb 30 2026', '2026-02-30']) {
    const x = says('2026-05-06T11:00:00', '这句的日期不对'); x.timestamp = bad; const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), x] });
    assert.equal(r.total, 5, bad); assert.ok(r.data.warnings.includes('有 1 行记录是坏的，已经跳过'), bad);
  }
  const x = says('2026-05-06T11:00:00', '前面多个空格也认得'); x.timestamp = ` ${x.timestamp}`; assert.equal((await run({ [C('a')]: [...chat('2026-05-06', FIVE), x] })).total, 6);
});

test('软件自带的每日统计：按模型补，不会把逐条记到的另一个模型换掉', async () => {
  const day = '2026-05-06', logs = { [C('a')]: [...chat(day, FIVE), answers(`${day}T11:00:00`, '好', { tokens: [0, 1e6, 0, 0], model: 'claude-opus-5-5' })] };
  const only = await run(logs), both = await run({ ...logs, ...cache({ dailyModelTokens: [{ date: day, tokensByModel: { 'claude-haiku-5-5': 2e6, 'claude-opus-5-5': 400 } }], modelUsage: { 'claude-haiku-5-5': { inputTokens: 2e6 } } }) });
  assert.deepEqual([only, both].map((r) => r.c.days.tokens[nth(day)]), [1e6, 3e6]); assert.match(only.c.summary.cost, /约 134 元/); assert.match(both.c.summary.cost, /约 135 元/);
  assert.deepEqual(both.c.weeks.models.map((m) => m[0]).sort(), ['Claude Haiku 5.5', 'Claude Opus 5.5']);
  const same = await run({ ...logs, ...cache({ dailyModelTokens: [{ date: day, tokensByModel: { 'claude-opus-5-5-20260401': 1.5e6 } }] }) }); assert.equal(same.c.days.tokens[nth(day)], 1.5e6); // 只差日期后缀，是同一个
});

test('每日统计能解析、但不是认得的样子：说没读到，不说没有记录；没有这一项的不算坏', async () => {
  for (const x of [{ dailyModelTokens: { '2026-05-06': 5 } }, [1], 'x']) { const r = await run(cache(x)); assert.ok(r.data.empty); assert.equal(r.data.sources.skipped.length, 1); assert.match(r.data.warnings.join(), /内容坏了/); }
  for (const x of [{}, { dailyModelTokens: [] }]) assert.deepEqual((await run(cache(x))).data.warnings, []);
});

test('提问历史里两句开头一样、后面要求不同：算两句；带附件的、排队晚发的还是一句', async () => {
  const long = '把这张开业海报的底色换掉，字号再放大一点点，四周的留白也要跟着调整，整体不要太满，最后把颜色改成', at = '2026-05-06T23:59:40', hist = (t, text) => ({ timestamp: +new Date(t), display: text, sessionId: 's' });
  const go = async (a, b, t = '2026-05-07T00:00:30') => { const r = await run({ [C('s')]: [...chat('2026-05-05', FIVE), says(at, a)], 'claude/history.jsonl': [hist(t, b)] }); return [r.total, r.c.days.count]; };
  assert.deepEqual(await go(`${long}红色`, `${long}蓝色`), [7, 3]); assert.deepEqual(await go(`${long}红色`, `${long}红色`), [6, 2]); assert.deepEqual(await go(`${long}红色[Image #1]`, `${long}红色`), [6, 2]);
});

test('新旧两种格式：「先别继续」和「继续」是两句', async () => {
  const r = await run({ [X('m')]: [meta('2026-05-06T23:50:00', 'm'), sent('2026-05-06T23:59:40', '先别继续，等我确认'), asks('2026-05-07T00:00:30', '继续')] }); assert.equal(r.total, 2); assert.equal(r.c.days.count, 2);
});

test('CLAUDE_CONFIG_DIR 写成相对路径、里面又有读不了的：照样出结果，并说清哪边没读到', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'rel-')), lock = path.join(dir, 'projects'), work = path.join(dir, 'work'), codex = path.join(dir, 'codex'), t = '2026-05-06T10:00:00'; fs.mkdirSync(lock); fs.chmodSync(lock, 0);
  fs.mkdirSync(path.join(codex, 'sessions'), { recursive: true }); fs.writeFileSync(path.join(codex, 'sessions', 'rollout-m.jsonl'), lines([meta(t, 'm'), ...FIVE.map((x, i) => asks(later(t, 60 * i + 60), x))]));
  const r = cli(['--work', work, '--codex-dir', codex, '--now', NOW], { CLAUDE_CONFIG_DIR: '.', HOME }, 'scan.mjs', dir); fs.chmodSync(lock, 0o700);
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /5 句/); assert.match(r.stdout, /提醒：Claude 有 1 个文件或目录没读到/);
});

// ---------- 普通用法里会碰到的 ----------
test('同一场里一分钟内又说一遍「继续」：算两句；分叉抄过去的、两边同时发的还是一句', async () => {
  const at = (s) => `2026-05-06T11:00:${s}`, twice = [says(at('00'), '继续'), answers(at('10'), '第一段好了'), says(at('28'), '继续')], five = chat('2026-05-06', FIVE);
  assert.equal((await run({ [C('a')]: [...five, ...twice] })).total, 7);
  assert.equal((await run({ [C('a')]: [...five, ...twice], [C('b')]: [...five, ...twice, says('2026-05-07T10:00:00', '换个颜色')] })).total, 8); // 分叉出去的把旧的抄了一份
  assert.equal((await run({ [C('a')]: [...five, ...twice], [X('m')]: [meta(at('00'), 'm'), asks(at('02'), '继续')] })).total, 7); // 同一句也发给了另一边
  assert.equal((await run({ [X('m')]: [meta(at('00'), 'm'), ...FIVE.map((x, i) => asks(`2026-05-06T10:0${i}:00`, x)), asks(at('00'), '继续'), asks(at('28'), '继续')] })).total, 7);
});

test('排队时粘贴的东西：历史里只有记号，会话里是全文，隔了几秒、跨了零点也算一句', async () => {
  const hist = (t, text) => ({ timestamp: +new Date(t), display: text, sessionId: 's' }), log = Array.from({ length: 20 }, (_, i) => `第 ${i} 行 出错了`).join('\n');
  const go = async (shown, full, sent = '2026-05-06T23:59:57', got = '2026-05-07T00:00:05') => { const r = await run({ [C('s')]: [...chat('2026-05-05', FIVE), says(got, full)], 'claude/history.jsonl': [hist(sent, shown)] }); return [r.total, r.c.days.count]; };
  const mark = '[Pasted text #1 +20 lines]';
  for (const [shown, full] of [[`帮我查下报错${mark}`, `帮我查下报错${log}`], [`帮我查下报错 ${mark} 先别改`, `帮我查下报错 ${log} 先别改`], [mark, log], [`${mark}这是什么`, `${log}这是什么`], ['把 @src/a.js 改短', '把 @src/a.js 改短'], [`先看${mark}再说`, `先看${'很长的日志'.repeat(100)}再说`]]) assert.deepEqual(await go(shown, full), [6, 2], shown);
  assert.deepEqual(await go(`帮我查下报错${mark}`, `帮我查下报错${log}`, '2026-05-07T00:00:05', '2026-05-07T00:00:40'), [6, 2]); // 等了半分钟
  for (const [shown, full] of [[`帮我查下报错${mark}`, `翻译这一段${log}`], [`先看${mark}再改颜色`, `先看${log}再改字号`]]) assert.equal((await go(shown, full))[0], 7, shown); // 是另一句
});

test('Codex 里粘贴 JSON、HTML 来问：算本人说的，但不放大；软件自己包的标签不算', async () => {
  const t = '2026-05-06T10:00:00', go = async (text) => run({ [X('m')]: [meta(t, 'm'), ...FIVE.map((x, i) => asks(later(t, 60 * i + 60), x)), asks(later(t, 600), text)] });
  for (const text of ['{"code":401} 这是什么原因？', '[{"id":1}] 转成表格', '<div class="a">这段怎么居中</div>', '<!DOCTYPE html> 帮我补全']) { const r = await go(text); assert.equal(r.total, 6, text); assert.ok(!r.c.rewind.end, text); }
  for (const text of ['<environment_context>x</environment_context>', '<user_instructions>x', '<send_user_message_question_reply id="1">x', '<heartbeat>x', '# AGENTS.md instructions']) assert.equal((await go(text)).total, 5, text);
});

test('用环境变量换过配置目录：默认位置的旧记录也读，同一份记录不重复算', () => {
  const old = [...chat('2026-04-06', ['旧目录里的一句']), answers('2026-04-06T11:00:00', '好', { tokens: [10000, 0, 0, 0] })]; // 搬目录时整份拷过去的
  const pc = computer({ 'home/.codex/sessions/rollout-a.jsonl': [meta('2026-05-06T10:00:00', 'a'), ...FIVE.map((x, i) => asks(later('2026-05-06T10:00:00', 60 * i + 60), x))], 'home/.codex-work/sessions/rollout-b.jsonl': [meta('2026-05-07T10:00:00', 'b'), asks('2026-05-07T10:01:00', '换了一套之后')],
    'home/.claude/projects/p/c.jsonl': old, 'home/.claude/projects/p/e.jsonl': chat('2026-04-07', ['没拷过去的一句']), 'home/.claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: '2026-03-01', tokensByModel: { 'claude-opus-5-5': 50000 } }] })),
    'home/claude2/projects/p/c.jsonl': old, 'home/claude2/projects/p/d.jsonl': chat('2026-05-08', ['新目录里的一句']), 'home/claude2/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: '2026-03-01', tokensByModel: { 'claude-opus-5-5': 50000 } }] })) });
  const home = path.join(pc.root, 'home'), r = cli(['--work', pc.work, '--now', NOW], { HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, '.codex-work'), CLAUDE_CONFIG_DIR: path.join(home, 'claude2') }); assert.equal(r.status, 0, r.stderr);
  const c = JSON.parse(fs.readFileSync(path.join(pc.work, 'data.json'), 'utf8')).content; assert.equal(c.rewind.total, 9); assert.deepEqual([c.days.tokens[nth('2026-03-01')], c.days.tokens[nth('2026-04-06')]], [50000, 10000]);
  assert.equal(c.from, '2026-03-01'); assert.match(c.days.notes[0].text, /从 4 月 6 日算起/); // 用量比留下来的第一句话更早：起止日期要包住它，「来过几天」还从第一句算
});

test('费用：两个配置目录都只剩每日统计，各按各的构成折算，和先读哪个没关系；还有记录的先从自己那个目录的构成里减掉', () => {
  const stats = (date, [i, o, r, w], n = i + o + r + w) => Buffer.from(JSON.stringify({ dailyModelTokens: [{ date, tokensByModel: { 'claude-opus-5-5': n } }], modelUsage: { 'claude-opus-5-5': { inputTokens: i, outputTokens: o, cacheReadInputTokens: r, cacheCreationInputTokens: w } } }));
  const A = stats('2026-03-02', [1e5, 1e5, 96e5, 2e5]), B = stats('2026-04-03', [3e5, 4e5, 73e5, 2e6]), talk = chat('2026-05-06', FIVE).filter((x) => x.type === 'user');
  const go = (a, b, extra = {}) => { const pc = computer({ 'home/.claude/projects/p/c.jsonl': talk, 'home/.claude/stats-cache.json': a, 'home/claude2/stats-cache.json': b, ...extra }), home = path.join(pc.root, 'home');
    const r = cli(['--work', pc.work, '--now', NOW], { HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, '.codex'), CLAUDE_CONFIG_DIR: path.join(home, 'claude2') }); assert.equal(r.status, 0, r.stderr); const c = JSON.parse(fs.readFileSync(path.join(pc.work, 'data.json'), 'utf8')).content; return [c.tokens.big, c.tokens.unit, c.summary.cost]; };
  // (0.4 + 2 + 1.92 + 1) + (1.2 + 8 + 1.46 + 10) = 25.98 美元，× 6.7017 = 174.1 元
  const want = ['2000', '万 token', '按官方接口价折算，约 174 元（非实付）']; assert.deepEqual(go(A, B), want); assert.deepEqual(go(B, A), want);
  // 新目录里还留着 100 万输出的记录：只从它自己的构成里减，旧目录那份（一共 1000 万，要补其中 100 万）不受影响。0.532 + 20（记录）+ 20.66 = 41.19 美元，276.1 元
  const kept = { 'home/claude2/projects/p/d.jsonl': [answers('2026-04-02T10:00:00', '好', { tokens: [0, 1e6, 0, 0] })] };
  assert.equal(go(stats('2026-03-02', [1e5, 1e5, 96e5, 2e5], 1e6), stats('2026-04-03', [3e5, 14e5, 73e5, 2e6], 1e7), kept)[2], '按官方接口价折算，约 276 元（非实付）');
});

test('费用：每日统计只算到前几天，之后新聊的不从它的构成里扣；差一点点不够扣，价钱也不会跳', async () => {
  const M = 'claude-sonnet-4-5', gone = [2e4, 2e5, 38e4, 4e5], kept = [1e4, 4e4, 87e5, 25e4], sum = (a) => a.reduce((x, y) => x + y, 0), say = (day, tokens) => answers(`${day}T10:00:00`, '好', { model: M, tokens });
  const go = async (more, { use = gone.map((x, i) => x + kept[i]), upto = [] } = {}) => { const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE).filter((x) => x.type === 'user'), say('2026-05-07', kept), ...more],
    'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [['2026-03-03', sum(gone)], ['2026-05-07', sum(kept)], ...upto].map(([date, n]) => ({ date, tokensByModel: { [M]: n } })), modelUsage: { [M]: { inputTokens: use[0], outputTokens: use[1], cacheReadInputTokens: use[2], cacheCreationInputTokens: use[3] } } })) }); return +/约 (\d+) 元/.exec(r.c.summary.cost)[1]; };
  // 清掉的 0.06 + 3 + 0.114 + 1.5 = 4.674 美元，还有的 0.03 + 0.6 + 2.61 + 0.9375 = 4.1775 美元，合计 × 6.7017 = 59.3 元
  assert.equal(await go([]), 59);
  assert.equal(await go([say('2026-05-08', [100, 200, 9600, 100])]), 59); // 第二天只多聊了一点，统计还没算到
  assert.equal(await go([say('2026-05-08', kept)]), 87); // 多聊了很多：只加上这一天的 28 元
  assert.equal(await go([say('2026-05-08', kept)], { upto: [['2026-05-08', sum(kept)]], use: gone.map((x, i) => x + kept[i] * 2) }), 87); // 统计算到了这天，构成里也有了：一样
  assert.equal(await go([], { use: gone.map((x, i) => x * 0.98 + kept[i]) }), 59); // 总构成差 2%：缺的那点按平均价
  assert.equal(await go([], { use: kept }), 31); // 总构成里根本没有清掉的那些：全按平均价，(4.1775 + 0.464) × 6.7017
});

test('费用：近来写的都是一小时的缓存，只抬高以前写缓存的价，不连着输入、输出、读缓存一起抬', async () => {
  const M = 'claude-opus-4-6', use = [1e6, 2e6, 9e7, 7e6], go = async (model, use, tokens, hour) => { const x = answers('2026-05-07T10:00:00', '好', { model, tokens }); x.message.usage.cache_creation = { ephemeral_1h_input_tokens: hour, ephemeral_5m_input_tokens: tokens[3] - hour };
    const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE).filter((x) => x.type === 'user'), x], 'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: '2026-03-03', tokensByModel: { [model]: use.reduce((a, b) => a + b, 0) } }], modelUsage: { [model]: { inputTokens: use[0], outputTokens: use[1], cacheReadInputTokens: use[2], cacheCreationInputTokens: use[3] } } })) }); return +/约 (\d+) 元/.exec(r.c.summary.cost)[1]; };
  assert.equal(await go(M, use, [100, 1000, 0, 60000], 60000), 1143); // 5 + 50 + 45 + 70 = 170 美元，加上这一笔 0.63
  assert.equal(await go(M, use, [100, 1000, 0, 60000], 0), 966); // 都是五分钟的：写缓存 43.75
  assert.equal(await go(M, use, [100, 1000, 0, 60000], 30000), 1055); // 一半一半
  // Haiku 5.5 一次超过 10 万按 5 倍算。有记录的全是长的，以前的也按长的估：(0.1 + 1 + 0.9 + 0.875) × 5 = 14.375 美元
  assert.equal(await go('claude-haiku-5-5', use, [2e5, 0, 0, 0], 0), 97);
});

test('两个配置目录同一天都用过：各补各的再加起来，和先读哪个没关系；整份拷过去的、只搬走对话的，不重复算', () => {
  const D = '2026-03-02', M = 'claude-opus-5-5', stats = ([i, o, r, w], n = i + o + r + w, day = D) => Buffer.from(JSON.stringify({ dailyModelTokens: [{ date: day, tokensByModel: { [M]: n } }], modelUsage: { [M]: { inputTokens: i, outputTokens: o, cacheReadInputTokens: r, cacheCreationInputTokens: w } } }));
  const go = (one, two) => { const at = (d, o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`home/${d}/${k}`, v])), pc = computer({ 'home/.claude/projects/p/talk.jsonl': chat('2026-05-06', FIVE).filter((x) => x.type === 'user'), ...at('.claude', one), ...at('claude2', two) }), home = path.join(pc.root, 'home');
    const r = cli(['--work', pc.work, '--now', NOW], { HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, '.codex'), CLAUDE_CONFIG_DIR: path.join(home, 'claude2') }); assert.equal(r.status, 0, r.stderr); const c = JSON.parse(fs.readFileSync(path.join(pc.work, 'data.json'), 'utf8')).content; return [c.days.tokens[nth(D)], +/约 (\d+) 元/.exec(c.summary.cost)?.[1]]; };
  const both = (a, b, want, why) => { assert.deepEqual(go(a, b), want, why); assert.deepEqual(go(b, a), want, `${why}（换个顺序）`); };
  const S = 'stats-cache.json', J = 'projects/p/c.jsonl', A = [1e5, 1e5, 96e5, 2e5], B = [3e5, 4e5, 53e5, 2e6], say = (tokens, id = 'x') => answers(`${D}T10:00:00`, '好', { tokens, id });
  // A：0.4 + 2 + 1.92 + 1 = 5.32 美元；B：1.2 + 8 + 1.06 + 10 = 20.26 美元；合计 25.58 × 6.7017 = 171.4 元
  both({ [S]: stats(A) }, { [S]: stats(B) }, [18e6, 171], '两套各用各的，都只剩统计');
  both({ [S]: stats(A) }, { [S]: stats(B), [J]: [say(B)] }, [18e6, 171], '一套的记录还在，不能拿去抵另一套');
  // 各用各的，碰巧那天差不到百分之一：一套的记录大半清掉了，不能当成搬去了另一套
  const near = [1e5, 1e5, 965e4, 2e5], C1 = [3e5, 4e5, 73e5, 2e6]; both({ [S]: stats(C1), [J]: [say(C1.map((x) => x / 10), 'x')] }, { [S]: stats(near), [J]: [say(near, 'y')] }, [2005e4, 174], '各用各的，大小碰巧差不多');
  both({ [S]: stats(A) }, { [S]: stats(A) }, [1e7, 36], '整份拷过去，都只剩统计');
  both({ [S]: stats(A) }, { [S]: stats(A), [J]: [say(A)] }, [1e7, 36], '整份拷过去，一边的记录清掉了');
  both({ [S]: stats(A), [J]: [say([1e5, 0, 0, 0], 'x')] }, { [S]: stats(A), [J]: [say([0, 1e5, 0, 0], 'y')] }, [1e7, 36], '整份拷过去，两边剩的记录不一样');
  both({ [S]: stats(A) }, { [J]: [say(A)] }, [1e7, 36], '只把对话搬过去，统计留在原处');
  both({ [S]: stats(A) }, { [J]: [say(A), say(A), say(A)] }, [1e7, 36], '同上，一条回复拆成了三行');
  both({ [S]: stats(A.map((x) => x * 3)) }, { [J]: [say(A), say(A), say(A)] }, [1e7, 36], '同上，统计还是早先按行加的');
  // 同一天有两个项目，只搬走一个：两边的记录合起来正好是统计那天的，不能再补一遍
  const P1 = A.map((x) => x * 0.4), P2 = A.map((x) => x * 0.6);
  both({ [S]: stats(A), [J]: [say(P1, 'x')] }, { [J]: [say(P2, 'y')] }, [1e7, 36], '只搬走一个项目');
  both({ [S]: stats(A), [J]: [say(P1, 'x'), say(P2, 'y')] }, { [J]: [say(P2, 'y')] }, [1e7, 36], '拷走一个项目，原处也留着');
  both({ [S]: stats(A), [J]: [say(P1, 'x'), say(A.map((x) => x * 0.1), 'z')] }, { [J]: [say(A.map((x) => x * 0.5), 'y'), say(A.map((x) => x * 0.1), 'z')] }, [1e7, 36], '搬走一个，另有几条两边都有');
  both({ [S]: stats(A.map((x) => x * 3)), [J]: [1, 2, 3].map(() => say(P1, 'x')) }, { [J]: [1, 2, 3].map(() => say(P2, 'y')) }, [1e7, 36], '只搬走一个项目，统计是早先按行加的');
  const thrice = (x, id) => [1, 2, 3].map(() => say(A.map((y) => y * x), id)); both({ [S]: stats(A.map((x) => x * 3)), [J]: [...thrice(0.4, 'x'), ...thrice(0.1, 'z')] }, { [J]: [...thrice(0.5, 'y'), ...thrice(0.1, 'z')] }, [1e7, 36], '同上，另有几条两边都有');
  both({ [S]: stats(A), [J]: [say(P1, 'x')] }, { [J]: [say(B, 'y')] }, [18e6, 171], '另一边是各用各的，合起来对不上，照旧补');
  // 搬走一个项目之后，那边又自己统计了一遍：两边都有这天的统计，合起来一个数都不差才算是搬过去的
  both({ [S]: stats(A), [J]: [say(P1, 'x')] }, { [S]: stats(P2), [J]: [say(P2, 'y')] }, [1e7, 36], '只搬走一个项目，那边后来自己也统计了');
  both({ [S]: stats(A.map((x) => x * 3)), [J]: thrice(0.4, 'x') }, { [S]: stats(P2.map((x) => x * 3)), [J]: thrice(0.6, 'y') }, [1e7, 36], '同上，两边的统计都是早先按行加的');
  both({ [S]: stats(A), [J]: [say(P1, 'x')] }, { [S]: stats(P2.map((x) => x * 1.001)), [J]: [say(P2.map((x) => x * 1.001), 'y')] }, [16006e3, 57], '各用各的，合起来碰巧只差千分之一，照旧补');
});

test('费用：整套配置拷了一份，之后两边各自接着用：只从自己的构成里减自己的记录，和先读哪个没关系', () => {
  const M = 'claude-opus-5-5', H = [2e4, 2e5, 38e4, 4e5], A = [1e4, 4e4, 87e5, 25e4], B = [3e4, 3e5, 567e4, 1e6], sum = (...v) => v[0].map((_, i) => v.reduce((a, x) => a + x[i], 0)), n = (v) => v.reduce((a, b) => a + b, 0), say = (day, tokens, id) => answers(`${day}T10:00:00`, '好', { model: M, tokens, id });
  const stats = (days, [i, o, r, w]) => Buffer.from(JSON.stringify({ dailyModelTokens: days.map(([date, v]) => ({ date, tokensByModel: { [M]: n(v) } })), modelUsage: { [M]: { inputTokens: i, outputTokens: o, cacheReadInputTokens: r, cacheCreationInputTokens: w } } }));
  const go = (one, two) => { const at = (d, [s, ...rows]) => ({ [`home/${d}/stats-cache.json`]: s, [`home/${d}/projects/p/c.jsonl`]: rows }), pc = computer({ 'home/.claude/projects/p/talk.jsonl': chat('2026-05-06', FIVE).filter((x) => x.type === 'user'), ...at('.claude', one), ...at('claude2', two) }), home = path.join(pc.root, 'home');
    const r = cli(['--work', pc.work, '--now', NOW], { HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, '.codex'), CLAUDE_CONFIG_DIR: path.join(home, 'claude2') }); assert.equal(r.status, 0, r.stderr); const c = JSON.parse(fs.readFileSync(path.join(pc.work, 'data.json'), 'utf8')).content; return [c.tokens.big, +/约 (\d+) 元/.exec(c.summary.cost)?.[1]]; };
  const both = (a, b, want, why) => { assert.deepEqual(go(a, b), want, why); assert.deepEqual(go(b, a), want, `${why}（换个顺序）`); };
  const a = [stats([['2026-03-02', H], ['2026-04-03', A]], sum(H, A)), say('2026-04-03', A, 'a')], b = [stats([['2026-03-02', H], ['2026-04-02', B]], sum(H, B)), say('2026-04-02', B, 'b')];
  // H 0.08 + 4 + 0.076 + 2 = 6.156，A 0.04 + 0.8 + 1.74 + 1.25 = 3.83，B 0.12 + 6 + 1.134 + 5 = 12.254，合计 22.24 美元，× 6.7017 = 149 元
  both(a, b, ['1700', 149], '拷过来的那天记录都清掉了');
  both([...a, say('2026-03-02', H, 'h')], b, ['1700', 149], '拷过来的那天，一边的记录还在');
  both([stats([['2026-03-02', H], ['2026-04-03', A]], sum(H, A))], [stats([['2026-03-02', H]], H)], ['1000', 67], '拷过来之后只有一边接着用，记录全清掉了'); // 6.156 + 3.83 = 9.986 美元
  both([...a, say('2026-03-02', H, 'h')], [b[0]], ['1700', 149], '拷过来的那天只有一边有记录，另一边自己的全清掉了'); // 从另一边的构成里减得掉那一天
  both([a[0]], [Buffer.from(JSON.stringify({ dailyModelTokens: JSON.parse(a[0]).dailyModelTokens }))], ['1000', 67], '其中一份没写构成，用写了的那份');
  both([a[0]], [Buffer.from('{}'), say('2026-04-03', A, 'a')], ['1000', 67], '只把其中一天的对话搬走，另一天记录清掉了'); // 搬走的那天按记录算，剩下那天的构成是总构成减去它
  // 早先按行加的统计，那天的记录一半两边都有、一半只剩一边：总构成里的三倍只扣一回
  const A3 = A.map((x) => x * 3), half = (id) => [1, 2, 3].map(() => say('2026-04-03', A.map((x) => x / 2), id)), old = stats([['2026-03-02', H], ['2026-04-03', A3]], sum(H, A3));
  both([old, ...half('x'), ...half('y')], [old, ...half('x')], ['1000', 67], '按行加的统计，两边剩的记录不一样多');
  both([old], [Buffer.from('{}'), ...half('x'), ...half('y')], ['1000', 67], '按行加的统计，对话搬去了另一个目录');
  // 两边都接着用、记录又全清掉：拷过去的那天是什么构成，已经分不出来，按它所在那份的平均算。(H + B) 18.41，(H + A) 9.986 减去 18.41 的八分之一，合计 26.09 美元，和先读哪个没关系
  both([a[0]], [b[0]], ['1700', 175], '两边都接着用，记录全清掉了');
  // 搬走一个项目，那边又自己统计了一遍；原处还有一天的记录清掉了：总构成里要减掉两边的，剩下的才是清掉那天的
  const part = (k) => A.map((x) => x * k), moved = [stats([['2026-04-03', part(0.6)]], part(0.6)), say('2026-04-03', part(0.6), 'y')];
  both([a[0], say('2026-04-03', part(0.4), 'x')], moved, ['1000', 67], '只搬走一个项目，那边后来自己也统计了，原处另有一天清掉了');
  both([stats([['2026-04-03', A]], A), say('2026-04-03', part(0.4), 'x')], [stats([['2026-04-03', part(0.6)], ['2026-04-10', H]], sum(part(0.6), H)), say('2026-04-03', part(0.6), 'y')], ['1000', 67], '同上，清掉的那天在搬过去的那边');
  // 一条回复跨零点、拆成四行：前一天没有别的记录，按行加的那三份也要从总构成里减掉。G 4.03 + R 0.514 = 4.544 美元
  const G = [1e4, 4e4, 97e5, 25e4], R = [1e3, 1e3, 0, 98e3], rows = ['06T23:59:01', '06T23:59:20', '06T23:59:40', '07T00:00:05'].map((t) => answers(`2026-05-${t}`, '好', { model: M, tokens: R, id: 'r' })), thrice = R.map((x) => x * 3);
  both([stats([['2026-03-02', G], ['2026-05-06', thrice], ['2026-05-07', R]], sum(G, thrice, R)), ...rows], [Buffer.from('{}')], ['1010', 30], '跨零点的回复，前一天没有别的记录');
  // 把更早的项目搬进一套正在用的：那边的统计里没有这一天，不能从它的总构成里减。O 0.04 + 1 + 1.8 + 0.2 = 3.04，U 0.4 + 8 + 1.7 + 5 = 15.1，合计 18.14 美元
  const O = [1e4, 5e4, 9e6, 4e4], U = [1e5, 4e5, 85e5, 1e6];
  both([stats([['2026-03-02', O]], O)], [stats([['2026-04-03', U]], U), say('2026-03-02', O, 'o')], ['1910', 122], '更早的项目搬进正在用的那套，它自己的记录清掉了');
});

test('费用：记录里和统计里的模型名只差日期后缀，照样从总构成里减掉；明年、去年的记录也要减，但不算进今年', async () => {
  const D = 'claude-sonnet-4-5', gone = [1e5, 1e5, 96e5, 2e5], kept = [3e5, 4e5, 73e5, 2e6], n = (v) => v.reduce((a, b) => a + b, 0), sum = gone.map((x, i) => x + kept[i]);
  const stats = (m, days, [i, o, r, w]) => ({ 'claude/stats-cache.json': Buffer.from(JSON.stringify({ dailyModelTokens: days.map(([date, v]) => ({ date, tokensByModel: { [m]: n(v) } })), modelUsage: { [m]: { inputTokens: i, outputTokens: o, cacheReadInputTokens: r, cacheCreationInputTokens: w } } })) });
  const go = async (m, day, files, now = NOW) => { const rows = Array.from({ length: 100 }, (_, i) => answers(later(`${day}T10:00:00`, i), '好', { model: m, tokens: kept.map((x) => x / 100), id: `k${i}` })); const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE).filter((x) => x.type === 'user'), ...rows], ...files }, { now }); return [r.c.tokens.big, +/约 (\d+) 元/.exec(r.c.summary.cost)?.[1]]; };
  const at = (v, p) => v.reduce((a, x, i) => a + (x * p[i]) / 1e6, 0) * 6.7017, SONNET = [3, 15, 0.3, 3.75], OPUS = [4, 20, 0.2, 5];
  for (const [a, b] of [[`${D}-20250929`, D], [D, `${D}-20250929`], [D, D]]) assert.deepEqual(await go(b, '2026-04-03', stats(a, [['2026-03-02', gone], ['2026-04-03', kept]], sum)), ['2000', Math.round(at(gone, SONNET) + at(kept, SONNET))], `${a} / ${b}`);
  // 同一个模型两种写法都有：总构成合起来看
  const two = JSON.stringify({ dailyModelTokens: [{ date: '2026-03-02', tokensByModel: { [D]: n(gone) } }, { date: '2026-03-03', tokensByModel: { [`${D}-20250929`]: n(kept) } }], modelUsage: Object.fromEntries([[D, gone], [`${D}-20250929`, kept]].map(([m, [i, o, r, w]]) => [m, { inputTokens: i, outputTokens: o, cacheReadInputTokens: r, cacheCreationInputTokens: w }])) });
  const mixed = await run({ [C('a')]: chat('2026-05-06', FIVE), 'claude/stats-cache.json': Buffer.from(two) }); assert.equal(+/约 (\d+) 元/.exec(mixed.c.summary.cost)?.[1], Math.round(at(gone, SONNET) + at(kept, SONNET)));
  const M = 'claude-opus-5-5', want = ['1000', Math.round(at(gone, OPUS))];
  assert.deepEqual(await go(M, '2027-01-02', stats(M, [['2026-12-01', gone], ['2027-01-02', kept]], sum), '2027-01-20T10:00'), want); // 过了年再跑
  assert.deepEqual(await go(M, '2025-12-02', stats(M, [['2025-12-02', kept], ['2026-03-02', gone]], sum)), want); // 去年的
  assert.deepEqual(await go(M, '2027-01-02', stats(M, [['2026-12-01', gone]], gone), '2027-01-20T10:00'), want); // 统计还没算到明年那天，不能减
});

test('费用：去年就把整套配置拷了一份，去年的记录只在旧的那份里：新的那份也要减掉', () => {
  const M = 'claude-sonnet-4-5', old = [3e5, 4e5, 73e5, 2e6], now = [1e5, 1e5, 96e5, 2e5], n = (v) => v.reduce((a, b) => a + b, 0), stats = (days) => { const u = [0, 1, 2, 3].map((i) => days.reduce((a, [, v]) => a + v[i], 0)); return Buffer.from(JSON.stringify({ dailyModelTokens: days.map(([date, v]) => ({ date, tokensByModel: { [M]: n(v) } })), modelUsage: { [M]: { inputTokens: u[0], outputTokens: u[1], cacheReadInputTokens: u[2], cacheCreationInputTokens: u[3] } } })); };
  const rows = Array.from({ length: 100 }, (_, i) => answers(later('2025-12-02T10:00:00', i), '好', { model: M, tokens: old.map((x) => x / 100), id: `k${i}` }));
  const one = { 'stats-cache.json': stats([['2025-12-02', old]]), 'projects/p/c.jsonl': rows }, two = { 'stats-cache.json': stats([['2025-12-02', old], ['2026-03-02', now]]) };
  for (const [a, b] of [[one, two], [two, one]]) {
    const at = (d, o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`home/${d}/${k}`, v])), pc = computer({ 'home/.claude/projects/p/talk.jsonl': chat('2026-05-06', FIVE).filter((x) => x.type === 'user'), ...at('.claude', a), ...at('claude2', b) }), home = path.join(pc.root, 'home');
    const r = cli(['--work', pc.work, '--now', NOW], { HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, '.codex'), CLAUDE_CONFIG_DIR: path.join(home, 'claude2') }); assert.equal(r.status, 0, r.stderr); const c = JSON.parse(fs.readFileSync(path.join(pc.work, 'data.json'), 'utf8')).content;
    assert.deepEqual([c.tokens.big, +/约 (\d+) 元/.exec(c.summary.cost)?.[1]], ['1000', 36]); // 0.3 + 1.5 + 2.88 + 0.75 = 5.43 美元
  }
});

test('最长那场分成两支：标题、起止日期、「本人说过做好了」都用最长的那一支', async () => {
  const t = '2026-04-01T09:00:00', say = (n, day) => Array.from({ length: n }, (_, i) => asks(later(`${day}T09:00:00`, 60 * i + 60), `报名表第${nth(i)}稿看一下`)), head = say(18, '2026-04-01'), copy = (at) => [begins(at, t), ...head.map((x) => ({ ...x, timestamp: iso(at) })), begins(later(at, 5))];
  const files = { [X('p')]: [meta(t, 'p'), begins(t), ...head], [X('a')]: [meta('2026-04-02T09:00:00', 'a', { forked_from_id: 'p' }), ...copy('2026-04-02T09:00:00'), ...['第一栏放姓名', '第二栏放电话', '先这么排'].map((x, i) => asks(later('2026-04-02T09:01:00', i * 60), x))],
    [X('b')]: [meta('2026-05-06T09:00:00', 'b', { forked_from_id: 'p' }), ...copy('2026-05-06T09:00:00'), asks('2026-05-06T09:01:00', '改做宣传单'), asks('2026-05-06T09:02:00', '宣传单好了')], 'codex/session_index.jsonl': [{ id: 'p', thread_name: '报名表' }, { id: 'b', thread_name: '宣传单已经上线' }] };
  const go = async (o) => { const s = (await run({ ...files, ...o })).cand.sessions.find((x) => x.longest); return [s.n, s.from, s.to, s.title, s.doneSaid]; };
  assert.deepEqual(await go({}), [21, '2026-04-01', '2026-04-02', '报名表', undefined]);
  assert.deepEqual(await go({ 'codex/session_index.jsonl': [{ id: 'b', thread_name: '宣传单已经上线' }] }), [21, '2026-04-01', '2026-04-02', '', undefined]); // 只有另一支写了标题：宁可没有
});

// ---------- 中间的进展：AI 每一轮最后说的，挑几句有结果的放在那场对话下面 ----------
const KINDS = Object.keys(WAYS), stepsOf = (r, i = 0) => r.cand.sessions[i].steps, D6 = '2026-05-06T10:00:00', shown = (r) => r.digest.split('\n').filter((l) => /^ {0,2}- (s\d|\d\d-)/.test(l) && !l.includes('[')).map((l) => l.replace(/｜.*/, ''));
test('中间的进展：每种记录格式都取得到，最后一轮的也算；写在那场对话下面，写明是哪天', async () => {
  for (const kind of KINDS) {
    const r = await run(talk(kind, 'a', [...rounds(kind, D6, 6, { 2: '开业海报已经上线，店门口也贴了一张', 4: '先看看花材' }), ...rounds(kind, '2026-05-09T10:00:00', 6, { 3: '价目表改好了，换成了大一号的字', 6: '搜索框修好了' }, '菜单')]));
    assert.equal(r.total, 12, kind); assert.deepEqual(stepsOf(r), [['2026-05-06', '开业海报已经上线，店门口也贴了一张'], ['2026-05-09', '价目表改好了，换成了大一号的字'], ['2026-05-09', '搜索框修好了']], kind);
    assert.deepEqual(shown(r), ['- s1 05-06~05-09 12 句、2 天', '  - 05-06 开业海报已经上线，店门口也贴了一张', '  - 05-09 价目表改好了，换成了大一号的字', '  - 05-09 搜索框修好了'], kind);
  }
  // 小结也算；一轮里说了好几段，只看最后那段
  const wrap = answers(later(D6, 90), '好'); wrap.message.content.push({ type: 'tool_use', name: 'wrap_up', input: { recap: '开业海报已经上线，店门口也贴了一张' } });
  const [a, b, ...rest] = rounds('Claude', D6, 12, { 3: '价目表改好了，换成了大一号的字' }), i = rest.findIndex((x) => x.message.content[0].text?.startsWith('价目表'));
  assert.deepEqual(stepsOf(await run({ [C('a')]: [a, b, wrap, ...rest.slice(0, i + 1), answers(later(D6, 310), '又撤回来了'), ...rest.slice(i + 1)] })), [['2026-05-06', '开业海报已经上线，店门口也贴了一张'], ['2026-05-06', '提到撤回：又撤回来了']]);
});
test('中间的进展：按时间分成几段，每段一句：交出去的先于做完一步的，一样的取晚的，太短的往后排；两百句起多给两条', async () => {
  const at = { 1: '第一张海报改好了，换成了大一号的字', 2: '第二张海报已经上线，店门口也换了', 3: '第三张海报已经上线，店门口也换了', 4: '第四张海报改好了，换成了大一号的字', 5: '第五张海报已经上线，店门口也换了', 6: '第六张海报已经上线，店门口也换了', 7: '第七张海报已经上线，店门口也换了', 8: '三件事全部做完' };
  assert.deepEqual(stepsOf(await run({ [C('a')]: rounds('Claude', D6, 12, at) })).map((x) => x[1][1]), ['二', '三', '六', '七']);
  assert.deepEqual(stepsOf(await run({ [C('a')]: rounds('Claude', D6, 12, { 3: '海报已经上线，店门口也换了一张', 8: '海报已经上线，店门口也换了一张' }) })), [['2026-05-06', '海报已经上线，店门口也换了一张']]); // 同一句只留一次
  const many = (n) => run({ [C('a')]: rounds('Claude', '2026-05-06T08:00:00', n, Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i * 8 + 1, `第 ${i + 1} 张海报已经上线，店门口也换了`]))) });
  assert.deepEqual((await Promise.all([199, 200].map(many))).map((r) => stepsOf(r).length), [4, 6]);
});
test('中间的进展：没做完的不算，带文件名、网址、编号、表格的不要；一段话只看开头三句，去掉加粗和列表符号，最多 70 字', async () => {
  const no = ['做完就派下一张海报给你看看', '上线前还差一张封面没有画完', '海报还没做完，明天接着画', '封面要不要现在就算做完了？', '海报放在 poster.html 里，已经上线了', '海报在 https://example.com/a 已经上线了', '海报放到 shop/poster 里，已经上线了', '改动 4f9a8c7b 已经上线了，海报也换了', '| 海报 | 已经上线了 | 店门口也换了 |', 'main_poster 已经上线了，海报也换了', '好了'];
  for (const x of no) assert.equal(stepsOf(await run({ [C('a')]: rounds('Claude', D6, 12, { 3: x }) })), undefined, x);
  const go = async (x) => stepsOf(await run({ [C('a')]: rounds('Claude', D6, 12, { 3: x }) }))?.[0][1];
  assert.equal(await go('## 结果\n\n- **开业海报**已经上线，`店门口`也贴了一张\n- 传单还没印'), '开业海报已经上线，店门口也贴了一张'); assert.equal(await go(`开业海报已经上线，${'店门口也贴了一张，'.repeat(9)}`), `开业海报已经上线，${'店门口也贴了一张，'.repeat(9)}`.slice(0, 70) + '…');
  const four = (i) => ['先把花材清单核对了一遍。', '又把照片重新拍了一遍。', '颜色也比上一版更暖了。'].toSpliced(i, 0, '开业海报已经上线，店门口也贴了一张。').join(''); assert.equal(await go(four(2)), '开业海报已经上线，店门口也贴了一张。'); assert.equal(await go(four(3)), undefined);
});
test('中间的进展：只给说得最多的 24 场，十句起；清单从句数多的往下排，写明聊了几天', async () => {
  const day = (i) => `2026-0${3 + Math.floor(i / 9)}-0${1 + (i % 9)}`, talkOf = (i, n) => ({ [C(`t${i}`)]: rounds('Claude', `${day(i)}T10:00:00`, n, { 3: `第 ${i + 1} 张海报已经上线，店门口也换了` }, `第 ${i + 1} 组海报`) });
  const r = await run(Object.assign({}, ...Array.from({ length: 26 }, (_, i) => talkOf(i, 10 + i)))), has = r.cand.sessions.filter((s) => s.steps);
  assert.deepEqual(has.map((s) => s.n), Array.from({ length: 24 }, (_, i) => 12 + i)); for (const s of has) assert.deepEqual(s.steps, [[s.from, `第 ${s.n - 9} 张海报已经上线，店门口也换了`]]);
  const line = shown(r).filter((l) => l.startsWith('- ')); assert.deepEqual(line.map((l) => +/ (\d+) 句/.exec(l)[1]), Array.from({ length: 26 }, (_, i) => 35 - i)); assert.match(line[0], /^- s26（最长的一场） \S+ 35 句、1 天$/); assert.match(line[25], /^- s1 /);
  assert.deepEqual((await run({ ...talkOf(1, 9), ...talkOf(2, 10) })).cand.sessions.map((s) => [s.n, s.steps?.length]), [[9, undefined], [10, 1]]);
  const days = await run({ [C('a')]: [6, 8, 9].flatMap((d) => rounds('Claude', `2026-05-0${d}T23:50:00`, 6, {}, `五月 ${d} 号海报`)) }); assert.equal(days.cand.sessions[0].days, 5); assert.match(days.digest, /- s1 05-06~05-10 18 句、5 天｜/); // 跨了零点的算两天；9 号那天前后都聊过，只数一次
});
test('中间的进展：分叉的对话只跟着最长那条路走，另一支的、分出去以后上一场才做成的都不要；抄来的不重复，日子还是原来那天', async () => {
  const ship = (what, ...list) => Object.fromEntries(list.map((i) => [i, `${what}第 ${i} 版已经上线，店门口也换了`])), AT = '2026-05-07T10:00:00', NEXT = '2026-05-08T10:00:00', want = [...[2, 4].map((i) => ['2026-05-06', `海报第 ${i} 版已经上线，店门口也换了`]), ...[2, 4].map((i) => ['2026-05-07', `菜单第 ${i} 版已经上线，店门口也换了`])];
  for (const kind of KINDS) {
    const base = rounds(kind, D6, 12, ship('海报', 1, 2, 3, 4, 11, 12)), head = base.filter((x) => x.timestamp < later(D6, 6 * 120)), own = (from, n, what, ...list) => rounds(kind, later(from, 60), n, ship(what, ...list), what), moved = (from) => head.map((x) => ({ ...x, timestamp: iso(from) }));
    const fork = { 照抄一份: (id, from, rows) => ({ [C(id)]: [...head, ...rows] }), 写了每一轮开始时间: (id, from, rows) => ({ [X(id)]: [meta(from, id, { forked_from_id: 'p' }), begins(from, D6), ...moved(from), begins(later(from, 30)), ...rows] }),
      没写开始时间: (id, from, rows) => ({ [X(id)]: [meta(from, id, { forked_from_id: 'p' }), ...moved(from), ...rows] }), 只写了第几条: (id, from, rows) => ({ [X(id)]: [meta(from, id, { forked_from_id: 'p', forked_from_ordinal_exclusive: 10 + head.length }), ...rows] }) };
    for (const how of kind === 'Claude' ? ['照抄一份'] : ['写了每一轮开始时间', '没写开始时间', '只写了第几条']) {
      const r = await run({ ...talk(kind, 'p', how === '只写了第几条' ? base.map(({ timestamp, ...x }, i) => ({ timestamp, ordinal: 10 + i, ...x })) : base), ...fork[how]('a', AT, own(AT, 15, '菜单', 1, 2, 3, 4)), ...fork[how]('b', NEXT, own(NEXT, 3, '抽奖页', 1, 2, 3)) }), s = r.cand.sessions;
      assert.equal(r.total, 30, `${kind} ${how}`); assert.deepEqual(s.map((x) => x.n), [21], `${kind} ${how}`); assert.deepEqual(s[0].steps, want, `${kind} ${how}`);
    }
  }
});
test('中间的进展：分出去的那一条写得准准的，上一场从那条起说的都不要，哪怕下一句还没开口', async () => {
  const at = '2026-05-07T10:00:00', numbered = (kind) => rounds(kind, D6, 12, { 3: '开业海报已经上线，店门口也贴了一张', 6: '价目表已经上线，换成了大一号的字' }).map(({ timestamp, ...x }, i) => ({ timestamp, ordinal: 10 + i, ...x })); // 第 6 轮：本人是第 20 条，AI 是第 21 条
  for (const kind of ['Codex', '早先的 Codex']) for (const [cut, want] of [[21, ['开业海报已经上线，店门口也贴了一张']], [22, ['开业海报已经上线，店门口也贴了一张', '价目表已经上线，换成了大一号的字']]]) {
    const r = await run({ ...talk(kind, 'p', numbered(kind)), [X('f')]: [meta(at, 'f', { forked_from_id: 'p', forked_from_ordinal_exclusive: cut }), ...rounds(kind, later(at, 60), 9, {}, '菜单')] }); assert.equal(r.cand.sessions[0].n, 15); assert.deepEqual(stepsOf(r).map((x) => x[1]), want, `${kind} ${cut}`);
  }
});
test('做成以后隔了几轮才说撤回：材料里写一行「提到撤回」，最多三条；没说做成过的也写，说测试失败的、还没撤的不写', async () => {
  const ok = '开业海报已经上线，店门口也贴了一张', back = (x) => ['2026-05-06', `提到撤回：${x}`], go = async (at) => { const r = await run({ [C('a')]: rounds('Claude', D6, 12, at) }); return [stepsOf(r), r.digest.split('\n').filter((l) => /^  - .*提到撤回：/.test(l))]; };
  assert.deepEqual(await go({ 3: ok, 6: '出现访问错误，已回滚到旧版。先这样用着。' }), [[['2026-05-06', ok], back('出现访问错误，已回滚到旧版。')], ['  - 05-06 提到撤回：出现访问错误，已回滚到旧版。']]);
  assert.deepEqual((await go({ 2: ok, 4: '第一版已回滚到旧版', 6: '第二版已回滚到旧版', 8: '第三版已回滚到旧版', 10: '第四版已回滚到旧版' }))[0], [['2026-05-06', ok], back('第二版已回滚到旧版'), back('第三版已回滚到旧版'), back('第四版已回滚到旧版')]); assert.deepEqual((await go({ 3: ok, 6: '已回滚。' }))[0], [['2026-05-06', ok], back('已回滚。')]);
  assert.deepEqual((await go({ 3: ok, 6: 'poster_v2.html 已回滚，李四看过了' }))[0], [['2026-05-06', ok], ['2026-05-06', '提到撤回']]); // 原话不能给人看的，只说有
  assert.deepEqual((await go({ 6: '出现访问错误，已回滚到旧版。' }))[0], [back('出现访问错误，已回滚到旧版。')]); assert.deepEqual((await go({ 6: '出现访问错误，已回滚到旧版。', 9: ok }))[0], [back('出现访问错误，已回滚到旧版。'), ['2026-05-06', ok]]); // 上线那句常在另一场，撤的是哪一件由 AI 去对
  for (const x of ['Rollback completed after errors spiked', '开业海报下线了，先不对外']) assert.deepEqual((await go({ 3: ok, 6: x }))[0], [['2026-05-06', ok], back(x)], x);
  for (const x of ['有两项测试失败了', '如果访问出错就回滚到旧版', '不用回滚，已经修好了', '那条通知撤回了一次']) assert.deepEqual((await go({ 3: ok, 6: x }))[1], [], x);
  assert.deepEqual((await go({ 3: ok, 6: '第二家店发布失败了' }))[0], [['2026-05-06', ok]]); assert.deepEqual((await go({ 3: ok, 6: '海报已回滚到旧版。第二家店发布失败了。' }))[0], [['2026-05-06', ok], back('海报已回滚到旧版。')]); // 说失败的不是撤回，也不盖住前面那句
  assert.deepEqual((await go({ 2: ok, 5: '海报已回滚到旧版', 9: '价目表已经上线，三张桌子都换了' }))[0], [['2026-05-06', ok], back('海报已回滚到旧版'), ['2026-05-06', '价目表已经上线，三张桌子都换了']]); // 夹在两次做成中间，按先后排
  assert.deepEqual((await go({ 3: ok, 6: ['压缩包有密码', '海报已回滚到旧版'] }))[0], [['2026-05-06', ok]]); assert.deepEqual((await go({ 1: ['压缩包有密码', '发我'], 2: ['velvet', '收到'], 7: ok, 9: 'velvet 那一版已回滚到旧版' }))[0], [['2026-05-06', ok], ['2026-05-06', '提到撤回']]); // 挨着密码的不写，后来又提到密码的只说有
  const next = async (q) => stepsOf(await run({ [C('a')]: [...rounds('Claude', D6, 60, { 3: ok }), ...rounds('Claude', '2026-05-07T10:00:00', 12, { 6: [q, '海报已回滚到旧版'] })] })); assert.deepEqual(await next('体检报告放哪了'), [['2026-05-06', ok]]); assert.deepEqual(await next('再看一眼'), [['2026-05-06', ok], ['2026-05-07', '提到撤回：海报已回滚到旧版']]); // 那天说过私事
});
test('本人说已经回滚了：材料里写上那句原话，不能给人看的只写「本人说的」；前面三句说做好了的不算，再往前的照算；说如果的不写；五轮的短对话也写', async () => {
  assert.deepEqual(stepsOf(await run({ [C('a')]: rounds('Claude', D6, 5, { 2: ['开业海报上线了', '好'], 4: ['我已经回滚了', '好'] }) })), [['2026-05-06', '提到撤回：本人说「我已经回滚了」']]); assert.equal(stepsOf(await run({ [C('a')]: rounds('Claude', D6, 5, { 2: '开业海报已经上线，店门口也贴了一张' }) })), undefined); // 十句以上才写进展
  const go = async (at) => { const [s] = (await run({ [C('a')]: rounds('Claude', D6, 12, at) })).cand.sessions; return [s.doneSaid, s.steps]; }, off = [['2026-05-06', '提到撤回：本人说「我已经回滚了」']], said = ['开业海报上线了', '好'], back = ['我已经回滚了', '好'], ok = '开业海报已经上线，店门口也贴了一张';
  assert.deepEqual(await go({ 5: said, 8: back }), [undefined, off]); assert.deepEqual(await go({ 4: said, 8: back }), ['05-06 开业海报上线了', off]); assert.deepEqual(await go({ 3: ok, 8: back }), [undefined, [['2026-05-06', ok], ...off]]);
  assert.deepEqual(await go({ 8: back }), [undefined, off]); assert.deepEqual(await go({ 4: back, 9: said }), ['05-06 开业海报上线了', off]); for (const x of ['我把 poster_v2.html 回滚了', '跟李四说了，海报我已经撤回了']) assert.deepEqual((await go({ 8: [x, '好'] }))[1], [['2026-05-06', '提到撤回：本人说的']], x); assert.deepEqual(await go({ 5: said, 8: ['如果已经回滚了就说一声', '好'] }), ['05-06 开业海报上线了', undefined]);
  assert.deepEqual(await go({ 3: ok, 7: ['登录密码的页面改一下', '好'], 8: back }), [undefined, [['2026-05-06', ok]]]); // 挨着密码说的，这一行也不写
});
test('排队等 AI 忙完才发出去的，历史里早几分钟就有：早三分钟、早几个小时、粘了长文的都只算一句；真说了两遍的还是两句', async () => {
  const long = Array.from({ length: 40 }, (_, i) => `第 ${i + 1} 桌靠窗`).join('\n'), ask = '这段座位表排得挤不挤', at = '2026-05-06T11:00:00', go = async (kind, text, display, min) => { const t = +new Date(later(at, -min * 60)); return (await run({ ...talk(kind, 'a', [...rounds(kind, D6, 6), ...rounds(kind, at, 1, { 1: [text, '看过了'] })]), ...(kind === 'Claude' ? { 'claude/history.jsonl': [{ display, timestamp: t, sessionId: 'a', project: '/home/lin/shop' }] } : { 'codex/history.jsonl': [{ session_id: 'a', ts: t / 1000, text: display }] }) })).total; };
  for (const kind of KINDS) for (const [text, display, min, n] of [['把标题放大一号', '把标题放大一号', 3, 7], ['把标题放大一号', '把标题放大一号', 25, 7], ['把标题放大一号', '把标题放大一号', 35, 7], ['把标题放大一号', '把标题放大一号', 330, 7], ['把标题放大一号', '把标题放大一号', 370, 8], ['把标题放大一号', '把标题放大一号', -3, 8], [`${ask}\n${long}`, `${ask} [Pasted text #1 +39 lines]`, 3, 7], ['继续', '继续', 3, 7], ['继续', '继续', 1, 7], ['把标题放大一号', '把标题缩小一号', 3, 8]]) assert.equal(await go(kind, text, display, min), n, `${kind} ${display} ${min}`);
  for (const kind of KINDS) for (const [said, wait, n] of [[['11:00', '11:01'], ['10:57', '10:58'], 8], [['11:00'], ['10:57', '10:58'], 8], [['11:00', '11:01'], ['10:57'], 8], [['11:00', '11:10'], ['10:50', '11:00'], 8], [['11:00'], ['10:50', '11:00'], 8], [['11:00'], ['10:59', '11:00'], 7]]) { // 历史里几句、对话里几句，一句对一句
    const day = (hm) => `2026-05-06T${hm}:00`, [me] = WAYS[kind], h = wait.map((hm) => (kind === 'Claude' ? { display: '继续', timestamp: +new Date(day(hm)), sessionId: 'a', project: '/home/lin/shop' } : { session_id: 'a', ts: +new Date(day(hm)) / 1000, text: '继续' }));
    assert.equal((await run({ ...talk(kind, 'a', [...rounds(kind, D6, 6), ...said.map((hm) => me(day(hm), '继续'))].flat()), [`${kind === 'Claude' ? 'claude' : 'codex'}/history.jsonl`]: h })).total, n, `${kind} ${said} ${wait}`);
  }
});
test('排队发出去的那句紧跟着下一句，一秒里有两句：各对各的，谁也不多算', async () => {
  const at = (s) => later('2026-05-06T10:00:00', s), four = FIVE.slice(0, 4).map((x, i) => [[5, 25, 43, 60][i], x]), A = '改成横版', B = '封底再加一页';
  for (const kind of KINDS) for (const [more, wait, n] of [[[[290, A], [291, B]], [[110, A], [291, B]], 6], [[[291, A], [292, B]], [[110, A], [291, B]], 6], [[[290.9, A], [291.9, A]], [[110, A], [290, A], [291, A]], 6]]) assert.equal((await run({ ...talk(kind, 'a', [...four, ...more].map(([s, x]) => WAYS[kind][0](at(s), x)).flat()), [`${kind === 'Claude' ? 'claude' : 'codex'}/history.jsonl`]: [...four, ...wait].map(([s, x]) => (kind === 'Claude' ? { display: x, timestamp: +new Date(at(s)), sessionId: 'a', project: '/home/lin/shop' } : { session_id: 'a', ts: +new Date(at(s)) / 1000, text: x })) })).total, n, `${kind} ${more}`); // 两秒内连着两遍的本来就只算一句，加上早先排队没发出去的那句
});
test('两个目录的提问历史里各有一份同样的：只算一次，排队晚了三分钟才发出去的也是；多出来的照算，同一秒里两个目录说的不是同一句也照算', () => {
  const line = (tool, x, i) => { const t = +new Date('2026-05-06T10:00:00') + i * 6e4; return tool === 'claude' ? { display: x, timestamp: t, sessionId: 'a', project: '/home/lin/shop' } : { session_id: 'a', ts: t / 1000, text: x }; };
  for (const [tool, one, two] of [['claude', '.claude', 'claude2'], ['codex', '.codex', '.codex-work']]) for (const [more, n] of [[[], 5], [['换一张封面'], 6], [['换一张封面', '再亮一点'], 7]]) {
    const old = FIVE.map((x, i) => line(tool, x, i)), pc = computer({ [`home/${one}/history.jsonl`]: old, [`home/${two}/history.jsonl`]: [...old, ...more.map((x, i) => line(tool, x, 4 + i))] }), home = path.join(pc.root, 'home');
    const r = cli(['--work', pc.work, '--now', NOW], { HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, tool === 'codex' ? two : '.codex'), CLAUDE_CONFIG_DIR: path.join(home, tool === 'claude' ? two : '.claude') }); assert.equal(r.status, 0, r.stderr); assert.match(fs.readFileSync(path.join(pc.work, 'digest.md'), 'utf8'), new RegExp(`说了 ${n} 句`), `${tool} ${more}`);
  }
  for (const [tool, kind, one, two] of [['claude', 'Claude', '.claude', 'claude2'], ['codex', 'Codex', '.codex', '.codex-work']]) {
    const h = [line(tool, '继续', 57)], rows = talk(kind, 'a', [...rounds(kind, '2026-05-06T10:00:00', 6), WAYS[kind][0]('2026-05-06T11:00:00', '继续')]), pc = computer({ ...Object.fromEntries(Object.entries(rows).map(([k, v]) => [k.replace(/^\w+/, `home/${one}`), v])), [`home/${one}/history.jsonl`]: h, [`home/${two}/history.jsonl`]: h }), home = path.join(pc.root, 'home');
    const r = cli(['--work', pc.work, '--now', NOW], { HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, tool === 'codex' ? two : '.codex'), CLAUDE_CONFIG_DIR: path.join(home, tool === 'claude' ? two : '.claude') }); assert.equal(r.status, 0, r.stderr); assert.match(fs.readFileSync(path.join(pc.work, 'digest.md'), 'utf8'), /说了 7 句/, tool);
  }
});
const forked = (kind, base, head, name, from, rows) => (kind === 'Claude' ? { [C(name)]: [...head, ...rows] } : { [X(name)]: [meta(from, name, { forked_from_id: 'p' }), begins(from, D6), ...head.map((x) => ({ ...x, timestamp: iso(from) })), begins(later(from, 30)), ...rows] }); // 从 p 的开头几句分出去的一支
test('从一场分出去的几支：另说了十句以上的列在那场下面，有自己的起止、标题、首尾、进展、结尾；九句的不列', async () => {
  const day = (d) => `2026-05-${d}T10:00:00`, ship = (what) => `${what}已经上线，店门口也换了`;
  for (const kind of KINDS) {
    const base = rounds(kind, D6, 20, { 2: ship('封面'), 8: ship('海报') }), head = base.filter((x) => x.timestamp < later(D6, 4 * 120)), own = (d, n, what) => rounds(kind, later(day(d), 60), n, { 3: ship(what), [n]: `${what}放在桌面上` }, what), titled = kind === 'Claude' ? [{ type: 'custom-title', customTitle: '抽奖页的事' }] : [];
    const r = await run({ ...talk(kind, 'p', base), ...forked(kind, base, head, 'a', day('07'), own('07', 30, '菜单')), ...forked(kind, base, head, 'b', day('08'), [...own('08', 10, '抽奖页').map((x) => (x.timestamp < later(day('08'), 60 + 9 * 120) ? x : { ...x, timestamp: later(x.timestamp, 86400) })), ...titled]), ...forked(kind, base, head, 'c', day('10'), own('10', 9, '价目表')), ...(kind === 'Claude' ? {} : { 'codex/session_index.jsonl': [{ id: 'b', thread_name: '抽奖页的事' }] }) });
    assert.equal(r.total, 69, kind); assert.equal(r.cand.sessions.length, 1); const [s] = r.cand.sessions; assert.deepEqual([s.n, s.steps, s.end], [34, [['2026-05-06', ship('封面')], ['2026-05-07', ship('菜单')]], '菜单放在桌面上'], kind); // 封面是分出去以前做成的，只算在最长那支里
    assert.deepEqual(s.sides, [{ from: '2026-05-06', to: '2026-05-06', n: 16, days: 1, title: '', first: '海报第 5 稿看一下', last: '海报第 20 稿看一下', end: '看过了', steps: [['2026-05-06', ship('海报')]] }, { from: '2026-05-08', to: '2026-05-09', n: 10, days: 2, title: '抽奖页的事', first: '抽奖页第 1 稿看一下', last: '抽奖页第 10 稿看一下', end: '抽奖页放在桌面上', steps: [['2026-05-08', ship('抽奖页')]] }], kind);
    const L = r.digest.split('\n'), i = L.findIndex((l) => l.startsWith('- s1')); assert.deepEqual(L.slice(i + 1, i + 7), [`  - 05-06 ${ship('封面')}`, `  - 05-07 ${ship('菜单')}`, '  - 分出去的 05-06~05-06 16 句、1 天｜没有标题｜海报第 5 稿看一下｜海报第 20 稿看一下｜看过了', `    - 05-06 ${ship('海报')}`, '  - 分出去的 05-08~05-09 10 句、2 天｜抽奖页的事｜抽奖页第 1 稿看一下｜抽奖页第 10 稿看一下｜抽奖页放在桌面上', `    - 05-08 ${ship('抽奖页')}`], kind);
  }
});
test('主支上线、分出去的那支里说已回滚：写在整场下面，不管那支有几句，也不管哪一支说过做成', async () => {
  const back = '出现访问错误，已回滚到旧版。', ok = '开业海报已经上线，店门口也贴了一张';
  for (const kind of KINDS) for (const n of [12, 2]) for (const [at, want] of [[{ 9: ok }, [['2026-05-06', ok], ['2026-05-07', `提到撤回：${back}`]]], [{ 9: ['开业海报上线了', '好'] }, [['2026-05-07', `提到撤回：${back}`]]], [{ 9: '还在排版，晚点再看' }, [['2026-05-07', `提到撤回：${back}`]]]]) {
    const base = rounds(kind, D6, 30, at), r = await run({ ...talk(kind, 'p', base), ...forked(kind, base, base.filter((x) => x.timestamp < later(D6, 4 * 120)), 'f', '2026-05-07T10:00:00', rounds(kind, '2026-05-07T10:01:00', n, { [n / 2]: back }, '菜单')) }), [s] = r.cand.sessions;
    assert.deepEqual([s.n, s.sides?.map((x) => x.n)], [30, n === 12 ? [12] : undefined], kind); assert.deepEqual(s.steps, want, `${kind} ${n} ${at[9]}`); assert.equal(r.digest.includes(`\n  - 05-07 提到撤回：${back}`), true); assert.ok(!JSON.stringify(s.sides || []).includes('提到撤回'));
  }
});
test('一场上线、隔天另一场里 AI 说已回滚：写在说了撤回的那场下面', async () => {
  const ok = '开业海报已经上线，店门口也贴了一张', back = '新版报名页已回滚到旧版';
  for (const kind of KINDS) for (const n of [12, 5]) { const r = await run({ ...talk(kind, 'a', rounds(kind, D6, 14, { 3: ok })), ...talk(kind, 'b', rounds(kind, '2026-05-07T10:00:00', n, { 4: back }, '报名页')) }), [a, b] = r.cand.sessions; assert.deepEqual([a.steps, b.steps], [[['2026-05-06', ok]], [['2026-05-07', `提到撤回：${back}`]]], `${kind} ${n}`); const L = r.digest.split('\n'); assert.equal(L[L.findIndex((l) => /^- s2 /.test(l)) + 1], `  - 05-07 提到撤回：${back}`); }
});
test('撤回：一次撤两件的都写；只说了一句的那场也列出来；说过口令以后本人说撤回，只写有；超过三行时本人说的优先', async () => {
  const ok = '开业海报已经上线，店门口也贴了一张', D7 = '2026-05-07T10:00:00', steps = async (at) => stepsOf(await run({ [C('a')]: rounds('Claude', D6, 14, at) }));
  assert.deepEqual(await steps({ 3: ok, 6: '报名页已回滚到旧版。宣传海报也撤下了。' }), [['2026-05-06', ok], ['2026-05-06', '提到撤回：报名页已回滚到旧版。 宣传海报也撤下了。']]);
  for (const kind of KINDS) { const r = await run({ ...talk(kind, 'a', rounds(kind, D6, 60, { 3: ok })), ...talk(kind, 'b', rounds(kind, D7, 1, { 1: ['看看昨天那张', '海报已回滚到旧版'] })), ...talk(kind, 'c', rounds(kind, '2026-05-08T10:00:00', 1, { 1: ['再看看', '挺好的'] })) }); assert.deepEqual(r.cand.sessions.map((s) => [s.n, s.steps?.at(-1)[1]]), [[60, ok], [1, '提到撤回：海报已回滚到旧版']], kind); }
  assert.deepEqual(await steps({ 3: ok, 4: ['后台口令我下一条发你', '好'], 5: ['春暖花开', '好'], 12: ['报名失败，新版我已经回滚了', '好'] }), [['2026-05-06', ok], ['2026-05-06', '提到撤回：本人说的']]);
  assert.deepEqual((await steps({ 2: ['我已经回滚了', '好'], 5: '第一版已回滚到旧版', 7: '第二版已回滚到旧版', 9: '第三版已回滚到旧版' })).map((x) => x[1]), ['提到撤回：本人说「我已经回滚了」', '提到撤回：第二版已回滚到旧版', '提到撤回：第三版已回滚到旧版']);
});
test('分出去的最多列四支，从句数多的起；对话按连分支一共说了几句排；没有分叉的那场一个字都不变', async () => {
  const base = rounds('Claude', D6, 14), head = base.slice(0, 8), one = talk('Claude', 'z', rounds('Claude', '2026-06-08T10:00:00', 40, { 5: '价目表已经上线，换成了大一号的字' }, '价目表')), many = Object.assign({}, ...[30, 11, 12, 13, 14, 15].map((n, i) => forked('Claude', base, head, `f${i}`, '', rounds('Claude', `2026-05-0${i + 2 > 6 ? i + 3 : i + 2}T20:00:00`, n, {}, `第 ${n} 支`))));
  const r = await run({ ...talk('Claude', 'p', base), ...many, ...one }), of = (r) => { const L = r.digest.split('\n'), i = L.findIndex((l) => /^- s\d.*价目表第 1 稿/.test(l)); return L.slice(i, i + 2).map((l) => l.replace(/^- s\d(（最长的一场）)?/, '')); };
  const [s, z] = r.cand.sessions; assert.deepEqual([s.n, s.sides.map((x) => x.n)], [34, [15, 14, 13, 12]]); assert.ok(!('sides' in z)); assert.equal(z.n, 40); assert.deepEqual(r.digest.split('\n').filter((l) => /^- s\d/.test(l)).map((l) => l.match(/^- (s\d)/)[1]), ['s1', 's2']); // 34 + 54 比 40 多，排在前面
  const alone = await run(one); assert.ok(!alone.digest.includes('  - 分出去的')); assert.ok(!('sides' in alone.cand.sessions[0])); assert.deepEqual(of(r), of(alone)); assert.equal(of(alone)[1], '  - 06-08 价目表已经上线，换成了大一号的字');
});
test('分叉按自己这边的时间裁：分出去的那一句，另一个工具里早几秒也说过，还是不算进来', async () => {
  const at = '2026-05-07T10:00:00', p = rounds('Codex', later(D6, 30), 12).map(({ timestamp, ...x }, i) => ({ timestamp, ordinal: 10 + i, ...x })), fork = { ...talk('Codex', 'p', p), [X('f')]: [meta(at, 'f', { forked_from_id: 'p', forked_from_ordinal_exclusive: 20 }), ...rounds('Codex', later(at, 60), 12, {}, '菜单')] };
  const n = async (more) => Math.max(...(await run({ ...fork, ...more })).cand.sessions.map((s) => s.n)); assert.equal(await n({}), 17); assert.equal(await n({ [C('b')]: [says(later(D6, 605), '海报第 6 稿看一下')] }), 17);
});
test('Codex 有的版本先把抄来的写成刚开始、后面又冒出旧的：前面收的进展、结尾、密码都作废，只算自己的', async () => {
  const at = '2026-05-09T10:00:00', ship = (what, i) => `${what}第 ${i} 版已经上线，店门口也换了`, base = (kind) => rounds(kind, D6, 12, Object.fromEntries([1, 2, 3, 4, 12].map((i) => [i, ship('海报', i)]))), again = (kind, sec) => base(kind).map((x, i) => ({ ...x, timestamp: iso(+new Date(at) + sec * 1000 + i * 10) }));
  for (const kind of ['Codex', '早先的 Codex']) {
    const fork = (...own) => ({ [X('f')]: [meta(at, 'f', { forked_from_id: 'p' }), begins(at), ...again(kind, 0), begins(later(at, 1), D6), ...again(kind, 1), begins(later(at, 5)), ...own] }), own = rounds(kind, later(at, 60), 12, Object.fromEntries([1, 2, 3].map((i) => [i, ship('菜单', i)])), '菜单');
    const both = await run({ ...talk(kind, 'p', base(kind)), ...fork(...own) }); assert.equal(both.total, 24, kind); assert.deepEqual(stepsOf(both), [['2026-05-06', ship('海报', 2)], ['2026-05-06', ship('海报', 4)], ['2026-05-09', ship('菜单', 1)], ['2026-05-09', ship('菜单', 3)]], kind);
    const alone = await run(fork(...own)); assert.deepEqual(stepsOf(alone).map((x) => x[1]), [1, 2, 3].map((i) => ship('菜单', i)), kind); // 上一场已经删了，也不能把抄来的当成这天做的
    const quiet = await run({ ...talk(kind, 'z', rounds(kind, D6, 3)), ...fork(...rounds(kind, later(at, 60), 3, {}, '菜单').filter((x) => !/看过了/.test(JSON.stringify(x)))) }); assert.deepEqual(quiet.cand.sessions.map((s) => [s.from, s.end]), [['2026-05-06', '看过了'], ['2026-05-09', '']], kind); // 自己这边 AI 还没回话：结尾空着
    const late = (sec) => rounds(kind, D6, 3, { 3: '登录密码那一栏改好了' }).map((x, i) => ({ ...x, timestamp: iso(+new Date(at) + sec * 1000 + i * 10) })), fresh = await run({ [X('f')]: [meta(at, 'f', { forked_from_id: 'p' }), begins(at), ...late(0), begins(later(at, 1), D6), ...late(1), begins(later(at, 5)), ...own] }); assert.ok(fresh.cand.quotes.some((q) => q.text === '菜单第 1 稿看一下'), kind); // 抄来的里面说到了密码，自己这边头几句照常
  }
});
test('中间的进展：同一场接着写到下一份文件，两份里的都算；下一份开头本人还没开口，AI 接的是上一份最后那句', async () => {
  const next = '2026-05-07T10:00:00', first = ['2026-05-06', '开业海报已经上线，店门口也贴了一张'], second = ['2026-05-07', '菜单已经上线，三张桌子都换了'];
  for (const kind of KINDS.slice(1)) for (const [more, want] of [[rounds(kind, next, 6, { 2: second[1] }, '菜单'), [first, second]], [rounds(kind, next, 1, { 1: second[1] }).filter((x) => x.timestamp >= later(next, 60)), [first, second]], [rounds(kind, next, 6, { 1: '价目表已经上线，换成了大一号的字', 4: second[1] }, '菜单').filter((x) => x.timestamp >= later(next, 60)), [first, ['2026-05-07', '价目表已经上线，换成了大一号的字'], second]]]) {
    const r = await run({ ...talk(kind, 'p', rounds(kind, D6, 12, { 3: first[1] })), [X('p2')]: [meta('2026-05-07T09:59:00', 'p'), ...more] }); assert.equal(r.cand.sessions.length, 1); assert.deepEqual(stepsOf(r), want, `${kind} ${more.length}`);
  }
  const redo = async (x) => stepsOf(await run({ ...talk('Codex', 'p', [...rounds('Codex', D6, 12), asks('2026-05-06T11:00:00', '换成横版'), replies('2026-05-06T11:01:00', first[1])]), [X('p2')]: [meta('2026-05-07T09:59:00', 'p'), replies(next, x), ...rounds('Codex', later(next, 600), 3)] })); assert.equal(await redo('先别发，还要再看看效果'), undefined); assert.deepEqual((await redo(second[1])).map((x) => x[1]), [second[1]]); // 同一句的回话跨了两份，最后那段才是结果
  const eve = await run({ [C('a')]: [says('2025-12-31T23:59:00', '海报先发吧'), answers('2026-01-01T00:01:00', '开业海报已经上线，店门口也贴了一张'), ...rounds('Claude', '2026-01-01T10:00:00', 12, { 3: '菜单已经上线，三张桌子都换了' })] }); assert.deepEqual(stepsOf(eve), [['2026-01-01', '菜单已经上线，三张桌子都换了']]); // 去年问的，今年才回
});
test('早先的 Codex：软件自己塞进来的说明不是本人开口，AI 说到一半的不算这一轮的结果', async () => {
  const [q, a] = WAYS['早先的 Codex'], go = (x) => run({ [X('a')]: [meta(D6, 'a'), ...rounds('早先的 Codex', D6, 12), q('2026-05-06T11:00:00', '换成横版'), a('2026-05-06T11:01:00', '开业海报已经上线，店门口也贴了一张'), q('2026-05-06T11:02:00', x), a('2026-05-06T11:03:00', '先别发，还要再看看效果'), q('2026-05-06T11:05:00', '好的')] });
  for (const x of ['<environment_context>电脑信息</environment_context>', '# AGENTS.md instructions\n先跑测试']) assert.equal(stepsOf(await go(x)), undefined, x); assert.equal(stepsOf(await go('再贴一张')).length, 1);
});
test('中间的进展：同一段后面又说撤回、回滚、失败的，前面那句「已经上线」不算，撤回的另写一行；说在前面的不影响', async () => {
  const go = async (x) => stepsOf(await run({ [C('a')]: rounds('Claude', D6, 12, { 3: x }) }))?.map((s) => s[1]), ok = '开业海报已经上线，店门口也贴了一张。';
  for (const x of ['后来又回滚到上一版了。', '客人说字太小，又撤下来了。', 'The second poster was rolled back.', '已回滚。', '结果未达标已回滚。', '已完成回滚。', '回滚成功。', 'Rollback completed after errors spiked.', 'No one could log in, so we rolled back.']) assert.deepEqual(await go(ok + x), [`提到撤回：${x}`], x);
  for (const x of ['第二家店发布失败了。', 'Then it failed.']) assert.equal(await go(ok + x), undefined, x); assert.deepEqual(await go(`${ok}poster.html 那份已经回滚了，先别发。`), ['提到撤回']); assert.deepEqual(await go(`${ok}颜色也更暖了。\n\n先核对一遍花材。\n\n后来又撤回来了。`), ['提到撤回：后来又撤回来了。']);
  for (const x of ['颜色也比上一版更暖了。', 'The feedback was good.', 'The print job failed twice.', '没有发生回滚。', '三项检查 0 个失败。', '回滚方案也写好了。', 'No checks failed.']) assert.deepEqual(await go(ok + x), [ok], x); assert.deepEqual(await go(`上一版发布失败了。${ok}`), [ok]); assert.deepEqual(await go('开业海报已经上线，后来又撤回了。'), ['提到撤回：开业海报已经上线，后来又撤回了。']);
  for (const [n, want] of [[4, ['提到撤回：已回滚。']], [5, [ok, '提到撤回：已回滚。']], [8, [ok, '提到撤回：已回滚。']]]) for (const kind of KINDS) assert.deepEqual(stepsOf(await run(talk(kind, 'a', rounds(kind, D6, 12, { 3: ok, [n]: '已回滚。' }))))?.map((s) => s[1]), want, `${kind} ${n}`); // 紧接着的下一轮才说撤回了
  const next = async (x) => stepsOf(await run({ [C('a')]: rounds('Claude', D6, 12, { 3: ok, 4: x }) }))?.map((s) => s[1]); for (const [x, off] of [['Rollback completed after errors spiked.', 'Rollback completed after errors spiked.'], ['已回滚到旧版。测试通过。', '已回滚到旧版。'], ['已回滚到旧版。每一页的测试通过了。', '已回滚到旧版。'], ['开业海报重新上线了。已回滚到旧版。', '已回滚到旧版。']]) assert.deepEqual(await next(x), [`提到撤回：${off}`], x); assert.equal(await next('第二家店发布失败了。'), undefined); assert.deepEqual(await next('之前已回滚。修好以后开业海报重新上线了。'), ['修好以后开业海报重新上线了。', '提到撤回：之前已回滚。']); assert.deepEqual(await next('新版报名页已回滚到旧版。讲座海报已经发布。'), ['讲座海报已经发布。', '提到撤回：新版报名页已回滚到旧版。']); // 一条回复里两件事，两行都有
  assert.deepEqual(await next('测试通过。'), [ok]);
  for (const [x, want] of [['好', '05-06 开业海报已经上线了'], ['已回滚。', undefined]]) assert.equal((await run({ [C('a')]: rounds('Claude', D6, 12, { 5: ['开业海报已经上线了', x] }) })).cand.sessions[0].doneSaid, want, x); // 本人说上线了，AI 接着说撤回了
});
test('中间的进展再多，材料也一次读得完：放不下时少给几场，每条不超过 70 字，留下的场次都还有编号', async () => {
  const files = {}, long = '，店门口、橱窗和收银台旁边都换成了新的，颜色也比上一版更暖一点，客人一进门都会看见';
  for (let m = 1; m <= 12; m++) for (let s = 0; s < 9; s++) files[C(`m${m}-${s}`)] = rounds('Claude', `2026-${String(m).padStart(2, '0')}-0${s + 1}T10:00:00`, 12, Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, [`Make poster ${m * 10 + s} version ${i + 1} a little warmer and leave much more room on every single side`, `第 ${m * 10 + s} 组第 ${i + 1} 张海报已经上线${long}`]])));
  const r = await run(files, { now: '2026-12-30T12:00' }), steps = r.cand.sessions.flatMap((s) => s.steps || []); assert.ok(r.digest.length < 60000 && r.digest.length > 30000, `${r.digest.length} 字`); // 英文占的字数多，不删就会超
  assert.ok(steps.length >= 20, `${steps.length} 条`); for (const [d, t] of steps) { assert.ok([...t].length <= 71); assert.ok(r.digest.includes(`\n  - ${d.slice(5)} ${t}\n`)); }
});
test('年度词的候选：最多十五个，第九个起在清单里写明是备用的', async () => {
  const W = '海报 花束 灯笼 菜单 毛巾 招牌 橱窗 丝带 花瓶 蜡烛 桌布 围裙 雨伞 地毯 窗帘 台灯 沙发'.split(' '), top = async (...n) => (await run({ [C('a')]: n.flatMap((k, i) => Array.from({ length: k }, (_, j) => says(+new Date('2026-05-06T06:00:00') + (i * 20 + j) * 6e4, `${W[i]} ${'abcdefghijkl'[j]}`))) }));
  const sorted = (...n) => n.map((k, i) => [W[i], k]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 15), spare = '\n\n备用的，上面八个都不能放时才往下看：\n\n';
  for (const n of [[12, 11, 10, 9, 8, 7, 6, 5], [12, 11, 10, 9, 8, 7, 6, 5, 4], [12, 11, ...Array(15).fill(4)]]) {
    const r = await top(...n); assert.deepEqual(r.cand.words.map((w) => [w.text, w.count]), sorted(...n)); assert.equal(r.digest.includes(spare), n.length > 8);
    if (n.length > 8) assert.match(r.digest.split(spare)[0].split('\n').at(-1), /^- w8 /); if (n.length > 8) assert.match(r.digest.split(spare)[1], /^- w9 /);
  }
});
test('英文的口头禅按整个词数，「small settings」里没有「all set」；whether 这种连接词不当年度词', async () => {
  const r = await run({ [C('a')]: chat('2026-05-06', ['Make a poster', 'all set', 'all set', 'all set', 'ALL SET', 'Try the small settings', 'Open small settings again', 'Close small settings now', 'Ask whether it fits', 'See whether it prints', 'Check whether it fits', 'whether to print it']), [C('b')]: chat('2026-05-07', ['Keep small settings here', 'Hide small settings please', 'Move small settings up']) });
  const w = r.cand.words, set = w.find((x) => x.text === 'all set'); assert.equal(set.count, 4); assert.equal(set.sessions.length, 1); assert.ok(set.quotes.every((id) => /^all set$/i.test(r.cand.quotes.find((q) => q.id === id).text))); assert.ok(!w.some((x) => x.text === 'whether')); assert.equal(w.find((x) => x.text === 'settings').count, 6);
});
test('年度词的候选：一个词七成以上都来自某句口头禅，就只留那句；单独也常说的，两个都留', async () => {
  const go = async (phrase, word, alone) => (await run({ [C('a')]: [...Array(7).fill(phrase), ...Array.from({ length: alone }, (_, i) => `${word} ${'abcdefgh'[i]}`)].map((x, i) => says(+new Date(D6) + i * 6e4, x)) })).cand.words.map((w) => [w.text, w.count]);
  for (const [phrase, word] of [['keep going', 'keep'], ['海报放大', '海报']]) { assert.deepEqual(await go(phrase, word, 3), [[phrase, 7]]); assert.deepEqual(await go(phrase, word, 4), [[word, 11], [phrase, 7]]); } // 10 次里占 7 次；11 次里占 7 次
  assert.deepEqual(await go('posters up', 'poster', 3), [['posters up', 7], ['poster', 3]]); // 只是字母在里面，不是那句里的词
  const r = await run({ [C('a')]: chat('2026-05-06', [...Array(5).fill('加速'), ...['版本', '颜色', '大小', '图标'].map((x) => `换一下加速器的${x}`)]) }); assert.deepEqual(r.cand.words.map((w) => [w.text, w.count]), [['加速', 5], ['加速器', 4]]); // 各说各的，谁也不是谁带出来的
  const both = (await run({ [C('a')]: chat('2026-05-06', [...Array(5).fill('加速器好'), ...'abcde'].map((x) => (x.length > 1 ? x : `加速 ${x}`))) })).cand.words.map((w) => [w.text, w.count]).sort(); assert.deepEqual(both, [['加速', 5], ['加速器好', 5]]); // 说「加速器好」的时候并没有说「加速」
});
test('年度词的候选：软件的名字说得再多也不算口头禅', async () => {
  const r = await run({ [C('a')]: chat('2026-05-06', [...['Figma', 'Canva', 'Notion'].flatMap((x) => [...'abcd'].map((n) => `Open ${x} page ${n}`)), 'polish the cover', 'polish the logo', 'polish it again']) });
  assert.deepEqual(r.cand.words.map((w) => [w.text, w.count]), [['open', 12], ['polish', 3]]);
  const w = async (list) => (await run({ [C('a')]: chat('2026-05-06', list) })).cand.words.map((x) => x.text); assert.deepEqual(await w([...Array(3).fill('Excel'), 'warmer color', 'bigger title']), []); // 整句就一个软件名
  assert.deepEqual(await w(['route', 'park', 'library', 'garden', 'courtyard'].map((x) => `Lovely sketch, ${x}`)), ['lovely', 'sketch']); // 平常也说的词照算
});
test('Codex 里软件插进来的、同一句写两份的、在文件末尾重放旧话的：AI 那句还是接本人最近说的那句', async () => {
  const ok = '开业海报已经上线，店门口也贴了一张', at = '2026-05-06T11:00:00', ask = '帮我生成一个随机密码', go = (q, more) => run(talk('Codex', 'a', [...rounds('Codex', D6, 12), asks(at, q), ...more])), seen = async (more) => [stepsOf(await go('换成横版', more('换成横版')))?.map((x) => x[1]), stepsOf(await go(ask, more(ask)))];
  const reply = replies(later(at, 60), ok), old = [sent(later(D6, 120), '海报第 2 稿看一下'), sent(later(D6, 130), '再换一张封面')];
  for (const [name, more] of Object.entries({ 平常的: () => [reply, asks(later(at, 120), '好的')], 插了一句: () => [sent(later(at, 5), 'Try again'), reply, asks(later(at, 120), '好的')], 写了两份: (q) => [sent(later(at, 0.1), q), reply, asks(later(at, 120), '好的')], 末尾重放: () => [reply, ...old] })) assert.deepEqual(await seen(more), [[ok], undefined], name);
  const both = await run({ ...talk('Codex', 'a', [...rounds('Codex', D6, 12), asks(at, '换成横版'), replies(later(at, 80), ok), asks(later(at, 100), '再来一版'), replies(later(at, 150), '看过了')]), [C('b')]: [says(later(at, 70), '再来一版'), answers(later(at, 75), '好')] }); assert.deepEqual(both.cand.sessions.map((s) => s.steps), [[['2026-05-06', ok]], undefined]); // 同一句先发给了另一边：按发到这边的时间算
  const next = (q) => run({ ...talk('Codex', 'a', [...rounds('Codex', D6, 12), asks(at, q), ...old]), [X('a2')]: [meta(later(at, 30), 'a'), reply, ...rounds('Codex', later(at, 600), 3)] }); assert.deepEqual(stepsOf(await next('换成横版')).map((x) => x[1]), [ok]); assert.equal(stepsOf(await next(ask)), undefined);
});
test('写给 AI 看的话截短时按宽度算，英文两个字母算一个字；不切开一个数、一个词', async () => {
  const last = async (x) => (await run({ [C('a')]: [...chat('2026-05-05', ['换一张封面', '再亮一点', '标题放大']), ...chat('2026-05-06', [x])] })).cand.sessions[0].doneSaid, pad = '橱窗里的灯笼也都换成了新的，颜色更暖，';
  assert.equal(await last(`开业海报上线了，${pad}来了 123 人`), `05-06 开业海报上线了，${pad}来了 …`); assert.equal(await last(`开业海报上线了，${pad}来了1`), `05-06 开业海报上线了，${pad}来了1`); assert.equal(await last(`开业海报上线了，${pad}来了12人，都很喜欢`), `05-06 开业海报上线了，${pad}来了12…`); // 刚好说完一个数，留着
  assert.equal(await last(`开业海报上线了，${pad}共长12.5米`), `05-06 开业海报上线了，${pad}共长…`); assert.equal(await last(`开业海报上线了，${pad}来１２３人`), `05-06 开业海报上线了，${pad}来…`);
  const step = async (x) => stepsOf(await run({ [C('a')]: rounds('Claude', D6, 12, { 3: x }) }))[0][1], en = `The menu is live ${'and every table has a new card '.repeat(9)}`; const got = await step(en); assert.ok(got.length > 125 && got.length <= 141, `${got.length}`); assert.ok(en.startsWith(got.slice(0, -1))); assert.match(got, /( |[a-z])…$/); assert.ok(en.split(' ').includes(got.slice(0, -1).trim().split(' ').at(-1)));
});
test('最长那场的第一句放不了：材料里写明结尾别用「它」开头；放得了就不写', async () => {
  const tip = /longEnd 直接写出是什么东西，别用「后来，它…」/, go = (first) => run({ [C('a')]: rounds('Claude', D6, 24, { 1: [first] }) }), ok = await go('帮我写一张开业海报'), no = await go('跟李四说一声，开业海报要改');
  assert.ok(ok.cand.longest.quote); assert.doesNotMatch(ok.digest, tip); assert.ok(no.cand.longest); assert.equal(no.cand.longest.quote, undefined); assert.match(no.digest, tip);
});
test('会自动放上去的清单里有最长那场的第一句，和候选里的那句一样；放不了、没有那一页就不列', async () => {
  const line = (r) => r.digest.match(/^- longQuote.*$/gm), r = await run({ [C('a')]: rounds('Claude', '2026-05-05T10:00:00', 3, {}, '菜单'), [C('b')]: rounds('Claude', D6, 24, { 1: ['帮我写一张开业海报'] }) }), q = r.cand.quotes.find((x) => x.id === r.cand.longest.quote);
  assert.equal(q.text, '帮我写一张开业海报'); assert.deepEqual(line(r), [`- longQuote（最长那场的第一句）：${q.at} ${q.text}`]); assert.ok(r.digest.indexOf('- longQuote') < r.digest.indexOf('## 原话'));
  const no = await run({ [C('b')]: rounds('Claude', D6, 24, { 1: ['跟李四说一声，开业海报要改'] }) }); assert.ok(no.cand.longest); assert.equal(line(no), null); const short = await run({ [C('a')]: rounds('Claude', D6, 3) }); assert.equal(short.cand.longest, null); assert.equal(line(short), null);
});
test('续写的那份一开头 AI 写了几十万个编号，也读得完', async () => {
  const flood = Array.from({ length: 7 }, (_, k) => replies(later('2026-05-07T10:00:00', k), Array.from({ length: 21000 }, (_, i) => `abc${k}${i}`).join(' ')));
  const r = await run({ ...talk('Codex', 'a', [...rounds('Codex', D6, 6), asks('2026-05-06T11:00:00', '帮我生成一个随机密码')]), [X('a2')]: [meta('2026-05-07T09:59:00', 'a'), ...flood, ...rounds('Codex', '2026-05-07T11:00:00', 6, {}, '菜单')] }); assert.equal(r.total, 13); assert.equal(r.cand.sessions.length, 1);
});
