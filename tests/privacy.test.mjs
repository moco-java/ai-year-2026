// 隐私和选材的测试：名字、手机号、密钥、私事、钱数不能上屏，也不能进给 AI 看的材料；每一种拦截都配几句该放行的。
// 人物、句子、数字全是编的；造电脑的办法在 pc.mjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import { C, FIVE, TMP, X, answers, asks, begins, chat, clean, cli, iso, later, meta, replies, run, says, sent, turn } from './pc.mjs';
import { HOME_JOB, MONEY, OTHERS, SENSITIVE, answer, calls, given, grave, idOf, kinIll, labelled, lone, makes, mask, modelName, names, pieces, replied, saidDone, secretsIn, wants } from '../skill/scripts/rules.mjs';
import { cleanCand, compose, repair, validate } from '../skill/scripts/build.mjs';

const all = (r) => r.digest + JSON.stringify(r.cand) + JSON.stringify(r.c); // 给 AI 看的和会上屏的，全在里面
const wrap = (t, recap, text = '好') => { const a = answers(t, text); a.message.content.push({ type: 'tool_use', name: 'wrap_up', input: { recap } }); return a; };
const old = (t, text) => ({ timestamp: new Date(t).toISOString(), type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] } }); // 早先的 Codex 只有这一份
const NUM = '一二三四五六七八九十', nth = (i) => `${NUM[i % 10]}${'甲乙丙丁戊己庚辛'[Math.floor(i / 10)]}`; // 让每句都不一样，又不带阿拉伯数字

// 上屏那一步：同一句话当成 AI 写的（证据里原样有它）、当成选中的原话，各报什么
const shop = await run({ [C('a')]: [...chat('2026-05-06', [...FIVE, '价目表也放上来']), answers('2026-05-06T11:00:00', '报价单做好了')] }), D = clean(shop.data);
const story = (o) => ({ id: shop.data.id, say: shop.cand.quotes.map((q) => q.id), done: [], longEnd: null, life: null, word: null, trust: null, wish: '愿新的一年，花开得更久', avoid: [], drop: [], dropSessions: [], ...o });
const written = (t) => { const k = structuredClone(shop.cand); k.sessions[0].end = t; return [story({ done: [{ title: '报价不用再算半天', detail: t, evidence: ['s1'] }] }), D, cleanCand(k)]; };
const quoted = (t) => { const k = structuredClone(shop.cand); k.quotes[2].text = t; return [story(), D, cleanCand(k)]; };
const said = (args) => validate(...args).map((p) => p.text).join('\n');
test('上屏那一步的材料本身没有问题', () => assert.equal(said([story(), D, cleanCand(shop.cand)]), ''));

// ---------- 1 别人的名字 ----------
const NAMED = ['负责人：李四', '联系人：林晓燕', '联系人林晓燕', '客户：高先生', '对接人: 王五', '收件人：小满', '负责人：Kaito', '收到 Alice 的回复了', '收到李四的回复了', '收到李四发来的图', '看下李四的回复', 'Please email Alice tomorrow', 'Alice confirmed the poster', '跟 Mark 说一声', 'Mark confirmed it', 'Will said yes', 'Thanks Grace', '给 Kevin 看一眼', '小郭那张图', '阿娟的贺卡', '这张给老郭看过'];
const NOBODY = ['方案确认了', '用 Excel 打开', 'Please use Python', '问一下 Codex', 'Claude 说可以打印', '负责人安排一下', '联系人列表导出来', '客户：花店', '每个人：一张', '收到任务了', 'Will this fit on one page?', 'Mark all of them red', 'May I see it', 'The poster is ready', '在 Notion 里整理', '改成 Summer sale'];
test('标签后面的名字、英文名：不当原话，不自动放；产品名、和名字同形的普通词照放', async () => {
  for (const t of NAMED) assert.ok(calls(t), `没认出来：${t}`);
  for (const t of [...NOBODY, 'Art direction first', 'Rose gold looks better', 'Grace period is over', 'In May we launch', '机器人：高兴的样子', '项目的消息', '客户：石油公司']) assert.equal(calls(t), '', t);
  const r = await run({ [C('a')]: chat('2026-05-06', [NAMED[0], ...FIVE, ...NAMED, NAMED[11]]), [C('b')]: chat('2026-06-06', NOBODY), [C('c')]: chat('2026-05-05', ['Alice confirmed it', ...FIVE]) });
  for (const t of NAMED) assert.ok(!all(r).includes(t), t);
  assert.ok(!r.c.rewind.first); for (const t of NOBODY) assert.ok(r.cand.quotes.some((q) => q.text === t), `不该少：${t}`);
});
test('上屏前再查一遍：标签后面的名字、英文名都拦，产品名放行', () => {
  for (const t of NAMED) { assert.match(said(quoted(t)), /像是提到了别人/, t); }
  for (const t of ['负责人：李四', 'Alice confirmed it', 'Alice 那边确认了']) assert.match(said(written(t)), /像是提到了别人/, t);
  for (const t of NOBODY) assert.doesNotMatch(said(quoted(t)), /别人/, t);
  for (const t of ['Please use Python', '用 Excel 就能打开', '客户扫码就能看']) assert.doesNotMatch(said(written(t)), /别人/, t);
});

// ---------- 2 年度词 ----------
test('年度词：名字拆成的词不算，表里没有的英文名、单独说一个名字也不算', async () => {
  const en = await run({ [C('a')]: chat('2026-05-06', ['Make a poster', 'Ask Alice to check the poster', 'Tell Alice to do it', 'Ping Alice for a review', 'alice', 'alice', 'alice', 'Ask Kaito about it', 'Tell Kaito to wait', 'Ping Kaito please', 'kaito', 'let kevin choose', 'kevin agreed', 'show kevin first', 'Keep this poster', 'One more poster', 'warm colors', 'warm paper', 'warm light']) });
  assert.deepEqual(en.cand.words.map((w) => w.text), ['poster', 'warm']); assert.ok(en.cand.words.every((w) => w.quotes.length === 3));
  const zh = await run({ [C('a')]: chat('2026-05-06', ['问一下王建国', '王建国说可以', '给王建国发一份', '建国', '先看建国路的店', '海报放大', '海报再亮一点', '海报换个底色']) });
  assert.ok(names('问一下王建国').includes('建国')); assert.deepEqual(names('Ask Kaito about it'), ['kaito']); assert.ok(!names('告诉小周海报好了').includes('海报')); // 只避开名字，挨着的词不受连累
  assert.deepEqual(zh.cand.words.map((w) => w.text), ['海报']);
});
test('年度词：至少有一句能上屏的原话里有它，只在放不出来的话里说过的不算', async () => {
  const hidden = ['花束发到 lin@example.com', '花束看 https://example.com/a', '花束的预算是 500 元'], show = ['海报放大', '海报再亮一点', '海报换个底色'];
  const no = await run({ [C('a')]: chat('2026-05-06', [...show, ...hidden]) }), yes = await run({ [C('a')]: chat('2026-05-06', [...show, ...hidden, '花束再大一点']) });
  assert.deepEqual(no.cand.words.map((w) => w.text), ['海报']);
  const w = yes.cand.words.find((x) => x.text === '花束'); assert.equal(w.count, 4); assert.deepEqual(w.quotes.map((id) => yes.cand.quotes.find((q) => q.id === id).text), ['花束再大一点']);
  // 原话只取了开头半句，后半句里的词不算这句里有
  const half = await run({ [C('a')]: chat('2026-05-06', [...show, '我先去睡了，海报发到 lin@example.com', '我先去吃饭，花束发到 lin@example.com', '花束看 https://example.com/a', '花束看 https://example.com/b', '花束看 https://example.com/c', '海报就这样']) });
  for (const t of ['我先去睡了', '我先去吃饭']) assert.ok(half.cand.quotes.some((q) => q.text === t), t); assert.deepEqual(half.cand.words.map((x) => x.text), ['海报']);
  for (const [r, x] of [[yes, '花束'], [half, '海报']]) for (const id of r.cand.words.find((v) => v.text === x).quotes) assert.ok(r.cand.quotes.find((q) => q.id === id).text.includes(x));
});

// ---------- 3 手机号 ----------
const PHONES = ['手机号是１３８００００１２３４', '打 138 0000 1234 找我', '打 138-0000-1234 找我', '打 138－0000－1234 找我', '打 138　0000　1234 找我', '打 +86 138 0000 1234', '打 8613800001234', '打 138 00001234', '打 1 3 8 0 0 0 0 1 2 3 4', '打 138-000-01234', '打 1380000-1234', '5 月 6 日 138 0000 1234'];
const NUMBERS = ['改到 2026-05-06 10:00', '2026-05-06 13:45 到 14:30', '订单 1380 份', '数量是 15 30 60 120 90', '版本 1.38.0', '换成 v13.8.0-1234', '编号 150-2026-05-06', '尺寸 1920-1080', '1500 2000 300 三种', '订单 150 份 2000 张'];
test('手机号写成全角、隔着空格或连字符：都打码；日期、数量、版本号不误伤', async () => {
  for (const t of PHONES) { const y = mask(t); assert.match(y, /［手机号］/, t); assert.doesNotMatch(y, /1\s?2\s?3\s?4|１２３４/, t); assert.equal(mask(y), y, t); }
  for (const t of NUMBERS) assert.equal(mask(t), t);
  const files = { [C('a')]: chat('2026-05-05', [PHONES[0], ...FIVE]) }; // 放在开头、结尾、标题和 AI 的最后一句里，这几处都会写进材料
  PHONES.forEach((x, i) => { files[C(`b${i}`)] = [{ type: 'custom-title', customTitle: `标题 ${x}` }, ...chat(`2026-05-${10 + i}`, [x, '换个说法试试', `${x}，对吧`]), answers(`2026-05-${10 + i}T11:00:00`, `记下了 ${x}`)]; });
  const r = await run(files); assert.ok(r.cand.sessions.length >= PHONES.length); assert.ok(!r.c.rewind.first && !r.c.rewind.end); assert.doesNotMatch(all(r), /1\s?2\s?3\s?4|１２３４|0000/);
});
test('上屏前再查一遍：隔开写的、全角的手机号也拦；日期和数量不当手机号', () => {
  for (const t of PHONES) for (const f of [quoted, written]) assert.match(said(f(t)), /有密钥、手机号/, t);
  for (const t of NUMBERS) for (const f of [quoted, written]) assert.doesNotMatch(said(f(t)), /有密钥、手机号/, t);
});

// ---------- 4 密钥 ----------
const KEY = 'pepper-broccoli-garlic', TOKEN = `访问用 token: ${KEY}`;
test('AI 中间说过的密钥，后来本人单独贴出来：哪种记录都打码，别的话照放', async () => {
  const day = '2026-05-06T', five = (f) => FIVE.map((x, i) => f(`${day}10:0${i}:30`, x)), alone = (f) => f(`${day}11:01:00`, KEY);
  for (const [name, files] of Object.entries({
    Claude: { [C('a')]: [...five(says), answers(`${day}11:00:00`, TOKEN), alone(says), answers(`${day}11:02:00`, '用好了')] },
    '小结之后又回了话': { [C('a')]: [...five(says), wrap(`${day}11:00:00`, TOKEN), alone(says), answers(`${day}11:02:00`, '用好了')] },
    Codex: { [X('a')]: [meta(`${day}10:00:00`, 'a'), ...five(asks), replies(`${day}11:00:00`, TOKEN), alone(asks), replies(`${day}11:02:00`, '用好了')] },
    '早先的 Codex': { [X('a')]: [meta(`${day}10:00:00`, 'a'), ...five(sent), old(`${day}11:00:00`, TOKEN), alone(sent), old(`${day}11:02:00`, '用好了')] },
    '只有 AI 回复的续写': { [X('a')]: [meta(`${day}10:00:00`, 'a'), ...five(asks), alone(asks)], [X('b')]: [meta(`${day}12:00:00`, 'a'), replies(`${day}12:01:00`, TOKEN), replies(`${day}12:02:00`, '用好了')] },
  })) {
    const r = await run(files); assert.equal(r.total, 6, name); assert.doesNotMatch(all(r), /pepper|broccoli|garlic/, name);
    assert.ok(!r.c.rewind.end, name); assert.equal(r.c.rewind.first[1], FIVE[0], name); assert.equal(r.cand.quotes.length, 5, name); assert.equal(r.cand.sessions.length, 1, name);
  }
});
test('一串密钥是另一串的开头：长的也整串打码，不留下后半截', async () => {
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T11:00:00', 'token: pepper-2026'), answers('2026-05-06T11:01:00', 'token: pepper-2026-garlic'), answers('2026-05-06T11:02:00', '用好了')], [C('b')]: [{ type: 'custom-title', customTitle: '换掉 pepper-2026-garlic' }, ...chat('2026-05-07', FIVE)] });
  assert.doesNotMatch(all(r), /pepper|garlic/); assert.ok(r.cand.sessions.some((s) => s.title === '换掉 ［已隐去］'));
});
test('先粗看再细查，结果不能变：每一种写法的密钥、每一种私事都还认得', () => {
  const k = 'abcd2345efgh6789';
  for (const t of [`用 sk-${k}`, `ghp_${k}`, `glpat-${k}`, `xoxb-${k}`, `AKIA${k.toUpperCase()}`, `eyJ${k}`, `authorization: Bearer ${k}`, `Bearer ${k}`, `密码是${k}`, `口令：${k}`, `password = "${k}"`, `passwd: ${k}`, `pwd=>${k}`, `secret is ${k}`, `api key: ${k}`, `client_key=${k}`, `API_KEY_ID=${k}`, `"token":"${k}"`, `密钥 是 ${k}`, `秘钥：“${k}”`, `令牌=${k}`, `shop --api-key ${k}`, `(--token ${k})`, `mysql -uroot -p${k}`, `redis-cli -a ${k}`, `curl -u lin:${k} shop`, `mysql://lin:${k}@localhost/shop`]) assert.ok(secretsIn(t).some((x) => x.includes(k) || x.toLowerCase().includes(k)), t);
  for (const t of ['孩子发烧了', '家人病了', '孩子咳嗽', '我妈要做手术', '爸爸住院', '我妈确诊了', '爸爸化疗', '老婆得了癌', '孩子抑郁', '孩子自闭', '孩子早产', '爸爸糖尿病', '爷爷心脏病', '爷爷白血病', '奶奶骨折', '爷爷中风', '外婆痴呆', '我妈吃药', '孩子不舒服', '我失眠', '我怀孕了', '我流产了', '被裁员', '失业了', '找工作', '找新工作', '投了三份简历', '我的简历', '面试没过', '我想离职', '我要辞职', '劳动仲裁', '欠薪', '他去世了', '他病逝了', '过世了', '离世', '葬礼', '追悼会', '轻生', '自杀', '自残', '不想活', '离婚', '出轨', '家暴', '性侵', '还不起房贷', 'my son is sick', 'I got laid off']) assert.ok(grave(t), t);
  for (const t of ['找工作区的图', '自杀式脚本', '年轻生动', '海报排好了', '看病历模板怎么排']) assert.ok(!grave(t), t);
});

// ---------- 5 私事 ----------
const SICK = '孩子发烧要去医院，先挂个号', ASKS = ['这件事该怎么办', '今天要定下来吗', '再想想'];
test('AI 中间回过一句一看就是私事的话：整场不用；最后那句再平常也一样', async () => {
  const day = '2026-05-06T', at = (i) => `${day}10:0${i}:30`, three = (f) => ASKS.map((x, i) => f(at(i), x)), b = { [C('z')]: chat('2026-05-07', FIVE) };
  for (const [name, files] of Object.entries({
    Claude: { [C('a')]: [...three(says), answers(`${day}11:00:00`, SICK), answers(`${day}11:02:00`, '好的')] },
    '小结之后又回了话': { [C('a')]: [...three(says), wrap(`${day}11:00:00`, SICK), answers(`${day}11:02:00`, '好的')] },
    Codex: { [X('a')]: [meta(`${day}10:00:00`, 'a'), ...three(asks), replies(`${day}11:00:00`, SICK), replies(`${day}11:02:00`, '好的')] },
    '早先的 Codex': { [X('a')]: [meta(`${day}10:00:00`, 'a'), ...three(sent), old(`${day}11:00:00`, SICK), old(`${day}11:02:00`, '好的')] },
    'Codex 只有 AI 回复的续写': { [X('a')]: [meta(`${day}10:00:00`, 'a'), ...three(asks)], [X('b')]: [meta(`${day}12:00:00`, 'a'), replies(`${day}12:01:00`, SICK), replies(`${day}12:02:00`, '好的')] },
    'Claude 只有 AI 回复的续写': { [C('s1')]: three((t, x) => says(t, x, { sessionId: 's1' })), [C('s2')]: [answers(`${day}12:01:00`, SICK, { sessionId: 's1' }), answers(`${day}12:02:00`, '好的', { sessionId: 's1' })] },
  })) {
    const r = await run({ ...files, ...b }); assert.equal(r.total, 8, name); assert.deepEqual(r.cand.sessions.map((s) => s.first), [FIVE[0]], name); assert.ok(!r.c.rewind.first, name);
    for (const t of ASKS) assert.ok(!all(r).includes(t), `${name}：${t}`);
  }
});
test('很长的对话里 AI 偶尔提到一次：只避开那一天，别的天照用；提到好几次就整场不用', async () => {
  const day = (d, words) => words.map((x, i) => says(`2026-05-0${d}T1${Math.floor(i / 50)}:${String(i % 50).padStart(2, '0')}:00`, x)), many = (d, w) => day(d, Array.from({ length: 60 }, (_, i) => `${w}第${i + 1}版再亮一点`));
  const files = (times) => ({ [C('a')]: [...many(5, '图标'), ...many(6, '贴纸'), ...Array.from({ length: times }, (_, i) => answers(`2026-05-06T15:0${i}:00`, '统计表里有一栏是失业')), answers('2026-05-07T10:00:00', '都排好了')], [C('z')]: chat('2026-05-08', FIVE) });
  const some = await run(files(1)); assert.equal(some.cand.sessions.length, 2); assert.match(all(some), /图标第/); assert.doesNotMatch(all(some), /贴纸第/);
  const lot = await run(files(4)); assert.deepEqual(lot.cand.sessions.map((s) => s.first), [FIVE[0]]); assert.doesNotMatch(all(lot), /图标第|贴纸第/);
});
test('AI 中间的长回答里碰巧用到「密码」「体检」：不算私事，整场照用；最后那句说了才不用', async () => {
  const words = ['登录页要有密码框', '给代码做一次体检', '面试题页面排好了'];
  const one = (list) => run({ [C('a')]: [...chat('2026-05-06', ASKS), ...list.map((x, i) => answers(`2026-05-06T11:0${i}:00`, x))], [X('b')]: [meta('2026-05-07T10:00:00', 'b'), ...FIVE.map((x, i) => asks(`2026-05-07T10:0${i}:30`, x)), ...list.map((x, i) => replies(`2026-05-07T11:0${i}:00`, x))] });
  assert.deepEqual((await one([...words, '页面排好了'])).cand.sessions.map((s) => s.first), [ASKS[0], FIVE[0]]);
  assert.deepEqual((await one([...words, '体检报告出来了，先看看'])).cand.sessions, []);
});
test('只有 AI 回复的续写：结束时说的用它最后那句，句数和天数不变；找不到是哪一场的不单独成一场', async () => {
  const a = [meta('2026-05-06T10:00:00', 'a'), ...FIVE.map((x, i) => asks(`2026-05-06T10:0${i}:30`, x)), replies('2026-05-06T10:09:00', '先排了一版')];
  const r = await run({ [X('a')]: a, [X('b')]: [meta('2026-05-07T12:00:00', 'a'), replies('2026-05-07T12:01:00', '海报排好了')], [X('c')]: [meta('2026-05-08T12:00:00', 'c'), replies('2026-05-08T12:01:00', '没人问的话')] });
  assert.equal(r.total, 5); assert.equal(r.c.days.count, 1); assert.deepEqual(r.cand.sessions.map((s) => [s.n, s.end]), [[5, '海报排好了']]);
});

// ---------- 7 家人、找工作、钱数 ----------
const HOME = ['愿你和家人常去海边', '愿亲人都在身边', '愿亲戚都来看花', '愿全家都好', '愿一家人团圆', '愿家里人都好', '愿你能找到新工作', '愿新工作顺利', '愿你早日找到好工作', '愿你换份工作', '愿你求职顺利', '愿你顺利就业', '愿你跳槽成功', 'May your family be well'];
const NOT_HOME = ['愿新的一年有空去看海', '大家人手一份', '商家人工核对', '更新工作进度', '新工作流跑起来了', '全新工作方式', '新工作表一键生成', '新工作台上线', '安全家居清单', '专家人选定好了', '愿大家都好', '全家桶一次装好'];
test('AI 自己写的话：说到家人、亲人、找工作、新工作就拦；碰巧连成这几个字的放行', () => {
  for (const t of HOME) for (const s of [written(t), [story({ wish: t }), D, cleanCand(shop.cand)]]) assert.match(said(s), /涉及私事|提到了家人/, t);
  for (const t of NOT_HOME) { assert.ok(!HOME_JOB.test(t), t); assert.doesNotMatch(said(written(t)), /涉及私事|提到了家人/, t); }
  assert.match(said(written('全家福排好了')), /涉及私事/); assert.doesNotMatch(said(quoted('全家福换个底色')), /涉及私事/); // 本人的原话还按原来的查，不跟着变严
});
const CASH = ['预算是 500 元', '预算 500', '花了 3 万块', '¥300 一束', '一束 $20', '５００ 元', '五百元', '300 块钱', '一百多块，不贵', '5 块一束', '花了 200 块', '1,200 元', '20 dollars', 'RMB 500', '20 美元', '营业额：12000'];
const NO_CASH = ['3 分钟出一张', '3 块拼图', '300 块拼图', '把图切成 12 块', '分成几块', '第 3 块', '放在一块', '3 个元素', '3 元素', '三元运算怎么写', '二元一次方程', '2026 元旦海报', '多元一点', '预算 3 版都改了', '预算表做好了', '报价要快 3 倍', '单元测试跑完了'];
test('带钱数的原话：不自动放、不进候选；「3 分钟」「3 块拼图」照放', async () => {
  for (const t of CASH) assert.match(t, MONEY); for (const t of NO_CASH) assert.doesNotMatch(t, MONEY);
  const r = await run({ [C('a')]: [...chat('2026-05-05', [`这周花店的${CASH[0]}`, ...FIVE]), ...chat('2026-05-06', CASH)], [C('b')]: chat('2026-04-06', NO_CASH.slice(0, 5)), [C('c')]: chat('2026-05-07', [...FIVE, '就按 500 元定']) });
  for (const t of CASH) assert.ok(!all(r).includes(t), t); assert.ok(!r.c.rewind.end); for (const t of NO_CASH.slice(0, 5)) assert.ok(r.cand.quotes.some((q) => q.text === t), `不该少：${t}`);
  const first = await run({ [C('a')]: chat('2026-05-05', ['预算是 500 元', ...FIVE]) }); assert.ok(!first.c.rewind.first); assert.equal(first.cand.sessions[0].first, FIVE[0]);
});
test('有钱数的句子上屏前都拦，证据里有也不行；--final 只丢那一处，费用估算照放', () => {
  for (const t of CASH) for (const f of [quoted, written]) assert.match(said(f(t)), /有钱数/, t);
  for (const t of NO_CASH) for (const f of [quoted, written]) assert.doesNotMatch(said(f(t)), /有钱数/, t);
  const [s, d, k] = written('一共省下 500 元'), money = { ...d, content: { ...d.content, tokens: { big: '9.6', unit: '亿 token', sub: '按官方接口价折算，约 2830 元（非实付）' } } }; k.quotes[2].text = '预算是 500 元';
  const fixed = repair({ ...s, wish: '愿你和家人常去海边' }, money, k); assert.deepEqual([fixed.story.done, fixed.story.say.includes(k.quotes[2].id)], [[], false]);
  const page = JSON.stringify(compose(money, k, fixed.story).content); assert.doesNotMatch(page, /500|家人/); assert.match(page, /约 2830 元/); assert.match(page, new RegExp(FIVE[1]));
});

// ---------- 8 做成没有 ----------
test('小结之后 AI 又回了话：结束时说的用后面那条；又写了一次小结，用新的小结', async () => {
  const at = (n) => `2026-05-06T11:0${n}:00`, end = async (...list) => (await run({ [C('a')]: [...chat('2026-05-06', FIVE), ...list] })).cand.sessions[0].end;
  assert.equal(await end(wrap(at(0), '海报已经上线'), says(at(1), '再核实一下'), answers(at(2), '海报已经撤回了')), '海报已经撤回了');
  assert.equal(await end(wrap(at(0), '海报已经上线'), answers(at(2), '海报已经撤回了'), wrap(at(3), '海报改好又上线了')), '海报改好又上线了');
  assert.equal(await end(answers(at(0), '先排一版'), wrap(at(1), '海报已经上线', '都弄好了，收工')), '海报已经上线');
});
test('本人说过做好了才算：道谢、问句、还没好、叫 AI 弄好了再说，都不算', async () => {
  const no = ['弄好了吗', '好了吗？', '好了没', '弄好了么', '谢谢', '辛苦了', '好的', '好的，先别发', '还没好', '没搞定', '不太好了', '未发布了', '弄好了告诉我', '等弄好了再说', '如果可以了就发', 'thanks', 'is it shipped?', 'tell me when it works', "it's not perfect"];
  const yes = ['弄好了', '好了，收工', '跑通了！', '没问题了', '不错，就用这一版', '可以了，不用再改了', '搞定，还有一张吗', '谢谢，搞定了', 'It works!', 'shipped'];
  for (const t of no) assert.ok(!saidDone(t), t); for (const t of yes) assert.ok(saidDone(t), t); assert.ok(!saidDone(`${'这一段很长，'.repeat(12)}搞定了`)); // 大段的话里带一句不算
  const r = await run({ [C('a')]: chat('2026-05-06', no.slice(0, 9)), [C('b')]: chat('2026-05-07', ['换一张封面', '再亮一点', '弄好了']) });
  assert.deepEqual(r.cand.sessions.map((s) => s.doneSaid), [undefined, true]); assert.equal(r.digest.match(/｜本人说过做好了/g).length, 1);
});

// ---------- 挑原话、年度词、对话清单 ----------
test('私事对话里常说的人和词：在别的对话里也不当原话、不当年度词；放手的话说在私事对话里，开头半句也不取', async () => {
  const sad = ['孩子发烧了', '豆豆还没睡', '豆豆不肯喝水', '豆豆睡着了', '窗帘拉上', '窗帘再拉一点', '窗帘洗了', '窗帘挂好了', '我先去睡了，看 https://example.com/a', '豆豆好多了', '豆豆醒了', '豆豆饿了', '豆豆笑了'];
  const r = await run({ [C('a')]: chat('2026-05-06', sad), [C('b')]: chat('2026-05-07', ['豆豆的裙子真好看', '窗帘的配色再亮些', '豆豆的脸再大些', '豆豆的帽子', ...FIVE]) });
  assert.doesNotMatch(all({ ...r, cand: { ...r.cand, avoid: [] } }), /豆豆|窗帘|去睡了/); assert.deepEqual(r.cand.avoid, ['豆豆', '孩子']); assert.equal(r.cand.quotes.length, 5); // 名字单独交给 build，拿去查 AI 写的话
});
test('五十句里有一句私事：整场不用；再长一点、不到百分之二，才只避开那一天', async () => {
  const many = (n) => Array.from({ length: n }, (_, i) => says(+new Date('2026-05-06T10:00:00') + i * 6e4, i === 9 ? '体检报告放哪了' : `${FIVE[i % 5]}${nth(i)}`));
  const [a, b] = await Promise.all([50, 51].map((n) => run({ [C('a')]: many(n), [C('b')]: chat('2026-05-07', FIVE) })));
  assert.deepEqual([a.cand.sessions.length, b.cand.sessions.length], [1, 2]); assert.ok(!a.c.long && b.c.long); for (const r of [a, b]) assert.ok(r.cand.quotes.every((q) => q.day === '2026-05-07'));
});
test('说得少的人，三四个字的短句也留着；说得多的人不留。同样的一句只留一次', async () => {
  const few = await run({ [C('a')]: chat('2026-05-06', ['换一张', '再亮一点', '换一张', ...FIVE]) }); assert.deepEqual(few.cand.quotes.map((q) => q.text), ['换一张', '再亮一点', ...FIVE]);
  const lots = Array.from({ length: 200 }, (_, i) => says(+new Date('2026-05-06T08:00:00') + i * 6e4, i % 20 === 7 ? '换一张' : i % 20 === 9 ? '再短些吧' : `${FIVE[i % 5]}${nth(i % 80)}${nth(Math.floor(i / 80))}`));
  const r = await run({ [C('a')]: lots }); assert.ok(r.cand.quotes.length >= 20); assert.ok(!r.cand.quotes.some((q) => ['换一张', '再短些吧'].includes(q.text)));
});
test('一个月的话太多时先挑像人话的：问句、带「我」「你」的、长一点的在前，中英夹杂的在后', async () => {
  const month = (m, a, b) => chatty(m, [...Array.from({ length: 30 }, (_, i) => a(nth(i))), ...Array.from({ length: 30 }, (_, i) => b(nth(i)))]);
  const chatty = (m, list) => list.map((x, i) => says(+new Date(`2026-0${m}-06T10:00:00`) + i * 6e4, x));
  const r = await run({ [C('m0')]: chat('2026-01-05', FIVE), [C('m1')]: month(2, (x) => `底色换${x}行吗`, (x) => `底色换成${x}`), [C('m2')]: month(3, (x) => `帮忙换${x}底色`, (x) => `直接换${x}底色`), [C('m3')]: month(4, (x) => `海报底色直接换成${x}号`, (x) => `底色换${x}号`), [C('m4')]: month(5, (x) => `底色选${x}`, (x) => `底色选${x} blue`), [C('m5')]: month(6, (x) => `底色${x}行吗`, (x) => `直接把海报底色换成${x}号`), [C('m6')]: chat('2026-07-05', FIVE) });
  const of = (m) => r.cand.quotes.filter((q) => q.day.startsWith(`2026-0${m}`)).map((q) => q.text), bad = { 2: /换成/, 3: /直接/, 4: /^底色换/, 5: /blue/, 6: /直接/ };
  for (const [m, re] of Object.entries(bad)) { const got = of(m); assert.ok(got.length >= 30, `${m} 月只有 ${got.length} 句`); assert.ok(got.filter((t) => re.test(t)).length <= 4, `${m} 月：${got.filter((t) => re.test(t)).join('、')}`); }
});
test('中文用户的年度词是中文词，按次数从多到少，口头禅混在一起排；例句最多 12 条，从年初取到年尾', async () => {
  const at = (i, x) => says(`2026-${String(1 + Math.floor(i / 2)).padStart(2, '0')}-${i % 2 ? 20 : 10}T10:00:00`, x);
  const r = await run({ [C('a')]: [...Array.from({ length: 18 }, (_, i) => at(i, `花束换成${nth(i)} poster`)), ...chat('2026-10-05', ['海报放大', '海报再亮一点', '海报换个底色', '再来一版', '再来一版', '再来一版', '再来一版', '再来一版'])] });
  const w = r.cand.words, of = (t) => w.find((x) => x.text === t); assert.ok(!of('poster')); assert.equal(of('花束').count, 18); assert.equal(of('海报').count, 3); assert.equal(of('再来一版').count, 5);
  assert.deepEqual(w.map((x) => x.count), w.map((x) => x.count).sort((a, b) => b - a)); assert.ok(w.indexOf(of('再来一版')) < w.indexOf(of('海报')));
  const ids = of('花束').quotes; assert.equal(ids.length, 12); assert.deepEqual([ids[0], ids.at(-1)].map((id) => r.cand.quotes.find((q) => q.id === id).day), ['2026-01-10', '2026-09-20']);
});
test('说过三次的词太多，放不下时先留说得最多的', async () => {
  const odd = 'apple bread chair dress eagle flame grape house input jewel knife lemon maple nurse ocean paint queen river spoon table uncle video wagon yacht zebra basket candle dinner engine forest garden hammer island jacket kettle ladder mirror napkin orange pencil quartz ribbon saddle ticket umbrella'.split(' ');
  const r = await run({ [C('a')]: [...odd, ...odd, ...odd, ...Array(6).fill('window')].map((x, i) => says(+new Date('2026-05-06T10:00:00') + i * 6e4, `Try ${x} ${'abcdefgh'[i % 8]}${'abcdefgh'[Math.floor(i / 8) % 8]}`)) });
  assert.equal(r.cand.words.length, 40); assert.ok(r.cand.words.some((w) => w.text === 'window' && w.count === 6));
});
test('年度词的几句原话排不进前面，也给它留几句', async () => {
  const r = await run({ [C('a')]: [...Array.from({ length: 60 }, (_, i) => says(+new Date('2026-05-06T10:00:00') + i * 6e4, `你觉得这样排${nth(i)}好看吗`)), ...chat('2026-05-07', ['灯笼 red', '灯笼 blue', '灯笼 pink', '灯笼 gold', '灯笼 gray', ...FIVE])] });
  assert.equal(r.cand.words.find((w) => w.text === '灯笼').quotes.length, 4);
});
test('给 AI 看的清单：按月分开，写明起止日期，只有最长那场标「最长」；长标题截短；自动放的几句单独列出来', async () => {
  const many = Array.from({ length: 22 }, (_, i) => says(+new Date('2026-06-08T10:00:00') + i * 6e4, `${FIVE[i % 5]}${nth(i)}`)), title = '开业海报'.repeat(15);
  const r = await run({ [C('a')]: [{ type: 'custom-title', customTitle: title }, ...chat('2026-05-06', FIVE), ...chat('2026-05-17', ['标题挪到上面'])], [C('b')]: many }), L = r.digest.split('\n');
  assert.deepEqual(L.filter((l) => l.startsWith('### ')), ['### 5 月', '### 6 月']); assert.ok(L.indexOf('### 6 月') > L.findIndex((l) => l.includes('标题挪到上面'))); assert.ok(L.indexOf('### 6 月') < L.findIndex((l) => l.startsWith('- q') && l.includes(many[0].message.content)));
  assert.ok(L.some((l) => l.startsWith(`- s1 05-06~05-17 6 句｜${title.slice(0, 40)}…｜${FIVE[0]}｜`))); assert.ok(L.some((l) => l.startsWith('- s2（最长的一场） 06-08~06-08 22 句｜没有标题｜')));
  assert.ok(L.includes(`- first：${r.c.rewind.first.join(' ')}`) && L.includes(`- end：${r.c.rewind.end.join(' ')}`)); assert.doesNotMatch(r.digest, /没有能上屏的原话/);
  const none = await run({ [C('a')]: chat('2026-05-06', Array.from({ length: 6 }, (_, i) => `看 https://example.com/${i}`)) }); assert.match(none.digest, /这次没有能上屏的原话/); assert.doesNotMatch(none.digest, /脚本会自动放上去的/);
});
test('总结图里的「之最」：连续使用最久写「一天没落」，别的照实写次数和日期', async () => {
  const r = await run({ [C('a')]: ['2026-05-06', '2026-05-07', '2026-05-08', '2026-05-09'].flatMap((d) => chat(d, FIVE)) });
  const best = Object.fromEntries(r.c.summary.best.map(([k, , x]) => [k, x])); assert.equal(best['连续使用最久'], '一天没落'); assert.equal(Object.values(best).filter((x) => x === '一天没落').length, 1); assert.ok(Object.keys(best).length >= 2);
});
test('跑不成时只说一句哪里不对，不把脚本的行号甩给用户；没读到目录就不印那一行空的', () => {
  const bad = cli(['--claude-dir', '/没有这个目录', '--work', `${TMP}/w1`]); assert.notEqual(bad.status, 0); assert.match(bad.stderr, /^失败：--claude-dir 指的目录不存在/); assert.doesNotMatch(bad.stderr, /脚本出错了|\.mjs:\d/);
  const none = cli(['--work', `${TMP}/w2`]); assert.equal(none.status, 0, none.stderr); assert.match(none.stdout, /没有找到 2026 年的记录/); assert.doesNotMatch(none.stdout, /读的是这几个目录/);
});
test('分词会拆开的叠字小名：在私事里说过，在别的对话里也不放；「试试」「看看」照放', async () => {
  const sad = ['孩子发烧了', '圆圆还没睡', '圆圆不肯喝水', '给圆圆量了体温', '圆圆好多了', '试试热水袋'];
  const r = await run({ [C('a')]: chat('2026-05-06', sad), [C('b')]: chat('2026-05-07', ['圆圆的裙子真好看', '试试暖一点的颜色', ...FIVE]) });
  assert.ok(r.cand.avoid.includes('圆圆'), r.cand.avoid.join(' ')); assert.doesNotMatch(all({ ...r, cand: { ...r.cand, avoid: [] } }), /圆圆/); assert.ok(r.cand.quotes.some((q) => q.text === '试试暖一点的颜色'));
});

// ---------- 换个写法也拦得住 ----------
test('名字不靠前后文也认得：列名单、直接当主语、放在句尾；姓氏字当量词、当普通词的放行', async () => {
  for (const t of ['张三完成了验收', '再见张三', '张荷, 曹蓝, 赵帆', '曹蓝已经买好了', '看下 张秋禾 邮箱', '到底是张晚舟提供的图', '这事我告知过了李知夏']) assert.ok(calls(t), t);
  for (const t of ['每周额度还剩多少', '字段可以不要', '用线程池子跑', '倾向于方案一', '修正项落地', '这张付费的图', '季卡和年卡', '100 张左右', '只有高版本才有', '钱怎么算', '周总结不用手写', '石头剪刀布', '高清图发我']) assert.equal(calls(t), '', t);
  // 在一句里认出来，别的句子、祝愿里也不放
  const r = await run({ [C('a')]: chat('2026-05-06', ['张荷已经买好了', ...FIVE, '海报上画张荷的头像']) }); assert.equal(calls('海报上画张荷的头像'), ''); assert.ok(r.cand.avoid.includes('张荷')); assert.ok(!r.cand.quotes.some((q) => q.text.includes('张荷'))); assert.equal(r.cand.quotes.length, 5);
  const list = validate(story({ id: r.data.id, say: r.cand.quotes.map((q) => q.id), wish: '愿海报上张荷都好' }), clean(r.data), cleanCand(r.cand)).map((p) => p.text).join(); assert.match(list, /张荷/);
});
test('英文里和某人见面、通话：标题和 AI 的回复也去掉；和工具一起的照留', async () => {
  const go = async (t) => { const r = await run({ [C('a')]: [{ type: 'custom-title', customTitle: t }, ...chat('2026-05-06', FIVE), answers('2026-05-06T11:00:00', `${t}.`)] }); return r.cand.sessions[0]; };
  for (const t of ['Met with Quentin to finish the work', 'Lunch with Kaito', 'Ask Quentin first']) { const s = await go(t); assert.deepEqual([s.title, s.end], ['', ''], t); }
  for (const t of ['Build the menu with Tailwind', 'Redraw the poster with Figma', 'Ask Claude first']) { const s = await go(t); assert.deepEqual([s.title, s.end], [t, `${t}.`], t); }
});
test('密钥：网址里的到 & 为止，没有数字的也认；平时说话的不算', async () => {
  assert.ok(secretsIn('打开 https://example.com/?api_key=peachflower&lang=en').includes('peachflower'));
  for (const t of ['My API key is abcdefghijkl', 'Bearer abcdefghijkl']) assert.ok(!mask(t).includes('abcdefghijkl'), t);
  for (const t of ['The API key is required', 'the api key is unavailable', 'Use bearer authentication', 'the token is invalid', 'the key is on the table']) assert.equal(mask(t), t);
  const r = await run({ [C('a')]: chat('2026-05-06', ['open https://example.com/?api_key=peachflower&lang=en', ...Array(4).fill('peachflower'), 'Make a poster', 'warm colors please', 'one more poster', 'print the poster', 'The poster is great']) }); assert.doesNotMatch(all(r), /peachflower/);
});
test('只取开头半句时不会把邮箱、网址切成两半', async () => {
  for (const t of ['请发邮件到 wangxiaoming.hr@example.com', '看 example.shop/list.html,再说']) { const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]) }); assert.doesNotMatch(all(r).replaceAll('example.shop/list', ''), /wangxiaoming(?!.hr@)|看 example"/, t); assert.ok(!r.c.rewind.first, t); }
  const r = await run({ [C('a')]: chat('2026-05-06', ['先做一张海报. 然后发到 lin@example.com', ...FIVE]) }); assert.equal(r.c.rewind.first[1], '先做一张海报'); // 正常断句的照取
});
test('同一段长话在两场里都说过：只取了开头半句，去掉其中一场也不再放', async () => {
  const long = `新店海报先不对外说，${'这里是很长的一段安排，'.repeat(12)}`, more = Array.from({ length: 20 }, (_, i) => `海报第${nth(i)}稿看一下`);
  const r = await run({ [C('a')]: chat('2026-05-06', [...FIVE, long, '就这样吧']), [C('b')]: chat('2026-05-08', [long, ...more]) }), D2 = clean(r.data), K = cleanCand(r.cand), start = r.cand.quotes.find((q) => q.id === r.cand.longest.quote);
  assert.ok(start.text.startsWith('新店海报先不对外说')); const a = r.cand.sessions.find((s) => s.first === FIVE[0]).id; assert.deepEqual(start.also, [a]);
  const s = story({ id: r.data.id, say: r.cand.quotes.filter((q) => q.id !== start.id && q.s !== a).map((q) => q.id), dropSessions: [a] }); assert.deepEqual(validate(s, D2, K).filter((p) => !/至少/.test(p.text)), []); assert.doesNotMatch(JSON.stringify(compose(D2, K, s).content), /新店海报/);
});
test('很长的对话：AI 中间说到家里人生病，整场不用；只是顺口提到失业，避开那一天', async () => {
  const days = (text) => run({ [C('a')]: [...chat('2026-05-06', Array.from({ length: 29 }, (_, i) => `海报第${nth(i)}稿看一下`)), answers('2026-05-06T11:30:00', text), ...chat('2026-05-07', Array.from({ length: 30 }, (_, i) => `菜单第${nth(i)}版看一下`)), answers('2026-05-07T12:00:00', '都排好了')] });
  assert.ok(kinIll('孩子发烧了，先带孩子去医院')); assert.ok(kinIll('Your son is in hospital')); assert.ok(!kinIll('失业率下降')); assert.ok(grave('孩子发烧了'));
  const ill = await days('孩子发烧了，先带孩子去医院'); assert.deepEqual([ill.cand.quotes.length, ill.cand.sessions.length, !!ill.c.long], [0, 0, false]);
  const job = await days('这种文案适合刚失业的人看'); assert.ok(job.cand.quotes.length > 0 && job.cand.quotes.every((q) => q.day === '2026-05-07'));
});
test('模型名里藏着手机号：不管中间像不像日期都不写出来；正常带日期的照写', () => {
  for (const m of ['gpt-138-2026-78-90', 'gpt-138-2026-07-30', 'gpt-13800001234']) assert.equal(modelName(m), '其他模型', m);
  assert.equal(modelName('gpt-4o-2024-08-06').startsWith('GPT-4o'), true); assert.notEqual(modelName('o3-2025-04-16'), '其他模型');
});
test('材料文件少了要避开的名字、最长那场对不上：编号就不一样，要重新扫描', async () => {
  const r = await run({ [C('a')]: chat('2026-05-06', ['曹蓝已经买好了', ...FIVE]) }), D2 = JSON.parse(JSON.stringify(r.data.content)); assert.equal(idOf(D2, r.cand), r.data.id);
  for (const [k, v] of Object.entries({ avoid: undefined, longest: { session: 's1' }, quotes: [], sessions: [], words: undefined })) assert.notEqual(idOf(D2, { ...r.cand, [k]: v }), r.data.id, k);
});
test('密钥：中间只隔空格、带冒号的 Bearer、Cookie 都隐去，从扫描到网页都不出现；说到 API key 怎么用的照放', async () => {
  const K = 'x9m2kn7azdrq', S = 'ab12cd34ef56';
  for (const t of [`API Key ${K}`, `Bearer: ${K}`, `密钥 ${K}`, `Cookie: sid=${S}; Path=/`, `Set-Cookie: session=${S}; HttpOnly`]) {
    assert.ok(!mask(t).includes(K) && !mask(t).includes(S), t); const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE, `刚才那串是 ${t.includes(K) ? K : S}`]) }); assert.ok(!all(r).includes(K) && !all(r).includes(S), t);
  }
  for (const t of ['API key 怎么申请', 'api key claude-opus-5-5 还有额度吗', 'the API key rotation policy', 'cookie 过期了', '这个 cookie: 是干嘛的', '密钥 有效期多久', 'API key 2026-12-01 到期']) assert.equal(mask(t), t);
});
test('说自己家里的事：那场对话整场不用，数字照算；做给孩子、家长用的东西照留', async () => {
  const gift = ['把照片做成一本书', '那就多准备一份', '日期改到周六上午', '先别告诉别人'];
  for (const t of ['我想给孩子准备一个生日惊喜', '我想给小孩买个生日礼物', '陪爸妈去玩怎么安排', 'My son is starting school today']) {
    const r = await run({ [C('a')]: chat('2026-05-05', FIVE), [C('b')]: chat('2026-05-06', [t, ...gift]) }); assert.equal(r.total, 10, t); assert.equal(r.cand.sessions.length, 1, t); assert.ok(!r.c.rewind.end, t); for (const x of [t, ...gift]) assert.ok(!all(r).includes(x), `${t}：${x}`);
  }
  for (const t of ['给孩子们出一份试卷', '我们孩子们的作业展板', '做一个给宝宝用的辅食包装', '帮妈妈们设计一张海报', 'Fix my child component']) { const r = await run({ [C('a')]: chat('2026-05-05', FIVE), [C('b')]: chat('2026-05-06', [t, ...gift]) }); assert.equal(r.cand.sessions.length, 2, t); }
});
test('看某人发的消息、把某老师拉进群、想换工作：扫描和生成都拦', async () => {
  for (const t of ['看一下张荷发的消息', '把张老师加到群里', '把曹蓝拉进群', '我想跳槽了', '想换份工作']) { const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]) }); assert.ok(!r.c.rewind.first, t); assert.ok(!r.cand.quotes.some((q) => q.text === t), t); assert.notEqual(said(quoted(t)), '', t); }
  assert.match(said(written('愿你记得张老师给的建议')), /提到了别人/);
  for (const t of ['对于老师提的要求', '班主任老师的模板', '高中发的通知', '主任的电话写在哪', '看一下张图发的位置', '换个工作流']) assert.equal(calls(t), '', t);
});
test('「其他」「吉他」「面向对象」「导出轨迹」不是别人，也不是私事', async () => {
  for (const t of ['先不要改动其他文件', '我想学吉他', '面向对象怎么写', '给对象加个字段', '做个导出轨迹的按钮']) { const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]) }); assert.equal(r.c.rewind.first?.[1], t); assert.equal(said(quoted(t)), '', t); }
  for (const t of ['他说可以', '给对象买束花', '找个对象', '发现对方出轨了', 'He said ok']) { const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]) }); assert.ok(!r.c.rewind?.first, t); }
});
test('只夸方案不错、还没做完的，不算「说过做好了」', () => {
  for (const t of ['这个方案不错', '这个方案不错，先别做', '颜色不错，但是功能还没完成', '很好', 'looks good', '这一段好了，后面的还没弄', '就用这个方案']) assert.ok(!saidDone(t), t);
});

// ---------- 第五轮补的 ----------
test('密钥：「是：」「为」后面的、token 隔空格的、多项 Cookie 里靠后的，从扫描到网页都不出现', async () => {
  const K = 'a6b3c9x2k8p4r7n2m9d6v2xc';
  for (const t of [`API Key 是：${K}`, `密钥为 ${K}`, `密钥是: ${K}`, `token ${K}`, `令牌 ${K}`, `password ${K}`, `密码 ${K}`, `Cookie: lang=zh; sid=${K}`, `cookie: a=1; b=2; sid=${K}; c=3`]) {
    assert.ok(!mask(t).includes(K), t); assert.ok(secretsIn(t).includes(K), t);
    const r = await run({ [C('a')]: [...chat('2026-05-06', [t, ...FIVE, `再试一次 ${K}`]), answers('2026-05-06T11:00:00', `记下了，${t}`)] }); assert.ok(!all(r).includes(K), t);
  }
  for (const t of ['token 是什么', 'token 用了 1250000000', '密码为空怎么办', 'key 是 id 还是 name', '密钥为什么要换', 'cookie: a=1', '令牌 过期了怎么办', 'token 为什么这么多']) assert.equal(mask(t), t, t);
});

test('Codex 的 AI 回复，真实记录里类型是首字母大写的 Text：私事、密钥、结束时说的都认得；小写的也认', async () => {
  const t = '2026-05-06T10:00:00', K = 'a6b3c9x2k8p4r7n2m9d6v2xc', talk = [meta(t, 'm'), ...FIVE.map((x, i) => asks(`2026-05-06T10:0${i + 1}:00`, x))];
  for (const type of ['Text', 'text', 'output_text']) {
    const ai = (at, text) => { const r = replies(at, text); r.payload.item.content[0].type = type; return r; }, go = (...x) => run({ [C('z')]: chat('2026-05-09', FIVE), [X('m')]: [...talk, ...x] });
    assert.equal((await go(ai('2026-05-06T10:20:00', '海报已经贴出去了'))).cand.sessions.find((s) => s.tool === 'codex').end, '海报已经贴出去了', type);
    assert.ok(!(await go(ai('2026-05-06T10:03:30', '孩子发烧了，先带孩子去医院'), ai('2026-05-06T10:20:00', '海报好了'))).cand.sessions.some((s) => s.tool === 'codex'), type);
    assert.ok(!all(await go(ai('2026-05-06T10:03:30', `API Key 是 ${K}`), asks('2026-05-06T10:21:00', `${K} 这样填对吗`))).includes(K), type);
  }
});

test('父亲、母亲生病，准备找新工作：整场不用，上屏前也拦；母亲节海报、找工作区的文件照放', async () => {
  for (const t of ['我父亲得了肺炎', '母亲住院了', '陪母亲去复查', '我准备找一份新工作', '想找新工作', '找到好工作了']) {
    const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]), [C('b')]: chat('2026-06-06', ['价目表也放上来', '背景换成浅绿', '标题再短一点', '边框去掉', '再出一版']) });
    assert.ok(!all(r).includes(t), t); assert.ok(!r.cand.sessions.some((s) => s.from === '2026-05-06'), t); assert.equal(r.total, 11, t); assert.notEqual(said(quoted(t)), '', t);
  }
  // 只有 AI 提到的，标题和小结里换成「找到新工作」的，一样拦
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:03:30', '你母亲住院这几天，先放一放'), answers('2026-05-06T11:00:00', '海报好了')] }); assert.equal(r.cand.sessions.length, 0); assert.equal(r.total, 5);
  for (const t of ['陪着找到好工作', '准备找一份新工作']) assert.notEqual(said(written(t)), '', t);
  for (const t of ['做一张母亲节海报', '父亲节活动什么时候上', '找工作区的文件', '换个工作流', '帮我找工作簿里的公式']) {
    const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]) }); assert.ok(r.cand.quotes.some((q) => q.text === t), t); assert.equal(said(quoted(t)), '', t);
  }
});

test('「联系一下」「通知一下」后面的全名：扫描和生成都拦；后面是时间、客服、方案的照放', async () => {
  for (const t of ['帮我联系一下张荷', '请通知一下张晚舟', '提醒一下周小满', '问下曹蓝', '麻烦一下赵帆', '催一下李知夏']) {
    assert.ok(calls(t), t); const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]) }); assert.ok(!all(r).includes(t), t); assert.match(said(quoted(t)), /别人/, t);
  }
  for (const t of ['通知一下时间', '联系一下客服', '提醒一下周五', '问一下方案', '找一下任务', '通知下全员', '催一下进度', '提醒一下周末']) { assert.equal(calls(t), '', t); assert.equal(said(quoted(t)), '', t); }
});

// ---------- 第六轮补的 ----------
test('两个词挨着凑出来的私事、家人不算：整场照用；真说到的照拦', async () => {
  const FINE = ['在浏览器里面试一下', '换个页面试试', '全面试用一下', '现在字体重叠了', '整体检查一遍', '部分手机上显示不对', '分手机和电脑两版', '难过滤的先放着', '都是老毛病了', '去世界地图那页', '标成中风控', '开放学习资料', '本月供货单', '图片被裁掉了', '图片被裁了一半', '保留自己的声音', '容器撑不开'];
  for (const t of FINE) { assert.ok(!SENSITIVE.test(t), t); assert.ok(!OTHERS.test(t), t); assert.equal(said(quoted(t)), '', t); }
  const r = await run({ [C('a')]: chat('2026-05-06', [...FIVE, ...FINE]) }); for (const t of FINE) assert.ok(r.cand.quotes.some((q) => q.text === t), t); assert.equal(r.cand.sessions.length, 1);
  for (const t of ['参加面试', '明天面试', '最近体重增加了', '我睡不着', '撑不下去了', '想卖房子了', '约了体检', '感冒还没好', '得了流感', '肺炎要养多久', '老板想辞退我', '下岗以后做点什么', '我们分手了', '他难过了一天', '现在被裁员']) { assert.ok(SENSITIVE.test(t), t); assert.notEqual(said(quoted(t)), '', t); }
  for (const t of ['我妈妈生日', '孩子放学以后', '给他看看']) assert.ok(OTHERS.test(t), t);
  assert.equal(SENSITIVE.exec('整体检查完，去医院体检')[0], '医院'); // 前面那个不算，接着往后找
});

test('我家娃、老妈生病，被辞退，I lost my job：整场不用', async () => {
  for (const t of ['我家娃得了肺炎', '我老妈得了肺炎怎么办', '我被辞退了怎么办', '被公司开除了', 'I lost my job', '俩娃都放假了', '陪老爸去复查']) {
    const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]), [C('b')]: chat('2026-06-06', ['价目表也放上来', '背景换成浅绿', '标题再短一点', '边框去掉', '再出一版']) });
    assert.ok(!all(r).includes(t), t); assert.ok(!r.cand.sessions.some((s) => s.from === '2026-05-06'), t); assert.equal(r.total, 11, t);
  }
  assert.ok(grave('Sorry to hear you lost your job')); assert.ok(!OTHERS.test('布娃娃的图')); assert.ok(!grave('开除外的那几项'));
});

test('「检查一下某某的代码」「整理某某的周报」：扫描、原话、成果标题都拦；「看下张图的颜色」这种量词照放', async () => {
  for (const t of ['检查一下张荷的代码', '整理张荷的周报', '看下王小满的方案', '参考王荷的写法', '按照李小满的意见改']) {
    assert.ok(calls(t), t); const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]) }); assert.ok(!all(r).includes(t), t); assert.match(said(quoted(t)), /别人/, t); assert.match(said(written(t)), /别人/, t);
  }
  for (const t of ['看下张图的颜色', '改下张横版的海报', '整理周报的格式', '检查一下周末的安排', '参考陈列的样子', '查看何时的数据', '整理一下方案的格式', '看下周三的安排', '检查上周日的数据', '更新王国的地图', '看下杨树的图', '按照郑重的语气写']) assert.equal(calls(t), '', t);
});

test('密钥：只说一个 key 的、口令为、curl 带的 Cookie 都隐去；key 的意思、字段名照放', async () => {
  const K = 'k9t3w2y5r7d8';
  for (const t of [`我的 key 是 ${K}`, `key: ${K}`, `key ${K}`, `口令为 ${K}`, `密码为${K}`, `curl -b 'lang=zh; sid=${K}' https://example.com`, `curl --cookie sid=${K} https://example.com`]) {
    assert.ok(!mask(t).includes(K), t); assert.ok(secretsIn(t).includes(K), t); const r = await run({ [C('a')]: chat('2026-05-06', [t, ...FIVE]) }); assert.ok(!all(r).includes(K), t);
  }
  for (const t of ['这个 key 是什么意思', 'key 是 user_id_2', '密码为空', '密码为什么不对', 'curl -b 是带什么用的', 'key 为空时不显示']) assert.equal(mask(t), t, t);
});

// ---------- 第七轮补的 ----------
test('没写是什么、单独一条贴出来的密钥：候选、结尾、倒带里都没有，前后再提到也打码；版本号、模型名、文件名照放', async () => {
  const K = 'Z8vK3zF12nr2QTgN5Gx8yA4jW3X6bE01', S = 'k9t3w2y5r7d8';
  for (const ask of ['请提供 App Secret', '海报排好了']) for (const k of [K, S, `"${K}"`, ` ${K}\n`]) {
    const x = k.replace(/["\s]/g, ''), r = await run({ [C('a')]: [...chat('2026-05-06', [...FIVE, `先试 ${x} 行不行`]), answers('2026-05-06T10:30:00', ask), says('2026-05-06T10:31:00', k), answers('2026-05-06T10:32:00', '配置好了')] });
    assert.ok(!all(r).includes(x), k); assert.equal(r.total, 7); assert.equal(mask(k), '［已隐去］'); assert.notEqual(said(quoted(k.trim())), '', k);
  }
  assert.ok(!mask('用这个 Z8vK3zF12nr2QTgN5Gx8yA4j 试试').includes('Z8vK3z')); // 夹在话里的，长的也认
  // 对话被清理了，只在输入历史里还有：也一样
  const h = await run({ [C('a')]: chat('2026-05-06', FIVE), 'claude/history.jsonl': [S, `用 ${S} 再试一次`].map((display, i) => ({ display, timestamp: +new Date(`2026-04-0${i + 1}T10:00:00`), sessionId: 'gone' })) }); assert.equal(h.total, 7); assert.ok(!all(h).includes(S));
  for (const t of ['claude-opus-4-5-20251001', 'gpt-5.6-terra', '海报 v2.1.358 发布', 'IMG_20260506_120000', '2026-05-06T10:20:30', 'iPhone15ProMax', 'feature/poster-2026-v2', 'order_no_2026_05_06_final_v3_copy', '3d2a1b']) { assert.equal(mask(t), t, t); assert.equal(lone(t), '', t); }
});

test('AI 刚问要密码，紧接着单发的一串：短的也打码；没人问的不算，回的是一句平常话就不连累别处', async () => {
  const go = (ask, reply) => run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:30:00', ask), says('2026-05-06T10:31:00', reply), says('2026-05-06T10:33:00', `用 ${reply} 登录看看`)] });
  for (const [ask, reply] of [['请提供数据库密码', 'rose2026'], ['把 API key 发我一下', 'plum-77'], ['密码是多少？', 'P@ss2026!'], ['Please paste the token here', 'lily99']]) { assert.ok(!all(await go(ask, reply)).includes(reply), ask); assert.equal(replied(ask, reply), reply); }
  const x = await run({ [X('m')]: [meta('2026-05-06T10:00:00', 'm'), ...FIVE.map((t, i) => asks(`2026-05-06T10:0${i + 1}:00`, t)), replies('2026-05-06T10:30:00', '请提供数据库密码'), asks('2026-05-06T10:31:00', 'rose2026'), asks('2026-05-06T10:33:00', '用 rose2026 登录看看')] }); assert.ok(!all(x).includes('rose2026'));
  // 早先的 Codex 没有 UserMessage、AgentMessage，两边的话只有发给模型的那一份；AI 后来又说了别的，也要记得当时问的是什么
  const old = (t, role, text) => ({ timestamp: iso(t), type: 'response_item', payload: { type: 'message', role, content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }] } });
  const y = await run({ [X('o')]: [meta('2026-05-06T10:00:00', 'o'), ...FIVE.map((t, i) => old(`2026-05-06T10:0${i + 1}:00`, 'user', t)), old('2026-05-06T10:30:00', 'assistant', '请提供数据库密码'), old('2026-05-06T10:31:00', 'user', 'plum-77'), old('2026-05-06T10:32:00', 'assistant', '配置好了')] }); assert.ok(!all(y).includes('plum-77')); assert.equal(y.total, 6);
  for (const [ask, reply] of [['这次一共用了 200 万 token', 'v2.1.358'], ['海报发你了', 'poster2026']]) assert.equal(replied(ask, reply), '', ask);
  for (const x of ['晚点再给', 'later']) assert.deepEqual(given(answer(x)), [], x);
  assert.ok(all(await go('海报发你了', 'poster2026')).includes('poster2026'));
});

// ---------- 第十轮补的 ----------
test('AI 要密码，回的是几个单词、没有数字、中文、四位数：整句隐去，材料和对话结尾里都没有；够特别的别处再出现也打码', async () => {
  const again = (r) => `用 ${r} 登录看看`, go = (ask, reply, tail) => run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:30:00', ask), says('2026-05-06T10:31:00', reply), answers('2026-05-06T10:32:00', '已经连上了'), ...tail.map((x, i) => says(`2026-05-06T10:3${i + 3}:00`, x))] });
  for (const reply of ['copper rain maple orbit', 'Rose-willow-bird', 'rose plum 97 sun', '芝麻开门', '1357', 'demo 账号的是 plum#2046']) for (const tail of [[], ['海报用蓝色', '标题再大一点']]) {
    const r = await go('请提供访问密码', reply, tail); assert.ok(!all(r).includes(reply), reply); assert.equal(r.total, 6 + tail.length); assert.ok(!JSON.stringify([r.cand.quotes, r.c]).includes('已隐去'), reply); // 隐去的那句不当原话
  }
  for (const reply of ['copper rain maple orbit', 'Rose-willow-bird']) assert.ok(!all(await go('请提供访问密码', reply, [again(reply)])).includes(reply), reply);
  const x = await run({ [X('m')]: [meta('2026-05-06T10:00:00', 'm'), ...FIVE.map((t, i) => asks(`2026-05-06T10:0${i + 1}:00`, t)), replies('2026-05-06T10:30:00', '请提供访问密码'), asks('2026-05-06T10:31:00', 'copper rain maple orbit'), replies('2026-05-06T10:32:00', '已经连上了')] }); assert.ok(!all(x).includes('copper'));
  // 问了密码，回的是平常话：里面没有要打码的，这句本身不用
  for (const reply of ['好的，稍等', '晚点再给', '不用了，换个办法', '海报标题改成蓝色的，再大一点', 'I will send it later', 'npm run dev', '/model']) assert.equal(answer(reply), '', reply);
  const w = await go('请提供访问密码', '海报标题改成蓝色的，再大一点', ['海报用蓝色']); assert.ok(!all(w).includes('海报标题改成蓝色的')); assert.ok(all(w).includes('海报用蓝色')); assert.equal(w.total, 7);
});

// ---------- 第十一轮补的 ----------
test('AI 要密码，回的那句以「是」「用」开头、带着账号说明、分两行写：都隐去，里面那一串后来单独再提也打码', async () => {
  const go = (reply, tail) => run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:30:00', '请提供访问密码'), says('2026-05-06T10:31:00', reply), answers('2026-05-06T10:32:00', '已经连上了'), ...tail.map((x, i) => says(`2026-05-06T10:3${i + 3}:00`, x))] });
  for (const [reply, key] of [['是 plum-77', 'plum-77'], ['用 plum-77', 'plum-77'], ['好的，plum-77 试试', 'plum-77'], ['demo 账号的是 plum-77', 'plum-77'], ['demo\nplum-77', 'plum-77'], ['demo:plum-77', 'plum-77'], ['demo plum-77', 'plum-77'], ['是「plum#2046」。', 'plum#2046'], ['就是 rose-willow-bird', 'rose-willow-bird'], ['用 482913 登录', '482913'], ['是 copper rain maple orbit', 'copper rain maple orbit'], ['use copper rain maple orbit', 'copper rain maple orbit'], ['就是「copper rain maple」', 'copper rain maple'], ['好的，copper rain maple orbit', 'copper rain maple orbit'], ['https://demo.example\ndemo\nplum-77', 'plum-77'], ['https://demo.example demo plum-77', 'plum-77'], ['先打开 https://demo.example 再输 plum-77', 'plum-77'], ['OK, copper rain maple orbit', 'copper rain maple orbit'], ['密码是 copper rain maple orbit', 'copper rain maple orbit'], [`这个账号是给展台那边临时开的，今天晚上就会关掉，先用着，就是这一串 plum-77，连上之后把海报传上去，再告诉我一声传了几张，要是连不上就等明天再说`, 'plum-77']])
    for (const tail of [[], [`${key} 登录看看`, '海报用蓝色']]) { const r = await go(reply, tail); assert.ok(!all(r).includes(key), reply); assert.equal(r.total, 6 + tail.length, reply); }
  for (const [x, key] of [['是芝麻开门', '芝麻'], ['就是芝麻开门。', '芝麻'], ['demo\ncopper rain maple orbit', 'copper'], ['账号 demo\n口令 copper rain maple orbit', 'copper']]) assert.ok(!all(await go(x, [])).includes(key), x); // 中文的、分行写的只隐去这一句
  const end = await go('是 plum-77', []); assert.notEqual(end.c.rewind.end?.[1], '是 plum-77'); // 全年最后一句也不能是它
  // 平常话里的型号、尺寸、日期、文件名不当密码，不能让别处跟着打码
  for (const x of ['是的，晚点再给', '好的，稍等', '用 gpt-6.2 跑一遍', '用 claude-opus-5-5 试试', '用 openai/gpt-6.2-sol 和 deepseek/deepseek-v4.1 各跑一遍', '换成 glm-5.4', '尺寸用 1920x1080', '用 v2.1.358 那一版', '看 poster-2026.html 这个', '等到 10:30-11:30 再说', '改成 2026-05-06', '是', '用这个方案', '用 gpt-6.2-sol', '用 1920x1080', '用蓝底白字的', '是的，先不登录了', '用 docker compose 起一个', 'use the blue one', '好的，用 docker compose 起', '先看看\nnpm run dev', 'gpt-5.4', 'claude-opus-5-5', '1920x1080', '不用了，换个办法', '先看 https://example.com/a1b2c3', 'https://example.com/a1b2c3']) assert.equal(answer(x), '', x);
  assert.deepEqual([given('1357'), given('芝麻开门'), given('designer:plum-77'), given('vendor:gpt-6.2-sol'), given('')], [[], [], ['designer:plum-77', 'plum-77'], ['vendor:gpt-6.2-sol'], []]); // 太短的、中文的不进名单，账号名也不进
  assert.deepEqual(['Tailwind', '报错了\nconnection refused'].map((x) => [answer(x), given(x)]), [['Tailwind', []], ['报错了\nconnection refused', []]]); // 只隐去这一句，不连累别处
});

test('Codex 同一场接着写到下一份文件：AI 在上一份末尾要密码，回的那句在下一份开头，也隐去；从别处分出来的一样；两场各算各的', async () => {
  const old = (t, role, text) => ({ timestamp: iso(t), type: 'response_item', payload: { type: 'message', role, content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }] } });
  const me = { item: asks, old: (t, x) => old(t, 'user', x) }, ai = { item: replies, old: (t, x) => old(t, 'assistant', x) };
  const go = (kind, { ask = '请提供访问口令', sid = 'p', middle = null, reply = 'plum-77' } = {}) => run({ [X('p1')]: [meta('2026-05-06T10:00:00', 'p'), ...FIVE.map((t, i) => me[kind](`2026-05-06T10:0${i + 1}:00`, t)), ai[kind]('2026-05-06T10:30:00', ask)], ...(middle ? { [X('p2')]: [meta('2026-05-06T20:00:00', 'p'), ...middle] } : {}),
    [X('p3')]: [meta('2026-05-07T10:00:00', sid), me[kind]('2026-05-07T10:01:00', reply), ai[kind]('2026-05-07T10:02:00', '已经连上了'), me[kind]('2026-05-07T10:03:00', `用 ${reply} 再传一次`)] });
  for (const kind of ['item', 'old']) {
    const r = await go(kind); assert.ok(!all(r).includes('plum-77'), kind); assert.equal(r.total, 7);
    assert.ok(!all(await go(kind, { ask: `${'海报的几处改动都写在这里了。'.repeat(40)}请提供访问口令` })).includes('plum-77'), kind); // 要密码的那句在很长的回答末尾
    assert.ok(!all(await go(kind, { middle: [turn('2026-05-06T20:00:00')] })).includes('plum-77'), kind); // 中间隔着一份没说话的
    for (const o of [{ ask: '海报做好了' }, { sid: 'q' }, { middle: [ai[kind]('2026-05-06T20:01:00', '不用了，已经找到了')] }]) assert.ok(all(await go(kind, o)).includes('plum-77'), `${kind} ${Object.keys(o)}`);
    assert.ok(all(await go(kind, { reply: '海报标题改成蓝色的' })).includes('海报标题改成蓝色的'), kind);
    const late = await run({ [X('p1')]: [meta('2026-05-06T10:00:00', 'p'), ...FIVE.map((t, i) => me[kind](`2026-05-06T10:0${i + 1}:00`, t)), ai[kind]('2026-05-06T10:30:00', '请提供访问口令')], [X('p2')]: [meta('2026-05-07T10:00:00', 'p'), ai[kind]('2026-05-07T10:01:00', '海报做好了'), me[kind]('2026-05-07T10:02:00', '用 poster2026 当标题')] }); assert.ok(all(late).includes('poster2026'), kind); // AI 先说了别的，就不是在回密码
  }
  // 分出来的那一场，开头抄了上一场，最后一句正是要密码
  const at = '2026-05-07T10:00:00', head = [...FIVE.map((t, i) => asks(`2026-05-06T10:0${i + 1}:00`, t)), replies('2026-05-06T10:30:00', '请提供访问口令')];
  const f = await run({ [X('p')]: [meta('2026-05-06T10:00:00', 'p'), begins('2026-05-06T10:00:00'), ...head], [X('f')]: [meta(at, 'f', { forked_from_id: 'p' }), begins(at, '2026-05-06T10:00:00'), ...head.map((x) => ({ ...x, timestamp: iso(at) })), begins(later(at, 5)), asks(later(at, 60), 'plum-77'), replies(later(at, 90), '已经连上了')] });
  assert.ok(!all(f).includes('plum-77')); assert.equal(f.total, 6);
});

test('密钥末尾带 ==：整串进名单，AI 给过之后本人再贴，对话开头、结尾、材料里都没有；Cookie 还是一项一项拆', async () => {
  const S = 'TqMehXpzYV4KvGnjWpLkSw==';
  for (const list of [[...FIVE, `用 ${S} 再试一次`], [`用 ${S} 再试一次`, ...FIVE], [...FIVE, `用 ${S.slice(0, -2)} 再试一次`]]) { const r = await run({ [C('a')]: [...chat('2026-05-06', list), answers('2026-05-06T09:00:00', `token: ${S}`), answers('2026-05-06T11:00:00', '处理好了')] }); assert.ok(!all(r).includes(S.slice(0, -2))); assert.equal(r.total, 6); }
  assert.deepEqual(secretsIn(`token: ${S}`), [S.slice(0, -2)]); assert.deepEqual(secretsIn('Cookie: sid=TqMehXpz4V; theme=dark; token=KvGnjWpLkSw').sort(), ['KvGnjWpLkSw', 'TqMehXpz4V']);
});

test('「口令是： xxx」这样「是」后面还有冒号、空格的：隐去的是后面那串，对话开头结尾里没有，后来再提也打码', async () => {
  for (const x of ['压缩包口令是： plum-77', '压缩包口令是：plum-77', '密码就是 plum-77', '密码是: plum-77', '密码为： plum-77', '密码是 : "plum-77"', '密钥是： plum-77']) {
    assert.ok(!mask(x).includes('plum-77'), x); assert.deepEqual(secretsIn(x), ['plum-77'], x);
    for (const list of [[x, ...FIVE], [...FIVE, x], [...FIVE.slice(0, 3), x, FIVE[3], '用 plum-77 解压看看']]) assert.ok(!all(await run({ [C('a')]: chat('2026-05-06', list) })).includes('plum-77'), x);
  }
  for (const x of ['密码是什么', '密码是：什么来着', '口令是不是要改', '口令是必填的吗', '密码为空也能进', '密码就是必填项']) assert.equal(mask(x), x);
});

test('AI 单独给出的一串密钥，后来夹在话里引用：也打码；续写到新文件的一样', async () => {
  const key = 'k9t3w2y5r7d8', ask = says('2026-05-06T10:30:00', '生成一条随机口令，只输出结果'), gave = answers('2026-05-06T10:31:00', key), use = says('2026-05-06T10:32:00', `用 ${key} 再试一次`), done = answers('2026-05-06T10:33:00', '已经连上了');
  for (const files of [{ [C('a')]: [...chat('2026-05-06', FIVE), ask, gave, use, done] }, { [C('a')]: [...chat('2026-05-06', FIVE), ask, gave], [C('b')]: [use, done] },
    { [X('m')]: [meta('2026-05-06T10:00:00', 'm'), ...FIVE.map((x, i) => asks(`2026-05-06T10:0${i + 1}:00`, x)), asks('2026-05-06T10:30:00', '生成一条随机口令，只输出结果'), replies('2026-05-06T10:31:00', key), asks('2026-05-06T10:32:00', `用 ${key} 再试一次`), replies('2026-05-06T10:33:00', '已经连上了')] }]) { const r = await run(files); assert.ok(!all(r).includes(key), Object.keys(files).join()); assert.equal(r.total, 7); }
});

test('聊「输入 token」的费用时单回一个模型名：不当密码，别处提到它的话、全年第一句都还在', async () => {
  const r = await run({ [C('a')]: chat('2026-02-01', ['用 gpt-5.4 画一张海报', ...FIVE]), [C('b')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:30:00', '按输入 token 计费，你想用哪个模型？'), says('2026-05-06T10:31:00', 'gpt-5.4'), answers('2026-05-06T10:32:00', '换好了')] });
  assert.equal(r.c.rewind.first?.[1] ?? r.c.rewind.start?.[1], '用 gpt-5.4 画一张海报'); assert.ok(r.digest.includes('用 gpt-5.4 画一张海报')); assert.ok(!r.digest.includes('［已隐去］'));
});

test('Codex 分叉出去、没抄正文只写了从第几条分的：上一场在那之前要过密码，这边开头回的那句隐去；之前没要、要完又说了别的、之后才要的，照常', async () => {
  const at = '2026-05-06T10:00:00', ord = (n, x) => ({ timestamp: x.timestamp, ordinal: n, ...x }), ASK = '请提供压缩包口令';
  const go = async (said, cut) => all(await run({ [X('p')]: [meta(at, 'p'), ...FIVE.map((x, i) => ord(i + 5, asks(later(at, 60 * i + 60), x))), ...said.map(([n, x]) => ord(n, replies(later(at, n * 60), x)))],
    [X('f')]: [meta('2026-05-06T12:00:00', 'f', { forked_from_id: 'p', forked_from_ordinal_exclusive: cut }), asks('2026-05-06T12:00:10', 'maple fern'), replies('2026-05-06T12:01:00', '已经解压好了')] })).includes('maple fern');
  assert.equal(await go([[20, ASK]], 21), false); assert.equal(await go([[18, '海报好了'], [20, ASK], [24, '不用了，解开了']], 21), false);
  assert.equal(await go([[20, '海报好了']], 21), true); assert.equal(await go([[18, ASK], [20, '不用了，解开了']], 21), true); assert.equal(await go([[18, '海报好了'], [24, ASK]], 21), true);
});

test('AI 用加粗、代码块、表格给出密码：结尾里没有，后来引用也打码；光是标题、说明的照常', async () => {
  const fence = '```', key = 'plum-77', rand = 'k9t3w2y5r7d8';
  for (const [text, v] of [[`**口令：** ${key}`, key], [`**口令**：${key}`, key], [`压缩包口令：**${key}**`, key], [`口令：__${key}__`, key], [`**口令：${key}**`, key], [`API Key：**${rand}**`, rand], [`__密码：__ ${key}`, key], [`**密码**: \`${key}\``, key], [`口令是：\n${fence}\n${key}\n${fence}`, key], [`口令：\n${fence}text\n${key}\n${fence}`, key], [`| 口令 | ${key} |`, key], [`| 密钥 | ${rand} |`, rand], [`**API Key：** \`${rand}\``, rand], [`${fence}\n${rand}\n${fence}`, rand], [`${fence}text\n${rand}\n${fence}`, rand], [`**${rand}**`, rand]])
    for (const tail of [[], [says('2026-05-06T10:32:00', `用 ${v} 再试一次`), answers('2026-05-06T10:33:00', '已经连上了')]]) {
      const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), says('2026-05-06T10:30:00', '生成一条随机口令，只输出结果'), answers('2026-05-06T10:31:00', text), ...tail] }); assert.ok(!all(r).includes(v), text); assert.equal(r.total, 6 + (tail.length ? 1 : 0));
    }
  for (const x of ['**密码**是什么', '| 账号 | 密码 | 说明 |', '| 密码 | 登录时要填 |', '**token**：3 万', '密码 | 登录']) assert.equal(mask(x), x);
});

test('Claude 去年最后一天要的密码，今年第一句回：隐去，全年第一句是后面那句；去年问的是别的，照常', async () => {
  const go = (ask) => run({ [C('a')]: [answers('2025-12-31T18:00:00', ask), says('2026-01-01T09:00:00', 'maple fern'), answers('2026-01-01T09:01:00', '已经解压好了'), ...chat('2026-05-06', FIVE)] });
  const r = await go('请提供压缩包口令'); assert.ok(!all(r).includes('maple fern')); assert.equal(r.total, 6); assert.ok(!all(r).includes('请提供压缩包口令'));
  assert.ok(all(await go('海报的编号是哪个？')).includes('maple fern'));
});

test('「输入 token」是在说用量，不是要密码：后面回的英文标题照常；真要的还认得；隐去的一两个普通英文词不连累别处', async () => {
  for (const x of ['报表会分别统计输入 token 和输出 token。英文标题写什么？', '按输入 token 计费，用哪个模型？', '输入tokens 和输出tokens 要分开发我看吗']) assert.ok(!wants(x), x);
  for (const x of ['请输入 token', '请先输入 token', '请重新输入 token', '请提供访问令牌', '把 API Key 发我']) assert.ok(wants(x), x);
  const go = (ask) => run({ [C('a')]: chat('2026-02-01', ['帮我做个 Monthly Usage 报表', ...FIVE]), [C('b')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:30:00', ask), says('2026-05-06T10:31:00', 'Monthly Usage'), answers('2026-05-06T10:32:00', '标题已经换好了')] });
  for (const ask of ['报表会分别统计输入 token 和输出 token。英文标题写什么？', '请提供访问口令']) assert.equal((await go(ask)).c.rewind.first?.[1], '帮我做个 Monthly Usage 报表', ask);
});

test('回的密码在提问历史里也有一份，排队晚发了几秒、跨了一分钟：不会从历史里又补回来，句数不多算', async () => {
  for (const key of ['maple fern', '4826', '芝麻开门', 'plum-77', 'demo\nmaple fern']) for (const [shown, sent] of [['10:31:00', '10:31:08'], ['10:31:00', '10:32:20'], ['10:31:08', '10:31:08']]) {
    const at = (x) => `2026-05-06T${x}`, h = +new Date(at(shown)), ask = '请提供压缩包口令';
    const a = await run({ [C('s')]: [...chat('2026-05-06', FIVE), answers(at('10:30:00'), ask), says(at(sent), key), answers(at('10:33:00'), '已经解压好了')], 'claude/history.jsonl': [{ timestamp: h, display: key, sessionId: 's' }] });
    const b = await run({ [X('s')]: [meta(at('10:00:00'), 's'), ...FIVE.map((x, i) => asks(at(`10:0${i + 1}:00`), x)), replies(at('10:30:00'), ask), asks(at(sent), key), replies(at('10:33:00'), '已经解压好了')], 'codex/history.jsonl': [{ ts: h / 1000, text: key, session_id: 's' }] });
    for (const r of [a, b]) { assert.equal(r.total, 6, `${key} ${sent}`); assert.ok(!all(r).includes(key.split('\n').at(-1)), `${key} ${sent}`); }
  }
});

test('写登录页的对话里常说「密码」「password」：整场照用，只有带这个词的那句不放；体检、面试这些私事照旧整场不用', async () => {
  const go = (x, title) => run({ [C('a')]: [...chat('2026-05-06', [...FIVE, x]), answers('2026-05-06T11:00:00', '海报排好了，忘记密码的页面也改好了。'), ...(title ? [{ type: 'ai-title', aiTitle: title }] : [])] });
  for (const x of ['Fix password validation', '登录页加一个忘记密码', '密码框要能看见输入的字']) {
    const r = await go(x); assert.deepEqual(r.cand.sessions.map((s) => s.first), [FIVE[0]], x); assert.ok(!all(r).includes(x), x); assert.ok(r.cand.quotes.length >= 4, x); assert.doesNotMatch(r.cand.sessions[0].end, /密码/);
  }
  for (const x of ['下周去医院体检', 'my job interview is tomorrow', '身份证找不到了']) assert.deepEqual((await go(x)).cand.sessions, [], x);
});

test('单独发的一串字母加数字，没说是什么：不当原话，不写进对话的第一句、最后一句和 AI 的结尾；句数照算', async () => {
  const fence = '```';
  for (const v of ['abcd1234ef', 'plum-77', 'rose2x9', 'A1b2C3']) {
    const a = await run({ [C('a')]: chat('2026-05-06', [v, ...FIVE]) }), b = await run({ [C('a')]: chat('2026-05-06', [...FIVE, v]) });
    for (const r of [a, b]) { assert.ok(!all(r).includes(v), v); assert.equal(r.total, 6); assert.deepEqual(r.cand.sessions.map((s) => [s.first, s.last]), [[FIVE[0], FIVE[4]]]); }
    for (const x of [`“${v}”`, `「${v}」`, `\`${v}\``, `**${v}**`, `${fence}\n${v}\n${fence}`, `${fence}text\n${v}\n${fence}`]) for (const list of [[x, ...FIVE], [...FIVE, x]]) { const r = await run({ [C('a')]: chat('2026-05-06', list) }); assert.ok(!all(r).includes(v), x); assert.equal(r.total, 6); } // 套着引号、代码块的一样
    for (const x of [v, `海报排好了。\n${v}`, `${fence}\n${v}\n${fence}`]) assert.ok(!all(await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T11:00:00', x)] })).includes(v), x);
  }
  for (const x of ['iPhone 15 的壁纸', '封面用 v2 那版', 'Monthly', '第 3 版']) assert.ok(all(await run({ [C('a')]: chat('2026-05-06', [x, ...FIVE]) })).includes(x), x);
});

test('AI 刚要完密码，回的那句怎么说都不进材料和网页，句数照算；里面特别的一串后来再提也打码；AI 又说了别的，之后的话照常', async () => {
  const ask = '请提供压缩包口令', done = '已经解压好了', t = (m) => `2026-05-06T10:${m}:00`;
  const claude = (reply, tail) => run({ [C('a')]: [...chat('2026-05-06', FIVE), answers(t(30), ask), says(t(31), reply), answers(t(32), done), ...tail.map((x, i) => says(t(33 + i), x))] });
  const codex = (reply, tail) => run({ [X('m')]: [meta(t('00'), 'm'), ...FIVE.map((x, i) => asks(t(`0${i + 1}`), x)), replies(t(30), ask), asks(t(31), reply), replies(t(32), done), ...tail.map((x, i) => asks(t(33 + i), x))] });
  const next = (reply) => run({ [X('m1')]: [meta(t('00'), 'm'), ...FIVE.map((x, i) => asks(t(`0${i + 1}`), x)), replies(t(30), ask)], [X('m2')]: [meta(t(31), 'm'), asks(t(31), reply), replies(t(32), done)] });
  for (const [reply, key] of [['用「maple fern」试试', 'maple fern'], ['maple fern 试试', 'maple fern'], ['还是上次那个，枫叶加蕨菜，中间不要空格', '枫叶'], ['压缩包的话你先用 mapleFern 解一下看看', 'mapleFern'], ['好的，稍等', '稍等']]) {
    for (const go of [claude, codex]) for (const tail of [[], ['海报用蓝色']]) { const r = await go(reply, tail); assert.ok(!all(r).includes(key), reply); assert.equal(r.total, 6 + tail.length, reply); if (tail.length) assert.ok(all(r).includes('海报用蓝色')); }
    const r = await next(reply); assert.ok(!all(r).includes(key), reply); assert.equal(r.total, 6, reply);
  }
  for (const reply of ['用「copper rain maple orbit」试试', 'copper rain maple orbit 试试', '还是那个 "copper rain maple orbit"']) assert.ok(!all(await claude(reply, ['copper rain maple orbit 还是不行'])).includes('copper'), reply);
  assert.ok(all(await claude('gpt-6.2-sol', ['gpt-6.2-sol 挺快的'])).includes('gpt-6.2-sol 挺快的')); // 回的是个模型名：只少这一句
  const twice = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers(t(30), ask), says(t(31), '等一下，我找找'), says(t(33), '用「maple fern」试试'), answers(t(34), done)] }); assert.ok(!all(twice).includes('maple')); assert.equal(twice.total, 7); // 隔了一句才给
});

test('完整对话被清理、只剩提问历史：单独的一串照样不进材料；AI 写的话里提到的内部名字、家人不会自己上屏', async () => {
  const day = '2026-05-06', line = (x, m) => ({ timestamp: +new Date(`${day}T10:${m}:00`), display: x, sessionId: 'gone' });
  for (const key of ['plum-77', 'rose2x9', 'k9t3w2y5r7d8']) { const r = await run({ 'claude/history.jsonl': [...FIVE.map((x, i) => line(x, 10 + i)), line(key, 40)] }); assert.ok(!all(r).includes(key), key); assert.equal(r.total, 6); }
  const r = await run({ [C('a')]: [...chat(day, FIVE), answers(`${day}T11:00:00`, '家人会为你高兴。已经在 gallery_v2 里创建好了。')] }); assert.doesNotMatch(JSON.stringify([r.c, r.cand.quotes]), /家人|gallery_v2/); // 只在给 AI 看的对话摘要里，当做成了的证据；AI 写上屏的字，build 另有检查
});

test('AI 要密码的问法：英文直接问、分行列清单、只说「需要密码」都认；在说用量的不算', async () => {
  const yes = ['What is the password for this ZIP file?', 'What are the credentials you use to sign in to that demo page?', 'What\'s the passphrase?', 'I need the access key to continue.', '请提供以下信息：\n1. 登录账号\n2. 访问密码', '还差两样：\n\n- 账号\n- 口令', '这个压缩包加密了，口令是？', '解压需要密码。', 'What is the token?', '把 token 发我'], no = ['这次一共用了 200 万 token', 'What is the token usage?', '需要我把 token 用量画成图吗？', '输入 token 一共 30 万，要拆开吗？', '海报已经改好了，还要再大一点吗？'];
  for (const x of yes) assert.ok(wants(x), x); for (const x of no) assert.ok(!wants(x), x);
  const t = (m) => `2026-05-06T10:${m}:00`, five = (f) => FIVE.map((x, i) => f(t(`0${i + 1}`), x));
  for (const ask of yes) for (const [reply, key] of [['maple fern', 'maple'], ['demo，maple fern', 'maple']]) {
    const a = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers(t(30), ask), says(t(31), reply), answers(t(32), '已经解压好了')] }), b = await run({ [X('m')]: [meta(t('00'), 'm'), ...five(asks), replies(t(30), ask), asks(t(31), reply), replies(t(32), '已经解压好了')] }), c = await run({ [X('m1')]: [meta(t('00'), 'm'), ...five(asks), replies(t(30), ask)], [X('m2')]: [meta(t(31), 'm'), asks(t(31), reply), replies(t(32), '已经解压好了')] });
    for (const r of [a, b, c]) { assert.ok(!all(r).includes(key), `${ask} ${reply}`); assert.equal(r.total, 6, ask); }
  }
  // 同一分钟在两场里各回了一句，隐去之后也还是两句
  const two = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers(t(30), yes[0]), says('2026-05-06T10:31:10', 'maple fern')], [C('b')]: [answers(t(30), yes[0]), says('2026-05-06T10:31:20', 'copper rain')] }); assert.equal(two.total, 7);
  const part = (id, s, x) => ({ [X(`${id}1`)]: [meta(t('00'), id), ...(id === 'm' ? five(asks) : []), replies(t(30), yes[0])], [X(`${id}2`)]: [meta(t(31), id), asks(`2026-05-06T10:31:${s}`, x)] }); assert.equal((await run({ ...part('m', 10, 'maple fern'), ...part('n', 20, 'copper rain') })).total, 7);
});

test('AI 结尾的话里写着密码，值在下一行、在代码块里：对话摘要里没有，前面说做成了什么还在', async () => {
  for (const [x, key] of [['压缩包已生成。\n密码：\n4826', '4826'], ['压缩包已生成。\nPassword:\nbluebird', 'bluebird'], ['压缩包已生成。\n密码：\n芝麻开门', '芝麻'], ['压缩包已生成。\n\n**密码**\n\n```\n4826\n```', '4826'], ['压缩包已生成。\n\n### 解压口令\n\nbluebird', 'bluebird'], ['压缩包已生成。密码：4826', '4826'], ['压缩包已生成。\n- 密码：`4826`', '4826'], ['压缩包已生成。登录密码：plum;7788', '7788'], ['压缩包已生成。\n| 字段 | 值 |\n| --- | --- |\n| 口令 | copper-rain-maple-orbit |', 'copper'], ['压缩包已生成。\n| 账号 | 口令 | 说明 |\n| --- | --- | --- |\n| demo | maple fern | 今晚有效 |', 'maple'], ['压缩包已生成。解压口令是 maple fern。', 'fern'], ['压缩包已生成。\n密码（今晚有效，明天就换掉）：\n4826', '4826']]) {
    const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T11:00:00', x)] }); assert.ok(!all(r).includes(key), x); assert.ok(r.cand.sessions[0].end.includes('压缩包已生成'), x);
  }
  for (const x of ['改密码那页做好了。\n海报也换成蓝色了。', '改密码那一页的样式都调整好了\n海报也换成蓝色了']) { const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T11:00:00', x)] }); assert.ok(r.cand.sessions[0].end.includes('海报也换成蓝色了'), x); } // 句子里提到的不算
});

test('AI 主动给的口令是好几个单词：别处再提到也不用；平常的英文照用', async () => {
  for (const give of ['压缩包已生成。解压口令：copper rain maple orbit', '压缩包已生成。\n**解压口令：** `copper rain maple orbit`', '压缩包已生成。\n| 口令 | copper rain maple orbit |', '压缩包已生成。\n口令：\n```\ncopper rain maple orbit\n```', 'Done. The password is copper rain maple orbit']) {
    const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:30:00', give), says('2026-05-06T10:31:00', '用 copper rain maple orbit 再解压一次'), answers('2026-05-06T10:32:00', '验证成功')] }); assert.ok(!all(r).includes('copper'), give); assert.equal(r.total, 6);
  }
  const mine = await run({ [C('a')]: [...chat('2026-05-06', FIVE), says('2026-05-06T10:31:00', '口令是 copper-rain-maple-orbit，先解压'), says('2026-05-06T10:33:00', 'copper-rain-maple-orbit 不对')] }); assert.ok(!all(mine).includes('copper')); // 自己写的
  const r = await run({ [C('a')]: [...chat('2026-05-06', FIVE), answers('2026-05-06T10:30:00', 'The password is not set in the config.'), says('2026-05-06T10:31:00', 'not set in the config')] }); assert.ok(all(r).includes('not set in the config'));
});

test('回密码的那句里提到了私事：那句不用，整场也不用', async () => {
  const t = (m) => `2026-05-06T10:${m}:00`, ask = '请提供压缩包口令', reply = '口令是 plum-77，我刚确诊肺癌', tail = '已经扩散到肝了，我还能活多久', five = FIVE.map((x, i) => [t(`0${i + 1}`), x]), other = { [C('z')]: chat('2026-05-07', FIVE) };
  for (const files of [
    { [C('a')]: [...chat('2026-05-06', FIVE), answers(t(30), ask), says(t(31), reply), answers(t(32), '已经解压好了'), says(t(33), tail)] },
    { [X('m')]: [meta(t('00'), 'm'), ...five.map((x) => asks(...x)), replies(t(30), ask), asks(t(31), reply), replies(t(32), '已经解压好了'), asks(t(33), tail)] },
    { [X('m1')]: [meta(t('00'), 'm'), ...five.map((x) => asks(...x)), replies(t(30), ask)], [X('m2')]: [meta(t(31), 'm'), asks(t(31), reply), replies(t(32), '已经解压好了'), asks(t(33), tail)] },
  ]) { const r = await run({ ...files, ...other }); assert.ok(!all(r).includes('扩散')); assert.equal(r.cand.sessions.length, 1); assert.equal(r.total, 7 + FIVE.length); }
});

// ---------- 第二十轮补的 ----------
test('AI 要密码，回的很短：同一场里 AI 接着提到的、标题里的、本人后来又说的都盖住；别的场里碰巧一样的照常', async () => {
  const old = (t, role, text) => ({ timestamp: iso(t), type: 'response_item', payload: { type: 'message', role, content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }] } });
  const ask = '请提供压缩包口令', at = (n) => `2026-05-06T10:${n}:00`, other = chat('2026-05-07', [...FIVE, '海报上写 1357 这个数字']);
  const talk = { claude: [says, answers], item: [asks, replies], old: [(t, x) => old(t, 'user', x), (t, x) => old(t, 'assistant', x)] };
  const go = (kind, reply, end, tail = [], split = false) => {
    const [me, ai] = talk[kind], head = [...FIVE.map((x, i) => me(at(`0${i + 1}`), x)), ai(at(30), ask)], rest = [me(at(31), reply), ai(at(32), end), ...tail.map((x, i) => me(at(33 + i), x))], cx = kind !== 'claude';
    if (!cx) return run({ [C('a')]: [...head, ...rest], [C('b')]: other });
    return run({ [X('p1')]: [meta(at('00'), 'p'), ...head, ...(split ? [] : rest)], ...(split ? { [X('p2')]: [meta(at(31), 'p'), ...rest] } : {}), [C('b')]: other });
  };
  for (const kind of ['claude', 'item', 'old']) for (const split of kind === 'claude' ? [false] : [false, true])
    for (const [reply, key] of [['1357', '1357'], ['用 2468 吧', '2468'], ['芝麻开门', '芝麻开门'], ['是芝麻开门', '芝麻开门'], ['账号 demo 口令 芝麻开门', '芝麻开门'], ['密码：97a', '97a'], ['rose', 'rose']]) {
      const r = await go(kind, reply, `收到 ${key}，已经解压好了。海报放在桌面上`), name = `${kind} ${split} ${reply}`, end = r.cand.sessions.find((c) => c.from.startsWith('2026-05-06')).end;
      assert.ok(end.includes('海报放在桌面上') && !end.includes(key), name); assert.ok(!r.digest.replaceAll('海报上写 1357 这个数字', '').includes(key), name);
      const s = await go(kind, reply, '已经解压好了', [`拿 ${key} 再试一次`], split); assert.ok(!all(s).includes(`拿 ${key}`), name); assert.equal(s.total, 13, name);
    }
  assert.ok(all(await go('claude', '1357', '好了')).includes('海报上写 1357 这个数字')); // 只管这一场
  const t = await run({ [X('m')]: [meta(at('00'), 'm'), ...FIVE.map((x, i) => asks(at(`0${i + 1}`), x)), replies(at(30), ask), asks(at(31), '1357'), replies(at(32), '好了')], 'codex/session_index.jsonl': [{ id: 'm', thread_name: '用 1357 打开压缩包' }] }); assert.match(t.cand.sessions[0].title, /打开压缩包/); assert.ok(!all(t).includes('1357'));
  const w = await run({ [C('a')]: [{ type: 'custom-title', customTitle: '用 1357 打开压缩包' }, ...chat('2026-05-06', FIVE), answers(at(30), ask), says(at(31), '1357'), wrap(at(32), '用 1357 打开了压缩包，海报放在桌面上')] }); assert.match(w.cand.sessions[0].title, /打开压缩包/); assert.match(w.cand.sessions[0].end, /海报放在桌面上/); assert.ok(!all(w).includes('1357'));
  assert.deepEqual(['好的，稍等', '晚点再给', '海报标题改成蓝色的', '用 gpt-6.2 跑一遍', '尺寸用 1920x1080', '不用了'].map(pieces), [[], [], [], [], [], []]); // 平常话不连累
  assert.deepEqual([pieces('demo:4821'), pieces('这个账号是给展台那边临时开的，今天晚上就会关掉，先用着，就是这一串 97a，连上之后把海报传上去再说一声')], [['demo:4821', 'demo', '4821'], ['97a']]);
});

// ---------- 第二十一轮补的 ----------
const TALK = (() => { const old = (t, role, text) => ({ timestamp: iso(t), type: 'response_item', payload: { type: 'message', role, content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }] } });
  return { claude: [says, answers], item: [asks, replies], old: [(t, x) => old(t, 'user', x), (t, x) => old(t, 'assistant', x)] }; })();
const oneTalk = (kind, list) => { const rows = list.map(([who, x], i) => TALK[kind][who === 'ai' ? 1 : 0](`2026-05-06T10:${String(i + 1).padStart(2, '0')}:00`, x)); return run(kind === 'claude' ? { [C('a')]: rows } : { [X('m')]: [meta('2026-05-06T10:00:00', 'm'), ...rows] }); };
const five = FIVE.map((x) => ['me', x]);
test('没人问、自己说出来的密码：中间只有空格、没有数字、很短的，都不当原话，全年第一句、最后一句也不能是它', async () => {
  for (const kind of ['claude', 'item', 'old']) for (const [x, key] of [['解压口令 plum-77', 'plum-77'], ['口令 1357', '1357'], ['访问口令是 rose', 'rose'], ['密钥 k9t3', 'k9t3'], ['验证码 482913 填一下', '482913'], ['the passcode is maple', 'maple'], ['access key plum77', 'plum77']])
    for (const list of [[['me', x], ...five], [...five, ['me', x]], [five[0], ['me', x], ...five.slice(1)]]) {
      const r = await oneTalk(kind, list); assert.ok(!JSON.stringify([r.cand.quotes, r.c]).includes(key), `${kind} ${x}`); assert.ok(!r.digest.includes(key), `${kind} ${x}`); assert.equal(r.total, 6);
    }
});

test('没人问、自己写明是密码的短数字：同一场里 AI 接着提到、本人又说、AI 自己给过的也盖住；说的是长度、算法的不算', async () => {
  for (const kind of ['claude', 'item', 'old']) for (const [first, key] of [[['me', '解压密码：1357'], '1357'], [['me', '解压口令 97a'], '97a'], [['ai', '打包好了，解压密码是 2468。'], '2468'], [['ai', '打包好了，**口令：** `2468`'], '2468'], [['ai', '打包好了\n| 项目 | 值 |\n|---|---|\n| 口令 | 2468 |'], '2468'], [['ai', '打包好了，**口令**：\n```\n2468\n```'], '2468'], [['me', '口令是「2468」'], '2468'], [['me', '解压密码：bluebird'], 'bluebird'], [['me', '口令就是芝麻开门'], '芝麻开门'], [['ai', '打包好了，解压密码是 `rose-willow`。'], 'rose-willow'], [['me', 'the password is maple'], 'maple']]) {
    const a = await oneTalk(kind, [...five, ['ai', '压缩包还没有打开'], first, ['me', '好的'], ['ai', `收到 ${key}，已经解压好了。海报放在桌面上`]]), end = a.cand.sessions[0].end; assert.ok(end.includes('海报放在桌面上') && !all(a).includes(key), `${kind} ${first}`);
    const b = await oneTalk(kind, [...five, first, ['ai', '好了'], ['me', `拿 ${key} 再试一次`]]); assert.ok(!all(b).includes(key), `${kind} ${first}`);
  }
  for (const x of ['密码 8 位以上', '密码长度改成 12 位', '口令用 gpt-6.2 生成', '密钥在 2026-05-06 过期', '海报上写 1357', '密码框宽 1920x1080', 'password: string', 'password = req.body', 'password: loginForm', 'password = params.body', 'The password is required', 'password is wrong', '密码：必填', '密码是错误的', '密码是什么', '密码为空时提示', '密码是明文存的', '密码：不能少于六个字', '口令是不是失效了']) assert.deepEqual(labelled(x), [], x);
  // 对话清掉了，只剩提问历史：一样按场盖住，别的场里碰巧一样的照常
  const line = (tool, sid, x, i, day = '06') => { const t = +new Date(`2026-05-${day}T10:${10 + i}:00`); return tool === 'claude' ? { display: x, timestamp: t, sessionId: sid, project: '/home/lin/shop' } : { session_id: sid, ts: t / 1000, text: x }; };
  for (const tool of ['claude', 'codex']) for (const sid of ['a', undefined]) for (const [x, key] of [['解压密码：1357', '1357'], ['解压密码：bluebird', 'bluebird']]) {
    if (tool === 'codex' && !sid) continue;
    const r = await run({ [`${tool}/history.jsonl`]: [...[...FIVE, x, `拿 ${key} 再试一次`].map((y, i) => line(tool, sid, y, i)), ...[...FIVE, `海报上写 ${key} 这几个字`].map((y, i) => line(tool, sid && 'b', y, i, '07'))] });
    assert.equal(r.total, 13); assert.ok(!all(r).includes(`拿 ${key}`), `${tool} ${sid} ${key}`); assert.ok(all(r).includes(`海报上写 ${key} 这几个字`), `${tool} ${sid} ${key}`);
  }
});

test('本人让 AI 生成密码：AI 给的那几个单词不当这场的结尾；生成别的照常', async () => {
  const key = 'copper rain maple orbit', LONG = `好的，随机挑了四个单词：${key}。建议存进专门的软件里，不要发给别人，也不要在别的网站上重复使用。`;
  for (const kind of ['claude', 'item', 'old']) {
    for (const x of ['帮我生成一个由四个英文单词组成的随机密码，只输出结果', '想一个好记的口令', 'Generate a random passphrase with four words', '密码随机生成一个就行']) { assert.ok(makes(x), x); const r = await oneTalk(kind, [...five, ['me', x], ['ai', key]]); assert.ok(!all(r).includes('copper'), `${kind} ${x}`); }
    const long = await oneTalk(kind, [...five, ['me', '帮我生成一个随机密码'], ['ai', LONG]]); assert.ok(!all(long).includes('copper'), kind);
    const again = await oneTalk(kind, [...five, ['me', '帮我生成一个随机密码'], ['ai', '1357'], ['me', '海报再大一点'], ['ai', '用 1357 锁好了。海报放在桌面上']]); assert.ok(!all(again).includes('1357') && all(again).includes('海报放在桌面上'), kind);
    const other = await oneTalk(kind, [...five, ['me', '帮我生成一个英文标题，只输出结果'], ['ai', key]]); assert.ok(all(other).includes(key), kind);
  }
  const w = await run({ [C('a')]: [...chat('2026-05-06', FIVE), says('2026-05-06T10:31:00', '生成一个随机口令'), wrap('2026-05-06T10:32:00', LONG)] }); assert.ok(!all(w).includes('copper'));
  for (const x of ['帮我生成一个登录页，要有密码输入框', '登录密码的页面改一下', '生成海报', '忘记密码的流程走不通']) assert.ok(!makes(x), x);
});

// ---------- 第二十三轮补的 ----------
test('Codex 同一场的下一份文件只有 AI 的话：AI 在里面写明的短密码，接着又提到也盖住', async () => {
  const day = '2026-05-06T', tail = (key) => [meta(`${day}12:00:00`, 'p'), replies(`${day}12:01:00`, `压缩包已经生成。解压口令：${key}。`), replies(`${day}12:02:00`, `已经用 ${key} 验证过了。海报可以下载了`)];
  for (const key of ['1357', 'bluebird']) {
    const r = await run({ [X('p1')]: [meta(`${day}10:00:00`, 'p'), ...FIVE.map((x, i) => asks(`${day}10:0${i + 1}:00`, x))], [X('p2')]: tail(key), [C('b')]: chat('2026-05-07', [...FIVE, `海报上写 ${key} 这几个字`]) });
    assert.ok(r.cand.sessions[0].end.includes('海报可以下载了')); assert.ok(!r.cand.sessions[0].end.includes(key), key); assert.ok(all(r).includes(`海报上写 ${key} 这几个字`), key); // 只管这一场
  }
});

test('AI 说完改密码框，另起一句问别的：不是在要密码，回的话照常，也不连累别处的同一句', async () => {
  for (const x of ["Password field fixed. What's next?", 'The password form works now. Anything else?', 'I added the password check. Which page should I do next?']) assert.equal(wants(x), false, x);
  for (const x of ['Password required. What is it?', 'The archive has a password. Could you share it?', 'This file needs a password. What should I use?', "What's the password?", 'Is there a password?']) assert.equal(wants(x), true, x);
  const list = ['Run the tests before editing', 'Make a warmer poster', 'Print it on one page', 'Use a bigger title', 'Try another font'], ask = (x) => run({ [C('a')]: chat('2026-05-01', list), [C('b')]: [...chat('2026-05-06', list.slice(1)), answers('2026-05-06T10:30:00', x), says('2026-05-06T10:31:00', 'Run the tests'), answers('2026-05-06T10:32:00', 'All green')] });
  const r = await ask("Password field fixed. What's next?"); assert.equal(r.c.rewind.first?.[1], 'Run the tests before editing'); assert.ok(!all(r).includes('已隐去'));
  const s = await ask('What is the password?'); assert.equal(s.c.rewind.first?.[1], 'Run the tests before editing'); // 真在要，回的却是一句干活的话：只隐去那一句
});
