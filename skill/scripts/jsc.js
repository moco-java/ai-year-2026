// Mac 上帮忙读对话记录的进程，跑在系统自带的 jsc 里。它算得快，但不会列文件夹、查文件信息，所以只管读。由 mac.js 叫起来：
//   jsc jsc.js -- <脚本目录> <放任务清单的临时目录>
const utf8 = (s) => decodeURIComponent(escape(s)), [scripts, desk] = [...arguments].map(utf8); // 命令行参数给的是字节
let open = {}, lost = false, used = 0;
const H = {
  platform: 'darwin', home: '/', tmp: '/', cwd: '/', scripts, args: [], env() {}, print,
  read(p, start, n) {
    if (used > 128e6 && typeof gc === 'function') { gc(); used = 0; } // 不催它，它会一直攒着不放，一个帮手能占好几 GB
    if (open.p !== p) { open = {}; try { open = { p, b: read(p, 'binary') }; } catch (e) { lost = true; throw e; } } // 说不出为什么读不了，交回去让 osascript 再读
    const out = [], end = Math.min(open.b.length, start + n);
    for (let i = start; i < end; i += 8192) out.push(String.fromCharCode.apply(null, open.b.subarray(i, Math.min(end, i + 8192))));
    if (end - start < n) open = {};
    used += /\.zst$/.test(p) ? (end - start) * 8 : end - start; // 压缩过的，解开大约有这么多
    return out.join('');
  },
  lost() { const x = lost; lost = false; return x; },
};
load(`${scripts}/zstd.js`); load(`${scripts}/shim.js`);
workYear(H, nextOf(JSON.parse(utf8(H.read(`${desk}/list`, 0, 1 << 30))), readline, (k) => writeFile(`${desk}/${k}`, '')))
  .then((t) => print(`${t}\n${typeof MemoryFootprint === 'function' ? Math.round(MemoryFootprint().peak / 1048576) : 0}`), () => print('倒了'));
