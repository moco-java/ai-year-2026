/* 保存图片 + 总结图：五版共用，由 styles.js 带进来。不联网、不带外部库。
   做法：把当前页面原样抄一份（画布转成图片，动画停在此刻），放进 SVG 里画成 JPG。 */
(() => {
  const $ = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const DOWN = '<svg viewBox="0 0 20 20" width="1.15em" height="1.15em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3v9M6 8.5l4 4 4-4M3.5 16.5h13"/></svg>';

  // ---------- 五种风格的配色和字体 ----------
  const SKIN = {
    'codex-3': { bg: '#08080a', back: '#141419', fg: '#f7f7f2', sub: '#a9a9b0', num: '"Helvetica Neue",Arial,sans-serif', nw: 800, c: ['#fff', '#c8ff2e', '#83facf'], heat: ['#ffffff17', '#2f5d4d', '#4fa384', '#83facf', '#c8ff2e'], line: '#ffffff26', word: '#c8ff2e' },
    'codex-1': { bg: 'linear-gradient(#0c1244,#232763)', back: '#090d33', fg: '#fff5dc', sub: '#c3c0e4', num: 'Baskerville,Georgia,"Times New Roman",serif', nw: 500, c: ['#ffe4a0', '#ffe4a0', '#ffe4a0'], heat: ['#ffffff17', '#6f6a8f', '#b39c86', '#ffd684', '#fff4c8'], line: '#ffffff2e', word: '#ffe4a0' },
    'codex-2': { bg: '#f2e8d2', back: '#ee4f37', fg: '#211f24', sub: '#6d6459', num: '"Helvetica Neue",Arial,sans-serif', nw: 900, c: ['#1745da', '#f2432a', '#1745da'], heat: ['#dccfb4', '#a9b7ea', '#6c86e4', '#1745da', '#f2432a'], line: '#211f2430', word: '#f2432a' },
    'claude-2': { bg: '#ff4a2b', back: '#1c2b6b', fg: '#fff1dc', sub: '#fff1dc', num: 'Fat,"PingFang SC","Microsoft YaHei",sans-serif', nw: 900, c: ['#ff4a2b', '#1c2b6b', '#0d8a5c'], heat: ['#ffffff24', '#8fa0ea', '#ffaec4', '#ffc62e', '#ff4a2b'], line: '#0000', word: '#ffc62e' },
    'claude-3': { bg: 'linear-gradient(#ffeedd,#ffdfe9)', back: '#f7b9cd', fg: '#4a2140', sub: '#8a5f7d', num: '"Yuanti SC","YouYuan","PingFang SC","Microsoft YaHei",sans-serif', nw: 900, c: ['#f0386e', '#f5891f', '#1fb57d'], heat: ['#4a214014', '#8fe0c0', '#5cc8f0', '#ffa63d', '#f0386e'], line: '#0000', word: '#8a4be0' },
  };

  const css = `
#sv-b svg,#sum .side svg{flex:none;width:1.15em;height:1.15em}
#sv-b{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:clamp(36px,2.8vw,46px);padding:0 1.05em;border-radius:99px;border:1.5px solid currentColor;background:none;color:inherit;font:600 clamp(14px,1.12vw,18px)/1 "PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:0;white-space:nowrap;cursor:pointer;margin:0;pointer-events:auto}
#sw-f.float #sv-b{border:0;background:var(--sb);color:var(--sf);box-shadow:0 4px 14px #0003}
#sv-b:disabled{opacity:.6}
@media(max-width:600px){#sv-b{width:34px;height:34px;padding:0;font-size:15px}#sv-b span{display:none}}
#sv-g{position:fixed;z-index:19;right:max(22px,4.5vw);bottom:15vh;display:inline-flex;align-items:center;gap:.5em;height:auto;width:auto;padding:.8em 1.25em;border:0;border-radius:99px;background:var(--go);color:var(--gf);font:600 clamp(16px,1.5vw,23px)/1 "PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:0;cursor:pointer;box-shadow:0 10px 30px #0004;pointer-events:auto;transition:opacity .4s,translate .4s;scale:1}
#sv-g:not(.on){opacity:0;translate:0 14px;pointer-events:none;visibility:hidden}
@media(max-width:600px){#sv-g{right:50%;translate:50% 0;bottom:14.5vh}#sv-g:not(.on){translate:50% 14px}}
#sv-t{position:fixed;z-index:120;left:50%;bottom:9vh;transform:translateX(-50%);padding:.75em 1.2em;border-radius:99px;background:#17181ceb;color:#fff;font:500 16px/1.3 "PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:0;white-space:nowrap;pointer-events:none;transition:opacity .25s}
#sum{position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;gap:clamp(28px,5vw,84px);background:var(--back);font-family:"PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:0;user-select:none;-webkit-user-select:none;cursor:default}
#sum.on{display:flex}
#sum .hold{flex:none;position:relative;width:calc(540px*var(--k));height:calc(720px*var(--k));box-shadow:0 30px 80px #0007;border-radius:calc(22px*var(--k));overflow:hidden}
#sum .hold .sum{position:absolute;left:0;top:0;transform:scale(var(--k));transform-origin:0 0}
#sum .side{display:flex;flex-direction:column;gap:14px;width:236px;color:var(--bf)}
#sum .side h2{font-size:26px;font-weight:600;line-height:1.35;margin:0 0 4px}
#sum .side button{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:9px;height:50px;border-radius:99px;font-size:17px;font-weight:600;cursor:pointer;border:1.5px solid currentColor}
#sum .side button.main{background:var(--go);color:var(--gf);border-color:transparent;height:56px;font-size:18px}
#sum .side button:focus-visible,#sum .side input:focus-visible,#sv-b:focus-visible,#sv-g:focus-visible{outline:3px solid var(--go);outline-offset:3px}
#sum .side label{display:flex;align-items:center;gap:10px;font-size:16px;cursor:pointer;min-height:32px}
#sum .side input{width:20px;height:20px;margin:0;accent-color:var(--go)}
@media(max-aspect-ratio:1/1){#sum{flex-direction:column;gap:16px}#sum .side{width:calc(540px*var(--k));display:grid;grid-template-columns:1fr 1fr;gap:10px 12px}#sum .side h2{display:none}#sum .side button{height:44px;font-size:15px}#sum .side button.main{grid-column:1/-1;height:48px;font-size:17px;order:-1}#sum .side label{font-size:14px}}
.sum,.sum *{box-sizing:border-box;margin:0;padding:0}
.sum{width:540px;height:720px;position:relative;overflow:hidden;display:flex;flex-direction:column;font-family:"PingFang SC","Microsoft YaHei",sans-serif;font-size:15px;line-height:1.3;letter-spacing:0;text-align:left}
.sum .art{width:540px;height:212px;object-fit:cover;object-position:50% 40%;flex:none;display:block}
.sum .veil{position:absolute;left:0;top:142px;width:540px;height:71px}
.sum .in{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:space-between;padding:4px 30px 20px}
.sum .st{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
.sum .st b{display:block;font-size:var(--n,46px);line-height:1;white-space:nowrap;font-variant-numeric:lining-nums}
.sum .st b i{font:600 .36em/1 "PingFang SC","Microsoft YaHei",sans-serif;margin-left:.22em;letter-spacing:0}
.sum .st span,.sum .be span{display:block;font-size:15px;opacity:.92}.sum .st span{margin-top:8px}
.sum .he{display:grid;grid-template-rows:repeat(7,1fr);grid-auto-flow:column;grid-auto-columns:1fr;gap:1.7px;width:480px;height:63px}
.sum .he i{border-radius:1.8px;display:block}
.sum .be{display:grid;grid-template-columns:1fr 1fr;gap:9px 24px}
.sum .be b{font-size:20px;font-weight:600;white-space:nowrap}.sum .be b em{font-style:normal;font-weight:500;font-size:16px;margin-left:.45em}
.sum .wo{display:flex;gap:26px;align-items:center;padding-top:14px}
.sum .wo .w{flex:none;max-width:250px}.sum .wo .w b{display:block;font-size:46px;line-height:1.1;font-weight:800;white-space:nowrap}.sum .wo .w span{font-size:14px;white-space:nowrap}
.sum .wo .d{flex:1;min-width:0}.sum .wo .d span{font-size:15px;display:block;margin-bottom:3px}.sum .wo .d p{font-size:17px;font-weight:600;line-height:1.42;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sum .ft{display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:space-between;align-items:baseline;font-size:15.5px}.sum .ft b{font-size:18px;font-weight:600}
.sum .nod .wo .d,.sum.nod .wo .d{display:none}.sum.nod .wo .w{display:flex;max-width:none;align-items:baseline;gap:16px}.sum.nod .wo .w b{font-size:58px}.sum.nod .wo .w span{font-size:17px}
.sum .co{display:none}.sum.cost .co{display:block;flex:0 0 100%;font-size:13px;opacity:.85}.sum .ti{font-size:21px;font-weight:700;line-height:1.2}.sum .mo{position:relative;height:17px;width:480px;font-size:12px;line-height:17px;opacity:.75}.sum .mo span{position:absolute;top:0}
.sum.now.nod .wo{display:none}/* 没有年度词、也不放做成的事：整块不出 */
.sum .late1,.sum.nol .late0{display:none}.sum.nol .late1{display:block}
/* 积木：每一段是一整块颜色 */
.k-claude-2 .art{height:196px;object-position:50% 62%}.k-codex-2 .art{object-position:50% 92%}.k-codex-1 .art{object-position:50% 50%}.k-codex-1 .veil{top:184px;height:29px}.k-claude-2 .in{padding:0;justify-content:stretch}.k-codex-2 .veil{top:200px;height:13px}.k-claude-2 .veil{display:none}
.k-claude-2 .st{background:#ffc62e;color:#1c2b6b;padding:8px 26px 10px;flex:none}
.k-claude-2 .hb{background:#1c2b6b;color:#fff1dc;padding:10px 30px 5px}.k-claude-2 .ti{background:#ffc62e;color:#1c2b6b;padding:12px 28px 0;flex:none}.k-claude-3 .mo{width:460px;margin:0 auto}
.k-claude-2 .be{background:#ffaec4;color:#1c2b6b;padding:10px 30px;flex:1.1;align-content:center}
.k-claude-2 .wo{background:#0d8a5c;color:#fff1dc;padding:8px 30px;flex:1}.k-claude-2 .wo .w b{font-family:Fat,"PingFang SC","Microsoft YaHei",sans-serif}
.k-claude-2 .ft{background:#fff1dc;color:#1c2b6b;padding:8px 30px}
/* 软糖：数字装在白色小糖块里 */
.k-claude-3 .in{padding:0 24px 16px}.k-claude-3 .he{width:460px;margin:0 auto}
.k-claude-3 .st{gap:10px}.k-claude-3 .st div{flex:1 1 auto;background:#ffffffb8;border-radius:20px;padding:10px 15px 9px;box-shadow:0 6px 16px #f0386e1f}
.k-claude-3 .be{background:#ffffff8c;border-radius:20px;padding:10px 18px}
.k-claude-3 .wo{padding-top:0}.k-claude-3 .wo .w b{font-family:"Yuanti SC","YouYuan","PingFang SC","Microsoft YaHei",sans-serif}
.k-codex-1 .st b{letter-spacing:-.01em}.k-codex-1 .wo .w b,.k-codex-1 .ft b{font-family:"Songti SC","STSong","SimSun",serif}
.k-codex-2 .st b,.k-codex-3 .st b{letter-spacing:-.045em}.k-codex-2 .st b i,.k-codex-3 .st b i{letter-spacing:0}
`;
  const style = document.createElement('style'); style.textContent = css + ({ 'claude-2': '@media(max-width:600px){#sv-g{bottom:18.5vh}}', 'codex-2': '@media(max-width:600px){#sv-g{bottom:40vh}}' }[window.SW_F] || ''); document.head.append(style);

  // ---------- 把一块画面变成 JPG ----------
  async function toJPG(svgBody, W, H, k) {
    const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${svgBody}</foreignObject></svg>`)}`;
    const im = new Image(); im.src = src; await im.decode();
    const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k); const g = c.getContext('2d');
    g.drawImage(im, 0, 0, c.width, c.height); await wait(80); g.drawImage(im, 0, 0, c.width, c.height); // Safari 第一次画不出里面的图片
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('没有生成图片'))), 'image/jpeg', 0.95));
  }
  const xml = (n) => new XMLSerializer().serializeToString(n);
  const wrap = (cssText, body, W, H, cls = '') => `<html xmlns="http://www.w3.org/1999/xhtml" style="display:block;position:relative;width:${W}px;height:${H}px;overflow:hidden"><head>${xml(Object.assign(document.createElement('style'), { textContent: cssText }))}</head>${body}</html>`;
  const sheets = () => [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n') + '\n*,*:before,*:after{animation:none!important;transition:none!important}';
  const HIDE = '#sw-f,#sw-p,#sw-g,#sw-w,#sv-g,#sv-t,#sum,#nav,footer,header #num,script,#tip';
  const KEEP = ['opacity', 'transform', 'translate', 'scale', 'rotate', 'filter', 'clip-path', 'visibility', 'stroke-dashoffset'];
  const BOX = ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'display', 'z-index', 'mix-blend-mode', 'object-fit', 'margin'];
  async function page() {
    const W = innerWidth, H = innerHeight, body = document.body, copy = body.cloneNode(true);
    const A = body.querySelectorAll('*'), B = copy.querySelectorAll('*'), skip = new Set(body.querySelectorAll(HIDE.split(',').map((x) => `${x},${x} *`).join(',')));
    for (let n = 0; n < A.length; n++) {
      if (skip.has(A[n]) || !B[n].style) continue; const s = getComputedStyle(A[n]);
      for (const p of KEEP) { const v = s.getPropertyValue(p); if (v && !(v === 'none' && !B[n].style.getPropertyValue(p) && !A[n].getAnimations().length)) B[n].style.setProperty(p, v, 'important'); }
      if (A[n].tagName === 'CANVAS') {
        const im = document.createElement('img'); im.src = A[n].toDataURL('image/png'); if (A[n].id) im.id = A[n].id; im.className = A[n].className;
        for (const p of [...BOX, ...KEEP]) im.style.setProperty(p, s.getPropertyValue(p)); B[n].replaceWith(im);
      }
    }
    copy.querySelectorAll(HIDE).forEach((x) => x.remove());
    copy.style.cssText += `;width:${W}px;height:${H}px;position:relative;overflow:hidden`;
    copy.style.background ||= getComputedStyle(body).background;
    return toJPG(wrap(sheets(), xml(copy), W, H), W, H, Math.max(2, Math.min(3, 1080 / Math.min(W, H))));
  }
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.addEventListener('click', (e) => e.stopPropagation()); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }

  addEventListener('DOMContentLoaded', () => {
    if (!window.SW || !window.CONTENT) return; // 内容没加载出来，guard.js 会换成文字版
    const { me, bar, at, still, panel, opened } = window.SW, C = window.CONTENT, K = SKIN[me.f], S = { stats: [], best: [], done: [], ...C?.summary }, YEAR = C?.cover?.year || C?.from?.slice(0, 4) || '', root = document.documentElement.style;
    const go = me.f === 'codex-2' ? '#211f24' : me.on, gf = me.f === 'claude-3' || me.f === 'codex-2' ? '#fff' : '#1c1a1f';
    for (const [a, b] of [['--go', go], ['--gf', gf], ['--back', K.back], ['--bf', me.f === 'claude-3' ? '#4a2140' : '#fff'], ['--sb', (me.btn || [])[0]], ['--sf', (me.btn || [])[1]]]) if (b) root.setProperty(a, b);
    let tt; const toast = (t, ms = 2600) => { let e = document.getElementById('sv-t'); if (!e) { e = $('<div id="sv-t" role="status"></div>'); document.body.append(e); } e.textContent = t; e.style.opacity = 1; clearTimeout(tt); tt = setTimeout(() => { e.style.opacity = 0; }, ms); };
    const last = () => document.querySelectorAll('#track button').length || document.querySelectorAll('#nav button:not(#pp)').length;

    // ---------- 每页的「保存图片」 ----------
    const b = $(`<button id="sv-b" type="button" aria-label="保存这一页的图片" title="保存这一页的图片">${DOWN}<span>保存图片</span></button>`); bar.prepend(b);
    b.onclick = async () => {
      if (b.disabled) return; b.disabled = true;
      // 不用等动效播完：存图时各风格会把这一页画成放完的样子。等久了反而会翻页，浏览器也会把下载当成不是人点的
      try {
        const n = at() + 1; save(await page(), `${YEAR}-${me.name}-第${n}页.jpg`); toast('已保存，在「下载」文件夹里');
      } catch (e) { console.error(e); toast('这一页没保存成功，可以用系统截图'); }
      b.disabled = false;
    };

    // ---------- 总结图 ----------
    if (!S.stats.length) return; // 一条记录都没有：不出总结图，也不出入口
    const heat = window.flowHeat;
    const DAY = Array.isArray(C.days?.daily) ? C.days.daily : [], mx = Math.max(...DAY, 1), lead = (new Date(+YEAR, 0, 1).getDay() + 6) % 7; // 周一在最上
    const lv = (v) => (!v ? 0 : v === mx ? 4 : v > mx * 0.45 ? 3 : v > mx * 0.16 ? 2 : 1);
    const esc = (t) => String(t).replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[x]));
    const li = S.best.findIndex(([t]) => t === '最晚的一次'), best = S.best.flatMap((x, i) => (i === li ? [[...x.slice(0, 3), 'late0'], ...(S.instead ? [[...S.instead, 'late1']] : [])] : [x]));
    const card = $(`<div class="sum k-${me.f}" style="background:${K.bg};color:${K.fg}"><img class="art" alt="" src="${window.ART?.[me.f] || ''}"><div class="veil" style="background:linear-gradient(#0000,${/gradient/.test(K.bg) ? /#\w{6}/.exec(K.bg)[0] : K.bg})"></div><div class="in">
      <div class="ti">${esc(S.title)}</div><div class="st">${S.stats.map(([n, u, t], i) => `<div><b style="color:${K.c[i]};font-family:${K.num.replace(/"/g, "'")};font-weight:${K.nw}">${esc(n)}<i>${esc(u)}</i></b><span>${esc(t)}</span></div>`).join('')}</div>
      ${!DAY.length ? '' : `<div class="hb">${heat?.legend || ''}<div class="he">${'<i></i>'.repeat(lead)}${DAY.map((v, j) => heat ? `<i title="${heat.days[j].tip}" data-level="${heat.days[j].level}" style="background:${heat.days[j].color}"></i>` : `<i style="background:${K.heat[lv(v)]}"></i>`).join('')}</div><div class="mo">${[1, 4, 7, 10, 12].map((m) => `<span style="left:${(Math.floor((lead + Math.round((Date.UTC(+YEAR, m - 1, 1) - Date.UTC(+YEAR, 0, 1)) / 864e5)) / 7) / Math.ceil((lead + DAY.length) / 7)) * 100}%">${m} 月</span>`).join('')}</div></div>`}
      ${!best.length ? '' : `<div class="be${best.every((x) => x[3] === 'late0') ? ' late0' : ''}">${best.map(([t, v, x, k]) => `<div class="${k || ''}"><span>${esc(t)}</span><b>${esc(v)}<em>${esc(x)}</em></b></div>`).join('')}</div>`}
      <div class="wo" style="border-top:1px solid ${K.line}">${S.word ? `<div class="w"><b style="color:${K.word}">${esc(S.word[0])}</b><span>${esc(S.word[1])}</span></div>` : ''}<div class="d"><span>${esc(S.doneTitle)}</span>${S.done.map((x) => `<p>${esc(x)}</p>`).join('')}</div></div>
      <div class="ft"><span>${esc(S.wish || '')}</span><b>${esc(S.next)}</b><span class="co">${esc(S.cost || '')}</span></div></div></div>`);
    const box = $(`<div id="sum" role="dialog" aria-label="年度总结图"><div class="hold"></div><div class="side"><h2>这一年，都在这里</h2><button class="main" type="button" data-a="save">${DOWN}保存图片</button>
      <label><input type="checkbox" data-t="nod" checked>放上做成的事</label>${li < 0 ? '' : '<label><input type="checkbox" data-t="nol" checked>放上最晚的一次</label>'}${S.cost ? '<label><input type="checkbox" data-t="cost">放上费用估算</label>' : ''}
      <button type="button" data-a="style" data-sw>换风格</button><button type="button" data-a="again">从头再看</button></div></div>`);
    if (!S.word) card.classList.add('now');
    if (!S.done.length) { card.classList.add('nod'); box.querySelector('[data-t=nod]').closest('label').remove(); }
    box.querySelector('.hold').append(card); document.body.append(box);
    const fit = () => {
      const tall = innerWidth <= innerHeight; const k = tall ? Math.min((innerWidth - 32) / 540, (innerHeight - 246) / 720) : Math.min((innerHeight - 64) / 720, (innerWidth - 340) / 540); box.style.setProperty('--k', Math.max(0.3, k));
      const st = card.querySelector('.st'); let n = 50; do { n -= 1; card.style.setProperty('--n', `${n}px`); } while (n > 22 && (st.scrollWidth > st.clientWidth + 0.5 || st.lastElementChild.getBoundingClientRect().right > st.getBoundingClientRect().right - parseFloat(getComputedStyle(st).paddingRight) * st.getBoundingClientRect().width / st.offsetWidth + 0.5));
      const w = card.querySelector('.w b'); let z = !w ? 0 : card.classList.contains('nod') ? 58 : 46; if (w) w.style.fontSize = `${z}px`; while (z > 24 && w.scrollWidth > (card.classList.contains('nod') ? 300 : 230)) { z -= 2; w.style.fontSize = `${z}px`; }
    };
    let coverReady = false;
    const show = () => {
      if (window.flowCover && !coverReady) { coverReady = true; try { card.querySelector('.art').src = window.flowCover(); } catch (e) { console.warn('封面没画出来，用自带的图', e); } }
      if (window.SUM) return; window.SUM = true; box.classList.add('on'); cta.classList.remove('on'); fit(); document.fonts?.ready.then(fit);
      if (!still) { box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320 }); box.querySelector('.hold').animate([{ transform: 'translateY(70px) rotate(-5deg) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 760, easing: 'cubic-bezier(.2,.9,.25,1.15)' }); box.querySelector('.side').animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: 260, fill: 'backwards' }); }
      box.querySelector('.main').focus({ preventScroll: true, focusVisible: false });
    };
    const hide = () => { window.SUM = false; box.classList.remove('on'); };
    window.SHOW_SUM = show;
    box.addEventListener('click', async (e) => {
      e.stopPropagation(); const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'style') panel(a);
      if (a.dataset.a === 'again') {
        const replay = document.getElementById('replay');
        if (replay) { hide(); replay.click(); }
        else location.replace(`${me.f}.html?in${window.SUM_PICK ? `&pick=${window.SUM_PICK}` : ''}#s=0`);
      }
      if (a.dataset.a === 'save') {
        if (a.disabled) return; a.disabled = true;
        try { const c = card.cloneNode(true); const lab = a.lastChild; save(await toJPG(wrap(sheets(), `<body style="margin:0;display:block;width:540px;height:720px">${xml(c)}</body>`, 540, 720), 540, 720, 1440 / 540), `${YEAR}-年度总结-${me.name}.jpg`); lab.textContent = '已存到「下载」'; setTimeout(() => { lab.textContent = '保存图片'; }, 2600); } catch (x) { console.error(x); toast('没保存成功，可以用系统截图'); }
        a.disabled = false;
      }
    });
    // 勾选跟着走：不然这里去掉的，换个风格又回来了。SUM_PICK 记的是和默认不一样的那几项
    const ticks = [...box.querySelectorAll('[data-t]')], usual = (x) => x.dataset.t !== 'cost';
    const apply = () => { for (const x of ticks) card.classList.toggle(x.dataset.t, x.checked !== usual(x)); };
    for (const x of ticks) if ((window.SUM_PICK || '').split('.').includes(x.dataset.t)) x.checked = !usual(x);
    apply();
    box.addEventListener('change', () => { apply(); window.SUM_PICK = ticks.filter((x) => x.checked !== usual(x)).map((x) => x.dataset.t).join('.'); fit(); });
    for (const t of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend']) box.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    addEventListener('resize', () => window.SUM && fit());

    // 最后一屏：出现「看总结图」，再往后翻也会打开它
    const cta = $('<button id="sv-g" type="button">看总结图</button>'); document.body.append(cta); cta.onclick = (e) => { e.stopPropagation(); show(); };
    for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchend']) cta.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    const end = () => at() === last() - 1; let seen = at(), since = performance.now(); // 这一页是什么时候翻到的
    setInterval(() => { if (at() !== seen) { seen = at(); since = performance.now(); } cta.classList.toggle('on', end() && !window.SUM && performance.now() - since > (still ? 0 : 4200)); }, 150);
    const stop = (e) => { e.stopImmediatePropagation(); e.preventDefault(); };
    addEventListener('keydown', (e) => {
      if (window.SUM) { if (opened()) return; if (e.key === 'Escape' || e.key === 'ArrowLeft' || e.key === 'PageUp') { stop(e); hide(); } else if (/^(Arrow|Page|Home|End)/.test(e.key)) stop(e); else if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); return; }
      if (end() && !opened() && (e.key === 'ArrowRight' || e.key === 'PageDown')) { stop(e); show(); }
    }, true);
    const mine = (t) => t.closest?.('#sw-f,#sw-p,#sum,#sv-g,#nav,#track,#play,#replay,#prev,#sw-g');
    let sx = null, sy = 0;
    const down = (x, y, t) => { sx = end() && !window.SUM && !opened() && !mine(t) ? x : null; sy = y; };
    addEventListener('pointerdown', (e) => down(e.clientX, e.clientY, e.target), true);
    addEventListener('click', (e) => { if (window.SUM || opened() || !end() || mine(e.target)) return; if (e.target.closest?.('#next') || e.clientX > innerWidth * 0.28) { stop(e); show(); } }, true);
    const up = (x, y, e) => { if (sx !== null && x - sx < -45 && Math.abs(x - sx) > Math.abs(y - sy)) { e.stopImmediatePropagation(); sx = null; show(); } };
    addEventListener('pointerup', (e) => up(e.clientX, e.clientY, e), true);
    addEventListener('touchstart', (e) => down(e.touches[0].clientX, e.touches[0].clientY, e.target), { capture: true, passive: true });
    addEventListener('touchend', (e) => up(e.changedTouches[0].clientX, e.changedTouches[0].clientY, e), { capture: true, passive: true });
    if (window.SUM_FIRST) show();
  });
})();
