// zstd 解压，照 RFC 8878 的格式说明从头写的，没有用第三方代码。括号里的数字是 RFC 的章节号。
// 普通脚本，全局只挂 zstdChunks(read, onChunk)：
//   read(n)      返回下一段最多 n 个字节的字节串，空串 = 结束
//   onChunk(s)   收解压出来的字节串，一段一段给
// 坏数据、截断、用了字典、窗口超过 128 MB 都抛 Error；抛错前已经解好的部分会先给出去。
// 不核对内容校验和（xxh64），只跳过那 4 个字节。
var zstdChunks = (function () {
  'use strict';

  var MAX_WINDOW = 128 * 1024 * 1024;
  var MAX_BLOCK = 128 * 1024;
  var PAD = 32;                 // 缓冲区前后的余量：位流按 4 字节取、复制按 8 字节写，会稍微越过边界
  var IN_SIZE = 512 * 1024;     // 每次向 read 要多少
  var PIECE = 8192;             // fromCharCode.apply 一次转多少，太大会撑爆参数栈
  var EMIT = 64 * 1024;         // onChunk 一次最多给多少

  function bad(why) { return new Error('zstd 数据损坏：' + why); }
  function high(v) { return 31 - Math.clz32(v); }   // 最高位的 1 在第几位

  // ---------- FSE 表 ----------
  // A[状态] = 下个状态的基数 | 要读的位数 << 10 | 附加位数 << 16；B[状态] = 基准值
  function Table(size) { this.A = new Int32Array(size); this.B = new Int32Array(size); this.log = 0; }

  var cells = new Uint8Array(512), nextState = new Int32Array(256);

  // 由概率分布建表（4.1.1）。bits / base 是每个代码的附加位数和基准值
  function buildTable(t, probs, count, log, bits, base) {
    var size = 1 << log, mask = size - 1, top = size - 1, step = (size >> 1) + (size >> 3) + 3;
    var pos = 0, s, i, n, nb;
    for (s = 0; s < count; s++) {
      if (probs[s] === -1) { cells[top--] = s; nextState[s] = 1; } else nextState[s] = probs[s];
    }
    for (s = 0; s < count; s++) {
      for (i = 0; i < probs[s]; i++) {
        cells[pos] = s;
        do pos = (pos + step) & mask; while (pos > top);
      }
    }
    if (pos !== 0) throw bad('FSE 表');
    for (i = 0; i < size; i++) {
      s = cells[i];
      n = nextState[s]++;
      nb = log - high(n);
      t.A[i] = ((n << nb) - size) | nb << 10 | bits[s] << 16;
      t.B[i] = base[s];
    }
    t.log = log;
  }

  // 代码 → 附加位数和基准值（3.1.1.3.2.1.1）
  function baselines(bits, base) {
    var out = new Int32Array(bits.length), i;
    for (i = 0; i < bits.length; i++) { out[i] = base; base += 1 << bits[i]; }
    return out;
  }
  var LL_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
  var ML_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
  var LL_BASE = baselines(LL_BITS, 0), ML_BASE = baselines(ML_BITS, 3);
  var OF_BITS = [], OF_BASE = [], ZERO = new Int32Array(256), SELF = new Int32Array(256);
  (function () {
    var i;
    // 窗口最多 128 MB，用不到 28 以上的偏移代码；给个超大值，用到时会被「偏移越界」拦下
    for (i = 0; i < 32; i++) { OF_BITS.push(i < 28 ? i : 0); OF_BASE.push(i < 28 ? 1 << i : 0x7fffffff); }
    for (i = 0; i < 256; i++) SELF[i] = i;
  })();

  // 三种代码：0 字面量长度、1 偏移、2 匹配长度
  var BITS = [LL_BITS, OF_BITS, ML_BITS], BASE = [LL_BASE, OF_BASE, ML_BASE], MAX_LOG = [9, 8, 9];
  // 预定义分布（3.1.1.3.2.2）
  var PRE = [
    [6, [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1]],
    [5, [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1]],
    [6, [1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
      -1, -1, -1, -1, -1, -1, -1]]
  ].map(function (d, k) {
    var t = new Table(1 << d[0]);
    buildTable(t, d[1], d[1].length, d[0], BITS[k], BASE[k]);
    return t;
  });

  function zstdChunks(read, onChunk) {
    // ---------- 输入：IN[ip..iend) 是还没用的字节 ----------
    var IN = new Uint8Array(PAD + IN_SIZE + MAX_BLOCK + PAD), IV = new DataView(IN.buffer);
    var ip = PAD, iend = PAD, eof = false;

    // 保证手头至少有 n 个字节（n 不超过 MAX_BLOCK），不够返回 false
    function have(n) {
      var s, i, len, at;
      if (iend - ip >= n) return true;
      IN.copyWithin(PAD, ip, iend);
      iend = PAD + (iend - ip); ip = PAD;
      while (!eof && iend - ip < n) {
        s = read(IN_SIZE);
        len = s ? s.length : 0;
        if (!len) { eof = true; break; }
        if (len > IN_SIZE) throw new Error('read 返回的比要的多');
        for (i = 0, at = iend; i < len; i++) IN[at + i] = s.charCodeAt(i);
        iend += len;
      }
      return iend - ip >= n;
    }
    function need(n) { if (!have(n)) throw new Error('zstd 数据不完整，像是被截断了'); }
    function skip(n) {
      while (n > 0) {
        need(1);
        var k = Math.min(n, iend - ip);
        ip += k; n -= k;
      }
    }

    // ---------- 输出：OUT[base..o) 是当前 frame 还能引用的内容，OUT[sent..o) 还没交出去 ----------
    var OUT = new Uint8Array(1024 * 1024), OV = new DataView(OUT.buffer);
    var o = 0, base = 0, sent = 0, windowSize = 0;

    function flush() {
      var s, end, k;
      while (sent < o) {
        end = Math.min(o, sent + EMIT);
        s = '';
        for (; sent < end; sent = k) {
          k = Math.min(end, sent + PIECE);
          s += String.fromCharCode.apply(null, OUT.subarray(sent, k));
        }
        onChunk(s);
      }
    }

    // 给下一个 block 腾地方：先扩到「窗口 + 四分之一」，再往后就把窗口挪回开头
    function room() {
      var full, keep, bigger;
      if (o - sent >= EMIT) flush();
      if (o + MAX_BLOCK + PAD <= OUT.length) return;
      flush();
      keep = Math.min(o - base, windowSize);
      full = windowSize + Math.max(windowSize >> 2, 2 * 1024 * 1024) + MAX_BLOCK + PAD;
      if (OUT.length < full) {
        bigger = new Uint8Array(Math.min(full, OUT.length * 4));
        bigger.set(OUT.subarray(o - keep, o));
        OUT = bigger;
        OV = new DataView(OUT.buffer);
      } else OUT.copyWithin(0, o - keep, o);
      base = 0; o = sent = keep;
    }

    // ---------- 每个 frame 内延续的状态 ----------
    var rep1 = 1, rep2 = 4, rep3 = 8;
    var own = [new Table(512), new Table(256), new Table(512)];   // 存 block 自带的表
    var cur = [null, null, null];                                // 当前用的表，「重复」模式沿用
    var LIT = new Uint8Array(MAX_BLOCK + PAD), LV = new DataView(LIT.buffer), litSize = 0;
    var H1 = new Uint16Array(2048);    // Huffman：符号 | 位数 << 8
    var H2 = new Int32Array(2048);     // 一次查出两个符号：符号1 | 符号2 << 8 | 总位数 << 16 | 个数 << 24
    var hufLog = 0, h2ready = false;
    var probs = new Int32Array(256), weights = new Uint8Array(256), wTable = new Table(64);

    // 读 FSE 概率分布（4.1.1），返回读完后的字节位置
    var probCount = 0, probLog = 0;
    function readProbs(at, end, maxLog, maxCount) {
      var bit = at * 8, stop = end * 8, left, n = 0, bits, v, low, cut, r;
      function peek(k) { return (IV.getInt32(bit >>> 3, true) >>> (bit & 7)) & ((1 << k) - 1); }
      probLog = peek(4) + 5; bit += 4;
      if (probLog > maxLog) throw bad('FSE 精度');
      left = 1 << probLog;
      while (left > 0) {
        if (n >= maxCount || bit >= stop) throw bad('FSE 概率');
        bits = high(left + 1) + 1;
        v = peek(bits);
        low = (1 << (bits - 1)) - 1;
        cut = (1 << bits) - 2 - left;
        if ((v & low) < cut) { v &= low; bit += bits - 1; } else { if (v > low) v -= cut; bit += bits; }
        v--;                                   // -1 表示「不到 1」
        left -= v < 0 ? 1 : v;
        probs[n++] = v;
        if (v === 0) {
          do {
            r = peek(2); bit += 2;
            if (n + r > maxCount || bit > stop) throw bad('FSE 概率');
            for (v = 0; v < r; v++) probs[n++] = 0;
          } while (r === 3);
        }
      }
      if (left < 0 || bit > stop) throw bad('FSE 概率');
      probCount = n;
      return (bit + 7) >>> 3;
    }

    // 位流从后往前读：最后一个字节最高的 1 是结束标记（4.1）。返回第一个可读位的位置
    function streamTop(from, to) {
      if (to <= from || IN[to - 1] === 0) throw bad('位流结尾');
      return (to - 1) * 8 + high(IN[to - 1]);
    }

    // 读 Huffman 表（4.2.1），返回读完后的字节位置
    function readHuffman(at, end) {
      var hb, n = 0, i, w, sum = 0, left, log, start, p, s1, s2, e, pos, len, stop;
      if (at >= end) throw bad('Huffman 表');
      hb = IN[at++];
      if (hb >= 128) {                         // 权重直接写，每个 4 位
        n = hb - 127;
        stop = at + ((n + 1) >> 1);
        if (stop > end) throw bad('Huffman 表');
        for (i = 0; i < n; i++) weights[i] = i & 1 ? IN[at + (i >> 1)] & 15 : IN[at + (i >> 1)] >> 4;
      } else {                                 // 权重用 FSE 压过，两个状态轮流
        stop = at + hb;
        if (stop > end) throw bad('Huffman 表');
        at = readProbs(at, stop, 6, 256);
        buildTable(wTable, probs, probCount, probLog, ZERO, SELF);
        start = at * 8;
        p = streamTop(at, stop);
        // 读到头以后缺的位按 0 算
        var take = function (k) {
          var v;
          p -= k;
          if (p >= start) return (IV.getInt32(p >>> 3, true) >>> (p & 7)) & ((1 << k) - 1);
          if (p + k <= start) return 0;
          v = (IV.getInt32(start >>> 3, true)) & ((1 << (p + k - start)) - 1);
          return v << (start - p);
        };
        s1 = take(probLog); s2 = take(probLog);
        if (p < start) throw bad('Huffman 权重');
        for (;;) {
          if (n > 253) throw bad('Huffman 权重');
          weights[n++] = wTable.B[s1];
          e = wTable.A[s1]; s1 = (e & 1023) + take(e >>> 10 & 63);
          if (p < start) { weights[n++] = wTable.B[s2]; break; }
          weights[n++] = wTable.B[s2];
          e = wTable.A[s2]; s2 = (e & 1023) + take(e >>> 10 & 63);
          if (p < start) { if (n > 254) throw bad('Huffman 权重'); weights[n++] = wTable.B[s1]; break; }
        }
      }
      for (i = 0; i < n; i++) {
        w = weights[i];
        if (w > 11) throw bad('Huffman 权重');
        if (w) sum += 1 << (w - 1);
      }
      if (!sum) throw bad('Huffman 权重');
      log = high(sum) + 1;                     // 最后一个符号的权重不写，补足到 2 的幂
      left = (1 << log) - sum;
      if (log > 11 || (left & (left - 1))) throw bad('Huffman 权重');
      weights[n++] = high(left) + 1;
      for (pos = 0, w = 1; w <= log; w++) {
        len = 1 << (w - 1);
        for (i = 0; i < n; i++) {
          if (weights[i] === w) { H1.fill(i | (log + 1 - w) << 8, pos, pos + len); pos += len; }
        }
      }
      if (pos !== 1 << log) throw bad('Huffman 表');
      hufLog = log; h2ready = false;
      return stop;
    }

    function buildPairs() {
      var size = 1 << hufLog, mask = size - 1, i, a, b, n;
      for (i = 0; i < size; i++) {
        a = H1[i]; n = a >> 8;
        b = H1[(i << n) & mask];
        H2[i] = n + (b >> 8) <= hufLog
          ? (a & 255) | (b & 255) << 8 | (n + (b >> 8)) << 16 | 2 << 24
          : (a & 255) | n << 16 | 1 << 24;
      }
      h2ready = true;
    }

    // 解一条 Huffman 流 IN[from..to) 到 LIT[d..end)（4.2.2）
    function huffmanStream(from, to, d, end) {
      var start = from * 8, p = streamTop(from, to), log = hufLog, mask = (1 << log) - 1;
      var iv = IV, lv = LV, lit = LIT, h1 = H1, h2 = H2, two = log * 2, safe = start + two, last = end - 4;
      var q, w, e;
      if (h2ready) {
        while (d <= last && p >= safe) {       // 取一次 32 位，查两次表，出 2～4 个符号
          q = p - two;
          w = iv.getInt32(q >>> 3, true) >>> (q & 7);
          e = h2[(w >>> log) & mask];
          lv.setInt16(d, e, true);
          d += e >>> 24; q = e >>> 16 & 255; p -= q;
          e = h2[(w >>> (log - q)) & mask];
          lv.setInt16(d, e, true);
          d += e >>> 24; p -= e >>> 16 & 255;
        }
      }
      while (d < end) {
        q = p - log;
        if (q >= start) w = iv.getInt32(q >>> 3, true) >>> (q & 7);
        else w = (iv.getInt32(from, true) & ((1 << (p - start)) - 1)) << (start - q);
        e = h1[w & mask];
        p -= e >> 8;
        if (p < start) throw bad('Huffman 流');
        lit[d++] = e;
      }
      if (p !== start) throw bad('Huffman 流');
    }

    // 字面量段（3.1.1.3.1），解到 LIT[0..litSize)，返回读完后的字节位置
    function readLiterals(at, end, blockMax) {
      var b0 = IN[at], type = b0 & 3, fmt = b0 >> 2 & 3, v, size, stop, part, s1, s2, s3;
      if (type < 2) {                          // 0 原样，1 同一个字节
        if (!(fmt & 1)) { size = b0 >> 3; at += 1; }
        else if (fmt === 1) { size = (b0 | IN[at + 1] << 8) >> 4; at += 2; }
        else { size = (b0 | IN[at + 1] << 8 | IN[at + 2] << 16) >> 4; at += 3; }
        stop = at + (type ? 1 : size);
        if (stop > end || size > blockMax) throw bad('字面量长度');
        if (type) LIT.fill(IN[at], 0, size); else LIT.set(IN.subarray(at, stop), 0);
        litSize = size;
        return stop;
      }
      // 2 带 Huffman 表，3 沿用上一张表
      v = IV.getInt32(at, true) >>> 4;
      if (fmt < 2) { size = v & 1023; stop = v >>> 10 & 1023; at += 3; }
      else if (fmt === 2) { size = v & 16383; stop = v >>> 14 & 16383; at += 4; }
      else { size = v & 262143; stop = v >>> 18 & 1023 | IN[at + 4] << 10; at += 5; }
      stop += at;
      if (stop > end || size > blockMax || !size) throw bad('字面量长度');
      if (type === 2) at = readHuffman(at, stop); else if (!hufLog) throw bad('没有可沿用的 Huffman 表');
      if (!h2ready && size > 1024) buildPairs();
      if (fmt === 0) huffmanStream(at, stop, 0, size);
      else {
        if (at + 6 > stop) throw bad('字面量长度');
        part = (size + 3) >> 2;
        if (part * 3 > size) throw bad('字面量长度');
        s1 = at + 6 + (IN[at] | IN[at + 1] << 8);
        s2 = s1 + (IN[at + 2] | IN[at + 3] << 8);
        s3 = s2 + (IN[at + 4] | IN[at + 5] << 8);
        if (s3 > stop) throw bad('字面量长度');
        // 每条流会多写最多 1 个字节，所以按顺序解，后一条盖掉前一条多写的
        huffmanStream(at + 6, s1, 0, part);
        huffmanStream(s1, s2, part, part * 2);
        huffmanStream(s2, s3, part * 2, part * 3);
        huffmanStream(s3, stop, part * 3, size);
      }
      litSize = size;
      return stop;
    }

    // 序列段（3.1.1.3.2）：读三张表，再边解边复制
    function readSequences(at, end, limit) {
      var b0, count, modes, k, mode, t, s;
      if (at >= end) throw bad('序列段');
      b0 = IN[at++];
      if (b0 < 128) count = b0;
      else if (b0 < 255) count = (b0 - 128 << 8) + IN[at++];
      else { count = IN[at] + (IN[at + 1] << 8) + 0x7f00; at += 2; }
      if (at > end) throw bad('序列段');
      if (!count) {
        if (at !== end || o + litSize > limit) throw bad('序列段');
        OUT.set(LIT.subarray(0, litSize), o);
        o += litSize;
        return;
      }
      if (at >= end) throw bad('序列段');
      modes = IN[at++];
      if (modes & 3) throw bad('序列段');
      for (k = 0; k < 3; k++) {
        mode = modes >> (6 - k * 2) & 3;
        t = own[k];
        if (mode === 0) cur[k] = PRE[k];
        else if (mode === 1) {
          if (at >= end) throw bad('序列段');
          s = IN[at++];
          if (s >= BITS[k].length) throw bad('序列代码');
          t.A[0] = BITS[k][s] << 16; t.B[0] = BASE[k][s]; t.log = 0;
          cur[k] = t;
        } else if (mode === 2) {
          at = readProbs(at, end, MAX_LOG[k], BITS[k].length);
          buildTable(t, probs, probCount, probLog, BITS[k], BASE[k]);
          cur[k] = t;
        } else if (!cur[k]) throw bad('没有可沿用的 FSE 表');
      }
      runSequences(at, end, count, limit);
    }

    function runSequences(from, to, count, limit) {
      var iv = IV, out = OUT, ov = OV, lit = LIT, lv = LV;
      var llA = cur[0].A, llB = cur[0].B, ofA = cur[1].A, ofB = cur[1].B, mlA = cur[2].A, mlB = cur[2].B;
      var start = from * 8, p = streamTop(from, to), low = base, at = o, lp = 0, lend = litSize;
      var r1 = rep1, r2 = rep2, r3 = rep3;
      var ls, os, ms, la, oa, ma, ll, ml, off, n, m, w, e, s;

      n = cur[0].log; p -= n; ls = (iv.getInt32(p >>> 3, true) >>> (p & 7)) & ((1 << n) - 1);
      n = cur[1].log; p -= n; os = (iv.getInt32(p >>> 3, true) >>> (p & 7)) & ((1 << n) - 1);
      n = cur[2].log; p -= n; ms = (iv.getInt32(p >>> 3, true) >>> (p & 7)) & ((1 << n) - 1);

      for (;;) {
        la = llA[ls]; ll = llB[ls];
        oa = ofA[os]; off = ofB[os];
        ma = mlA[ms]; ml = mlB[ms];

        // 附加位：偏移、匹配长度、字面量长度。取一次 32 位最多能用 25 位
        n = oa >>> 16;
        if (n > 25) { n -= 16; p -= n; off += ((iv.getInt32(p >>> 3, true) >>> (p & 7)) & ((1 << n) - 1)) << 16; n = 16; }
        p -= n;
        off += (iv.getInt32(p >>> 3, true) >>> (p & 7)) & ((1 << n) - 1);
        n = ma >>> 16;
        if (n) { p -= n; ml += (iv.getInt32(p >>> 3, true) >>> (p & 7)) & ((1 << n) - 1); }
        n = la >>> 16;
        if (n) { p -= n; ll += (iv.getInt32(p >>> 3, true) >>> (p & 7)) & ((1 << n) - 1); }
        if (p < start) throw bad('序列流');

        // 重复偏移（3.1.1.5）
        if (off > 3) { off -= 3; r3 = r2; r2 = r1; r1 = off; }
        else {
          if (ll === 0) off++;
          if (off === 1) off = r1;
          else {
            if (off === 2) off = r2;
            else { off = off === 3 ? r3 : r1 - 1; r3 = r2; }
            r2 = r1; r1 = off;
          }
        }

        e = at + ll;
        s = e - off;
        if (ll > lend - lp || ml > limit - e || off <= 0 || s < low) throw bad('序列越界');

        // 字面量。短的按 8 字节一组复制，多写的部分随后会被盖掉
        if (ll > 96) out.set(lit.subarray(lp, lp + ll), at);
        else {
          for (n = lp; at < e; at += 8, n += 8) {
            ov.setInt32(at, lv.getInt32(n, true), true);
            ov.setInt32(at + 4, lv.getInt32(n + 4, true), true);
          }
        }
        lp += ll;

        // 匹配。来源和去处可以重叠
        at = e; e += ml;
        if (off >= 8) {
          if (ml > 160 && off >= ml) out.copyWithin(at, s, s + ml);
          else {
            for (; at < e; at += 8, s += 8) {
              ov.setInt32(at, ov.getInt32(s, true), true);
              ov.setInt32(at + 4, ov.getInt32(s + 4, true), true);
            }
          }
        } else if (off === 1) out.fill(out[s], at, e);
        else while (at < e) out[at++] = out[s++];
        at = e;

        if (--count === 0) break;

        // 换到下个状态：字面量长度、匹配长度、偏移
        n = la >>> 10 & 63; m = ma >>> 10 & 63;
        p -= n + m;
        w = iv.getInt32(p >>> 3, true) >>> (p & 7);
        ms = (ma & 1023) + (w & ((1 << m) - 1));
        ls = (la & 1023) + ((w >>> m) & ((1 << n) - 1));
        n = oa >>> 10 & 63;
        p -= n;
        os = (oa & 1023) + ((iv.getInt32(p >>> 3, true) >>> (p & 7)) & ((1 << n) - 1));
      }
      if (p !== start) throw bad('序列流没有正好读完');

      n = lend - lp;                           // 剩下的字面量
      if (n > limit - at) throw bad('block 太大');
      out.set(lit.subarray(lp, lend), at);
      o = at + n;
      rep1 = r1; rep2 = r2; rep3 = r3;
    }

    // 一个 frame（3.1.1），magic 已经读过
    function readFrame() {
      var d, single, b, n, i, size = -1, idSize, id = 0, last, type, blockMax, total = 0, before, end, h;
      need(1);
      d = IN[ip++];
      if (d & 8) throw bad('frame 头');
      single = d >> 5 & 1;
      if (!single) {
        need(1);
        b = IN[ip++];
        n = Math.pow(2, 10 + (b >> 3));
        windowSize = n + n / 8 * (b & 7);
      }
      idSize = [0, 1, 2, 4][d & 3];
      n = [single, 2, 4, 8][d >> 6];           // 内容大小占几个字节，0 = 没写
      need(idSize + n);
      for (i = 0; i < idSize; i++) id |= IN[ip++];
      if (id) throw new Error('zstd 文件用了字典，这里不支持');
      if (n) {
        for (size = 0, i = n - 1; i >= 0; i--) size = size * 256 + IN[ip + i];
        if (n === 2) size += 256;
        ip += n;
      }
      if (single) windowSize = size;
      if (windowSize > MAX_WINDOW) throw new Error('zstd 窗口超过 128 MB，这里不支持');
      blockMax = Math.min(windowSize, MAX_BLOCK);

      rep1 = 1; rep2 = 4; rep3 = 8;
      cur[0] = cur[1] = cur[2] = null;
      hufLog = 0;
      base = o;
      do {
        need(3);
        h = IN[ip] | IN[ip + 1] << 8 | IN[ip + 2] << 16;
        ip += 3;
        last = h & 1; type = h >> 1 & 3; n = h >> 3;
        if (type === 3 || n > blockMax) throw bad('block 头');
        room();
        before = o;
        if (type === 0) {                      // 原样
          need(n);
          OUT.set(IN.subarray(ip, ip + n), o);
          ip += n; o += n;
        } else if (type === 1) {               // 一个字节重复 n 次
          need(1);
          OUT.fill(IN[ip++], o, o + n);
          o += n;
        } else {                               // 压缩过
          if (n < 2) throw bad('block 头');
          need(n);
          end = ip + n;
          readSequences(readLiterals(ip, end, blockMax), end, o + blockMax);
          ip = end;
        }
        total += o - before;
        if (size >= 0 && total > size) { o = before; throw bad('内容比声明的长'); }
      } while (!last);
      if (size >= 0 && total !== size) throw bad('内容长度和声明的不一致');
      if (d & 4) skip(4);                      // 内容校验和：只跳过，不核对
    }

    try {
      while (have(1)) {
        need(4);
        var magic = IV.getUint32(ip, true);
        ip += 4;
        if (magic === 0xFD2FB528) readFrame();
        else if (magic >= 0x184D2A50 && magic <= 0x184D2A5F) {   // 可跳过的 frame（3.1.2）
          need(4);
          magic = IV.getUint32(ip, true);
          ip += 4;
          skip(magic);
        } else throw new Error('不是 zstd 数据');
      }
    } catch (err) {
      flush();
      throw err;
    }
    flush();
  }

  return zstdChunks;
})();
