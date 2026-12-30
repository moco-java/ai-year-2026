// 电脑上没有 Node 也能跑：用系统自带的脚本程序执行这里的几个 .mjs。
// 业务逻辑只有 .mjs 那一份。这里只顶替它们用到的那一小部分 node:fs、node:path、Buffer……，真正读写文件的是 H（Mac 是 mac.js，Windows 是 run.ps1 加 win.html）。
// 「字节串」：每个字符是一个字节（0～255）的字符串。
(function (G) {
  'use strict';

  // ---------- 字节和文字 ----------
  const toBytes = (s) => unescape(encodeURIComponent(s.replace(/\p{Surrogate}/gu, '\ufffd'))); // 得到的是新字符串，不会牵着原来那一大段不放
  function toText(b) {
    if (!/[\x80-\xff]/.test(b)) return b;
    try { return decodeURIComponent(escape(b)); } catch { return patch(b); }
  }
  // 有坏字节的，照网页标准（WHATWG）的办法一个个换成 �，和 Node 读出来的一样
  function patch(b) {
    const out = []; let need = 0, code = 0, lo = 0x80, hi = 0xbf;
    for (let i = 0; i < b.length; i++) {
      const c = b.charCodeAt(i);
      if (!need) {
        if (c < 0x80) out.push(b[i]);
        else if (c >= 0xc2 && c <= 0xdf) { need = 1; code = c & 31; }
        else if (c >= 0xe0 && c <= 0xef) { need = 2; code = c & 15; if (c === 0xe0) lo = 0xa0; if (c === 0xed) hi = 0x9f; }
        else if (c >= 0xf0 && c <= 0xf4) { need = 3; code = c & 7; if (c === 0xf0) lo = 0x90; if (c === 0xf4) hi = 0x8f; }
        else out.push('\ufffd');
      } else if (c < lo || c > hi) { need = 0; lo = 0x80; hi = 0xbf; out.push('\ufffd'); i--; }
      else { lo = 0x80; hi = 0xbf; code = (code << 6) | (c & 63); if (!--need) out.push(String.fromCodePoint(code)); }
    }
    if (need) out.push('\ufffd');
    return out.join('');
  }

  // 顶替 Buffer。只有 .mjs 里用到的那几个方法
  class Bin {
    constructor(s) { this.s = s; }
    get length() { return this.s.length; }
    at(i) { const c = this.s.charCodeAt(i < 0 ? i + this.s.length : i); return c === c ? c : undefined; }
    indexOf(x, p = 0) { return this.s.indexOf(typeof x === 'number' ? String.fromCharCode(x) : toBytes(x), p); }
    includes(x) { return this.indexOf(x) >= 0; }
    subarray(a, b) { return new Bin(this.s.slice(a, b)); }
    every(f) { for (let i = 0; i < this.s.length; i++) if (!f(this.s.charCodeAt(i), i)) return false; return true; }
    toString(enc = 'utf8') { return enc === 'latin1' ? this.s : toText(this.s); }
    static from(x) { return new Bin(typeof x === 'string' ? toBytes(x) : x.s); }
    static concat(list) { return new Bin(list.map((x) => x.s).join('')); }
    static allocUnsafe(n) { const b = new Bin(''); b.room = n; return b; }
  }

  // ---------- 指纹：SHA-1、SHA-256，照 FIPS 180-4 写的 ----------
  const rol = (x, n) => (x << n) | (x >>> (32 - n)), ror = (x, n) => (x >>> n) | (x << (32 - n));
  const frac = (v) => Math.floor((v - Math.floor(v)) * 0x100000000) | 0, PRIMES = []; for (let n = 2; PRIMES.length < 64; n++) if (PRIMES.every((p) => n % p)) PRIMES.push(n);
  const K = PRIMES.map((p) => frac(Math.cbrt(p)));
  const START = { sha1: [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], sha256: PRIMES.slice(0, 8).map((p) => frac(Math.sqrt(p))) };
  const ROUND = {
    sha1(h, w) {
      for (let i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
      let [a, b, c, d, e] = h;
      for (let i = 0; i < 80; i++) {
        const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
        const t = (rol(a, 5) + f + e + k + w[i]) | 0; e = d; d = c; c = rol(b, 30); b = a; a = t;
      }
      return [a, b, c, d, e];
    },
    sha256(h, w) {
      for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = (w[i - 16] + (ror(x, 7) ^ ror(x, 18) ^ (x >>> 3)) + w[i - 7] + (ror(y, 17) ^ ror(y, 19) ^ (y >>> 10))) | 0; }
      let [a, b, c, d, e, f, g, l] = h;
      for (let i = 0; i < 64; i++) {
        const t = (l + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, u = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        l = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + u) | 0;
      }
      return [a, b, c, d, e, f, g, l];
    },
  };
  function digest(alg, s) {
    const n = s.length, size = ((n + 8) >> 6) + 1, words = new Int32Array(size * 16), w = new Int32Array(80); let h = START[alg].map((x) => x | 0);
    for (let i = 0; i < n; i++) words[i >> 2] |= s.charCodeAt(i) << (24 - (i & 3) * 8);
    words[n >> 2] |= 0x80 << (24 - (n & 3) * 8); words[size * 16 - 2] = Math.floor(n / 0x20000000); words[size * 16 - 1] = n << 3;
    for (let b = 0; b < size; b++) { w.set(words.subarray(b * 16, b * 16 + 16)); const x = ROUND[alg](h, w); h = h.map((v, i) => (v + x[i]) | 0); }
    return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }
  const crypto = { createHash: (alg) => { let s = ''; const me = { update(x) { s += typeof x === 'string' ? toBytes(x) : x.s; return me; }, digest: () => digest(alg, s) }; return me; } };

  // ---------- 路径 ----------
  function paths(win, cwd) {
    const sep = win ? '\\' : '/', SEP = win ? /[\\/]+/ : /\/+/;
    // 拆成「根」和一节一节的名字。Windows 的根：C:\、C:、\\服务器\共享\、\ 四种
    const cut = (p) => { const m = win ? /^(?:[\\/]{2}[^\\/]+[\\/]+[^\\/]+[\\/]*|[A-Za-z]:[\\/]*|[\\/]+)/.exec(p) : /^\/+/.exec(p); let root = m ? m[0] : ''; const rest = p.slice(root.length);
      if (root) root = !win ? '/' : /^[\\/]{2}[^\\/]/.test(root) ? `${root.replace(/[\\/]+$/, '').replace(/[\\/]+/g, '\\').replace(/^\\/, '\\\\')}\\` : root.replace(/[\\/]+/g, '\\'); return [root, rest]; };
    const tidy = (list, rooted) => { const out = []; for (const x of list) { if (!x || x === '.') continue; if (x !== '..') out.push(x); else if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!rooted) out.push(x); } return out; };
    const normalize = (p) => { const [root, rest] = cut(p), l = tidy(rest.split(SEP), root).join(sep) || (root ? '' : '.'); return root + l + (l && (win ? /[\\/]$/ : /\/$/).test(rest) ? sep : ''); };
    const isAbsolute = (p) => (win ? /^([A-Za-z]:)?[\\/]/.test(p) : p.startsWith('/')), join = (...a) => normalize(a.filter(Boolean).join(sep));
    const resolve = (...a) => { let p = ''; for (const x of [cwd(), ...a]) if (x) p = isAbsolute(x) ? (win && !/^([A-Za-z]:|[\\/]{2})/.test(x) ? cut(p)[0] + x : x) : win && /^[A-Za-z]:/.test(x) ? (x.slice(0, 2).toLowerCase() === p.slice(0, 2).toLowerCase() ? p + sep + x.slice(2) : `${x.slice(0, 2)}\\${x.slice(2)}`) : p + sep + x; p = normalize(p); return p.length > cut(p)[0].length && p.endsWith(sep) ? p.slice(0, -1) : p; };
    const split = (p) => { const [root, rest] = cut(p); return [root, rest.split(SEP).filter(Boolean)]; };
    return {
      sep, join, resolve, normalize, isAbsolute,
      basename: (p, ext = '') => { const n = split(p)[1].pop() || ''; return ext && n !== ext && n.endsWith(ext) ? n.slice(0, -ext.length) : n; },
      dirname: (p) => { const [root, l] = split(p); l.pop(); return root + l.join(sep) || '.'; },
      relative: (a, b) => { const [ra, x] = split(resolve(a)), [rb, y] = split(resolve(b)), same = (u, v) => (win ? u.toLowerCase() === v.toLowerCase() : u === v); if (!same(ra, rb)) return resolve(b);
        let i = 0; while (i < x.length && i < y.length && same(x[i], y[i])) i++; return [...x.slice(i).map(() => '..'), ...y.slice(i)].join(sep); },
    };
  }

  // ---------- 文件 ----------
  const STEP = 4 << 20;
  const fail = (code, p) => Object.assign(new Error(`${code}: ${p}`), { code });
  function files(H, path) {
    const kind = (type) => ({ isDirectory: () => type === 'dir', isFile: () => type === 'file', isSymbolicLink: () => type === 'link' });
    const all = (p) => { const a = []; for (let at = 0, s; (s = H.read(p, at, STEP)); at += s.length) a.push(s); return a.join(''); };
    const stat = (p) => { const s = H.stat(p, true); return s && { ...s, ...kind(s.type) }; };
    const fs = {
      existsSync: (p) => { try { return !!H.stat(p, true); } catch { return false; } },
      statSync: (p, o = {}) => stat(p) || (o.throwIfNoEntry === false ? undefined : (() => { throw fail('ENOENT', p); })()),
      readdirSync: (p, o = {}) => H.list(p).sort((a, b) => (a.name < b.name ? -1 : 1)).map((x) => (o.withFileTypes ? { name: x.name, ...kind(x.type) } : x.name)),
      readFileSync: (p, enc) => { const b = new Bin(all(p)); return enc ? b.toString('utf8') : b; },
      writeFileSync: (p, x, o = {}) => H.write(p, typeof x === 'string' ? toBytes(x) : x.s, o.mode ?? 0o666, o.flag ?? 'w'),
      mkdirSync: (p, o = {}) => H.mkdir(p, o.mode ?? 0o777), mkdtempSync: (p) => H.mkdtemp(p), renameSync: (a, b) => H.rename(a, b), chmodSync: (p, m) => H.chmod(p, m), realpathSync: (p) => H.real(p),
      rmSync: (p, o = {}) => { if (!o.force && !H.stat(p, false)) throw fail('ENOENT', p); H.remove(p); },
      cpSync: (a, b, o = {}) => { if (o.filter && !o.filter(a, b)) return; if (!stat(a)?.isDirectory()) return H.copy(a, b); H.mkdir(b, 0o777); for (const x of H.list(a)) fs.cpSync(path.join(a, x.name), path.join(b, x.name), o); },
      openSync: (p) => ({ p, at: 0 }), closeSync() {}, readSync: (f, b) => { b.s = H.read(f.p, f.at, b.room); f.at += b.s.length; return b.s.length; },
      writeSync: (_, t) => (H.warn || H.print)(t),
    };
    return fs;
  }

  // ---------- 载入 .mjs ----------
  // 认得的写法就这几种：开头一行一个 import；export 写在 const / let / function / class 前面，一行一个名字；import.meta.url；import(……)
  const NAME = /^export (?:async )?(?:const|let|function\*?|class) ([\w$]+)/gm;
  function rewrite(src, file) {
    const names = [...src.matchAll(NAME)].map((m) => m[1]), needs = [];
    const body = src.replace(/^#!.*/, '').replace(/^import (?:([\w$]+)|(\{[^}]*\})) from '([^']+)';/gm, (_, one, some, from) => { if (from.startsWith('./')) needs.push(from); return `const ${one || some.replace(/ as /g, ': ')} = __use('${from}');`; })
      .replace(/^export /gm, '').replace(/import\.meta\.url/g, '__url').replace(/\bimport\(/g, '__load(');
    // 有的 const 在后面才定义，等整个文件跑完再取
    return { needs, code: `return (async () => { 'use strict';${body}\nreturn { ${names.join(', ')} }; })();\n//# sourceURL=${file}` };
  }

  // 命令行里的一次执行。返回退出码
  function engine(H, extra) {
    const win = H.platform === 'win32', path = paths(win, () => H.cwd), fs = files(H, path), stop = {}, loaded = new Map();
    const say = (f) => (...a) => f(`${a.join(' ')}\n`);
    const process = {
      argv: [], platform: H.platform, versions: { node: '99.0.0' }, exitCode: undefined, cwd: () => H.cwd, resourceUsage: () => ({ maxRSS: (H.memory?.() || 0) * 1024 }),
      env: { get CLAUDE_CONFIG_DIR() { return H.env('CLAUDE_CONFIG_DIR'); }, get CODEX_HOME() { return H.env('CODEX_HOME'); } },
      exit(code) { stop.code = code; throw stop; }, ...(H.uid == null ? {} : { getuid: () => H.uid }),
    };
    const href = (p) => ({ href: `file://${p}` }), fromURL = (u) => String(u.href ?? u).replace(/^file:\/\//, '');
    const node = {
      'node:fs': fs, 'node:path': path, 'node:crypto': crypto, 'node:zlib': { createZstdDecompress() {} }, 'node:stream/promises': {}, 'node:child_process': {},
      'node:os': { homedir: () => H.home, tmpdir: () => H.tmp, cpus: () => Array(H.cpus || 1), totalmem: () => H.totalmem || 0, freemem: () => H.freemem || 0 },
      'node:url': { fileURLToPath: fromURL, pathToFileURL: href }, 'node:worker_threads': { isMainThread: true, ...extra.threads },
    };
    const URL = class { constructor(rel, base) { this.href = base ? href(path.join(path.dirname(fromURL(base)), rel)).href : rel; } };
    async function load(what) {
      const file = path.join(H.scripts, path.basename(fromURL(what)));
      if (!loaded.has(file)) loaded.set(file, (async () => {
        const { needs, code } = rewrite(fs.readFileSync(file, 'utf8'), path.basename(file)), got = {};
        for (const n of needs) got[n] = await load(n);
        return new Function('__use', '__load', '__url', 'process', 'Buffer', 'console', 'URL', code)((n) => got[n] || node[n], load, href(file).href, process, Bin, { log: say(H.print), error: say(H.warn || H.print) }, URL);
      })());
      return loaded.get(file);
    }
    G.YEAR = { // .mjs 里有三处会先问这里
      me: extra.me,
      inflate: (file, feed) => { let at = 0; G.zstdChunks((n) => { const s = H.read(file, at, n); at += s.length; return s; }, (s) => feed(new Bin(s))); },
      open: (file) => H.open(file), readAll: extra.readAll,
    };
    return { load, process, stop };
  }

  const OLD = '失败：系统太旧，自带的脚本程序跑不了。Mac 要 macOS 13.3 以上；Windows 把 Edge 更新到最新再来';
  const modern = () => { try { return new RegExp('(?<=a)b', 'u').test('ab') && !!Intl.Segmenter && !!Object.hasOwn && !!Array.prototype.findLastIndex; } catch { return false; } };

  G.runYear = async (H) => {
    if (!modern()) { H.print(`${OLD}\n`); return 1; }
    if (typeof structuredClone !== 'function') G.structuredClone = (x) => JSON.parse(JSON.stringify(x)); // 只用来复制 story.json 读出来的内容
    const E = engine(H, { me: H.me, readAll: H.readAll && ((jobs, log) => H.readAll(jobs, log, thaw)) });
    E.process.argv = ['', `${H.scripts}/run.mjs`, ...H.args];
    try { await E.load('./run.mjs'); } catch (e) {
      if (e === E.stop) return E.stop.code;
      H.print(`失败，脚本出错了：${e?.message || e}\n${e?.stack || ''}\n`); return 1;
    }
    return E.process.exitCode || 0;
  };

  // ---------- 分给几个进程一起读 ----------
  // 子进程：next() 给下一个要读的文件，读完一起交回去。结果里有 Set、NaN、Float64Array，JSON 写不了，换个写法
  const BIG = ['at', 'ids'];
  const freeze = (r) => JSON.stringify(r, (k, v) => (v instanceof Set ? { $: 'set', v: [...v] } : ArrayBuffer.isView(v) ? Array.from(v) : v === undefined ? { $: 'none' } : typeof v === 'number' && !Number.isFinite(v) ? { $: String(v) } : v));
  const melt = (v) => { if (v === null || typeof v !== 'object') return v; if (v.$) return v.$ === 'set' ? new Set(v.v) : v.$ === 'none' ? undefined : Number(v.$); for (const k of Object.keys(v)) if (!BIG.includes(k)) v[k] = melt(v[k]); return v; };
  const thaw = (text) => { const x = JSON.parse(text); for (const r of x) for (const k of BIG) if (Array.isArray(r[k])) r[k] = Float64Array.from(r[k]); return x.map(melt); };
  // Mac 上几个帮手都从标准输入一行行领活：来一个号，就读那一份文件；没有下一行了就收工。主进程没了，这根管子会断，帮手也就停了
  G.nextOf = (lots, line, ready) => { let mine = [], k = ''; return () => { while (!mine.length) { if (k) ready(k); k = line(); if (!k) return null; mine = [...lots[k]]; } return mine.shift(); }; };
  G.workYear = async (H, next) => {
    let work, result; const E = engine(H, { threads: { isMainThread: false, workerData: { year2026: true }, parentPort: { on: (_, f) => { work = f; }, postMessage: (m) => { result = m.r; } } } });
    E.process.argv = ['', '']; await E.load('./scan.mjs');
    const ids = [], out = []; for (let x; (x = next());) { result = { error: 'EIO' }; await work(x.job); if (H.lost?.()) continue; ids.push(x.id); out.push(freeze(result)); }
    return `${JSON.stringify(ids)}\n[${out.join(',')}]`;
  };
}(globalThis));
