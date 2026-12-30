# 造 9 份虚构用户的 content.js，用来验证模板换成别人也成立。人物、句子、数字全是编的。
# 用法：python3 make.py   → 生成 a.js … i.js
import json, random, datetime as D, os
HERE = os.path.dirname(os.path.abspath(__file__))
cn = lambda d: f'{d.month} 月 {d.day} 日'

def big(n):
    if n >= 1e8:
        v = n / 1e8; return (f'{v:.0f}' if v >= 100 else f'{v:.1f}'.rstrip('0').rstrip('.')), '亿 token'
    v = n / 1e4; return (f'{v:.0f}' if v >= 100 else f'{v:.1f}'.rstrip('0').rstrip('.')), '万 token'

def make(key, note, start, end, active, sent, tok, tools, split, shape, first, last, says, models, cost, *, word=None, done=(), life=None,
         long=None, trust=None, away=None, late=None, weekend=True, weeks=True, best_n=6, rest=None, partial=True, wish='愿新的一年，想做的事都有空做'):
    R = random.Random(key); start, end = D.date.fromisoformat(start), D.date.fromisoformat(end); J1 = D.date(start.year, 1, 1); Y = (D.date(start.year + 1, 1, 1) - J1).days; span = (end - start).days + 1
    days = sorted(set([0, span - 1]) | set(R.sample(range(1, max(1, span - 1)), max(0, min(active, span) - 2))))
    w = [shape(x / max(1, span - 1)) * R.uniform(.4, 1.6) for x in days]; s = sum(w)
    cnt = [max(1, round(sent * v / s)) for v in w]; cnt[cnt.index(max(cnt))] += sent - sum(cnt)
    tk = [max(1, int(tok * v / s)) if tok else 0 for v in w]
    daily, tokens = [0] * Y, [0] * Y; o = (start - J1).days
    for d, c, t in zip(days, cnt, tk): daily[o + d], tokens[o + d] = c, t
    at = lambda i: J1 + D.timedelta(i)
    hot, peak = daily.index(max(daily)), tokens.index(max(tokens)); b, u = big(sum(tokens)); N = sum(daily)
    we = [i for i, v in enumerate(daily) if v and at(i).weekday() >= 5]; off = [i for i in range(o, o + span) if not daily[i]]
    notes = [{'text': f'从 {cn(start)}算起，一共 {span} 天。', 'mark': []}]
    if weekend and len(we) >= 3: notes.append({'text': f'有 {len(we)} 天是周末。', 'mark': we})
    if late: m = R.sample([i for i, v in enumerate(daily) if v], late[2]); notes.append({'text': f'有 {late[2]} 天，过了零点还在聊。', 'mark': sorted(m)})
    if rest and off: notes.append({'text': f'没来的 {len(off)} 天，希望你歇好了。', 'rest': True, 'mark': off})
    run = best = 0; be = 0
    for i in range(Y):
        run = run + 1 if daily[i] else 0
        if run > best: best, be = run, i
    mon = [sum(v for i, v in enumerate(daily) if at(i).month == m) for m in range(1, 13)]; mm = mon.index(max(mon)) + 1
    pb, pu = big(tokens[peak])
    items = [['最热闹的一天', cn(at(hot)), f'{daily[hot]} 句']]
    if late: items.append(['最晚的一次', late[0], late[1]])
    if tok: items.append(['用量最大的一天', cn(at(peak)), f'约 {pb} {pu}'])
    if best >= 3: items.append(['连续使用最久', f'{best} 天', f'{cn(at(be - best + 1))}到 {cn(at(be))}'])
    items += [['最常聊天的时间', '晚上 9 点', f'{max(2, N // 9)} 句'], ['聊得最多的月份', f'{mm} 月', f'{max(mon)} 句']]; items = items[:best_n]
    q = lambda i: at(i)
    C = {'说明': f'虚构用户：{note}', 'from': str(start), 'to': str(end), 'tools': tools}
    order = ['cover', 'rewind', 'days'] if N >= 5 else ['cover', 'days']
    step = max(1, N // (len(says) + 1))
    if N >= 5: C['rewind'] = {'line': '倒带', 'first': [f'{cn(start)} 09:12', first], 'end': [f'{cn(end)} 21:30', last], 'days': [[cn(at(i)), v] for i, v in enumerate(daily) if v],
                   'lens': [], 'total': N, 'say': [[min(N - 1, 2 + k * step), t] for k, t in enumerate(says)], 'more': [], 'intro': '把这一年，倒回第一句话。',
                   'outro': ['这台电脑上，你留下的第一句话', f'后来的 {N - 1} 句，都从这里开始']}
    C['cover'] = {'year': str(start.year), 'title': '我的 AI 年度报告'}
    C['days'] = {'count': len(days), 'line': f'这一年，你来过 {len(days)} 天', 'sub': f'一共说了 {N} 句话。', 'busiest': str(at(hot)), 'daily': daily, 'tokens': tokens, 'peak': str(at(peak)), 'notes': notes}
    if len(items) >= 3: C['best'] = {'line': '这一年的之最', 'items': items}; order.append('best')
    if tok: C['tokens'] = {'big': b, 'unit': u, 'line': '你和 AI 来来回回读过、写过的字，都在这里', 'sub': f'按官方接口价折算，约 {cost}（非实付）'}; order.append('tokens')
    if weeks:
        W = []; m0 = start - D.timedelta(start.weekday()); x = m0
        while x <= end:
            t = sum(tokens[(x - J1).days + k] for k in range(7) if 0 <= (x - J1).days + k < Y); a = int(t * split((x - m0).days / span)) if split else t
            W.append([str(x), a, t - a] if len(tools) == 2 else [str(x), t]); x += D.timedelta(7)
        tot = sum(tokens); lead = []
        for m in range(start.month, end.month + 1): M = models[(m * 7 + len(models)) % min(2, len(models))]; lead.append([f'{start.year}-{m:02d}', M[0], M[1], 40 + m * 3])
        pk = max(W, key=lambda r: sum(r[1:]))[0]
        C['weeks'] = {'line': '每周用了多少 token', 'tools': tools, 'weeks': W, 'peak': pk, 'models': [[n, t, int(tot * p / 100), p] for n, t, p in models], 'modelCount': len(models), 'modelLine': '用得最多的模型', 'lead': lead, 'leadLine': '每个月的主力'}
        if partial: C['weeks']['partial'] = '这周还没过完'
        order.append('weeks')
    if done: C['done'] = {'line': '这一年，你做成的事', 'items': [list(d) for d in done]}; order.append('done')
    if long:
        date, quote, end_, dd, a, z = long
        C['long'] = {'line': '聊得最多的一场对话', 'date': date, 'count': sum(dd), 'unit': '句', 'sub': f'从 {a}到 {z}，聊了 {len(dd)} 天。' if len(dd) > 1 else '一口气聊完的。', 'days': dd}
        if quote: C['long']['quote'] = quote
        if end_: C['long']['end'] = end_
        order.append('long')
    if life: C['life'] = dict(zip(('date', 'quote', 'line'), life)); order.append('life')
    if word:
        C['word'] = {'text': word[0], 'count': word[1], 'line': '这一年，你常挂在嘴边的词', 'sub': f'有 {word[1]} 句话里说到它。', 'quotes': [list(x) for x in word[2]]}; order.append('word')
    if trust: C['trust'] = {'line': '你和 AI 的相处方式，变了', 'first': list(trust[0]), 'gap': trust[1], 'then': list(trust[2])}; order.append('trust')
    if away:
        frm, to, total, lanes, n = away; night = []
        for k in range(lanes):
            x = R.uniform(0, 12)
            for _ in range(n):
                e = min(total, x + R.expovariate(1 / 14) + .4)
                if x >= total: break
                night.append([round(x, 1), round(e, 1), k, 0 if len(tools) == 1 or R.random() < .5 else 1]); x = e + R.expovariate(1 / 9) + .5
        night.sort(); h = max(1, round(sum(e - s for s, e, *_ in night) / 60))
        C['away'] = {'line': f'你不在时，AI 干了 {h} 小时', 'hours': h, 'sub': f'你离开了 {round(total / 60)} 个小时，最多 {lanes} 个 AI 同时在干活，时间加在一起算。' if lanes > 1 else f'你离开了 {round(total / 60)} 个小时，它一直在干活。',
                     'from': frm, 'to': to, 'total': total, 'lanes': lanes, 'night': night}; order.append('away')
    C['ending'] = {'kind': '烟花', 'thanks': f'{start.year}，辛苦了。', 'year': str(start.year + 1), 'wish': '新年快乐！'}; order.append('ending')
    C['summary'] = {'title': '我的 AI 年度报告', 'stats': [[str(len(days)), '天', '和 AI 聊过'], [str(N), '句', '说过的话'], [b, u, '一共用掉']][:3 if tok else 2],
                    'word': [word[0], f'年度词，{word[1]} 句话里有它'] if word else None, 'best': [list(x) for x in items[:4]], 'instead': ['最常聊天的时间', '晚上 9 点', f'{max(2, N // 9)} 句'],
                    'wish': wish, 'doneTitle': '这一年做成的', 'done': [d[0] for d in done], 'cost': f'按官方接口价折算，约 {cost}（非实付）' if tok else '', 'next': f'{start.year + 1}，见'}
    C['order'] = order
    open(f'{HERE}/{key}.js', 'w', encoding='utf8').write('window.CONTENT=' + json.dumps(C, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print(key, note, '|', len(days), '天', N, '句', b, u, '|', len(order), '页', ' '.join(order))

up, flat = lambda x: .3 + 2 * x * x, lambda x: 1
make('a', '只用 Claude，用得少，11 月才开始', '2026-11-20', '2026-12-28', 14, 96, 2.14e7, ['Claude'], None, flat, '怎么把一个表格里的重复行去掉', '帮我把这封邮件改得客气一点',
     ['这个公式为什么报错', '能不能简单点说', '帮我看看这段话通不通', '再短一点', '谢谢，就用这版', '把标题改成中文'], [['Claude Sonnet 5.6', 'claude', 88.2], ['Claude Haiku 5.5', 'claude', 11.8]], '62 元',
     word=('帮我看看', 14, [['11 月 24 日', '帮我看看这段话通不通'], ['12 月 9 日', '帮我看看哪里算错了']]), done=[['部门的年会报名表', '86 个人都用它报了名']], best_n=4)
rr = random.Random(7); ld = [rr.randint(4, 38) for _ in range(100)]
make('b', '只用 Codex，全年重度，什么都长', '2026-01-03', '2026-12-28', 341, 41206, 6.12e11, ['Codex'], None, up, 'rewrite the map renderer, keep the public API unchanged and add regression tests', '不对，再来一次，这次先把失败的测试跑通再改画图那段，别的文件都先放着',
     ['先别改，先告诉我原因', '不对，再来一次', 'why is this test flaky?', '图例挡住河了', '退回上一版的配色', '这个太花了，砍掉一半', 'ship it', '先写测试', '你确定吗？画出来给我看', '继续，把剩下的图层都画完'] * 6,
     [['GPT-6.3 Astra Extra High Preview', 'codex', 46.1], ['GPT-6.2 Sol', 'codex', 22.4], ['GPT-6.1 Sol', 'codex', 12.9], ['GPT-6 Codex Max', 'codex', 9.8], ['GPT-5.5 Codex', 'codex', 4.2]], '182.4 万元',
     word=('不对，再来一次', 1204, [['2 月 11 日', '不对，再来一次，这次先看图例'], ['6 月 30 日', '还是不对，再来一次，别猜'], ['11 月 2 日', '不对，再来一次。最后一次了']]),
     done=[['把一整套开源地图画图库从头重写了', '分七个版本换完，老用户升级以后一行代码都不用改'], ['Trail Atlas Explorer v2', 'Redrew 214 hiking maps and cut the loading time by 71 percent'], ['山路标记小工具', '每个周末有 300 多人在用']],
     life=('2026-07-19', '周末想带爸妈去海边玩两天，不想太累，帮我排一个慢一点的行程', '忙归忙，你也会聊聊喜欢的事'),
     long=('3 月 2 日 08:40', 'I want to redraw every trail map without breaking old links. Where do we start?', '后来，旧地图真的一张张全换掉了。', ld, '3 月 2 日', '8 月 27 日'),
     trust=(('1 月 3 日 10:05', '你动手之前能不能先画个草图？我怕整张图都要重来'), '301 天后', ('10 月 31 日 23:58', '草图我看过了，后面都由你来定，画完直接发布')),
     away=('23:58', '09:31', 573.0, 12, 60), late=('5 月 14 日', '凌晨 5:47', 122), rest=True)
make('c', '两个都用，不写代码的人（老师），用量中等，高峰在左边', '2026-03-02', '2026-12-27', 96, 1388, 9.6e8, ['Claude', 'Codex'], lambda x: .75, lambda x: 2.2 - 1.9 * x, '帮我出一套三年级分数的练习题', '期末评语再温和一点，别都写一样的',
     ['这道题孩子会不会看不懂', '换个生活里的例子', '太难了，降一点难度', 'OK', '再出十道', '排成一页能打印的', '家长会的开场白怎么说', '这个词换个孩子能懂的'] * 3, [['Claude Opus 5.5', 'claude', 61.0], ['GPT-6.2 Sol', 'codex', 24.6], ['Claude Sonnet 5', 'claude', 14.4]], '2830 元',
     word=('再出十道', 47, [['4 月 13 日', '再出十道，数字小一点'], ['9 月 8 日', '再出十道，要有图'], ['12 月 1 日', '再出十道，这是最后一单元了']]), done=[['一整年的分层练习', '三个班都在用'], ['家长会不再熬夜写稿', '四次都提前一天写完']],
     life=('2026-05-10', '有没有适合一个人在家做的简单蛋糕', '忙归忙，你也会聊聊喜欢的事'), long=('4 月 6 日 20:11', '我想把整个学期的练习重新编一遍', None, [19, 26], '4 月 6 日', '4 月 7 日'),
     trust=(('3 月 2 日 19:30', '你出的题会不会有错的？'), '266 天后', ('11 月 23 日 21:04', '这套直接打印吧，我信你')), partial=False)
make('d', '刚用三天，几乎没有记录', '2026-12-26', '2026-12-28', 3, 11, 3.8e5, ['Claude'], None, flat, '你好', '明天再说', ['能帮我写个请假条吗', '太正式了', '谢谢'], [], '1.2 元', weeks=False, best_n=2)
make('e', '两个各一半，夜里只有一个在干，没有一句能当结尾', '2026-06-15', '2026-12-28', 61, 902, 4.31e10, ['Claude', 'Codex'], lambda x: .5, lambda x: 1.2, 'hi', '收工', ['hi', '跑一下', '看不懂', '再试试', '可以', '好了吗', '收工'] * 4,
     [['Claude Opus 5.6', 'claude', 50.3], ['GPT-6.3 Astra', 'codex', 49.7]], '12.6 万元', done=[['小店的进货小工具', '每周省下半天']], long=('9 月 3 日 14:20', '跑一下', None, [9, 14, 8, 21, 6], '9 月 3 日', '9 月 11 日'),
     away=('19:02', '22:40', 218.0, 1, 9), best_n=5)
make('f', '只说过一句话，也没有 token 记录', '2026-12-28', '2026-12-28', 1, 1, 0, ['Claude'], None, flat, '你好', '你好', [], [], '', weeks=False, best_n=1)
make('g', '别的年份（闰年，1 月 1 日就开始），没有每周那页但有夜里那页，年度词没有例句，最长对话只有一天', '2028-01-01', '2028-12-31', 40, 260, 7.7e8, ['Claude', 'Codex'], lambda x: .4, flat, '早', '新年快乐', ['早', '这句翻译成英文', '再自然一点', '早'] * 3, [], '2100 元',
     weeks=False, word=('早', 31, []), long=('2 月 29 日 21:10', None, None, [22], '2 月 29 日', '2 月 29 日'), away=('22:30', '07:05', 515.0, 3, 14), best_n=4)

# 一条记录都没有：只有封面和结尾，结尾那句说明原因
C = {'说明': '虚构用户：这台电脑上没有任何记录', 'from': '2026-01-01', 'to': '2026-12-28', 'tools': [], 'cover': {'year': '2026', 'title': '我的 AI 年度报告'},
     'ending': {'thanks': '2026，辛苦了。', 'line': '这台电脑上还没有 2026 年的记录，新的一年，从第一句话开始。', 'year': '2027', 'wish': '新年快乐！'},
     'summary': {'title': '我的 AI 年度报告', 'stats': [], 'word': None, 'best': [], 'instead': None, 'wish': '愿新的一年，想做的事都有空做', 'doneTitle': '这一年做成的', 'done': [], 'cost': '', 'next': '2027，见'},
     'order': ['cover', 'ending']}
open(f'{HERE}/h.js', 'w', encoding='utf8').write('window.CONTENT=' + json.dumps(C, ensure_ascii=False, separators=(',', ':')) + ';\n'); print('h', C['说明'], '|', *C['order'])
# 有用量，但没有一句原话能上屏（只要数字的模式也长这样）
make('i', '只要数字：没有一句原话能放', '2026-02-10', '2026-12-28', 180, 5200, 3.3e10, ['Claude', 'Codex'], lambda x: .6, up, '', '', [], [['Claude Opus 5.5', 'claude', 58.8], ['GPT-6.2 Sol', 'codex', 41.2]], '9.4 万元',
     long=('10 月 9 日 14:02', None, None, [30, 41, 12, 55, 23, 8], '10 月 9 日', '10 月 20 日'), away=('23:40', '08:15', 515.0, 4, 20), late=('7 月 2 日', '凌晨 2:31', 19), rest=True)
s_ = open(f'{HERE}/i.js', encoding='utf8').read(); D_ = json.loads(s_[15:].strip().rstrip(';')); D_.pop('rewind'); D_['order'].remove('rewind')
open(f'{HERE}/i.js', 'w', encoding='utf8').write('window.CONTENT=' + json.dumps(D_, ensure_ascii=False, separators=(',', ':')) + ';\n')
