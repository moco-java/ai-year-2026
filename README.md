# 2026：你和 AI 的年终总结

读你电脑上 2026 年的 Claude Code 和 Codex 对话记录，生成一份会自动播放的年终总结网页，约两分半：来过多少天、说了多少句、用了多少 token、做成了什么、最长的一场对话，还有你自己说过的话。五种风格，在网页里随时换。

> A skill for Claude Code / Codex that turns your local 2026 chat history into an animated year-in-review web page. Everything runs on your machine. The page text is in Chinese.

| 流光 | 星海来信 | 黑猫日记 | 软糖 | 积木 |
|---|---|---|---|---|
| ![流光](skill/assets/thumbs/flow.jpg) | ![星海来信](skill/assets/thumbs/stars.jpg) | ![黑猫日记](skill/assets/thumbs/cat.jpg) | ![软糖](skill/assets/thumbs/candy.jpg) | ![积木](skill/assets/thumbs/blocks.jpg) |

## 给谁用

用 Claude Code 或 Codex 的人。只用其中一个、用得很少都能出，材料不够的页会自动少掉，一条记录都没有也会有开头和结尾两页；不写代码的人也能用。

## 怎么装

要先有 Node（<https://nodejs.org>），**建议 22.15 以上**。18 以上就能装，但 Codex 会把旧记录压缩成 `.jsonl.zst`，低于 22.15（以及 23.0～23.7）读不了。这时网页照样能出，但这部分没算进去、数字偏少，它会明说少了多少个文件。

```bash
git clone https://github.com/moco-java/ai-year-2026.git
cd ai-year-2026
bash install.sh              # 安装 / 升级
bash install.sh --doctor     # 检查装好没有
bash install.sh --dry-run    # 只看会改什么，不动手
bash install.sh --uninstall  # 卸载
```

没有 git 的话，网页上点 Code → Download ZIP，解压后在里面打开终端，从 `bash install.sh` 开始。

| 系统 | 情况 |
|---|---|
| macOS | 在这上面做的，测过 |
| Linux、WSL | 按标准写的，没有实机测过。WSL 只能读到 WSL 里面的记录 |
| Windows | **没有实测过。** 安装脚本要在 Git Bash 里跑；不行就把 `skill/` 整个文件夹复制成 `%USERPROFILE%\.claude\skills\2026`（Codex 是 `%USERPROFILE%\.agents\skills\2026`） |

技能装在 `~/.agents/skills/2026`，另外在 `~/.claude/skills`、`~/.codex/skills` 各放一个指过去的软链（装了哪个放哪个）；电脑上有 Cursor、Windsurf 的话，也会放进它们的 skills 目录，但统计的还是只有 Claude Code 和 Codex 的记录。

## 怎么用

装完新开一个对话：Claude 里输入 `/2026`，Codex 里输入 `$2026`；桌面端找不到这个命令时，直接说「用 2026 技能看我的年终总结」也行。做好后会直接在你的默认浏览器里打开。

- 看到不想要的，告诉 AI「这句不要」，它会换掉重新生成。
- 不想让 AI 看到你的原话，就说「只要数字」。

## 读什么、写到哪里

| | 位置 | 说明 |
|---|---|---|
| 读 | `~/.claude`、`~/.codex` 里的对话记录和用量统计；有 `~/.codex-` 开头的目录（同时用几套 Codex 配置的人才有）、用 `CLAUDE_CONFIG_DIR` 或 `CODEX_HOME` 换过的目录，也一起读 | 只读，不改。实际读了哪几个，扫描时会打印 |
| 写 | `~/.cache/year-2026/` | 统计结果和候选原话，只有你自己能打开。「只要数字」时也会有，只是不给 AI 看 |
| 写 | `~/2026-ai-report/` | 网页。双击 `flow.html` 就能再看 |

这两个位置写不了时（沙盒、权限），会换到当前目录或系统临时目录，并打印用了哪里。

**脚本和网页都不联网，不上传。只有一处会出这台电脑：** 挑内容时，你正在用的 AI 会读一份筛过、打过码的材料（`digest.md`），里面有一部分你的原话、它们的日期、对话的标题、每场对话的头尾两句和 AI 最后回复的摘要，说得最多的那些对话还有几句中间的进展。这份材料怎么处理，和你平时跟它聊天一样。说「只要数字」就没有这一步，它只会看到命令打印的统计数字和文件夹位置；连这个也不想给它看，见下面「不想经过 AI，直接跑」。

**网页里有你的原话，发给别人之前先看一遍。** 最后一页的「看总结图」适合拿去分享：上面没有整句的原话，但有年度词和做成的事；做成的事、最晚的一次可以勾掉。只想分享数字，就说「只要数字」重新做一份。

## 怎么卸载

`bash install.sh --uninstall` 只删技能。做好的网页和缓存是你的，不会替你删，要删自己来（先看一眼里面有没有你自己放的东西）：

```bash
rm -rf ~/.cache/year-2026 ~/.cache/year-2026-fix ~/2026-ai-report
```

## 不想经过 AI，直接跑

```bash
node ~/.agents/skills/2026/scripts/run.mjs scan
node ~/.agents/skills/2026/scripts/run.mjs build --plain
```

`scan` 可以加 `--claude-dir 目录`、`--codex-dir 目录`、`--work 目录`（材料放哪），`build` 可以加 `--out 目录`（网页放哪）、`--no-open`（不打开浏览器）。

## 已知的坑

- **只算这台电脑上还在的记录。** 换过电脑、删过会话、被软件自动清掉的都不在；网页版和手机上的对话也不在。
- **token 折成多少钱是按官方接口价算的**，不是你实际付的。缓存存多久、一次发过去多长，官方分了几档价，按记录里写的分别算；开了快速档的加价没算。价格 2026-12-28、29 查自 [OpenAI](https://developers.openai.com/api/docs/pricing/) 和 [Claude](https://platform.claude.com/docs/en/about-claude/pricing) 的定价页，汇率固定用 6.7017；都写在 `skill/scripts/rules.mjs` 里，可以自己改。
- **私事靠规则筛一遍、AI 再看一遍，不保证一条不漏。** 规则主要照中文和英文写的，别的语言会筛得更松。拿不准的会去掉，所以老师、图书馆员这类常说「孩子」的人，有些正常的对话也会跟着不见；聊到密码、口令、验证码、密钥时，那一句和后面三句都不会用；说了「密码下一条发你」的，那场对话后面的话都不会用。
- **Codex 的沙盒**可能不让写上面两个目录、不让打开浏览器。它会换个地方放，并告诉你在哪；放在系统临时目录里的，重启后可能会没。
- **材料有没有被改过，生成时会核对编号。** 这只防不小心改到，防不住有意改，别拿它当凭证。
- **要在自己电脑上跑。** 云端任务里没有你的对话记录，做不了。
- **Codex 的只读模式**做不出来，要换成能写文件的模式。
- **`CLAUDE_CONFIG_DIR` 改过 Claude 配置目录的**，安装脚本不认，要自己把 `~/.agents/skills/2026` 链接过去。

出了问题可以提 issue。**别贴真实的对话记录、`~/.cache/year-2026` 里的文件和做好的网页**，写清系统、Node 版本和终端里打印的那几行就够了。

## 改这个包

- `skill/SKILL.md` 是给 AI 看的步骤；`skill/scripts/` 负责统计、校验、生成；`skill/assets/` 是五种风格的页面，不含任何人的内容。
- frontmatter 里的 `name: "2026"` 要留着引号，不然会被当成数字。
- `skill/` 里不要放软链接，有的安装工具不收。
- 仓库里只放虚构的例子，不放任何人的真实记录。

```bash
bash tests/test_installer.sh   # 安装脚本，在临时目录里装卸，不碰本机
node --test tests/*.test.mjs   # 采集、生成、页面兜底、说明和代码对不对得上、从头到尾走一遍
```

改了页面，再用本机的 Chrome 真的打开看（要 Node 22 以上；一次全跑很久，后面可以只写一种风格、一种屏幕）：

```bash
node tests/browser/act.mjs all w      # 像人一样操作：自动放、按键、滚轮、手指滑、换风格、总结图、存图、显卡用不了
node tests/browser/broken.mjs all w   # 十九种坏掉的内容文件，都要放得完
node tests/browser/look.mjs all all w # 九个虚构用户 × 每一页：字全不全、出没出界、压没压住
```

`w` 是宽屏，`d` 是普通屏，`m` 是手机。

## 说明

个人项目，和 Anthropic、OpenAI 没有关系；Claude、Codex 是它们各自的商标。代码和画面在 AI 辅助下完成，按 [MIT](LICENSE) 开源。没有打包第三方的库、字体和图片；用到的公开算法，出处写在代码注释里。
