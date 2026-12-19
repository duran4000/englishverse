/* =====================================================================
 * EnglishVerse · 英文句子解构引擎
 * 方法论来自《12句英文解构法》的核心三步：
 *   ① 找主语 S ② 找动词 V ③ 剥掉修饰成分，剩下的就是句型
 * 本引擎做四件事：
 *   analyze()   把一句英文拆成「主句 + 从句」与「主语/动词/宾语/补语/介词短语」
 *   match()     判定落在 12 句型中的哪一个
 *   transform() 把一句话换成别的句型（句型替换训练的机器底盘）
 *   score()     检查玩家的造句 / 替换答案是否成立
 * 全部规则实作，离线可用。
 * ===================================================================== */

const PatternEngine = (() => {

  /* ================= 词表 ================= */
  const AUX_BE = new Set(["am", "is", "are", "was", "were", "be", "been", "being"]);
  const AUX_HAVE = new Set(["have", "has", "had"]);
  const AUX_DO = new Set(["do", "does", "did"]);
  const MODAL = new Set(["can", "could", "will", "would", "shall", "should", "may", "might", "must"]);

  /* 连系动词（后接主语补语） */
  const LINK_VERBS = new Set([
    "be", "become", "look", "feel", "seem", "appear", "sound", "taste", "smell",
    "get", "turn", "keep", "stay", "remain", "stand", "sit", "grow", "go", "come",
    "fall", "act", "continue", "die", "hold", "prove", "make", "wear", "run", "seem"
  ]);

  /* 常见及物动词（可被动） */
  const TRANSITIVE = new Set([
    "need", "want", "like", "love", "hate", "buy", "order", "find", "know", "take",
    "bring", "see", "have", "make", "send", "show", "tell", "teach", "lend", "pass",
    "offer", "give", "get", "pay", "write", "read", "cook", "clean", "wash", "repair",
    "book", "reserve", "prepare", "sign", "fill", "carry", "use", "build", "choose",
    "pick", "wear", "leave", "arrive", "check", "call", "answer", "open", "close",
    "fix", "install", "deliver", "return", "accept", "reject", "expect", "prefer",
    "recommend", "suggest", "explain", "describe", "discuss", "plan", "finish", "start",
    "miss", "forget", "remember", "avoid", "enjoy", "complete", "invite", "join"
  ]);

  /* 双宾语动词 */
  const DOUBLE_OBJ = new Set([
    "give", "send", "offer", "bring", "get", "tell", "show", "lend", "pass",
    "buy", "hand", "teach", "write", "read", "cook", "make", "sell"
  ]);

  /* 宾语补语动词（后接 OC） */
  const OC_VERBS = new Set([
    "make", "let", "have", "get", "call", "name", "keep", "find", "leave", "see",
    "want", "ask", "tell", "help", "allow", "expect", "consider", "declare"
  ]);

  /* 不规则动词：base / past / participle / ing */
  const IRREGULAR = {
    be: ["was", "been", "being"],
    have: ["had", "had", "having"],
    do: ["did", "done", "doing"],
    go: ["went", "gone", "going"],
    come: ["came", "come", "coming"],
    get: ["got", "gotten", "getting"],
    give: ["gave", "given", "giving"],
    take: ["took", "taken", "taking"],
    say: ["said", "said", "saying"],
    see: ["saw", "seen", "seeing"],
    make: ["made", "made", "making"],
    know: ["knew", "known", "knowing"],
    think: ["thought", "thought", "thinking"],
    pay: ["paid", "paid", "paying"],
    buy: ["bought", "bought", "buying"],
    bring: ["brought", "brought", "bringing"],
    find: ["found", "found", "finding"],
    sell: ["sold", "sold", "selling"],
    tell: ["told", "told", "telling"],
    write: ["wrote", "written", "writing"],
    read: ["read", "read", "reading"],
    send: ["sent", "sent", "sending"],
    leave: ["left", "left", "leaving"],
    meet: ["met", "met", "meeting"],
    keep: ["kept", "kept", "keeping"],
    let: ["let", "let", "letting"],
    hear: ["heard", "heard", "hearing"],
    feel: ["felt", "felt", "feeling"],
    win: ["won", "won", "winning"],
    eat: ["ate", "eaten", "eating"],
    drink: ["drank", "drunk", "drinking"],
    speak: ["spoke", "spoken", "speaking"],
    break: ["broke", "broken", "breaking"],
    choose: ["chose", "chosen", "choosing"],
    teach: ["taught", "taught", "teaching"],
    catch: ["caught", "caught", "catching"],
    sit: ["sat", "sat", "sitting"],
    run: ["ran", "run", "running"],
    swim: ["swam", "swum", "swimming"],
    begin: ["began", "begun", "beginning"]
  };

  const PAST_PART = new Set();
  const BASE_FORMS = new Set(["am", "is", "are", "were", "has", "does"]);
  Object.keys(IRREGULAR).forEach(k => {
    PAST_PART.add(IRREGULAR[k][1]);
    BASE_FORMS.add(k);
    BASE_FORMS.add(IRREGULAR[k][0]);
    BASE_FORMS.add(IRREGULAR[k][2]);
  });

  const VERBS = new Set([
    "accept", "add", "agree", "allow", "answer", "arrive", "ask", "avoid",
    "believe", "belong", "break", "bring", "build", "buy", "call", "cancel", "carry",
    "catch", "change", "check", "choose", "clean", "clear", "close", "come", "cook",
    "copy", "count", "cover", "cross", "cry", "cut", "decide", "describe", "die",
    "discover", "discuss", "drink", "drive", "drop", "eat", "enjoy", "enter", "expect",
    "explain", "feel", "fill", "find", "finish", "fix", "fly", "follow", "forget",
    "forgive", "give", "go", "greet", "grow", "guess", "happen", "hate",
    "have", "hear", "help", "hold", "hope", "hurry", "install", "invite", "join",
    "jump", "keep", "kick", "know", "laugh", "learn", "leave", "lend", "let", "like",
    "listen", "live", "look", "love", "make", "manage", "mean", "meet", "mention",
    "mind", "miss", "move", "name", "need", "offer", "open", "order", "own",
    "seem", "appear", "become", "remain", "sound", "taste", "smell", "belong",
    "paint", "pass", "pay", "pick", "plan", "play", "prepare", "promise", "pull",
    "push", "put", "read", "realize", "receive", "remember", "remind", "repair",
    "repeat", "reply", "report", "rest", "return", "ride", "ring", "rise", "run",
    "say", "search", "see", "sell", "send", "serve", "set", "shake", "share",
    "show", "sing", "sit", "sleep", "smile", "solve", "speak", "spend", "stand",
    "start", "stay", "stop", "study", "suggest", "take", "talk", "teach", "tell",
    "thank", "think", "throw", "touch", "train", "travel", "try", "turn", "understand",
    "use", "wait", "walk", "want", "warn", "wash", "watch", "wear", "welcome",
    "win", "wish", "wonder", "work", "worry", "write"
  ]);

  const PREPS = new Set([
    "about", "above", "across", "after", "against", "along", "around", "at",
    "before", "behind", "below", "beside", "between", "by", "down", "during",
    "for", "from", "in", "into", "like", "near", "of", "off", "on", "onto", "out",
    "over", "past", "since", "through", "to", "toward", "under", "until", "up",
    "upon", "with", "without", "within", "via"
  ]);

  const DETS = new Set([
    "the", "a", "an", "this", "that", "these", "those", "my", "your", "his",
    "her", "its", "our", "their", "some", "any", "no", "each", "every", "both",
    "another", "much", "many", "few", "several", "all", "one", "two", "three"
  ]);

  const PRONOUNS = new Set([
    "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us",
    "them", "who", "whom", "whose", "which", "what", "myself", "yourself"
  ]);

  const CONJ_COORD = new Set(["and", "but", "or", "so", "yet", "nor"]);
  const CONJ_SUB = new Set(["because", "if", "when", "while", "although", "though", "since", "until", "unless", "whereas"]);
  const REL_WORDS = new Set(["who", "whom", "whose", "which", "that"]);

  const ADVERBS = new Set(["very", "really", "quite", "so", "too", "just", "also", "always", "never", "often", "usually", "still", "already", "only", "even", "now", "then", "here", "there", "today", "tonight", "yesterday", "tomorrow", "ago", "later", "again", "ever", "back", "forward", "up", "down", "out", "off", "away", "fast", "quickly", "slowly", "late", "early", "well", "hard", "together", "alone", "alright", "please"]);

  const NEG = new Set(["not", "never", "no"]);

  /* 常见形容词（判断宾语补语） */
  const ADJ_WORDS = new Set([
    "happy", "sad", "angry", "ready", "clean", "clear", "short", "safe", "easy", "hard",
    "sure", "late", "early", "better", "worse", "nice", "quiet", "calm", "ready", "open",
    "closed", "busy", "free", "warm", "cold", "hot", "bright", "dark", "full", "empty",
    "comfortable", "cheap", "expensive", "possible", "impossible", "interesting", "boring",
    "nervous", "confident", "tired", "hungry", "thirsty", "sick", "fine", "great", "good", "bad"
  ]);

  const PATTERN_BY_ID = new Map((window.PATTERNS || []).map(p => [p.id, p]));

  /* ================= 基础工具 ================= */
  const CONTRACT = {
    "i'm": "i am", "you're": "you are", "we're": "we are", "they're": "they are",
    "he's": "he is", "she's": "she is", "it's": "it is", "that's": "that is",
    "don't": "do not", "doesn't": "do not", "didn't": "did not", "can't": "cannot",
    "won't": "will not", "isn't": "is not", "aren't": "are not", "wasn't": "was not",
    "weren't": "were not", "hasn't": "has not", "haven't": "have not", "hadn't": "had not",
    "couldn't": "could not", "shouldn't": "should not", "wouldn't": "would not",
    "mustn't": "must not", "let's": "let us",
    "there's": "there is", "what's": "what is", "how's": "how is",
    "i'd": "i would", "i'll": "i will", "i've": "i have",
    "you'd": "you would", "you'll": "you will", "you've": "you have",
    "we'd": "we would", "we'll": "we will", "we've": "we have",
    "they'd": "they would", "they'll": "they will", "they've": "they have",
    "he'd": "he would", "she'd": "she would", "he'll": "he will", "she'll": "she will"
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

  /**
   * 分词：把缩写拆成独立词（don't → do / not），同时保留原始显示文本
   * 同一缩写产生的多个词共享 grp，用于还原显示。
   */
  function tokenize(text) {
    const raw = String(text || "").split(/\s+/).filter(Boolean);
    const out = [];
    raw.forEach((w, gi) => {
      const plain = w.toLowerCase().replace(/[^a-z']/g, "");
      const key = plain;
      if (plain && CONTRACT[key]) {
        CONTRACT[key].split(" ").forEach((p, j) => {
          out.push({ raw: w, plain: p, grp: gi, show: j === 0, disp: j === 0 ? w : p });
        });
        return;
      }
      out.push({ raw: w, plain, grp: gi, show: true, disp: w });
    });
    return out;
  }

  /** 把逻辑词区间还原为展示文本（缩写按逻辑词拆开展示） */
  function textOf(toks, from, to) {
    if (from >= to) return "";
    const seen = new Set();
    const parts = [];
    for (let i = from; i < to && i < toks.length; i++) {
      const t = toks[i];
      if (seen.has(t.grp)) continue;
      seen.add(t.grp);
      parts.push(t.disp != null ? t.disp : t.raw);
    }
    return parts.join(" ").trim();
  }

  function isVerbLike(tok) {
    const w = tok.plain;
    if (!w) return false;
    if (AUX_BE.has(w) || AUX_HAVE.has(w) || AUX_DO.has(w) || MODAL.has(w)) return true;
    if (VERBS.has(w) || BASE_FORMS.has(w)) return true;
    if (LINK_VERBS.has(w) || TRANSITIVE.has(w) || DOUBLE_OBJ.has(w) || OC_VERBS.has(w)) return true;
    if (w.endsWith("s") && w.length > 2 && (VERBS.has(w.slice(0, -1)) || LINK_VERBS.has(w.slice(0, -1)) || TRANSITIVE.has(w.slice(0, -1)))) return true;
    if (IRREGULAR[w]) return true;
    if (PAST_PART.has(w)) return true;
    if (/^[a-z]+ed$/.test(w) && w.length > 3) return true;
    if (/^[a-z]+ing$/.test(w) && w.length > 4) return true;
    return false;
  }

  function isIngerund(w) {
    if (!/^[a-z]+ing$/.test(w) || w.length < 5) return false;
    if (BASE_FORMS.has(w)) return false;
    return true;
  }

  /* 不规则动词的过去式 / 过去分词 → 原形 */
  const PAST_TO_BASE = {};
  Object.keys(IRREGULAR).forEach(k => {
    const arr = IRREGULAR[k];
    PAST_TO_BASE[arr[0]] = k;
    PAST_TO_BASE[arr[1]] = k;
  });

  function knownVerb(w) {
    if (VERBS.has(w) || BASE_FORMS.has(w) || LINK_VERBS.has(w) || TRANSITIVE.has(w)
      || DOUBLE_OBJ.has(w) || OC_VERBS.has(w) || IRREGULAR[w]) return true;
    if (w.endsWith("s") && w.length > 2 && knownVerb(w.slice(0, -1))) return true;
    return false;
  }

  function baseOf(w) {
    if (PAST_TO_BASE[w] && !IRREGULAR[w]) return PAST_TO_BASE[w];
    if (VERBS.has(w) || BASE_FORMS.has(w) || IRREGULAR[w]) return w;
    if (w.endsWith("s") && w.length > 2) {
      const s = w.slice(0, -1);
      if (knownVerb(s)) return s;
    }
    if (knownVerb(w)) return w;
    if (PAST_TO_BASE[w]) return PAST_TO_BASE[w];
    if (/^[a-z]+ing$/.test(w) && w.length > 4) {
      let b = w.slice(0, -3);
      if (knownVerb(b)) return b;
      if (/([bdfglmnprt])\1ing$/.test(w)) b = w.slice(0, -4) + "e";
      else if (/ying$/.test(w)) b = w.slice(0, -3) + "ie";
      return b;
    }
    if (/^[a-z]+ed$/.test(w) && w.length > 3) {
      let b = w.slice(0, -2);
      if (b.endsWith("i")) b = b.slice(0, -1) + "y";
      if (knownVerb(b)) return b;
      if (knownVerb(b + "e")) return b + "e";
      if (/^[a-z]+$/.test(b) && /([bdfglmnprt])\1$/.test(b)) {
        const one = b.slice(0, -1);
        if (knownVerb(one)) return one;
      }
      return b;
    }
    return w;
  }

  function pastOf(w) {
    if (IRREGULAR[w]) return IRREGULAR[w][0];
    if (/^[a-z]+ing$/.test(w) && w.length > 4) return baseOf(w) + "ed";
    if (!VERBS.has(w) && !BASE_FORMS.has(w)) {
      if (/ed$/.test(w)) return w;
      if (PAST_TO_BASE[w]) return w;
    }
    if (/e$/.test(w)) return w + "d";
    if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + "ied";
    if (/^[^aeiou][aeiou][^aeiouwxy]$/.test(w)) return w + w.slice(-1) + "ed";
    return w + "ed";
  }

  function participleOf(w) {
    if (IRREGULAR[w]) return IRREGULAR[w][1];
    return pastOf(w);
  }

  function ingOf(w) {
    if (IRREGULAR[w]) return IRREGULAR[w][2];
    if (/ing$/.test(w)) return w;
    let b = baseOf(w);
    if (/[^aeiou]e$/.test(b)) b = b.slice(0, -1);
    else if (b.length >= 3) {
      const c1 = b[b.length - 1], c2 = b[b.length - 2], c3 = b[b.length - 3];
      const isV = ch => "aeiou".includes(ch);
      if (!isV(c1) && "bdfglmnprt".includes(c1) && isV(c2) && !isV(c3)) return b + c1 + "ing";
    }
    return b + "ing";
  }

  /* ================= 切分主句 / 从句 ================= */
  /**
   * 在并列词 / 从属词处切开，得到「主句 + 从句」
   * @returns {Array<{tokens:Array, conj:String|null}>}
   */
  function splitClauses(toks) {
    const clauses = [];
    let cur = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      const w = t.plain;
      const prev = cur.length ? cur[cur.length - 1].plain : "";
      if (CONJ_SUB.has(w) && cur.length) {
        clauses.push({ tokens: cur, conj: null });
        cur = [t];
        continue;
      }
      if (CONJ_COORD.has(w) && cur.length) {
        const nxt = toks[i + 1];
        if (nxt && (isVerbLike(nxt) || PRONOUNS.has(nxt.plain)) && !DETS.has(nxt.plain)) {
          clauses.push({ tokens: cur, conj: null });
          cur = [t];
          continue;
        }
      }
      if (REL_WORDS.has(w) && cur.length && !PRONOUNS.has(prev) && !DETS.has(prev)) {
        const nxt = toks[i + 1];
        if (nxt && (PRONOUNS.has(nxt.plain) || isVerbLike(nxt))) {
          clauses.push({ tokens: cur, conj: null });
          cur = [t];
          continue;
        }
      }
      cur.push(t);
    }
    if (cur.length) clauses.push({ tokens: cur, conj: null });
    return clauses.map(c => {
      if (!c.tokens.length) return c;
      const first = c.tokens[0].plain;
      if ((CONJ_COORD.has(first) || CONJ_SUB.has(first)) && c.tokens.length > 1) {
        return { tokens: c.tokens.slice(1), conj: first };
      }
      return c;
    });
  }

  /* ================= 单句结构解析 ================= */
  /** 跳过副词，返回第一个非副词的位置 */
  function skipAdv(toks, i) {
    while (i < toks.length && ADVERBS.has(toks[i].plain)) i++;
    return i;
  }

  /** 把一段词切成「名词短语 + 剩余」 */
  function takeNP(toks, from) {
    let j = from;
    while (j < toks.length && DETS.has(toks[j].plain)) j++;
    if (j >= toks.length) return { end: from, empty: true };
    if (PRONOUNS.has(toks[j].plain)) return { end: j + 1, empty: false };
    const start = j;
    while (j < toks.length) {
      const w = toks[j].plain;
      if (PREPS.has(w) || CONJ_COORD.has(w) || CONJ_SUB.has(w) || MODAL.has(w) || REL_WORDS.has(w)) break;
      if (j > start && isVerbLike(toks[j]) && !DETS.has(w) && !PRONOUNS.has(w) && !ADVERBS.has(w)) break;
      if (j > start && (DETS.has(w) || PRONOUNS.has(w) || ADVERBS.has(w))) break;
      j++;
    }
    if (j === start) {
      // 一个都不像名词：把第一个词当名词吃进去，至少不空转
      return { end: start + 1, empty: false };
    }
    return { end: j, empty: false };
  }

  /**
   * 拆解「动词之后」的部分：宾语、双宾语、补语、介词短语
   * @returns {{segs:Array<{text,role}>, patternId, tail:string}}
   */
  function parseTail(toks, rest, vBase, isLink) {
    const segs = [];
    const out = (text, role) => { if (text) segs.push({ text, role }); };
    if (!rest.length) return { segs, patternId: isLink ? "p2" : "p1", tail: "" };

    const firstW = rest[0].plain;
    const startsPrep = PREPS.has(firstW) || REL_WORDS.has(firstW) || CONJ_SUB.has(firstW);

    // 补语（连系动词）或不及物动词
    if (isLink) {
      // be / become / look / feel … 后面整段都是主语补语（可再接介词短语）
      let cut = rest.length;
      for (let i = 0; i < rest.length; i++) {
        if (i > 0 && PREPS.has(rest[i].plain)) { cut = i; break; }
      }
      out(textOf(rest, 0, cut), "SC");
      if (cut < rest.length) out(textOf(rest, cut, rest.length), "prep");
      return { segs, patternId: "p2", tail: cut < rest.length ? textOf(rest, cut, rest.length) : "" };
    }
    // 修饰语打头（fast / quickly / so quickly）：视为不及物动词的状语
    if (ADVERBS.has(firstW)) {
      out(textOf(rest, 0, rest.length), "adv");
      return { segs, patternId: "p1", tail: "" };
    }

    if (startsPrep) {
      out(textOf(rest, 0, rest.length), "prep");
      return { segs, patternId: PREPS.has(firstW) ? "p6" : "p1", tail: "" };
    }

    const a = takeNP(rest, 0);
    if (a.empty) {
      out(textOf(rest, 0, rest.length), "adv");
      return { segs, patternId: "p1", tail: "" };
    }
    const np1 = textOf(rest, 0, a.end);

    // 第二个名词短语？
    let b = null;
    if (a.end < rest.length && !PREPS.has(rest[a.end].plain)) {
      const cand = takeNP(rest, a.end);
      if (!cand.empty && cand.end > a.end) b = cand;
    }

    // 同时属于双宾语 / 宾语补语动词（make / get）：第二段是形容词补语就判 OC
    const both = DOUBLE_OBJ.has(vBase) && OC_VERBS.has(vBase);
    const chunk = rest.slice(a.end).map(t => t.plain);
    const ocLike = both && chunk.length > 0 && !PREPS.has(chunk[0]) && (
      chunk.some(w => ADJ_WORDS.has(w)) || (chunk.length <= 2 && !chunk.some(w => DETS.has(w)))
    );

    if (b && DOUBLE_OBJ.has(vBase) && !ocLike) {
      out(np1, "IO");
      out(textOf(rest, a.end, b.end), "DO");
      const tail = textOf(rest, b.end, rest.length);
      if (tail) out(tail, "prep");
      return { segs, patternId: "p4", tail };
    }
    if (OC_VERBS.has(vBase) && b && !ADVERBS.has(rest[a.end].plain)) {
      out(np1, "O");
      const oc = textOf(rest, a.end, rest.length);
      if (oc) out(oc, "OC");
      return { segs, patternId: "p5", tail: "" };
    }
    if (b) {
      // 两个名词短语但动词不是双宾语：多半是 O + 修饰语
      out(np1, "O");
      out(textOf(rest, a.end, rest.length), "adv");
      return { segs, patternId: "p3", tail: "" };
    }

    out(np1, "O");
    const tailToks = rest.slice(a.end);
    if (!tailToks.length) return { segs, patternId: "p3", tail: "" };
    const tail = textOf(rest, a.end, rest.length);
    if (PREPS.has(tailToks[0].plain)) {
      out(tail, "prep");
      return { segs, patternId: "p6", tail };
    }
    out(tail, "adv");
    return { segs, patternId: "p3", tail };
  }

  /** 解析一个从句 */
  function analyzeClause(toks) {
    const res = {
      tokens: toks, patternId: null, formula: "", segs: [],
      subject: "", verb: "", note: "", conj: null
    };
    if (!toks.length) return res;

    /* 疑问句语序还原：Can I get …? / Do you have …? */
    let words = toks.map(t => t.plain);
    if (toks.length > 2 && (MODAL.has(words[0]) || AUX_DO.has(words[0]))) {
      const q = toks[1].plain;
      if (q === "i" || q === "you" || q === "we" || q === "they" || q === "he" || q === "she" || q === "it") {
        toks = [toks[1], toks[0], ...toks.slice(2)];
        words = toks.map(t => t.plain);
      }
    }

    const pushSeg = (text, role) => { if (text) res.segs.push({ text, role }); };
    const segs = res.segs;

    /* --- 找主动词位置 --- */
    let vi = -1;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (MODAL.has(w) || AUX_BE.has(w) || AUX_HAVE.has(w) || AUX_DO.has(w)) { vi = i; break; }
      if (isVerbLike(toks[i]) && !DETS.has(w) && !PRONOUNS.has(w) && !ADVERBS.has(w) && !NEG.has(w)) {
        vi = i; break;
      }
    }
    if (vi < 0) {
      res.patternId = "p3";
      res.formula = "S + ?";
      pushSeg(textOf(toks, 0, toks.length), "S");
      res.subject = textOf(toks, 0, toks.length);
      res.note = "没找到明显的动词，可能不完整。";
      return res;
    }

    /* --- There be 存在句 --- */
    if (words[0] === "there" && vi === 1 && AUX_BE.has(words[1])) {
      res.subject = textOf(toks, 0, 1);
      pushSeg(textOf(toks, 0, 2), "V");
      res.verb = textOf(toks, 0, 2);
      const rest = toks.slice(2);
      if (rest.length) {
        const a = takeNP(rest, 0);
        if (!a.empty && a.end > 0) {
          pushSeg(textOf(rest, 0, a.end), "S");
          if (a.end < rest.length) pushSeg(textOf(rest, a.end, rest.length), "prep");
        } else {
          pushSeg(textOf(rest, 0, rest.length), "S");
        }
      }
      res.segs = orderSegs(res.segs);
      res.patternId = "p7";
      const p7 = PATTERN_BY_ID.get("p7");
      res.formula = p7 ? p7.formula : "";
      res.note = p7 ? p7.note : "";
      return res;
    }

    const subjText = textOf(toks, 0, vi);
    res.subject = subjText;

    /* --- 否定位置 --- */
    const negAt = words.findIndex((w, i) => i > vi && NEG.has(w));
    let idx = vi + 1;
    if (negAt >= 0) {
      pushSeg(textOf(toks, negAt, negAt + 1), "adv");
      idx = negAt + 1;
    }

    const beWord = AUX_BE.has(words[vi]) ? words[vi] : null;
    const haveWord = AUX_HAVE.has(words[vi]) ? words[vi] : null;
    const doWord = AUX_DO.has(words[vi]) ? words[vi] : null;
    const modalWord = MODAL.has(words[vi]) ? words[vi] : null;
    let patternId = null;

    if (modalWord) {
      // 情态助动词：跳过副词，找到真正的动词
      let j = skipAdv(toks, idx);
      if (j < toks.length && isVerbLike(toks[j])) {
        const mv = toks[j].plain;
        let passive = false;
        let vEnd = j + 1;
        if (AUX_BE.has(mv)) {
          // modal + be + p.p. → 被动
          const k = skipAdv(toks, j + 1);
          if (k < toks.length && (PAST_PART.has(toks[k].plain) || /ed$/.test(toks[k].plain))) {
            passive = true;
            vEnd = k + 1;
          }
        }
        pushSeg(textOf(toks, vi, vEnd), "V");
        res.verb = textOf(toks, vi, vEnd);
        const rest = toks.slice(vEnd);
        if (passive) {
          if (rest.length) {
            if (PREPS.has(rest[0].plain)) pushSeg(textOf(rest, 0, rest.length), "prep");
            else pushSeg(textOf(rest, 0, rest.length), "O");
          }
          patternId = "p11";
        } else {
          const r = parseTail(toks, rest, baseOf(mv), false);
          r.segs.forEach(s => pushSeg(s.text, s.role));
          patternId = r.patternId;
        }
      } else {
        pushSeg(textOf(toks, vi, Math.min(vi + 2, toks.length)), "V");
        patternId = "p1";
      }
    } else if (beWord) {
      const j = skipAdv(toks, idx);
      const w2 = j < toks.length ? toks[j].plain : "";
      if (w2 && isIngerund(w2)) {
        pushSeg(beWord, "V");
        pushSeg(textOf(toks, j, j + 1), "V");
        res.verb = beWord + " " + w2;
        const rest = toks.slice(j + 1);
        if (rest.length) {
          if (PREPS.has(rest[0].plain)) pushSeg(textOf(rest, 0, rest.length), "prep");
          else pushSeg(textOf(rest, 0, rest.length), "O");
        }
        patternId = "p9";
      } else if (w2 && (PAST_PART.has(w2) || (/ed$/.test(w2) && !AUX_BE.has(w2)))) {
        pushSeg(beWord, "V");
        pushSeg(textOf(toks, j, j + 1), "V");
        res.verb = beWord + " " + w2;
        const rest = toks.slice(j + 1);
        if (rest.length) {
          if (PREPS.has(rest[0].plain)) pushSeg(textOf(rest, 0, rest.length), "prep");
          else pushSeg(textOf(rest, 0, rest.length), "O");
        }
        patternId = "p11";
      } else {
        pushSeg(beWord, "V");
        res.verb = beWord;
        const rest = toks.slice(idx);
        const r = parseTail(toks, rest, "be", true);
        r.segs.forEach(s => pushSeg(s.text, s.role));
        patternId = "p2";
      }
    } else if (haveWord) {
      const j = skipAdv(toks, idx);
      const w2 = j < toks.length ? toks[j].plain : "";
      if (w2 === "been" && j + 1 < toks.length && (PAST_PART.has(toks[j + 1].plain) || /ed$/.test(toks[j + 1].plain))) {
        // have + been + p.p. → 完成式被动
        pushSeg(haveWord, "V");
        pushSeg(textOf(toks, j, j + 2), "V");
        res.verb = haveWord + " been " + toks[j + 1].plain;
        const rest = toks.slice(j + 2);
        if (rest.length) {
          if (PREPS.has(rest[0].plain)) pushSeg(textOf(rest, 0, rest.length), "prep");
          else pushSeg(textOf(rest, 0, rest.length), "O");
        }
        patternId = "p11";
      } else if (w2 && (PAST_PART.has(w2) || (/ed$/.test(w2) && w2.length > 3))) {
        pushSeg(haveWord, "V");
        if (j > idx) pushSeg(textOf(toks, idx, j), "adv");
        pushSeg(textOf(toks, j, j + 1), "V");
        res.verb = haveWord + " + p.p.";
        const rest = toks.slice(j + 1);
        if (rest.length) {
          const r = parseTail(toks, rest, "make", false);
          r.segs.forEach(s => pushSeg(s.text, s.role));
          patternId = "p8";
        } else patternId = "p8";
      } else {
        pushSeg(haveWord, "V");
        res.verb = haveWord;
        const rest = toks.slice(idx);
        const r = parseTail(toks, rest, null, false);
        r.segs.forEach(s => pushSeg(s.text, s.role));
        patternId = r.patternId;
      }
    } else if (doWord) {
      pushSeg(textOf(toks, vi, Math.min(vi + 2, toks.length)), "V");
      res.verb = textOf(toks, vi, Math.min(vi + 2, toks.length));
      const rest = toks.slice(idx);
      if (rest.length) pushSeg(textOf(rest, 0, rest.length), "O");
      patternId = "p3";
    } else {
      const vw = words[vi];
      const base = baseOf(vw);
      pushSeg(vw, "V");
      res.verb = vw;
      const rest = toks.slice(idx);
      const isLink = LINK_VERBS.has(base) && !OC_VERBS.has(base);
      const r = parseTail(toks, rest, base, isLink);
      r.segs.forEach(s => pushSeg(s.text, s.role));
      patternId = r.patternId;

      // 过去式 + 时间状语 → 一般过去式
      const isPast = PAST_PART.has(vw) || (/ed$/.test(vw) && vw.length > 3);
      const hasTime = rest.some(t => ["yesterday", "ago", "last", "morning", "evening", "night"].includes(t.plain))
        || /\b(yesterday|ago|last (night|week|year|month|summer|winter)|this morning)\b/i.test(textOf(rest, 0, rest.length));
      if (isPast && hasTime && (patternId === "p1" || patternId === "p3" || patternId === "p6")) {
        patternId = "p10";
      }
    }

    if (subjText) pushSeg(subjText, "S");

    res.patternId = patternId || "p3";
    const p = PATTERN_BY_ID.get(res.patternId);
    res.formula = p ? p.formula : "";
    res.note = p ? p.note : "";
    res.segs = orderSegs(res.segs);
    return res;
  }

  /** 把 S / V / O 依语序排好 */
  function orderSegs(segs) {
    const order = { S: 0, V: 1, IO: 2, DO: 3, O: 4, SC: 5, OC: 6, prep: 7, adv: 8 };
    return segs.slice().sort((a, b) => (order[a.role] ?? 9) - (order[b.role] ?? 9));
  }

  /** 兼容旧接口：把一段词切成名词短语（最多两段） */
  function splitNP(toks) {
    if (!toks.length) return { one: 0, two: false, at1: 0, at2: 0 };
    const a = takeNP(toks, 0);
    if (a.empty) return { one: 0, two: false, at1: 0, at2: 0 };
    if (a.end < toks.length && !PREPS.has(toks[a.end].plain)) {
      const b = takeNP(toks, a.end);
      if (!b.empty && b.end > a.end) return { one: a.end, two: true, at1: a.end, at2: b.end };
    }
    return { one: a.end, two: false, at1: a.end, at2: a.end };
  }

  /* ================= 对外：整句分析 ================= */
  function analyze(text) {
    const raw = String(text || "").trim();
    const toks = tokenize(raw);
    if (!toks.length) return null;
    const parts = splitClauses(toks);
    const clauses = [];
    let main = null;
    for (const c of parts) {
      const a = analyzeClause(c.tokens);
      a.conj = c.conj;
      clauses.push(a);
      if (!main) main = a;
    }
    let pid = main ? main.patternId : "p3";
    // 多从句（含连接词）→ 复合句
    if (clauses.length > 1 && clauses.some(c => c.conj)) pid = "p12";
    const p = PATTERN_BY_ID.get(pid);
    return {
      text: raw,
      clauses,
      patternId: pid,
      formula: p ? p.formula : "",
      label: p ? p.name : "",
      cn: p ? p.cn : "",
      desc: p ? p.desc : "",
      note: p ? p.note : "",
      confidence: clauses.length === 1 ? 0.9 : 0.78
    };
  }

  function match(text) {
    const a = analyze(text);
    return a ? { patternId: a.patternId, formula: a.formula, label: a.label, cn: a.cn } : null;
  }

  /* ================= 句型替换（transform） ================= */
  function transform(text, target) {
    const raw = String(text || "").trim();
    const toks = tokenize(raw.replace(/[.!?]+\s*$/g, "").replace(/,/g, ""));
    if (!toks.length) return { ok: false, note: "没有可分析的句子。" };
    const words = toks.map(t => t.plain);

    let vi = -1;
    for (let i = 0; i < words.length; i++) {
      if (AUX_BE.has(words[i]) || AUX_HAVE.has(words[i]) || MODAL.has(words[i]) || AUX_DO.has(words[i])) { vi = i; break; }
      if (isVerbLike(toks[i]) && !DETS.has(words[i]) && !PRONOUNS.has(words[i]) && !ADVERBS.has(words[i])) { vi = i; break; }
    }
    if (vi < 0) return { ok: false, note: "这句里找不到动词，先确认它是完整句。" };

    const negAt = words.findIndex((w, i) => i > vi && NEG.has(w));
    const start = negAt >= 0 ? negAt + 1 : vi + 1;
    const subjToks = toks.slice(0, vi);
    const subj = textOf(toks, 0, vi);
    const vw = words[vi];
    const rest = toks.slice(start);
    const rw = rest.map(t => t.plain);
    const np = splitNP(rest);
    const obj = textOf(rest, 0, np.one);
    const tail = textOf(rest, np.one, rest.length);
    const base = baseOf(vw);

    /* 主格 → 受格（被动的 by 用） */
    const OBJ_FORM = { i: "me", you: "you", he: "him", she: "her", it: "it", we: "us", they: "them" };
    const objForm = w => {
      const p = expand(w).split(" ");
      if (p.length === 1 && OBJ_FORM[p[0]]) return OBJ_FORM[p[0]];
      return w;
    };

    switch (target) {
      case "p11": {
        if (!TRANSITIVE.has(base)) {
          return { ok: false, note: `「${vw}」通常不能改成被动语态，换个动词或换个句型。` };
        }
        if (!obj) return { ok: false, note: "这句没有宾语，没法改成被动语态。" };
        const pp = participleOf(base);
        const tense = rw.includes("was") || rw.includes("were")
          ? (rw.includes("were") ? "were" : "was")
          : (rw.includes("have") || rw.includes("has")) ? "has been"
            : (rw.includes("had") ? "had been" : "is");
        const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
        let out = `${cap(obj)} ${tense} ${pp}`;
        if (tail) out += " " + tail;
        if (subj) {
          const o = objForm(subj);
          out += ` by ${/^I$/.test(o) ? o : o.charAt(0).toLowerCase() + o.slice(1)}`;
        }
        return { ok: true, text: out + ".", note: "把「当事人」移到 by 后面，重点就从人换成了事。", patternId: "p11" };
      }
      case "p9": {
        // 状态动词一般不用进行式
        const STATIVE = new Set(["need", "want", "like", "love", "hate", "know", "prefer", "belong", "own", "understand", "remember", "believe", "mean", "seem", "feel"]);
        if (STATIVE.has(base) && !AUX_BE.has(vw)) {
          return { ok: false, note: `「${base}」是状态动词，一般不用进行式；换成动作动词（look / wait / check / think）再试。` };
        }
        // 已有 be 动词（进行式 / 系动词）：先剥掉 be
        let mainVerb = vw, objTxt = obj, tailTxt = tail;
        if (AUX_BE.has(vw)) {
          const j = skipAdv(toks, start);
          if (j < toks.length && isIngerund(toks[j].plain)) {
            return { ok: false, note: "这句已经是进行式了。" };
          }
          if (j < toks.length) {
            mainVerb = toks[j].plain;
            const after = toks.slice(j + 1);
            const n2 = splitNP(after);
            objTxt = textOf(after, 0, n2.one);
            tailTxt = textOf(after, n2.one, after.length);
          }
        }
        const vBase = baseOf(mainVerb);
        const be = /^i$/i.test(subj) ? "am" : /^(you|we|they)$/i.test(subj) ? "are"
          : /^(he|she|it)$/i.test(subj) ? "is" : "is";
        const cap2 = s => s.charAt(0).toUpperCase() + s.slice(1);
        let out = `${cap2(subj)} ${be} ${ingOf(vBase)}${objTxt ? " " + objTxt : ""}`;
        if (tailTxt) out += " " + tailTxt;
        return { ok: true, text: out + ".", note: "把动词换成 V-ing，强调「此刻正在发生」。", patternId: "p9" };
      }
      case "p8": {
        // 去掉具体过去时间，换成 have / has + 过去分词
        let out;
        if (AUX_BE.has(vw)) {
          return { ok: false, note: "这句是 be 动词句，没有动作可以变完成式。" };
        }
        const be = /^(you|we|they|i)$/i.test(subj) ? "have" : "has";
        const tailNoTime = tail
          .replace(/\b(yesterday|last night|last week|last year|last month|two days ago|three days ago|an hour ago|\w+ ago)\b/gi, "")
          .replace(/\s+/g, " ").trim();
        const cap3 = s => s.charAt(0).toUpperCase() + s.slice(1);
        out = `${cap3(subj)} ${be} ${participleOf(base)}${obj ? " " + obj : ""}`;
        if (tailNoTime) out += " " + tailNoTime;
        return { ok: true, text: out + ".", note: "去掉具体过去时间（yesterday / … ago），改用 have + 过去分词。", patternId: "p8" };
      }
      case "p10": {
        // → 一般过去式：剥掉助动词，把主动词变过去式
        let out = "";
        if (AUX_BE.has(vw)) {
          const j = skipAdv(toks, start);
          if (j < toks.length && isIngerund(toks[j].plain)) {
            const after = toks.slice(j + 1);
            const n2 = splitNP(after);
            const o2 = textOf(after, 0, n2.one);
            const t2 = textOf(after, n2.one, after.length);
            out = `${subj} ${pastOf(baseOf(toks[j].plain))}${o2 ? " " + o2 : ""}${t2 ? " " + t2 : ""}`;
          } else {
            return { ok: false, note: "这句没有动作可以改成过去式。" };
          }
        } else if (AUX_HAVE.has(vw)) {
          // I have already paid the deposit → I already paid the deposit
          const j = skipAdv(toks, start);
          const adv = j > start ? textOf(toks, start, j) + " " : "";
          const after = toks.slice(j + 1);
          const n2 = splitNP(after);
          const o2 = textOf(after, 0, n2.one);
          const t2 = textOf(after, n2.one, after.length);
          out = `${subj} ${adv}${pastOf(baseOf(toks[j].plain))}${o2 ? " " + o2 : ""}${t2 ? " " + t2 : ""}`;
        } else {
          let out2 = `${subj} ${pastOf(base)}${obj ? " " + obj : ""}`;
          out2 += tail ? " " + tail : " yesterday";
          out = out2;
        }
        if (!/\b(yesterday|ago|last|this morning|tonight)\b/i.test(out)) out += " yesterday";
        const cap4 = s => s.charAt(0).toUpperCase() + s.slice(1);
        return { ok: true, text: cap4(out) + ".", note: "把动作落到明确的过去时间点。", patternId: "p10" };
      }
      case "p7": {
        if (!obj) return { ok: false, note: "这句没有宾语。" };
        const be = /s$/.test(obj) ? "are" : "is";
        return { ok: true, text: `There ${be} ${obj}${tail ? " " + tail : ""}.`, note: "把「拥有」换成「存在」：There is / There are。", patternId: "p7" };
      }
      case "p6": {
        if (tail) return { ok: false, note: "这句已经带了介词短语了。" };
        if (!obj) return { ok: false, note: "这句没有宾语，没法挂介词短语。" };
        return { ok: false, note: "需要你自己想一个介词短语（例如 about the bill / for tonight）。", patternId: "p6" };
      }
      case "p4": {
        if (!obj) return { ok: false, note: "这句没有宾语。" };
        return { ok: false, note: `试试双宾语：Could you ${base} me ${obj}?`, patternId: "p4" };
      }
      case "p5": {
        if (!obj) return { ok: false, note: "这句没有宾语。" };
        return { ok: false, note: `试试宾语补语：${subj} ${base} ${obj} happy.`, patternId: "p5" };
      }
      case "p12": {
        if (!obj) return { ok: false, note: "这句没有宾语，先补一个再拆成两句。" };
        return { ok: false, note: `试试复合句：${subj} ${base} ${obj}, so …`, patternId: "p12" };
      }
      default:
        return { ok: false, note: "这个句型暂时没有自动替换方案。" };
    }
  }


  /* ================= 造句 / 替换 判分 ================= */
  function score(input, task) {
    const raw = String(input || "").trim();
    if (!raw) return { ok: false, score: 0, reasons: ["还没输入句子。"], patternId: null, suggest: task.example || "" };
    const a = analyze(raw);
    const reasons = [];
    let s = 0;
    const n = expand(raw);

    const want = task.patternId;
    let matched = false;
    if (want && a) {
      if (a.patternId === want) {
        matched = true; s += 55;
        reasons.push(`句型正确：落在「${a.cn}」上。`);
      } else {
        const p = PATTERN_BY_ID.get(a.patternId);
        const w = PATTERN_BY_ID.get(want);
        s += 18;
        reasons.push(`句型还不对：你写的是「${p ? p.cn : a.patternId}」，目标是「${w ? w.cn : want}」。`);
      }
    } else { s += 30; }

    // must 是「可接受结构」列表（按整词命中，任一即算）：命中 1 个给 20，命中 ≥2 给 25
    const pad = " " + n + " ";
    const must = task.must || [];
    const hitMust = must.filter(w => pad.includes(" " + expand(w) + " "));
    if (must.length) {
      if (hitMust.length >= 2) s += 25;
      else if (hitMust.length === 1) s += 20;
      if (hitMust.length) reasons.push(`关键结构用上了：${hitMust.join(" / ")}。`);
      else reasons.push(`还缺关键结构，任选其一：${must.join(" / ")}。`);
    }

    const accept = task.accept || [];
    if (accept.length) {
      const hit = accept.some(x => n.includes(expand(x)));
      if (hit) { s += 20; reasons.push("表达与参考答案一致。"); }
    }

    const wc = raw.split(/\s+/).filter(Boolean).length;
    if (wc >= 4) s += 10;
    else reasons.push("句子太短了，把意思说完整。");
    if (wc >= 12) s += 5;
    if (wc > 24) { s -= 8; reasons.push("句子偏长，真人对话通常拆成两句。"); }
    if (!/[.!?]$/.test(raw)) s -= 2;

    s = Math.max(0, Math.min(100, Math.round(s)));
    return {
      ok: s >= 60,
      score: s,
      patternId: a ? a.patternId : null,
      matched,
      reasons,
      analysis: a,
      suggest: task.example || ""
    };
  }

  function clue(patternId) {
    const p = PATTERN_BY_ID.get(patternId);
    if (!p) return "";
    return `${p.formula} —— ${p.cn}`;
  }

  return {
    analyze, match, transform, score, clue,
    norm, expand, tokenize,
    PATTERN_BY_ID
  };
})();

window.PatternEngine = PatternEngine;
