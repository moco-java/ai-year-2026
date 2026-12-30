// 采集（scan）和校验（build）共用的规则：什么不能上屏、哪些不是本人说的、模型怎么计价。改这里，两边同时生效。
import crypto from 'node:crypto';

// 两个词挨着，中间常会凑出一个不相干的词：整体｜检查 里的「体检」、部分｜手机 里的「分手」。命中的那几个字从别的词中间切出来的，不算
const cutter = new Intl.Segmenter('zh', { granularity: 'word' });
const whole = (re) => {
  const all = new RegExp(re.source, `${re.flags}g`), find = (t) => {
    if (!re.test(t)) return null;
    const seg = cutter.segment(t); all.lastIndex = 0;
    for (let m; (m = all.exec(t)); all.lastIndex = m.index + 1) {
      const a = seg.containing(m.index), b = seg.containing(m.index + m[0].length - 1);
      if (a.index === b.index || (a.index === m.index && b.index + b.segment.length === m.index + m[0].length)) return m;
    }
    return null;
  };
  return { exec: find, test: (t) => find(t) !== null };
};

// ---------- 私事 ----------
// 命中的对话按整段排除。写代码的人会常说 fired、debt，英文只收说得准的词组，不然工作对话会被大片误伤。
// 「密码」「password」写登录页的人天天说：带这个词的那句不放，整场照用（见 personal），密码本身另有打码
export const SENSITIVE = whole(new RegExp([
  '生病|看病|病了|病情|疾病|癌|肿瘤|确诊|医院|医生|门诊|住院|手术|吃药|用药|药物|服药|处方(?![式法案便向面位])|体检|发烧|咳嗽|感冒|流感|肺炎|鼻涕|过敏|脱发|失眠|抑郁|焦虑症|心理咨询|双相|强迫症|自闭|孤独症|多动|发育|早产|怀孕|流产|备孕|试管|残疾|瘫痪|康复训练|糖尿病|高血压|心脏病|白血病|哮喘|癫痫|痛风|骨折|中风(?![格险向口声味景控机])|痴呆|帕金森|乙肝|艾滋|过敏性|整容|植发|刻板(?!印象)|疼|睡不[着好醒够]|减肥|体重',
  '失业|裁员|被裁(?!掉|剪|切|去|成|短|断|得|了[一半点些大小上下左右])|辞退|被开除|下岗|离职|辞职|跳槽|仲裁|欠薪|降薪|简历|(?<![页表界桌封画背字里外上下前后对全])面试(?!试|一下)|求职|(?<![更刷])[找换](?:到|了|个|份|一份)*[好新]?工作(?![区目流台空簿表坊人内记日时项量方安计场证])|投了.{0,4}(家|份)|没有回音|被拒了|(?<![a-z])offers?(?![a-z])',
  '离婚|分手|出轨(?![迹道])|吵架|冷战|去世|过世|病逝|离世(?![界俗])|葬|遗产|遗嘱',
  '贷款|借钱|欠款|负债|欠债|房贷|月供(?![应货稿])|存款|工资|薪资|年薪|[买卖]房子?|落户|社保|医保|新农合',
  '难过|伤心|想哭|哭了|绝望|撑不住|撑不下去|孤单|孤独|害怕|委屈|自责|内疚|后悔',
  '自杀|轻生|家暴|性侵|身份证|银行卡|密码',
  '\\b(cancer|tumou?r|depress(ed|ion)|anxiety|autis(m|tic)|adhd|pregnan(t|cy)|miscarr|surgery|hospital|diagnos(ed|is)|my (doctor|therapist)|insomnia|weight loss)',
  '\\b(divorce|breakup|broke up|cheated on|passed away|funeral|laid off|got fired|was fired|lost my job|job interview|cover letter|unemployed|(?<!tech |technical )debt|mortgage|my salary|payday loan|suicid|kill myself|self.harm|password|passport number|lonely|heartbroken)',
].join('|'), 'i'));

export const personal = (t) => SENSITIVE.test(t.replace(/密码|\bpassword/gi, '　'));
// 单独一串字母加数字：没什么可读的，又可能是没说明的密钥，不当原话，也不写进摘要。外面套着引号、代码块的一样
export const SOLO = /^[\s\x60*“”‘’「」『』]*(?:(?<=\x60)[a-z]+\s+)?(?=\S*\d)(?=\S*[a-z])[!-~]{6,}[\s\x60*“”‘’「」『』。]*$/i;

export const KIN = ['我妈', '我爸', '老妈', '老爸', '我娃', '家娃', '爸妈', '妈妈', '爸爸', '父母', '老婆', '老公', '爱人', '媳妇', '孩子', '小孩', '宝宝', '女儿', '儿子', '闺女', '奶奶', '爷爷', '外婆', '外公', '姥姥', '姥爷', '哥哥', '姐姐', '弟弟', '妹妹', '女朋友', '男朋友'];

// 本人在说自己家里的事：给孩子准备礼物、陪爸妈去玩。和看病、求职一样，那场对话整场不用；只是做给孩子、家长用的东西，不算
const HOME = '(?:老[爸妈]|娃(?![娃哈])|老婆|老公|媳妇|爱人|孩子|小孩|宝宝|女儿|儿子|闺女|爸妈|妈妈|爸爸|父母|[父母]亲(?!节)|爷爷|奶奶|姥姥|姥爷|外婆|外公|女朋友|男朋友)(?!们)';
const OWN_HOME = new RegExp(`(?:我|我们|咱)家?的?${HOME}|(?:我|家里?|俩)娃(?![娃哈])|我[妈爸](?!爸妈)|(?:给|帮|带|陪|和|跟|送|替|接)(?:我家?的?)?${HOME}(?=准备|过|买|送|做|选|挑|去|玩|吃|看|讲|说|报|庆|写|拍|打|回|上|一起|一块|$|[，。！？,.!?\\s])|\\bmy (?:mom|mum|mother|dad|father|parents|wife|husband|girlfriend|boyfriend|son|daughter|kids?|family|child(?:ren)?(?! (?:process|component|class|element|node|theme|window|route|view|page|item)))\\b`, 'i');
export const ownHome = (t) => OWN_HOME.test(t);

// AI 自己写的话里不能提家人、找工作。原话由 SENSITIVE、OTHERS 拦，这里补上 AI 常用的别的说法；「大家人手一份」「更新工作进度」不算
export const HOME_JOB = /(?<![大商店专厂买卖玩独])家人(?!手)|家里人|亲[人戚友]|家属|(?<!安)全家(?!便利|桶)|一家人|(?<![更最全刷重翻创革])(?:换(?:到|了|个|份|一份)*[好新]?|新)工作(?![区目流台空簿表坊人内记日时项量方安计场证])|跳槽|就业(?!指导|办|中心|率)|\b(?:loved ones|your family|(?:new|dream) job|job (?:hunt|search))/i;

// 几乎只可能是私事的说法，说到一次整场都不用。上面那些词工作里也会碰到（密码、后悔、医院），几百句的对话里偶尔有一两句，不能当成私事
const ILL = '生病|病了|看病(?![历例毒])|发烧|咳嗽|感冒|肺炎|住院|手术(?![室刀灯])|确诊|化疗|[去上]医院|癌|肿瘤|抑郁|自闭|早产|糖尿病|心脏病|白血病|骨折|中风(?![格险向口声味景控机])|痴呆|不舒服|吃药', FAMILY = [...KIN, '家人', '家里人', '[父母]亲(?!节)'].join('|');
const GRAVE = new RegExp([
  `我(又|也|刚|最近|今天|昨天|现在|可能|好像|还)*(在|要|得了?|是|有)?(生病|病了|发烧|咳嗽|感冒|住院|手术(?![室刀灯])|确诊|化疗|抑郁症|失眠|怀孕|流产)`,
  '失业(?![率金保])|被裁员|被(?:公司|单位|老板)?(?:辞退|开除)|我被裁|被公司裁|找工作(?=[的了呢吧啊，。！？,.!?\\s]|$)|找(?:(?:到|一?[个份])[好新]?|[好新])工作(?![区目流台空簿表坊人内记日时项量])|投了.{0,8}简历|我的简历|面试(没过|被拒|挂了)|我(想|要|准备|打算|刚|已经)*(离职|辞职)|劳动仲裁|欠薪',
  '[去过]世(?![界纪代])|病逝|离世(?![界俗])|葬礼|追悼会|(?<!年)轻生|自杀(?!式)|自残|不想活|离婚|出轨(?![迹道])|家暴|性侵|还不起(房贷|贷款|债|钱)',
].join('|')), GRAVE_EN = new RegExp("\\b(suicidal|kill myself|passed away|funeral|divorced?|miscarriage|chemo(therapy)?|unemployed|lost (?:my|your) job|I( am|'m| was| got|'ve been| have been) (laid off|fired|diagnosed))\\b", 'i');
// AI 的每一句话都要查，记录能有几个 GB：先粗看有没有这些字（后面那段是「手术」「自闭」这种两个字的），没有就不细查。上面每加一种中文说法，这里都要认得
const GRAVE_HINT = /[病烧嗽冒肺院诊疗癌瘤郁舒药眠孕裁职薪葬悼杀残婚轨暴侵]|[手自早流失工简面去过离轻想还][术闭产业作历试世生活不]|骨折|中风|痴呆|辞退|开除/;
// 家里人生病。AI 顺口提到「失业」「离婚」很常见，说到这个就是真有其事
const KIN_ILL = new RegExp(`(${FAMILY})[^。！？!?\\n]{0,15}(${ILL})|(${ILL})[^。！？!?\\n]{0,10}(${FAMILY})`), KIN_ILL_EN = /\b(?:my|your) (mom|mum|mother|dad|father|parents|wife|husband|son|daughter|kids?|child(ren)?|brother|sister|family)\b[^.!?\n]{0,40}\b(sick|ill|fever|hospital|surgery|cancer|diagnosed|died)\b/i;
export const kinIll = (t) => (GRAVE_HINT.test(t) && KIN_ILL.test(t)) || KIN_ILL_EN.test(t);
export const grave = (t) => (GRAVE_HINT.test(t) && GRAVE.test(t)) || GRAVE_EN.test(t) || kinIll(t);

// 原话里提到别人的一律不放：同一个人在这句里开心，在另一段对话里可能正生病
// 只会是软件、公司的名字，说得再多也不是口头禅。Sketch、Play、Switch、Word 这些平常也说，不在这里
export const APPS = new Set('claude codex cursor copilot gemini siri python java docker git github vue excel powerpoint outlook keynote notion obsidian markdown figma photoshop illustrator chrome safari windows android iphone linux canva blender google microsoft adobe spotify netflix kindle xbox'.split(' '));
export const TOOLS = new Set('Claude Codex Cursor Copilot Gemini Siri Python React Java Node Docker Git Swift Rust Vue Excel Word Office Outlook Keynote Notion Obsidian Markdown Figma Photoshop Chrome Safari Windows Android Linux Mac Slack Teams Zoom Canva Sketch Blender Unity Google Apple Microsoft Adobe Spotify Netflix Kindle Steam Switch Xbox Bug Demo Logo App Store Play Web Token Agent Skill Prompt'.split(' ')); // 首字母大写但不是人
const SOMEONE = `(?!(?:${[...TOOLS].join('|')})\\b)([A-Z][a-z]+)\\b`, ASKED = `\\b(?:[Aa]sk|[Tt]ell|[Pp]ing|[Tt]old|[Aa]sked|with) ${SOMEONE}`;
export const OTHERS = whole(new RegExp(`(?<![其吉])他(?!妈)|她|\\bTA\\b|家里人|家人|亲戚|朋友|同学|(?:(?:找|处|谈)[个了到着]?|相亲|[^自]我)对象(?![的属])|^我对象|[给和跟陪带]对象(?=买|送|过|准备|去|吃|看|庆|吵)|对象(?:过?生日|吵架)|闺蜜|兄弟|室友|邻居|前任(?![务何意])|前男友|前女友|相亲|婆婆|岳父|岳母|丈母娘|舅舅|舅妈|姑姑|姨妈|叔叔|侄|外甥|表[哥姐弟妹]|堂[哥姐弟妹]|幼儿园|托儿所|奶粉|尿裤|尿不湿|绘本|睡前故事|放学|接送|养老院|[父母]亲(?!节)|${KIN.join('|')}`
  + '|\\b([Hh]e|[Ss]he|[Hh]is|[Hh]er|[Hh]im|[Hh]ers)\\b|\\b[Mm]y (mom|mum|mother|dad|father|parents|wife|husband|partner|girlfriend|boyfriend|son|daughter|kids?|child(ren)?|brother|sister|boss|manager|friends?|roommate|family)\\b|' + ASKED));

const NOT_NAME = new Set('小册 小项 小册子 小店 小车 小手 小口 小雨 小雪 小镇 小路 小船 小鸟 小鱼 小熊 小腿 小游戏 小助手 小标题 小图标 小视频 小作文 小技巧 小瑕疵 小错误 小细节 小范围 小规模 小时候 小数点 小组件 小卡片 小按钮 小圆点 小箭头 老虎 老鼠 老毛 老毛病 老字号 老店 老乡 小摊 小铺 老照片 老样子 老问题 老规矩 老年 老年人 老城 小时 小心 小说 小数 小组 小节 小结 小程序 小红书 小于 小字 小图 小号 小米 小白 小版本 小批 小步 小计 小区 小吃 小猪 小猫 小狗 小事 小小 小段 小改 小功能 小需求 小问题 小工具 小任务 小学 小孩 小票 小费 小众 小型 小写 小窗 小屏 小点 小块 老师 老板 老版 老版本 老的 老是 老大 老用户 老数据 老代码 老家 老人 老婆 老公 老外 老旧 老客 阿里 阿里云 阿姨'.split(' '));
// 姓氏字开头的常用词，不是人名：一组一个姓，钱包、钱币写成「钱包币」。没列进来的才当人名，少了哪个就补哪个
const PLAIN = new Set(('钱包币财袋 孙子女 周报边到刊六末年期全日三四身岁围五一二旋折转知会线中内榜更均度维计环 郑重 王朝道府冠国后牌者子座位炸 陈旧列设述词 韩国语文剧式服 杨树梅柳 朱红砂 秦朝国岭 许多可久愿诺是 何必不处等妨况其时事以止尝谓为地在种 张开口力贴扬罗数嘴图表纸卡票单床桌脸 孔雀洞隙子 严格谨禁厉密肃重实查防苛 金额币融牌色属钱库字黄句刚牛银鱼光边榜星毛 陶瓷器醉土艺冶 姜汤茶片糖 谢谢意绝幕礼 苏醒打联州格 葛根 范围畴例本文式 鲁莽班棒 马上路桶车虎达克赛术拉力匹甲蹄戏年尾卡 方案便才程寸法格略面式位向形圆针块框言角舟括正阵能可 任何务期职意由选凭命性一天课教人 柳树絮条 史上诗实料书前册无 唐朝诗代突装 雷达同电声雨区鸣暴点 贺卡词信礼岁年 汤匙圆面底汁料头包姆 罗列马盘拉兰技嗦 安全排装静心慰卓稳置顿抚检保利逸眠康宁分放家息定然详插居葬徽好 常用见规常驻识态年量数温住在有来说备务情人理客青胜 于是此今 康复健乐 余额量下地数生光温留弦力粮震款票波 顾客虑问及忌不着全家到 孟加 黄色金昏瓜豆油河山牛酒鱼历灯页线标铜桃土沙底 萧条瑟 汪洋汪 毛病利笔巾衣毯孔坯糙线估重刺躁玻毛豆发主 戴上着好口帽了 宋体词朝代 庞大杂然 熊猫市孩掌 纪录念律要元年实检 舒服适心展畅缓坦 项目链数圈里展 董事 杜绝鹃撰甫 季度节末军报初风候后前包 江湖山南北苏西边水河浙景米 梅花雨子干菜酒 林业地区木子荫间立海 钟表点头楼声爱情摆 徐州徐步缓 高兴级度清亮手效峰铁中考温低档层大端等额价能频强校速原空潮达分光管地喊血山尚烧深超明贵跟危压雅音优一二三出过位产傲尔楼矮密并可于亢质性难风阶薪仿数德通保多点些斯 夏天季日令夜装至威末初 田地野园径间里 胡同子椒乱说扯萝闹桃须来编写搞诌 霍然乱 万一能分事物全千元里岁圣象众用字人次条个份家年古恶无幸达科级后以内 卢布比 莫名非大过如怪要兰慌急 房间子东产租贷价屋源型车门卡地客顶内里主号费 丁香点字 洪水流荒亮峰涝 石头油墨板材膏器榴灰碑子块英化刻锅斛磨雕窟 程序度式控 陆续地军运上路空 段落子位首尾时文代话内间对路视音日描说距经里号数开介英中简新测脚录提注 武器术侠装力汉功士断将打 刘海 龙头虾虎年卷珠猫舟眼骨井脉门须 叶子片酸脉绿面尖 白色天名板纸话屏底边皮菜酒费白领银字开痴云发糖茶昼跑做嫖搭噪月眼羊手等忙盒牌花光夜墙条标衣衬描人 蒲公 乔木装布丹迁 温度和柔馨暖习泉水室差情热带饱顺驯故州控 庄园严稼重家子 曾经有是在任为孙祖 关于键系闭注联卡心掉机节上头照门店停灯税怀口窗外内一两切公爱单播服'.split(' ').flatMap((w) => [...w.slice(1)].map((c) => w[0] + c)))
  .concat('周额度 周数据 周总结 周报告 周汇总 季卡 高版本 高转化 高新 常亮 严控 房款 段进 马歇尔 高并发 高优先 高频 高清 张海报 张照片 张截图 张封面 张大图 张小图 张新的 张地图 张清单 张便签 张发票 张长图 张流程 张价目 张空白 张白纸 张草图 张传单 张名片 张贺卡 张完整 张示意 张合照 张对比 张架构 张效果 张背景 张菜单 张报表 张证书'.split(' ')));
const SURNAMES = '赵钱孙李周吴郑王冯陈蒋沈韩杨朱秦许何吕张孔曹严金魏陶姜谢邹苏潘葛范彭鲁马方任袁柳史唐薛雷贺汤罗郝安常于傅康余顾孟黄萧尹姚邵汪毛戴宋庞熊纪舒项董梁杜阮季贾江郭梅林钟徐邱高夏蔡田胡霍万卢莫房丁邓洪石崔龚程裴陆翁段侯武刘龙叶白蒲乔温庄瞿曾关';
// 常见的英文名，首字母大写才算。和普通词、月份、工具重名的（Will、May、Adam）放进 ALSO，只在叫人的句式里算：跟 Mark 说、Mark confirmed
const NAMES = new Set('Aaron Abby Alan Albert Alex Alexander Alice Allen Amanda Amelia Amy Andrea Andrew Andy Angela Angie Anita Ann Anna Anne Annie Anthony Arthur Ashley Barbara Barry Becky Ben Benjamin Betty Bob Bobby Brenda Brian Bruce Bryan Calvin Carl Carlos Caroline Catherine Cathy Charles Charlie Charlotte Chloe Chris Christina Christine Christopher Cindy Claire Dan Daniel Danny David Dennis Derek Diana Diane Donald Donna Doris Doug Edward Eileen Elaine Elena Elizabeth Ella Ellen Emily Emma Eric Erica Erin Ethan Eva Evan Evelyn Fiona Fred Gary George Gina Greg Hannah Harry Helen Henry Howard Ian Irene Isaac Ivan Jack Jackie Jacob Jake James Jamie Jane Janet Jason Jean Jeff Jeffrey Jennifer Jenny Jeremy Jerry Jessica Jessie Jill Jim Jimmy Joan Joanna Joe John Joseph Josh Joyce Judy Julian Julie Justin Karen Kate Katherine Kathy Katie Keith Kelly Ken Kenneth Kenny Kevin Kim Kyle Larry Laura Lauren Leo Leon Leslie Liam Linda Lisa Liz Louis Louise Lucas Lucy Luke Lynn Maggie Margaret Maria Marie Martha Martin Mary Matt Matthew Megan Michael Michelle Mike Molly Monica Nancy Natalie Nathan Neil Nicholas Nicole Noah Oliver Olivia Patrick Paul Peggy Peter Phil Philip Priya Rachel Rahul Raj Raymond Richard Rick Robert Roger Roy Ryan Sally Sam Samantha Samuel Sara Sarah Scott Sean Sharon Shirley Simon Sophia Sophie Stephen Steve Steven Susan Ted Terry Thomas Tiffany Tim Timothy Tina Todd Tom Tommy Tony Vanessa Vicky Vincent Vivian Walter Wayne Wendy William Winnie Yuki Yvonne Zoe'.split(' '));
const CALL_ON = new RegExp(ASKED, 'g'), MET = new RegExp(`\\b(?:[Aa]sk|[Tt]ell|[Pp]ing|[Tt]old|[Aa]sked|(?:[Mm]et|[Mm]eet(?:ing)?|[Tt]alk(?:ed|ing)?|[Ss]p(?:oke|eak|eaking)|[Cc]hat(?:ted|ting)?|[Cc]all|[Ll]unch|[Dd]inner|[Cc]offee|[Tt]ogether) with) ${SOMEONE}`, 'g'), ALSO = 'Ada|Adam|Amber|Angel|April|Art|August|Austin|Autumn|Bill|Carol|Carter|Chase|Cherry|Christian|Coco|Cooper|Crystal|Daisy|Dawn|Dean|Drew|Faith|Felix|Florence|Frank|Gene|Georgia|Grace|Grant|Guy|Harper|Heather|Holly|Hope|Hugo|Hunter|Iris|Ivy|Jade|Jasmine|Jay|Jordan|Joy|Julia|June|Lance|Lily|Logan|Mark|Mario|Mason|Max|May|Melody|Miles|Morgan|Nick|Nova|Olive|Oscar|Parker|Pat|Penny|Ray|Rich|Rob|Robin|Rose|Sandy|Stella|Sue|Summer|Taylor|Theo|Travis|Victor|Victoria|Violet|Virginia|Will';
const EN_CALLED = new RegExp(`(?:\\b(?:[Aa]sk(?:ed)?|[Tt]ell|[Tt]old|[Pp]ing|[Ee]mail(?:ed)?|[Cc]all(?:ed)?|[Rr]emind|[Ii]nvite|[Tt]hanks?,?|[Hh]i|[Hh]ey|[Dd]ear|with) |(?:[跟和给找问让叫等帮陪约请替@]|告诉|转告|通知|联系|收到|发给) ?)(${ALSO})(?![A-Za-z])`
  + `|(?<![A-Za-z])(${ALSO})(?= (?:said|says|confirmed|replied|agreed|asked|told|thinks|wants)\\b| ?(?:说(?!明)|确认|回复|回了|那边|觉得|同意))`
  + `|\\b(?:[Ss]en[dt]|[Gg]ive|[Gg]ave) (${ALSO})(?= (?:the|a|an|my|our|your|this|that|it|some|all|another|one)\\b|[.,!?]|$)|\\b(?:[Ss]en[dt]|[Ff]orward(?:ed)?|[Gg]ive|[Gg]ave|[Ss]how(?:ed|n)?|[Hh]and(?:ed)?)\\b[^.!?\\n]{0,30} to (${ALSO})(?![A-Za-z])|\\b(?:[Aa]sk(?:ed)?|[Tt]ell|[Tt]old|[Pp]ing|[Ee]mail(?:ed)?|[Ii]nvite|with|[Tt]hanks?,?) [A-Z][a-z]+(?:, [A-Z][a-z]+)*,? and (${ALSO})(?![A-Za-z])`, 'g');
// 发给谁、转给谁：一个或并列的几个。名单里没有的名字也算；软件、月份不是人
const LIST = '[A-Z][a-z]+(?:(?:,? and |, | & )[A-Z][a-z]+)*', THINGS = new Set('Kafka Sentry Redis Stripe Grafana Jenkins Postgres Mongo Firebase Vercel Netlify Discord Telegram Asana Linear Jira Trello Dropbox Airtable Production Staging Main Master Tailwind English Chinese January February March July September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.split(' '));
const SEND = new RegExp(`\\b(?:[Ss]en[dt]|[Gg]ive|[Gg]ave|[Ee]mail(?:ed)?|[Ff]orward(?:ed)?|[Aa]sk(?:ed)?|[Tt]ell|[Tt]old|[Ii]nvite|[Rr]emind) (${LIST})(?= (?:the|an?|my|our|your|this|that|these|those|it|some|all|another|one|both|two|three|to|about|if|for)\\b(?! (?:try|shot|go)\\b)|[.,!?\\n]|$)|\\b(?:[Ss]en[dt]|[Ff]orward(?:ed)?|[Gg]ive|[Gg]ave|[Ss]how(?:ed|n)?|[Hh]and(?:ed)?)\\b[^.!?\\n]{0,60}? to (${LIST})(?![A-Za-z])`, 'g');
const sentTo = (t) => [...t.matchAll(SEND)].flatMap((m) => (m[1] || m[2]).split(/,? and |, | & /)).filter((x) => !TOOLS.has(x) && !APPS.has(x.toLowerCase()) && !THINGS.has(x));
export const isName = (w) => NAMES.has(w[0].toUpperCase() + w.slice(1));
export const englishNames = (t) => [...(t.match(/(?<![A-Za-z])[A-Z][a-z]+(?![A-Za-z])/g) || []).filter((x) => NAMES.has(x)), ...[...t.matchAll(EN_CALLED), ...t.matchAll(MET)].map((m) => m.slice(1).find(Boolean)), ...sentTo(t)];
const english = (t) => englishNames(t)[0];
// 分词常把「跟小周说一声」「小周已经确认」切散，小名前面或后面有这些字的直接看原文
const CALLED = /(?:[跟和给找问让叫等帮陪约请替]|告诉|转告|通知)([小阿老][\u4e00-\u9fa5])(?=[的说讲聊问看要来去发回催对确改做]|一[下声起]|$|[，。！？,.!?\s])/g;
const SAYS = /(?<![\u4e00-\u9fa5])([小阿老][\u4e00-\u9fa5])(?=(已经?|刚刚?|又|也|都|还|会|要)*(说(?!明)|讲|确认|那边|觉得|回复|回了|同意|答应|反馈|问))/g;
// 「负责人：李四」这种标签
const LABEL = '(?:(?:负责|联系|对接|经办|接头|收件|收货|寄件|主持|审批|签收)人\\s*[是为]?|(?:人|客户|顾客|嘉宾|讲师|作者|设计师|摄影师|店员|店长|经理|主管|组长|姓名|称呼|家长|学生|同事|老师)\\s*[:：])';
const LABELED = new RegExp(`${LABEL}\\s*([小阿老][\\u4e00-\\u9fa5])|(?:负责|联系|对接|经办|收件)人\\s*[:：]\\s*((?!(?:Claude|Codex)\\b)[A-Z][a-z]+)`, 'g');
const LOOKS = '横竖大小新旧长宽高矮圆方干漂简极红橙黄绿青蓝紫黑白灰彩手动静全半空带有像跟没最更很类图照海卡封截名传便清地草证表单';
// 全名：姓加一两个字，前面是「跟、找、问」或标签，后面是「说、确认、那边」，或者一句话用「张三的」开头
const FULL = new RegExp(`(?=[${SURNAMES}](?![的了得是在不都也就还有没给把被到与及或着个你我他她它这那])[\\u4e00-\\u9fa5])(?:(?<=(?:[跟和给找问让叫等帮陪约请替与由被同为愿祝]|(?:问|找|叫|催|联系|通知|告诉|告知|转告|提醒|麻烦)一?下|告诉|告知|转告|通知|联系|提醒|转给|收到|同事|老师|产品|@|${LABEL})\\s*)`
  + '|(?=..[\\u4e00-\\u9fa5]?(?:已经?|刚[刚才]?|又|也|都|还|会|要|[昨今明]天)*(?:说(?!明)|讲|确认|那边|觉得|认为|回复|回了|同意|答应|反馈|负责|问(?!题)|发[的来给]|的(?:消息|日程|邮件|微信|电话)|[拉加][进到]))|(?<![\\u4e00-\\u9fa5])(?=..[\\u4e00-\\u9fa5]?的)'
  // 「检查一下张荷的代码」「整理张荷的周报」。只收几个大姓；「看张大的」「改张横版的」里的张是量词
  + `|(?<=(?:[看查审改测催验]一?下|检查|查看|整理|审核|核对|处理|合并|参考|按照|根据|修改|优化|复核|总结|翻译|分析|评审|回复|更新)(?:一下|下)?\\s*)(?=(?:张(?![${LOOKS}])|[王李刘陈杨赵周吴徐孙胡朱郭何罗郑])[\\u4e00-\\u9fa5]{1,2}的))`, 'g');
// 姓后面带称呼：把张老师加进来。「班主任老师」「对于老师」不是
const TITLED = new RegExp(`(?<![对关由至主])[${SURNAMES}](?:老师|医生|经理|主任|同学|律师|师傅|教练|校长|院长|老板|女士|先生|小姐)`);
// 不靠前后文的办法：分词器不认识人名，会把姓单独切出来，后面跟着一两个字。「张荷, 曹蓝」这样列名单、「曹蓝已经买了」都认得。
// 姓后面这些字的多半不是名字；很多姓平时也是量词、名词的后半截（字段、线程、这周），前面挨着汉字、数字时不算
const NOT_GIVEN = '了的得是在不都也就还有没给把被到与及或着个你我他她它这那和跟很太再又才只要会能说从对为比以而吧吗呢啊去来做看用改写多少大小上下里外一二两三四五六七八九十点些可应已全左右怎相按';
const COMMON = new Set('钱周张孔严金安常于方任黄项季江钟高万房石程段龙白关马何许曾余温武夏叶林史毛梅柳汤康和'), NOBODY = new Set('张三 李四 王五 赵六'.split(' '));
function loose(w) {
  let before = ''; // 前面挨着的那个字；数字隔着空格也算（100 张、3 万）
  for (let i = 0; i < w.length; i++) {
    const x = w[i], next = w[i + 1] || '', two = (x + next).slice(0, 2);
    if (NOBODY.has(x)) return x;
    if (x.length === 1 && SURNAMES.includes(x) && /^[\u4e00-\u9fa5]{1,2}$/.test(next) && !NOT_GIVEN.includes(next[0]) && !PLAIN.has(two) && !PLAIN.has((x + next + (w[i + 2] || '')).slice(0, 3))
      && (!COMMON.has(x) || !/[\u4e00-\u9fa5\d]/.test(before) || (x === '张' && /[是见由把被]/.test(before)))) return two;
    before = x.trim().slice(-1) || (/\d/.test(before) ? before : '');
  }
  return '';
}
// 提到了哪个具体的人：小周、王总、跟张三说、李四确认了。返回名字，没有就是空的。扫描和生成都用它，两边才不会一个拦一个放
export function calls(t) {
  const nick = [...t.matchAll(CALLED), ...t.matchAll(SAYS), ...t.matchAll(LABELED)].map((m) => m[1] || m[2]).find((x) => !NOT_NAME.has(x)); if (nick) return nick;
  const en = english(t); if (en) return en;
  const titled = TITLED.exec(t); if (titled) return titled[0];
  // 没见过的小名会被切成两个字，先接回来再看
  const seg = cutter.segment(t), w = [...seg].map((x) => x.segment);
  const near = w.map((x, i) => ([...x].length === 1 ? x + (w[i + 1] || '') : x))
    .find((x, i) => (x.length === 2 && isNick(x) && (x[0] === '阿' || SURNAMES.includes(x[1]))) || (w[i].length === 1 && SURNAMES.includes(w[i]) && /^.(总|姐|哥|工|老师|经理|主任)$/.test(x)));
  if (near) return near;
  // 姓不在一个词的开头（开张、主张）不算
  const full = [...t.matchAll(FULL)].map((m) => m.index).find((k) => !PLAIN.has(t.slice(k, k + 2)) && !PLAIN.has(t.slice(k, k + 3)) && seg.containing(k).index === k);
  return full === undefined ? loose(w) : t.slice(full, full + 2);
}
// 一句话里认出来的名字，切成词，都小写：年度词要避开它们
export function names(t, who = calls(t)) {
  const k = t.indexOf(who), hit = who ? [...cutter.segment(t)].filter((x) => x.index < k + who.length && x.index + x.segment.length > k).map((x) => x.segment) : [];
  return [...new Set([who, ...hit, ...[...t.matchAll(EN_CALLED), ...t.matchAll(CALL_ON)].map((m) => m.slice(1).find(Boolean))].filter(Boolean).map((x) => x.toLowerCase()))];
}
export const isNick = (w) => /^[小阿老][\u4e00-\u9fa5]{1,2}$/.test(w) && !NOT_NAME.has(w); // 像小名的词，例如小满、阿宝、老周

// ---------- 原话能不能放大 ----------
// 不适合当原话：代码、路径、链接、长数字、命令、同事的名字、公司内部的痕迹、骂人的话
export const UNQUOTABLE = new RegExp(`${/[\n\t<>{}\[\]`|\\$=;#@*_~^]|https?:|www\.|\/|\d{4,}|\d+\.\d+\.\d+\.\d+|\.(java|js|ts|py|md|json|yaml|yml|html|xml|sql|sh)\b|[A-Za-z]{14,}|[a-z][A-Z][a-z]|\b[A-Z]{2,}-\d+|好累|累了|烦死|粘贴|Pasted|\[Image|\d+\s*[万亿]|现金|投资|理财|股|基金|期货|黄金|比特币|仓位|加仓|减仓|抄底|反弹|点位|涨停|跌停|买入|卖出|彩票|中奖|赌|算命|八字|运势|财运|正财|偏财|奖金|补贴/.source}|${/妈的|他妈|傻逼|垃圾|废物|滚|卧槽|操你|诈骗|黑产|灰产|\b(fuck|shit|damn|bitch|stupid|idiot|wtf|invest|stocks?|crypto)/.source}`);

// 钱数：500 元、3 万块、¥300、$20、预算 500。「3 分钟」「3 块拼图」「三元运算」不是
const NUM = '(?:[\\d０-９][\\d０-９,.]*|[零一二两三四五六七八九十百千万几]+)', STOP = '(?=\\s?(?:$|[，。！？、；：）,.!?;:)]|以[内下上]|左右|[吗吧呢了啊呀的]|就|够|太|起|封顶|出头|预算|一[个张份斤束只盒件本瓶杯支朵条次]))';
export const MONEY = new RegExp([
  '[¥￥$€£]\\s?[\\d０-９][\\d０-９,.]*|[\\d０-９][\\d０-９,.]*\\s?[¥￥€£]',
  `${NUM}\\s?[多来]?\\s?[百千万亿]*\\s?[多来]?\\s?(?:元(?!一次|复始|[素件组旦音宵老首帅气年月祖宇运表方函数论])|[块毛]钱|人民币|美元|美金|美刀|欧元|日元|港币|港元|英镑|韩元)`,
  `(?<!成\\s?|[\\d０-９])(?:[\\d０-９]{2,}|[\\d０-９][\\d０-９.]*\\s?[百千万]+|[一二两三四五六七八九几]?[十百千万][零一二三四五六七八九十百千万几]*)\\s?[多来]?\\s?块${STOP}`,
  `${NUM}\\s?块\\s?(?:一[个张份斤束只盒件本瓶杯支朵条次]|[1-9五]${STOP})`,
  '(?:预算|营业额|销售额|流水|利润|售价|单价|报价|定金|尾款|房租|货款|费用|价格|定价|总价|押金|工资|月薪|首付)(?:大概|大约|总共|一共|只有|(?:改|调|加|提|降|涨|压|减)(?:整|高|低)?[成到为至]|定[在为]|控制在|[是为到约共有就：:\\s])*[\\d０-９][\\d０-９,.]*(?!\\s?(?:(?:[\\d０-９,.%％成倍分秒小个天周月年号点次版页项条张份种行列家句a-jl-vx-z]|ki?b)))',
  '\\b(?:rmb|cny|usd|hkd|gbp|eur|jpy|aud|cad|sgd|twd|krw|inr|chf)\\s?\\d[\\d,.]*|\\d[\\d,.]*\\s?k?\\s?(?:rmb|cny|usd|hkd|gbp|eur|jpy|aud|cad|sgd|twd|krw|inr|chf|dollars?|bucks|yuan|euros?)\\b',
  '\\b(?:budget|fee|salary|rent|price|deposit)(?: (?:is|was|to|at|of|as|up|down|now|about|around))+ \\d[\\d,.]*(?![\\d,.]|\\s?(?:%|[a-jl-z]|ki?b))',
].join('|'), 'i');

// 材料的编号：scan 按内容算，build 照着再算一遍，不一样就是文件被改过或没写完
export const idOf = (content, c) => crypto.createHash('sha256').update(JSON.stringify([content, c.quotes, c.sessions, c.words, c.longest, c.avoid])).digest('hex').slice(0, 12);

// 去掉首尾空白和标点，剩下的一样就算同一句话
export const hasWord = (t, w) => (/^[\x00-\x7f]+$/.test(w) // 英文按整词比，免得要避开的 Tim 误伤 time
  ? new RegExp(`(?<![a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'i').test(t) : t.includes(w));
export const core = (t) => t.replace(/^[\s\p{P}\p{S}]+|[\s\p{P}\p{S}]+$/gu, '') || t.trim();

// 只用来提高入选机会，最后由 AI 挑
export const LIFE = /电影|电视剧|综艺|动漫|追剧|反派|主角|结局|游戏|通关|小说|看书|读书|书里|歌词|音乐|演唱会|乐队|吉他|钢琴|画画|咖啡豆|手冲|奶茶|好吃|做饭|菜谱|烘焙|旅行|旅游|景点|周末去|相机|拍照|摄影|骑行|自行车|爬山|徒步|露营|钓鱼|滑雪|游泳|养猫|小猫|猫咪|小狗|遛狗|种花|养花|礼物|生日|好听|好看吗|\b(movies?|recipes?|travel|trip|video games?|music|songs?|weekend|novel|cook|bake|hiking|camping|birthday|gift|garden|guitar)\b/i;
// 本人说过做好了。道谢不算；问的（弄好了吗）、否定的（还没好）、还没发生的（弄好了告诉我）也不算，一小句一小句地看
// 光夸一句「不错」「looks good」不算，多半说的是方案；后面又说先别做、还没完的也不算
const DONE = /(?:搞定|跑通)(?=了|\s*$|[！!。，,～~])|可以了|(?<![太准备])好了|成功了|上线了|发布了|没问题了|就用这[一]?[版个张稿份](?!方案|思路)|\b(works now|it works|shipped|launched)\b/i, HOLD = /先别|先不|暂时不|还没|没完|没做|再想想|\b(not (yet|done)|still|hold off)\b/i;
const NOT_DONE = /[?？吗么吧呢别未]|没(?!问题)|不(?!错)|如果|要是|的话|^等|[告喊叫]诉?我|通知我|请|帮|麻烦|怎么|如何|^\s*(?:先|要|得|去|想|争取|尽快)|了(?:就|再|后|之后|以后|的时候)|说一声|再说|\b(not|never|nothing|none|nobody|if|when|once|until|please|check|whether|make sure|can|should|let'?s|want|need)\b|n't\b/i;
export const saidDone = (t) => t.length < 60 && !HOLD.test(t) && !undone(t) && t.split(/(?<=[，。！？；,.!?;\n])/).some((x) => DONE.test(x) && !NOT_DONE.test(x));
// AI 说事情有了结果的那一句，给「做成的事」当证据：2 交出去、用上了，1 做完了一步，0 不算（还没做的、问的、有条件的）
const LANDED = /(已经?|都|全部|正式|全量|成功)(上线|发布|交付|投入使用|用上)|(上线|发布|交付|用上)(了|完|成功|完成|完毕)|全部(做完|完成|跑通)|\b(shipped|launched|released|deployed|went live|is live|(?:has|have|had|was|were|is|are|now|just|been|we|i) (?:published|delivered))\b/i, STEP = /(?<!未)完成|做完|做好|弄好|修好|写好|改好|好了|跑通|(都|全部?|已|测试)通过|(已|都)?(合并|合进|推送)(了|到)|能用了|可以用了|\b(done|completed?|merged|fixed|finished|works|passed)\b/i;
const NOT_YET = /[?？]|[吗么]。?$|(?:取消|暂停|停止|推迟|无法|不能)[^，。]{0,3}(?:上线|发布|交付)|完成了?一[半部]|完成后|\balmost\b|还[差剩]|没(?!问题|错|事|剩)|未|尚|不(?!错)|(?<![接招对看期善厚])待(?![遇客])|等[你他她它]|如果|要是|才能|就能(上线|发布|交付)|[完好过](就|后|时|再)|需要|准备|打算|预计|下一步|接下来|之后再|我会[^，。]{0,5}(?:完成|做完|上线|发布|交付)|(?:完成|做完)(?:之|以)?后[^，。]{0,3}[我会再就请]|(上线|发布|交付)(前|之前|清单|步骤|计划|方案|时间)|\b(not|never|nothing|none|if|once|until|before (?:we|you|i|it|that|launch\w*|release|ship\w*|deploy\w*|going)|todo|pending|will|cannot|failed|to be|let me|(?:going|about) to)\b|['’]ll\b|n't\b/i;
// 「已经上线」后面又说「已回滚」「结果失败了」的，前面那句不算数；「没有回滚」「0 个失败」「回滚方案写好了」不是这回事
const BACK = /(已经?|完成|执行|被|都|又|全部|紧急|只好|所以|先|随后|之后|后来)(回滚|回退|撤回|撤下|撤销|作废)|撤下来|(回滚|回退|撤回|撤下|撤销|作废)(了|掉|完成|成功|完毕)|下线了|失败(了|[，。！,.!]|$)|\b(reverted|reverting|roll(ed|ing) (it )?back|undone|rollback (?:is |was )?(?:complete|completed|done|finished)|(it|but|then|tests?|build|deploy(ment)?)( then| has)? failed)\b/i;
const CALM = /(没有?|未|无需?|不用|不再|不会|零|[0０] ?[个条处次项])(?:发生|出现|任何|需要|触发|测试|用例|再|被|过){0,2}(回滚|回退|撤回|撤下|撤销|作废|失败)了?|\b(no|without|zero|0|nothing|never)(?: \w+){0,2} (fail\w*|roll\w* ?back|revert\w*)/gi;
export const undone = (t) => BACK.test(t.replace(CALM, ''));
// 写给 AI 看的只要明说撤了的：「失败」多半说的是测试、一次请求，不是整件事
const GONE = /(已经?|完成|执行|被|又|全部|紧急|只好|所以)(回滚|回退|撤回|撤下)|(回滚|回退|撤下)(了|掉|完成|成功|完毕)|下线了|\b(reverted|roll(ed|ing) (it )?back|had to (?:roll (?:it )?back|revert)|taken down|rollback (?:is |was )?(?:complete|completed|done|finished))\b/i;
export const gone = (t) => GONE.test(t.replace(CALM, '')) && !/如果|要是|一旦|可以下线|[吗么][?？。]*\s*$|[?？]\s*$|\bif\b/i.test(t);
export const landed = (t) => (NOT_YET.test(t) || undone(t) ? 0 : LANDED.test(t) ? 2 : STEP.test(t) ? 1 : 0);
// 早先不放心 / 后来放手，用来给「相处方式变了」那页找材料
export const DOUBT = /会不会|能不能先|先给我看|先别|别动|不要(动|改|删)|你确定|靠谱吗|还有吗|还在吗|会丢|安全吗|为什么要|先告诉我|\b(are you sure|don'?t (touch|change|delete)|before you (change|edit|do)|show me first|is (it|this) safe|will (it|this|you) (break|delete|lose))\b/i;
// 走之前的交代
export const HANDOFF = /(我|先)(要|得|准备|先)?(睡|去睡|下班|走了|撤了|回家|出门|去吃饭|休息)|晚安|你(先|就|自己)?(继续|接着(做|干|弄|跑)|全权|自己(决定|推进|处理|看着))|(明早|明天早上|明天|回头|晚点)我?(再)?来?(看结果|验收|看)|等我(回来|到家|醒)|\b(good ?night|going to (bed|sleep)|off to bed|heading (out|home)|signing off|keep going|carry on|(i'?ll|i will) (check|be back|review)|brb|afk)\b/i;

export const STOPWORDS = new Set(('如何 一次 我的 你的 他的 说的 做的 的是 是的 有的 完了 做了 具体 这些 其它 实际 同时 正常 好好 聊聊 试试 想想 慢慢 刚刚 常常 天天 往往 明明 谢谢 这个 那个 什么 怎么 现在 然后 可以 需要 没有 不是 就是 还是 还有 是否 如果 因为 所以 但是 不过 已经 直接 一下 一个 我们 你们 他们 自己 时候 问题 看看 看下 这里 那里 这样 那样 哪些 哪个 为什么 是不是 有没有 不要 不用 应该 可能 感觉 知道 觉得 之前 之后 刚才 目前 里面 上面 下面 其他 另外 以及 或者 并且 而且 只有 只是 都是 也是 多少 几个 两个 三个 第一 第二 第三 今天 明天 昨天 时间 东西 事情 情况 方式 内容 部分 一些 一直 一样 不能 不会 不了 出来 起来 进行 使用 处理 相关 对应 根据 通过 按照 关于 其中 所有 每个 每次 这次 上次 下次 用户 数据 代码 文件 接口 分支 文档 线上 配置 日志 参数 字段 数据库 服务 项目 技能 会话 版本 环境 测试 方案 需求 功能 逻辑 页面 系统 应用 工具 命令 脚本 任务 消息 信息 结果 类型 状态 名称 链接 报告 默认 本地 远程 主干 执行 修改 更新 删除 添加 查询 提交 推送 合并 发布 上线 部署 安装 生成 实现 调用 返回 记录 设置 创建 打开 关闭 查看 显示 选择 输入 输出 你好 好的 只要 包括 当前 新增 对吗 比如 来说 的话 什么样 怎么样 为啥 有些 那些 地方 公司 同事 老师 学生 客户 客服 领导 合同 发票 预算 价格 金额 商品 订单 库存 物流 支付 退款 优惠 会员 课程 作业 考试 表格 图表 文案 邮件 会议 周报 微信 钉钉 飞书 公众号 '
  + 'claude codex whether while until though although because since unless either neither the and for you that this with have are not can but from was were has had its into about what when where which who why how all any some there here then than them they your our out get got just like also need want use using used make made does did done will would could should let see now one two new more only very same other after before over under been being each code file files line lines error test tests function data text page user users add change update set run read write name type value list first last next still back please okay yes').split(' '));

// ---------- 不是本人说的 ----------
// 软件自动插入的定时任务和转述、导入时重放的旧消息、改名和调档位这类界面命令
const UI_COMMANDS = 'model|effort|fast|config|clear|exit|quit|usage|cost|stats|resume|login|logout|status|statusline|help|compact|context|rename|plugin|plugins|reload-plugins|mcp|permissions|approvals|hooks|memory|agents|theme|ide|doctor|export|add-dir|rewind|remote-control|remote-env|output-style|terminal-setup|vim|tasks|release-notes|upgrade|new|fork|branch|color|desktop|mobile|voice|copy|sandbox|feedback|keybindings|extra-usage|skills';
const NOT_SPOKEN = new RegExp(`^\\[(T3 Code:|Historical |[a-z]+(-[a-z]+)+[:\\\]])|^Delegated task |^Context handoff \\(|^Note: the T3 server |^Continue where you left off\\.|^Background command completed \\(|^Review the current code changes \\(staged|^Try again$|^I hit my usage limit while|^Something went wrong while you were|^/(rate-limit-options|${UI_COMMANDS})(\\s|$)`);
export const spoken = (t) => !NOT_SPOKEN.test(t);

// ---------- 隐去密钥、手机号、网址 ----------
// token、key 平时也常说（「token 用了多少」「这个 key 是什么意思」），后面跟着一串英文数字才算。每条规则要隐去的那段都叫 v，放在最后
const V = String.raw`(?<v>\\?["'\x60“‘](?:(?!["'\x60\\])[ -~]){4,}\\?["'\x60”’]?|[!-~]{4,})`, KEY = '(?:api|access|secret|private|client|app|auth)[ _-]?key';
// 「key is」「bearer」后面：带数字的、很长的，或者十个字母以上又不像英文单词的（required、authentication 这种词尾的不算）
const CODE = String.raw`(?=\S*\d|\S{20}|(?![a-z]*(?:ed|able|ible|ing|ary|ory|ent|ant|ive|al|ous|ect|id|ly|ful|ic|ete|ion|ity|er|or|s)\b)[a-z]{10,}(?![a-z-]))`;
// AI 爱写成 **口令：** xxx、**口令**：xxx、口令是：```xxx```、| 口令 | xxx |，中间隔着的这些不算
const BOLD = String.raw`(?:\*\*|__)?`, FENCE = String.raw`${BOLD}\s*(?:\x60{3}[\w-]*\s+)?`, CELL = String.raw`\|\s*(?=[^|\n]*\d)`;
const RANDOM = String.raw`(?!(?:claude|gpt|gemini|o\d)\b)(?=[\w.-]*[A-Za-z])(?=[\w.-]*\d)[\w.-]{8,}`; // 又有字母又有数字的一长串，不像词也不像模型名
const SECRETS = [
  /(?<v>(?:sk|pk|ghp|gho|glpat|xox[a-z]|AKIA|eyJ)[-_A-Za-z0-9.]{12,})/g,
  new RegExp(String.raw`authorization\\?["'\x60]?\s*[:：=]\s*\\?["'\x60]?(?:(?:basic|bearer|token|digest)\s+|(?!\\?["'\x60“‘]?(?:basic|bearer|token|digest)(?:\s|$)))${V}`, 'gi'),
  new RegExp(String.raw`\bbearer(?:\s*[:：=]\s*|\s+)(?<v>\\?["'\x60“‘][!-~]{6,}|${CODE}[\w.~+/=-]{6,})`, 'gi'),
  new RegExp(String.raw`(?:密码|口令|password|passwd|pwd|secret)${BOLD}(?:\\?["'\x60”’]?\s*(?:[:：=]{1,2}>?|${CELL})\s*|\s*就?是\s*[:：]?\s*(?![\s:：]|什么|怎么|啥|必填|选填|可选|必须|不|否)|\s*为\s*[:：]?\s*(?=[!-~])(?!:)|\s+is\s+(?=\S*\d))${FENCE}(?<v>\\?["'\x60“‘][^"'\x60”’\n]+["'\x60”’]?|\S+)`, 'gi'),
  new RegExp(String.raw`(?:${KEY}(?:_\w+)?|token|密钥|秘钥|令牌)${BOLD}(?:\\?["'\x60”’]?\s*(?:[:：=]{1,2}>?|${CELL})\s*|\s*[是为]\s*[:：]?\s*|\s+is\s+${CODE})${FENCE}${V}`, 'gi'),
  // 中间只隔空格：API Key x9m2kn7azdrq；Cookie: sid=xxx; token=xxx
  new RegExp(String.raw`(?:${KEY}|密钥|秘钥|令牌|密码|口令|password|token(?=\s+[\w.-]{12}))\s+(?<v>${RANDOM})`, 'gi'),
  /\bcookie\\?["'`]?\s*[:：=]\s*\\?["'`]?(?=[^\n]*=[^\s;]{6})(?<v>[\w.-]+=[^\s;"'`]*(?:;\s*[\w.-]+=?[^\s;"'`]*)*)/gi,
  // 单说一个 key 的很多，后面那串里数字和字母来回换才算
  /(?<![A-Za-z-])key\s*(?:[:：=]{1,2}>?|[是为][:：]?|\bis\b)?\s*(?<v>(?=[\w.-]*\d[\w.-]*[A-Za-z][\w.-]*\d)[\w.-]{10,})/gi,
  /\bcurl\b[^\n]{0,400}?\s(?:-b|--cookie)[\s=]*["']?(?<v>[\w.-]+=[^\s;"'`]*(?:;\s*[\w.-]+=?[^\s;"'`]*)*)/g,
  // 命令行里的写法：--api-key xxx、mysql -uroot -pxxx、curl -u 名字:xxx；下一条是写在数据库地址里的
  new RegExp(String.raw`(?<![\w-])--?(?:\w+-)*(?:${KEY}|token|password|passwd|pwd|secret)\s+(?!-)${V}`, 'gi'),
  new RegExp(String.raw`\b(?:(?:mysql\w*|mariadb\w*|mongo\w*|sshpass|login)\b[^\n]{0,200}?\s-p|redis-cli\b[^\n]{0,200}?\s-a|curl\b[^\n]{0,200}?\s(?:-u|--user)\s*["']?[^\s:"']+:)\s*(?!-)${V}`, 'g'),
  /:\/\/[^\s:@/]*:(?<v>[^\s@/]+)(?=@)/g,
];
// AI 的每一句都要过一遍，先粗看有没有这些说法。上面每加一条，这里都要认得
const SECRET_HINT = new RegExp(String.raw`(?:sk|pk|gh[po]|glpat|xox|AKIA|eyJ)[-\w.]{12}|authorization|bearer[\s:：=]|cookie|(?:key|token|密钥|秘钥|令牌|密码|口令|password)\s+[\w.-]{8}|(?:密码|口令|密钥|秘钥|令牌|passw(?:or)?d|pwd|secret|key|token)(?:_\w+)?(?:\*\*|__)?\\?["'\x60”’]?\s*(?:[:：=为|]|就?是|is\s)|(?<![\w-])--?\w|:\/\/[^\s@/]*@`, 'i');
const cover = (t, got) => (!SECRET_HINT.test(t) ? t : SECRETS.reduce((s, re) => s.replace(re, (...a) => { const { v } = a.at(-1); got?.push(v); return `${a[0].slice(0, -v.length)}［已隐去］`; }), t));
// 这句话里当密钥、密码说的那几串，去掉引号；网址里的到 & 为止，Cookie 里的一项一项拆开（末尾的 == 是补位，不是 Cookie）。太短又像普通单词的、<占位> 和 $变量 不要，不然别处的话会被误伤
export const secretsIn = (t) => { const got = []; cover(t, got); return [...phrases(t), ...got.flatMap((v) => (v.includes('&') ? [v, v.split('&')[0]] : /^[\w.-]+=[^;=][^;]*(;|$)/.test(v) ? v.split(/;\s*/).map((x) => x.slice(x.indexOf('=') + 1)) : v)).map((v) => /^[ -~]*/.exec(v.replace(/^[\\"'`“‘]+/, ''))[0].replace(/(?:\*\*|__)$/, '').replace(/[\s\\"'`,;.)\]}]+$/, '').replace(/=+$/, '')).filter((v) => /^(?![<{(*$,\s])((?=.*\d).{6,}|.{10,})$/.test(v))]; };
// 手机号写成全角、中间隔着空格或连字符的也认。空格只认 138 0000 1234 这几种常见的分法：「15 30 60 120 90」是一串数量，「150-2026-05-06」是编号加日期
const D = '[\\d０-９]', SPACE = '[ \\t\\u00a0\\u3000]', HYPHEN = '[-－‐-―]', parts = (list, gap) => list.map((x) => [...x].map((n) => `${D}{${n}}`).join(gap)).join('|');
const PHONE = new RegExp(`(?<!${D})(?:(?:86|８６)${HYPHEN}?)?(?=[1１](?:${SPACE}|${HYPHEN})*[3-9３-９])(?:${D}{11}|${parts(['344', '38', '11111111111'], `(?:${SPACE}|${HYPHEN}){1,3}`)}|${parts(['335', '74', '443', '434', '32222'], `${SPACE}?${HYPHEN}${SPACE}?`)})(?!${D})`, 'g');
// 没写是什么、单贴出来的一串：数字和字母来回换好几次的，多半是密钥。版本号、模型名、带日期的文件名换不了几次
const turns = (x) => (x.match(/[A-Za-z](?=\d)|\d(?=[A-Za-z])/g) || []).length;
export const lone = (t) => { const x = t.trim().replace(/^```[\w-]*\s*\n|\n\s*```$/g, '').trim().replace(/^["'`“‘*]+|["'`”’*]+$/g, ''); return /^[\w.~+/=-]{10,}$/.test(x) && turns(x) > 2 ? x : ''; };
// AI 刚问要密码、密钥，紧接着回的那句不管像不像都不用（replied）：说法太多，猜不全，少一句原话不要紧。
// 下面这些只用来猜里面哪一串是密码，别处再出现时也打码。「好的」「晚点再给」「npm run dev」这种一看就是平常话的不猜
const CHAT = /^(好|行|可以|嗯|对|是|不|没|别|先|等|晚|稍|马上|我|你|它|他|这|那|帮|请|把|用|按|直接|继续|算了|换|改|加|删|去|看|再|已经|都|在|给|发|就|还|有|重新|怎么|为什么|什么|哪|能|要|如果)|[吗呢吧了啊？?]$|^\/\w|^(i|we|you|it|no|not|nope|yes|yep|ok|okay|sure|later|wait|done|thanks|let|can|could|please|how|what|why|where|when|use|just|the|this|that|skip|go|stop|never|don'?t|do|continue|npm|npx|pnpm|yarn|git|docker|curl|cd|ls|python3?|node|sudo|brew|pip3?|make|bash|sh|run|fix|check|test|start|try|add|change|remove|delete|update|move|show|write|rename|commit|push|deploy|build|look|keep|put|and|but|so|then|now|next)\b/i;
// AI 是不是在要密码。只少一句原话，所以放宽：前面有要的说法（隔着几行清单也算），或者后面跟着问号、「是什么」。token 多半在说用量，只认明说要的
const OWN = '密[码碼]|口令|暗号|驗證碼|\\bpwd\\b(?=\\s*(?:[:：=是]|is\\b))|\\bpin\\b(?=\\s*[:：=是]?\\s*\\d)|(?:验证|解压|提取|取件|访问|解锁|开机|登录|动态|校验)码|(?:verification|one-time|security|access) (?:pass)?code|\\botp\\b|pin ?码|\\bpin (?:code|number)|\\b(?:the|your|my|a|new|digit) pin\\b|passw(?:or)?d|pass(?:phrase|code)', TOPIC = new RegExp(OWN, 'i'); // 人自己起的，长什么样都有可能；密钥、令牌这些是一长串，照样子就认得出来
const PROOF = '(?<!(?:付款|支付|转账|汇款|收款|缴费|扣款|退款|退货|交易|报销|会计|记账|原始|消费|购买|购物|银行|抵扣|完税)(?:的|用|电子|纸质|类|相关){0,3})凭证(?!件)'; // 报销用的那种凭证不是密码
export const KEYS = `(?:${OWN}|密钥|秘钥|令牌|${PROOF}|secret(?!ar|ly)|credentials?|(?:api|access|app)[ _-]?key)`, ANY = new RegExp(`${KEYS.replace(PROOF, '(?:登录|访问|身份|账号|数据库|服务器?|压缩包|云)[^，。]{0,3}凭证(?!件)')}|(?:webhook|access|api|bot|auth|bearer|refresh|personal|git\\w*)(?: ?的)? ?token(?!s)|token(?!s)[^，。！\\n]{0,6}(?:我|下一条|稍后|等会|一会|发你|给你|贴)|(?:send|paste|share|give)[^.\\n]{0,20}\\btoken(?!s)`, 'i'), TOKEN = `(?:${KEYS}|tokens?(?![a-z]))`;
// 写明了是密码、值是好几个单词的（空格或连字符隔开，没有数字）：上面只认得到第一个空格，整个短语要单独认，别处再出现才盖得住
const PHRASE = new RegExp(`${KEYS}[^\\S\\n]*[*_\`]*[^\\S\\n]*(?:[:：=|]|是|为|is\\b)[*_\\s]{0,4}(?:\`{3}[\\w-]*\\s*)?[\`「『“"'(（]*([a-z][a-z']*(?:[ _-][a-z][a-z']*){2,9})`, 'gi');
const phrases = (t) => [...t.matchAll(PHRASE)].map((m) => m[1]).filter((v) => !CHAT.test(v) && v.length >= 12);
const END = '[a-z][.!] +(?!(?:what is it|what.s it|can|could|would|please|send|share|enter|type|paste|provide)\\b)[a-z]'; // 英文一句完了。「Password field fixed. What\'s next?」问的不是密码
const WANTS = new RegExp([
  `(?:请|麻烦|需要|还[差缺]|提供|发[我给来]|贴|输入|填|给我|告诉|告知|paste|provide|enter|share|send|type|need|give me|tell me|what(?:'s|’s| is| are| was)|which|(?:could|can|do|would) you)(?:(?!${END})[^。！]){0,80}?${KEYS}`,
  `${KEYS}(?:(?!${END})[^。！\\n]){0,30}(?:[?？]|是什么|是多少|是啥|呢|提供|发[我给来]|贴|给我|告诉)`,
  `(?:提供|发[我给来]|贴|输入|给我|告诉我|paste|provide|enter|share|send|give me|tell me|what(?:'s|’s| is) (?:the|your))[^。！\\n]{0,30}${TOKEN}(?!\\s*(?:usage|count|limit|cost|用量|数|消耗))|${TOKEN}[^。！\\n]{0,15}(?:是什么|是多少|提供|发[我给来]|贴|给我|告诉我)`,
].join('|'), 'i');
// 说到了密码没有。值能写成什么样、话能怎么说都猜不全，所以只看这几个名词：两边谁提到，前后几句都不用
// AI 说到的只看人自己起的那些；本人说到的，密钥、API key 也算（all）：后面多半就是贴过来
// 本人说了「密码我下一条发你」。接着那句可以是任何话，后面还会再提，认不出哪句是，所以这场从这里往后的原话都不用
const FIELD = '(?!.{0,4}(?:页|框|栏|按钮|功能|接口|字段|规则|逻辑|流程|提示|报错|错误|截图|图片|样式|设计|文案|模板|格式|field|page|form|box|error))', NOTE = '[^，。！？\\n]', THING = `(?!${NOTE}{0,8}(?:图|文件|设计|样式|链接))`, WHEN = `(?:下一?[条句]|等会儿?|等下|稍后|马上|待会儿?|一会儿?|接下来|这就|单独|随后|另外?|晚点|过会儿?|回头)${THING}`, HAND_OVER = '(?:发(?!送)|给|贴|告诉)';
const SOON = `(?:${WHEN}${NOTE}{0,6}${HAND_OVER}${NOTE}{0,3}你|下一?[条句]${THING}${NOTE}{0,4}${HAND_OVER})`, SHALL = "\\b(?:i.?ll|i will|let me|i.?m (?:going|about) to|i.?m gonna) (?:send|paste|share|give|post|tell)", NEXT = `(?:${SHALL}|\\bnext (?:message|one)\\b)`, SECRET = KEYS + FIELD;
const PROMISE = new RegExp([`${SECRET}[，,\\s]?${NOTE}{0,12}${SOON}`, `${SOON}${NOTE}{0,8}${SECRET}`, `${WHEN}${NOTE}{0,6}${SECRET}${NOTE}{0,4}${HAND_OVER}${NOTE}{0,3}你`, `下一?[条句]${NOTE}{0,6}是${NOTE}{0,8}${SECRET}`, `${SECRET}${NOTE}{0,2}我${NOTE}{0,2}发你[，,\\s]{0,2}稍等`, `${SECRET}${NOTE}{0,6}[在见]下一?[条句]`, `${SECRET}[^.!?\\n]{0,30}${NEXT}`, `${NEXT}[^.!?\\n]{0,30}${SECRET}`].join('|'), 'i'); // 得是发给 AI 的：「点了以后马上发送验证码」「我下一条发截图给你」说的是功能
// AI 要密码时回的那句，原样再说一遍也认得出：「我爱阅读」看着像平常话，也可能就是口令。只排除应一声的
export const told = (t) => [...issued(t), ...exact(t).filter((v) => [...v].length > 3 && !NOT_PASS.test(v) && !/^(?:好|行|可以|嗯|对|不|没|先|等|晚|稍|马上|继续|算了|直接|帮|请|把|ok|okay|sure|later|wait|done|thanks|continue|go|no|not|yes|yep|skip)/i.test(v))];
export const exact = (t) => { const v = t.trim().replace(/^[\s「『“"'`]+|[\s」』”"'`。.！!]+$/g, ''), n = [...v].length; return n > 2 && n <= 40 && !v.includes('\n') ? [v] : []; };
export const promised = (t) => PROMISE.test(t);
export const touchy = (t, all) => (all ? ANY : TOPIC).test(t) || (all && promised(t)) || /\bPIN\b/.test(t);
export const wants = (t) => WANTS.test(t.replace(/(?<!请|请先|重新|再)(?:输入|输出)\s*tokens?(?![a-z])/gi, '')); // 「输入 token」多半在说用量
// 回的话里像密码的几串：带数字的。模型名、版本号、尺寸、日期、文件名、网址不算
const NOT_PASS = /^(?:[\w-]+\/)?(?:(?:claude|gpt|gemini|codex|opus|sonnet|haiku|o\d)\b|[a-z]*-?[a-z]?\d+(?:\.\d+)+)|^\d+(?:[x*:.,%~/-]+\d*)+$|^\d+(?:px|[kmg]b|ms|fps)$|\.(?:html?|m?[jt]sx?|css|py|md|json|ya?ml|sh|java|go|rs|txt|csv|xlsx?|docx?|pptx?|pdf|png|jpe?g|gif|svg|mp4|zip)$|:\/\/|^\/\w/i;
const bits = (x) => [...x.matchAll(/[!-~]{6,}/g)].map(([v]) => v.replace(/^["'`(\[{<]+|["'`)\]}>,.;:!?]+$/g, '')).filter((v) => /(?=.*\d).{6}/.test(v) && !NOT_PASS.test(v));
// 没有数字的：一行一行、一小句一小句看，引号里的单看；去掉「好的，」「是」「用」「密码是」这些开头和后面跟着的中文，剩下整段都是英文的算（好几个单词也算）；「是芝麻开门」这种中文的也算。剩下的是平常话、型号、命令的不算
const OPEN = /^(?:(?:好的?|嗯+|行|可以|ok(?:ay)?|sure|yes)[\s，,。.！!:：]+)?(?:[\p{Script=Han}]{0,4}(?:密码|口令|密钥|秘钥|令牌)\s*)?(?:就?是的?|对|填|用|试试?|it'?s|use|try)?[\s，,：:「『“"'`]*/iu;
const phrase = (x) => x.split(/[\n，。；！]/).map((l) => {
  const y = (/[「『“"'`]([^」』”"'`]{4,64})[」』”"'`]/.exec(l)?.[1] ?? l.trim().replace(OPEN, '').replace(/^([!-~]+(?: [!-~]+)*) ?\p{Script=Han}.*$/u, '$1')).replace(/[\s」』”"'`。.！!]+$/, '');
  return !CHAT.test(y) && !NOT_PASS.test(y) && (/^[ -~]{4,64}$/.test(y) || (/就?是/.test(l) && !/^就?是/.test(y) && l.trim() !== y && /^\p{Script=Han}{2,8}$/u.test(y))) ? y : '';
}).find(Boolean) || '';
// 这句里像是有密码吗，像就整句返回。带着一串的，开头说了什么都不管；没有的，看着是平常话就放过
export const answer = (t) => {
  const x = t.trim(), n = [...x].length; if (n < 4 || n > 200 || (!/\s/.test(x) && NOT_PASS.test(x))) return '';
  return bits(x).length || phrase(x) || (n <= 8 && !x.includes('\n') && !CHAT.test(x)) ? x : ''; // 长一点的中文句子多半是在说话
};
export const replied = (asked, t) => (wants(asked) ? t : '');
// 这句里别处再出现也要打码的：整句，和里面像密码的几串（「demo:xxx」冒号后面的单算）。「1234」、中文的、没有数字的一两个单词只隐去这一句，不然别处的话会被误伤
export const given = (x) => [...new Set([x, x.includes('\n') ? '' : phrase(x), ...bits(x), ...bits(x).flatMap((v) => v.split(/[:/,;|=]/)).filter((v) => /\d/.test(v) && !NOT_PASS.test(v))])].filter((v) => /^(?=.*\d)[!-~]{6,}$|^(?=.*[^A-Za-z\s])[!-~]{12,}$|^(?=(?:\S+\s+){2})[ -~]{8,}$/.test(v));
// 回的那句里，在同一场对话里再碰到也要盖住的几段：AI 常会接着说一句「收到 1357」。太短的不进全年名单（given），只管这一场。
// 带数字的都算；没有数字的，整句像密码、或者跟在「口令」后面的才算，不然平常话会被误伤
const AFTER = new RegExp(`${KEYS}[*_"'\`”’」』]*(?:\\s*(?:[:：=|]|是|为|is\\b)|\\s)[\\s*_"'\`“‘「『]*([^\\s，,。；;！!]{2,40})`, 'gi'); // 中间可能隔着加粗、引号、表格的竖线
export const pieces = (t) => {
  const x = t.trim(), said = answer(x), parts = said && [...x].length <= 40 ? x.split(/[\s，,。；;：:！!「」『』“”"'`()（）]+/).map((v) => v.replace(OPEN, '')) : [];
  const nums = (x.match(/[!-~]+/g) || []).filter((v) => /\d/.test(v)).flatMap((v) => [v, ...v.split(/[:/,;|=]/)]).map((v) => v.replace(/^\W+|\W+$/g, '')).filter((v) => /\d/.test(v) && v.length > 2);
  return [...new Set([said.length > 80 ? '' : said, phrase(x), ...parts, ...[...x.matchAll(AFTER)].map((m) => m[1]), ...nums])].filter((v) => !/^[ -~]{0,2}$|^.$|^(?:账号|账户|用户名?|user(?:name)?|account)$/iu.test(v) && !CHAT.test(v) && !NOT_PASS.test(v));
};
// 没人问、自己写明是密码的（「解压口令 plum-77」「密码：bluebird」）：这一场里别处再出现也盖住。带数字的隔个空格就算（「密码 8 位」不到三个字符，不算）；
// 没有数字的要有冒号、「是」，还得不是类型、状态这种常跟在后面的词，不然同一场里的平常话会被误伤
const NAMED = new RegExp(`${KEYS}[*_"'\`”’」』]*\\s*(?:[:：=|]|就?是|为|is\\b)[\\s*_"'\`“‘「『]*([A-Za-z][A-Za-z_-]{3,39}|\\p{Script=Han}{3,8})(?![\\w.(\\p{Script=Han}])`, 'giu');
const VOID = /^(?:string|text|number|bool(?:ean)?|integer|true|false|null|none|undefined|required|optional|hidden|input|pass|secret|token|key|value|empty|blank|wrong|correct|incorrect|invalid|valid|missing|expired|needed|being|stored|saved|encrypted|hashed|visible|shown|your|here|same|still|already|also|process|config|request|props|this|self|data|form|user|example|x+$|多少|必[填选须要]|选填|可选|空|错|正确|无效|过期|明文|加密|默认|随机|同一|一样|最|为|放|存|写|从|由|跟|和|当|太|很|旧|新|原)|[的了吗呢吧啊]$/i, CAMEL = /[a-z][A-Z]/;
export const labelled = (t) => [...(/\d/.test(t) ? [...t.matchAll(AFTER)].map((m) => m[1].replace(/^[^\w]+|[^\w]+$/g, '')).filter((v) => /^(?=.*\d)[!-~]{3,}$/.test(v) && !NOT_PASS.test(v)) : []), ...[...t.matchAll(NAMED)].map((m) => m[1]).filter((v) => !VOID.test(v) && !CAMEL.test(v) && !CHAT.test(v))];
// 本人让 AI 生成、重置密码：AI 接着给的那几句不当这场的结尾，里面短的也盖住
export const makes = (t) => new RegExp(`(?:生成|随机|[想起编来设改换]一?[个串]|重置|重设|设置|修改|更换|generate|create|make|suggest|random|reset|set|change)[^，,。！？\\n]{0,30}${KEYS}(?!.{0,4}(?:页|框|栏|按钮|功能|接口|字段|规则|逻辑|流程|field|page|form|box))|${KEYS}(?!.{0,4}(?:页|框|栏|按钮|功能|接口|字段|规则|逻辑|流程|field|page|form|box))[^，,。！？\\n]{0,8}(?:生成|重置|重设|修改|改一下|换一|generat|reset)`, 'i').test(t);
// 叫 AI 编密码时它回的那句：「请用 velvet 登录」这种没有数字、也没写明是密码的，把「用」「输入」后面的词、引号里的那段也算上
const ISSUED = /(?:请用|使用|[用填]|输入|\b(?:with|use|enter|type|is|be|try|how about)\b)[\s*_"'`“‘「『:：]*(([A-Za-z][\w-]{3,39})(?: [a-z][\w-]{2,}){0,5})(?![\w-])/gi, QUOTED = /[「『“"'`]([^」』”"'`\n]{3,40})[」』”"'`]/g;
// AI 说「用 velvet 登录」「log in with velvet」，说的就是密码；提到密码那几句里单独发的一个词也是。后面再提到都盖住
const HAND = /(?:[用填]|使用|输入)[\s*_"'`“‘「]*([A-Za-z][\w-]{3,39})[\s*_"'`”’」]*(?:来|去|就能|就可以|即可)?(?:登录|登陆|解压|解锁)|\b(?:use|enter|type|try)\s+["'`*]*([A-Za-z][\w-]{3,39})["'`*]*\s+(?:to|and) (?:(?:log|sign) ?in|unlock|unzip)|\b(?:log|sign)(?:ged)? ?in (?:with|using)\s+["'`*]*([A-Za-z][\w-]{3,39})/gi;
const plainWord = (v) => TOOLS.has(v) || APPS.has(v.toLowerCase()) || STOPWORDS.has(v.toLowerCase()) || VOID.test(v) || CHAT.test(v) || NOT_PASS.test(v) || /^(?:admin|root|guest|demo|email|phone|wechat|apple|username|great|perfect|nice|cool|good|hello|thx)$/i.test(v);
// 没提过密码的，只认「登录」：「用 WinRAR 解压」「use Preview to sign」说的是软件
export const handed = (t, about) => [...t.matchAll(HAND)].filter((m) => about || /登[录陆]|log ?in/i.test(m[0])).map((m) => m.slice(1).find(Boolean)).filter((v) => !plainWord(v));
export const single = (t) => { const v = t.trim().replace(OPEN, '').replace(/[\s」』”"'`。.！!]+$/, ''); return /^[!-~]{4,64}$/.test(v) && !plainWord(v) ? [v] : []; };
export const issued = (t) => [...pieces(t), ...[...[...t.matchAll(ISSUED)].flatMap((m) => [m[1], m[2]]), ...[...t.matchAll(QUOTED)].map((m) => m[1].trim())].filter((v) => v.length > 2 &&  !STOPWORDS.has(v.toLowerCase()) && !VOID.test(v))];
export function mask(t) {
  if (lone(t)) return '［已隐去］';
  return cover(t)
    .replace(/(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{20,}/g, (x) => (turns(x) > 3 ? '［编号］' : x))
    .replace(/\b[A-Fa-f0-9]{24,}\b|\b[A-Za-z0-9+/_-]{36,}\b/g, '［编号］')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '［邮箱］')
    .replace(PHONE, '［手机号］')
    .replace(/(?<!\d)\d{15,}(?!\d)/g, '［编号］')
    .replace(/https?:\/\/\S+/g, '［网址］')
    .replace(/(\/Users\/|\/home\/|[A-Za-z]:\\+Users\\+)[^\s\/\\]+/g, '$1…');
}

// ---------- 模型 ----------
// 官方接口价（标准档），美元 / 百万 token，2026-12-28、29 查自两家的定价页和模型页：[模型, 输入, 输出, 读缓存, 写缓存]。写缓存是短的那档：Claude 五分钟、OpenAI 半小时
export const PRICES = [
  [/fable-5-2/, 8, 40, 0.2, 10], [/fable-5-1/, 10, 50, 0.25, 12.5], [/fable-5/, 10, 50, 1, 12.5],
  [/opus-5-[56]/, 4, 20, 0.2, 5], [/opus-(5|4-[5678])/, 5, 25, 0.5, 6.25],
  [/sonnet-5-[56]/, 2, 10, 0.1, 2.5], [/sonnet-5/, 2, 10, 0.2, 2.5], [/sonnet-4/, 3, 15, 0.3, 3.75],
  [/haiku-5-5/, 0.1, 0.5, 0.01, 0.125], [/haiku-4-5/, 1, 5, 0.1, 1.25],
  [/^gpt-6\.[23]-astra/, 8, 40, 0.4, 10], [/^gpt-6-astra/, 10, 50, 1, 12.5], [/^gpt-6\.[12]-sol/, 2, 10, 0.1, 2.5], [/^gpt-6-sol/, 2, 10, 0.2, 2.5],
  [/^gpt-6\.1-terra/, 1, 5, 0.05, 1.25], [/^gpt-6-luna/, 0.1, 0.5, 0.01, 0.125],
  [/^gpt-5\.6-sol/, 5, 30, 0.5, 6.25], [/^gpt-5\.6-terra/, 2, 12, 0.2, 2.5], [/^gpt-5\.6-luna/, 0.2, 1.2, 0.02, 0.25],
  [/^gpt-5\.3-codex$|^gpt-5\.2(-codex)?$/, 1.75, 14, 0.175, 1.75], [/^gpt-5(\.1)?(-codex(-max)?)?$/, 1.25, 10, 0.125, 1.25], [/^gpt-5(\.1-codex)?-mini$/, 0.25, 2, 0.025, 0.25], [/^codex-mini-latest$/, 1.5, 6, 0.375, 1.5],
  [/^gpt-5\.5$/, 5, 30, 0.5, 5], [/^gpt-5\.4$/, 2.5, 15, 0.25, 2.5], [/^gpt-5\.4-mini/, 0.75, 4.5, 0.075, 0.75],
];
// 一次发过去的内容（含读缓存的）超过这个数，这一次全按高价算：[模型, 超过多少, 输入和缓存几倍, 输出几倍]
const LONG = [[/haiku-5-5/, 100000, 5, 5], [/^gpt-(5\.4|5\.5|5\.6-\w+|6(\.\d)?-\w+)$/, 272000, 2, 1.5]], longOf = (m) => LONG.find(([re]) => re.test(m));
export const isLong = (m, input) => input > (longOf(m)?.[1] ?? Infinity);
// 折成美元；没有公开价的是 null。hour 是写缓存里存一小时的那部分，只有 Claude 有，都是输入价的两倍
export function priceOf(m, [input, output, read, write], hour = 0, long = false) {
  const p = PRICES.find(([re]) => re.test(m)), [, , a, b] = (long && longOf(m)) || [0, 0, 1, 1];
  return p ? (a * (input * p[1] + read * p[3] + (write - hour) * p[4] + hour * p[1] * 2) + b * output * p[2]) / 1e6 : null;
}
export const USD_CNY = 6.7017;

// 只写公开的系列。中转服务和公司自己起的名字里可能有人名、代号，有一段认不出就归到「其他模型」
const SERIES = /^(claude|gpt|chatgpt|o\d|codex|gemini|gemma|grok|deepseek|qwen|qwq|kimi|glm|minimax|llama|mistral|mixtral|codestral|devstral|doubao|hunyuan|ernie)(\d{1,4}(\.\d{1,2}){0,2})?$/i;
const VERSION = /^[a-z]?\d{1,4}(\.\d{1,2}){0,2}(x\d{1,3})?[a-z]?$|^(20)?2\d(0[1-9]|1[0-2])([0-2]\d|3[01])$/i; // 5.5、4o、k2、70b，还有日期
const GRADE = new Set('fable opus sonnet haiku instant astra sol terra luna neon argon mini nano micro small medium large max pro plus ultra lite air flash turbo fast low high xhigh minimal code coder coding codex chat for reasoner reasoning thinking think instruct it preview exp experimental beta next oss vl vision omni audio image seed scout maverick nemo distill spark auto review'.split(' '));
export const OTHER_MODEL = '其他模型';
const WORD = { gpt: 'GPT', glm: 'GLM', ai: 'AI', xai: 'xAI', deepseek: 'DeepSeek', openai: 'OpenAI', minimax: 'MiniMax' };
// claude-opus-5-5 → Claude Opus 5.5；中转服务会加前缀、日期、版本号，都去掉
export function modelName(id) {
  let m = String(id).split('/').pop().replace(/\[[^\]]*\]$/, '').replace(/^.*?(?=claude-)/, '').replace(/[-@]\d{8}(?=$|-v\d)/, '').replace(/-v\d+(:\d+)?$/, '').replace(/-latest$/, '');
  // 手机号、长编号，拆成几段写的也不行；2025-08-07 这种日期不算
  if (/\d{9}/.test(m.replace(/(?<!(?:^|-)1[3-9]\d)-20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?=$|-)/, '').replace(/(?<=\d)[-_.:\s]+(?=\d)/g, ''))) return OTHER_MODEL;
  const old = /^claude-(\d+)(?:-(\d+))?-(opus|sonnet|haiku)$/.exec(m); // 早先版本号写在前面：claude-3-5-sonnet
  if (old) m = `claude-${old[3]}-${old[1]}${old[2] ? `-${old[2]}` : ''}`;
  m = m.replace(/-(\d{1,2})-(\d{1,2})(?=$|-)/, '-$1.$2');
  const parts = m.split(/[-_:\s]+/).filter(Boolean); if (!SERIES.test(parts[0]) || !parts.slice(1).every((x) => VERSION.test(x) || GRADE.has(x.toLowerCase()))) return OTHER_MODEL;
  const w = parts.map((x) => WORD[x.toLowerCase()] || (/^o\d/.test(x) ? x : x[0].toUpperCase() + x.slice(1)));
  const name = w[0] === 'GPT' && w.length > 1 ? `GPT-${w.slice(1).join(' ')}` : w.join(' ');
  return [...name].slice(0, 32).join('');
}

// ---------- AI 写的话里不许出现的空话（build 用） ----------
export const BANNED = ['打败昨天', '打败了', '超越了', '所有努力', '不会白费', '未来可期', '你真棒', '太棒了', '了不起', '最强', '奋斗', '拼搏', '半途而废', '感谢你让我', '陪伴你', '我陪', '陪你走过', '作为AI', '作为 AI', '每一次提问都是', '你一定很', '你是个', '你是一个', '辛苦了', '加油', '逆袭', '赋能', '不负', '乘风破浪', '星辰大海', '才用了', '仅仅', '落后', '断签', '没有AI', '没有 AI', 'AI帮你', 'AI 帮你'];
