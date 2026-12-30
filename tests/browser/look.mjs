// 把虚构用户的内容放进五种风格，每一页放到快结束时检查：该有的字在不在、报错、联网、文字出界、互相压住、坏字、串了别人的数据。
// node look.mjs [风格,风格|all] [a～i,逗号隔开|all] [w|d|m] [截图目录]
import path from 'node:path';
import { start, end, open, pick, pool, read, js, sleep, STYLES, NAMES, FIXTURES, SCREENS, SEEN, lack } from './chrome.mjs';

const [, , s, k, screen = 'w', out] = process.argv, phone = SCREENS[screen][2];
// 进度：#track 每页一格，格子里第一个元素用 scaleX 表示这页放到哪了。快放完时当场暂停，免得等结果时翻页
const HOLD = (n) => `(()=>{const e=document.querySelector('#track')?.children[${n}]?.firstElementChild,m=e&&/scaleX\\(([\\d.e-]+)\\)/.exec(e.style.transform),p=[+((/s=(\\d+)/.exec(location.hash)||[0,0])[1]),m?+m[1]:-1];if(p[0]===${n}&&p[1]>.93)document.querySelector('#play')?.click();return p})()`;
const TEXT = `(()=>{const W=innerWidth,H=innerHeight,L=[],B=[];const seen=(e)=>{let o=1;for(;e&&e.nodeType===1;e=e.parentElement){const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden'||(e.clientWidth<=2&&e.clientHeight<=2&&s.overflow!=='visible'&&s.display!=='inline'))return 0;o*=+s.opacity}return o};
const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const s=n.data.trim(),p=n.parentElement;if(!s||/^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName)||p.closest('#sw-p,#sw-g,#sum,#tip,header,footer,#nav,#sw-f'))continue;if(seen(p)<.35)continue;const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();if(b.width<2||b.height<2)continue;L.push([s,b.left,b.top,b.right,b.bottom,parseFloat(getComputedStyle(p).fontSize),p])}
for(const [s,l,t,r,b]of L){if(l<-2||t<-2||r>W+2||b>H+2)B.push('出界：'+s.slice(0,24)+' ['+[l,t,r,b].map(Math.round)+']');if(/undefined|NaN|null|\\[object/.test(s))B.push('坏字：'+s.slice(0,30));if(/\\d,\\d{3}/.test(s))B.push('带逗号的数字：'+s.slice(0,30))}
for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++){const a=L[i],c=L[j];if([a,c].some(z=>getComputedStyle(z[6]).lineHeight==='0px'))continue;if(a[6].contains(c[6])||c[6].contains(a[6])||a[6].parentElement===c[6].parentElement&&a[5]>60)continue;const x=Math.min(a[3],c[3])-Math.max(a[1],c[1]),y=Math.min(a[4],c[4])-Math.max(a[2],c[2]);if(x>4&&y>Math.min(a[4]-a[2],c[4]-c[2])*.35)B.push('重叠：'+a[0].slice(0,14)+' × '+c[0].slice(0,14))}
for(const x of L.filter(x=>x[5]<${phone ? 12 : 14}).slice(0,4))B.push('字太小：'+x[0].slice(0,16)+' '+x[5].toFixed(0)+'px');return{text:L.map(x=>x[0]).join('\\n'),bad:B.slice(0,8)}})()`;
const words = (x, S = new Set()) => { if (typeof x === 'string') { if (x.length >= 5 && !/^\d+ 月 \d+ 日$/.test(x)) S.add(x); } else if (x && typeof x === 'object') Object.values(x).forEach((v) => words(v, S)); return S; };

const users = pick(FIXTURES, k), styles = pick(STYLES, s); let bad = 0, pages = 0; await start(20); const all = Object.fromEntries(FIXTURES.map((x) => [x, read(x)]));
// 只在另一份里有的话：出现了就是模板里写死了，或者串了数据
const others = Object.fromEntries(users.map((u) => { const own = JSON.stringify(all[u]); return [u, [...new Set(FIXTURES.filter((x) => x !== u).flatMap((x) => [...words({ first: all[x].first, end: all[x].ending, life: all[x].life, done: all[x].done?.items, trust: all[x].trust, long: all[x].long?.quote })]))].filter((t) => !own.includes(JSON.stringify(t).slice(1, -1)))]; }));
await pool(styles.flatMap((x) => users.flatMap((u) => all[u].order.map((name, n) => [x, u, n, name]))), 5, async ([style, u, n, name]) => {
  const p = await open({ style, content: js(all[u]), screen, page: n }), say = []; let at = [n, 0], best = 0; const t0 = Date.now(); pages++;
  while (Date.now() - t0 < 45000 && !p.dead()) { await sleep(120); at = (await p.ev(HOLD(n))) || [n, 0]; best = Math.max(best, at[1]); if (at[0] !== n || at[1] > .93) break; if (best <= 0 && Date.now() - t0 > 8000) { say.push('打开 8 秒还没动'); break; } }
  if (at[0] !== n) say.push(`跑到了第 ${at[0] + 1} 页`); else { const r = await p.ev(TEXT); if (!r) say.push('读不到文字'); else { say.push(...r.bad, ...lack(all[u], name, style, await p.ev(SEEN)).map((t) => `没看到这句：${t.slice(0, 30)}`)); for (const t of others[u]) if (r.text.includes(t)) say.push(`出现了别人的内容：${t.slice(0, 30)}`); } }
  if (out) await p.shot(path.join(out, `${style}-${u}-${String(n).padStart(2, '0')}-${name}.jpg`));
  for (const x of new Set([...say, ...p.problems])) { bad++; console.log(`没过｜${NAMES[style]}｜${u}｜第 ${n + 1} 页 ${name}｜${x}`); } await p.close();
});
console.log(`看了 ${pages} 页：${bad ? `有 ${bad} 处问题` : '没查出问题'}`); await end(bad ? 1 : 0);
