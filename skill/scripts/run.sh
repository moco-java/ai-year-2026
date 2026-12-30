#!/bin/bash
# 入口。Mac 用系统自带的 osascript，不需要装 Node；别的系统没有它，有 Node 就用 Node，跑的是同一份代码。
#   bash run.sh scan  [--work 目录] [--claude-dir 目录] [--codex-dir 目录] [--now 时间]
#   bash run.sh build [--work 目录] [--out 目录] [--plain | --final] [--no-open]
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)" || exit 1
now="$(pwd -P 2>/dev/null)" || now="/" # 当前目录可能已经被删了
if [ -x /usr/bin/osascript ]; then exec /usr/bin/osascript -l JavaScript "$here/year.js" "$here" "$now" "$@"; fi
if command -v node >/dev/null 2>&1; then exec node "$here/run.mjs" "$@"; fi
echo "失败：这个系统没有自带能用的脚本程序。Linux 上要先装 Node（18 以上）再来" >&2
exit 1
