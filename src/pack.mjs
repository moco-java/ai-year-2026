// 把 zstd.js、shim.js、四个 .mjs、mac.js 拼成 skill/scripts/year.js：Mac 和 Windows 上不用 Node 时跑的就是它。
// 改了其中任何一个，都要执行一次：node src/pack.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), SCRIPTS = path.join(HERE, '../skill/scripts'), read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
export const PARTS = ['rules.mjs', 'build.mjs', 'scan.mjs', 'run.mjs'], OUT = path.join(SCRIPTS, 'year.js');

// 认得的写法就这几种：开头一行一个 import；export 写在 const / let / function / class 前面，一行一个名字；import.meta.url；import(……)
const NAME = /^export (?:async )?(?:const|let|function\*?|class) ([\w$]+)/gm;
export function rewrite(src) {
  const names = [...src.matchAll(NAME)].map((m) => m[1]), needs = [];
  const body = src.replace(/^#!.*/, '').replace(/^import (?:([\w$]+)|(\{[^}]*\})) from '([^']+)';/gm, (_, one, some, from) => { if (from.startsWith('./')) needs.push(from); return `const ${one || some.replace(/ as /g, ': ')} = __use('${from}');`; })
    .replace(/^export /gm, '').replace(/import\.meta\.url/g, '__url').replace(/\bimport\(/g, '__load(');
  return { names, needs, body };
}
export function pack() {
  const parts = PARTS.map((f) => { // 有的 const 在后面才定义，等整个文件跑完再取
    const { names, needs, body } = rewrite(read(SCRIPTS, f));
    return `// ==================== ${f} ====================\n'${f}': { needs: ${JSON.stringify(needs)}, run: (__use, __load, __url, process, Buffer, console, URL) => (async () => { 'use strict';\n${body}\nreturn { ${names.join(', ')} }; })() },\n`;
  });
  return `// 这个文件是拼出来的：旁边四个 .mjs 原样放在中间，前后是让它们不用 Node 也能跑的代码。Mac 和 Windows 跑这个文件，Linux 跑 .mjs。
// 要改它，去源码仓库改 src/ 和四个 .mjs，再执行 node src/pack.mjs。
// ==================== src/zstd.js ====================
${read(HERE, 'zstd.js')}
// ==================== src/shim.js ====================
${read(HERE, 'shim.js')}
globalThis.YEAR_PARTS = {
${parts.join('')}};
// ==================== src/mac.js：只在 Mac 自带的 osascript 里才有 ObjC，别的地方到这里就完了 ====================
if (typeof ObjC !== 'undefined') {
${read(HERE, 'mac.js')}}
`;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { fs.writeFileSync(OUT, pack()); console.log(`写好了 ${path.relative(process.cwd(), OUT)}`); }
