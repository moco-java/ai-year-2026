/* 页面兜底：五种风格共用，放在所有脚本最前面。
   模板要做两件事：第一帧画成功后调 GUARD.ok()；某一页报错就跳过那一页，全都放不了才调 GUARD.plain(错误)。
   动效起不来（没有 WebGL、内容文件没加载、脚本报错）时，换成纯文字版，内容一样不少。 */
(() => {
  let fine = false, down = false;
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; };
  const join = (...a) => (a.every((x) => x != null && x !== '') ? a.join(' ') : a.find((x) => x != null && x !== '')); // 数字和单位只剩一个就只放那一个
  // 每一页要显示的文字，缺什么就不显示什么
  const TEXT = {
    cover: (d) => [['h1', d.year], ['p', d.title]],
    rewind: (d) => [['small', d.first?.[0]], ['h2', d.first?.[1]], ...(d.outro || []).map((t) => ['p', t])],
    days: (d) => [['h2', d.line], ['p', d.sub], ...(d.notes || []).map((n) => ['p', n.text])],
    best: (d) => [['h2', d.line], ...(d.items || []).map((x) => ['p', x.filter(Boolean).join('　')])],
    tokens: (d) => [['p', d.line], ['h2', join(d.big, d.unit)], ['small', d.sub]],
    weeks: (d) => [['h2', d.modelLine], ...(d.models || []).filter((m) => m[0] && m[3] != null).map((m) => ['p', `${m[0]}　${m[3]}%`])],
    done: (d) => [['h2', d.line], ...(d.items || []).flatMap((x) => [['h3', x[0]], ['p', x[1]]])],
    long: (d) => [['p', d.line], ['h2', join(d.count, d.unit)], ['small', d.date], ['p', d.quote], ['p', d.sub], ['p', d.end]],
    life: (d) => [['small', d.date], ['h2', d.quote], ['p', d.line]],
    word: (d) => [['p', d.line], ['h2', d.text], ['p', d.sub], ...(d.quotes || []).map((q) => ['small', q.join('　')])],
    trust: (d) => [['p', d.line], ['small', d.first?.[0]], ['h3', d.first?.[1]], ['p', d.gap], ['small', d.then?.[0]], ['h3', d.then?.[1]]],
    away: (d) => [['h2', d.line], ['p', d.sub]],
    ending: (d) => [['p', d.thanks], ['p', d.line], ['h2', d.year], ['h3', d.wish]],
  };
  // 内容文件要是坏了，有的页会算到停不下来，报错都拦不住。所以内容一进来先把坏掉的页拿掉；正常生成的内容不会碰到
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const sum = (a, max, min = 0) => (Array.isArray(a) && a.length <= max && a.every((n) => Number.isFinite(n) && n >= min) ? a.reduce((x, y) => x + y, 0) : 0);
  const int = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
  const FINE = {
    rewind: (d) => d.total > 0 && d.total <= 1e6 && sum(d.days.map((x) => x[1]), 366) >= d.total && sum(d.days.map((x) => x[1]), 366) <= 1e6,
    days: (d) => int(d.count, 366) && sum(d.daily, 366) > 0 && Array.isArray(d.tokens) && d.tokens.length <= 366 && d.tokens.every((n) => n >= 0 && n < Infinity),
    weeks: (d) => d.weeks.length <= 54 && d.weeks.some((w) => sum(w.slice(1), 2) > 0) && d.weeks.every((w) => w.length === d.tools.length + 1 && w.slice(1).every((n) => n >= 0 && n < Infinity)),
    long: (d) => int(d.count, 1e6) && sum(d.days, 366, 1) > 0 && d.days.every((n) => int(n, 1e4)),
    away: (d) => d.total > 0 && d.total < 9000 && int(d.lanes, 12) && d.night.length <= 600 && d.night.every((n) => n.length === 4 && n[2] < d.lanes && n.every((v) => v >= 0 && v < Infinity) && n[0] < n[1]),
  };
  // 一条一条放出来的列表，多出来的不要：停留时间按条数算，几百条会在一页上停十几分钟
  const MOST = { rewind: { say: 80, outro: 6 }, days: { notes: 4 }, best: { items: 6 }, weeks: { models: 8 }, done: { items: 3 }, word: { quotes: 3 } };
  const tidy = (C) => {
    if (!isObj(C)) return undefined;
    const year = /^\d{4}/.exec(C.from)?.[0] || '2026';
    if (!isObj(C.cover)) C.cover = { year, title: '我的 AI 年度报告' };
    if (!isObj(C.ending)) C.ending = { thanks: '', year: String(+year + 1), wish: '愿新的一年，想做的事都有空做' };
    for (const k of Object.keys(TEXT)) { let ok = false; try { ok = isObj(C[k]) && (!FINE[k] || FINE[k](C[k])); } catch { /* 读都读不了，也算坏的 */ } if (!ok) delete C[k]; else for (const [f, n] of Object.entries(MOST[k] || {})) if (Array.isArray(C[k][f])) C[k][f] = C[k][f].slice(0, n); }
    if (isObj(C.summary)) { // 总结图：坏掉的那一格不放，别的照放
      const S = C.summary, rows = (a) => (Array.isArray(a) ? a.filter((x) => Array.isArray(x) && x.length === 3) : []);
      Object.assign(S, { stats: rows(S.stats), best: rows(S.best), done: Array.isArray(S.done) ? S.done.filter((x) => typeof x === 'string').slice(0, 3) : [] });
      for (const [k, n] of [['instead', 3], ['word', 2]]) if (S[k] != null && !(Array.isArray(S[k]) && S[k].length >= n)) delete S[k];
    } else delete C.summary;
    const order = [...new Set(Array.isArray(C.order) ? C.order : [])].filter((k) => TEXT[k] && C[k] && k !== 'cover' && k !== 'ending');
    C.order = ['cover', ...(order.length ? order : Object.keys(TEXT).filter((k) => C[k] && k !== 'cover' && k !== 'ending')), 'ending'];
    return C;
  };
  let content; Object.defineProperty(window, 'CONTENT', { configurable: true, get: () => content, set: (v) => { content = tidy(v); } });
  const plain = (why) => {
    if (down) return; down = true;
    if (why) console.warn('动效没能放出来，换成文字版：', why);
    const C = window.CONTENT, box = el('main'); box.id = 'plain';
    const css = el('style', '#plain{position:fixed;inset:0;z-index:2147483647;overflow:auto;background:#14141b;color:#f6f3ea;font:18px/1.7 "PingFang SC","Microsoft YaHei",sans-serif;text-align:center;padding:8vh 24px}#plain section{max-width:720px;margin:0 auto 12vh;overflow-wrap:anywhere}#plain h1{font-size:88px;line-height:1.1;margin:0}#plain h2{font-size:34px;line-height:1.4;margin:.3em 0}#plain h3{font-size:22px;margin:.6em 0 0}#plain p{margin:.35em 0}#plain small{opacity:.7}');
    if (C) for (const k of C.order) {
      const s = el('section'); try { for (const [tag, t] of TEXT[k](C[k])) if (t != null && t !== '') s.append(el(tag, t)); } catch { /* 这一页的内容不全，就放能放的 */ }
      if (s.childNodes.length) box.append(s);
    }
    if (!box.childNodes.length) box.append(el('h2', '内容没有加载出来'), el('p', '请再运行一次技能，重新生成页面。'));
    const put = () => { document.body.append(css, box); }; document.body ? put() : addEventListener('DOMContentLoaded', put);
  };
  addEventListener('error', (e) => { if (!fine && !(e.target instanceof HTMLImageElement)) plain(e.message || `${e.target?.src || ''} 没有加载`); }, true);
  addEventListener('unhandledrejection', (e) => { if (!fine) plain(e.reason); });
  // 页面看得见却 8 秒都没画出第一帧，也算起不来；标签页在后台时不计时
  let seen = 0; const timer = setInterval(() => { if (fine || down) return clearInterval(timer); if (document.visibilityState === 'visible' && (seen += 1) >= 8) plain('8 秒没有画出第一帧'); }, 1000);
  window.GUARD = { ok: () => { fine = true; }, plain, get down() { return down; } };
})();
