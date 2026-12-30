// 说明和代码要对得上：SKILL.md 写错一个字段名、一个上限，AI 就会照着写错。README、安装脚本、页面文件也一起核。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validate } from '../skill/scripts/build.mjs';
import { BANNED } from '../skill/scripts/rules.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const SKILL = read('skill', 'SKILL.md'), README = read('README.md'), BUILD = read('skill', 'scripts', 'build.mjs'), RUN = read('skill', 'scripts', 'run.mjs'), ASSETS = path.join(ROOT, 'skill', 'assets');
const row = (k) => SKILL.split('\n').find((l) => l.startsWith(`| \`${k}\` |`)) || assert.fail(`字段表里没有 ${k}`);
const LIMIT = Object.fromEntries([.../const LIMIT = \{([^}]+)\}/.exec(BUILD)[1].matchAll(/(\w+): (\d+)/g)].map((m) => [m[1], +m[2]]));
const example = JSON.parse(/```json\n([\s\S]+?)```/.exec(SKILL)[1]);

test('开头那一段：名字带引号，说明不超长，写了两种唤起方式', () => {
  const [, head] = /^---\n([\s\S]+?)\n---\n/.exec(SKILL), desc = /^description: (.+)$/m.exec(head)[1];
  assert.match(head, /^name: "2026"$/m); assert.ok(desc.length <= 1024 && !/[<>]/.test(desc)); for (const w of ['/2026', '$2026', '不用它']) assert.ok(desc.includes(w), w);
  assert.ok(SKILL.split('\n').length < 500);
});

// 说明里的命令：Mac、Windows、Linux 三种开头，后面的参数是同一套
const cmdsOf = (t) => ({
  mac: [...t.matchAll(/^bash "?(\S.*?)\/scripts\/run\.sh"? (.+)$/gm)].map((m) => m[2]),
  win: [...t.matchAll(/^powershell -NoProfile -ExecutionPolicy Bypass -File "([^"]+)\\scripts\\run\.ps1" (.+)$/gm)].map((m) => m[2]),
  linux: [...t.matchAll(/`node "[^"]+\/scripts\/run\.mjs" ([^`]+)`/g)].map((m) => m[1]),
});

test('文档里的每一条命令，入口都认得：子命令、参数一个不错', () => {
  const allow = Object.fromEntries([.../(scan|build): \[([^\]]+)\]/g[Symbol.matchAll](/const ALLOW = .+/.exec(RUN)[0])].map((m) => [m[1], m[2].match(/[\w-]+/g)])), said = cmdsOf(`${SKILL}\n${README}`), cmds = Object.values(said).flat();
  assert.ok(said.mac.length >= 6 && said.linux.length >= 1, `Mac ${said.mac.length} 条，Linux ${said.linux.length} 条`);
  for (const c of cmds) { const [cmd, ...rest] = c.split(' '); assert.ok(allow[cmd], c); for (const [, k] of rest.join(' ').matchAll(/--([a-z-]+)/g)) assert.ok(allow[cmd].includes(k), `${c} 里的 --${k}`); }
  for (const [, k] of SKILL.matchAll(/`--([a-z-]+)`/g)) assert.ok(allow.scan.includes(k) || allow.build.includes(k), `--${k}`);
  for (const k of [...allow.scan, ...allow.build]) assert.ok(RUN.slice(0, RUN.indexOf('import fs')).includes(`--${k}`), `run.mjs 开头没写 --${k}`);
});

test('命令写法：Mac 和 Windows 一条对一条，说到的脚本都在，没有漏改的写法', () => {
  for (const [n, t] of Object.entries({ SKILL, README })) {
    const { mac, win } = cmdsOf(t); assert.ok(mac.length >= 2, n); assert.deepEqual(win, mac, `${n}：Mac 和 Windows 的命令对不上`);
    // 换行开头写着 bash / powershell / node 的，除了安装和测试，都要被上面认出来；写歪一点就会漏过去
    const loose = t.split('\n').filter((l) => /^\s*(bash|powershell|node)\b.*\brun\.(sh|ps1|mjs)/.test(l)); assert.equal(loose.length, mac.length + win.length, `${n}：有一条命令写法不对\n${loose.join('\n')}`);
    for (const [, f] of t.matchAll(/[\\/]scripts[\\/](\w+\.\w+)/g)) assert.ok(fs.existsSync(path.join(ROOT, 'skill', 'scripts', f)), `${n} 里说的 ${f} 不在`);
  }
});

test('退出码：说明里写的和入口写的是同一套', () => {
  const said = Object.fromEntries([.../退出码：(.+)/.exec(RUN)[1].matchAll(/(\d) ([^；]+)/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(said).sort(), ['0', '1', '2', '4']); assert.match(said[4], /story\.json/); assert.match(SKILL, /`story\.json` 要改\*\*（退出码 4）/); assert.match(SKILL, /别的失败\*\*（退出码 1 或 2）/);
  const run = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'skill', 'scripts', 'run.mjs'), ...a], { encoding: 'utf8' }); assert.equal(run('没有这个').status, 2); assert.equal(run('build', '--没有').status, 2);
});

test('例子就是十一个字段，一个不多一个不少，和校验的一样；每个字段都有说明', () => {
  const data = { id: 'x', year: 2026, content: { from: '2026-01-01', to: '2026-12-01', tools: ['Claude'], days: { daily: [] } } }, cand = { id: 'x', quotes: [], sessions: [], words: [], longest: { session: null, quote: null }, avoid: [] }, ok = { ...example, id: 'x' };
  const names = Object.keys(example); assert.equal(names.length, 11); assert.match(SKILL, /### 再填这十一个字段/);
  const lines = (s) => validate(s, data, cand).map((x) => x.text);
  assert.ok(!lines(ok).some((l) => /没有这个字段|少了这个字段/.test(l)), '例子里有校验不认识的字段');
  for (const k of names) { const { [k]: _, ...rest } = ok; assert.ok(lines(rest).some((l) => l.startsWith(`${k}：少了这个字段`)), `少了 ${k}，校验没说`); if (k !== 'id') row(k); }
  assert.ok(lines({ ...ok, drops: [] }).some((l) => l.includes('drops')));
});

test('字数、条数的上限：表里写的和校验用的一样', () => {
  const max = (t) => [...t.matchAll(/≤(\d+) 字/g)].map((m) => +m[1]);
  assert.deepEqual(max(row('longEnd')), [LIMIT.longEnd]); assert.deepEqual(max(row('life')), [LIMIT.life]); assert.deepEqual(max(row('word')), [LIMIT.word]); assert.deepEqual(max(row('trust')), [LIMIT.trust]); assert.deepEqual(max(row('wish')), [LIMIT.wish]);
  assert.match(SKILL, new RegExp(`\`title\` 不超过 ${LIMIT.title} 个字，\`detail\` 不超过 ${LIMIT.detail} 个字`));
  const [, lo, hi] = /(\d+)～(\d+) 条/.exec(row('say')); for (const n of [lo, hi]) assert.match(BUILD, new RegExp(`\\b${n}\\b`)); assert.match(row('say'), /12～75/); assert.match(row('done'), /1～3 件/); assert.match(row('word'), /0～3 条/); assert.match(row('trust'), /至少隔 30 天/);
});

test('举的例子自己也守规矩：好的过得了，坏的拦得住', () => {
  const good = [...SKILL.matchAll(/^\| 好 \| (.+?) \|/gm)].flatMap((m) => m[1].match(/「([^」]+)」/g)), bad = [...SKILL.matchAll(/^\| 坏 \| (.+?) \|/gm)].map((m) => m[1]);
  assert.ok(good.length >= 5 && bad.length >= 5); for (const g of good) assert.ok(!BANNED.some((w) => g.includes(w)), g); assert.ok(BANNED.some((w) => bad.some((b) => b.includes(w))), '坏例子里至少有一句是脚本拦得住的空话');
  assert.ok(example.done[0].title.length <= LIMIT.title && example.done[0].detail.length <= LIMIT.detail && example.longEnd.startsWith('后来') && example.longEnd.length <= LIMIT.longEnd && example.wish.startsWith('愿') && example.wish.length <= LIMIT.wish);
});

test('文件名、目录：说明里提到的就是脚本写的那几个', () => {
  const scan = read('skill', 'scripts', 'scan.mjs');
  for (const f of ['digest.md', 'candidates.json', 'data.json', 'story.last.json']) { assert.ok(SKILL.includes(f), f); assert.ok(scan.includes(f), `scan.mjs 里没有 ${f}`); }
  for (const d of ['year-2026', '2026-ai-report']) { assert.ok(SKILL.includes(d) && README.includes(d), d); assert.ok(RUN.includes(`'${d}'`), `run.mjs 里没有 ${d}`); }
  assert.match(README, /双击 `flow\.html`/); assert.match(BUILD, /const PAGE = 'flow\.html'/);
});

test('Mac 和 Windows 不需要 Node：安装脚本不找它，要的文件一个不少；只有 Linux 要，版本几处说的一样', () => {
  const install = read('install.sh'); assert.doesNotMatch(install, /\bnode\b/); assert.match(install, /Node（18 以上）/);
  const need = /REQUIRED=\(([\s\S]+?)\n\)/.exec(install)[1].match(/[\w./]+/g).filter((f) => f.startsWith('scripts/')).sort(); assert.deepEqual(need, fs.readdirSync(path.join(ROOT, 'skill', 'scripts')).filter((f) => f !== '.DS_Store').map((f) => `scripts/${f}`).sort());
  assert.match(README, /不需要装任何东西/); assert.match(SKILL, /不用装任何软件/);
  for (const [n, t] of Object.entries({ README, SKILL })) { const l = t.split('\n').find((x) => /^(\| )?Linux/.test(x) && /Node/.test(x)); assert.ok(l && /18 以上/.test(l), n); }
  assert.match(README, /建议 22\.15 以上/); assert.match(RUN, /split\('\.'\)\[0\] < 18\)/); assert.match(RUN, /22\.15/);
});

test('五种风格：换风格的单子、页面文件、缩略图、总结图配色，一个不缺，流光排第一、积木排最后', () => {
  const styles = fs.readFileSync(path.join(ASSETS, 'styles.js'), 'utf8'), share = fs.readFileSync(path.join(ASSETS, 'share.js'), 'utf8'), art = fs.readFileSync(path.join(ASSETS, 'art.js'), 'utf8'), list = [...styles.matchAll(/\{ f: '([\w-]+)', name: '([^']+)'/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(list, [['flow', '流光'], ['stars', '星海来信'], ['cat', '黑猫日记'], ['candy', '软糖'], ['blocks', '积木']]);
  assert.deepEqual(fs.readdirSync(ASSETS).filter((f) => f.endsWith('.html')).sort(), list.map(([f]) => `${f}.html`).sort());
  for (const [f] of list) { assert.ok(fs.statSync(path.join(ASSETS, 'thumbs', `${f}.jpg`)).size > 1000, f); assert.ok(share.includes(`'${f}': { bg:`), `share.js 缺 ${f} 的配色`); assert.ok(art.includes(f), `art.js 缺 ${f} 的封面`); }
});

test('每个页面：兜底脚本排在最前，内容文件、换风格都引了，不联网', () => {
  for (const f of fs.readdirSync(ASSETS).filter((x) => /\.(html|js)$/.test(x))) {
    const t = fs.readFileSync(path.join(ASSETS, f), 'utf8'); const net = t.match(/\b(?:src|href)=["']?https?:|@import|url\(["']?https?:|\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|import\(/g); assert.equal(net, null, `${f} ${net}`);
    if (!f.endsWith('.html')) continue; const at = (x) => { const i = t.search(x); assert.ok(i >= 0, `${f} 没引 ${x}`); return i; };
    const guard = at(/<script src=["']?guard\.js/), first = t.search(/<script\b/); assert.equal(guard, first, `${f}：guard.js 要是第一个脚本`); assert.ok(guard < at(/content\.js/)); at(/styles\.js/); assert.match(t, /GUARD\.ok\(\)/, f); assert.match(t, /<meta charset="?utf-8/i, f); assert.match(t, /name="?viewport/, f); assert.ok(t.includes('<link rel="icon" type="image/svg+xml" href="icon.svg">'), `${f} 没引标签页图标`);
  }
  const icon = read('skill', 'assets', 'icon.svg'); assert.match(icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox=/); assert.doesNotMatch(icon, /<script|<image|<text|href=|\son\w+=/);
});

test('技能目录里没有任何人的内容：没有内容文件、没有软链接、没有多余的文件', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => { const p = path.join(d, e.name); assert.ok(!e.isSymbolicLink(), `${p} 是软链接，发布包里不能有`); return e.isDirectory() ? walk(p) : [path.relative(path.join(ROOT, 'skill'), p)]; });
  const files = walk(path.join(ROOT, 'skill')).filter((f) => !/\.DS_Store$/.test(f)); for (const f of files) assert.match(f, /^(SKILL\.md|(assets|scripts)\/[\w./-]+\.(html|js|mjs|jpg|svg)|scripts\/run\.(sh|ps1)|agents\/openai\.yaml)$/, f);
  assert.ok(!files.some((f) => /(^|\/)(content|data|candidates|story|digest)\b/.test(f))); for (const f of files.filter((x) => /\.html$/.test(x))) assert.ok(!/window\.CONTENT\s*=/.test(read('skill', f)), `${f} 里带着内容`);
});

test('网页检查脚本用的虚构数据：九份都在，页的顺序都是生成时会有的', () => {
  const dir = path.join(ROOT, 'tests', 'browser', 'fixtures'), order = JSON.parse(/export const ORDER = (\[[^\]]+\])/.exec(BUILD)[1].replace(/'/g, '"')), files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')); assert.deepEqual(files, [...'abcdefghi'].map((x) => `${x}.js`));
  for (const f of files) { const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^window\.CONTENT=/, '').replace(/;?\s*$/, '')); assert.match(c.说明, /^虚构用户/, f); assert.deepEqual(c.order, order.filter((k) => c.order.includes(k)), f); for (const k of c.order) assert.ok(c[k], `${f} ${k}`); }
});
