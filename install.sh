#!/usr/bin/env bash
# install.sh — 「2026」年终总结技能：安装 / 卸载 / 检查
#
# 只用到 Node（自带模块，不装依赖、不联网）。
#
# 用法:
#   bash install.sh              # 安装 / 升级
#   bash install.sh --uninstall  # 卸载（不删生成过的网页和缓存，会告诉你在哪）
#   bash install.sh --doctor     # 检查（不修改）
#   bash install.sh --dry-run    # 预演（不修改）

set -eo pipefail

SKILL_NAME="2026"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SRC_DIR="${SCRIPT_DIR}/skill"
PRIMARY_DIR="${HOME}/.agents/skills/${SKILL_NAME}"

# 少一个就出不了页面，所以装之前、检查时都逐个看。assets 那几个和 build.mjs 里的 NEED 一致
REQUIRED=(
  SKILL.md
  scripts/run.mjs scripts/scan.mjs scripts/rules.mjs scripts/build.mjs
  assets/codex-3.html assets/claude-2.html assets/claude-3.html assets/codex-1.html assets/codex-2.html
  assets/styles.js assets/share.js assets/art.js assets/guard.js
  assets/thumbs/codex-3-0.jpg assets/thumbs/claude-2-0.jpg assets/thumbs/claude-3-0.jpg assets/thumbs/codex-1-0.jpg assets/thumbs/codex-2-0.jpg
)

COPY_TARGETS=(
  "Cursor|${HOME}/.cursor/skills"
)
SYMLINK_TARGETS=(
  "Claude|${HOME}/.claude/skills"
  "Codex|${HOME}/.codex/skills"
  "Windsurf-IDEA|${HOME}/.codeium/skills"
)

if [[ -t 1 ]]; then
  C_OK=$'\e[32m'; C_INFO=$'\e[36m'; C_WARN=$'\e[33m'; C_ERR=$'\e[31m'; C_DIM=$'\e[2m'; C_RST=$'\e[0m'
else
  C_OK=""; C_INFO=""; C_WARN=""; C_ERR=""; C_DIM=""; C_RST=""
fi
log()  { echo "${C_INFO}[INFO]${C_RST}  $*"; }
ok()   { echo "${C_OK}[OK]${C_RST}    $*"; }
warn() { echo "${C_WARN}[WARN]${C_RST}  $*" >&2; }
err()  { echo "${C_ERR}[ERR]${C_RST}   $*" >&2; }
step() { echo; echo "${C_INFO}━━━━━ $* ━━━━━${C_RST}"; }

MODE="install"; DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --uninstall) MODE="uninstall" ;;
    --doctor)    MODE="doctor" ;;
    --dry-run)   DRY_RUN=1 ;;
    -h|--help)   sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) err "未知参数: ${arg}"; exit 2 ;;
  esac
done

run() { if [[ "$DRY_RUN" -eq 1 ]]; then echo "${C_DIM}[DRY-RUN]${C_RST} $*"; else "$@"; fi; }

# 没有 Node、版本太低：返回非零。只是读不了压缩记录：提醒，仍返回 0。
check_node() {
  local ver="" major=""
  command -v node >/dev/null 2>&1 || { err "没找到 Node。先装 Node 22.15 以上（https://nodejs.org），再重新运行"; return 1; }
  ver="$(node -p 'process.versions.node' 2>/dev/null)" || { err "Node 运行不起来: $(command -v node)"; return 1; }
  major="${ver%%.*}"
  [[ "$major" =~ ^[0-9]+$ && "$major" -ge 18 ]] || { err "Node 太旧（当前 ${ver}），至少要 18，建议 22.15 以上"; return 1; }
  ok "Node ${ver}"
  # 直接问有没有这个功能，不比版本号：23.0～23.7 比 22.15 大，却没有
  if ! node -e 'process.exit(typeof require("node:zlib").zstdDecompressSync === "function" ? 0 : 1)' 2>/dev/null; then
    if [[ -n "$(find "${HOME}/.codex/sessions" "${HOME}/.codex/archived_sessions" -name '*.jsonl.zst' 2>/dev/null)" ]]; then
      warn "这台电脑上有压缩过的 Codex 记录（.jsonl.zst），Node ${ver} 读不了，这部分不会算进去，数字会偏少。请升级到 22.15 以上"
    else
      warn "Node ${ver} 读不了压缩过的 Codex 记录（.jsonl.zst）。现在还没有这种文件，可以先用；建议升级到 22.15 以上"
    fi
  fi
}

missing_files() { # $1 = 技能目录；打印缺的文件
  local f=""
  for f in "${REQUIRED[@]}"; do [[ -e "$1/${f}" ]] || echo "$f"; done
}

# 「2026」这个名字太普通，别人可能真有一个同名目录，甚至同名技能。标识对不上就不覆盖、不删；cache/year-2026 是这个技能放材料的地方，每一版说明里都有。
is_ours() { [[ -f "$1/SKILL.md" ]] && grep -qE "^name: *['\"]?${SKILL_NAME}['\"]? *$" "$1/SKILL.md" && grep -q 'cache/year-2026' "$1/SKILL.md"; }
exists()  { [[ -e "$1" || -L "$1" ]]; }
broken()  { [[ -L "$1" && ! -e "$1" ]]; }
# 断掉的软链看不到里面是什么：指着主目录的才是我们放的，指到别处的可能是用户没挂上的盘，不动
stale()   { broken "$1" && [[ "$(readlink "$1")" == "$PRIMARY_DIR" ]]; }

# 客户端的 skills 目录可能就是主目录的软链别名（如 ~/.codex/skills -> ~/.agents/skills）。
# 这时「删掉客户端里的旧副本再重建」删的其实是主目录本身，还会留下指向自己的软链，所以先认出来跳过。
same_dir() {
  local a="" b=""
  a="$(cd "$1" 2>/dev/null && pwd -P)" || return 1
  b="$(cd "$2" 2>/dev/null && pwd -P)" || return 1
  [[ "$a" == "$b" ]]
}

# 动任何文件之前先过这一关：不满足就退出，电脑上不留半成品
check_prereq() {
  step "检查环境"
  check_node || exit 1
  local miss="" entry="" t=""
  miss="$(missing_files "$SRC_DIR")"
  [[ -z "$miss" ]] || { err "安装包不完整，${SRC_DIR} 里缺: $(echo $miss)"; exit 1; }
  for entry in "x|$(dirname "$PRIMARY_DIR")" "${COPY_TARGETS[@]}" "${SYMLINK_TARGETS[@]}"; do
    t="${entry#*|}/${SKILL_NAME}"
    if exists "$t" && ! stale "$t" && ! is_ours "$t"; then
      err "${t} 已经存在，而且不是这个技能。请先把它改名或移走，再重新运行"; exit 1
    fi
  done
  ok "安装包完整"
}

install_primary() {
  step "安装到 ${PRIMARY_DIR}"
  local tmp="" old=""
  tmp="$(dirname "$PRIMARY_DIR")/.${SKILL_NAME}.installing.$$"; old="$(dirname "$PRIMARY_DIR")/.${SKILL_NAME}.old.$$"
  # 先整份拷好，旧版挪开，换上去了再删旧版：哪一步失败，旧版都还能用
  run mkdir -p "$(dirname "$PRIMARY_DIR")"
  run rm -rf "$tmp"
  run cp -R "$SRC_DIR" "$tmp" || { rm -rf "$tmp"; err "拷贝失败"; exit 1; }
  run find "$tmp" -name .DS_Store -type f -exec rm -f {} +
  if exists "$PRIMARY_DIR"; then run mv "$PRIMARY_DIR" "$old" || { rm -rf "$tmp"; err "旧版挪不开，没有改动"; exit 1; }; fi
  if ! run mv "$tmp" "$PRIMARY_DIR"; then
    rm -rf "$tmp"
    if exists "$old"; then mv "$old" "$PRIMARY_DIR" || { err "没装上，旧版在 ${old}，把它改回 ${PRIMARY_DIR} 就能用"; exit 1; }; fi
    err "没装上，电脑上还是原来的样子"; exit 1
  fi
  run rm -rf "$old"
  [[ "$DRY_RUN" -eq 1 ]] || ok "技能已就位"
}

install_clients() {
  step "让各个客户端找得到"
  local entry="" cname="" cdir="" target="" have=0 found=0
  for entry in "${COPY_TARGETS[@]}" "${SYMLINK_TARGETS[@]}"; do
    cname="${entry%%|*}"; cdir="${entry#*|}"; target="${cdir}/${SKILL_NAME}"; have=0
    if [[ -d "$cdir" ]]; then have=1; fi
    # 刚装好、从没用过技能的人还没有 skills 目录。Claude 只认 ~/.claude/skills，不建就找不到
    if [[ "$cname" == "Claude" || "$cname" == "Codex" ]] && [[ -d "$(dirname "$cdir")" ]]; then
      found=1
      if [[ "$have" -eq 0 ]]; then run mkdir -p "$cdir"; have=1; fi
    fi
    if [[ "$have" -eq 0 ]]; then log "${cname}: 没装，跳过"; continue; fi
    if same_dir "$cdir" "$(dirname "$PRIMARY_DIR")"; then log "${cname}: ${cdir} 与主目录是同一目录（软链别名），跳过"; continue; fi
    if exists "$target"; then run rm -rf "$target"; fi
    # Cursor 不认软链，只能给它一份真实拷贝
    if [[ "$cname" == "Cursor" ]]; then run cp -R "$PRIMARY_DIR" "$target"; else run ln -s "$PRIMARY_DIR" "$target"; fi
    [[ "$DRY_RUN" -eq 1 ]] || ok "${cname}: ${target}"
  done
  [[ "$found" -eq 1 ]] || warn "没看到 Claude 或 Codex（~/.claude、~/.codex 都没有）。装好它们以后再运行一次本脚本"
}

smoke_test() {
  step "检查脚本能不能加载"
  local f=""
  [[ "$DRY_RUN" -eq 0 ]] || { log "预演，跳过"; return 0; }
  for f in "${PRIMARY_DIR}"/scripts/*.mjs; do
    node --check "$f" >/dev/null 2>&1 || { err "加载失败: ${f}"; exit 1; }
  done
  ok "脚本没有语法错误"
}

uninstall_main() {
  step "卸载 ${SKILL_NAME}"
  local entry="" cname="" cdir="" target=""
  for entry in "${COPY_TARGETS[@]}" "${SYMLINK_TARGETS[@]}" "主目录|$(dirname "$PRIMARY_DIR")"; do
    cname="${entry%%|*}"; cdir="${entry#*|}"; target="${cdir}/${SKILL_NAME}"
    exists "$target" || continue
    if ! stale "$target" && ! is_ours "$target"; then warn "${target} 不是这个技能，没动它"; continue; fi
    run rm -rf "$target"
    [[ "$DRY_RUN" -eq 1 ]] || ok "已删 ${cname}: ${target}"
  done
  # 网页是用户自己的东西，不替他删
  for target in "${HOME}/2026-ai-report" "${HOME}/.cache/year-2026"; do
    if [[ -d "$target" ]]; then log "留着没删: ${target}（里面有你的原话，不要了就自己删掉）"; fi
  done
}

doctor_main() {
  step "检查"
  local issues=0 miss="" entry="" cname="" cdir="" target=""
  check_node || issues=$((issues+1))
  if [[ -d "$PRIMARY_DIR" ]]; then
    miss="$(missing_files "$PRIMARY_DIR")"
    if ! is_ours "$PRIMARY_DIR"; then err "${PRIMARY_DIR} 不是这个技能，是别的同名技能。先把它改名或移走，再 bash install.sh"; issues=$((issues+1))
    elif [[ -z "$miss" ]]; then ok "技能: ${PRIMARY_DIR}"; else err "${PRIMARY_DIR} 里缺: $(echo $miss)"; issues=$((issues+1)); fi
  else
    err "还没装: ${PRIMARY_DIR}（先 bash install.sh）"; issues=$((issues+1))
  fi
  for entry in "${COPY_TARGETS[@]}" "${SYMLINK_TARGETS[@]}"; do
    cname="${entry%%|*}"; cdir="${entry#*|}"; target="${cdir}/${SKILL_NAME}"
    if [[ -f "${target}/SKILL.md" ]] && ! is_ours "$target"; then err "${cname}: ${target} 是别的同名技能。先把它改名或移走，再 bash install.sh"; issues=$((issues+1))
    elif [[ -f "${target}/SKILL.md" ]]; then ok "${cname}: 找得到"
    elif broken "$target"; then err "${cname}: ${target} 是断掉的软链"; issues=$((issues+1))
    elif [[ "$cname" == "Claude" && -d "$(dirname "$cdir")" ]]; then err "${cname}: 找不到技能（重新 bash install.sh）"; issues=$((issues+1))
    elif [[ -d "$cdir" ]]; then warn "${cname}: 没有装到它的目录"
    else log "${cname}: 没装"; fi
  done
  step "能读到的记录"
  for target in "${HOME}/.claude/projects" "${HOME}/.codex/sessions"; do
    if [[ -d "$target" ]]; then ok "有 ${target}"; else log "没有 ${target}"; fi
  done
  echo
  if [[ $issues -eq 0 ]]; then ok "没有问题"; else err "发现 ${issues} 个问题"; exit 1; fi
}

main() {
  case "$MODE" in
    install)
      check_prereq
      install_primary
      install_clients
      smoke_test
      [[ "$DRY_RUN" -eq 0 ]] || { step "预演结束，什么都没改"; return 0; }
      step "装好了"
      ok '新开一个对话，在 Claude 里输入 /2026，在 Codex 里输入 $2026'
      ;;
    uninstall) uninstall_main ;;
    doctor)    doctor_main ;;
  esac
}

main
