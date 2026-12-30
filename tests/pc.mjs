// 造一台虚构的电脑：scan 和隐私的测试共用。人物、句子、数字全是编的，记录写在临时目录里；家目录也换成临时的，碰不到真实记录。
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.TZ = 'Asia/Shanghai'; // 时间按本机时区算，测试固定一个
export const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), '2026-scan-test-')));
export const HOME = path.join(TMP, 'home'); fs.mkdirSync(HOME);
process.env.HOME = process.env.USERPROFILE = HOME; delete process.env.CLAUDE_CONFIG_DIR; delete process.env.CODEX_HOME;
after(() => fs.rmSync(TMP, { recursive: true, force: true }));
export const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skill', 'scripts');
export const { scan, ScanError } = await import('../skill/scripts/scan.mjs');
export const { clean } = await import('../skill/scripts/build.mjs');
export const { idOf } = await import('../skill/scripts/rules.mjs');

// ---------- 造记录 ----------
let seq = 0;
export const uid = () => `${(++seq).toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`;
export const iso = (t) => new Date(t).toISOString(); // t 写本地时间，例如 2026-05-06T10:00:00
export const later = (t, sec) => iso(+new Date(t) + sec * 1000);
export const says = (t, text, o = {}) => ({ type: 'user', uuid: uid(), timestamp: iso(t), sessionId: 's', version: '2.1.200', entrypoint: 'cli', origin: { kind: 'human' }, message: { role: 'user', content: text }, ...o });
export const answers = (t, text, { tokens = [100, 50, 800, 50], model = 'claude-opus-5-5', id = uid(), ...o } = {}) => ({ type: 'assistant', uuid: uid(), timestamp: iso(t), sessionId: 's', requestId: `r-${id}`,
  message: { id, model, content: [{ type: 'text', text }], usage: { input_tokens: tokens[0], output_tokens: tokens[1], cache_read_input_tokens: tokens[2], cache_creation_input_tokens: tokens[3] } }, ...o });
export const meta = (t, id, o = {}) => ({ timestamp: iso(t), type: 'session_meta', payload: { id, source: 'cli', originator: 'codex-tui', thread_source: 'user', ...o } });
export const turn = (t, model = 'gpt-6.1-sol') => ({ timestamp: iso(t), type: 'turn_context', payload: { model } });
export const asks = (t, text) => ({ timestamp: iso(t), type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ type: 'text', text }] } } });
export const sent = (t, text) => ({ timestamp: iso(t), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } }); // 发给模型的那一份；早先的版本只有这一份
// 真实记录里 AI 的这个 Text 首字母大写，本人的 text 是小写
export const replies = (t, text) => ({ timestamp: iso(t), type: 'event_msg', payload: { type: 'item_completed', item: { type: 'AgentMessage', content: [{ type: 'Text', text }] } } });
export const begins = (t, at = t) => ({ timestamp: iso(t), type: 'event_msg', payload: { type: 'task_started', started_at: Math.floor(+new Date(at) / 1000) } }); // at：这一轮真正开始的时间，抄来的会比 t 早
export const four = ([i, o, c = 0, w = 0]) => ({ input_tokens: i, output_tokens: o, cached_input_tokens: c, cache_write_input_tokens: w, total_tokens: i + o }); // 总输入里包含读缓存 c 和写缓存 w
export const spent = (t, total, last = total) => ({ timestamp: iso(t), type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: four(total), last_token_usage: four(last) } } });

export const output = (t, text) => ({ timestamp: iso(t), type: 'response_item', payload: { type: 'function_call_output', output: text } }); // 工具跑出来的一大段
// 每种记录格式里本人说的、AI 说的各怎么写。早先的 Codex 只有发给模型的那一份；现在的有的两份都写，几乎同时
const model = (t, text) => ({ timestamp: iso(t), type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] } });
export const WAYS = { Claude: [says, answers], Codex: [asks, replies], '早先的 Codex': [sent, model], '两份都写的 Codex': [(t, x) => [sent(t, x), asks(later(t, 0.1), x)], (t, x) => [replies(t, x), model(later(t, 0.1), x)]] };
// 一问一答的 n 轮，从 from 起两分钟一轮。at 写明第几轮说了什么：写一句是 AI 说的，写 [本人, AI] 是两边都换
export const rounds = (kind, from, n, at = {}, what = '海报') => Array.from({ length: n }, (_, i) => { const [me, ai] = WAYS[kind], x = at[i + 1], [q, a] = Array.isArray(x) ? x : ['', x]; return [me(later(from, i * 120), q || `${what}第 ${i + 1} 稿看一下`), ai(later(from, i * 120 + 60), a || '看过了')]; }).flat(2);
export const talk = (kind, id, rows) => (kind === 'Claude' ? { [C(id)]: rows } : { [X(id)]: [meta(rows[0].timestamp, id), ...rows] }); // 一场对话写成一个文件
// 从 from 起，每隔 sec 秒有一次动作，一直干 min 分钟
export const working = (from, min, o, sec = 60) => Array.from({ length: Math.floor((min * 60) / sec) + 1 }, (_, i) => answers(later(from, i * sec), '在做', o));
export const turning = (from, min, sec = 60) => Array.from({ length: Math.floor((min * 60) / sec) + 1 }, (_, i) => turn(later(from, i * sec)));

export const lines = (list, eol = '\n') => list.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)) + eol).join('');
// files：相对路径 → 一组行，或写好的 Buffer
export function computer(files, name = `pc${++seq}`) {
  const root = path.join(TMP, name);
  for (const d of ['claude/projects', 'codex/sessions', 'work']) fs.mkdirSync(path.join(root, d), { recursive: true });
  for (const [f, body] of Object.entries(files)) { const p = path.join(root, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Array.isArray(body) ? lines(body) : body); }
  return { root, claudeDir: path.join(root, 'claude'), codexDir: path.join(root, 'codex'), work: path.join(root, 'work') };
}
export const C = (name) => `claude/projects/-home-lin-shop/${name}.jsonl`, X = (name) => `codex/sessions/2026/05/06/rollout-${name}.jsonl`;
export const NOW = '2026-10-28T21:30';
export async function run(files, o = {}) {
  const pc = computer(files), r = await scan({ claudeDir: pc.claudeDir, codexDir: pc.codexDir, work: pc.work, now: NOW, log: () => {}, ...o });
  const cand = JSON.parse(fs.readFileSync(path.join(r.work, 'candidates.json'), 'utf8')), digest = fs.readFileSync(path.join(r.work, 'digest.md'), 'utf8');
  // 每一份都要能被 build 收下：编号对得上，没有一页的形状不对
  assert.equal(idOf(r.data.content, cand), r.data.id); assert.equal(cand.id, r.data.id); assert.equal(digest.split('\n')[0], r.data.id);
  assert.deepEqual(clean(r.data).why, {}, '有的页形状不对，build 会整页丢掉');
  return { ...r, cand, digest, c: r.data.content, total: r.data.content.rewind?.total ?? Number(r.data.content.summary.stats.find((x) => x[1] === '句')?.[0] ?? 0) };
}
export const nth = (d) => Math.round((Date.parse(d) - Date.UTC(2026, 0, 1)) / 864e5);
export const chat = (day, list, o) => list.map((t, i) => says(`${day}T10:${String(i * 2).padStart(2, '0')}:00`, t, o));
export const FIVE = ['帮我写一张开业海报', '颜色再暖一点', '标题再短一点', '能不能一页打印完', '就用这一版'];
export const cli = (args, env = {}, file = 'scan.mjs', cwd = TMP) => spawnSync(process.execPath, [path.join(SCRIPTS, file), ...args], { encoding: 'utf8', cwd, env: { ...process.env, ...env } });
