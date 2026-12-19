/* =====================================================================
 * EnglishVerse · 句型数据层
 * 方法论来源：《12句英文解构法｜句型替换与造句训练手册（加强版）》所属的
 * LiveABC「解构英文」系列 —— 核心三步：
 *   ① 解构：先找主语 S、再找动词 V，剥掉修饰成分露出「骨架」
 *   ② 句型：骨架落到五大基本句型或其扩张式
 *   ③ 替换 / 造句：同一语意换一种句型重说一遍，再自己造一句新的
 * 本文件只放数据（句型公式 / 场景例句 / 可替换词库 / 同义换型），
 * 解析与判分在 patternEngine.js，界面在 patternLab.js。
 * ===================================================================== */

const PATTERN_BOOK = {
  title: "12句英文解构法",
  subtitle: "句型替换与造句训练手册（加强版）",
  origin: "LiveABC 解构英文系列 · 五大基本句型 + 7 大扩张式",
  creed: [
    "先找主语，再找动词 —— 句子的骨架就出来了",
    "剥掉修饰成分，剩下的才是句型",
    "同一句话能换成几种句型？这就是替换训练",
    "看懂句型之后，用它造出你自己的句子"
  ]
};

/* =====================================================================
 * 12 句型
 * 五大基本句型（1~5）+ 七大扩张式（6~12）
 * ===================================================================== */
const PATTERNS = [
  /* ---------------- 五大基本句型 ---------------- */
  {
    id: "p1", no: 1, group: "basic",
    name: "S + Vi", cn: "主语 + 不及物动词",
    formula: "S + Vi.",
    desc: "动词本身语意完整，后面不接宾语。",
    note: "不及物动词没有被动语态，也不能带宾语；后面想补信息只能加副词或介词短语。",
    slots: ["S", "Vi"],
    keys: ["laugh", "run", "sleep", "arrive", "smile", "sit", "wait", "happen", "come", "go", "rain", "work"],
    samples: [
      { en: "The line moved fast.", zh: "队伍动得很快。", scene: "cafe" },
      { en: "Everything happened so quickly.", zh: "一切都发生得太快了。", scene: "street" }
    ],
    swap: [
      { en: "The customer smiled.", zh: "顾客笑了。", to: "p9", why: "smile 不改宾语，改成进行式强调「此刻正在笑」。" }
    ]
  },
  {
    id: "p2", no: 2, group: "basic",
    name: "S + Vi + SC", cn: "主语 + 连系动词 + 主语补语",
    formula: "S + Vi (link) + SC.",
    desc: "动词用来连结主语与补语，补语说明主语的状态或身份。",
    note: "补语可以是名词、形容词、介词短语、不定式短语或子句：He became a teacher. / She looks tired.",
    slots: ["S", "Vi", "SC"],
    keys: ["be", "become", "look", "feel", "seem", "sound", "taste", "smell", "get", "turn", "keep", "stay"],
    samples: [
      { en: "The room feels too quiet now.", zh: "房间现在安静得有点过头。", scene: "apartment" },
      { en: "You look a bit nervous.", zh: "你看起来有点紧张。", scene: "interview" }
    ],
    swap: [
      { en: "You look tired.", zh: "你看起来很累。", to: "p5", why: "look 后接形容词属主语补语；若换成 make somebody tired 就变成宾语补语。" }
    ]
  },
  {
    id: "p3", no: 3, group: "basic",
    name: "S + Vt + O", cn: "主语 + 及物动词 + 宾语",
    formula: "S + Vt + O.",
    desc: "动词带一个宾语，这是最常用、也最好用的骨架。",
    note: "要扩充就在后面加介词短语、时间副词或副词子句，骨架不变。",
    slots: ["S", "Vt", "O"],
    keys: ["need", "want", "like", "buy", "order", "find", "know", "take", "bring", "see", "have", "make"],
    samples: [
      { en: "I need a large latte, please.", zh: "我需要一杯大杯拿铁，谢谢。", scene: "cafe" },
      { en: "We need your passport number.", zh: "我们需要您的护照号码。", scene: "airport" }
    ],
    swap: [
      { en: "I need a large latte.", zh: "我需要一杯大杯拿铁。", to: "p4", why: "need 后接人称宾语时变成双宾语：I need you to… " }
    ]
  },
  {
    id: "p4", no: 4, group: "basic",
    name: "S + Vt + IO + DO", cn: "主语 + 及物动词 + 间接宾语 + 直接宾语",
    formula: "S + Vt + IO + DO.",
    desc: "双宾语句型，间接宾语通常是「人」，直接宾语是「物」。",
    note: "也可以改成 to / for 介词短语：I gave a book to Tom. = I gave Tom a book.",
    slots: ["S", "Vt", "IO", "DO"],
    keys: ["give", "send", "offer", "buy", "show", "tell", "teach", "lend", "pass", "bring", "get"],
    samples: [
      { en: "Can I get you a glass of water?", zh: "要我给你倒杯水吗？", scene: "restaurant" },
      { en: "Let me show you the menu.", zh: "我给你看菜单。", scene: "restaurant" }
    ],
    swap: [
      { en: "Can I get you a glass of water?", zh: "要我给你倒杯水吗？", to: "p6", why: "换成 to 介词短语：Can I get a glass of water for you?" }
    ]
  },
  {
    id: "p5", no: 5, group: "basic",
    name: "S + Vt + O + OC", cn: "主语 + 及物动词 + 宾语 + 宾语补语",
    formula: "S + Vt + O + OC.",
    desc: "宾语后面还要补一句，说明「宾语怎么样 / 变成什么」。",
    note: "make / let / have + 宾语 + 原形不定式，也属于这个句型。",
    slots: ["S", "Vt", "O", "OC"],
    keys: ["make", "let", "have", "get", "call", "name", "keep", "find", "leave", "see", "want"],
    samples: [
      { en: "That made my afternoon much better.", zh: "那让我整个下午都好多了。", scene: "cafe" },
      { en: "Please keep the receipt.", zh: "请把收据留着。", scene: "shop" }
    ],
    swap: [
      { en: "That made my afternoon better.", zh: "那让我下午好多了。", to: "p3", why: "去掉宾语补语后变成简单的 S+Vt+O。" }
    ]
  },
  {
    id: "p6", no: 6, group: "extend",
    name: "S + Vt + O + prep.", cn: "主语 + 及物动词 + 宾语 + 介词短语",
    formula: "S + Vt + O + prep. + NP.",
    desc: "在基本句型后面接介词短语，把细节挂上去。",
    note: "介词后面接名词或代名词：I have a question about the bill.",
    slots: ["S", "Vt", "O", "prep"],
    keys: ["about", "for", "with", "on", "in", "at", "to", "from", "of", "by"],
    samples: [
      { en: "I have a question about tonight's reservation.", zh: "我有一个关于今晚订位的问题。", scene: "restaurant" },
      { en: "She is looking for a job in design.", zh: "她在找设计方面的工作。", scene: "meeting" }
    ],
    swap: [
      { en: "I have a question about the bill.", zh: "我对账单有个问题。", to: "p4", why: "把间接宾语提到动词后面：Can I ask you something about the bill?" }
    ]
  },
  {
    id: "p7", no: 7, group: "extend",
    name: "There be 句型", cn: "存在句型",
    formula: "There + be + N + (prep. + NP).",
    desc: "用来说明「某处有什么」，be 随后面的名词变化。",
    note: "否定是 There isn't / aren't；疑问是 Is there…? 回答 Yes, there is.",
    slots: ["There", "be", "N"],
    keys: ["is", "are", "was", "were", "has", "have", "will be"],
    samples: [
      { en: "There is a quiet table by the window.", zh: "窗边有张安静的桌子。", scene: "cafe" },
      { en: "There were two people waiting outside.", zh: "外面有两个人在等。", scene: "clinic" }
    ],
    swap: [
      { en: "There is a quiet table by the window.", zh: "窗边有张安静的桌子。", to: "p3", why: "改用 have / has 的拥有句：We have a quiet table…" }
    ]
  },
  {
    id: "p8", no: 8, group: "extend",
    name: "现在完成式", cn: "主语 + have / has + 过去分词",
    formula: "S + have / has + p.p. (+ time).",
    desc: "过去的动作对现在有影响，或表示到现在为止的经验。",
    note: "常配 already / yet / just / ever / never / since / for；不能和具体过去时间连用。",
    slots: ["S", "have", "p.p."],
    keys: ["have", "has", "had", "already", "yet", "just", "never", "ever", "since", "for"],
    samples: [
      { en: "I have already paid the deposit.", zh: "订金我已经付过了。", scene: "hotel" },
      { en: "She has worked here for three years.", zh: "她在这儿工作三年了。", scene: "meeting" }
    ],
    swap: [
      { en: "I have already paid the deposit.", zh: "订金我已经付过了。", to: "p10", why: "若改成明确过去时间，要退回一般过去式。" }
    ]
  },
  {
    id: "p9", no: 9, group: "extend",
    name: "现在进行式", cn: "主语 + am / is / are + V-ing",
    formula: "S + am / is / are + V-ing (+ time).",
    desc: "此刻正在发生，或最近一段持续进行的事。",
    note: "动词要变成 V-ing：go → going, run → running。",
    slots: ["S", "be", "V-ing"],
    keys: ["am", "is", "are", "waiting", "looking", "talking", "looking for", "coming", "leaving", "checking"],
    samples: [
      { en: "I'm just looking, thanks.", zh: "我只是看看，谢谢。", scene: "shop" },
      { en: "They are waiting for your flight.", zh: "他们正在等你的航班。", scene: "airport" }
    ],
    swap: [
      { en: "I'm just looking.", zh: "我只是看看。", to: "p1", why: "去掉进行式改用一般现在式，语气更平实。" }
    ]
  },
  {
    id: "p10", no: 10, group: "extend",
    name: "一般过去式", cn: "主语 + 动词过去式 + 时间",
    formula: "S + V-ed / irregular + (time phrase).",
    desc: "描述已完成、有明确时间点的动作。",
    note: "规则动词加 -ed，不规则动词要背：go → went, take → took, say → said。",
    slots: ["S", "V-ed", "time"],
    keys: ["yesterday", "last night", "ago", "two days ago", "went", "took", "said", "came", "paid", "sent"],
    samples: [
      { en: "We met at the conference last year.", zh: "我们去年在会上认识的。", scene: "meeting" },
      { en: "The flight was delayed two hours ago.", zh: "航班两小时前延误了。", scene: "airport" }
    ],
    swap: [
      { en: "We met at the conference last year.", zh: "我们去年在会上认识的。", to: "p8", why: "改成到现在为止的经验：We have met at the conference…" }
    ]
  },
  {
    id: "p11", no: 11, group: "extend",
    name: "被动语态", cn: "主语 + be + 过去分词",
    formula: "S + be + p.p. (+ by + agent).",
    desc: "强调「宾语」或动作本身，而不是「谁做的」。",
    note: "be 随时态变化：is done / was made / will be served；by 短语可以省略。",
    slots: ["S", "be", "p.p."],
    keys: ["is", "are", "was", "were", "be", "been", "made", "done", "served", "reserved", "written"],
    samples: [
      { en: "Your table was reserved under Emma.", zh: "您的桌位是以 Emma 的名字订的。", scene: "restaurant" },
      { en: "The form must be signed before you leave.", zh: "表格必须在您离开前签好。", scene: "clinic" }
    ],
    swap: [
      { en: "The waiter reserved your table.", zh: "服务生订了您的位子。", to: "p3", why: "主动与被动互换，重点从「人」换成「事」。" }
    ]
  },
  {
    id: "p12", no: 12, group: "extend",
    name: "复合句（并列 / 从属）", cn: "主句 + 连接词 + 从句",
    formula: "S + V, + conj. + S + V.",
    desc: "把两句话连起来：and / but / so 是并列，because / if / when 是从属。",
    note: "并列句两边都可以单独成立；从属句一定要依附主句，逗号放从句前面。",
    slots: ["S", "V", "conj", "S", "V"],
    keys: ["and", "but", "so", "because", "if", "when", "while", "although", "however", "although"],
    samples: [
      { en: "It's a bit late, so let's keep it short.", zh: "有点晚了，我们就简短一点。", scene: "meeting" },
      { en: "I'd rather stay in, because it's raining.", zh: "外面在下雨，我宁愿待在家里。", scene: "apartment" }
    ],
    swap: [
      { en: "It's late, so let's be quick.", zh: "时间晚了，我们快点。", to: "p5", why: "把从句改成名词短语：Let's be quick because it's late." }
    ]
  }
];

/* =====================================================================
 * 场景词库：让造句训练贴近游戏里正在发生的对话
 * ===================================================================== */
const PATTERN_SCENES = {
  cafe:      { name: "街角咖啡馆", icon: "☕", words: ["latte", "cup", "order", "barista", "receipt", "card"], ask: "点一杯饮品" },
  street:    { name: "伦敦街头", icon: "🧭", words: ["museum", "left", "lights", "street", "way", "walk"], ask: "问路" },
  shop:      { name: "便利店", icon: "🛒", words: ["bottle", "bag", "price", "card", "small", "shelf"], ask: "结账" },
  restaurant:{ name: "餐厅", icon: "🍔", words: ["menu", "table", "reservation", "bill", "waiter", "dish"], ask: "点餐" },
  apartment: { name: "看房租房", icon: "🏠", words: ["rent", "room", "lease", "deposit", "monthly", "flat"], ask: "谈租房" },
  clinic:    { name: "社区诊所", icon: "🩺", words: ["appointment", "symptom", "doctor", "prescription", "insurance", "form"], ask: "描述症状" },
  hotel:     { name: "酒店入住", icon: "🏨", words: ["reservation", "room", "key", "floor", "checkout", "luggage"], ask: "办入住" },
  party:     { name: "屋顶派对", icon: "🎉", words: ["party", "music", "drink", "dance", "guest", "midnight"], ask: "社交" },
  pub:       { name: "传统酒吧", icon: "🍺", words: ["pint", "cheers", "bar", "stout", "pub", "friends"], ask: "点酒聊天" },
  beach:     { name: "邦迪海滩", icon: "🏄", words: ["surf", "wave", "board", "beach", "sun", "wetsuit"], ask: "聊冲浪" },
  interview: { name: "英文面试", icon: "💼", words: ["experience", "strength", "team", "role", "salary", "career"], ask: "自我介绍" },
  meeting:   { name: "产品评审会", icon: "🚀", words: ["deadline", "budget", "feature", "release", "review", "client"], ask: "提案" },
  airport:   { name: "机场改签", icon: "✈️", words: ["flight", "seat", "gate", "boarding", "luggage", "delay"], ask: "改航班" },
  debate:    { name: "辩论社之夜", icon: "🎙️", words: ["motion", "evidence", "opponent", "policy", "argument", "vote"], ask: "发言" }
};

/* =====================================================================
 * 替换训练题库：同一语意，用另一个句型重说
 * ===================================================================== */
const PATTERN_TASKS = [
  {
    id: "t1", from: "p3", to: "p4", scene: "cafe",
    en: "I need a large latte.",
    zh: "我需要一杯大杯拿铁。",
    hint: "把「人」提到动词后面，做成双宾语。",
    answer: "Could you get me a large latte?",
    accept: ["get me a large latte", "give me a large latte", "can i get you a large latte", "could i get a large latte", "i need you to get me a large latte"]
  },
  {
    id: "t2", from: "p3", to: "p11", scene: "restaurant",
    en: "The waiter reserved your table.",
    zh: "服务生订了您的位子。",
    hint: "把重点从「人」换到「事」：用被动语态。",
    answer: "Your table was reserved.",
    accept: ["your table was reserved", "the table was reserved", "your table has been reserved", "a table was reserved"]
  },
  {
    id: "t3", from: "p1", to: "p2", scene: "interview",
    en: "You look nervous.",
    zh: "你看起来有点紧张。",
    hint: "look 是连系动词，后面接形容词就是主语补语。",
    answer: "You seem nervous.",
    accept: ["you seem nervous", "you appear nervous", "you look nervous"]
  },
  {
    id: "t4", from: "p9", to: "p10", scene: "airport",
    en: "They are waiting for your flight.",
    zh: "他们正在等你的航班。",
    hint: "改成明确过去时间，进行式要退回一般过去式。",
    answer: "They waited for your flight two hours ago.",
    accept: ["they waited for your flight", "they were waiting for your flight", "they waited for the flight"]
  },
  {
    id: "t5", from: "p8", to: "p10", scene: "hotel",
    en: "I have already paid the deposit.",
    zh: "订金我已经付过了。",
    hint: "有明确过去时间时，改用一般过去式。",
    answer: "I paid the deposit yesterday.",
    accept: ["i paid the deposit yesterday", "i paid the deposit", "i have paid the deposit"]
  },
  {
    id: "t6", from: "p3", to: "p6", scene: "clinic",
    en: "I have a question.",
    zh: "我有一个问题。",
    hint: "加一个介词短语把细节挂上去：about the medicine。",
    answer: "I have a question about the medicine.",
    accept: ["i have a question about the medicine", "i have a question about this medicine", "i have a question about the medicine you gave me"]
  },
  {
    id: "t7", from: "p2", to: "p5", scene: "party",
    en: "The music was so loud that we couldn't talk.",
    zh: "音乐太大声了，我们没法说话。",
    hint: "make + 宾语 + 原形不定式，是宾语补语句型。",
    answer: "The loud music made it impossible to talk.",
    accept: ["the loud music made it impossible to talk", "the music made us unable to talk", "the loud music made conversation impossible"]
  },
  {
    id: "t8", from: "p1", to: "p12", scene: "meeting",
    en: "We are out of time. Let's decide now.",
    zh: "我们没时间了，现在就决定吧。",
    hint: "用 so 把两句连起来，变成复合句。",
    answer: "We're out of time, so let's decide now.",
    accept: ["we are out of time so let's decide now", "we're out of time so let's decide now", "we are out of time, so let's decide now"]
  },
  {
    id: "t9", from: "p4", to: "p6", scene: "shop",
    en: "Can I get you a bag?",
    zh: "要我给您一个袋子吗？",
    hint: "改成 to / for 介词短语，双宾语变单宾语。",
    answer: "Can I get a bag for you?",
    accept: ["can i get a bag for you", "can i get a bag to you", "could i get a bag for you"]
  },
  {
    id: "t10", from: "p5", to: "p3", scene: "apartment",
    en: "The landlord kept the deposit.",
    zh: "房东留下了押金。",
    hint: "去掉宾语补语就变回 S + Vt + O。",
    answer: "The landlord kept the deposit.",
    accept: ["the landlord kept the deposit"]
  }
];

/* =====================================================================
 * 造句训练题：给句型公式 + 场景词汇，玩家造自己的句子
 * ===================================================================== */
const PATTERN_BUILD = [
  {
    id: "b1", pattern: "p3", scene: "cafe",
    brief: "用 S + Vt + O 说出你点的东西",
    must: ["order", "need", "want", "have", "get", "take"],
    example: "Can I order a large latte?",
    zh: "我可以点一杯大杯拿铁吗？"
  },
  {
    id: "b2", pattern: "p4", scene: "restaurant",
    brief: "用双宾语句型，主动替对方做一件事",
    must: ["get", "bring"],
    example: "Can I get you a glass of water?",
    zh: "要我给你倒杯水吗？"
  },
  {
    id: "b3", pattern: "p2", scene: "interview",
    brief: "用连系动词描述自己的状态",
    must: ["look", "feel", "seem", "sound", "taste", "smell", "become", "keep", "stay", "appear"],
    example: "I feel confident about this role.",
    zh: "我对这个职位很有信心。"
  },
  {
    id: "b4", pattern: "p11", scene: "hotel",
    brief: "用被动语态说一件已经被安排好的事",
    must: ["was", "were", "is", "are", "been"],
    example: "Your room has been prepared.",
    zh: "您的房间已经准备好了。"
  },
  {
    id: "b5", pattern: "p8", scene: "meeting",
    brief: "用现在完成式说明到目前为止的进度",
    must: ["have", "has"],
    example: "We have already finished the first draft.",
    zh: "我们已经完成第一稿了。"
  },
  {
    id: "b6", pattern: "p10", scene: "airport",
    brief: "用一般过去式说明刚发生的事",
    must: ["yesterday", "ago", "last", "did", "morning"],
    example: "My flight left two hours ago.",
    zh: "我的航班两小时前起飞了。"
  },
  {
    id: "b7", pattern: "p12", scene: "debate",
    brief: "用复合句把两个想法连起来",
    must: ["because", "so", "but", "although", "however", "and", "while", "if"],
    example: "I agree, but I think the budget is too small.",
    zh: "我同意，但我认为预算太小了。"
  },
  {
    id: "b8", pattern: "p6", scene: "pub",
    brief: "在宾语后面加一个介词短语，把细节说清楚",
    must: ["about", "for", "with", "on", "in", "at", "to"],
    example: "We need a table with a view.",
    zh: "我们需要一张能看到风景的桌子。"
  },
  {
    id: "b9", pattern: "p9", scene: "beach",
    brief: "用现在进行式说正在做的事",
    must: ["am", "is", "are", "ing"],
    example: "I'm learning to surf this summer.",
    zh: "这个夏天我在学冲浪。"
  },
  {
    id: "b10", pattern: "p7", scene: "apartment",
    brief: "用 There be 句型说明某处有什么",
    must: ["there"],
    example: "There is a balcony facing the park.",
    zh: "有一个面向公园的阳台。"
  }
];

window.PATTERN_BOOK = PATTERN_BOOK;
window.PATTERNS = PATTERNS;
window.PATTERN_SCENES = PATTERN_SCENES;
window.PATTERN_TASKS = PATTERN_TASKS;
window.PATTERN_BUILD = PATTERN_BUILD;
