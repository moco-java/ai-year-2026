// 故意弄坏内容文件，看五种风格还放不放得完：只跳过坏的那页，或者换成文字版；不能空白、不能卡住。
// node broken.mjs [风格,风格|all] [w|m] [哪几种,逗号隔开] [截图目录]
import path from 'node:path';
import { start, end, open, pick, pool, read, js, sleep, STYLES, NAMES } from './chrome.mjs';

const [, , s, screen = 'w', only, out] = process.argv, ALL = read('b').order, mk = (f) => { const c = read('b'); f(c); return js(c); };
// 名字: [内容, 拿掉哪几页]。写 0 是一页都不该少，写 'plain' 是换成文字版
const CASES = {
  之最坏了: [mk((c) => { c.best.items = null; }), ['best']], 倒带是空的: [mk((c) => { c.rewind = {}; }), ['rewind']], 每周类型不对: [mk((c) => { c.weeks.weeks = 'x'; }), ['weeks']],
  中间三页连着坏: [mk((c) => { c.tokens = null; c.weeks = null; c.done = null; }), ['tokens', 'weeks', 'done']], 天数没了: [mk((c) => { delete c.days; c.order = c.order.filter((k) => k !== 'days'); }), ['days']],
  结尾坏了: [mk((c) => { c.ending = null; }), 0], 封面坏了: [mk((c) => { c.cover = null; }), 0], 顺序不是列表: [mk((c) => { c.order = {}; }), 0],
  倒带有十亿句: [mk((c) => { c.rewind.days[0][1] = 1e9; }), ['rewind']], 最长对话有负数: [mk((c) => { c.long.days = [1, -1]; }), ['long']], 最长对话一天有天文数字: [mk((c) => { c.long.days = [1e308]; }), ['long']],
  每周有六百多行: [mk((c) => { c.weeks.weeks = Array.from({ length: 641 }, () => [c.weeks.weeks[0][0], ...c.weeks.tools.map(() => 1)]); }), ['weeks']], 每周某行有六百多个数: [mk((c) => { c.weeks.weeks[1] = [c.weeks.weeks[1][0], ...Array(640).fill(1)]; }), ['weeks']],
  天数十亿: [mk((c) => { c.days.count = 1e9; }), ['days']], 同时干活十亿件: [mk((c) => { c.away.lanes = 1e9; }), ['away']], 总结图的格子没了: [mk((c) => { c.summary.best = null; c.summary.stats = [null, ...c.summary.stats]; }), 0],
  每页都坏: [mk((c) => { for (const k of c.order) c[k] = null; }), ALL.slice(1, -1)], 没有内容文件: [null, 'plain'], 内容文件写到一半: [js(read('b')).slice(0, 900), 'plain'],
};
const names = pick(Object.keys(CASES), only), styles = pick(STYLES, s), left = {}; let bad = 0; await start(12);
await pool(styles.flatMap((x) => names.map((k) => [x, k])), 4, async ([style, k]) => {
  const [content, gone] = CASES[k], p = await open({ style, content, screen }), seen = [], say = [];
  await p.until(`document.querySelector('#plain,#track>*')`, 12000); await sleep(1200);
  if (gone === 'plain') { const t = await p.ev(`document.querySelector('#plain')?.innerText||''`); if (!/内容没有加载出来/.test(t) || !/再运行一次/.test(t)) say.push(`没有换成文字版说明：${String(t).slice(0, 40)}`); } else {
    // 剩下的页按原来的顺序一页不落地走完，再往后翻能打开总结图
    const want = ALL.filter((x) => !(gone || []).includes(x)), order = (await p.ev('CONTENT.order')) || [];
    for (let i = 0; i <= want.length; i++) {
      const [n, plain, sum] = (await p.ev(`[+((/s=(\\d+)/.exec(location.hash)||[0,0])[1]),!!document.querySelector('#plain'),!!document.querySelector('#sum.on')]`)) || [-1, false, false];
      if (plain) { say.push('换成了文字版，本来只该跳过坏的那页'); break; } if (sum) break; seen.push(n); if (p.dead()) break; await p.key('ArrowRight'); await sleep(1200);
    }
    const got = seen.map((n) => order[n]).join(' '); if (got !== want.join(' ')) say.push(`该放 ${want.join(' ')}，实际放了 ${got}`); if (!(await p.ev(`!!document.querySelector('#sum.on')`))) say.push('最后没有出总结图');
  }
  if (out) await p.shot(path.join(out, `${style}-${k}.jpg`));
  say.push(...p.problems.filter((x) => /卡死|崩了|截图/.test(x))); for (const x of say) { bad++; console.log(`没过｜${NAMES[style]}｜${k}｜${x}`); }
  left[style] = (left[style] || 0) + 1; if (left[style] === names.length) console.log(`${NAMES[style]}：${names.length} 种坏法放完了`); await p.close();
});
console.log(bad ? `有 ${bad} 处没过` : '坏数据：都过了'); await end(bad ? 1 : 0);
