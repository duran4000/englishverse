/* =====================================================================
 * EnglishVerse · 进度数据层
 * 成就解锁 + 场景行动评级 + 统计面板数据
 * ---------------------------------------------------------------------
 * 1) 经典脚本（非 ES module），零依赖，不 import 任何包
 * 2) 持久化：localStorage，键 englishverse.progress.v1
 * 3) 本文件只负责数据与统计，不碰 DOM；面板 HTML 由 panelHtml() 生成
 * ===================================================================== */

const Progress = (() => {

  const KEY = "englishverse.progress.v1";
  const LEGACY_KEYS = ["englishverse.progress.v0", "englishverse.progress"];
  const VOCAB_KEY = "englishverse.vocab.v1";   // 只读：用于统计生词本真实数量

  /* ---------------- 内置场景元信息（data.js 未加载时的兜底） ---------------- */
  const SCENE_META = {
    cafe:       { name: "街角咖啡馆",   diff: 1, country: "美国", flag: "🇺🇸", icon: "☕" },
    street:     { name: "伦敦街头问路", diff: 1, country: "英国", flag: "🇬🇧", icon: "🧭" },
    shop:       { name: "悉尼便利店",   diff: 1, country: "澳大利亚", flag: "🇦🇺", icon: "🛒" },
    restaurant: { name: "汉堡快餐店",   diff: 1, country: "美国", flag: "🇺🇸", icon: "🍔" },
    apartment:  { name: "看房租房",     diff: 2, country: "美国", flag: "🇺🇸", icon: "🏠" },
    clinic:     { name: "社区诊所",     diff: 2, country: "美国", flag: "🇺🇸", icon: "🩺" },
    hotel:      { name: "酒店入住",     diff: 2, country: "英国", flag: "🇬🇧", icon: "🏨" },
    party:      { name: "屋顶派对",     diff: 3, country: "美国", flag: "🇺🇸", icon: "🎉" },
    pub:        { name: "伦敦传统酒吧", diff: 3, country: "英国", flag: "🇬🇧", icon: "🍺" },
    beach:      { name: "邦迪海滩",     diff: 3, country: "澳大利亚", flag: "🇦🇺", icon: "🏄" },
    interview:  { name: "英文面试",     diff: 4, country: "美国", flag: "🇺🇸", icon: "💼" },
    meeting:    { name: "产品评审会",   diff: 4, country: "美国", flag: "🇺🇸", icon: "🚀" },
    airport:    { name: "机场改签",     diff: 4, country: "英国", flag: "🇬🇧", icon: "✈️" },
    debate:     { name: "辩论社之夜",   diff: 5, country: "英国", flag: "🇬🇧", icon: "🎙️" }
  };
  const SCENE_IDS = Object.keys(SCENE_META);
  const DIFF_NAMES = { 1: "生存英语", 2: "日常生活", 3: "社交闲聊", 4: "职场沟通", 5: "高阶表达" };

  /* ---------------- 通用工具 ---------------- */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const num = (v, d = 0) => (typeof v === "number" && isFinite(v) ? v : d);
  const round1 = v => Math.round(v * 10) / 10;

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function dayKey(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function daysBetween(a, b) {
    const p = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
    return Math.round((p(a) - p(b)) / 86400000);
  }

  /* ---------------- 默认存档 ---------------- */
  function blankState() {
    return {
      version: 1,
      sessions: [],                                   // [{ts,sceneId,avg,rating,questDone,durationMs}]
      sceneStats: {},                                 // {sceneId:{plays,bestAvg,lastAvg,rating,totalMs,diff}}
      counters: {
        sessions: 0, totalScore: 0, perfectRounds: 0, noRetryWins: 0,
        shadowBest: 0, srsCorrect: 0, keyboardSessions: 0, aiSessions: 0, vocabAdded: 0,
        cleanRatings: 0, longPerfect: 0, shadowCount: 0, bestStreak: 0
      },
      unlocked: {},                                   // {achievementId: ts}
      unlockedAt: 0
    };
  }

  let state = blankState();

  /* ---------------- 读写 localStorage ---------------- */
  function readRaw() {
    try {
      let raw = localStorage.getItem(KEY);
      if (!raw) {
        for (const k of LEGACY_KEYS) {
          const old = localStorage.getItem(k);
          if (old) { raw = old; break; }
        }
      }
      return raw;
    } catch (e) { return null; }        // 隐私模式 / 禁用存储
  }

  function writeRaw(obj) {
    try { localStorage.setItem(KEY, JSON.stringify(obj)); } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 旧数据迁移 ---------------- */
  function migrate(raw) {
    const s = blankState();
    if (!raw || typeof raw !== "object") return s;

    // sessions
    if (Array.isArray(raw.sessions)) {
      s.sessions = raw.sessions.filter(x => x && typeof x === "object").map(x => ({
        ts: num(x.ts, 0),
        sceneId: String(x.sceneId || ""),
        avg: clamp(num(x.avg, 0), 0, 100),
        rating: ["clean", "precise", "risky"].includes(x.rating) ? x.rating : "risky",
        questDone: !!x.questDone,
        durationMs: num(x.durationMs, 0)
      }));
    }

    // sceneStats
    if (raw.sceneStats && typeof raw.sceneStats === "object") {
      for (const id of Object.keys(raw.sceneStats)) {
        const v = raw.sceneStats[id] || {};
        const meta = SCENE_META[id] || {};
        s.sceneStats[id] = {
          plays: num(v.plays, 0),
          bestAvg: clamp(num(v.bestAvg, 0), 0, 100),
          lastAvg: clamp(num(v.lastAvg, 0), 0, 100),
          rating: ["clean", "precise", "risky"].includes(v.rating) ? v.rating : null,
          totalMs: num(v.totalMs, 0),
          diff: num(v.diff, num(meta.diff, 1)),
          name: String(v.name || meta.name || id),
          country: String(v.country || meta.country || ""),
          flag: String(v.flag || meta.flag || "")
        };
      }
    }

    // counters：老版本可能缺字段或类型不一致
    const c = raw.counters && typeof raw.counters === "object" ? raw.counters : {};
    for (const k of Object.keys(s.counters)) s.counters[k] = num(c[k], s.counters[k]);

    // unlocked：可能是数组，也可能是 {id:ts}
    if (Array.isArray(raw.unlocked)) {
      raw.unlocked.forEach(id => { if (id) s.unlocked[id] = num(raw.unlockedAt, Date.now()); });
    } else if (raw.unlocked && typeof raw.unlocked === "object") {
      for (const id of Object.keys(raw.unlocked)) s.unlocked[id] = num(raw.unlocked[id], Date.now());
    }
    s.unlockedAt = num(raw.unlockedAt, 0);

    // 兜底：counters 与 sessions 不一致时以 sessions 为准（部分迁移后重算）
    if (!s.counters.sessions && s.sessions.length) {
      s.counters.sessions = s.sessions.length;
      s.counters.totalScore = s.sessions.reduce((a, x) => a + num(x.avg), 0);
    }
    return s;
  }

  function save() {
    writeRaw(state);
  }

  function load() {
    const raw = readRaw();
    state = migrate(raw ? safeParse(raw) : null);
    return state;
  }

  function safeParse(raw) {
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  /* ---------------- 运行时场景表（优先用 data.js 的 SCENES） ---------------- */
  function sceneList(arg) {
    if (Array.isArray(arg) && arg.length) return arg;
    if (typeof SCENES !== "undefined" && Array.isArray(SCENES) && SCENES.length) return SCENES;
    return SCENE_IDS.map(id => ({ id, ...SCENE_META[id] }));
  }

  function sceneMeta(id, arg) {
    const list = sceneList(arg);
    const hit = list.find(s => s && s.id === id);
    if (hit) {
      return {
        name: String(hit.name || SCENE_META[id]?.name || id),
        diff: num(hit.diff, SCENE_META[id]?.diff || 1),
        country: String(hit.country || SCENE_META[id]?.country || ""),
        flag: String(hit.flag || SCENE_META[id]?.flag || ""),
        icon: String(hit.icon || SCENE_META[id]?.icon || "📍")
      };
    }
    const m = SCENE_META[id] || { name: id, diff: 1, country: "", flag: "", icon: "📍" };
    return { ...m };
  }

  /* ---------------- 连续天数 / 练习天数 ---------------- */
  function activeDays() {
    const set = new Set();
    state.sessions.forEach(x => { if (x.ts) set.add(dayKey(x.ts)); });
    return [...set].sort();
  }

  function currentStreak() {
    const days = activeDays();
    if (!days.length) return 0;
    const today = dayKey(Date.now());
    const last = days[days.length - 1];
    const gap = daysBetween(today, last);
    if (gap > 1) return 0;                    // 已经断掉
    let streak = 1;
    for (let i = days.length - 1; i > 0; i--) {
      if (daysBetween(days[i], days[i - 1]) === 1) streak++;
      else break;
    }
    return streak;
  }

  /* ---------------- 生词本真实数量（只读 vocab 存档） ---------------- */
  function vocabCount() {
    try {
      const raw = localStorage.getItem(VOCAB_KEY);
      const arr = raw ? JSON.parse(raw) : null;
      if (Array.isArray(arr)) return arr.filter(x => x && x.en).length;
    } catch (e) { /* 忽略 */ }
    return state.counters.vocabAdded;
  }

  /* ================= 评级引擎 =================
   * 综合分 = 平均分(60%) + 任务完成(15%) + 重试少(15%) + 用时合理(10%) - 低分惩罚
   * 分档：≥85 干净利落 / ≥70 精准果断 / 其余 险象环生
   * ============================================ */
  const RATING_LABEL = { clean: "干净利落", precise: "精准果断", risky: "险象环生" };

  function ratingOf(payload) {
    const p = payload && typeof payload === "object" ? payload : {};
    const scores = Array.isArray(p.scores) ? p.scores.map(x => clamp(num(x), 0, 100)) : [];
    const avg = clamp(num(p.avg, scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0), 0, 100);
    const rounds = Math.max(1, num(p.rounds, scores.length || 4));
    const attempts = Math.max(0, num(p.attempts, 0));
    const durationMs = Math.max(0, num(p.durationMs, 0));
    const questDone = !!p.questDone;

    const reasons = [];

    // ① 平均分 60%
    const sAvg = avg * 0.60;
    if (avg >= 90) reasons.push(`平均 ${Math.round(avg)} 分，每一句都稳稳接住了`);
    else if (avg >= 80) reasons.push(`平均 ${Math.round(avg)} 分，整体表达相当流畅`);
    else if (avg >= 70) reasons.push(`平均 ${Math.round(avg)} 分，说清楚了，但还能更地道`);
    else if (avg >= 55) reasons.push(`平均 ${Math.round(avg)} 分，能听懂但用词比较吃力`);
    else reasons.push(`平均 ${Math.round(avg)} 分，句子结构还在摸索阶段`);

    // ② 任务完成 15%
    const sQuest = questDone ? 15 : 0;
    reasons.push(questDone ? "场景任务链完整走完，目标达成" : "任务链没有走完，目标只完成了一部分");

    // ③ 重试次数少 15%
    const sRetry = attempts === 0 ? 15 : attempts === 1 ? 11.25 : attempts === 2 ? 7.5 : attempts === 3 ? 4.5 : 1.5;
    if (attempts === 0) reasons.push("一次通过，没有重试");
    else if (attempts === 1) reasons.push(`重试 ${attempts} 次才接上`);
    else reasons.push(`重试 ${attempts} 次，卡顿比较多`);

    // ④ 用时合理 10%（每回合 8~40 秒算从容）
    const perRound = durationMs > 0 ? durationMs / rounds / 1000 : 0;
    let sTime = 10;
    if (durationMs <= 0) { sTime = 7; reasons.push("没有记录用时，节奏按中位处理"); }
    else if (perRound < 4) { sTime = 5; reasons.push(`每回合仅 ${round1(perRound)} 秒，说得太赶`); }
    else if (perRound < 8) { sTime = 8; reasons.push(`每回合 ${round1(perRound)} 秒，节奏稍快`); }
    else if (perRound <= 40) { sTime = 10; reasons.push(`每回合 ${round1(perRound)} 秒，节奏从容`); }
    else if (perRound <= 70) { sTime = 6; reasons.push(`每回合 ${round1(perRound)} 秒，想得有点久`); }
    else { sTime = 3; reasons.push(`每回合 ${round1(perRound)} 秒，明显拖沓了`); }

    let score = sAvg + sQuest + sRetry + sTime;

    // ⑤ 低分惩罚（平均分低于 60 时额外扣分，最多 15）
    if (avg < 60) {
      const pen = (60 - avg) * 0.25;
      score -= pen;
      reasons.push(`低于 60 分，额外扣 ${round1(pen)} 分`);
    }

    score = clamp(Math.round(score), 0, 100);

    let key = "risky";
    if (score >= 85) key = "clean";
    else if (score >= 70) key = "precise";

    const summary = {
      clean: "干脆利落的一段对话，任务走完、分数漂亮，保持这个状态！",
      precise: "表达准确、节奏稳定，离「干净利落」只差一点点细节。",
      risky: "这次磕磕绊绊也没关系，多开口几轮，把关键词说完整就稳了。"
    }[key];

    return {
      key, label: RATING_LABEL[key], score, summary,
      reasons: reasons.slice(0, 4)
    };
  }

  /* ================= 成就定义 =================
   * goal / target：达成所需的数值；progress：由存档统计出的当前进度
   * ============================================ */
  const DEFS = [
    /* -------- practice 练习量 -------- */
    { id: "first_scene", cat: "practice", name: "首战告捷", icon: "🎬",
      desc: "完成第一个场景的对话任务", goal: 1,
      progress: () => state.counters.sessions },
    { id: "sessions_10", cat: "practice", name: "小有默契", icon: "🔁",
      desc: "累计完成 10 次场景练习", goal: 10,
      progress: () => state.counters.sessions },
    { id: "sessions_50", cat: "practice", name: "熟能生巧", icon: "⚙️",
      desc: "累计完成 50 次场景练习", goal: 50,
      progress: () => state.counters.sessions },
    { id: "sessions_100", cat: "practice", name: "百炼成钢", icon: "🏋️",
      desc: "累计完成 100 次场景练习", goal: 100,
      progress: () => state.counters.sessions },
    { id: "no_retry", cat: "practice", name: "一气呵成", icon: "⚡",
      desc: "在某个场景零重试直接通关", goal: 1,
      progress: () => state.counters.noRetryWins },
    { id: "no_retry_10", cat: "practice", name: "脱口而出", icon: "💨",
      desc: "累计 10 次零重试通关", goal: 10,
      progress: () => state.counters.noRetryWins },
    { id: "ai_review", cat: "practice", name: "AI 教练在线", icon: "🤖",
      desc: "使用 AI 评审完成一次对话", goal: 1,
      progress: () => state.counters.aiSessions },
    { id: "keyboard_only", cat: "practice", name: "键盘也能开口", icon: "⌨️",
      desc: "全程用键盘输入完成一次对话", goal: 1,
      progress: () => state.counters.keyboardSessions },

    /* -------- accuracy 准确度 -------- */
    { id: "scene_90", cat: "accuracy", name: "场景王者", icon: "🎯",
      desc: "任意一个场景的平均分达到 90 分", goal: 90,
      progress: () => Math.max(0, ...Object.values(state.sceneStats).map(v => num(v.bestAvg))) },
    { id: "perfect_round", cat: "accuracy", name: "完美一击", icon: "💯",
      desc: "在某一轮对话中拿到满分 100 分", goal: 1,
      progress: () => state.counters.perfectRounds },
    { id: "perfect_run", cat: "accuracy", name: "全优对话", icon: "🌟",
      desc: "一次对话 6 轮以上，且每轮都不低于 80 分", goal: 1,
      hidden: true,
      progress: () => state.counters.longPerfect },
    { id: "clean_once", cat: "accuracy", name: "干净利落", icon: "🧊",
      desc: "拿到一次「干净利落」评级", goal: 1,
      progress: () => state.counters.cleanRatings },
    { id: "clean_10", cat: "accuracy", name: "稳定输出", icon: "📐",
      desc: "累计 10 次「干净利落」评级", goal: 10,
      progress: () => state.counters.cleanRatings },

    /* -------- vocab 生词本 -------- */
    { id: "vocab_10", cat: "vocab", name: "生词启程", icon: "📗",
      desc: "生词本收集满 10 个词", goal: 10,
      progress: () => vocabCount() },
    { id: "vocab_50", cat: "vocab", name: "词汇过半", icon: "📘",
      desc: "生词本收集满 50 个词", goal: 50,
      progress: () => vocabCount() },
    { id: "vocab_200", cat: "vocab", name: "博闻强记", icon: "📚",
      desc: "生词本收集满 200 个词", goal: 200,
      progress: () => vocabCount() },
    { id: "srs_10", cat: "vocab", name: "复习达人", icon: "🧠",
      desc: "SRS 复习累计答对 10 个词", goal: 10,
      progress: () => state.counters.srsCorrect },

    /* -------- explore 探索 -------- */
    { id: "explore_all", cat: "explore", name: "环游地球", icon: "🧭",
      desc: "把 14 个场景全部走一遍", goal: SCENE_IDS.length,
      progress: () => Object.keys(state.sceneStats).filter(id => num(state.sceneStats[id].plays) > 0).length },
    { id: "lv1_all", cat: "explore", name: "生存通关", icon: "🛡️",
      desc: "完成全部 Lv1 生存英语场景", goal: SCENE_IDS.filter(id => SCENE_META[id].diff === 1).length,
      progress: () => Object.keys(state.sceneStats).filter(id =>
        num(state.sceneStats[id].plays) > 0 && num(state.sceneStats[id].diff, SCENE_META[id].diff) === 1).length },
    { id: "country_all", cat: "explore", name: "五洲足迹", icon: "🌍",
      desc: "解锁所有国家的场景", goal: new Set(SCENE_IDS.map(id => SCENE_META[id].country)).size,
      hidden: true,
      progress: () => new Set(Object.keys(state.sceneStats)
        .filter(id => num(state.sceneStats[id].plays) > 0)
        .map(id => state.sceneStats[id].country || SCENE_META[id].country)).size },

    /* -------- shadow 跟读 -------- */
    { id: "shadow_90", cat: "shadow", name: "声情并茂", icon: "🎧",
      desc: "跟读相似度达到 90%", goal: 90,
      progress: () => state.counters.shadowBest },
    { id: "shadow_20", cat: "shadow", name: "磨嘴达人", icon: "🗣️",
      desc: "累计完成 20 次跟读练习", goal: 20,
      progress: () => state.counters.shadowCount },

    /* -------- streak 连续天数 -------- */
    { id: "streak_3", cat: "streak", name: "三日连击", icon: "🔥",
      desc: "连续练习 3 天", goal: 3,
      progress: () => currentStreak() },
    { id: "streak_7", cat: "streak", name: "一周不断", icon: "📅",
      desc: "连续练习 7 天", goal: 7,
      progress: () => currentStreak() },
    { id: "streak_30", cat: "streak", name: "月度达人", icon: "🏆",
      desc: "连续练习 30 天", goal: 30,
      progress: () => currentStreak() }
  ];

  const CAT_NAMES = {
    practice: "坚持练习", accuracy: "精准表达", vocab: "生词积累",
    explore: "场景探索", shadow: "跟读训练", streak: "连续打卡"
  };

  /* 计算全部成就的当前进度（带 done 标记） */
  function evalAchievements() {
    return DEFS.map(d => {
      const goal = num(d.goal, 1);
      let progress = 0;
      try { progress = Math.max(0, Math.round(num(d.progress(), 0))); } catch (e) { progress = 0; }
      progress = clamp(progress, 0, Math.max(goal, 0) * 4);   // 允许超额显示
      return {
        id: d.id, name: d.name, desc: d.desc, icon: d.icon, cat: d.cat,
        goal, target: goal, progress, done: progress >= goal,
        hidden: !!d.hidden
      };
    });
  }

  /* ================= 记录一次练习 ================= */
  function recordSession(payload) {
    const p = payload && typeof payload === "object" ? payload : {};
    const now = Date.now();
    const rating = ratingOf(p);

    const sceneId = String(p.sceneId || "");
    const meta = sceneMeta(sceneId);
    const avg = clamp(Math.round(num(p.avg, 0)), 0, 100);
    const attempts = Math.max(0, num(p.attempts, 0));
    const durationMs = Math.max(0, num(p.durationMs, 0));
    const questDone = !!p.questDone;
    const scores = Array.isArray(p.scores) ? p.scores.map(x => clamp(num(x), 0, 100)) : [];
    const rounds = Math.max(1, num(p.rounds, scores.length || 4));

    /* ---- 会话流水 ---- */
    state.sessions.push({
      ts: now, sceneId, avg, rating: rating.key, questDone, durationMs
    });
    if (state.sessions.length > 500) state.sessions.splice(0, state.sessions.length - 500);

    /* ---- 场景统计 ---- */
    const st = state.sceneStats[sceneId] || {
      plays: 0, bestAvg: 0, lastAvg: 0, rating: null, totalMs: 0,
      diff: meta.diff, name: meta.name, country: meta.country, flag: meta.flag
    };
    st.plays += 1;
    st.bestAvg = Math.max(st.bestAvg, avg);
    st.lastAvg = avg;
    st.rating = rating.key;                 // 记录最近一次评级
    st.totalMs += durationMs;
    st.diff = meta.diff; st.name = meta.name;
    st.country = meta.country; st.flag = meta.flag;
    state.sceneStats[sceneId] = st;

    /* ---- 计数器 ---- */
    const c = state.counters;
    c.sessions += 1;
    c.totalScore += avg;
    c.perfectRounds += scores.filter(x => x >= 100).length;
    if (attempts === 0) c.noRetryWins += 1;
    if (rating.key === "clean") c.cleanRatings += 1;
    // 一次对话 6 轮以上且每轮 ≥ 80
    if (rounds >= 6 && scores.length >= 6 && scores.every(x => x >= 80)) c.longPerfect += 1;

    c.shadowBest = Math.max(c.shadowBest, num(p.shadowBest, 0));
    c.shadowCount += Math.max(0, num(p.shadowCount, 0));
    c.srsCorrect += Math.max(0, num(p.srsCorrect, 0));
    if (p.keyboardOnly) c.keyboardSessions += 1;
    if (p.aiUsed) c.aiSessions += 1;
    c.vocabAdded += Math.max(0, num(p.vocabAdded, 0));

    /* ---- 解锁成就 ---- */
    const unlockedNow = [];
    const ts = Date.now();
    for (const a of evalAchievements()) {
      if (a.done && !state.unlocked[a.id]) {
        state.unlocked[a.id] = ts;
        unlockedNow.push(a);
      }
    }
    if (unlockedNow.length && !state.unlockedAt) state.unlockedAt = ts;

    /* ---- 最长连续天数 ---- */
    c.bestStreak = Math.max(num(c.bestStreak, 0), currentStreak());

    save();
    return { unlocked: unlockedNow, rating };
  }

  /* ================= 总体统计 ================= */
  function buildStats() {
    const c = state.counters;
    const sessions = num(c.sessions, 0);
    const totalMs = Object.values(state.sceneStats).reduce((a, v) => a + num(v.totalMs), 0);
    const totalMinutes = Math.round(totalMs / 60000);
    const avgScore = sessions ? Math.round(num(c.totalScore, 0) / sessions) : 0;

    // 最佳场景（按最高平均分）
    let bestScene = null;
    for (const id of Object.keys(state.sceneStats)) {
      const v = state.sceneStats[id];
      if (!bestScene || num(v.bestAvg) > num(bestScene.bestAvg)) {
        bestScene = { id, name: v.name || SCENE_META[id]?.name || id, avg: num(v.bestAvg), plays: num(v.plays) };
      }
    }

    // 各难度完成情况
    const diffStat = {};
    for (const id of Object.keys(state.sceneStats)) {
      const v = state.sceneStats[id];
      const d = num(v.diff, SCENE_META[id]?.diff || 1);
      if (!diffStat[d]) diffStat[d] = { diff: d, name: DIFF_NAMES[d] || `Lv${d}`, done: 0, total: 0, plays: 0, avgSum: 0 };
      if (num(v.plays) > 0) diffStat[d].done += 1;
      diffStat[d].plays += num(v.plays);
      diffStat[d].avgSum += num(v.lastAvg);
    }
    // 统计每个难度的场景总数
    for (const id of SCENE_IDS) {
      const d = SCENE_META[id].diff;
      if (!diffStat[d]) diffStat[d] = { diff: d, name: DIFF_NAMES[d] || `Lv${d}`, done: 0, total: 0, plays: 0, avgSum: 0 };
    }
    const byDiff = Object.values(diffStat).sort((a, b) => a.diff - b.diff).map(d => ({
      diff: d.diff,
      name: d.name,
      done: d.done,
      total: SCENE_IDS.filter(id => SCENE_META[id].diff === d.diff).length,
      plays: d.plays,
      avg: d.plays ? Math.round(d.avgSum / d.plays) : 0
    }));

    const achs = evalAchievements();
    const unlockedCount = Object.keys(state.unlocked).length;

    return {
      sessions,
      totalMs,
      totalMinutes,
      totalTimeText: totalMinutes >= 60
        ? `${Math.floor(totalMinutes / 60)} 小时 ${totalMinutes % 60} 分`
        : `${totalMinutes} 分钟`,
      avgScore,
      bestScene,
      streak: currentStreak(),
      bestStreak: Math.max(num(c.bestStreak, 0), currentStreak()),
      activeDays: activeDays().length,
      unlockedCount,
      achievementTotal: DEFS.length,
      achievementPercent: DEFS.length ? Math.round(unlockedCount / DEFS.length * 100) : 0,
      scenesPlayed: Object.keys(state.sceneStats).filter(id => num(state.sceneStats[id].plays) > 0).length,
      scenesTotal: SCENE_IDS.length,
      countries: new Set(Object.keys(state.sceneStats)
        .filter(id => num(state.sceneStats[id].plays) > 0)
        .map(id => state.sceneStats[id].country || SCENE_META[id]?.country).filter(Boolean)).size,
      countriesTotal: new Set(SCENE_IDS.map(id => SCENE_META[id].country)).size,
      vocabCount: vocabCount(),
      counters: { ...c },
      byDiff,
      achievements: achs
    };
  }

  /* ================= 统计面板 HTML ================= */
  /* 面板内联定义配色变量，保证脱离页面主题也能正常阅读 */
  const PANEL_VARS = "--ink:#e9effc;--dim:#93a3c4;--faint:#5d6c8a;--line:rgba(140,170,230,.16)";

  function ratingColor(key) {
    return key === "clean" ? "#4ade80" : key === "precise" ? "#38bdf8" : "#fbbf24";
  }

  function fmtDate(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const p = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function panelHtml(scenes) {
    const list = sceneList(scenes);
    const st = buildStats();
    const achs = st.achievements;

    /* ---- 总览 ---- */
    const overview = [
      { k: "练习次数", v: `${st.sessions} 次` },
      { k: "总时长", v: st.totalTimeText },
      { k: "平均分", v: st.avgScore ? `${st.avgScore} 分` : "--" },
      { k: "连续天数", v: `${st.streak} 天` },
      { k: "已解锁成就", v: `${st.unlockedCount}/${st.achievementTotal}` },
      { k: "探索场景", v: `${st.scenesPlayed}/${st.scenesTotal}` }
    ].map(o => `<div style="background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:12px;padding:10px 12px;">
        <div style="font-size:11px;color:var(--faint);letter-spacing:.04em;">${o.k}</div>
        <div style="font-size:17px;font-weight:700;color:var(--ink);margin-top:3px;font-variant-numeric:tabular-nums;">${escapeHtml(o.v)}</div>
      </div>`).join("");

    /* ---- 成就墙（按分类分组） ---- */
    const byCat = {};
    achs.forEach(a => { (byCat[a.cat] = byCat[a.cat] || []).push(a); });
    const achBlocks = Object.keys(CAT_NAMES).filter(c => byCat[c]).map(cat => {
      const cards = byCat[cat].map(a => {
        const on = !!state.unlocked[a.id];
        const pct = clamp(Math.round(a.progress / Math.max(a.target, 1) * 100), 0, 100);
        const unlockedAt = state.unlocked[a.id];
        // 隐藏成就：解锁前只显示占位文案
        const showName = on || !a.hidden ? a.name : "神秘成就";
        const showDesc = on || !a.hidden ? a.desc : "达成条件尚未公开，解锁后揭晓";
        return `<div style="background:${on ? "rgba(94,160,255,.09)" : "rgba(255,255,255,.03)"};border:1px solid ${on ? "rgba(94,160,255,.34)" : "var(--line)"};border-radius:12px;padding:10px 11px;opacity:${on ? 1 : .55};">
            <div style="display:flex;align-items:center;gap:7px;">
              <span style="font-size:20px;line-height:1;">${on ? escapeHtml(a.icon) : "🔒"}</span>
              <b style="font-size:13.5px;color:var(--ink);">${escapeHtml(showName)}</b>
            </div>
            <div style="font-size:11.5px;color:var(--dim);line-height:1.55;margin-top:5px;">${escapeHtml(showDesc)}</div>
            <div style="height:4px;border-radius:3px;background:rgba(255,255,255,.09);margin-top:8px;overflow:hidden;">
              <i style="display:block;height:100%;width:${pct}%;background:${on ? "linear-gradient(90deg,#5ea0ff,#6ff0d0)" : "#5d6c8a"};"></i>
            </div>
            <div style="font-size:10.5px;color:var(--faint);margin-top:5px;display:flex;justify-content:space-between;gap:6px;">
              <span>${a.progress}/${a.target}</span>
              <span>${on ? "已解锁 · " + escapeHtml(fmtDate(unlockedAt)) : "未解锁"}</span>
            </div>
          </div>`;
      }).join("");
      return `<div style="margin-top:14px;">
          <div style="font-size:12px;color:var(--dim);letter-spacing:.08em;margin-bottom:8px;">${CAT_NAMES[cat] || cat}</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:9px;">${cards}</div>
        </div>`;
    }).join("");

    /* ---- 场景记录 ---- */
    const sceneRows = list.map(sc => {
      const id = sc.id;
      const s = state.sceneStats[id] || null;
      const meta = sceneMeta(id, list);
      const plays = s ? num(s.plays) : 0;
      const best = s ? num(s.bestAvg) : 0;
      const rk = s ? s.rating : null;
      const rc = rk ? ratingColor(rk) : "#5d6c8a";
      return `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:rgba(255,255,255,.03);${plays ? "" : "opacity:.5"};">
          <span style="font-size:17px;">${escapeHtml(meta.icon)}</span>
          <div style="flex:1;min-width:0;">
            <div style="font-size:13px;color:var(--ink);font-weight:600;">${escapeHtml(meta.name)}</div>
            <div style="font-size:10.5px;color:var(--faint);">${escapeHtml(meta.flag)} ${escapeHtml(meta.country)} · Lv${meta.diff} ${escapeHtml(DIFF_NAMES[meta.diff] || "")}</div>
          </div>
          <div style="text-align:right;font-size:11.5px;color:var(--dim);white-space:nowrap;">
            <div>练习 ${plays} 次</div>
            <div>最佳 ${best ? best + " 分" : "--"}</div>
          </div>
          <span style="font-size:10.5px;padding:2px 8px;border-radius:99px;color:${rc};border:1px solid ${rc}55;background:${rc}18;white-space:nowrap;">${rk ? RATING_LABEL[rk] : "未评级"}</span>
        </div>`;
    }).join("");

    /* ---- 评级历史 ---- */
    const recent = state.sessions.slice(-12).reverse();
    const historyRows = recent.length ? recent.map(s => {
      const meta = sceneMeta(s.sceneId, list);
      const rc = ratingColor(s.rating);
      return `<div style="display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--dim);padding:5px 0;border-bottom:1px solid var(--line);">
          <span style="font-family:ui-monospace,monospace;color:var(--faint);">${escapeHtml(fmtDate(s.ts))}</span>
          <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink);">${escapeHtml(meta.name)}</span>
          <span style="color:${rc};font-weight:600;">${RATING_LABEL[s.rating] || "—"}</span>
          <span style="font-variant-numeric:tabular-nums;color:var(--ink);width:34px;text-align:right;">${num(s.avg)} 分</span>
        </div>`;
    }).join("") : `<div style="font-size:12px;color:var(--faint);padding:10px 0;">还没有练习记录，去大厅走一趟吧。</div>`;

    return `
<div style="${PANEL_VARS}font-family:'Segoe UI','PingFang SC','Microsoft YaHei',system-ui,sans-serif;color:var(--ink);font-size:14px;line-height:1.5;">
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:9px;">${overview}</div>
  <div style="margin-top:18px;">${achBlocks}</div>
  <div style="margin-top:18px;">
    <div style="font-size:12px;color:var(--dim);letter-spacing:.08em;margin-bottom:8px;">场景记录</div>
    <div style="display:flex;flex-direction:column;gap:7px;">${sceneRows}</div>
  </div>
  <div style="margin-top:18px;">
    <div style="font-size:12px;color:var(--dim);letter-spacing:.08em;margin-bottom:6px;">评级历史</div>
    <div>${historyRows}</div>
  </div>
</div>`;
  }

  /* ================= 对外 API ================= */
  load();

  return {
    load,
    recordSession,
    rating: ratingOf,
    reset() {
      state = blankState();
      save();
      return state;
    },
    panelHtml,
    get stats() { return buildStats(); },
    get achievements() { return evalAchievements(); },
    get unlocked() { return Object.keys(state.unlocked); },
    isUnlocked(id) { return !!state.unlocked[id]; }
  };
})();

window.Progress = Progress;
