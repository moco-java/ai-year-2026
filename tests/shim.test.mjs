// 不用 Node 的那条路：src/ 里的 shim.js、zstd.js 和真的 Node 对拍；Mac 上再把 run.sh 整条走一遍，和 node run.mjs 的结果逐字节比。都是虚构数据
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { pack, rewrite, PARTS } from '../src/pack.mjs';

const SCRIPTS = path.resolve(import.meta.dirname, '../skill/scripts'), SRC = path.resolve(import.meta.dirname, '../src'), TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'year 顶替-')));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const src = (f, dir = SCRIPTS) => fs.readFileSync(path.join(dir, f), 'utf8');
// 在一个什么都没有的环境里跑，和系统自带的脚本程序一样；里面的几个函数从结尾处递出来
const box = vm.createContext({}), PEEK = 'G.runYear = async (H) => {';
assert.equal(src('shim.js', SRC).split(PEEK).length, 2); vm.runInContext(src('zstd.js', SRC), box);
vm.runInContext(src('shim.js', SRC).replace(PEEK, `G.peek = { digest, paths, toBytes, toText, freeze: (r) => freeze(r), thaw: (t) => thaw(t) };\n${PEEK}`), box);
const T = box.peek; let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; }, raw = (n) => Buffer.from(Array.from({ length: n }, () => rnd(256)));
const same = (a, b, what) => { if (a !== b) assert.equal(a, b, what); }; // 比几十万次，assert 太慢

test('year.js 是最新的：改了 .mjs 或 src/，要执行一次 node src/pack.mjs', () => assert.ok(src('year.js') === pack()));
test('几个 .mjs 互相要的名字，不用 Node 时也都给得出来', () => {
  const all = PARTS.map((f) => f.slice(0, -4)), gives = Object.fromEntries(all.map((f) => { const { names, body } = rewrite(src(`${f}.mjs`)); assert.doesNotMatch(body, /^(import|export) /m, `${f}.mjs 里有认不得的写法`); return [f, names]; }));
  let n = 0; for (const f of all) for (const m of src(`${f}.mjs`).matchAll(/^import \{([^}]*)\} from '\.\/(\w+)\.mjs'|const \{([^}]*)\} = await import\('\.\/(\w+)\.mjs'\)/gm)) for (const x of (m[1] || m[3]).split(',')) { n++; assert.ok(gives[m[2] || m[4]].includes(x.trim().split(/ as |:/)[0].trim()), `${f}.mjs 要 ${x}`); }
  assert.ok(n > 40);
});
test('指纹、文字编码和 Node 一样，坏字节也一样', () => {
  for (const alg of ['sha1', 'sha256']) for (let k = 0; k < 200; k++) { const b = raw(k); same(T.digest(alg, b.toString('latin1')), crypto.createHash(alg).update(b).digest('hex'), `${alg} ${k}`); }
  const bits = [0x41, 0x7f, 0x80, 0xbf, 0xc0, 0xc2, 0xe0, 0xa0, 0xed, 0x9f, 0xe4, 0xb8, 0xad, 0xf0, 0x90, 0xf4, 0x8f, 0xf5, 0xff];
  for (let k = 0; k < 30000; k++) { const b = Buffer.from(Array.from({ length: rnd(9) }, () => bits[rnd(bits.length)])); same(T.toText(b.toString('latin1')), b.toString('utf8'), b.toString('hex')); }
  for (const t of ['中文', '😀a', '\ud800x', 'x\udc00', '']) same(T.toBytes(t), Buffer.from(t).toString('latin1'), JSON.stringify(t));
});
for (const [win, real, roots, cwd] of [[false, path.posix, ['', '/', '//', './', '../'], '/Users/某 人'], [true, path.win32, ['', 'C:\\', 'c:/', 'D:\\', '\\\\srv\\共享\\'], 'C:\\Users\\某 人']]) test(`路径和 Node 一样：${win ? 'Windows' : 'Mac'}`, () => {
  const P = T.paths(win, () => cwd), names = ['a', 'b c', '..', '.', '', '中文', 'x.json', 'B'], rel = () => Array.from({ length: 1 + rnd(4) }, () => names[rnd(8)]).join(win && rnd(2) ? '\\' : '/'), R = (...a) => real.resolve(cwd, ...a);
  for (let k = 0; k < 15000; k++) {
    const a = roots[rnd(roots.length)] + rel(), b = rel(), c = roots[rnd(roots.length)] + rel();
    same(P.normalize(a), real.normalize(a), a); same(P.join(a, b), real.join(a, b), `${a} | ${b}`); same(P.resolve(a, c), R(a, c), `${a} | ${c}`); same(P.isAbsolute(a), real.isAbsolute(a), a);
    same(P.resolve(P.dirname(a)), R(real.dirname(a)), a); same(P.relative(R(a), R(c)), real.relative(R(a), R(c)), `${a} | ${c}`); if (real.relative(real.parse(R(a)).root, R(a))) same(P.basename(R(a), '.json'), real.basename(R(a), '.json'), a);
  }
});
test('帮手交回来的结果，来回转一次不变样', () => assert.ok(vm.runInContext(`(() => { const x = peek.thaw('[' + peek.freeze({ ids: new Float64Array([1, 2]), at: new Float64Array([1.5]), a: new Set(['x']), b: NaN, c: undefined, d: [Infinity, null, { e: new Set() }] }) + ']')[0];
  return x.a.has('x') && x.b !== x.b && 'c' in x && x.d[0] === Infinity && x.d[1] === null && x.d[2].e.size === 0 && x.ids instanceof Float64Array && x.at[0] === 1.5; })()`, box)));

const unzstd = (b, step) => { let at = 0; const s = b.toString('latin1'), out = []; box.zstdChunks((n) => { const x = s.slice(at, at + Math.min(n, step)); at += x.length; return x; }, (x) => out.push(x)); return Buffer.from(out.join(''), 'latin1'); };
test('解压和 Node 自带的一样：各种级别、几段接在一起、一次只给几个字节；坏的一定报错，不会挂住', { skip: !zlib.zstdCompressSync }, () => {
  const L = zlib.constants.ZSTD_c_compressionLevel, line = (i) => `{"n":${i},"text":"${['改好了', 'done', '再看一眼'][i % 3]} ${raw(i % 40).toString('base64')}"}\n`, text = Buffer.from(Array.from({ length: 9000 }, (_, i) => line(i)).join('')), pack = (b, l) => zlib.zstdCompressSync(b, { params: { [L]: l } });
  for (const b of [Buffer.alloc(0), Buffer.from('a'), Buffer.alloc(300000, 'x'), raw(200000), text]) for (const l of [-5, 1, 3, 9, 19]) assert.ok(unzstd(pack(b, l), 1 << 20).equals(b), `${b.length} 字节，级别 ${l}`);
  assert.ok(unzstd(Buffer.concat([pack(text, 3), pack(Buffer.from('尾巴'), 1)]), 7).equals(Buffer.concat([text, Buffer.from('尾巴')])));
  const good = pack(text.subarray(0, 60000), 3); for (let k = 1; k < 60; k++) assert.throws(() => unzstd(good.subarray(0, Math.floor(good.length * k / 60)), 4096), (e) => /zstd/.test(e.message), `截到 ${k}/60`);
  for (let k = 0; k < 400; k++) { const b = Buffer.from(good); b[4 + rnd(b.length - 4)] ^= 1 << rnd(8); try { unzstd(b, 4096); } catch (e) { assert.equal(typeof e.message, 'string'); } }
});

// ---------- 真的走一遍 ----------
const MAC = process.platform === 'darwin' && !process.env.YEAR_RUN, env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE_CONFIG_DIR|CODEX_HOME)$/.test(k))), TZ: 'Asia/Shanghai' };
const at = (i) => new Date(Date.UTC(2026, 2 + (i % 8), 1 + (i % 27), 3 + (i % 12), i % 60)).toISOString();
function home(name, { files = 60, rows = 30 } = {}) {
  const h = path.join(TMP, name), put = (f, list, zst) => { const p = path.join(h, f), t = Buffer.from(`${list.map((x) => JSON.stringify(x)).join('\n')}\n`); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(zst ? `${p}.zst` : p, zst ? zlib.zstdCompressSync(t) : t); };
  for (let f = 0; f < files; f++) {
    const id = `00000000-0000-4000-8000-${String(f).padStart(12, '0')}`, say = (i) => `第 ${f} 场第 ${i} 句：把首页改得好看一点 😀`;
    if (f % 2) put(`.claude/projects/p${f % 5}/${id}.jsonl`, Array.from({ length: rows }, (_, i) => (i % 2 ? { type: 'assistant', sessionId: id, timestamp: at(f + i), requestId: `r${f}-${i}`, message: { id: `m${f}-${i}`, role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'text', text: '改好了' }], usage: { input_tokens: 900 + i, output_tokens: 90, cache_read_input_tokens: 5000 } } } : { type: 'user', sessionId: id, uuid: `${f}-${i}`, timestamp: at(f + i), message: { role: 'user', content: say(i) } })));
    else put(`.codex/sessions/2026/03/01/rollout-${id}.jsonl`, [{ timestamp: at(f), type: 'session_meta', payload: { id, timestamp: at(f), cwd: '/x' } }, ...Array.from({ length: rows }, (_, i) => ({ timestamp: at(f + i), type: 'event_msg', payload: i % 2 ? { type: 'token_count', info: { total_token_usage: { input_tokens: 1000 * (i + 1), cached_input_tokens: 0, output_tokens: 100 * (i + 1), total_tokens: 1100 * (i + 1) } } } : { type: 'user_message', message: say(i) } }))], f % 4 === 0 && zlib.zstdCompressSync);
  }
  return h;
}
const go = (scripts, how, h, ...a) => { const r = spawnSync(...(how === 'node' ? [process.execPath, [path.join(scripts, 'run.mjs'), ...a]] : ['/bin/bash', [path.join(scripts, 'run.sh'), ...a]]), { encoding: 'utf8', cwd: TMP, timeout: 60000, env: { ...env, HOME: h, TMPDIR: TMP, ...(how === 'node' ? {} : { PATH: '/usr/bin:/bin' }) } }); return { code: r.status, text: r.stdout + r.stderr }; };
const FILES = ['data.json', 'candidates.json', 'digest.md'];
function both(h, scripts, tag) {
  const w = (x) => path.join(h, `材料 ${tag} ${x}`), now = ['--now', '2026-12-01T12:00'];
  for (const how of ['node', 'mac']) { const r = go(how === 'node' ? SCRIPTS : scripts, how, h, 'scan', '--work', w(how), ...now); assert.equal(r.code, 0, r.text); assert.match(r.text, /读了 60 个文件/); }
  for (const f of FILES) assert.ok(fs.readFileSync(path.join(w('mac'), f)).equals(fs.readFileSync(path.join(w('node'), f))), `${f} 和 Node 的不一样`);
}
test('Mac 自带的程序和 Node 出来的结果一个字节都不差；PATH 里没有 node；路径里有中文和空格', { skip: !MAC }, () => { const h = home('家 目录'); assert.notEqual(spawnSync('/bin/bash', ['-c', 'command -v node'], { env: { PATH: '/usr/bin:/bin' } }).status, 0); both(h, SCRIPTS, 'a'); assert.deepEqual(fs.readdirSync(TMP).filter((x) => x.startsWith('year-2026-')), [], '临时目录要清掉'); });
const broken = (name, edit) => { const d = path.join(TMP, name); fs.cpSync(SCRIPTS, d, { recursive: true }); edit(d); return d; };
test('快的那个帮手一上来就倒、读到一半倒、说谎，都换 osascript 补上，结果不变', { skip: !MAC }, () => {
  const h = home('换帮手');
  for (const [k, code] of [['一上来就倒', 'throw new Error("x")'], ['什么都不交', 'print("")'], ['读到一半倒', src('jsc.js').replace('  read(p, start, n) {', '  read(p, start, n) {\n    if (/0000001[0-9]\\.jsonl/.test(p)) quit(3);')]].entries()) both(h, broken(`坏 ${k}`, (d) => fs.writeFileSync(path.join(d, 'jsc.js'), code[1])), k);
});
test('做好后用默认浏览器打开；打不开再试一次普通的打开；还是不行就请人双击', { skip: !MAC }, () => {
  const h = home('打开', { files: 2 }), bin = path.join(TMP, '假 open'), rec = path.join(bin, '记录'), w = path.join(h, 'w'); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'open'), `#!/bin/sh\nprintf '%s|' "$@" >> "${rec}"; echo >> "${rec}"; case "$OK,$1" in 2,*|1,/*) exit 0;; esac; exit 1\n`, { mode: 0o755 });
  assert.equal(go(SCRIPTS, 'mac', h, 'scan', '--work', w).code, 0);
  for (const [ok, times] of [['2', 1], ['1', 2], ['0', 2]]) {
    fs.rmSync(rec, { force: true }); const r = spawnSync('/bin/bash', [path.join(SCRIPTS, 'run.sh'), 'build', '--plain', '--work', w, '--out', path.join(h, 'o')], { encoding: 'utf8', cwd: TMP, env: { ...env, HOME: h, TMPDIR: TMP, OK: ok, PATH: `${bin}:/usr/bin:/bin` } }), page = path.join(h, 'o', 'flow.html');
    assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, ok === '0' ? /没能自动打开浏览器，请双击/ : /已经用浏览器打开/); const seen = fs.readFileSync(rec, 'utf8').trim().split('\n'); assert.equal(seen.length, times); assert.match(seen[0], /^-a\|\/.+\.app\|/); assert.ok(seen.every((x) => x.endsWith(`${page}|`)));
  }
});
test('主进程被停掉，帮手几秒内也都停，不会在后台一直占着', { skip: !MAC }, async () => {
  const h = home('半路停', { files: 2 }), big = path.join(h, '.codex/sessions/2026/03/01/rollout-big.jsonl'), row = `${JSON.stringify({ timestamp: at(1), type: 'event_msg', payload: { type: 'user_message', message: '这一句很普通 '.repeat(20) } })}\n`;
  fs.writeFileSync(big, row.repeat(Math.ceil(140e6 / Buffer.byteLength(row)))); // 超过 128 MB 的归 osascript 读
  const p = spawn('/bin/bash', [path.join(SCRIPTS, 'run.sh'), 'scan', '--work', path.join(h, 'w')], { cwd: TMP, stdio: 'ignore', env: { ...env, HOME: h, TMPDIR: TMP } }), nap = (ms) => new Promise((r) => { setTimeout(r, ms); }), left = () => spawnSync('/bin/ps', ['-Ao', 'command'], { encoding: 'utf8', env: { LC_ALL: 'en_US.UTF-8' } }).stdout.split('\n').filter((x) => /--read|jsc\.js/.test(x) && x.includes(TMP)).length;
  for (let i = 0; i < 100 && !left(); i++) await nap(50); assert.ok(left() > 0, '没看到帮手'); p.kill('SIGTERM');
  for (let i = 0; i < 100 && left(); i++) await nap(100); assert.equal(left(), 0);
});
