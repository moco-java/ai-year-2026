// Windows 那条路里，能在别的电脑上查的部分：win.html 在真的 Chrome 里跑，读写文件交给一个假的 Windows（下面这个服务），结果和 node run.mjs 逐字节比。
// 真的 run.ps1（找浏览器、起服务、管权限、收尾）在这里跑不了，要在 Windows 上试。没有 Chrome 就跳过。都是虚构数据
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '../skill'), CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((x) => x && fs.existsSync(x));
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'year-win-'))); test.after(() => fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
const HOME = 'C:\\Users\\某 人', here = (p) => path.join(TMP, 'disk', p.replace(':', '').replaceAll('\\', '/')); // C:\Users\… 放在 disk/C/Users/…

test('run.ps1 开头有 BOM，不然 Windows 自带的 PowerShell 会把中文读成乱码', () => assert.equal(fs.readFileSync(path.join(ROOT, 'scripts/run.ps1')).subarray(0, 3).toString('hex'), 'efbbbf'));

async function run(args) {
  const key = crypto.randomBytes(32).toString('hex'), page = fs.readFileSync(path.join(ROOT, 'scripts/win.html')), policy = /const string Policy="Content-Security-Policy: (.+?)\\r\\n"/.exec(fs.readFileSync(path.join(ROOT, 'scripts/run.ps1'), 'utf8'))[1], out = []; let host = '', finish; const code = new Promise((r) => { finish = r; });
  const kind = (s) => (s.isSymbolicLink() ? 'link' : s.isDirectory() ? 'dir' : 'file');
  const ops = {
    init: () => ({ platform: 'win32', home: HOME, tmp: 'C:\\Temp', cwd: 'D:\\别的 目录', scripts: 'C:\\技能\\2026\\scripts', args, cpus: 6, totalmem: 2 ** 34, freemem: 2 ** 33, uid: null }),
    env: () => null, memory: () => 50, print: (t) => { out.push(t); return null; }, exit: (c) => { finish(c); return null; }, open: () => true, real: (p) => { fs.realpathSync(here(p)); return p; },
    stat: (p, follow) => { const s = (follow ? fs.statSync : fs.lstatSync)(here(p), { throwIfNoEntry: false }); return s ? { type: kind(s), size: s.size, mtimeMs: s.mtimeMs, mode: 0o666, uid: null } : null; },
    list: (p) => fs.readdirSync(here(p), { withFileTypes: true }).map((x) => ({ name: x.name, type: kind(x) })),
    read: (p, at, n) => { const fd = fs.openSync(here(p)), b = Buffer.alloc(n); try { return b.subarray(0, fs.readSync(fd, b, 0, n, at)); } finally { fs.closeSync(fd); } },
    write: (p, mode, flag, data) => { fs.writeFileSync(here(p), data, { flag }); return null; }, mkdir: (p) => { fs.mkdirSync(here(p), { recursive: true }); return null; }, mkdtemp: (p) => p + fs.mkdtempSync(here(p)).slice(-6),
    rename: (a, b) => { fs.renameSync(here(a), here(b)); return null; }, remove: (p) => { fs.rmSync(here(p), { recursive: true, force: true }); return null; }, copy: (a, b) => { fs.copyFileSync(here(a), here(b)); return null; },
  };
  const server = http.createServer(async (req, res) => {
    const say = (status, x, mime = 'application/json') => { const b = Buffer.isBuffer(x) ? x : Buffer.from(JSON.stringify(x)); res.writeHead(status, { 'Content-Type': mime, 'Content-Length': b.length, 'Content-Security-Policy': policy, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); res.end(b); };
    if (req.method === 'GET') return say(200, page, 'text/html; charset=utf-8');
    if (req.headers['x-year-key'] !== key || req.headers.origin !== `http://${host}` || req.headers['sec-fetch-site'] !== 'same-origin' || !req.headers['content-length'] || req.headers['transfer-encoding']) return say(403, null); // 和 run.ps1 一样严
    const all = []; for await (const x of req) all.push(x); const b = Buffer.concat(all), cut = b.indexOf(10);
    try { say(200, ops[req.url.slice(1)](...JSON.parse(b.subarray(0, cut).toString()), b.subarray(cut + 1))); } catch (e) { say(400, { code: e.code || 'EIO', message: e.message }); }
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); host = `127.0.0.1:${server.address().port}`;
  const p = spawn(CHROME, ['--headless', '--no-first-run', '--no-default-browser-check', '--password-store=basic', '--use-mock-keychain', `--user-data-dir=${fs.mkdtempSync(path.join(TMP, 'chrome-'))}`, `http://${host}/#${key}`], { stdio: 'ignore' }), gone = new Promise((r) => { p.on('exit', r); }), late = setTimeout(() => finish('超时'), 40000);
  try { return { code: await code, text: out.join('') }; } finally { clearTimeout(late); p.kill(); await gone; server.closeAllConnections(); server.close(); }
}
test('在浏览器里扫描、生成，和 Node 的结果一个字节都不差；压缩过的记录也读得出来', { skip: !CHROME || !zlib.zstdCompressSync }, async () => {
  const time = (i) => new Date(Date.UTC(2026, 2 + (i % 8), 1 + (i % 27), 3 + (i % 12), i % 60)).toISOString(), put = (f, list, zst) => { const p = here(`${HOME}\\${f}`), t = Buffer.from(`${list.map((x) => JSON.stringify(x)).join('\n')}\n`); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(zst ? `${p}.zst` : p, zst ? zlib.zstdCompressSync(t) : t); };
  for (let f = 0; f < 200; f++) { const id = `00000000-0000-4000-8000-${String(f).padStart(12, '0')}`;
    if (f % 2) put(`.claude\\projects\\p\\${id}.jsonl`, Array.from({ length: 20 }, (_, i) => (i % 2 ? { type: 'assistant', sessionId: id, timestamp: time(f + i), requestId: `${f}-${i}`, message: { id: `m${f}-${i}`, role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'text', text: '好了' }], usage: { input_tokens: 900, output_tokens: 90 } } } : { type: 'user', sessionId: id, uuid: `${f}-${i}`, timestamp: time(f + i), message: { role: 'user', content: `第 ${f} 场第 ${i} 句，先给我看一眼 😀` } })));
    else put(`.codex\\sessions\\2026\\03\\01\\rollout-${id}.jsonl`, [{ timestamp: time(f), type: 'session_meta', payload: { id, timestamp: time(f), cwd: 'D:\\x' } }, ...Array.from({ length: 20 }, (_, i) => ({ timestamp: time(f + i), type: 'event_msg', payload: { type: 'user_message', message: `第 ${f} 场第 ${i} 句，你来定吧` } }))], f % 4 === 0); }
  for (const d of ['C:\\Temp', 'D:\\别的 目录']) fs.mkdirSync(here(d), { recursive: true }); fs.cpSync(ROOT, here('C:\\技能\\2026'), { recursive: true });
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE_CONFIG_DIR|CODEX_HOME)$/.test(k))), HOME: here(HOME), USERPROFILE: here(HOME), TMPDIR: TMP }, now = ['--now', '2026-12-01T12:00'], W = path.join(TMP, 'w'), O = path.join(TMP, 'o');
  const a = await run(['scan', ...now]); assert.equal(a.code, 0, a.text); assert.match(a.text, /读了 200 个文件/); const work = here(`${HOME}\\.cache\\year-2026`);
  const node = (...x) => { const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/run.mjs'), ...x], { env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); }; node('scan', '--work', W, ...now);
  for (const f of ['data.json', 'candidates.json', 'digest.md']) assert.ok(fs.readFileSync(path.join(work, f)).equals(fs.readFileSync(path.join(W, f))), f);
  const b = await run(['build', '--plain']); assert.equal(b.code, 0, b.text); assert.match(b.text, /已经用浏览器打开/); node('build', '--work', W, '--out', O, '--plain', '--no-open');
  const list = (d) => fs.readdirSync(d, { recursive: true }).filter((f) => fs.statSync(path.join(d, f)).isFile()).sort(), out = here(`${HOME}\\2026-ai-report`); assert.deepEqual(list(out), list(O)); for (const f of list(O)) if (!/^\.year/.test(f)) assert.ok(fs.readFileSync(path.join(out, f)).equals(fs.readFileSync(path.join(O, f))), f);
  const c = await run(['build', '--wrong']); assert.equal(c.code, 2, c.text);
});
