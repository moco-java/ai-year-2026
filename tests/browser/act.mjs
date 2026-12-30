// 像用户那样操作五种风格：自动放、按键、滚轮、手指滑、重播、换风格、总结图、勾选、保存图片；还有减少动画、显卡用不了的时候。
// node act.mjs [风格,风格|all] [w|d|m] [哪几项,逗号隔开]
import fs from 'node:fs';
import path from 'node:path';
import { start, end, open, pick, read, js, sleep, STYLES, NAMES, SEEN, lack } from './chrome.mjs';

const [, , s, screen = 'w', only] = process.argv, USER = 'b', C = read(USER), LAST = C.order.length - 1;
const visible = (q) => `(()=>{const e=document.querySelector('${q}');if(!e)return false;const r=e.getBoundingClientRect(),c=getComputedStyle(e);return r.width>0&&c.visibility!=='hidden'&&+c.opacity>.5})()`;
const click = (p, q) => p.ev(`(()=>{const e=document.querySelector('${q}');if(!e)return false;e.click();return true})()`);
// 真的用鼠标点一下。保存图片必须这样测：脚本触发的点击，浏览器会拦掉第二次下载
const tap = async (p, q) => { const at = await p.ev(`(()=>{const r=document.querySelector('${q}')?.getBoundingClientRect();return r&&r.width?[r.left+r.width/2,r.top+r.height/2]:null})()`); want(at, `找不到按钮 ${q}`); for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 }); };
const ready = (p) => p.until(`document.querySelector('#track>*')&&window.SW`);
const want = (ok, why) => { if (!ok) throw new Error(why); };
const saved = async (p, has, ms = 25000) => { for (const t0 = Date.now(); Date.now() - t0 < ms;) { const f = fs.readdirSync(p.downloads).find((x) => x.endsWith('.jpg') && has.test(x)); if (f && fs.statSync(path.join(p.downloads, f)).size) return f; await sleep(200); } return ''; };
const jpg = (f) => { const b = fs.readFileSync(f); return b.length > 20000 && b[0] === 0xff && b[1] === 0xd8 && b.at(-1) === 0xd9; };
const size = (f) => { const b = fs.readFileSync(f); for (let i = 2; i < b.length;) { if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); } return []; };
// 暂停着翻到下一页，那页会直接是出完的样子，字一句都不该少
const next = async (p, style, why) => { await click(p, '#play'); await sleep(300); const n = await p.at() + 1; await p.key('ArrowRight'); await p.until(`/s=${n}\\b/.test(location.hash)`, 3000); await sleep(1800); await whole(p, n, style, why); return n; };
const BAR = (n) => `+(/scaleX\\(([\\d.e-]+)/.exec(document.querySelector('#track').children[${n}].firstElementChild.style.transform)||[0,0])[1]`;
const whole = async (p, n, style, why) => { const m = lack(C, C.order[n], style, await p.ev(SEEN)); want(!m.length, `${why}，缺「${m.join('」「')}」`); };
// 不真的下载，把要存的图留在页面里
const GRAB = `window.GOT=[];{const f=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(!this.download)return f.call(this);fetch(this.href).then(x=>x.blob()).then(b=>{const r=new FileReader();r.onload=()=>GOT.push([this.download,r.result]);r.readAsDataURL(b)})}}`;
// 两张图是不是同一个样子：都缩到很小，比平均差多少（0～255）
const DIFF = (a, b) => `(async()=>{const g=async(u)=>{const i=new Image();i.src=u;await i.decode();const c=document.createElement('canvas');c.width=144;c.height=144;const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(i,0,0,144,144);return x.getImageData(0,0,144,144).data},a=await g('${a}'),b=await g('${b}');let s=0;for(let k=0;k<a.length;k++)if(k%4<3)s+=Math.abs(a[k]-b[k]);return s/(144*144*3)})()`;
const differ = async (p, f, q) => { const box = await p.ev(`(()=>{const r=document.querySelector('${q}').getBoundingClientRect();return{x:r.left,y:r.top,width:r.width,height:r.height}})()`), shot = (await p.send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 } })).data;
return p.ev(DIFF(`data:image/png;base64,${shot}`, `data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}`)); };
const sum = async (p) => { await click(p, '#sv-g'); want(await p.until(`document.querySelector('#sum.on')`), '总结图没打开'); };

const ACTS = {
  自己往下放: async (go) => { const p = await go({}); await ready(p); want(await p.until(`/s=1\\b/.test(location.hash)`, 40000), '等了 40 秒，第一页没有自动翻到第二页'); return p; },
  暂停就停住: async (go) => { const p = await go({ page: 3 }); await ready(p); await click(p, '#play'); await sleep(1800); /* 翻页的过渡会先走完再停 */ const bar = `document.querySelector('#track').children[3].firstElementChild.style.transform`, a = await p.ev(bar); await sleep(1500); want(a === await p.ev(bar), '按了暂停，进度还在走'); await click(p, '#play'); want(await p.until(`${bar}!==${JSON.stringify(a)}`, 4000), '再按一下没有接着放'); return p; },
  自己放到最后: async (go) => { // 约两分钟：一页不落、按顺序，最后停住不动，出「看总结图」
    const p = await go({}), seen = []; await ready(p);
    for (const t0 = Date.now(); Date.now() - t0 < 200000 && seen.at(-1) !== LAST;) { const n = await p.at(); if (seen.at(-1) !== n) seen.push(n); await sleep(250); }
    want(seen.join() === C.order.map((_, n) => n).join(), `放过的页是 ${seen.map((n) => n + 1).join(' ')}`); want(await p.until(visible('#sv-g'), 20000), '放完没有出「看总结图」'); await sleep(4000); want(await p.at() === LAST, '放完以后又自己翻走了'); return p;
  },
  暂停时翻过去直接是出完的样子: async (go, style) => {
    const p = await go({ page: 2 }); await ready(p); await click(p, '#play'); await sleep(300); await p.key('ArrowRight'); want(await p.until(`/s=3\\b/.test(location.hash)`, 3000), '暂停时按右键没有翻页'); await sleep(1600); await whole(p, 3, style, '暂停时翻过去，这一页没有出完');
    await sleep(9000); want(await p.at() === 3, '暂停着自己翻走了'); await click(p, '#play'); await sleep(500); const a = await p.ev(BAR(3)); want(a < 0.4, `再按播放，没有从这一页开头放，进度已经是 ${a}`);
    want(await p.until(`${BAR(3)}>${a}`, 4000), '再按播放没有动'); return p;
  },
  暂停时重播也会开始放: async (go) => { const p = await go({ page: 4 }); await ready(p); await click(p, '#play'); await sleep(300); await click(p, '#replay'); want(await p.until(`!/s=[1-9]/.test(location.hash)`, 5000), '没有回到第一页'); want(await p.until(`${BAR(0)}>.05`, 6000), '回到第一页以后没有开始放'); return p; },
  系统开了减少动画: async (go, style) => {
    const p = await go({ page: 3, still: true }); await ready(p); await sleep(1500); await whole(p, 3, style, '这一页没有直接出完'); await sleep(12000); want(await p.at() === 3, '还是自己翻页了');
    await p.key('ArrowRight'); want(await p.until(`/s=4\\b/.test(location.hash)`, 3000), '按右键翻不了页'); await sleep(1200); await whole(p, 4, style, '翻过去的那页没有直接出完'); return p;
  },
  触控板的惯性只翻一页: async (go) => { const p = await go({ page: 2 }); await ready(p); await sleep(800); for (let v = 90; v > 1; v *= 0.84) { await p.wheel(v); await sleep(16); } await sleep(1300); want(await p.at() === 3, `滑一下，停在了第 ${await p.at() + 1} 页，该是第 4 页`); return p; },
  面板开着时不翻页: async (go) => { const p = await go({ page: 2 }); await ready(p); await click(p, '#sw-b'); want(await p.until(visible('#sw-p')), '面板没打开'); await p.wheel(120); await sleep(14000); want(await p.at() === 2, `面板开着，翻到了第 ${await p.at() + 1} 页`); want(await p.ev(visible('#sw-p')), '面板自己关了'); return p; },
  手指滑一下翻一页: async (go) => {
    const p = await go({ page: 2, screen: 'm' }); await ready(p); await sleep(800); await p.swipe(-220); await sleep(1500); want(await p.at() === 3, `往左滑一下，到了第 ${await p.at() + 1} 页，该是第 4 页`);
    await p.swipe(220); await sleep(1500); want(await p.at() === 2, `往右滑一下，到了第 ${await p.at() + 1} 页，该是第 3 页`); return p;
  },
  显卡用不了: async (go, style) => {
    const p = await go({ page: 2, before: `{const f=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...a){return/webgl/.test(k)?null:f.call(this,k,...a)}}` });
    await ready(p); await sleep(1500); const n = await next(p, style, '没有显卡，这一页的字不全'); await tap(p, '#sv-b'); want(await saved(p, new RegExp(`-${NAMES[style]}-第${n + 1}页`)), '没有显卡时存不了图');
    for (let i = n; i < LAST; i++) { await p.key('ArrowRight'); await sleep(900); } want(await p.at() === LAST, `没走到最后，停在第 ${await p.at() + 1} 页`); await sleep(2500); await sum(p); return p;
  },
  放到一半显卡掉线: async (go, style) => {
    const p = await go({ page: 2, before: `{window.GPU=[];const f=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...a){const c=f.call(this,k,...a);if(c&&/webgl/.test(k)&&!GPU.includes(c))GPU.push(c);return c}}` });
    await ready(p); await sleep(1500); const had = await p.ev(`GPU.map(g=>g.getExtension('WEBGL_lose_context')?.loseContext()).length`); if (/flow|candy/.test(style)) want(had, '这种风格应该用到显卡，检查没起作用');
    await sleep(1500); const n = await next(p, style, '显卡掉线以后，这一页的字不全'); for (let i = n; i < LAST; i++) { await p.key('ArrowRight'); await sleep(900); } want(await p.at() === LAST, `没走到最后，停在第 ${await p.at() + 1} 页`); await sleep(2500); await sum(p); return p;
  },
  左右键翻页: async (go) => { const p = await go({ page: 2 }); await ready(p); await sleep(500); await p.key('ArrowRight'); want(await p.until(`/s=3\\b/.test(location.hash)`, 3000), '右键没有往后翻'); await sleep(900); await p.key('ArrowLeft'); want(await p.until(`/s=2\\b/.test(location.hash)`, 3000), '左键没有往前翻'); return p; },
  滚轮一次翻一页: async (go) => { const p = await go({ page: 2 }); await ready(p); await sleep(800); await p.wheel(120); want(await p.until(`/s=3\\b/.test(location.hash)`, 3000), '往下滚没有翻页'); await sleep(1500); want(await p.at() === 3, `滚一下翻了不止一页，到了第 ${await p.at() + 1} 页`); await p.wheel(-120); want(await p.until(`/s=2\\b/.test(location.hash)`, 3000), '往上滚没有往回翻'); return p; },
  重播从头开始: async (go) => { const p = await go({ page: 6 }); await ready(p); await sleep(500); await click(p, '#replay'); want(await p.until(`!/s=[1-9]/.test(location.hash)`, 5000), '重播没有回到第一页'); return p; },
  换风格从第一页重新放: async (go, style) => { const p = await go({ page: 5 }); await ready(p); await click(p, '#sw-b'); want(await p.until(visible('#sw-p')), '面板没打开'); const n = STYLES.indexOf(style), to = STYLES[(n + 1) % STYLES.length]; await p.ev(`document.querySelectorAll('#sw-p button')[${(n + 1) % STYLES.length}].click()`); want(await p.until(`location.pathname.endsWith('/${to}.html')&&document.querySelector('#track>*')`, 12000), `没有换到${NAMES[to]}`); want(await p.at() === 0, `换过去到了第 ${await p.at() + 1} 页，不是第 1 页`); want(await p.until(`/s=1\\b/.test(location.hash)`, 30000), '换过去以后没有自己往下放'); return p; },
  首页提示能换风格: async (go) => { const p = await go({ query: '' }); await ready(p); want(await p.until(`document.querySelector('#sw-g')`, 8000), '首页没有出换风格的提示'); want(await p.until(`!document.querySelector('#sw-g')`, 15000), '提示一直不消失'); return p; },
  从别的风格过来不再提示: async (go) => { const p = await go({}); await ready(p); await sleep(3600); want(!(await p.ev(`!!document.querySelector('#sw-g')`)), '换过来又提示了一遍'); return p; },
  最后一页能打开总结图: async (go) => { const p = await go({ page: LAST }); await ready(p); want(await p.until(visible('#sv-g'), 15000), '最后一页没有出「看总结图」'); await p.key('ArrowRight'); want(await p.until(`document.querySelector('#sum.on')`, 3000), '最后一页再往后翻，没有打开总结图'); await p.key('Escape'); want(await p.until(`!document.querySelector('#sum.on')`, 3000), '按 Esc 没有关掉总结图'); return p; },
  总结图里内容放得下: async (go) => { const p = await go({ page: LAST }); await ready(p); await sum(p); await sleep(1200); const r = await p.ev(`(()=>{const c=document.querySelector('#sum .sum').getBoundingClientRect(),v=document.querySelector('#sum .hold').getBoundingClientRect(),o=[];for(const e of document.querySelectorAll('#sum .sum b,#sum .sum span,#sum .sum p')){const b=e.getBoundingClientRect();if(b.width&&(b.right>c.right+1||b.bottom>c.bottom+1||b.left<c.left-1))o.push(e.textContent.slice(0,16))}return{o,out:v.left<0||v.top<0||v.right>innerWidth+1||v.bottom>innerHeight+1}})()`); want(!r.out, '总结图比屏幕大'); want(!r.o.length, `总结图里有字出界：${r.o.join('、')}`); return p; },
  勾选跟着换风格走: async (go, style) => {
    const p = await go({ page: LAST }); await ready(p); await sum(p); const state = `[...document.querySelectorAll('#sum [data-t]')].map(x=>x.dataset.t+x.checked).join()`;
    await p.ev(`(()=>{for(const t of['nod','cost'])document.querySelector('#sum [data-t='+t+']').click()})()`); const a = await p.ev(state); want(/nodfalse/.test(a) && /costtrue/.test(a), `勾选没有变：${a}`);
    const n = (STYLES.indexOf(style) + 1) % STYLES.length; await click(p, '#sum [data-a=style]'); await p.until(visible('#sw-p')); await p.ev(`document.querySelectorAll('#sw-p button')[${n}].click()`);
    want(await p.until(`location.pathname.endsWith('/${STYLES[n]}.html')&&document.querySelector('#sum.on')`, 12000), '换过去总结图没有接着开'); const b = await p.ev(state); want(a === b, `换过去勾选变了：${a} → ${b}`); return p;
  },
  藏掉的内容不会又冒出来: async (go, style) => { // 勾掉两项、加上费用 → 连换两种风格 → 存图 → 关掉再开
    const p = await go({ page: LAST }); await ready(p); await sum(p); const S = C.summary, see = `document.querySelector('#sum .sum').innerText`;
    const right = async (when) => { const t = await p.ev(see); for (const x of [...S.done, S.doneTitle, S.best.find((b) => b[0] === '最晚的一次')[1]]) want(!t.includes(x), `${when}，藏掉的「${x}」又出来了`); for (const x of [S.cost, S.instead[1], S.word[0], S.wish]) want(t.includes(x), `${when}，「${x}」没了`); };
    await p.ev(`(()=>{for(const t of['nod','nol','cost'])document.querySelector('#sum [data-t='+t+']').click()})()`); await right('勾完'); let k = STYLES.indexOf(style);
    for (const when of ['换一次风格', '换两次风格']) { k = (k + 1) % STYLES.length; await click(p, '#sum [data-a=style]'); await p.until(visible('#sw-p')); await p.ev(`document.querySelectorAll('#sw-p button')[${k}].click()`); want(await p.until(`location.pathname.endsWith('/${STYLES[k]}.html')&&document.querySelector('#sum.on')`, 12000), `${when}，总结图没有接着开`); await sleep(1200); await right(when); }
    await tap(p, '#sum [data-a=save]'); const f = await saved(p, new RegExp(`^2026-年度总结-${NAMES[STYLES[k]]}.*\\.jpg$`)); want(f, '没有存下图片'); let d; for (let i = 0; i < 8 && !(d < 9); i++) { await sleep(i * 300); d = await differ(p, path.join(p.downloads, f), '#sum .sum'); } want(d < 9, `存下来的图和屏幕上的不一样，差 ${d.toFixed(1)}`);
    await p.key('Escape'); await p.until(`!document.querySelector('#sum.on')`, 3000); await click(p, '#sv-g'); await sleep(600); await right('关掉再打开'); return p;
  },
  只有凌晨那一句也能藏: async (go) => {
    const c = read(USER); delete c.summary.instead; c.summary.best = c.summary.best.filter((b) => b[0] === '最晚的一次'); const at = c.summary.best[0][1], p = await go({ page: LAST, content: js(c) }); await ready(p); await sum(p); const see = `document.querySelector('#sum .sum').innerText`;
    want((await p.ev(see)).includes(at), '默认应该放上最晚的一次'); want(await click(p, '#sum [data-t=nol]'), '没有可以勾掉的地方'); want(!(await p.ev(see)).includes(at), '勾掉了还在'); return p;
  },
  从头再看: async (go) => { const p = await go({ page: LAST }); await ready(p); await sum(p); await click(p, '#sum [data-a=again]'); want(await p.until(`!document.querySelector('#sum.on')&&!/s=[1-9]/.test(location.hash)&&document.querySelector('#track>*')`, 8000), '没有回到第一页'); return p; },
  保存这一页: async (go, style) => { const p = await go({ page: 2 }); await ready(p); await tap(p, '#sv-b'); const f = await saved(p, new RegExp(`^2026-${NAMES[style]}-第3页\\.jpg$`)); want(f, '没有存下图片，或者文件名不对'); want(jpg(path.join(p.downloads, f)), '存下来的不是一张完整的图'); return p; },
  刚翻到就存也是完整的: async (go, style) => { // 动效还没播就点，存下来的也是放完的样子；连点两下只存一张
    const p = await go({ page: 8, before: GRAB }); await ready(p); await sleep(700); const N = 9; await p.key('ArrowRight'); await p.until(`/s=${N}\\b/.test(location.hash)`, 3000);
    const early = await p.ev(`(async()=>{const b=document.querySelector('#sv-b');b.click();b.click();await new Promise(r=>setTimeout(r,6000));return GOT.map(x=>x[1])})()`); want(early?.length === 1, `连点两下存了 ${early?.length} 张`);
    const q = await go({ page: 8, before: GRAB }); await ready(q); await next(q, style, '暂停时翻过去，字不全'); const late = await q.ev(`(async()=>{document.querySelector('#sv-b').click();await new Promise(r=>setTimeout(r,6000));return GOT[0]?.[1]})()`);
    const d = await q.ev(DIFF(early[0], late)); want(d < 9, `刚翻到就存的和放完再存的不一样，差 ${d?.toFixed?.(1)}`); await p.close(); return q;
  },
  存图失败能再试: async (go, style) => { // 头一次编不出图：说一声，按钮还能按，再按就好
    const p = await go({ page: 9, before: `{const f=HTMLCanvasElement.prototype.toBlob;let n=0;HTMLCanvasElement.prototype.toBlob=function(cb,...a){return n++?f.call(this,cb,...a):cb(null)}}` }); await ready(p); await tap(p, '#sv-b'); want(await p.until(`/没保存成功/.test(document.querySelector('#sv-t')?.textContent)`, 15000), '失败了没有说');
    want(!(await p.ev(`document.querySelector('#sv-b').disabled`)), '按钮按不动了'); await click(p, '#play'); const n = await p.at(); await tap(p, '#sv-b'); want(await saved(p, new RegExp(`^2026-${NAMES[style]}-第${n + 1}页`)), '再按一次还是没存下来'); return p;
  },
  保存总结图: async (go, style) => { const p = await go({ page: LAST }); await ready(p); await sum(p); await sleep(900); await tap(p, '#sum [data-a=save]'); const f = await saved(p, new RegExp(`^2026-年度总结-${NAMES[style]}\\.jpg$`)); want(f, '没有存下图片，或者文件名不对'); want(jpg(path.join(p.downloads, f)), '存下来的不是一张完整的图'); const s = size(path.join(p.downloads, f)); want(s.join('×') === '1440×1920', `图的大小是 ${s.join('×')}`); return p; },
};
const names = pick(Object.keys(ACTS), only), styles = pick(STYLES, s); let bad = 0; await start(30);
for (const style of styles) {
  const jobs = names.slice(), miss = [];
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) { const k = jobs.shift(); let p; const go = async (o) => (p = await open({ style, content: js(C), screen, ...o }));
    try { await ACTS[k](go, style); if (p.problems.length) throw new Error(p.problems.join('；')); } catch (e) { miss.push(`没过｜${NAMES[style]}｜${k}｜${e.message}`); } await p?.close(); } }));
  bad += miss.length; for (const m of miss) console.log(m); console.log(`${NAMES[style]}：${names.length - miss.length} / ${names.length} 项通过`);
}
console.log(bad ? `有 ${bad} 项没过` : '操作：都过了'); await end(bad ? 1 : 0);
