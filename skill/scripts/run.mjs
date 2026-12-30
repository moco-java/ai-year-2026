#!/usr/bin/env node
// 唯一入口。
//   node run.mjs scan  [--work 目录] [--claude-dir 目录] [--codex-dir 目录] [--now 时间]
//   node run.mjs build [--work 目录] [--out 目录] [--plain | --final] [--no-open]
// --plain 只要数字，不用原话；--final 不合格的那几项丢掉，一定生成
// 退出码：0 做好了（一条记录都没有也算）；4 story.json 要改，改完再跑一次 build；2 命令写错了；1 别的失败，改 story.json 没用
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const die = (code, ...lines) => { fs.writeSync(2, `${lines.join('\n')}\n`); process.exit(code); }; // writeSync：Windows 上 console.error 没写完进程就退了
if (+process.versions.node.split('.')[0] < 18) die(1, `失败：Node ${process.versions.node} 太旧，装 22.15 以上的版本再来（https://nodejs.org）`);

const VALUE = ['work', 'out', 'claude-dir', 'codex-dir', 'now'];
const ALLOW = { scan: ['work', 'claude-dir', 'codex-dir', 'now'], build: ['work', 'out', 'plain', 'final', 'no-open'] };
const ME = globalThis.YEAR?.me || 'node run.mjs', USAGE = `用法：\n  ${ME} scan  [--work 目录] [--claude-dir 目录] [--codex-dir 目录] [--now 时间]\n  ${ME} build [--work 目录] [--out 目录] [--plain | --final] [--no-open]`;

function parse([cmd, ...rest]) {
  if (!Object.hasOwn(ALLOW, cmd ?? '')) die(2, `命令写错了：${cmd ? `没有 ${cmd}` : '要写 scan 或 build'}`, USAGE);
  const o = {};
  for (let i = 0; i < rest.length; i++) {
    const [, k, eq] = /^--([a-z-]+)(?:=([\s\S]*))?$/.exec(rest[i]) || [];
    if (!ALLOW[cmd].includes(k)) die(2, `命令写错了：${cmd} 不认识 ${rest[i]}`, USAGE);
    if (!VALUE.includes(k)) { if (eq !== undefined) die(2, `命令写错了：--${k} 后面不带内容`, USAGE); o[k] = true; continue; }
    const v = eq ?? rest[++i];
    if (!v || (eq === undefined && v.startsWith('--'))) die(2, `命令写错了：--${k} 后面要写${k === 'now' ? '时间' : '目录'}`, USAGE);
    // 引号里的 ~ 命令行不会替换，不处理就会建出一个叫 ~ 的文件夹
    o[k] = k === 'now' ? v : path.resolve(v.replace(/^~(?=$|[\\/])/, os.homedir()));
  }
  if (o.now && Number.isNaN(Date.parse(o.now))) die(2, `命令写错了：--now ${o.now} 不是时间，写成 2026-12-28T17:45`, USAGE);
  return { cmd, o };
}

const { cmd, o } = parse(process.argv.slice(2));

if (cmd === 'scan') {
  // 让 scan.mjs 以为是直接运行它：写到哪、打印什么、退出码是多少都由它定，这里不再写一遍
  const file = fileURLToPath(new URL('./scan.mjs', import.meta.url));
  process.argv = [process.argv[0], file, ...ALLOW.scan.flatMap((k) => (o[k] ? [`--${k}`, o[k]] : []))];
  await import(pathToFileURL(file));
} else {
  const { build, BuildError } = await import('./build.mjs');
  const tmp = path.join(os.tmpdir(), 'year-2026-'), here = (n) => { try { return [path.resolve(n)]; } catch { return []; } }; // 当前目录可能已经被删了
  // 没说材料在哪，就在 scan 会写的几个地方里找最新的一份：这次换了地方写，不能拿上次留在默认位置的来做
  const age = (d) => { try { const s = fs.statSync(path.join(d, 'data.json')), mine = /^[0-9a-f]{12}\n/.test(fs.readFileSync(path.join(d, 'digest.md'), 'utf8')); // 用户自己也可能有个 year-2026 文件夹，看第一行有没有材料编号
    return mine && (!d.startsWith(tmp) || !process.getuid || s.uid === process.getuid()) ? s.mtimeMs : 0; } catch { return 0; } };
  const temps = () => { try { return fs.readdirSync(os.tmpdir()).map((n) => path.join(os.tmpdir(), n)).filter((d) => d.startsWith(tmp)); } catch { return []; } };
  const usual = path.join(os.homedir(), '.cache', 'year-2026'), work = o.work || [usual, ...here('year-2026'), ...temps()].filter((d) => age(d) > 0).sort((a, b) => age(b) - age(a))[0];
  if (!work) die(1, `没有生成网页：${usual} 里还没有材料，先执行 scan`);
  const outs = [o.out || path.join(os.homedir(), '2026-ai-report'), path.join(os.homedir(), '.cache', '2026-ai-report'), ...here('2026-ai-report'),
    () => path.join(fs.mkdtempSync(tmp), '2026-ai-report')]; // 系统临时目录别人也能写，所以新建一个只有自己能进的
  try {
    await build({ work, outs, plain: !!o.plain, final: !!o.final, open: !o['no-open'] });
  } catch (x) {
    if (!(x instanceof BuildError)) die(1, `没有生成网页，脚本出错了：${x.stack || x}`);
    if (x.kind === 'story') die(4, `没有生成网页：${x.message}`, ...x.list.map((l) => `- ${l}`), `只改 ${path.join(work, 'story.json')}，改完再执行一次 build；改了两次还不过，就执行 build --final`);
    die(1, `没有生成网页：${x.message}`);
  }
}
