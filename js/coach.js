/* =====================================================================
 * EnglishVerse · 教练层
 * 输入一句玩家口语（识别文本），输出：得分 / 意图命中 / 语法纠错 / 地道升级
 * 纯规则实现，离线可用；规则表可直接扩充。
 * ===================================================================== */

const Coach = (() => {

  /* ---------------- 文本归一化 ---------------- */
  const CONTRACT = {
    "i'm": "i am", "you're": "you are", "we're": "we are", "they're": "they are",
    "he's": "he is", "she's": "she is", "it's": "it is", "that's": "that is",
    "don't": "do not", "doesn't": "does not", "didn't": "did not", "can't": "cannot",
    "won't": "will not", "isn't": "is not", "aren't": "are not", "wasn't": "was not",
    "i'd": "i would", "i'll": "i will", "i've": "i have", "let's": "let us",
    "there's": "there is", "what's": "what is", "how's": "how is"
  };

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/[^a-z0-9'\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function expand(s) {
    return norm(s).split(" ").map(w => CONTRACT[w] || w).join(" ");
  }

  const words = s => expand(s).split(" ").filter(Boolean);

  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /** 短语命中（按词边界，避免 no 命中 not） */
  function hasPhrase(text, phrase) {
    const p = norm(phrase);
    if (!p) return false;
    const t = " " + norm(text) + " ";
    if (p.includes(" ")) return t.includes(" " + p + " ");
    return new RegExp("(^|\\s)" + escapeRe(p) + "(\\s|$)").test(t);
  }

  /** Dice 相似度：比 Jaccard 对短句更宽容 */
  function similarity(a, b) {
    const A = new Set(words(a));
    const B = new Set(words(b));
    if (!A.size || !B.size) return 0;
    let hit = 0;
    A.forEach(w => { if (B.has(w)) hit++; });
    return (2 * hit) / (A.size + B.size);
  }

  /* ---------------- 中式英语纠错规则 ---------------- */
  const GRAMMAR_RULES = [
    {
      re: /\bi\s+very\s+like\b/i,
      to: "I really like",
      note: "very 不能直接修饰动词，用 really / very much。"
    },
    {
      re: /\bi\s+very\s+([a-z]+)\b/i,
      to: "I'm very $1",
      note: "形容词前要有 be 动词：I'm very tired。",
      guard: m => !/^(like|love|want|need|think|hope)$/i.test(m[1])
    },
    {
      re: /\bi\s+am\s+agree\b/i,
      to: "I agree",
      note: "agree 本身是动词，不加 am。"
    },
    {
      re: /\bi\s+have\s+(\d+|twenty|thirty|forty|fifty)\s*years?\s*old\b/i,
      to: "I'm $1 years old",
      note: "说年龄用 be 动词，不用 have。"
    },
    {
      re: /\bgo\s+to\s+home\b/i,
      to: "go home",
      note: "home 前面不加 to。"
    },
    {
      re: /\bhow\s+to\s+say\b/i,
      to: "how do you say",
      note: "提问要用完整疑问句。"
    },
    {
      re: /\b(he|she|it)\s+(go|come|like|want|need|work|live|have)\b/i,
      to: "$1 $2s",
      note: "第三人称单数，动词要加 s。",
      guard: (m, raw) => !/\b(did|does|will|can|would|should|could|to)\s+\1\s+/.test(raw)
    },
    {
      re: /\bi\s+am\s+interesting\b/i,
      to: "I'm interested",
      note: "人用 -ed：I'm interested；物才用 -ing。"
    },
    {
      re: /\bdiscuss\s+about\b/i,
      to: "discuss",
      note: "discuss 后面直接接宾语，不加 about。"
    },
    {
      re: /\bcan\s+you\s+give\s+me\s+a\s+help\b/i,
      to: "can you give me a hand",
      note: "help 不可数；口语里更常说 give me a hand。"
    },
    {
      re: /\bi\s+not\s+([a-z]+)\b/i,
      to: "I don't $1",
      note: "否定要借用助动词 do。"
    },
    {
      re: /\bwant\s+(go|come|eat|see|buy|do|say|take|make|be|learn|try)\b/i,
      to: "want to $1",
      note: "want 后面接动词要加 to：want to go。"
    },
    {
      re: /\bmore\s+better\b/i,
      to: "better",
      note: "better 已经是比较级，不用 more。"
    },
    {
      re: /\byesterday\s+i\s+(go|eat|see|take|make|come)\b/i,
      to: "yesterday I went/ate/saw...",
      note: "说昨天的事要用过去式。"
    },
    {
      re: /\bexpect\s+for\b/i,
      to: "expect",
      note: "expect 后不加 for。"
    }
  ];

  function grammarFixes(raw) {
    const out = [];
    const text = norm(raw);
    for (const r of GRAMMAR_RULES) {
      const m = text.match(r.re);
      if (!m) continue;
      if (r.guard && !r.guard(m, text)) continue;
      const fixed = text.replace(r.re, r.to);
      out.push({ from: text.slice(m.index, m.index + m[0].length), to: r.to.replace(/\$(\d)/g, (_, i) => m[+i] || ""), note: r.note });
      if (out.length >= 3) break;
    }
    return out;
  }

  /* ---------------- 逐词反馈 ---------------- */
  /**
   * 把玩家原句拆成词块并标注：key=命中关键词 / fix=被语法纠正 / ok=普通
   */
  function wordFeedback(text, step) {
    const rawTokens = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!rawTokens.length) return [];
    const expect = (step.expect || []).concat(step.keywords || []);
    const expectWords = new Set();
    expect.forEach(e => norm(e).split(" ").forEach(w => { if (w) expectWords.add(w); }));
    const fixes = grammarFixes(text).map(f => norm(f.from));
    return rawTokens.map(raw => {
      const w = norm(raw);
      let tag = "ok";
      if (w && fixes.some(f => f.split(" ").includes(w))) tag = "fix";
      else if (w && (expectWords.has(w) || expect.some(e => hasPhrase(raw, e)))) tag = "key";
      return { w: raw, tag };
    });
  }

  /**
   * 跟读相似度评估（shadowing）
   */
  function shadowScore(text, sample) {
    const p = norm(text);
    const sim = similarity(text, sample);
    const len = p ? p.split(" ").length : 0;
    let pct = Math.round(sim * 100);
    if (len >= 3) pct = Math.min(100, pct + 3);
    if (!len) pct = 0;
    let label, tip;
    if (pct >= 85) { label = "几乎一模一样"; tip = "语音、节奏都跟上了，保持这个感觉。"; }
    else if (pct >= 65) { label = "跟得不错"; tip = "主要词都跟上了，再注意连读和重音。"; }
    else if (pct >= 40) { label = "跟上了大意"; tip = "漏了几个词，慢速再听一遍，跟着节奏分块说。"; }
    else { label = "还没跟上"; tip = "先把整句多听两遍，再按下麦克风跟读。"; }
    return { pct: Math.max(0, Math.min(100, pct)), label, tip, sim };
  }

  /* ---------------- 评分 ---------------- */
  const BANDS = {
    native: { min: 85, label: "Native-like", cn: "地道！这句母语者也会这么说。" },
    great: { min: 70, label: "Great", cn: "很好，意思清楚、语气自然。" },
    ok: { min: 55, label: "Clear", cn: "能听懂，再补一点细节就更好。" },
    weak: { min: 35, label: "Almost", cn: "方向对了，但还不够完整。" },
    fail: { min: 0, label: "Not yet", cn: "这次没接住，我们再来一遍。" }
  };

  function bandOf(score) {
    if (score >= 85) return "native";
    if (score >= 70) return "great";
    if (score >= 55) return "ok";
    if (score >= 35) return "weak";
    return "fail";
  }

  const PRAISE = [
    "Nice one — 说得很自然。",
    "That sounded great! 保持这个状态。",
    "Perfect — 完全听得懂。",
    "Smooth! 你越来越像本地人了。",
    "Good flow — 停顿和语气都对。"
  ];
  const PUSH = [
    "差一点，再说一遍就顺了。",
    "意思够了，把整句说完整试试。",
    "别急，先慢慢把关键词说出来。",
    "再来一次，这次加上 please 会更礼貌。",
    "把短句连成一句，会更像真人对话。"
  ];

  /**
   * 评估一句玩家口语
   * @param {string} text 识别出的英文
   * @param {object} step data.js 中的一轮脚本 { npc, zh, expect, sample, keywords }
   */
  function evaluate(text, step) {
    const player = norm(text);
    const playerWords = words(text);
    const expect = step.expect || [];
    const keywords = step.keywords || [];
    const sample = step.sample || "";

    const hits = expect.filter(e => hasPhrase(text, e));
    const kwHits = keywords.filter(k => hasPhrase(text, k));
    const sim = similarity(text, sample);
    const len = playerWords.length;

    let score = 0;
    // 1) 意图覆盖（最重要，60 分）
    if (hits.length) score += 45 + Math.min(15, (hits.length - 1) * 5);
    // 2) 礼貌 / 地道表达（22 分）
    score += Math.min(22, kwHits.length * 8);
    // 3) 与范例相似度（18 分）
    score += Math.round(sim * 18);
    // 4) 完整度（10 分）
    if (len >= 3) score += 4;
    if (len >= 6) score += 3;
    if (len >= 10) score += 3;
    // 5) 过短惩罚
    if (len === 0) score = 0;
    else if (len === 1) score = Math.min(score, 30);

    const fixes = grammarFixes(text);
    score -= fixes.length * 5;

    score = Math.max(0, Math.min(100, Math.round(score)));
    const band = bandOf(score);
    const info = BANDS[band];

    /* 结构性提示 */
    const tips = [];
    if (!hits.length && len > 0) {
      tips.push("这轮没接住对方的意思——先抓住问题里的关键词再回答。");
    }
    if (len > 0 && !/please|thanks|thank you|could|would|may i|cheers|sorry/i.test(player)) {
      tips.push("加一个 please / thank you，语气立刻变礼貌。");
    }
    if (len >= 14) {
      tips.push("句子有点长，真人对话通常拆成两句说。");
    }
    if (sim === 0 && hits.length) {
      tips.push("意思对了，但表达方式和地道说法差得远，看看下面的范例。");
    }

    return {
      score,
      band,
      level: info.label,
      verdict: info.cn,
      hits,
      kwHits,
      fixes,
      tokens: wordFeedback(text, step),
      tips: tips.slice(0, 3),
      better: sample,
      praise: score >= 70 ? PRAISE[Math.floor(Math.random() * PRAISE.length)] : PUSH[Math.floor(Math.random() * PUSH.length)],
      passed: score >= 55,
      intent: expect.slice(0, 4)
    };
  }

  /** 提示：把范例变成首字母遮罩 */
  function hint(step) {
    const s = (step.sample || "").trim();
    if (!s) return "";
    return s.split(" ").map(w => {
      const core = w.replace(/[^A-Za-z']/g, "");
      if (core.length <= 1) return w;
      return core[0] + "_".repeat(Math.min(6, core.length - 1)) + w.slice(core.length);
    }).join(" ");
  }

  return { evaluate, hint, wordFeedback, shadowScore, hasPhrase, similarity, norm };
})();
