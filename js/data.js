/* =====================================================================
 * EnglishVerse · 数据层
 * 5 级难度 → 14 个场景（对应 12 种 3D 程序化主题）→ NPC 与对话脚本
 * 只描述内容，不含逻辑。新增场景只需往 SCENES 里加一项。
 * ===================================================================== */

const BYSTANDERS = {
  cafe: [{
    id: "regular", name: "Leo", role: "常客 · 写作的作家", face: "🧑",
    voice: { rate: 0.96, pitch: 0.9 },
    palette: { skin: 0xe8b98f, hair: 0x3a2e22, shirt: 0x5a4a7a, pants: 0x3a3f4a },
    script: [
      { npc: "Oh, you've got to try the caramel latte here. Best in the city, I swear.", zh: "哦，你一定得试试这里的焦糖拿铁。我发誓是全市最好的。",
        expect: ["really", "sure", "thanks", "good", "recommend", "popular"],
        sample: "Really? Maybe I'll try one.", sampleZh: "真的吗？那我也许来一杯。", keywords: ["really", "try", "sure"] },
      { npc: "Trust me. I've written two novels at that corner table. The coffee helps ideas flow.", zh: "相信我。我就在那个角落桌写完了两本小说。咖啡能让灵感流动。",
        expect: ["wow", "cool", "novel", "write", "writer", "amazing"],
        sample: "Wow, that's amazing. Enjoy your coffee!", sampleZh: "哇，太厉害了。祝喝咖啡愉快！", keywords: ["wow", "amazing", "cool"] }
    ]
  }],
  street: [{
    id: "vendor", name: "Grace", role: "花摊摊主", face: "👩",
    voice: { rate: 1.0, pitch: 1.08 },
    palette: { skin: 0xf0c8a0, hair: 0x6b4a2a, shirt: 0xc06a7a, pants: 0x4a4438 },
    script: [
      { npc: "Lovely day, isn't it? Fresh daffodils just came in — two quid a bunch.", zh: "天气真好，是吧？新进的黄水仙——两英镑一束。",
        expect: ["yes", "lovely", "flowers", "buy", "how much", "nice"],
        sample: "Lovely! I'll take one bunch, please.", sampleZh: "真好！请给我来一束。", keywords: ["lovely", "take", "buy"] },
      { npc: "There you go. Mind the rain, petal — it comes and goes round here.", zh: "给您。小心下雨，亲爱的——这一带天气说变就变。",
        expect: ["thanks", "thank you", "cheers", "will", "bye"],
        sample: "Thanks! I'll keep my umbrella handy.", sampleZh: "谢谢！我会带好伞的。", keywords: ["thanks", "umbrella", "cheers"] }
    ]
  }],
  shop: [{
    id: "shopper", name: "Noah", role: "顾客 · 学生", face: "🧑",
    voice: { rate: 1.06, pitch: 1.0 },
    palette: { skin: 0xd9a173, hair: 0x181818, shirt: 0x3f6b8c, pants: 0x2b3038 },
    script: [
      { npc: "Hey, do you know if they restock the iced coffee? It's always sold out.", zh: "嘿，你知道冰咖啡会补货吗？总是卖光。",
        expect: ["no", "sorry", "don't know", "maybe", "check", "ask"],
        sample: "Sorry, I don't know. You could ask the clerk.", sampleZh: "抱歉，我不知道。你可以问问店员。", keywords: ["don't know", "sorry", "clerk"] },
      { npc: "Good idea. By the way, the meat pies at the back are worth it. Trust me.", zh: "好主意。对了，后面那排的肉派值得一买。相信我。",
        expect: ["thanks", "okay", "sure", "pie", "try", "nice"],
        sample: "Thanks for the tip! I'll check them out.", sampleZh: "谢谢提醒！我去看看。", keywords: ["thanks", "tip", "check"] }
    ]
  }],
  restaurant: [{
    id: "diner", name: "Ava", role: "邻座食客", face: "👩",
    voice: { rate: 1.0, pitch: 1.12 },
    palette: { skin: 0xf4cfa8, hair: 0xc98d3a, shirt: 0x6a4a8c, pants: 0x333b4a },
    script: [
      { npc: "The double cheeseburger here is huge. Are you going to finish those fries?", zh: "这儿的双层芝士汉堡超大一份。那些薯条你还要吃吗？",
        expect: ["yes", "no", "take", "sure", "thanks", "help yourself"],
        sample: "No, help yourself! Take as many as you like.", sampleZh: "不用了，你随便吃！想拿多少拿多少。", keywords: ["help yourself", "no", "take"] },
      { npc: "Cheers! First time here? The milkshakes are worth the extra two dollars.", zh: "多谢！第一次来吗？奶香昔多花两美元也值得。",
        expect: ["yes", "first", "really", "maybe", "next", "thanks"],
        sample: "Yes, first time. I'll try a shake next visit.", sampleZh: "嗯，第一次来。下次我试试奶昔。", keywords: ["first", "next", "shake"] }
    ]
  }],
  apartment: [{
    id: "neighbor", name: "Mr. Chen", role: "隔壁邻居", face: "🧑",
    voice: { rate: 0.92, pitch: 0.85 },
    palette: { skin: 0xd8a878, hair: 0x24242a, shirt: 0x37506e, pants: 0x2a303c },
    script: [
      { npc: "You must be the new tenant. I'm Chen from 4B — welcome to the building.", zh: "你一定是新租户吧。我是 4B 的陈——欢迎搬来这栋楼。",
        expect: ["thank", "nice", "hi", "hello", "meet", "neighbor"],
        sample: "Nice to meet you, Mr. Chen. I'm just moving in.", sampleZh: "很高兴认识你，陈先生。我刚搬来。", keywords: ["nice to meet", "moving in", "hello"] },
      { npc: "Laundry room is in the basement, and quiet hours start at ten. Any questions, just knock.", zh: "洗衣房在地下室，十点后是安静时段。有问题随时敲门。",
        expect: ["thanks", "got it", "quiet", "laundry", "okay", "clear"],
        sample: "Got it. Thanks for the warm welcome!", sampleZh: "明白了。谢谢你的热心欢迎！", keywords: ["got it", "thanks", "laundry"] }
    ]
  }],
  clinic: [{
    id: "nurse2", name: "Nurse Kate", role: "候诊区护士", face: "👩",
    voice: { rate: 1.0, pitch: 1.05 },
    palette: { skin: 0xe8b98f, hair: 0x4a2e1e, shirt: 0xd8e4ec, pants: 0x8a94a0 },
    script: [
      { npc: "The doctor will be with you shortly. Have you filled in the symptom form?", zh: "医生马上就来。你填症状表了吗？",
        expect: ["yes", "no", "not yet", "form", "fill", "where"],
        sample: "Not yet — where can I get the form?", sampleZh: "还没——表格在哪儿拿？", keywords: ["not yet", "form", "where"] },
      { npc: "Front desk, by the sign-in sheet. Drink some water while you wait, love.", zh: "前台，签到表旁边。等候时喝点水吧，亲爱的。",
        expect: ["thanks", "thank you", "okay", "water", "desk"],
        sample: "Thanks, I'll do that right away.", sampleZh: "谢谢，我这就去。", keywords: ["thanks", "right away", "desk"] }
    ]
  }],
  hotel: [{
    id: "porter", name: "Oscar", role: "行李员", face: "🧑",
    voice: { rate: 0.98, pitch: 0.95 },
    palette: { skin: 0xc98a62, hair: 0x1f1f1f, shirt: 0x2f3a4a, pants: 0x17191e },
    script: [
      { npc: "Good evening! Checking in? Let me take that luggage for you, sir.", zh: "晚上好！办理入住吗？先生，我来帮您拿行李。",
        expect: ["yes", "thanks", "thank you", "sure", "please", "weight"],
        sample: "Yes, checking in. Thanks, that's kind of you!", sampleZh: "是的，办入住。谢谢，你真好！", keywords: ["thanks", "checking in", "please"] },
      { npc: "My pleasure. Breakfast is from seven on the second floor. Enjoy your stay!", zh: "荣幸之至。早餐七点开始，在二楼。祝您入住愉快！",
        expect: ["thanks", "great", "breakfast", "seven", "enjoy", "cheers"],
        sample: "Great, thanks a lot!", sampleZh: "太好了，非常感谢！", keywords: ["thanks", "breakfast", "great"] }
    ]
  }],
  party: [{
    id: "dj", name: "Zoe", role: "派对 DJ", face: "👩",
    voice: { rate: 1.08, pitch: 1.15 },
    palette: { skin: 0xf0c8a0, hair: 0x8a3a9a, shirt: 0xcf6aff, pants: 0x14101f },
    script: [
      { npc: "You like this track? I mixed it myself last week. Turn it up, right?", zh: "喜欢这首曲子吗？上周我自己混音的。把它调大声点，对吧？",
        expect: ["yes", "love", "cool", "loud", "music", "great"],
        sample: "Yes, I love it! Turn it up!", sampleZh: "嗯，我超喜欢！调大声点！", keywords: ["love", "turn it up", "great"] },
      { npc: "Ha! Grab a drink and hit the dance floor. The mirror ball does the rest.", zh: "哈！拿杯饮料去舞池吧。镜面球会搞定剩下的气氛。",
        expect: ["sure", "dance", "fun", "let's", "okay", "yeah"],
        sample: "Sure, let's dance!", sampleZh: "好呀，我们跳舞去吧！", keywords: ["dance", "sure", "let's"] }
    ]
  }],
  pub: [{
    id: "regular2", name: "Doug", role: "吧台老主顾", face: "🧑",
    voice: { rate: 0.9, pitch: 0.82 },
    palette: { skin: 0xd8a878, hair: 0x6b5a3f, shirt: 0x6b5a3f, pants: 0x2b3038 },
    script: [
      { npc: "Rain again, eh? This pub's the only warm place for miles. Pint of stout?", zh: "又下雨了，嗯？方圆几英里就这家酒吧暖和。来杯黑啤？",
        expect: ["yes", "sure", "stout", "beer", "drink", "thanks"],
        sample: "Sure, a stout sounds perfect right now.", sampleZh: "好啊，现在来杯黑啤再合适不过了。", keywords: ["stout", "sure", "beer"] },
      { npc: "That's the spirit. They do a proper fish and chips here too, if you're hungry.", zh: "这就对了。你要是饿了，他们家的炸鱼薯条也很地道。",
        expect: ["hungry", "yes", "order", "chips", "great", "thanks"],
        sample: "I'm starving — I'll order fish and chips too.", sampleZh: "我饿坏了——我也要点炸鱼薯条。", keywords: ["fish and chips", "order", "hungry"] }
    ]
  }],
  beach: [{
    id: "surfer2", name: "Kai", role: "冲浪教练", face: "🧑",
    voice: { rate: 1.0, pitch: 0.95 },
    palette: { skin: 0xc98a62, hair: 0x3a2e22, shirt: 0x2f7d8c, pants: 0xe8d8b0 },
    script: [
      { npc: "Waves are clean today, mate. Ever tried surfing? First lesson's free.", zh: "今天浪很干净，伙计。玩过冲浪吗？第一节课免费。",
        expect: ["no", "never", "yes", "try", "surf", "lesson"],
        sample: "Never tried it — a free lesson sounds great!", sampleZh: "从没玩过——免费课程听起来太棒了！", keywords: ["never", "lesson", "free"] },
      { npc: "Beauty! Boards are by the palms. Sunscreen first — the sun bites hard here.", zh: "好样的！冲浪板在棕榈树旁。先涂防晒——这儿的太阳很毒。",
        expect: ["thanks", "sunscreen", "okay", "board", "great", "will"],
        sample: "Thanks! I'll grab the sunscreen first.", sampleZh: "谢谢！我先去拿防晒霜。", keywords: ["sunscreen", "thanks", "board"] }
    ]
  }],
  interview: [{
    id: "hr2", name: "Linda", role: "HR 招聘专员", face: "👩",
    voice: { rate: 1.02, pitch: 1.06 },
    palette: { skin: 0xf4cfa8, hair: 0x24242a, shirt: 0x4a5a7a, pants: 0x2a303c },
    script: [
      { npc: "Hi! After your interview, I'll walk you through the benefits package. Any questions so far?", zh: "你好！面试结束后，我会给你介绍福利方案。到目前为止有什么问题吗？",
        expect: ["yes", "no", "benefits", "salary", "question", "insurance"],
        sample: "Yes — could you tell me about the insurance plan?", sampleZh: "有——能介绍一下保险方案吗？", keywords: ["insurance", "benefits", "question"] },
      { npc: "Of course. Full cover from day one, plus fifteen paid leave days. Not bad, right?", zh: "当然。入职第一天起全额覆盖，外加十五天带薪休假。还不错吧？",
        expect: ["great", "sounds", "nice", "good", "thanks", "amazing"],
        sample: "That sounds great, thank you!", sampleZh: "听起来太好了，谢谢！", keywords: ["sounds great", "thanks", "nice"] }
    ]
  }],
  meeting: [{
    id: "intern", name: "Ryan", role: "产品实习生", face: "🧑",
    voice: { rate: 1.04, pitch: 1.0 },
    palette: { skin: 0xd9a173, hair: 0x2a211c, shirt: 0x3f6b5a, pants: 0x333b4a },
    script: [
      { npc: "Psst — the client hates long slides. Keep your part under two minutes, okay?", zh: "悄悄告诉你——客户最讨厌长篇幻灯片。你的部分控制在两分钟内，好吗？",
        expect: ["okay", "thanks", "got it", "two minutes", "short", "sure"],
        sample: "Got it, I'll keep it short and punchy. Thanks!", sampleZh: "明白，我会讲得简短有力。谢谢！", keywords: ["got it", "short", "thanks"] },
      { npc: "You'll do fine. I botched my first pitch badly — and we still won the deal.", zh: "你会发挥好的。我第一次提案搞砸了——但我们照样拿下了合同。",
        expect: ["wow", "really", "thanks", "encourage", "cool", "hope"],
        sample: "Really? That's encouraging, thanks!", sampleZh: "真的吗？太鼓舞人心了，谢谢！", keywords: ["really", "encouraging", "thanks"] }
    ]
  }],
  airport: [{
    id: "agent2", name: "Officer Diaz", role: "安检员", face: "🧑",
    voice: { rate: 0.95, pitch: 0.9 },
    palette: { skin: 0x8f6a4a, hair: 0x181818, shirt: 0x2a3440, pants: 0x17191e },
    script: [
      { npc: "Sir, please place your bag in the tray and take out any liquids. Ready?", zh: "先生，请把包放进托盘，取出所有液体。准备好了吗？",
        expect: ["yes", "ready", "sure", "okay", "liquids", "done"],
        sample: "Yes, ready. Here's my bag and wash bag.", sampleZh: "好了，准备好了。这是我的包和洗漱包。", keywords: ["ready", "bag", "liquids"] },
      { npc: "All clear. Your gate is A12 — board in forty minutes. Have a safe flight.", zh: "检查完毕。你的登机口是 A12——四十分钟后登机。祝飞行平安。",
        expect: ["thanks", "thank you", "gate", "a12", "flight", "cheers"],
        sample: "Thanks a lot. Have a good one!", sampleZh: "多谢。祝你顺利！", keywords: ["thanks", "gate", "flight"] }
    ]
  }],
  debate: [{
    id: "mod2", name: "Ella", role: "计时员", face: "👩",
    voice: { rate: 1.0, pitch: 1.1 },
    palette: { skin: 0xe8b98f, hair: 0x181818, shirt: 0x8a4a3a, pants: 0x2a303c },
    script: [
      { npc: "You'll have three minutes per turn. I'll raise this card at thirty seconds left.", zh: "每轮三分钟。剩三十秒时我会举这张牌。",
        expect: ["okay", "got it", "three minutes", "card", "understood", "sure"],
        sample: "Got it — three minutes, card at thirty seconds.", sampleZh: "明白了——三分钟，剩三十秒举牌。", keywords: ["got it", "three minutes", "card"] },
      { npc: "Don't rush, don't freeze. Breathe, make your point, and sit down. You'll be fine.", zh: "别赶，别僵住。深呼吸，讲清观点，然后坐下。你没问题。",
        expect: ["thanks", "breathe", "okay", "nervous", "will", "thanks"],
        sample: "Thanks — I'll breathe and stay on point.", sampleZh: "谢谢——我会深呼吸并紧扣观点。", keywords: ["breathe", "thanks", "point"] }
    ]
  }]
};

const DIFFICULTIES = [
  { n: 1, name: "生存英语", en: "Survival",  color: "#4ade80", desc: "点单、问路、买东西：短句 + 高频词" },
  { n: 2, name: "日常生活", en: "Daily Life", color: "#38bdf8", desc: "租房、看病、住店：完整句 + 时态" },
  { n: 3, name: "社交闲聊", en: "Small Talk", color: "#a78bfa", desc: "派对、酒吧、海滩：自然语气 + 追问" },
  { n: 4, name: "职场沟通", en: "Workplace",  color: "#fbbf24", desc: "面试、会议、机场：逻辑 + 委婉" },
  { n: 5, name: "高阶表达", en: "Mastery",    color: "#fb7185", desc: "辩论、谈判、演讲：观点组织 + 修辞" }
];

const SCENES = [
  /* ============================ Lv1 生存英语 ============================ */
  {
    id: "cafe", theme: "cafe", icon: "☕", diff: 1,
    name: "街角咖啡馆", en: "Corner Café", place: "纽约 · 曼哈顿",
    country: "美国", flag: "🇺🇸", locale: "en-US",
    desc: "点单、选杯型、结账，一天里最高频的英语。",
    goal: "点一杯饮品，选好杯型并结账",
    quest: [
      { id: "order", type: "talk", npc: 0, text: "在吧台向咖啡师 Emma 点单", doneToast: "点单成功 — 去吧台右侧取餐处找 Sam 取餐" },
      { id: "pickup", type: "talk", npc: 1, text: "到取餐处向 Sam 取餐并结账", doneToast: "拿到咖啡和小票 — 任务完成！" }
    ],
    npcs: [{
      id: "barista", name: "Emma", role: "咖啡师", face: "👩",
      voice: { rate: 1.0, pitch: 1.05 },
      palette: { skin: 0xf0c8a0, hair: 0x7c4a2d, shirt: 0x2f7d6d },
      script: [
        { npc: "Hi there! Welcome to Blue Bean. What can I get for you today?", zh: "你好！欢迎来蓝豆咖啡。今天想喝点什么？",
          expect: ["coffee", "latte", "tea", "americano", "cappuccino", "mocha", "espresso", "juice", "water", "hot chocolate"],
          sample: "Hi! Can I get a large latte, please?",
          sampleZh: "你好！请给我一杯大杯拿铁。",
          keywords: ["please", "can i get", "i'd like", "thanks"],
          alt: [
            { expect: ["recommend", "what's good", "what is good", "popular", "best seller", "what do you suggest", "suggestion"],
              tag: "ask-recommend",
              reply: "Good question! Our caramel latte is the best seller — it's really popular. What size would you like?",
              replyZh: "好问题！我们的焦糖拿铁是招牌，特别受欢迎。您要什么杯型？" }
          ] },
        { npc: "Great choice. What size would you like — small, medium, or large?", zh: "好选择！要什么杯型——小杯、中杯还是大杯？",
          expect: ["small", "medium", "large", "regular", "big", "size"],
          sample: "Large, please.",
          sampleZh: "要大杯，谢谢。",
          keywords: ["large", "please", "medium"] },
        { npc: "Got it. For here or to go?", zh: "好的。在这儿喝还是带走？",
          expect: ["here", "to go", "takeaway", "take away", "for here"],
          sample: "For here, please.",
          sampleZh: "在这儿喝（堂食），谢谢。",
          keywords: ["for here", "to go", "please"],
          alt: [
            { expect: ["how much", "price", "how many dollars", "cost"],
              tag: "ask-price",
              reply: "It's five fifty for any size. So — for here or to go?",
              replyZh: "任意杯型都是五块五。那么——在这儿喝还是带走？" }
          ] },
        { npc: "Perfect. That'll be five fifty. Anything else?", zh: "好的。一共五块五。还要别的吗？",
          expect: ["no", "that's all", "nothing", "thanks", "card", "cash", "muffin", "cookie"],
          sample: "No, that's all. Card, please.",
          sampleZh: "不用了，就这些。刷卡，谢谢。",
          keywords: ["that's all", "card", "thanks", "no"],
          alt: [
            { expect: ["wifi", "wi-fi", "internet"],
              tag: "ask-wifi",
              reply: "Yes, we have free Wi-Fi — the password is on your receipt. Anything else?",
              replyZh: "有的，免费 Wi-Fi，密码印在小票上。还要别的吗？" }
          ] }
      ]
    }, {
      id: "cashier", name: "Sam", role: "取餐员 · 收银", face: "🧑",
      voice: { rate: 1.02, pitch: 0.95 },
      palette: { skin: 0xd9a173, hair: 0x2a211c, shirt: 0x2f7d6d },
      script: [
        { npc: "Hi! Are you picking up an order?", zh: "你好！是来取餐的吗？",
          expect: ["yes", "pick up", "picking up", "order", "yeah", "i am"],
          sample: "Yes, I'm picking up an order — a large latte.",
          sampleZh: "是的，我来取餐——一杯大杯拿铁。",
          keywords: ["yes", "picking up", "large latte"],
          alt: [
            { expect: ["name", "who", "for"],
              tag: "give-name",
              reply: "Sure — whose order is it? ... Got it, one large latte, coming right up!",
              replyZh: "好的——请问是哪位的订单？……找到了，一杯大杯拿铁，马上好！" }
          ] },
        { npc: "Great — one large latte. Here you are. That's five fifty.", zh: "好的——一杯大杯拿铁，给您。一共五块五。",
          expect: ["thanks", "thank you", "card", "cash", "here", "how much"],
          sample: "Thanks! Can I pay by card?",
          sampleZh: "谢谢！可以刷卡吗？",
          keywords: ["thanks", "card", "pay"] },
        { npc: "Of course. Tap your card here... Perfect. Here's your receipt. Enjoy!", zh: "当然。把卡在这儿贴一下……好了。这是您的小票，请慢用！",
          expect: ["thanks", "thank you", "cheers", "great", "have a nice day", "you too"],
          sample: "Thank you, have a nice day!",
          sampleZh: "谢谢，祝你今天愉快！",
          keywords: ["thank you", "have a nice day"] }
      ]
    }]
  },
  {
    id: "street", theme: "street", icon: "🧭", diff: 1,
    name: "伦敦街头问路", en: "Lost in London", place: "伦敦 · 苏活区",
    country: "英国", flag: "🇬🇧", locale: "en-GB",
    desc: "向陌生人开口问路，听懂方向指引。",
    goal: "问到大英博物馆怎么走，并确认方向",
    npcs: [{
      id: "passerby", name: "Tom", role: "热心路人", face: "🧑",
      voice: { rate: 0.95, pitch: 0.92 },
      palette: { skin: 0xe8b98f, hair: 0x2b2b2b, shirt: 0x445a8c },
      script: [
        { npc: "You look a bit lost. Everything all right?", zh: "你看起来有点迷路。还好吗？",
          expect: ["lost", "looking for", "where", "excuse me", "sorry", "help", "museum"],
          sample: "Excuse me — I'm looking for the British Museum. Am I close?",
          sampleZh: "打扰一下，我在找大英博物馆，离这儿近吗？",
          keywords: ["excuse me", "i'm looking for", "sorry"] },
        { npc: "Right, the museum. It's about a ten-minute walk. Do you want the quickest way?", zh: "哦，博物馆。走路大概十分钟。要我给你说最近的走法吗？",
          expect: ["yes", "please", "quick", "sure", "how far", "walk"],
          sample: "Yes, please. Is it far on foot?",
          sampleZh: "好的，请告诉我。走路去远吗？",
          keywords: ["yes please", "how far", "on foot"] },
        { npc: "Not far. Go straight down this road, then turn left at the lights.", zh: "不远。沿这条路直走，然后在红绿灯左转。",
          expect: ["straight", "left", "right", "turn", "lights", "road", "got it"],
          sample: "Go straight, then left at the lights — got it. Thanks!",
          sampleZh: "直走，然后在红绿灯左转——明白了，谢谢！",
          keywords: ["straight", "turn left", "got it", "thanks"] },
        { npc: "That's it. You can't miss it — big white building on your right.", zh: "就是这样。你不会错过——右手边那栋白色大楼。",
          expect: ["thanks", "thank you", "cheers", "appreciate", "right"],
          sample: "Cheers, thanks for your help!",
          sampleZh: "多谢，谢谢你的帮忙！",
          keywords: ["cheers", "thanks", "appreciate"] }
      ]
    }]
  },
  {
    id: "shop", theme: "shop", icon: "🛒", diff: 1,
    name: "悉尼便利店", en: "Corner Shop", place: "悉尼 · 邦迪",
    country: "澳大利亚", flag: "🇦🇺", locale: "en-AU",
    desc: "找货、问价、刷卡结账，澳洲店员语速轻快。",
    goal: "买到水和小零食，并完成结账",
    npcs: [{
      id: "clerk", name: "Mia", role: "便利店店员", face: "👱‍♀️",
      voice: { rate: 1.02, pitch: 1.1 },
      palette: { skin: 0xf4cfa8, hair: 0xc98d3a, shirt: 0x9c3f4f },
      script: [
        { npc: "Hey! Found everything okay?", zh: "嗨！东西都找到了吗？",
          expect: ["yes", "no", "looking for", "do you have", "where", "sorry"],
          sample: "Not quite — do you have bottled water?",
          sampleZh: "还没找全——你们有瓶装水吗？",
          keywords: ["do you have", "looking for", "where"] },
        { npc: "Yeah, aisle three, next to the snacks. Anything else?", zh: "有，三号货道，零食旁边。还要别的吗？",
          expect: ["no", "yes", "also", "and", "thanks", "snacks", "gum"],
          sample: "Thanks! And a pack of gum, please.",
          sampleZh: "谢谢！再来一包口香糖，谢谢。",
          keywords: ["and", "also", "please", "thanks"] },
        { npc: "Sure. That's eight dollars fifty. Pay by card?", zh: "好。一共八块五。刷卡吗？",
          expect: ["card", "cash", "yes", "tap", "pay", "sure"],
          sample: "Card, thanks. Can I tap?",
          sampleZh: "刷卡，谢谢。可以闪付吗？",
          keywords: ["card", "tap", "thanks"] },
        { npc: "All good. Receipt's in the bag. Have a good one!", zh: "好了。小票在袋子里。祝你愉快！",
          expect: ["thanks", "thank you", "you too", "cheers", "good"],
          sample: "Thanks, you too!",
          sampleZh: "谢谢，也祝你愉快！",
          keywords: ["you too", "thanks", "cheers"] }
      ]
    }]
  },
  {
    id: "restaurant", theme: "restaurant", icon: "🍔", diff: 1,
    name: "汉堡快餐店", en: "Burger Bay", place: "洛杉矶 · 市中心",
    country: "美国", flag: "🇺🇸", locale: "en-US",
    desc: "套餐、加料、外带，快餐店高频流程。",
    goal: "点一份套餐并说明外带",
    npcs: [{
      id: "server", name: "Chris", role: "点餐员", face: "🧑‍🍳",
      voice: { rate: 1.05, pitch: 1.0 },
      palette: { skin: 0xc98a62, hair: 0x1f1f1f, shirt: 0xd9952f },
      script: [
        { npc: "Welcome to Burger Bay! What can I get started for you?", zh: "欢迎光临汉堡湾！想先来点什么？",
          expect: ["burger", "cheeseburger", "fries", "combo", "meal", "chicken", "menu"],
          sample: "I'll take a cheeseburger and fries, please.",
          sampleZh: "我要一个芝士汉堡和薯条，谢谢。",
          keywords: ["i'll take", "please", "and"] },
        { npc: "Would you like to make that a combo with a drink?", zh: "要不要升级成带饮料的套餐？",
          expect: ["yes", "please", "sure", "no", "coke", "water", "drink"],
          sample: "Yes, please — a Coke with that.",
          sampleZh: "好的，再加一杯可乐。",
          keywords: ["yes please", "with", "coke"] },
        { npc: "For here or to go?", zh: "堂食还是带走？",
          expect: ["here", "to go", "take away", "takeaway", "for here"],
          sample: "To go, please.",
          sampleZh: "打包带走，谢谢。",
          keywords: ["to go", "for here", "please"] },
        { npc: "That's twelve eighty. Your number is forty-seven. Anything else?", zh: "一共十二块八。你的号是四十七。还要别的吗？",
          expect: ["no", "that's all", "thanks", "nothing", "ketchup", "napkins"],
          sample: "No, that's all. Thanks!",
          sampleZh: "不用了，就这些。谢谢！",
          keywords: ["that's all", "thanks", "no"] }
      ]
    }]
  },

  /* ============================ Lv2 日常生活 ============================ */
  {
    id: "apartment", theme: "room", icon: "🏠", diff: 2,
    name: "看房租房", en: "Apartment Tour", place: "纽约 · 布鲁克林",
    country: "美国", flag: "🇺🇸", locale: "en-US",
    desc: "问租金、问配套、谈押金，成年人的必修课。",
    goal: "了解房租与设施，并谈下押金支付方式",
    npcs: [{
      id: "landlord", name: "Mr. Lewis", role: "房东", face: "🧔",
      voice: { rate: 0.9, pitch: 0.85 },
      palette: { skin: 0xd8a37c, hair: 0x4a4a4a, shirt: 0x6d5b8f },
      script: [
        { npc: "Evening. You're here about the studio, right? How many people would be living here?", zh: "晚上好。你是来看这套单间公寓的吧？几个人住？",
          expect: ["just me", "one", "two", "myself", "single", "couple", "alone"],
          sample: "Just me, for now.",
          sampleZh: "目前就我一个人住。",
          keywords: ["just me", "one", "myself"] },
        { npc: "Alright. Rent is two thousand a month, utilities included. How long are you planning to stay?", zh: "好。月租两千，含水电网。你打算住多久？",
          expect: ["year", "months", "month", "six", "twelve", "about", "long"],
          sample: "About a year, if everything works out.",
          sampleZh: "如果一切顺利，大概住一年。",
          keywords: ["about a year", "months", "if"] },
        { npc: "Fine. Any questions about the place?", zh: "行。关于房子，有什么想问的吗？",
          expect: ["yes", "laundry", "parking", "internet", "wifi", "noise", "neighbors", "how", "what"],
          sample: "Is there laundry in the building?",
          sampleZh: "楼里有洗衣房吗？",
          keywords: ["is there", "what about", "does"] },
        { npc: "Basement, coin-operated. So — are you taking it?", zh: "地下室，投币的。那么——你租不租？",
          expect: ["yes", "i'll take", "think", "deposit", "take", "maybe"],
          sample: "I'll take it. Can I pay the deposit on Friday?",
          sampleZh: "我租了。周五能交押金吗？",
          keywords: ["i'll take it", "deposit", "pay"] }
      ]
    }]
  },
  {
    id: "clinic", theme: "clinic", icon: "🩺", diff: 2,
    name: "社区诊所", en: "Walk-in Clinic", place: "西雅图 · 社区医院",
    country: "美国", flag: "🇺🇸", locale: "en-US",
    desc: "描述症状、回答病史、听懂医嘱。",
    goal: "准确描述症状并听懂用药说明",
    npcs: [{
      id: "doctor", name: "Dr. Green", role: "家庭医生", face: "👩‍⚕️",
      voice: { rate: 0.95, pitch: 1.08 },
      palette: { skin: 0xf2d3b3, hair: 0x3b2b28, shirt: 0xe8f2f6 },
      script: [
        { npc: "Good morning. What brings you in today?", zh: "早上好。今天哪里不舒服？",
          expect: ["sick", "fever", "cough", "headache", "pain", "hurt", "throat", "ill"],
          sample: "I've had a sore throat and a fever since Monday.",
          sampleZh: "我从周一开始就喉咙痛、发烧。",
          keywords: ["i've had", "since", "sore throat"] },
        { npc: "I see. Any other symptoms — cough, headache, trouble sleeping?", zh: "知道了。还有其他症状吗——咳嗽、头痛、睡不好？",
          expect: ["yes", "cough", "headache", "tired", "no", "sleep", "dry"],
          sample: "Yes, a dry cough at night, and I feel really tired.",
          sampleZh: "有，夜里干咳，而且觉得特别累。",
          keywords: ["yes", "and", "at night"] },
        { npc: "Let me check your temperature. Have you taken any medicine so far?", zh: "我量一下体温。到目前为止吃过药吗？",
          expect: ["yes", "no", "took", "ibuprofen", "tylenol", "medicine", "nothing"],
          sample: "Just ibuprofen yesterday, nothing else.",
          sampleZh: "昨天只吃了布洛芬，别的没吃。",
          keywords: ["just", "nothing else", "yesterday"] },
        { npc: "Okay. It's just a bad cold. Rest, drink water, and take this twice a day.", zh: "好。只是重感冒。多休息、多喝水，这个药一天吃两次。",
          expect: ["thanks", "thank you", "twice", "day", "okay", "understand", "got it"],
          sample: "Got it — twice a day. Thank you, doctor.",
          sampleZh: "明白了，一天两次。谢谢医生。",
          keywords: ["got it", "twice a day", "thank you"] }
      ]
    }]
  },
  {
    id: "hotel", theme: "hotel", icon: "🏨", diff: 2,
    name: "酒店入住", en: "Hotel Check-in", place: "伦敦 · 河畔酒店",
    country: "英国", flag: "🇬🇧", locale: "en-GB",
    desc: "确认预订、出示证件、问设施。",
    goal: "完成入住并问清早餐时间",
    npcs: [{
      id: "receptionist", name: "Sophia", role: "前台", face: "👩‍💼",
      voice: { rate: 0.98, pitch: 1.06 },
      palette: { skin: 0xe9c3a0, hair: 0x8a5a2b, shirt: 0x1f3a5f },
      script: [
        { npc: "Good evening, welcome to the Riverside. Do you have a reservation?", zh: "晚上好，欢迎来到河畔酒店。请问有预订吗？",
          expect: ["yes", "reservation", "booked", "no", "under", "name"],
          sample: "Yes, I booked a double room under the name Li.",
          sampleZh: "是的，我用李这个名字订了一间双人房。",
          keywords: ["yes", "i booked", "under the name"] },
        { npc: "Let me check… Yes, two nights, breakfast included. May I see your passport?", zh: "我查一下…是的，两晚，含早餐。可以看一下您的护照吗？",
          expect: ["yes", "here", "sure", "of course", "passport", "here you go"],
          sample: "Of course, here you go.",
          sampleZh: "当然，给您。",
          keywords: ["of course", "here you go", "sure"] },
        { npc: "Thank you. You're in room 512. Would you like a hand with your luggage?", zh: "谢谢。您住 512 房。需要帮您拿行李吗？",
          expect: ["yes", "no", "thanks", "please", "fine", "i'm good"],
          sample: "No, thanks — I'm fine.",
          sampleZh: "不用了，谢谢——我自己来就好。",
          keywords: ["no thanks", "i'm fine", "please"] },
        { npc: "The lift is just around the corner. Anything else before you head up?", zh: "电梯就在拐角。上楼前还有其他需要吗？",
          expect: ["no", "wifi", "breakfast", "time", "when", "where", "thanks"],
          sample: "What time is breakfast served?",
          sampleZh: "早餐几点供应？",
          keywords: ["what time", "breakfast", "wifi"] }
      ]
    }]
  },

  /* ============================ Lv3 社交闲聊 ============================ */
  {
    id: "party", theme: "party", icon: "🎉", diff: 3,
    name: "屋顶派对", en: "Rooftop Party", place: "纽约 · 布鲁克林",
    country: "美国", flag: "🇺🇸", locale: "en-US",
    desc: "和陌生人破冰、聊工作、约下次活动。",
    goal: "和陌生人聊起来，并约好一次周末活动",
    npcs: [{
      id: "host", name: "Leo", role: "派对主人", face: "🧑‍🎤",
      voice: { rate: 1.05, pitch: 0.95 },
      palette: { skin: 0xb97f56, hair: 0x161616, shirt: 0xd05a5a },
      script: [
        { npc: "Hey! You must be Anna's friend. How do you two know each other?", zh: "嘿！你一定是安娜的朋友。你们俩怎么认识的？",
          expect: ["we work", "met", "college", "school", "friends", "neighbor", "together"],
          sample: "We work together — she's on my team.",
          sampleZh: "我们是同事——她在我团队里。",
          keywords: ["we work", "together", "met"] },
        { npc: "Nice. So what do you do?", zh: "不错。那你是做什么的？",
          expect: ["i work", "i'm a", "engineer", "designer", "student", "teacher", "software"],
          sample: "I'm a software engineer, mostly building apps.",
          sampleZh: "我是软件工程师，主要做手机应用。",
          keywords: ["i'm a", "i work", "building"] },
        { npc: "That's cool. What do you do for fun when you're not coding?", zh: "挺酷。不写代码的时候你喜欢做什么？",
          expect: ["i like", "i love", "hiking", "music", "gaming", "travel", "cooking", "sports"],
          sample: "I love hiking and I'm trying to learn guitar.",
          sampleZh: "我喜欢徒步，也在学吉他。",
          keywords: ["i love", "i like", "trying to"] },
        { npc: "Same here! There's a trail group that meets on Sundays. Want me to add you?", zh: "我也是！有个徒步小组每周日集合。要不要拉你进来？",
          expect: ["yes", "sure", "sounds", "love", "definitely", "please"],
          sample: "That sounds great — definitely, thanks!",
          sampleZh: "听起来不错——一定去，谢谢！",
          keywords: ["sounds great", "definitely", "thanks"] }
      ]
    }]
  },
  {
    id: "pub", theme: "pub", icon: "🍺", diff: 3,
    name: "伦敦传统酒吧", en: "The Old Pub", place: "伦敦 · 苏活区",
    country: "英国", flag: "🇬🇧", locale: "en-GB",
    desc: "英式寒暄、聊天气、自嘲式幽默。",
    goal: "点一杯饮品，并聊满两句天气话题",
    npcs: [{
      id: "barman", name: "Oliver", role: "酒保", face: "🧑‍🍳",
      voice: { rate: 0.95, pitch: 0.95 },
      palette: { skin: 0xe3b894, hair: 0x6b4a2b, shirt: 0x2b2b3d },
      script: [
        { npc: "Evening. Bit grim out there, isn't it? What can I get you?", zh: "晚上好。外面天气不太好吧？想喝点什么？",
          expect: ["yes", "terrible", "awful", "rain", "cold", "pint", "beer", "lager", "ale", "cider", "wine"],
          sample: "It's awful, yeah. I'll have a pint of lager, please.",
          sampleZh: "是啊，真糟糕。来一品脱拉格啤酒。",
          keywords: ["i'll have", "pint", "please", "yeah"] },
        { npc: "Good man. Settling in nicely? You're not from round here, are you?", zh: "好。还适应吗？你不是本地人吧？",
          expect: ["no", "just moved", "new", "from", "visiting", "working", "afraid not"],
          sample: "Afraid not — I just moved here last month.",
          sampleZh: "恐怕不是——我上个月刚搬来。",
          keywords: ["just moved", "from", "afraid not", "actually"] },
        { npc: "Fair enough. And how are you finding it so far?", zh: "挺好。那目前为止你觉得这儿怎么样？",
          expect: ["good", "great", "lovely", "like", "expensive", "rainy", "getting used", "enjoying"],
          sample: "I'm enjoying it, honestly — though I'm still getting used to the rain.",
          sampleZh: "说实话挺喜欢的——只是还在适应这儿的雨。",
          keywords: ["enjoying", "getting used to", "though", "honestly"] },
        { npc: "Ha! You'll fit right in, then. Mind the step on your way out.", zh: "哈！那你会很适应的。走的时候当心台阶。",
          expect: ["thanks", "thank you", "cheers", "will do", "have a good", "night"],
          sample: "Cheers, mate. Have a good night!",
          sampleZh: "谢了，哥们。晚安！",
          keywords: ["cheers", "have a good", "will do"] }
      ]
    }]
  },
  {
    id: "beach", theme: "beach", icon: "🏄", diff: 3,
    name: "邦迪海滩", en: "Bondi Beach", place: "悉尼 · 邦迪",
    country: "澳大利亚", flag: "🇦🇺", locale: "en-AU",
    desc: "澳式缩略语、随性搭话、临时约饭。",
    goal: "和陌生人搭话，并约好一起吃饭",
    npcs: [{
      id: "surfer", name: "Jack", role: "冲浪爱好者", face: "🏄‍♂️",
      voice: { rate: 1.0, pitch: 0.9 },
      palette: { skin: 0xc98a62, hair: 0xd9b26a, shirt: 0x2a8fa8 },
      script: [
        { npc: "Hey mate! G'day. You surf, or just here for the view?", zh: "嘿伙计！你好啊。你是来冲浪的，还是来看风景的？",
          expect: ["surf", "learn", "view", "watch", "swim", "just here", "trying", "first time"],
          sample: "Just here for the view today, but I'd love to learn.",
          sampleZh: "今天只是来看看风景，不过我很想学。",
          keywords: ["just here", "learn", "first time", "i'd love"] },
        { npc: "Nah, you should give it a crack! The waves are magic today.", zh: "别啊，你该试试！今天的浪特别好。",
          expect: ["maybe", "okay", "sure", "but", "how", "hard", "scared", "next time", "help"],
          sample: "Maybe I will — is it hard to pick up?",
          sampleZh: "也许我会试试——难上手吗？",
          keywords: ["maybe", "is it", "hard", "how"] },
        { npc: "Too easy. Wanna grab a bite after? There's a ripper burger joint round the corner.", zh: "小意思。一会儿去吃点东西？拐角有家超棒的汉堡店。",
          expect: ["yes", "sure", "sounds", "love", "like", "no", "busy", "maybe", "hungry"],
          sample: "Sounds great, I'm starving.",
          sampleZh: "太好了，我快饿死了。",
          keywords: ["sounds", "great", "sure", "yeah"] },
        { npc: "Beauty. Catch ya at the shore in twenty?", zh: "太好了。二十分钟后海滩见？",
          expect: ["yes", "sure", "see", "deal", "twenty", "later", "fine"],
          sample: "Deal — see you in twenty.",
          sampleZh: "一言为定——二十分钟后见。",
          keywords: ["see you", "sure", "deal", "okay"] }
      ]
    }]
  },

  /* ============================ Lv4 职场沟通 ============================ */
  {
    id: "interview", theme: "office", icon: "💼", diff: 4,
    name: "英文面试", en: "Job Interview", place: "纽约 · 曼哈顿",
    country: "美国", flag: "🇺🇸", locale: "en-US",
    desc: "自我介绍、动机、优缺点与反问。",
    goal: "完成一次结构完整的英文面试",
    npcs: [{
      id: "hr", name: "Mr. Carter", role: "招聘经理", face: "🧑‍💼",
      voice: { rate: 0.95, pitch: 0.88 },
      palette: { skin: 0xe0b48c, hair: 0x2c2c2c, shirt: 0x1e2a44 },
      script: [
        { npc: "Thanks for coming in. To start, could you tell me a little about yourself?", zh: "感谢你来面试。首先，能简单介绍一下你自己吗？",
          expect: ["name", "i'm", "i am", "my name", "work", "study", "graduate", "i've", "i have"],
          sample: "Sure. My name is Li, I'm from Shanghai, and I've been working as a software engineer for three years.",
          sampleZh: "好的。我叫李，来自上海，做软件工程师三年了。",
          keywords: ["my name is", "i'm from", "i've been"] },
        { npc: "Interesting. Why do you want to work here?", zh: "有意思。你为什么想在这里工作？",
          expect: ["because", "company", "grow", "learn", "team", "interested", "opportunity", "chance"],
          sample: "Because your team does really interesting work, and I'd love to grow here.",
          sampleZh: "因为你们团队做的项目很有意思，我也很想在这里成长。",
          keywords: ["because", "i'd love", "opportunity", "grow"] },
        { npc: "Good. What's your biggest strength, and what are you working on?", zh: "很好。你最大的优点是什么？在哪方面还在改进？",
          expect: ["strength", "good at", "fast learner", "team", "problem", "working on", "improve"],
          sample: "I'm a fast learner, and I'm working on speaking up more in meetings.",
          sampleZh: "我学东西很快，也在努力在会议上多发言。",
          keywords: ["fast learner", "working on", "good at"] },
        { npc: "Well said. Do you have any questions for me?", zh: "说得好。你有什么想问我的吗？",
          expect: ["yes", "what", "how", "when", "team", "start", "day", "training", "could you"],
          sample: "Yes — what does a typical day look like on your team?",
          sampleZh: "有的——你们团队平时一天的工作是怎样的？",
          keywords: ["what does", "could you", "how"] }
      ]
    }]
  },
  {
    id: "meeting", theme: "office", icon: "🚀", diff: 4,
    name: "产品评审会", en: "Product Sync", place: "旧金山 · 硅谷",
    country: "美国", flag: "🇺🇸", locale: "en-US",
    desc: "同步进度、提出异议、认领任务。",
    goal: "汇报进度，并就优先级给出你的判断",
    npcs: [{
      id: "pm", name: "Priya", role: "产品经理", face: "👩‍💻",
      voice: { rate: 1.05, pitch: 1.0 },
      palette: { skin: 0xa9714b, hair: 0x1d1d1d, shirt: 0x6c4ba8 },
      script: [
        { npc: "Hey! Quick sync before standup — how's the feature going?", zh: "嗨！站会前快速同步一下——那个功能做得怎么样了？",
          expect: ["good", "done", "almost", "working", "fixing", "issue", "bug", "on track", "struggling"],
          sample: "Almost done. I'm fixing one bug, should be ready by noon.",
          sampleZh: "快好了。我在修一个 bug，中午前应该能搞定。",
          keywords: ["almost done", "should be", "by noon"] },
        { npc: "Nice. I had a thought — what if we let users invite friends?", zh: "不错。我有个想法——如果我们让用户邀请好友怎么样？",
          expect: ["good", "idea", "like", "but", "maybe", "could", "hard", "time", "test", "agree"],
          sample: "I like it, but it might be hard to test before launch.",
          sampleZh: "我觉得不错，但上线前可能不太好测试。",
          keywords: ["i like", "but", "might", "could"] },
        { npc: "Fair. How would you prioritize it — invite first, or fix the bug first?", zh: "有道理。你会怎么排优先级——先做邀请，还是先修 bug？",
          expect: ["bug", "invite", "first", "priority", "launch", "users", "important", "later"],
          sample: "The bug first — it's blocking users right now.",
          sampleZh: "先修 bug——它现在正卡着用户。",
          keywords: ["first", "because", "blocking", "priority"] },
        { npc: "Agreed. Can you own it and give me an update by end of day?", zh: "同意。你能负责这块，今天结束前给我更新吗？",
          expect: ["yes", "sure", "will", "on it", "need help", "update"],
          sample: "Yes, I'm on it. I'll update you by five.",
          sampleZh: "好的，我马上处理。五点前向您汇报。",
          keywords: ["on it", "i'll", "sure", "update"] }
      ]
    }]
  },
  {
    id: "airport", theme: "airport", icon: "✈️", diff: 4,
    name: "机场改签", en: "Flight Rebooking", place: "伦敦 · 希思罗",
    country: "英国", flag: "🇬🇧", locale: "en-GB",
    desc: "航班取消、改签、行李转运的沟通。",
    goal: "把取消的航班改到合适的班次",
    npcs: [{
      id: "agent", name: "Rachel", role: "地勤", face: "👩‍✈️",
      voice: { rate: 1.0, pitch: 1.02 },
      palette: { skin: 0xf0cfad, hair: 0x5a3825, shirt: 0x1c3d6b },
      script: [
        { npc: "Good afternoon. How can I help you today?", zh: "下午好。今天有什么能帮您的？",
          expect: ["flight", "delayed", "missed", "change", "rebook", "connection", "cancelled"],
          sample: "Hi — my flight to Edinburgh was cancelled. Can I rebook?",
          sampleZh: "你好——我飞爱丁堡的航班取消了，能改签吗？",
          keywords: ["my flight", "was cancelled", "can i"] },
        { npc: "I'm sorry to hear that. Could I have your booking reference?", zh: "很抱歉。能给我您的订票编号吗？",
          expect: ["yes", "here", "reference", "booking", "phone", "let me"],
          sample: "Yes, it's on my phone — here you go.",
          sampleZh: "有的，在我手机上——给您看。",
          keywords: ["here you go", "it's on", "let me"] },
        { npc: "Thank you. I can put you on the six p.m. flight. Would that work?", zh: "谢谢。我可以帮您改到晚上六点的航班。可以吗？",
          expect: ["yes", "that works", "perfect", "no", "earlier", "later", "too late"],
          sample: "That works, thank you. Will my bag be transferred?",
          sampleZh: "可以，谢谢。我的行李会转运过去吗？",
          keywords: ["that works", "thank you", "will my"] },
        { npc: "Yes, your luggage will follow you. Here's your boarding pass — gate twelve.", zh: "会的，您的行李会随您转运。这是登机牌——12 号登机口。",
          expect: ["thanks", "thank you", "gate", "twelve", "okay", "appreciate"],
          sample: "Great, thanks for your help!",
          sampleZh: "太好了，谢谢你的帮助！",
          keywords: ["thanks", "appreciate", "great"] }
      ]
    }]
  },

  /* ============================ Lv5 高阶表达 ============================ */
  {
    id: "debate", theme: "stage", icon: "🎙️", diff: 5,
    name: "辩论社之夜", en: "Debate Society", place: "牛津 · 辩论厅",
    country: "英国", flag: "🇬🇧", locale: "en-GB",
    desc: "立论、反驳、论证、总结，高阶表达训练。",
    goal: "就「科技让我们更疏离吗」完整立论并总结",
    npcs: [{
      id: "prof", name: "Prof. Hughes", role: "辩论社导师", face: "🧓",
      voice: { rate: 0.92, pitch: 0.82 },
      palette: { skin: 0xe6c1a2, hair: 0xbdbdbd, shirt: 0x3a2f2f },
      script: [
        { npc: "Welcome to the society. Tonight's motion: technology has made us less social. Where do you stand?", zh: "欢迎来到辩论社。今晚的议题：科技让我们更疏离了吗？你的立场是？",
          expect: ["agree", "disagree", "i think", "i believe", "against", "for", "argue"],
          sample: "I'd argue against it — technology connects people across distances.",
          sampleZh: "我持反对意见——科技让相隔遥远的人也能保持联系。",
          keywords: ["i'd argue", "i believe", "against"] },
        { npc: "An interesting stance. But surely screen time replaces real conversation?", zh: "有意思的立场。但屏幕时间难道不是在替代真实交谈吗？",
          expect: ["but", "although", "while", "yes", "no", "real", "difference", "quality"],
          sample: "While that's true, I'd say it replaces quantity, not quality.",
          sampleZh: "话虽如此，我认为它替代的是数量，而不是质量。",
          keywords: ["while", "although", "i'd say"] },
        { npc: "Convince me. What evidence would you offer?", zh: "说服我。你能拿出什么证据？",
          expect: ["study", "data", "research", "example", "for instance", "statistics"],
          sample: "For instance, video calls let families stay close across continents.",
          sampleZh: "比如，视频通话让跨越大洲的家人依然亲密。",
          keywords: ["for instance", "for example", "research"] },
        { npc: "A fair point. Sum up your position in one sentence.", zh: "说得有道理。用一句话总结你的立场。",
          expect: ["in short", "overall", "i believe", "conclusion", "therefore"],
          sample: "In short, technology doesn't make us less social — it reshapes how we connect.",
          sampleZh: "总之，科技并没有让我们更不社交——它重塑了我们连接彼此的方式。",
          keywords: ["in short", "overall", "therefore"] }
      ]
    }]
  }
];

/* -------- 成长等级 -------- */
const LEVELS = [
  { lv: 1, xp: 0,     title: "初来乍到 Newcomer" },
  { lv: 2, xp: 150,   title: "问路的人 Tourist" },
  { lv: 3, xp: 400,   title: "能聊两句 Chatty" },
  { lv: 4, xp: 800,   title: "本地熟人 Local Friend" },
  { lv: 5, xp: 1400,  title: "口若悬河 Fluent Talker" },
  { lv: 6, xp: 2200,  title: "社交达人 Socialite" },
  { lv: 7, xp: 3200,  title: "语言大师 Wordsmith" },
  { lv: 8, xp: 4600,  title: "母语气场 Native Aura" }
];

/* -------- 场景索引 -------- */
const SCENE_INDEX = new Map(SCENES.map(s => [s.id, s]));
const DIFF_MAP = new Map(DIFFICULTIES.map(d => [d.n, d]));

/* 氛围角色挂载：追加到各场景 npcs 尾部（主线 quest 的 npc 索引不受影响） */
for (const sc of SCENES) {
  const extra = BYSTANDERS[sc.id];
  if (extra && Array.isArray(sc.npcs)) sc.npcs.push(...extra);
}
