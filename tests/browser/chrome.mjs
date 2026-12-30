// 开一个本机的 Chrome，把五种风格的页面配上任意一份内容打开。look、broken、act 三个检查共用。
// 找不到 Chrome 时用环境变量指给它：CHROME=/path/to/chrome node look.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ASSETS = path.join(HERE, '..', '..', 'skill', 'assets');
export const STYLES = ['codex-3', 'codex-1', 'codex-2', 'claude-3', 'claude-2'], NAMES = { 'codex-3': '流光', 'codex-1': '星海来信', 'codex-2': '黑猫日记', 'claude-3': '软糖', 'claude-2': '积木' };
export const SCREENS = { w: [1720, 887, false], d: [1440, 900, false], m: [390, 844, true] }; // 宽屏、普通屏、手机
export const FIXTURES = fs.readdirSync(path.join(HERE, 'fixtures')).filter((f) => f.endsWith('.js')).map((f) => f[0]);
export const read = (k) => JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', `${k}.js`), 'utf8').replace(/^[\s\S]*?window\.CONTENT\s*=\s*/, '').trim().replace(/;$/, ''));
export const js = (c) => `window.CONTENT=${JSON.stringify(c)};`;
export const sleep = (t) => new Promise((r) => setTimeout(r, t));

const chromes = () => [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ...(process.env.PATH || '').split(path.delimiter).flatMap((d) => ['google-chrome', 'chromium', 'chromium-browser'].map((n) => path.join(d, n))),
  ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'))].filter((f) => f && fs.existsSync(f));

let child, port, downloads; const temp = [];
const box = (n) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `2026-${n}-`)); temp.push(d); return d; };
export async function start(minutes = 5) {
  const exe = chromes()[0]; if (!exe) { console.log('没找到 Chrome，这项检查跳过。装在别处的话用 CHROME=路径 指给它'); process.exit(0); }
  port = 9800 + Math.floor(Math.random() * 20000);
  child = spawn(exe, ['--headless=new', '--no-first-run', '--allow-file-access-from-files', '--hide-scrollbars', `--user-data-dir=${box('chrome')}`, `--remote-debugging-port=${port}`, '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
  process.on('unhandledRejection', (e) => { console.log(`没做完：${e?.stack || e}`); end(1); }); setTimeout(() => { console.log(`没做完：超过 ${minutes} 分钟`); end(1); }, minutes * 6e4).unref();
  let v; for (let i = 0; i < 100 && !v; i++) try { v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(150); }
  if (!v) throw new Error('Chrome 没起来');
  // 下载位置整个浏览器共用一个，要用一条一直开着的连接来设：用标签页的连接设，那一页关掉就还原，图片会存进用户的「下载」文件夹
  downloads = box('save'); const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onerror = () => no(new Error('连不上浏览器')); ws.onmessage = ok; ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Browser.setDownloadBehavior', params: { behavior: 'allow', downloadPath: downloads } })); });
}
export async function end(code) { child?.kill(); await sleep(500); for (const d of temp) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch { /* Chrome 还没退干净，系统会清 */ } process.exit(code); }

// content 是 content.js 的全文，null 就是没有这个文件；still 是系统开了「减少动态效果」；before 在页面自己的脚本之前跑
export async function open({ style, content, screen = 'w', page = 0, query = '?in', front = false, still = false, before = '' }) {
  const [W, H, M] = SCREENS[screen], dir = box('page'), problems = [];
  for (const f of fs.readdirSync(ASSETS)) if (f !== 'content.js') fs.cpSync(path.join(ASSETS, f), path.join(dir, f), { recursive: true });
  if (content != null) fs.writeFileSync(path.join(dir, 'content.js'), content);
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('连不上浏览器')); });
  let id = 0, bye = false; const wait = new Map();
  ws.onclose = () => { if (!bye) problems.push('页面中途崩了'); for (const f of wait.values()) f({}); wait.clear(); };
  ws.onmessage = (e) => { const m = JSON.parse(e.data);
    if (m.id) { const f = wait.get(m.id); wait.delete(m.id); return f?.(m.result || {}); }
    if (m.method === 'Runtime.exceptionThrown') problems.push(`报错：${(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 160)}`);
    if (m.method === 'Network.requestWillBeSent' && !/^(file|data|blob|about):/.test(m.params.request.url)) problems.push(`联网：${m.params.request.url}`); };
  const send = (method, params = {}) => new Promise((r) => { if (ws.readyState !== 1) return r({}); const k = ++id, timer = setTimeout(() => { if (wait.delete(k)) { problems.push(`${method} 等了 40 秒没有回应，页面卡死了`); r({}); } }, 40000); wait.set(k, (v) => { clearTimeout(timer); r(v); }); ws.send(JSON.stringify({ id: k, method, params })); });
  for (const d of ['Page', 'Runtime', 'Network']) await send(`${d}.enable`);
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: M }); if (M) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }); if (front) await send('Page.bringToFront');
  if (still) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  // 有的字是画在画布上的，读不到，所以把画过的字记下来
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.DRAWN=new Set;{const P=CanvasRenderingContext2D.prototype,f=P.fillText;P.fillText=function(t,...a){if(DRAWN.size<20000)DRAWN.add(String(t));return f.call(this,t,...a)}}${before}` });
  await send('Page.navigate', { url: `file://${encodeURI(path.join(dir, `${style}.html`))}${query}#s=${page}` });
  const ev = async (x) => (await send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: x })).result?.value;
  const p = {
    W, H, problems, downloads, send, ev,
    until: async (x, ms = 10000) => { for (const t0 = Date.now(); Date.now() - t0 < ms && ws.readyState === 1;) { if (await ev(`!!(${x})`)) return true; await sleep(80); } return false; },
    at: () => ev(`+((/s=(\\d+)/.exec(location.hash)||[0,0])[1])`),
    key: async (key, code = { ArrowRight: 39, ArrowLeft: 37, Escape: 27, ' ': 32 }[key]) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: code }); },
    wheel: (deltaY) => send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: W / 2, y: H / 2, deltaX: 0, deltaY }),
    swipe: async (dx) => { const y = H * 0.45, x = W / 2 - dx / 2; await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let k = 1; k <= 6; k++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * k) / 6, y }] }); await sleep(16); } await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); },
    shot: async (f) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }); if (!r.data) return void problems.push('没拍到截图'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); },
    dead: () => ws.readyState !== 1, close: async () => { bye = true; await Promise.race([send('Page.close'), sleep(2000)]); ws.close(); },
  };
  return p;
}
// 这一页放完时必须看得见的字，照内容文件来。日期各风格写法不同、结尾的「辛苦了」中途会淡走，不列；积木的用量是拿积木拼的，读不到字
export const must = (c, k, style) => { const d = c[k]; return ({
  cover: () => [d.year, d.title], rewind: () => (d.outro || []).slice(0, 1), days: () => [d.line, ...(d.notes || []).map((n) => n.text)], best: () => [d.line, ...d.items.flatMap((x) => x.slice(0, 2))],
  tokens: () => [style === 'claude-2' ? '' : d.big, d.line, d.sub], weeks: () => [d.line, d.models?.[0]?.[0]], done: () => [d.line, ...d.items.flat()], long: () => [d.line, String(d.count), d.quote, d.sub, d.end], life: () => [d.quote, d.line],
  word: () => [d.text, d.line], trust: () => [d.line, d.first[1], d.then[1], d.gap], away: () => [d.line, d.sub], ending: () => [d.wish],
}[k]?.() || []).filter(Boolean); };
// 看得见的字（有的一个字一个元素，所以连起来、去掉空白再比）和画布上画过的字里，缺了哪几句
export const flat = (t) => String(t).replace(/\s+/g, '');
export const SEEN = `(()=>{const show=(e)=>{let o=1;for(;e&&e.nodeType===1;e=e.parentElement){const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden')return 0;o*=+s.opacity}return o};const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n,t='';while(n=w.nextNode()){const p=n.parentElement;if(/^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName)||p.closest('#sw-p,#sw-g,#sum,#sw-f'))continue;if(n.data.trim()&&show(p)>.35)t+=n.data}return[t,[...DRAWN]]})()`;
// 画布上的字每一帧都重画，所以每段只记一次；一句话可能分几段画，甚至一个字一段，能用画过的那些段拼出来就算有
const pieced = (t, set) => { const ok = [true]; for (let i = 1; i <= t.length; i++) ok[i] = [...Array(i).keys()].some((j) => ok[j] && set.has(t.slice(j, i))); return ok[t.length]; };
export const lack = (c, k, style, got) => { const text = flat(got?.[0] || ''), drawn = new Set((got?.[1] || []).map(flat)); return must(c, k, style).filter((t) => !text.includes(flat(t)) && ![...drawn].some((x) => x.includes(flat(t))) && !pieced(flat(t), drawn)); };
// 命令行里写几个就只看几个：node look.mjs codex-3 b,h m
export const pick = (all, word) => {
  if (!word || word === 'all') return all;
  const list = word.split(','), no = list.filter((x) => !all.includes(x)); if (no.length) { console.log(`没有「${no.join('」「')}」，可以写：${all.join('、')}`); process.exit(2); } // 写错名字不能当成都过了
  return list;
};
export const pool = (jobs, n, fn) => Promise.all(Array.from({ length: n }, async () => { while (jobs.length) await fn(jobs.shift()); }));
