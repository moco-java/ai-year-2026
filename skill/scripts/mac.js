// Mac 上真正读写文件的那一层，跑在系统自带的 osascript 里（JavaScript for Automation）。由 run.sh 叫起来：
//   osascript -l JavaScript mac.js <脚本目录> <当前目录> scan|build ……
// 每个方法做什么，见 shim.js 开头；「字节串」是每个字符一个字节的字符串
ObjC.import('Foundation');
ObjC.import('stdlib');
ObjC.bindFunction('rename', ['int', ['char *', 'char *']]);
ObjC.bindFunction('getuid', ['int', []]);
ObjC.bindFunction('getppid', ['int', []]);
ObjC.bindFunction('umask', ['int', ['int']]);
ObjC.bindFunction('sigignore', ['int', ['int']]);

(function () {
  'use strict';
  const fm = $.NSFileManager.defaultManager, info = $.NSProcessInfo.processInfo, js = ObjC.unwrap, LATIN1 = 5, UTF8 = 4;
  const all = ObjC.deepUnwrap(info.arguments), [scripts, cwd, ...args] = all.slice(all.findIndex((x) => /(^|\/)mac\.js$/.test(x)) + 1);
  const env = (k) => js(info.environment.objectForKey(k)) || undefined;

  // 系统给的错误号换成 .mjs 认得的那几个
  const CODES = { 4: 'ENOENT', 260: 'ENOENT', 257: 'EACCES', 513: 'EACCES', 516: 'EEXIST', 640: 'ENOSPC', 642: 'EROFS' }, POSIX = { 1: 'EPERM', 2: 'ENOENT', 13: 'EACCES', 17: 'EEXIST', 20: 'ENOTDIR', 21: 'EISDIR', 28: 'ENOSPC', 30: 'EROFS' };
  const fail = (code, p) => Object.assign(new Error(`${code}: ${p}`), { code });
  const codeOf = (e) => { const u = e.userInfo.objectForKey('NSUnderlyingError'); return (!u.isNil() && js(u.domain) === 'NSPOSIXErrorDomain' && POSIX[u.code]) || CODES[e.code] || 'EIO'; };
  const sure = (f, p) => { const e = $(), r = f(e); if (!r || (r.isNil && r.isNil())) throw fail(e.isNil() ? 'EIO' : codeOf(e), p); return r; };

  // 不放掉的话，读多少就占多少内存
  const text = (data, enc) => { const s = $.NSString.alloc.initWithDataEncoding(data, enc), t = js(s); s.release; return t; };
  const bytes = (s) => $(s).dataUsingEncoding(LATIN1);
  const TYPE = { NSFileTypeRegular: 'file', NSFileTypeDirectory: 'dir', NSFileTypeSymbolicLink: 'link' };
  let open = null; // 正在读的那个文件，一段一段读时不用反复打开

  const H = {
    platform: 'darwin', me: 'bash run.sh', home: env('HOME') || js($.NSHomeDirectory()), tmp: (env('TMPDIR') || js($.NSTemporaryDirectory())).replace(/(.)\/+$/, '$1'), cwd, scripts, args, env,
    cpus: Number(info.activeProcessorCount), totalmem: Number(info.physicalMemory), freemem: 0, uid: $.getuid(),
    stat(p, follow) {
      if (follow) { try { p = H.real(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
      const e = $(), a = fm.attributesOfItemAtPathError(p, e);
      if (a.isNil()) { const c = codeOf(e); if (c === 'ENOENT' || c === 'ENOTDIR') return null; throw fail(c, p); }
      const get = (k) => js(a.objectForKey(k));
      return { size: Number(get('NSFileSize')), mtimeMs: get('NSFileModificationDate').getTime(), type: TYPE[get('NSFileType')] || 'other', mode: Number(get('NSFilePosixPermissions')), uid: Number(get('NSFileOwnerAccountID')) };
    },
    list(p) {
      const dir = p.replace(/\/?$/, '/');
      return ObjC.deepUnwrap(sure((e) => fm.contentsOfDirectoryAtPathError(p, e), p)).map((name) => ({ name, get type() { try { return H.stat(dir + name, false)?.type || 'other'; } catch { return 'other'; } } }));
    },
    read(p, start, n) {
      if (boss && (boss === 1 || $.getppid() !== boss)) { try { H.remove(args[1]); } catch { /* 别的帮手已经清掉了 */ } $.exit(1); } // 主进程被停掉了，帮手也得跟着走，不能自己一直跑下去
      if (open?.p !== p) {
        if (open) open.h.closeFile;
        open = null; const h = sure((e) => $.NSFileHandle.fileHandleForReadingFromURLError($.NSURL.fileURLWithPath(p), e), p);
        if (H.stat(p, true)?.type === 'dir') throw fail('EISDIR', p);
        open = { p, h, at: 0 };
      }
      if (open.at !== start) open.h.seekToFileOffset(start);
      const d = sure((e) => open.h.readDataUpToLengthError(n, e), p), s = text(d, LATIN1); open.at = start + s.length;
      if (s.length < n) { open.h.closeFile; open = null; }
      return s;
    },
    write(p, s, mode, flag) {
      const d = bytes(s), there = H.stat(p, true);
      if (there && flag === 'wx') throw fail('EEXIST', p);
      if (there && flag === 'a') { const h = sure((e) => $.NSFileHandle.fileHandleForWritingToURLError($.NSURL.fileURLWithPath(p), e), p); h.seekToEndOfFile; h.writeData(d); h.closeFile; return; }
      if (there || !fm.createFileAtPathContentsAttributes(p, d, $({ NSFilePosixPermissions: mode & ~mask }))) sure((e) => d.writeToFileOptionsError(p, 0, e), p);
    },
    mkdir(p, mode) { sure((e) => fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(p, true, $({ NSFilePosixPermissions: mode & ~mask }), e), p); },
    mkdtemp(prefix) {
      for (let i = 0; i < 20; i++) { const p = prefix + js($.NSUUID.UUID.UUIDString).replace(/-/g, '').slice(0, 6), e = $(); if (fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(p, false, $({ NSFilePosixPermissions: 0o700 }), e)) return p; if (codeOf(e) !== 'EEXIST') throw fail(codeOf(e), p); }
      throw fail('EEXIST', prefix);
    },
    rename(a, b) { if ($.rename(a, b) !== 0) throw fail(H.stat(a, false) ? 'EACCES' : 'ENOENT', a); },
    remove(p) { if (H.stat(p, false)) sure((e) => fm.removeItemAtPathError(p, e), p); },
    copy(a, b) { let s = ''; for (let at = 0, x; (x = H.read(a, at, 4 << 20)); at += x.length) s += x; H.write(b, s, 0o644, 'w'); }, // 只抄内容：「从网上下载的」这种记号抄过去，打开网页时会弹警告
    real(p) {
      const u = $.NSURL.fileURLWithPath(p).URLByResolvingSymlinksInPath, o = $(), e = $();
      if (!u.checkResourceIsReachableAndReturnError(e)) throw fail(codeOf(e), p);
      const out = Ref(); return (u.getResourceValueForKeyError(out, 'NSURLCanonicalPathKey', null) && js(out[0])) || js(u.path);
    },
    chmod(p, mode) { sure((e) => fm.setAttributesOfItemAtPathError($({ NSFilePosixPermissions: mode }), p, e), p); },
    print(t) { $.NSFileHandle.fileHandleWithStandardOutput.writeData($(t).dataUsingEncoding(UTF8)); },
    warn(t) { $.NSFileHandle.fileHandleWithStandardError.writeData($(t).dataUsingEncoding(UTF8)); },
    memory: () => { try { const t = task('/bin/ps', ['-o', 'rss=', '-p', String(info.processIdentifier)]); return Math.round((parseInt(text(t.out.readDataToEndOfFile, UTF8), 10) || 0) / 1024) + helpers; } catch { return 0; } }, // 沙盒里不让跑 ps，查不到就不说
    // 点名用默认浏览器开：.html 有时会被别的软件（编辑器）抢走
    open(file) {
      let app = ''; try { ObjC.import('AppKit'); app = js($.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString('https://example.com')).path) || ''; } catch { /* 查不到就让系统自己挑 */ }
      for (const a of [...(app ? [['-a', app, file]] : []), [file]]) {
        try { const t = task('/usr/bin/env', ['open', ...a]).t; for (let i = 0; i < 60 && t.isRunning; i++) $.NSThread.sleepForTimeInterval(0.1); if (t.isRunning || t.terminationStatus === 0) return true; } catch { /* 换下一种 */ }
      }
      return false;
    },
  };
  const mask = $.umask(0o22); $.umask(mask);
  $.sigignore(13); // 帮手中途倒了，再往它的管子里写会收到 SIGPIPE，默认是整个退出
  const boss = args[0] === '--read' ? $.getppid() : 0;
  let helpers = 0; // 帮忙读文件的几个进程占的内存，MB

  function task(cmd, list, stdin) {
    const t = $.NSTask.alloc.init, out = $.NSPipe.pipe; t.launchPath = cmd; t.arguments = $(list); t.standardOutput = out;
    if (stdin) t.standardInput = stdin; else t.standardError = $.NSFileHandle.fileHandleWithNullDevice;
    t.launch; return { t, out: out.fileHandleForReading };
  }

  // 记录多的时候分给几个帮手一起读。先用系统自带的 jsc：同样的代码，它比 osascript 快十来倍，但一次要把整个文件读进内存，
  // 太大的不给它；没有它、它倒了、它读不了的，再交给 osascript
  const JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc';
  H.readAll = async (jobs, log, thaw) => {
    const done = [], has = new Set(), left = (f = () => true) => jobs.map((_, id) => id).filter((id) => !has.has(id) && f(jobs[id])).sort((a, b) => (jobs[b].size || 0) - (jobs[a].size || 0)); let told = Date.now();
    const n = Math.min(8, Math.max(1, H.cpus - 2), Math.max(1, Math.floor(H.totalmem / 4 / (300 << 20))));
    const run = (fast, ids, count, each) => {
      const lots = []; let sum = Infinity; // 小文件合起来领，免得几万个文件领几万次；大的一个就是一份
      for (const id of ids) { const size = jobs[id].size || 0; if (each || sum + size > 16e6 || lots[lots.length - 1].length > 200) { lots.push([]); sum = 0; } lots[lots.length - 1].push({ id, job: jobs[id] }); sum += size; }
      if (!lots.length) return;
      const desk = H.mkdtemp(`${H.tmp}/year-2026-read-`), team = []; let next = 0, mb = 0; // 帮手读完第几份，就在这里放一个叫那个号的空文件
      try {
        H.write(`${desk}/list`, unescape(encodeURIComponent(JSON.stringify(lots))), 0o600, 'w'); // 只有文件的位置和大小，没有里面的话
        for (let i = 0; i < Math.min(count, lots.length); i++) { const pipe = $.NSPipe.pipe; team.push({ ...(fast ? task(JSC, [`${scripts}/jsc.js`, '--', scripts, desk], pipe) : task('/usr/bin/osascript', ['-l', 'JavaScript', `${scripts}/mac.js`, scripts, cwd, '--read', desk], pipe)), to: pipe.fileHandleForWriting, on: [] }); }
        for (;;) {
          const ready = new Set(ObjC.deepUnwrap(fm.contentsOfDirectoryAtPathError(desk, null))), here = team.filter((w) => w.t.isRunning);
          for (const w of here) w.on = w.on.filter((k) => !ready.has(`${k}`));
          for (const deep of [1, 2, 3]) for (const w of here) if (next < lots.length && w.on.length < deep && (deep === 1 || lots[next].length > 1) && w.to.writeDataError($(`${next}\n`).dataUsingEncoding(UTF8), null)) w.on.push(next++); // 小的多给两份，省得等
          if (!here.some((w) => w.on.length)) break;
          if (Date.now() - told > 15000) { told = Date.now(); log(`读到第 ${has.size + lots.filter((_, k) => ready.has(`${k}`)).reduce((a, l) => a + l.length, 0)} 个文件，一共 ${jobs.length} 个`); }
          $.NSThread.sleepForTimeInterval(0.03);
        }
        for (const w of team) w.to.closeFile;
        for (const w of team) {
          const t = text(w.out.readDataToEndOfFile, UTF8) || '', a = t.indexOf('\n'), b = t.lastIndexOf('\n', t.length - 2); w.t.waitUntilExit;
          if (w.t.terminationStatus !== 0 || a < 0 || b <= a) continue; // 这个帮手倒了，它读的那些后面重读
          const ids = JSON.parse(t.slice(0, a)), rs = thaw(t.slice(a + 1, b)); ids.forEach((id, i) => { has.add(id); done.push({ job: jobs[id], r: rs[i] }); }); mb += +t.slice(b + 1) || 0;
        }
      } catch (e) { if (!fast) throw e; } finally { helpers = Math.max(helpers, mb); H.remove(desk); }
    };
    if (fm.isExecutableFileAtPath(JSC)) run(true, left((j) => (j.size || 0) < (/\.zst$/.test(j.file) ? 1e9 : 128e6)), Math.min(n, Math.max(2, Math.floor(H.totalmem / 2 ** 32)))); // 一个最多占 1 GB 多，加起来不超过内存的四分之一
    run(false, left(), n);
    run(false, left(), 1, true); // 又有倒的，多半是内存不够：一个一个来
    for (const id of left()) { run(false, [id], 1); if (!has.has(id)) { has.add(id); done.push({ job: jobs[id], r: { error: 'ERR_WORKER_OUT_OF_MEMORY' } }); } }
    return done;
  };

  const load = (name) => (0, eval)(`${js($.NSString.stringWithContentsOfFileEncodingError(`${scripts}/${name}`, UTF8, null))}\n//# sourceURL=${name}`);
  const end = (code) => $.exit(code);
  load('zstd.js'); load('shim.js');
  if (args[0] === '--read') {
    const from = $.NSFileHandle.fileHandleWithStandardInput; let got = '';
    const line = () => { let i; while ((i = got.indexOf('\n')) < 0) { const d = from.availableData; if (!Number(d.length)) return ''; got += text(d, UTF8); } const l = got.slice(0, i); got = got.slice(i + 1); return l; };
    const lots = JSON.parse(js($.NSString.stringWithContentsOfFileEncodingError(`${args[1]}/list`, UTF8, null)));
    workYear(H, nextOf(lots, line, (k) => H.write(`${args[1]}/${k}`, '', 0o600, 'w'))).then((t) => { H.print(`${t}\n${H.memory()}\n`); end(0); }, () => end(1));
  } else runYear(H).then(end, (e) => { H.warn(`失败，脚本出错了：${e?.message || e}\n`); end(1); });
}());
void 0;
