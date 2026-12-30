/* 风格切换：五版页面共用。每版只在 <body> 开头引这一行，换风格后停在同一屏。加一版只改 LIST。 */
(() => {
  const LIST = [
    { f: 'codex-3', name: '流光', say: '会变形的彩色金属', bg: '#131318f2', fg: '#f6f6f1', on: '#c8ff2e', wash: '#08080a' },
    { f: 'codex-1', name: '星海来信', say: '从月夜走到日出', bg: '#11164af2', fg: '#fff6dc', on: '#ffdf96', wash: '#0d1240' },
    { f: 'codex-2', name: '黑猫日记', say: '黑猫陪你翻一遍', bg: '#f5edd8', fg: '#1c1a1f', on: '#ee4f37', wash: '#efe4cb' },
    { f: 'claude-3', name: '软糖', say: '鼓鼓的糖果字', bg: '#fff6fbf2', fg: '#4a2140', on: '#ee3d78', wash: '#ffd0dc', btn: ['#fff', '#4a2140'] },
    { f: 'claude-2', name: '积木', say: '一堆彩色拼块', bg: '#1c2b6b', fg: '#fff1dc', on: '#ffc62e', wash: '#ff4a2b', btn: ['#ffc62e', '#1c2b6b'] },
  ];
  const file = decodeURIComponent(location.pathname).split('/').pop().replace(/\.html$/, '');
  const me = LIST.find((x) => x.f === file); if (!me) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 正在看第几屏：积木、软糖有全局变量 cur，其余三版写在地址里
  // 五种风格页数、顺序都一样，换过去停在同一页
  const at = () => (typeof cur === 'number' ? cur : +((/s=(\d+)/.exec(location.hash) || [0, 0])[1]));

  window.SW_F = me.f; document.write('<script src="art.js?' + Date.now() + '"><\/script><script src="share.js?' + Date.now() + '"><\/script>'); // 保存图片和总结图
  const css = document.createElement('style');
  css.textContent = `
#sw-b,#sw-p,#sw-p *{box-sizing:border-box;font-family:"PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:0}
#sw-b{pointer-events:auto;position:relative;flex:none;display:inline-flex;align-items:center;gap:8px;height:clamp(36px,2.8vw,46px);padding:0 1.05em 0 .8em;border-radius:99px;border:1.5px solid currentColor;background:none;color:inherit;font-size:clamp(14px,1.12vw,18px);font-weight:600;line-height:1;white-space:nowrap;cursor:pointer;margin:0}
#sw-b i{width:1.25em;height:1.25em;border-radius:50%;background:conic-gradient(#c8ff2e 0 20%,#ff4a2b 0 40%,#3b56ff 0 60%,#ffc62e 0 80%,#ff7fb5 0);border:2px solid #fff;flex:none}
#sw-b:after{content:"";position:absolute;inset:-8px -4px}
#sw-f{display:flex;gap:10px;pointer-events:auto;flex:none}#sw-f.float{position:fixed;z-index:20;top:max(18px,env(safe-area-inset-top));right:22px}
#sw-f.float #sw-b{border:0;background:${(me.btn || [])[0]};color:${(me.btn || [])[1]};box-shadow:0 4px 14px #0003}
header #sw-f{margin-left:auto}#app .sub{white-space:pre-line}#app.tokens .sub{max-width:none;line-height:1.75}#app.days .sub{max-width:none}${me.f === 'codex-2' ? '@media(min-aspect-ratio:1/1){#app.tokens .txt{margin-top:-3.5vh}}' : ''}header #num{margin-left:0}
#sw-p{position:fixed;z-index:60;width:264px;max-height:calc(100dvh - 90px);overflow:auto;padding:8px;border-radius:18px;background:${me.bg};color:${me.fg};box-shadow:0 18px 50px #0006;transform-origin:100% 0;transition:opacity .18s,transform .22s cubic-bezier(.2,.9,.3,1.2),visibility .18s;cursor:default}
#sw-p:not(.on){opacity:0;visibility:hidden;transform:scale(.94) translateY(-6px)}
#sw-p button{display:grid;grid-template-columns:92px 1fr;gap:0 12px;align-items:center;width:100%;padding:7px;border:0;border-radius:12px;background:none;color:inherit;text-align:left;cursor:pointer}
#sw-p button,#sw-p button:hover{scale:1}#sw-p button:hover{background:color-mix(in srgb,${me.fg} 12%,transparent)}
#sw-p img{grid-row:span 2;width:92px;height:58px;object-fit:cover;border-radius:8px;display:block}
#sw-p b{font-size:15px;font-weight:600;align-self:end;line-height:1.5}#sw-p span{font-size:12px;opacity:.76;align-self:start;line-height:1.5}
#sw-p [aria-current] img{outline:3px solid ${me.on};outline-offset:1px}
#sw-b:focus-visible,#sw-p button:focus-visible{outline:3px solid ${me.on};outline-offset:2px}
#sw-g{position:fixed;inset:0;z-index:55;pointer-events:none}
#sw-g .c{position:absolute;padding:0;margin:0;border:3px solid #fff;border-radius:12px;background:#fff;overflow:hidden;cursor:pointer;pointer-events:auto;box-shadow:0 10px 28px #0007;scale:1}
#sw-g .c img{display:block;width:100%;height:100%;object-fit:cover}
#sw-g .t{position:absolute;padding:.62em 1.1em;border-radius:99px;background:${me.bg};color:${me.fg};font:600 clamp(17px,1.65vw,26px)/1.3 "PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:0;white-space:nowrap;box-shadow:0 10px 28px #0005}
#sw-g .r{position:absolute;border-radius:99px;border:4px solid ${me.on}}
#sw-g svg{position:absolute;overflow:visible;filter:drop-shadow(0 6px 10px #0006)}
#sw-w{position:fixed;inset:0;z-index:99;pointer-events:none}
@media(max-width:600px){#sw-b{height:34px;font-size:13px;gap:6px}#sw-f{gap:8px}#sw-f.float{top:max(14px,env(safe-area-inset-top));right:14px}header #num{display:none}}
@media(prefers-reduced-motion:reduce){#sw-p{transition:none}}`;
  document.head.append(css);

  const wash = (color) => { const w = document.createElement('div'); w.id = 'sw-w'; w.style.background = color; document.body.append(w); return w; };
  // 从别的风格换过来：先盖一层自己的底色，再淡出，中间不闪白
  const came = /[?&]in\b/.test(location.search);
  if (came) {
    try { window.SUM_FIRST = /[?&]sum\b/.test(location.search); window.SUM_PICK = /[?&]pick=([a-z.]+)/.exec(location.search)?.[1] || ''; history.replaceState(null, '', location.pathname + location.hash); } catch {}
    if (!still) { const w = wash(me.wash); addEventListener('load', () => { w.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, delay: 120, easing: 'ease-out', fill: 'both' }).onfinish = () => w.remove(); }); }
  }

  addEventListener('DOMContentLoaded', () => {
    const b = document.createElement('button'); b.id = 'sw-b'; b.type = 'button'; b.innerHTML = '<i></i>换风格'; b.dataset.sw = ''; b.setAttribute('aria-haspopup', 'true');
    const num = document.querySelector('header #num');
    const bar = document.createElement('div'); bar.id = 'sw-f'; bar.append(b);
    if (num) num.before(bar); else { bar.className = 'float'; document.body.append(bar); }
    const p = document.createElement('div'); p.id = 'sw-p'; p.setAttribute('role', 'group'); p.setAttribute('aria-label', '换一种风格');
    for (const x of LIST) {
      const o = document.createElement('button'); o.type = 'button'; if (x === me) o.setAttribute('aria-current', 'true');
      o.innerHTML = `<img src="thumbs/${x.f}-0.jpg?${Date.now()}" alt=""><b>${x.name}</b><span>${x === me ? '正在看' : x.say}</span>`;
      o.onclick = (e) => { if (x === me) return open(false); change(x, e); }; p.append(o);
    }
    document.body.append(p);
    let end = () => {};
    const open = (v, from = b) => {
      if (v) end();
      if (v) { const r = from.getBoundingClientRect(); p.style.top = `${Math.max(10, Math.min(r.bottom + 10, innerHeight - p.offsetHeight - 12))}px`; p.style.right = `${Math.max(12, Math.min(innerWidth - r.right, innerWidth - p.offsetWidth - 12))}px`; }
      p.classList.toggle('on', v); b.setAttribute('aria-expanded', v);
      if (v) p.querySelector('[aria-current]').focus({ preventScroll: true, focusVisible: false }); else if (p.contains(document.activeElement)) b.focus({ focusVisible: false });
    };
    open(false);
    let gone = false;
    const change = (x, e) => {
      if (gone) return; gone = true;
      const to = () => location.replace(`${x.f}.html?in${window.SUM ? '&sum' : ''}${window.SUM_PICK ? `&pick=${window.SUM_PICK}` : ''}#s=${at()}`);
      if (still) return to();
      const r = e.currentTarget.getBoundingClientRect(); const X = r.left + 50, Y = r.top + r.height / 2;
      wash(x.wash).animate([{ clipPath: `circle(0 at ${X}px ${Y}px)` }, { clipPath: `circle(${Math.hypot(innerWidth, innerHeight)}px at ${X}px ${Y}px)` }], { duration: 460, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'both' }).onfinish = to;
    };
    b.onclick = () => open(!p.classList.contains('on'));
    // 点按钮和面板，不能同时触发页面的翻页
    for (const el of [bar, p]) {
      for (const t of ['click', 'pointerdown', 'pointerup', 'touchstart', 'touchend']) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') return; e.stopPropagation();
        if (e.key === 'Escape') open(false);
        const l = [...p.children], k = l.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (d && p.classList.contains('on')) { e.preventDefault(); l[(k + d + l.length) % l.length].focus(); }
      });
    }
    // 首页引导：手指点一下按钮，五张封面弹出来挨个亮一遍，再收回按钮里。只在直接打开首页时放一次
    const guide = () => {
      if (at() !== 0 || p.classList.contains('on') || gone || window.SUM) return;
      const g = document.createElement('div'); g.id = 'sw-g'; document.body.append(g);
      const r = b.getBoundingClientRect(), bx = r.left + r.width / 2, by = r.top + r.height / 2, phone = innerWidth < 600;
      const side = phone ? 16 : Math.max(20, innerWidth - r.right), gap = phone ? 10 : 14, w = phone ? (innerWidth - side * 2 - gap * 2) / 3 : Math.min(210, (innerWidth - side * 2 - gap * 4) / 5), h = w * 0.62;
      const top = r.bottom + (phone ? 20 : 26), rows = phone ? 2 : 1;
      const spot = (k) => (phone ? { x: innerWidth / 2 - w / 2 + (k < 3 ? k - 1 : k - 3.5) * (w + gap), y: top + (k < 3 ? 0 : h + gap) } : { x: innerWidth - side - w - (4 - k) * (w + gap), y: top });
      const jobs = []; const play = (el, k, o) => { const a = el.animate(k, { fill: 'both', easing: 'cubic-bezier(.3,.8,.3,1)', ...o }); jobs.push(a); return a; };
      const tip = document.createElement('div'); tip.className = 't'; tip.textContent = '点「换风格」，五种随你挑'; g.append(tip);
      tip.style.top = `${top + h * rows + gap * (rows - 1) + (phone ? 18 : 24)}px`; if (phone) { tip.style.left = '0'; tip.style.width = 'fit-content'; tip.style.right = '0'; tip.style.margin = '0 auto'; } else tip.style.right = `${side}px`;
      const cards = LIST.map((x, k) => {
        const c = document.createElement('button'); c.type = 'button'; c.className = 'c'; c.tabIndex = -1; c.setAttribute('aria-label', `换成${x.name}`); c.innerHTML = `<img src="thumbs/${x.f}-0.jpg?${Date.now()}" alt="">`;
        c.style.cssText = `left:${spot(k).x}px;top:${spot(k).y}px;width:${w}px;height:${h}px`; g.append(c);
        c.onclick = (e) => { e.stopPropagation(); if (x === me) return end(); change(x, e); };
        for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchend']) c.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
        return c;
      });
      const watch = setInterval(() => { if (at() !== 0) end(); }, 120);
      let over = false;
      end = () => {
        if (over) return; over = true; clearInterval(watch);
        g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'both' }).onfinish = () => { jobs.forEach((a) => a.cancel()); g.remove(); };
      };
      if (still) { setTimeout(end, 6000); return; }
      // 手指
      const s = phone ? 58 : 84; const hand = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      hand.setAttribute('viewBox', '0 0 48 56'); hand.setAttribute('width', s); hand.setAttribute('height', s * 56 / 48);
      hand.innerHTML = '<path d="M17 4.5a4.5 4.5 0 0 1 9 0V22l1.2-.3a4 4 0 0 1 4.6 2.2 4 4 0 0 1 5.4 1.9 4.2 4.2 0 0 1 6.3 3.6V38c0 9-6 15.500-15 15.500-7 0-11-3-14.500-8.500L5 33.500c-1.500-2.500-.8-5 1.200-6.200 2-1.200 4.400-.6 6 1.300l4.800 5.400Z" fill="#fff" stroke="#17181c" stroke-width="2.600" stroke-linejoin="round"/><path d="M27 27v7M33 28.500V34M38.500 30.500V35" stroke="#17181c" stroke-width="2.300" stroke-linecap="round" fill="none"/>';
      const tx = bx - s * 0.45, ty = by + 4; hand.style.left = `${tx}px`; hand.style.top = `${ty}px`; g.append(hand);
      const fx = -Math.min(innerWidth * 0.34, 520), fy = innerHeight * 0.42;
      play(hand, [
        { transform: `translate(${fx}px,${fy}px) rotate(-24deg)`, opacity: 0, offset: 0 }, { transform: `translate(${fx * 0.86}px,${fy * 0.9}px) rotate(-22deg)`, opacity: 1, offset: 0.14 },
        { transform: 'translate(0,0) rotate(-8deg)', opacity: 1, offset: 0.66 }, { transform: 'translate(0,4px) rotate(-8deg) scale(.84)', opacity: 1, offset: 0.76 },
        { transform: 'translate(0,0) rotate(-8deg)', opacity: 1, offset: 0.86 }, { transform: 'translate(10px,46px) rotate(-4deg)', opacity: 0, offset: 1 },
      ], { duration: 1700, easing: 'ease-in-out' });
      const HIT = 1290;
      const ring = (delay) => { const o = document.createElement('div'); o.className = 'r'; o.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`; g.append(o); play(o, [{ transform: 'scale(1)', opacity: 0 }, { transform: 'scale(1.05)', opacity: 1, offset: 0.1 }, { transform: 'scale(2.1,2.6)', opacity: 0 }], { duration: 800, delay }); };
      ring(HIT); ring(HIT + 160);
      play(b, [{ transform: 'scale(1)' }, { transform: 'scale(.86)', offset: 0.3 }, { transform: 'scale(1.14)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 420, delay: HIT - 60, fill: 'none' });
      // 封面弹出 → 挨个亮 → 收回
      const OUT = HIT + 120, HOP = OUT + 900, STEP = 380, BACK = HOP + STEP * 5 + 350;
      cards.forEach((c, k) => {
        const n = 4 - k, dx = bx - (spot(k).x + w / 2), dy = by - (spot(k).y + h / 2), tilt = (k - 2) * 2.4, home = `translate(${dx}px,${dy}px) scale(.08) rotate(${20 - k * 10}deg)`;
        play(c, [{ transform: home, opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: `translate(0,8px) scale(1.07) rotate(${tilt * 1.6}deg)`, offset: 0.7 }, { transform: `translate(0,0) rotate(${tilt}deg)`, opacity: 1 }], { duration: 560, delay: OUT + n * 75 });
        play(c, [{ scale: 1, zIndex: 2, borderColor: '#fff' }, { scale: 1.32, zIndex: 2, borderColor: me.on, offset: 0.3 }, { scale: 1.32, zIndex: 2, borderColor: me.on, offset: 0.65 }, { scale: 1, zIndex: 2, borderColor: '#fff' }], { duration: STEP + 160, delay: HOP + k * STEP, fill: 'none', easing: 'ease-in-out' });
        play(c, [{ transform: `translate(0,0) rotate(${tilt}deg)`, opacity: 1 }, { opacity: 1, offset: 0.8 }, { transform: home, opacity: 0 }], { duration: 420, delay: BACK + k * 55, easing: 'cubic-bezier(.6,0,.8,.4)', fill: 'forwards' });
      });
      play(tip, [{ opacity: 0, transform: 'translateY(-10px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: OUT + 380 });
      play(tip, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: BACK + 120, fill: 'forwards' });
      ring(BACK + 620);
      play(b, [{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.45 }, { transform: 'scale(1)' }], { duration: 420, delay: BACK + 600, fill: 'none' }).onfinish = () => setTimeout(end, 700);
    };
    if (!came && at() === 0) addEventListener('load', () => setTimeout(guide, still ? 600 : 2600));
    window.SW = { me, LIST, at, still, bar, panel: (from) => open(!p.classList.contains('on'), from), opened: () => p.classList.contains('on') };
    // 点面板外面：只收起面板，不翻页
    addEventListener('click', (e) => { if (p.classList.contains('on') && !p.contains(e.target) && !e.target.closest?.('[data-sw]')) { e.stopPropagation(); e.preventDefault(); open(false); } }, true);
  });
})();
