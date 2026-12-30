#!/usr/bin/env bash
# 安装脚本测试：全部在临时 HOME 里真装真卸，不碰本机。
# 前面几段装的是真的 install.sh 和 SKILL.md、占位的脚本和页面，跑得快；最后一段用真的 skill/ 装一次，一直走到网页。
set -eo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PKG="$(cd "${HERE}/.." && pwd)"
SK="2026"
fail() { echo "FAIL: $*"; exit 1; }

# 分两步取真实路径（macOS 的 /var 是软链，两种写法比不到一起）。
# 不能合成一行：mktemp 失败时 cd "" 会留在当前目录，退出时就把当前目录删了
TMP="$(mktemp -d)"
TMP="$(cd "$TMP" && pwd -P)"
trap 'rm -rf "$TMP"' EXIT

# ---- 占位的包 ----
P="${TMP}/pkg"
mkdir -p "${P}/skill/scripts" "${P}/skill/assets"
cp "${PKG}/install.sh" "$P/"
cp "${PKG}/skill/SKILL.md" "${P}/skill/"
for f in run.mjs scan.mjs rules.mjs build.mjs shim.js zstd.js mac.js jsc.js run.ps1 win.html; do echo x > "${P}/skill/scripts/${f}"; done
# 占位的入口：和真的一样，参数不认识就打印用法、退出码 2
usage_sh() { printf '#!/bin/bash\necho "用法：scan [--claude-dir 目录]" >&2\nexit 2\n'; }
usage_sh > "${P}/skill/scripts/run.sh"
for f in flow.html blocks.html candy.html stars.html cat.html share.js styles.js art.js guard.js; do echo x > "${P}/skill/assets/${f}"; done
mkdir "${P}/skill/assets/thumbs"; for f in flow stars cat candy blocks; do echo x > "${P}/skill/assets/thumbs/${f}.jpg"; done

inst() { local h="$1"; shift; HOME="$h" /bin/bash "${P}/install.sh" "$@" 2>&1; }   # $1 = HOME
# 换个系统名再装：$1 = 系统名  $2 = HOME。放在最前面的 uname 是假的
as() { local d="${TMP}/sys-$1"; mkdir -p "$d"; printf '#!/bin/sh\necho "%s"\n' "$1" > "${d}/uname"; chmod +x "${d}/uname"; PATH="${d}:${PATH}" inst "$2" "${@:3}"; }
empty() { [[ -z "$(ls -A "$1")" ]]; }

# 生成网页时要的页面文件，安装时也都要查到，不然装完说没问题、一跑就缺文件
if [[ -f "${PKG}/skill/scripts/build.mjs" ]]; then
  for f in $(grep '^const NEED' "${PKG}/skill/scripts/build.mjs" | grep -oE "'[^']+'" | tr -d "'") flow.html; do
    grep -q "assets/${f}" "${PKG}/install.sh" || fail "build.mjs 要 assets/${f}，install.sh 没查"
  done
fi

# ---- 语法、帮助、参数 ----
/bin/bash -n "${PKG}/install.sh"
/bin/bash "${PKG}/install.sh" --help | grep -q -- '--uninstall' || fail "--help 没列出参数"
if /bin/bash "${PKG}/install.sh" --help | grep -q 'pipefail'; then fail "--help 泄漏 shell 语句"; fi
if grep -qE '^set +-[a-zA-Z]*u' "${PKG}/install.sh"; then fail "install.sh 不能用 set -u"; fi
mkdir -p "${TMP}/h0"
if inst "${TMP}/h0" --oops >/dev/null; then fail "不认识的参数应当报错"; fi
empty "${TMP}/h0" || fail "参数错时不应写文件"

# 没下载全：少哪个说哪个，一个文件都不动
mkdir -p "${TMP}/half/.claude"; mv "${P}/skill/assets/thumbs/candy.jpg" "${TMP}/a.jpg"
out="$(inst "${TMP}/half")" && fail "少一个文件应当停下"
echo "$out" | grep -q '里缺: assets/thumbs/candy.jpg$' || fail "没说少了哪个文件: ${out}"
empty "${TMP}/half/.claude" && [[ ! -e "${TMP}/half/.agents" ]] || fail "少文件时不应动任何东西"
mv "${TMP}/a.jpg" "${P}/skill/assets/thumbs/candy.jpg"

# ---- 1) 电脑上没有 Node 也能装好；自检真的会跑一次脚本 ----
# 系统自带的命令全放进来，只去掉 node，这样 PATH 里真的没有它
mkdir -p "${TMP}/bin"
ln -sf /bin/* /usr/bin/* "${TMP}/bin/"; rm -f "${TMP}/bin/"node*
if PATH="${TMP}/bin" /bin/bash -c 'command -v node' >/dev/null; then fail "测试没准备好：PATH 里还有 node"; fi
mkdir -p "${TMP}/h1/.claude" "${TMP}/h1/.codex"
out="$(PATH="${TMP}/bin" as Darwin "${TMP}/h1")" || fail "没有 Node 应当能装: ${out}"
[[ "$out" == *"脚本能跑"* && "$out" == *"装好了"* ]] || fail "没有 Node 时自检没过: ${out}"
[[ -f "${TMP}/h1/.claude/skills/${SK}/SKILL.md" && -f "${TMP}/h1/.codex/skills/${SK}/SKILL.md" ]] || fail "没有 Node 时没装全"
if echo "$out" | grep -qi 'node'; then fail "Mac 上不该提 Node: ${out}"; fi
PATH="${TMP}/bin" as Darwin "${TMP}/h1" --doctor >/dev/null || fail "没有 Node 时检查应当通过"

# 脚本跑不起来（比如公司不让用 osascript）：安装和检查都要说出来，还要带上它打印的那句
mkdir -p "${TMP}/h2/.claude"; printf '#!/bin/bash\necho "osascript: Operation not permitted" >&2\nexit 1\n' > "${P}/skill/scripts/run.sh"
out="$(as Darwin "${TMP}/h2")" && fail "脚本跑不起来，安装应当报出来"
[[ "$out" == *"Operation not permitted"* && "$out" == *"跑不起来"* && "$out" != *"装好了"* ]] || fail "跑不起来时没说清楚: ${out}"
as Darwin "${TMP}/h2" --doctor >/dev/null && fail "脚本跑不起来，检查不该通过"
printf '#!/bin/bash\nexit 0\n' > "${P}/skill/scripts/run.sh"
out="$(as Darwin "${TMP}/h2")" && fail "什么都没打印，不能算能跑"
[[ "$out" == *"什么都没有"* ]] || fail "什么都没打印时没说清楚: ${out}"
usage_sh > "${P}/skill/scripts/run.sh"

# Windows 的 Git Bash：走 run.ps1，路径换成 Windows 的写法（这里的 powershell、cygpath 是假的，没有实机测过）
mkdir -p "${TMP}/win" "${TMP}/h3/.claude"
cat > "${TMP}/win/cygpath" <<'X'
#!/bin/sh
printf '%s\n' 'C:\fake\run.ps1'
X
cat > "${TMP}/win/powershell" <<'X'
#!/bin/sh
printf '%s\n' "$*" > "$(dirname "$0")/args"; echo "  scan [--claude-dir x]"; exit 2
X
chmod +x "${TMP}/win/cygpath" "${TMP}/win/powershell"
out="$(PATH="${TMP}/win:${PATH}" as MINGW64_NT-10.0-22631 "${TMP}/h3")" || fail "Git Bash 里应当能装: ${out}"
[[ "$(cat "${TMP}/win/args")" == '-NoProfile -ExecutionPolicy Bypass -File C:\fake\run.ps1 --help' ]] || fail "调 PowerShell 的参数不对: $(cat "${TMP}/win/args")"
# Linux：没有自带的脚本程序，照样装，说清楚要有 Node
mkdir -p "${TMP}/h3b/.claude"; out="$(as Linux "${TMP}/h3b")" || fail "Linux 上应当能装: ${out}"
[[ "$out" == *"要有 Node"* ]] || fail "Linux 上没说要有 Node: ${out}"

# ---- 2) 安装包缺文件：停下，不留半成品 ----
mkdir -p "${TMP}/h4"; mv "${P}/skill/scripts/scan.mjs" "${TMP}/scan.bak"
out="$(inst "${TMP}/h4")" && fail "缺文件应当停下"
echo "$out" | grep -q 'scripts/scan.mjs' || fail "没说缺哪个文件"
empty "${TMP}/h4" || fail "缺文件时不应写文件"
mv "${TMP}/scan.bak" "${P}/skill/scripts/scan.mjs"

# ---- 3) 只有 Claude，而且从没用过技能（没有 skills 目录）；用户名带空格 ----
H="${TMP}/only claude"; mkdir -p "${H}/.claude"
inst "$H" --dry-run >/dev/null || fail "预演失败"
[[ "$(ls -A "$H")" == ".claude" ]] && empty "${H}/.claude" || fail "预演不应写文件"
inst "$H" >/dev/null || fail "只有 Claude 时安装失败"
[[ -L "${H}/.claude/skills/${SK}" && -f "${H}/.claude/skills/${SK}/SKILL.md" ]] || fail "Claude 找不到技能"
[[ ! -e "${H}/.codex" && ! -e "${H}/.cursor" ]] || fail "不应替用户建没装的客户端目录"
inst "$H" --doctor >/dev/null || fail "装完检查应当通过"
# 后来被换成别人写的同名技能，检查要说出来
rm "${H}/.claude/skills/${SK}"; mkdir "${H}/.claude/skills/${SK}"; printf -- '---\nname: 2026\n---\n别人写的\n' > "${H}/.claude/skills/${SK}/SKILL.md"
out="$(inst "$H" --doctor)" && fail "别人的同名技能，检查不该通过"
[[ "$out" == *"别的同名技能"* ]] || fail "没说清楚是同名技能"

# ---- 4) 只有 Codex ----
H="${TMP}/codex"; mkdir -p "${H}/.codex"
inst "$H" >/dev/null || fail "只有 Codex 时安装失败"
[[ -f "${H}/.agents/skills/${SK}/SKILL.md" && -f "${H}/.codex/skills/${SK}/SKILL.md" ]] || fail "Codex 找不到技能"
[[ ! -e "${H}/.claude" ]] || fail "不应替用户建 .claude"

# ---- 5) 都有，外加 Cursor；重装要去掉旧版多出来的文件 ----
H="${TMP}/both"; mkdir -p "${H}/.claude/skills" "${H}/.codex/skills" "${H}/.cursor/skills"
inst "$H" >/dev/null || fail "安装失败"
echo old > "${H}/.agents/skills/${SK}/scripts/old.mjs"; echo old > "${H}/.cursor/skills/${SK}/old.txt"
inst "$H" >/dev/null || fail "重装失败"
[[ ! -e "${H}/.agents/skills/${SK}/scripts/old.mjs" && ! -e "${H}/.cursor/skills/${SK}/old.txt" ]] || fail "重装后还留着旧文件"
[[ -z "$(find "${H}/.agents/skills" -name '.2026.*')" ]] || fail "留下了安装用的临时目录"
[[ -d "${H}/.cursor/skills/${SK}" && ! -L "${H}/.cursor/skills/${SK}" ]] || fail "Cursor 应是真实拷贝"
[[ -L "${H}/.claude/skills/${SK}" && -L "${H}/.codex/skills/${SK}" ]] || fail "Claude、Codex 应是软链"
diff -r "${P}/skill" "${H}/.agents/skills/${SK}" >/dev/null || fail "装进去的和源文件不一样"

# ---- 6) 卸载：技能删干净，用户的网页留着 ----
mkdir -p "${H}/2026-ai-report"; echo mine > "${H}/2026-ai-report/flow.html"
inst "$H" --uninstall | grep -q '2026-ai-report' || fail "卸载时没说网页留在哪"
for d in .agents .claude .codex .cursor; do
  [[ ! -e "${H}/${d}/skills/${SK}" && ! -L "${H}/${d}/skills/${SK}" ]] || fail "${d} 有残留"
done
[[ -f "${H}/2026-ai-report/flow.html" ]] || fail "卸载不应删用户的网页"
if inst "$H" --doctor >/dev/null; then fail "卸载后检查应报问题"; fi

# ---- 7) 同名但不是这个技能的目录：不覆盖、不删 ----
H="${TMP}/other"; mkdir -p "${H}/.claude/skills/${SK}" "${H}/.codex"; echo 别人的 > "${H}/.claude/skills/${SK}/note.txt"
out="$(inst "$H")" && fail "同名的别人的目录应当停下"
echo "$out" | grep -q '不是这个技能' || fail "没说清楚为什么停"
[[ -f "${H}/.claude/skills/${SK}/note.txt" && ! -e "${H}/.agents" ]] || fail "动了别人的目录，或留下半成品"
inst "$H" --uninstall >/dev/null || fail "卸载报错"
[[ -f "${H}/.claude/skills/${SK}/note.txt" ]] || fail "卸载删了别人的目录"
# 名字也写着 2026，但是别人自己写的技能
printf -- '---\nname: "2026"\n---\n别人写的\n' > "${H}/.claude/skills/${SK}/SKILL.md"
inst "$H" >/dev/null && fail "同名的别人的技能应当停下"
inst "$H" --uninstall >/dev/null || fail "卸载报错"
[[ -f "${H}/.claude/skills/${SK}/note.txt" ]] || fail "卸载删了别人的同名技能"

# ---- 8) ~/.codex/skills 就是 ~/.agents/skills 的软链：主目录不能被删成自环 ----
H="${TMP}/alias"; mkdir -p "${H}/.agents/skills" "${H}/.codex" "${H}/.claude"
ln -s "${H}/.agents/skills" "${H}/.codex/skills"
inst "$H" >/dev/null && inst "$H" >/dev/null || fail "别名下安装失败"
[[ ! -L "${H}/.agents/skills/${SK}" && -f "${H}/.codex/skills/${SK}/SKILL.md" ]] || fail "主目录被别名弄坏了"

# ---- 9) 升级时最后一步换不上去：旧版还能用，不留半成品 ----
H="${TMP}/upgrade"; mkdir -p "${H}/.claude"; inst "$H" >/dev/null || fail "安装失败"
echo old > "${H}/.agents/skills/${SK}/assets/旧版记号"; mkdir -p "${TMP}/badmv"
# 只让「把新版换上去」这一次失败，别的 mv 照常
printf '#!/bin/sh\ncase "$1" in *.installing.*) echo "mv: 磁盘出错" >&2; exit 1 ;; esac\nexec /bin/mv "$@"\n' > "${TMP}/badmv/mv"; chmod +x "${TMP}/badmv/mv"
out="$(PATH="${TMP}/badmv:${PATH}" inst "$H")" && fail "换不上去应当报失败"
echo "$out" | grep -q '还是原来的样子' || fail "升级失败时没说清楚: ${out}"
[[ -f "${H}/.agents/skills/${SK}/assets/旧版记号" && -f "${H}/.claude/skills/${SK}/SKILL.md" ]] || fail "升级失败后旧版没了"
[[ -z "$(find "${H}/.agents/skills" -maxdepth 1 -name '.2026.*')" ]] || fail "升级失败后留下了半成品"
inst "$H" >/dev/null && [[ ! -e "${H}/.agents/skills/${SK}/assets/旧版记号" ]] || fail "再装一次应当装上新版"
H="${TMP}/first"; mkdir -p "${H}/.claude"; PATH="${TMP}/badmv:${PATH}" inst "$H" >/dev/null && fail "第一次装就换不上去，应当报失败"
empty "${H}/.agents/skills" || fail "第一次没装上，不应留下东西"

# ---- 10) 预演：升级、卸载都只说不动 ----
H="${TMP}/upgrade"; before="$(cd "$H" && find . | sort)"
out="$(inst "$H" --dry-run)" || fail "预演报错: ${out}"; [[ "$out" == *DRY-RUN* ]] || fail "预演没列出要做什么"
out="$(inst "$H" --uninstall --dry-run)" || fail "卸载预演报错: ${out}"; [[ "$out" == *DRY-RUN* ]] || fail "卸载预演没列出要做什么"
[[ "$(cd "$H" && find . | sort)" == "$before" ]] || fail "预演动了文件"

# ---- 11) 断掉的软链：我们自己留下的换成新的；指到别处的（比如没挂上的盘）不动 ----
H="${TMP}/dangling"; mkdir -p "${H}/.claude/skills" "${H}/.codex/skills"; ln -s "${H}/.agents/skills/${SK}" "${H}/.claude/skills/${SK}"
out="$(inst "$H" --doctor)" && fail "软链断了，检查不该通过"; [[ "$out" == *断掉的软链* ]] || fail "检查没说软链断了"
inst "$H" >/dev/null && [[ -f "${H}/.claude/skills/${SK}/SKILL.md" ]] || fail "自己留下的断链应当能修好"
inst "$H" --uninstall >/dev/null; ln -s "/Volumes/没挂上的盘/${SK}" "${H}/.claude/skills/${SK}"
out="$(inst "$H")" && fail "别人的断链占着位置，应当停下"
echo "$out" | grep -q '不是这个技能' || fail "没说清楚为什么停: ${out}"
[[ ! -e "${H}/.agents/skills/${SK}" ]] || fail "停下时不应写文件"
inst "$H" --uninstall >/dev/null || fail "卸载报错"
[[ "$(readlink "${H}/.claude/skills/${SK}")" == "/Volumes/没挂上的盘/${SK}" ]] || fail "动了别人的软链"

# ---- 12) 卸载不碰做好的网页和材料，一个字节都不动；重复卸载不报错 ----
H="${TMP}/keep"; mkdir -p "${H}/.claude" "${H}/.codex" "${H}/2026-ai-report/thumbs" "${H}/.cache/year-2026"; echo 网页 > "${H}/2026-ai-report/flow.html"; echo 图 > "${H}/2026-ai-report/thumbs/a.jpg"; echo 材料 > "${H}/.cache/year-2026/digest.md"
cp -R "${H}/2026-ai-report" "${TMP}/keep-a"; cp -R "${H}/.cache/year-2026" "${TMP}/keep-b"
inst "$H" >/dev/null && inst "$H" --uninstall >/dev/null && inst "$H" --uninstall >/dev/null || fail "装、卸、再卸应当都不报错"
diff -r "${H}/2026-ai-report" "${TMP}/keep-a" && diff -r "${H}/.cache/year-2026" "${TMP}/keep-b" || fail "卸载动了用户的网页或材料"

# ---- 13) 装在软链上的（开发时指着仓库）：升级不能顺着软链把仓库删了 ----
H="${TMP}/dev"; mkdir -p "${H}/.agents/skills" "${H}/.claude"; cp -R "${P}/skill" "${H}/repo"; ln -s "${H}/repo" "${H}/.agents/skills/${SK}"
inst "$H" >/dev/null || fail "主目录是软链时装不上"
diff -r "${P}/skill" "${H}/repo" >/dev/null || fail "顺着软链动了仓库里的文件"

echo "installer OK（占位文件）"

# ---- 14) 用真的 skill/ 装一次，再从装好的地方走到网页；用户名带空格、中文和 & ----
H="${TMP}/林 & 花店"; mkdir -p "${H}/.claude" "${H}/.codex"
out="$(PATH="${TMP}/bin" HOME="$H" /bin/bash "${PKG}/install.sh" 2>&1)" || fail "真的 skill/ 装不上: ${out}"
PATH="${TMP}/bin" HOME="$H" /bin/bash "${PKG}/install.sh" --doctor >/dev/null 2>&1 || fail "真的 skill/ 装完检查没过"
diff -r -x .DS_Store "${PKG}/skill" "${H}/.agents/skills/${SK}" >/dev/null || fail "真的 skill/ 装进去的和源文件不一样"
mkdir -p "${H}/.claude/projects/p"; printf '%s\n' '{"type":"user","uuid":"00000001-0000-4000-8000-000000000000","timestamp":"2026-05-06T02:00:00.000Z","sessionId":"a","version":"2.1.200","entrypoint":"cli","origin":{"kind":"human"},"message":{"role":"user","content":"帮我写一张开业海报"}}' > "${H}/.claude/projects/p/a.jsonl"

walk() { # $1 = 怎么称呼它  $2 = 脚本名  $3… = 用什么跑；从 Claude、Codex 两个入口各走一遍
  local name="$1" file="$2" r="" step=""; shift 2
  go() { (cd / && env -u CLAUDE_CONFIG_DIR -u CODEX_HOME HOME="$H" USERPROFILE="$H" "$@") >"${TMP}/out.txt" 2>&1; }
  # 先确认它认的是临时的 HOME。认错了，后面就会去读这台电脑上真实的记录、盖掉真实的网页
  go "$@" "${H}/.claude/skills/${SK}/scripts/${file}" build --plain --no-open --work '~/没有这个' --out '~/也没有' && fail "${name} 没有材料应当报错"
  grep -qF "${H}/没有这个" "${TMP}/out.txt" || fail "${name} 没认临时的 HOME，后面不敢再跑: $(cat "${TMP}/out.txt")"
  rm -rf "${H}/2026-ai-report" "${H}/.cache/year-2026"
  for r in .claude .codex; do
    for step in "scan --now 2026-12-28T17:45" "build --plain --no-open"; do
      go "$@" "${H}/${r}/skills/${SK}/scripts/${file}" $step || fail "${name} 从 ${r} 里跑 ${step} 失败: $(cat "${TMP}/out.txt")"
    done
  done
  grep -q '"count":1' "${H}/2026-ai-report/content.js" || fail "${name} 做出来的网页不对"
  diff -x content.js -x .2026.json -x .gitignore -x .DS_Store -r "${PKG}/skill/assets" "${H}/2026-ai-report" >/dev/null || fail "网页文件和技能里的不一样"
  echo "  ${name}：从装好的地方走到网页 OK"
}
if [[ "$(uname -s)" == Darwin ]]; then walk "Mac 自带的（PATH 里没有 node）" run.sh env PATH="${TMP}/bin" /bin/bash; fi
# Linux 用的入口也要能跑。电脑上有几个 Node 就用几个各跑一遍：NODES="/a/node /b/node" bash tests/test_installer.sh
for n in ${NODES:-$(command -v node || true)}; do walk "Node $("$n" -v)" run.mjs "$n"; done
echo "installer OK（真的 skill/）"
