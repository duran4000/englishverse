/* =====================================================================
 * EnglishVerse · 主逻辑
 * 大厅 / 场景传送 / 对话循环 / 实时教练 / 成长与存档
 * ===================================================================== */

const Game = (() => {

  const SAVE_KEY = "englishverse.save.v2";
  const VOCAB_KEY = "englishverse.vocab.v1";
  const SET_KEY = "englishverse.settings.v1";

  /* ---------------- 难度调优（角色扮演强度随难度变化） ---------------- */
  const DIFF_TUNE = {
    1: { rate: 0.86, showZh: true, hint: "full", maxTry: 3, label: "Lv1 · 生存英语" },
    2: { rate: 0.92, showZh: true, hint: "full", maxTry: 3, label: "Lv2 · 日常生活" },
    3: { rate: 1.0, showZh: false, hint: "first", maxTry: 2, label: "Lv3 · 社交闲聊" },
    4: { rate: 1.06, showZh: false, hint: "first", maxTry: 2, label: "Lv4 · 职场沟通" },
    5: { rate: 1.12, showZh: false, hint: "keyword", maxTry: 1, label: "Lv5 · 高阶表达" }
  };
  const tune = () => DIFF_TUNE[(G.scene && G.scene.diff) || 1] || DIFF_TUNE[1];

  /* ---------------- 状态 ---------------- */
  const G = {
    sceneId: null, scene: null, npc: null, npcIndex: 0,
    step: 0, attempts: 0, roundScores: [], learned: new Set(),
    xp: 0, level: 1, coins: 0, fluency: null, streak: 0, lastDay: null, best: {},
    busy: false, dialogue: false, near: null,
    countryFilter: "all", vocab: [],
    quest: null, questIndex: 0, questDone: false,
    evalToken: 0, panelRound: 0, paused: false
  };

  let micLocked = true;
  let typeOpen = false;
  let review = null;
  let advanceTimer = null;
  let advanceDueAt = 0;      // 对话推进计时器的到期时刻（冻结停表用）
  let pendingNext = false;
  let shadow = { active: false, text: "" };
  let shadowTimer = null;
  let shadowStopTimer = null;
  let shadowStopDueAt = 0;   // 跟读超时计时器的到期时刻（冻结停表用）

  /* ---------------- 用户设置（设置面板持久化） ---------------- */
  const SET = {
    voiceEngine: "auto",   // auto | webspeech | local
    sens: 1.0,
    vol: 1.0,
    musicVol: 0.7,
    view: "third",       // third | first（视角）
    quality: "auto",
    asrModel: "onnx-community/whisper-base"
  };
  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SET_KEY) || "{}");
      if (raw && typeof raw === "object") Object.assign(SET, raw);
    } catch (e) { /* 忽略损坏设置 */ }
    if (window.ASR && typeof SET.asrModel === "string") ASR.setModel(SET.asrModel);
    return SET;
  }
  function saveSettings() {
    try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) { /* ignore */ }
  }
  function applySettings() {
    if (window.World && World.engine) {
      const eng = World.engine;
      if (!eng.frozen) {
        // 手机/核显等带不动时自动降档：高/中/低 只是「最高档位」，不冻结自适应
        eng.autoQuality = true;
        if (SET.quality === "auto") eng.setQuality(2);
        else eng.setQuality(parseInt(SET.quality, 10) || 0);
      }
      if (World.player && World.player.setSensitivity) World.player.setSensitivity(SET.sens);
      if (World.player && World.player.setView) applyView(SET.view);
    }
    if (window.Sound) Sound.setVolume(SET.vol);
    if (window.Music) Music.setVolume(SET.musicVol);
  }

  /* 视角切换（第三人称 / 第一人称）：统一入口，UI 与快捷键共用 */
  function applyView(v) {
    if (!World.player || !World.player.setView) return "third";
    const cur = World.player.setView(v);
    const sel = $("#setView"); if (sel) sel.value = cur;
    document.body.classList.toggle("fp", cur === "first");
    return cur;
  }

  /* ---------------- 语音会话统计（供评级 / 成就） ---------------- */
  const sess = { start: 0, failAttempts: 0, shadowCount: 0, shadowBest: 0, usedVoice: false, usedKeyboard: false, aiUsed: false, vocabAdded: 0 };

  /* 本地语音识别会话 */
  const voice = { mode: "webspeech", recording: false, handle: null, starting: false, releaseQueued: false };
  function effectiveVoice() {
    const s = SET.voiceEngine;
    if (s === "local") return Mic.isSupported() ? "local" : (Speech.listenSupported ? "webspeech" : "keyboard");
    if (s === "webspeech") return Speech.listenSupported ? "webspeech" : "keyboard";
    if (window.ASR && ASR.status === "ready") return "local";
    if (Speech.listenSupported) return "webspeech";
    return "keyboard";
  }
  function syncEngineChip() {
    const chip = $("#chipASR");
    if (!chip) return;
    const m = effectiveVoice();
    chip.classList.toggle("local", m === "local");
    chip.textContent = m === "local" ? "🎙️ 本地识别 · Whisper" : m === "webspeech" ? "🎙️ 云端识别" : "⌨️ 键盘输入";
  }
  async function ensureASR() {
    if (!window.ASR || !ASR.isSupported()) return false;
    if (ASR.status === "ready") return true;
    const prog = $("#asrProg"), st = $("#asrStatus");
    if (st) st.textContent = "正在加载本地模型（首次需下载，之后离线可用）…";
    const ok = await ASR.load(p => {
      const pct = Math.round((p.progress || 0) * 100);
      if (prog) prog.style.width = pct + "%";
      if (st && p.file) st.textContent = `下载模型 ${pct}% · ${p.file}`;
    });
    if (st) st.textContent = ok
      ? `本地识别就绪（${ASR.device === "webgpu" ? "WebGPU 加速" : "CPU 推理"}）· 之后离线可用`
      : "模型加载失败：请检查网络后重试，或改用浏览器识别。";
    syncEngineChip();
    return ASR.status === "ready";
  }

  async function beginLocalListen() {
    if (voice.recording || voice.starting) return;
    voice.starting = true;
    const ok = await ensureASR();
    if (!ok) { voice.starting = false; toast("本地识别未就绪，已回退浏览器识别", 3200); return beginWebspeechListen(); }
    try {
      const handle = await Mic.start({
        onLevel: v => { const w = $("#micWave i"); if (w) w.style.width = Math.round(v * 100) + "%"; },
        onError: code => {
          voice.recording = false;
          voice.starting = false;
          el.mic.classList.remove("listening");
          el.mic.textContent = "🎙️ 按住说话";
          const w = $("#micWave i"); if (w) w.style.width = "0%";
          World.setListening(false);
          if (code === "not-allowed") toast("麦克风被拒绝：请允许麦克风权限，或改用键盘输入。");
          else toast("麦克风启动失败：" + code);
        }
      });
      voice.handle = handle;
      voice.starting = false;
      voice.recording = true;
      voice.mode = "local";
      sess.usedVoice = true;
      el.mic.classList.add("listening");
      el.mic.textContent = "🔴 松开识别";
      el.live.textContent = "正在录音…（松开后本地识别）";
      el.coachState.textContent = "本地 Whisper 听你说…";
      World.setListening(true);
      // 权限弹窗期间就已松手：立刻结束采集
      if (voice.releaseQueued) { voice.releaseQueued = false; finishLocalListen(); }
    } catch (e) {
      voice.starting = false;
      toast("录音启动失败，改用浏览器识别", 3000);
      beginWebspeechListen();
    }
  }

  async function finishLocalListen() {
    if (!voice.handle) return;
    const h = voice.handle;
    voice.handle = null;
    voice.recording = false;
    el.mic.classList.remove("listening");
    el.mic.textContent = "🎙️ 按住说话";
    World.setListening(false);
    let cap;
    try { cap = await h.stop(); } catch (e) { cap = null; }
    const w = $("#micWave i"); if (w) w.style.width = "0%";
    if (!cap || !cap.pcm || cap.pcm.length < 3200) {
      el.live.textContent = "…";
      toast("没听到声音，靠近麦克风再说一次。");
      return;
    }
    el.coachState.textContent = "本地识别中…";
    el.live.textContent = "识别中…";
    const r = await ASR.transcribe(cap.pcm, cap.sampleRate);
    if (!r || !r.text) {
      el.live.textContent = "…";
      el.coachState.textContent = "没听清，再试一次";
      return;
    }
    el.live.textContent = r.text;
    handleUtterance(r.text);
  }

  const SRS_DAYS = [0, 1, 3, 7, 21, 60];
  const MASTER_BOX = 4;

  /* ---------------- DOM ---------------- */
  const $ = s => document.querySelector(s);
  const el = {
    hudPlace: $("#hudPlace"),
    sceneList: $("#sceneList"), sceneBody: $("#sceneBody"), sceneCount: $("#sceneCount"),
    search: $("#searchInput"), countryTabs: $("#countryTabs"), hubTip: $("#hubTip"),
    lv: $("#statLevel"), xp: $("#statXp"), xpBar: $("#xpBar"),
    flu: $("#statFluency"), coin: $("#statCoin"), streak: $("#statStreak"), fps: $("#statFps"),
    placeTag: $("#placeTag"),
    objective: $("#objective"), objDiff: $("#objDiff"), objGoal: $("#objGoal"),
    objSteps: $("#objSteps"), objTip: $("#objTip"),
    near: $("#nearHint"), nearLabel: $("#nearLabel"),
    exit: $("#btnExit"), walk: $("#btnWalk"),
    talk: $("#talkLayer"),
    npcFace: $("#npcFace"), npcName: $("#npcName"), npcMeta: $("#npcMeta"),
    turnNow: $("#turnNow"), turnTotal: $("#turnTotal"), turnScore: $("#turnScore"),
    chat: $("#chat"), coachState: $("#coachState"), coachBody: $("#coachBody"),
    mic: $("#btnMic"), type: $("#btnType"), live: $("#liveText"),
    overlay: $("#overlay"), overlayCard: $("#overlayCard"),
    wipe: $("#wipe"), loading: $("#loading"), toast: $("#toast")
  };

  /* ---------------- 工具 ---------------- */
  /* 焦点在输入框 / 文本域里时，全局快捷键（空格开麦、V 切视角、E 交互等）必须让路，
     否则复习单词时连空格都打不出来 */
  function isTyping(e) {
    const t = e && e.target;
    return !!(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable));
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function locale() {
    return (G.scene && G.scene.locale) || "en-US";
  }

  function localeName(l) {
    const s = String(l || "en-US").toLowerCase();
    if (s.startsWith("en-gb")) return "英式口音";
    if (s.startsWith("en-au")) return "澳式口音";
    return "美式口音";
  }

  function npcGender(npc) {
    return /👩|👵|🧕|👰|👱‍♀️/.test((npc && npc.face) || "") ? "female" : "male";
  }

  function levelOf(xp) {
    let cur = LEVELS[0];
    for (const l of LEVELS) if (xp >= l.xp) cur = l;
    return cur;
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function dayDiff(a, b) {
    const p = s => new Date(s + "T00:00:00");
    return Math.round((p(a) - p(b)) / 86400000);
  }

  /* ---------------- 存档 ---------------- */
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        xp: G.xp, level: G.level, coins: G.coins, fluency: G.fluency,
        streak: G.streak, lastDay: G.lastDay, best: G.best
      }));
    } catch (e) { /* 隐私模式忽略 */ }
  }

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) Object.assign(G, JSON.parse(raw));
    } catch (e) { /* 忽略损坏存档 */ }
    G.learned = new Set();
    try {
      const v = JSON.parse(localStorage.getItem(VOCAB_KEY) || "[]");
      if (Array.isArray(v)) G.vocab = v.filter(x => x && x.en);
    } catch (e) { /* 忽略损坏生词本 */ }
    vocabNormalize();
  }

  /* ---------------- 单词本 · SRS 间隔重复 ---------------- */
  function saveVocab() {
    try { localStorage.setItem(VOCAB_KEY, JSON.stringify(G.vocab.slice(-400))); } catch (e) { /* 忽略 */ }
  }

  function vocabNormalize() {
    const now = Date.now();
    for (const v of G.vocab) {
      if (typeof v.box !== "number") v.box = 0;
      if (typeof v.due !== "number") v.due = v.box > 0 ? now + SRS_DAYS[Math.min(v.box, 5)] * 86400000 : now;
      if (typeof v.right !== "number") v.right = 0;
      if (typeof v.wrong !== "number") v.wrong = 0;
    }
  }

  function dueVocab() {
    const now = Date.now();
    return G.vocab.filter(v => (v.due || 0) <= now && v.box < 5);
  }
  function masteredCount() { return G.vocab.filter(v => v.box >= MASTER_BOX).length; }
  function dueLabel(v) {
    const now = Date.now();
    if (v.box >= MASTER_BOX) return "已掌握";
    if ((v.due || 0) <= now) return "待复习";
    const d = Math.ceil((v.due - now) / 86400000);
    return d <= 1 ? "明天复习" : `${d} 天后复习`;
  }
  function vocabByEn(en) { return G.vocab.find(v => v.en === en); }
  function normAns(s) {
    return String(s || "").toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/[^a-z0-9'\s]/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  function maskWord(en) {
    return String(en).split(/\s+/).map(w => {
      const core = w.replace(/[^A-Za-z']/g, "");
      if (core.length <= 1) return w;
      return core[0] + "_".repeat(Math.min(10, core.length - 1)) + w.slice(core.length);
    }).join(" ");
  }

  function addVocab(en, zh = "", silent = false) {
    const text = String(en || "").trim();
    if (!text) return false;
    if (G.vocab.some(v => v.en.toLowerCase() === text.toLowerCase())) return false;
    G.vocab.push({
      en: text, zh: String(zh || ""), scene: G.scene ? G.scene.id : "", ts: Date.now(),
      box: 0, due: Date.now(), right: 0, wrong: 0, last: 0
    });
    saveVocab();
    if (!silent) {
      toast(`已收入生词本：${text}`);
      if (window.Sound) Sound.sfx("pop");
    }
    return true;
  }

  function showVocab() {
    vocabNormalize();
    review = null;
    const now = Date.now();
    const due = dueVocab();
    const mastered = masteredCount();
    const items = G.vocab.slice().sort((a, b) => (a.due || 0) - (b.due || 0) || (b.ts || 0) - (a.ts || 0));
    const rows = items.length
      ? items.map(v => {
          const sc = v.scene && SCENE_INDEX.get(v.scene);
          const pips = `<span class="v-pips">${[0, 1, 2, 3, 4].map(i => `<u class="${i <= v.box ? "on" : ""}"></u>`).join("")}</span>`;
          return `<div class="vocab-item${(v.due || 0) <= now ? " due" : ""}">
            <div class="v-main">
              <div class="v-en">${escapeHtml(v.en)}${v.zh ? `<em>${escapeHtml(v.zh)}</em>` : ""}</div>
              <div class="v-scene">${pips}<span class="v-due">${dueLabel(v)}</span>${sc ? ` · ${escapeHtml(sc.flag || "")} ${escapeHtml(sc.name)}` : ""}${v.right ? ` · ✓${v.right}` : ""}</div>
            </div>
            <button class="ghost small v-say" data-en="${escapeHtml(v.en)}">🔊</button>
            <button class="ghost small v-del" data-en="${escapeHtml(v.en)}">✕</button>
          </div>`;
        }).join("")
      : `<div class="coach-empty" style="text-align:left">生词本还是空的。对话里没接住的关键词会自动收进来，教练面板的「＋生词本」也能手动收藏整句。</div>`;
    el.overlayCard.innerHTML = `
      <h3>📒 单词本 <span class="vocab-stat">共 ${G.vocab.length} 条 · 待复习 ${due.length} · 已掌握 ${mastered}</span></h3>
      <div class="sub">间隔重复（SRS）：答对一次就推远下次复习时间（1 → 3 → 7 → 21 天），答错会很快再出现。</div>
      <div class="vocab-list">${rows}</div>
      <div class="overlay-actions">
        ${items.length ? `<button class="primary" id="btnVocabReview">🧠 开始复习（${due.length || items.length}）</button>${due.length ? "" : `<button id="btnVocabReviewAll">复习全部</button>`}` : ""}
        ${items.length ? `<button id="btnVocabClear">清空</button>` : ""}
        <button class="${items.length ? "" : "primary"}" id="btnVocabClose">关闭</button>
      </div>`;
    el.overlay.classList.add("show");
    el.overlayCard.querySelectorAll(".v-say").forEach(b => {
      b.onclick = () => Speech.speak(b.dataset.en, { locale: locale(), rate: 0.9 });
    });
    el.overlayCard.querySelectorAll(".v-del").forEach(b => {
      b.onclick = () => {
        const low = b.dataset.en.toLowerCase();
        G.vocab = G.vocab.filter(v => v.en.toLowerCase() !== low);
        saveVocab();
        showVocab();
      };
    });
    const rev = $("#btnVocabReview");
    if (rev) rev.onclick = () => startReview(false);
    const revAll = $("#btnVocabReviewAll");
    if (revAll) revAll.onclick = () => startReview(true);
    const clr = $("#btnVocabClear");
    if (clr) clr.onclick = () => { G.vocab = []; saveVocab(); showVocab(); };
    $("#btnVocabClose").onclick = () => { review = null; closeOverlay(); };
  }

  /* ---------------- SRS 复习流程 ---------------- */
  function startReview(all = false) {
    vocabNormalize();
    if (!G.vocab.length) { showVocab(); return; }
    let queue = all ? G.vocab.slice() : dueVocab();
    if (!queue.length) queue = G.vocab.slice();
    queue.sort((a, b) => (a.box || 0) - (b.box || 0) || (a.ts || 0) - (b.ts || 0));
    review = {
      queue: queue.map(v => v.en), idx: 0, good: 0, bad: 0,
      retried: new Set(), locked: false
    };
    el.overlay.classList.add("show");
    renderReview();
  }

  function renderReview() {
    if (!review) return showVocab();
    if (review.idx >= review.queue.length) return renderReviewDone();
    const v = vocabByEn(review.queue[review.idx]);
    if (!v) { review.idx++; return renderReview(); }
    const promptZh = v.zh
      ? `<div class="rv-prompt"><div class="rv-lbl">看中文，拼出英文</div><div class="rv-zh">${escapeHtml(v.zh)}</div></div>`
      : `<div class="rv-prompt"><div class="rv-lbl">听发音 / 看提示，拼出这个表达</div><div class="rv-hint">${escapeHtml(maskWord(v.en))}</div></div>`;
    const pct = Math.round((review.idx / review.queue.length) * 100);
    el.overlayCard.innerHTML = `
      <div class="rv-head">
        <h3>🧠 间隔复习</h3>
        <span class="rv-prog">${review.idx + 1} / ${review.queue.length}</span>
      </div>
      <div class="rv-bar"><u style="width:${pct}%"></u></div>
      ${promptZh}
      <div class="rv-play-row">
        <button class="ghost small" id="rvPlay">🔊 听发音</button>
        <button class="ghost small" id="rvReveal">看答案</button>
        <span class="rv-box">掌握度 ${"●".repeat(v.box || 0) + "○".repeat(Math.max(0, 5 - (v.box || 0)))}</span>
      </div>
      <div class="rv-input-row">
        <input id="rvInput" type="text" placeholder="输入英文，回车检查…" autocomplete="off" spellcheck="false" />
        <button class="primary" id="rvSubmit">检查</button>
      </div>
      <div class="rv-feedback" id="rvFeedback"></div>
      <div class="overlay-actions">
        <button id="rvQuit">退出复习</button>
        <button id="rvBackVocab">返回单词本</button>
      </div>`;
    review.locked = false;
    const input = $("#rvInput");
    const play = () => Speech.speak(v.en, { locale: locale(), rate: 0.85, gender: npcGender(G.npc) });
    if (!v.zh) play();
    $("#rvPlay").onclick = play;
    $("#rvReveal").onclick = () => { if (review && !review.locked) checkReview("", true); };
    $("#rvSubmit").onclick = () => checkReview(input.value || "", false);
    input.onkeydown = e => { if (e.key === "Enter") checkReview(input.value || "", false); };
    $("#rvQuit").onclick = () => { review = null; closeOverlay(); };
    $("#rvBackVocab").onclick = () => { review = null; showVocab(); };
    setTimeout(() => { try { input.focus(); } catch (e) { /* ignore */ } }, 40);
  }

  function checkReview(raw, reveal) {
    if (!review || review.locked) return;
    const v = vocabByEn(review.queue[review.idx]);
    if (!v) { review.idx++; return renderReview(); }
    const correct = !reveal && raw && normAns(raw) === normAns(v.en);
    const now = Date.now();
    const fb = $("#rvFeedback");
    const lockUi = () => {
      review.locked = true;
      ["#rvInput", "#rvSubmit", "#rvReveal"].forEach(sel => {
        const n = el.overlayCard.querySelector(sel);
        if (n) n.disabled = true;
      });
    };
    if (correct) {
      v.box = Math.min(5, (v.box || 0) + 1);
      v.right = (v.right || 0) + 1;
      v.last = now;
      v.due = now + SRS_DAYS[Math.min(v.box, 5)] * 86400000;
      review.good++;
      saveVocab();
      if (window.Sound) Sound.sfx("coin");
      if (fb) fb.innerHTML = `<span class="ok">✓ 正确</span> · <code>${escapeHtml(v.en)}</code>${v.box >= 5 ? " · 已掌握 🎉" : ` · 下次：${SRS_DAYS[v.box]} 天后`}`;
      lockUi();
      setTimeout(() => { if (review) { review.idx++; renderReview(); } }, 850);
    } else {
      v.box = Math.max(0, (v.box || 0) - 1);
      v.wrong = (v.wrong || 0) + 1;
      v.last = now;
      v.due = now + 10 * 60 * 1000;
      review.bad++;
      saveVocab();
      if (window.Sound) Sound.sfx("fail");
      if (!review.retried.has(v.en)) { review.retried.add(v.en); review.queue.push(v.en); }
      if (fb) fb.innerHTML = `<span class="bad">✗ ${reveal ? "已看答案" : "答错了"}</span> · 正确答案：<code>${escapeHtml(v.en)}</code><br><span class="rv-retry">这一条会排到本轮末尾再考一次</span>`;
      lockUi();
      setTimeout(() => { if (review) { review.idx++; renderReview(); } }, 1800);
    }
  }

  function renderReviewDone() {
    const total = review.good + review.bad;
    const acc = total ? Math.round((review.good / total) * 100) : 0;
    const xpGain = review.good * 3 + (acc >= 80 && review.good > 0 ? 5 : 0);
    if (xpGain > 0) { G.xp += xpGain; save(); updateHud(); }
    if (window.Sound) Sound.sfx(xpGain > 0 ? "success" : "fail");
    const dueLeft = dueVocab().length;
    el.overlayCard.innerHTML = `
      <h3>${acc >= 80 ? "复习很扎实！" : acc >= 50 ? "复习完成" : "还需要多过几遍"}</h3>
      <div class="sub">间隔重复会把记住的词越推越远（1 → 3 → 7 → 21 天），忘掉的词会在 10 分钟后再次出现。</div>
      <div class="res-row"><span>答对</span><b>${review.good}</b></div>
      <div class="res-row"><span>答错 / 看答案</span><b>${review.bad}</b></div>
      <div class="res-row"><span>正确率</span><b>${acc}%</b></div>
      <div class="res-row"><span>经验</span><b class="up">+${xpGain} XP</b></div>
      <div class="res-row"><span>仍待复习</span><b>${dueLeft}</b></div>
      <div class="overlay-actions">
        <button id="rvAgainAll">再复习全部</button>
        <button class="primary" id="rvBackList">返回单词本</button>
      </div>`;
    review = null;
    $("#rvAgainAll").onclick = () => startReview(true);
    $("#rvBackList").onclick = () => showVocab();
  }

  /* ---------------- HUD ---------------- */
  function updateHud() {
    const lv = levelOf(G.xp);
    G.level = lv.lv;
    el.lv.textContent = lv.lv;
    el.xp.textContent = G.xp;
    const next = LEVELS.find(l => l.xp > G.xp);
    const pct = next ? Math.min(100, ((G.xp - lv.xp) / (next.xp - lv.xp)) * 100) : 100;
    el.xpBar.style.width = pct + "%";
    el.flu.textContent = G.fluency == null ? "--" : G.fluency;
    el.coin.textContent = G.coins;
    el.streak.textContent = G.streak;

    if (G.scene) {
      el.hudPlace.textContent = `${G.scene.flag} ${G.scene.country} · ${G.scene.place} · ${G.scene.name} · 🗣 ${localeName(G.scene.locale)}`;
    } else {
      el.hudPlace.textContent = "🌍 英语宇宙 · 大厅";
    }
  }

  /* ---------------- 大厅侧栏 ---------------- */
  function renderCountryTabs() {
    if (!el.countryTabs) return;
    const countries = [];
    for (const s of SCENES) {
      if (!countries.some(c => c.country === s.country)) countries.push({ country: s.country, flag: s.flag || "📍" });
    }
    const tabs = [{ v: "all", label: `🌍 全部 ${SCENES.length}` }, ...countries.map(c => ({ v: c.country, label: `${c.flag} ${c.country}` }))];
    el.countryTabs.innerHTML = tabs.map(t =>
      `<button class="ctab${G.countryFilter === t.v ? " on" : ""}" data-country="${escapeHtml(t.v)}">${escapeHtml(t.label)}</button>`
    ).join("");
    el.countryTabs.querySelectorAll("[data-country]").forEach(b => {
      b.onclick = () => { G.countryFilter = b.dataset.country; renderSidebar(); };
    });
  }

  function renderSidebar() {
    renderCountryTabs();
    const q = (el.search.value || "").trim().toLowerCase();
    let found = 0;
    const html = DIFFICULTIES.map(d => {
      const items = SCENES.filter(s => {
        if (s.diff !== d.n) return false;
        if (G.countryFilter !== "all" && s.country !== G.countryFilter) return false;
        if (!q) return true;
        const npc = s.npcs[0];
        const hay = `${s.name} ${s.en} ${s.place} ${s.country} ${s.desc} ${s.goal} ${npc.name} ${npc.role}`.toLowerCase();
        return hay.includes(q);
      });
      if (!items.length) return "";
      found += items.length;
      const stars = "★".repeat(d.n) + "☆".repeat(5 - d.n);
      const cards = items.map(s => {
        const done = G.best[s.id] != null ? " done" : "";
        return `
          <div class="scene-item${done}" style="--c:${d.color}" data-scene="${s.id}">
            <div class="si-icon">${s.icon}</div>
            <div class="si-main">
              <div class="si-name">${escapeHtml(s.name)}<em>${escapeHtml(s.en)}</em></div>
              <div class="si-desc">${s.flag || ""} ${escapeHtml(s.country)} · ${escapeHtml(s.desc)}</div>
            </div>
            <div class="si-go">进入 →</div>
          </div>`;
      }).join("");
      return `
        <div class="diff-group" style="--c:${d.color}">
          <div class="diff-head">
            <span class="stars">${stars}</span>
            <b>${d.name}</b>
            <em>${d.en}</em>
          </div>
          ${cards}
        </div>`;
    }).join("");

    el.sceneCount.textContent = found;
    el.sceneBody.innerHTML = html || `<div class="sel-empty">没有匹配的场景。<br>换个关键词或国家试试，比如 coffee、面试、海滩。</div>`;

    el.sceneBody.querySelectorAll("[data-scene]").forEach(node => {
      node.onclick = () => enterScene(node.dataset.scene);
    });
  }

  /* ---------------- 转场 ---------------- */
  function travel(text, fn) {
    el.wipe.innerHTML = `<div class="wipe-txt">${escapeHtml(text)}</div>`;
    el.wipe.classList.add("on");
    setTimeout(async () => {
      await fn();
      setTimeout(() => el.wipe.classList.remove("on"), 340);
    }, 460);
  }

  function toast(msg, ms = 2600) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.toast.classList.remove("show"), ms);
  }

  function showPlace(sc) {
    el.placeTag.querySelector("b").textContent = sc.name;
    el.placeTag.querySelector("span").textContent = `${sc.en} · ${sc.place}`;
    el.placeTag.classList.add("show");
    clearTimeout(showPlace._t);
    showPlace._t = setTimeout(() => el.placeTag.classList.remove("show"), 4200);
  }

  /* ---------------- 任务面板 ---------------- */
  function showObjective() {
    if (!G.scene) return;
    const t = tune();
    el.objDiff.textContent = t.label;
    el.objGoal.textContent = G.scene.goal;
    el.objTip.textContent = t.showZh
      ? "WASD 走动 · 点击画面锁定鼠标后移动转向 · 走到角色前按 E 交谈（本难度带中文提示）"
      : "WASD 走动 · 点击画面锁定鼠标后移动转向 · 走到角色前按 E 交谈（全英文模式，没有中文提示）";
    renderObjectiveSteps();
  }

  function renderObjectiveSteps() {
    if (G.quest) {
      el.objSteps.innerHTML = G.quest.map((q, i) => {
        const cls = i < G.questIndex ? "done" : i === G.questIndex ? "cur" : "";
        return `<li class="${cls}"><b>${i < G.questIndex ? "✓" : i + 1}</b><span>${escapeHtml(q.text)}</span></li>`;
      }).join("");
      return;
    }
    const steps = (G.npc && G.npc.script) || [];
    el.objSteps.innerHTML = steps.map((s, i) => {
      const cls = i < G.step ? "done" : i === G.step ? "cur" : "";
      const txt = escapeHtml(String(s.zh || s.npc || "").slice(0, 36));
      return `<li class="${cls}"><b>${i < G.step ? "✓" : i + 1}</b><span>${txt}</span></li>`;
    }).join("");
  }

  /* ---------------- 场景任务链 ---------------- */
  function questStep() {
    return (G.quest && G.questIndex < G.quest.length) ? G.quest[G.questIndex] : null;
  }

  /** 刷新世界空间目标标记：任务目标 / 未完成任务时的第一位角色 / 任务完成则隐藏 */
  function refreshTarget() {
    if (!G.scene) return;
    const qs = questStep();
    if (G.questDone) { World.setTarget(-1); return; }
    World.setTarget(qs && typeof qs.npc === "number" ? qs.npc : 0);
  }

  function advanceQuest(pred) {
    const qs = questStep();
    if (!qs || !pred(qs)) return false;
    G.questIndex++;
    World.advanceStep(G.questIndex);
    const nq = questStep();
    World.setTarget(nq && typeof nq.npc === "number" ? nq.npc : -1);
    renderObjectiveSteps();
    if (window.Sound) Sound.sfx("quest");
    if (G.questIndex >= G.quest.length) {
      G.questDone = true;
      World.setTarget(-1);
      toast("🏆 任务完成：" + G.scene.goal, 3600);
    } else {
      toast("✅ " + (qs.doneToast || ("任务推进：" + questStep().text)), 3400);
    }
    return true;
  }

  function tryInteract(it) {
    if (!it) return;
    const qs = questStep();
    if (qs && qs.type === "act" && qs.act === it.act) {
      if (window.Sound) Sound.sfx("pop");
      advanceQuest(q => q.type === "act" && q.act === it.act);
      return;
    }
    if (G.quest) {
      const later = G.quest.some(q => q.type === "act" && q.act === it.act);
      if (later) {
        toast("先完成当前任务：" + (qs ? qs.text : ""), 3000);
        return;
      }
    }
    startDialogue(it.npc != null ? it.npc : G.npcIndex);
  }

  /* ---------------- 进入 / 离开场景 ---------------- */
  function enterScene(id) {
    const sc = SCENE_INDEX.get(id);
    if (!sc || G.busy) return;
    G.busy = true;

    travel(`进入 ${sc.name}`, async () => {
      G.sceneId = id;
      G.scene = sc;
      G.npcIndex = 0;
      G.npc = sc.npcs[0];
      G.step = 0;
      G.dialogue = false;
      G.quest = sc.quest || null;
      G.questIndex = 0;
      G.questDone = false;
      pendingNext = false;
      shadow.active = false;
      clearAdvanceTimer();

      Speech.setLocale(sc.locale || "en-US");
      await World.enterScene(sc);
      World.setActiveNpc(0);
      World.setTarget(G.quest ? (G.quest[0].npc ?? 0) : 0);
      if (window.Sound) { Sound.sfx("open"); Sound.setTheme(sc.theme); }
      if (window.Music) { Music.setTheme(sc.theme); Music.setIntensity(0.8); }

      el.sceneList.classList.add("hidden");
      el.hubTip.classList.add("hidden");
      el.talk.classList.add("hidden");
      el.exit.classList.remove("hidden");
      el.objective.classList.remove("hidden");
      el.placeTag.classList.remove("show");
      showObjective();
      showPlace(sc);
      updateHud();
      World.advanceStep(G.quest ? 0 : 0);
      showBriefing(sc);
      syncEngineChip();
      G.busy = false;
    });
  }

  function leaveScene() {
    if (G.busy || !G.scene) return;
    G.busy = true;
    Speech.abort();
    closeTypeBar();
    closeTeleport();
    World.setTalking(false);
    World.setListening(false);
    World.setSubtitle("");

    travel("返回大厅", () => {
      World.leaveScene();
      if (window.Sound) Sound.setTheme("hub");
      if (window.Music) { Music.setTheme("hub"); Music.setIntensity(0.8); }
      const bc = $("#briefCard"); if (bc) bc.classList.add("hidden");
      const tp = $("#targetPin"); if (tp) tp.classList.add("hidden");
      const cp = $("#compass"); if (cp) cp.classList.add("hidden");
      clearAdvanceTimer();
      pendingNext = false;
      shadow.active = false;
      el.talk.classList.add("hidden");
      el.objective.classList.add("hidden");
      el.exit.classList.add("hidden");
      el.near.classList.add("hidden");
      el.sceneList.classList.remove("hidden");
      el.hubTip.classList.remove("hidden");
      el.placeTag.classList.remove("show");
      G.scene = null;
      G.sceneId = null;
      G.npc = null;
      G.npcIndex = 0;
      G.quest = null;
      G.questIndex = 0;
      G.questDone = false;
      G.dialogue = false;
      G.busy = false;
      updateHud();
      renderSidebar();
    });
  }

  /* ---------------- 对话开始 / 结束 ---------------- */
  function startDialogue(idx) {
    if (G.busy || !G.scene || G.dialogue) return;
    closeTeleport();
    const list = G.scene.npcs || [];
    const i = (typeof idx === "number" && list[idx]) ? idx : 0;
    G.npcIndex = i;
    G.npc = list[i] || list[0];
    World.setActiveNpc(i);
    World.setEmotion("happy");
    G.dialogue = true;
    pendingNext = false;
    clearAdvanceTimer();
    shadow.active = false;
    el.near.classList.add("hidden");
    el.objective.classList.add("hidden");
    el.talk.classList.remove("hidden");
    if (window.Sound) Sound.sfx("open");
    if (window.Music) Music.setIntensity(0.55);
    World.setTarget(-1);
    World.focusDialogue(true);
    syncEngineChip();
    startRound();
  }

  function endDialogue(inScene) {
    G.dialogue = false;
    micLocked = true;
    pendingNext = false;
    clearAdvanceTimer();
    if (shadowTimer) { clearTimeout(shadowTimer); shadowTimer = null; }
    shadow.active = false;
    World.setTalking(false);
    World.setListening(false);
    World.setSubtitle("");
    World.focusDialogue(false);
    World.setEmotion("neutral");
    Speech.abort();
    if (window.Music) Music.setIntensity(0.8);
    if (inScene) {
      el.talk.classList.add("hidden");
      el.objective.classList.remove("hidden");
      refreshTarget();
    }
  }

  function clearAdvanceTimer() {
    if (advanceTimer) { clearTimeout(advanceTimer); advanceTimer = null; }
    advanceDueAt = 0;
  }

  function scheduleNext(ms) {
    clearAdvanceTimer();
    pendingNext = true;
    advanceDueAt = Date.now() + ms;
    advanceTimer = setTimeout(() => {
      advanceTimer = null;
      advanceDueAt = 0;
      goNext();
    }, ms);
  }

  function goNext() {
    clearAdvanceTimer();
    pendingNext = false;
    shadow.active = false;
    if (!G.dialogue) return;
    World.setTalking(false);
    World.setListening(false);
    World.setSubtitle("");
    nextLine();
  }

  /* ---------------- 对话 ---------------- */
  function currentStep() {
    return G.npc ? G.npc.script[G.step] : null;
  }

  function lockMic(locked, state) {
    micLocked = locked;
    el.mic.disabled = locked;
    if (state) el.coachState.textContent = state;
  }

  function addMsg(who, en, zh, score) {
    const box = document.createElement("div");
    box.className = "msg " + who;
    if (who === "me" && score != null && score < 55) box.classList.add("low");
    const tag = who === "npc" ? escapeHtml(G.npc.name) : "YOU";
    let html = `<div class="tag">${tag}</div>`;
    if (score != null) html += `<span class="score-tag">${score}</span>`;
    html += `<div class="en">${escapeHtml(en)}</div>`;
    if (zh) html += `<div class="zh">${escapeHtml(zh)}</div>`;
    box.innerHTML = html;
    el.chat.appendChild(box);
    el.chat.scrollTop = el.chat.scrollHeight;
    return box;
  }

  function startRound() {
    const npc = G.npc;
    G.step = 0;
    G.attempts = 0;
    G.roundScores = [];
    G.learned = new Set();
    sess.start = Date.now();
    sess.failAttempts = 0;
    sess.shadowCount = 0;
    sess.shadowBest = 0;
    sess.usedVoice = false;
    sess.usedKeyboard = false;
    sess.aiUsed = false;
    sess.vocabAdded = 0;

    el.npcFace.textContent = npc.face;
    el.npcName.textContent = npc.name;
    el.npcMeta.textContent = `${npc.role} · ${G.scene.name}`;
    el.turnNow.textContent = "0";
    el.turnTotal.textContent = npc.script.length;
    el.turnScore.textContent = "--";
    el.chat.innerHTML = "";
    el.coachBody.innerHTML = `<div class="coach-empty">按住下方麦克风，用英语回答。系统会实时打分并告诉你更地道的说法。</div>`;
    updateHud();
    nextLine();
  }

  function nextLine() {
    const step = currentStep();
    if (!step) return finishTalk();

    clearAdvanceTimer();
    pendingNext = false;
    shadow.active = false;
    if (shadowTimer) { clearTimeout(shadowTimer); shadowTimer = null; }

    G.attempts = 0;
    el.turnNow.textContent = G.step + 1;
    addMsg("npc", step.npc, tune().showZh ? step.zh : null);
    World.advanceStep(G.quest ? G.questIndex : G.step);
    renderObjectiveSteps();

    World.setEmotion("neutral");
    World.setTalking(true);
    World.setListening(false);
    World.setSubtitle(step.npc);
    lockMic(true, "对方正在说话…");
    if (window.Music) Music.setIntensity(0.32);

    Speech.speak(step.npc, {
      locale: locale(),
      rate: (G.npc.voice?.rate ?? 0.95) * tune().rate,
      pitch: G.npc.voice?.pitch ?? 1,
      gender: npcGender(G.npc),
      onWord: () => World.viseme(0.55 + Math.random() * 0.45)
    }).then(() => {
      World.setTalking(false);
      lockMic(false, "轮到你了 — 按住麦克风说英语");
      el.coachBody.innerHTML = `<div class="coach-empty">轮到你了。用英语回答，说完松开麦克风。</div>`;
      if (window.Music) Music.setIntensity(0.8);
    });
  }

  function replay() {
    const step = currentStep();
    if (!step || !G.npc) return;
    World.setTalking(true);
    World.setSubtitle(step.npc);
    if (window.Music) Music.setIntensity(0.32);
    Speech.speak(step.npc, {
      locale: locale(),
      rate: (G.npc.voice?.rate ?? 0.95) * tune().rate - 0.08,
      pitch: G.npc.voice?.pitch ?? 1,
      gender: npcGender(G.npc),
      onWord: () => World.viseme(0.55 + Math.random() * 0.45)
    }).then(() => {
      World.setTalking(false);
      if (window.Music) Music.setIntensity(0.8);
    });
  }

  /* ---------------- 语音输入 ---------------- */
  function beginListen() {
    if (micLocked || !G.npc) return;
    const mode = effectiveVoice();
    if (mode === "local") { beginLocalListen(); return; }
    if (mode === "webspeech") { beginWebspeechListen(); return; }
    openTypeBar();
    toast("当前浏览器不支持语音识别，已切换为键盘输入（推荐 Chrome / Edge）。");
  }

  function beginWebspeechListen() {
    if (micLocked || !G.npc) return;

    if (!Speech.listenSupported) {
      openTypeBar();
      toast("当前浏览器不支持语音识别，已切换为键盘输入（推荐 Chrome / Edge）。");
      return;
    }
    sess.usedVoice = true;

    const ok = Speech.startListen({
      onInterim: txt => {
        el.live.textContent = txt || "…";
        el.live.classList.add("typing");
      },
      onError: err => {
        el.mic.classList.remove("listening");
        el.mic.textContent = "🎙️ 按住说话";
        el.live.classList.remove("typing");
        World.setListening(false);
        if (err === "not-allowed" || err === "service-not-allowed") {
          toast("麦克风被拒绝。请点地址栏的锁图标允许麦克风，或改用键盘输入。");
        } else if (err === "no-speech") {
          toast("没听到声音，靠近麦克风再说一次。");
        }
      },
      onEnd: text => {
        el.mic.classList.remove("listening");
        el.mic.textContent = "🎙️ 按住说话";
        el.live.classList.remove("typing");
        World.setListening(false);
        if (text) {
          el.live.textContent = text;
          handleUtterance(text);
        } else {
          el.live.textContent = "…";
        }
      }
    });

    if (ok) {
      el.mic.classList.add("listening");
      el.mic.textContent = "🔴 松开结束";
      el.live.textContent = "正在听…";
      el.coachState.textContent = "正在听你说…";
      World.setListening(true);
    }
  }

  function endListen() {
    if (voice.mode === "local" && voice.recording) { finishLocalListen(); return; }
    if (voice.starting) { voice.releaseQueued = true; return; }
    Speech.stopListen();
  }

  function handleUtterance(text) {
    if (pendingNext) return;
    const step = currentStep();
    if (!step) return;

    clearAdvanceTimer();
    shadow.active = false;
    const tok = ++G.evalToken;
    const roundAt = G.step;

    const r = Coach.evaluate(text, step);

    // 分支回复：玩家主动追问脚本外的问题，NPC 会给出额外回应
    const alt = (step.alt || []).find(a => (a.expect || []).some(e => Coach.hasPhrase(text, e)));
    if (alt) {
      r.score = Math.min(100, Math.max(r.score, 82) + 6);
      r.passed = true;
      r.level = r.score >= 92 ? "Native-like" : "Great";
      r.praise = "好会聊！主动追问让对话更自然。";
      r.tips = (r.tips || []).filter(t => !String(t).includes("没接住"));
      r.alt = alt;
    }
    if (r.passed) pendingNext = true;
    else sess.failAttempts++;

    G.roundScores.push(r.score);
    (r.hits || []).forEach(h => G.learned.add(h));
    el.turnScore.textContent = r.score;
    G.panelRound = r.passed ? roundAt + 1 : roundAt;

    addMsg("me", text, null, r.score);
    renderCoach(r, step);

    // 没接住时，把漏掉的关键词自动收进生词本
    if (!r.passed) {
      const low = String(text).toLowerCase();
      (step.expect || [])
        .filter(w => w && !low.includes(w.toLowerCase()))
        .slice(0, 2)
        .forEach(w => addVocab(w, "", true));
      sess.vocabAdded += 2;
    }

    World.setEmotion(r.passed ? "happy" : "neutral");
    World.pulse();
    setTimeout(() => World.setTalking(false), 300);
    if (window.Sound) Sound.sfx(r.passed ? "success" : "fail");
    if (window.Music) Music.setIntensity(r.passed ? 0.85 : 0.6);

    if (r.passed) {
      G.step++;
      lockMic(true, alt ? "好问题！听听对方怎么回答…" : "接住了，继续…");
      if (alt) {
        setTimeout(() => {
          if (!G.dialogue || G.step !== roundAt + 1) return;
          addMsg("npc", alt.reply, tune().showZh ? alt.replyZh : null);
          World.setTalking(true);
          World.setSubtitle(alt.reply);
          scheduleNext(1500 + alt.reply.length * 34);
          Promise.resolve(Speech.speak(alt.reply, {
            locale: locale(),
            rate: (G.npc.voice?.rate ?? 0.95) * tune().rate,
            pitch: G.npc.voice?.pitch ?? 1,
            gender: npcGender(G.npc),
            onWord: () => World.viseme(0.5 + Math.random() * 0.5)
          })).then(() => {
            World.setTalking(false);
            World.setSubtitle("");
            if (window.Music) Music.setIntensity(0.85);
          });
        }, 480);
      } else {
        scheduleNext(3200);
      }
    } else {
      G.attempts++;
      const t = tune();
      lockMic(false, G.attempts >= t.maxTry
        ? (t.showZh ? "还可以再试一次，或者照这句说" : "One more try, or say it like this")
        : (t.showZh ? "没完全接住，再试一次" : "Not quite — say it again"));
    }

    /* ---------- AI 教练增强（异步精评，不打断本地即时反馈） ---------- */
    if (window.AI && AI.enabled && !r.alt) {
      sess.aiUsed = true;
      const expectRound = r.passed ? roundAt + 1 : roundAt;
      AI.review(text, step, {
        scene: G.scene, npc: G.npc, locale: locale(), difficulty: tune().label
      }).then(r2 => {
        if (!r2 || !G.dialogue || tok !== G.evalToken || G.panelRound !== expectRound) return;
        r2.tokens = r.tokens;               // 逐词标注仍用本地引擎（词级对齐稳定）
        if (!r2.fixes || !r2.fixes.length) r2.fixes = r.fixes;
        renderCoach(r2, step);
        el.turnScore.textContent = r2.score;
        if (G.roundScores.length) G.roundScores[G.roundScores.length - 1] = r2.score;
        el.coachState.textContent = "AI 教练已精评 ✓";
        // 本地没接住但 AI 认为通过：解锁推进
        if (!r.passed && r2.passed && !pendingNext) {
          pendingNext = true;
          lockMic(true, "AI 评审通过 — 继续…");
          scheduleNext(2600);
        }
      });

      // 玩家没接住且像在提问 → 让 NPC 用 AI 自由回应（不打断流程）
      if (!r.passed && !pendingNext) {
        AI.followup(text, step, { scene: G.scene, npc: G.npc, locale: locale() }).then(fu => {
          if (!fu || !fu.reply || !G.dialogue || tok !== G.evalToken || G.panelRound !== roundAt) return;
          addMsg("npc", fu.reply, tune().showZh ? (fu.replyZh || "") : null);
          World.setTalking(true);
          World.setSubtitle(fu.reply);
          Promise.resolve(Speech.speak(fu.reply, {
            locale: locale(),
            rate: (G.npc.voice?.rate ?? 0.95) * tune().rate,
            pitch: G.npc.voice?.pitch ?? 1,
            gender: npcGender(G.npc),
            onWord: () => World.viseme(0.5 + Math.random() * 0.5)
          })).then(() => { World.setTalking(false); World.setSubtitle(""); });
        });
      }
    }
  }

  function renderCoach(r, step) {
    const cls = r.score >= 70 ? "good" : r.score >= 55 ? "mid" : "bad";
    let html = `
      <div class="score-row">
        <div class="score-big ${cls}">${r.score}</div>
        <div class="score-meta">
          <div class="score-bar"><u style="width:${r.score}%"></u></div>
          <div class="score-verdict"><b>${escapeHtml(r.level)}</b> · ${escapeHtml(r.praise)}${r.source === "ai" ? ` <span class="ai-tag">AI</span>` : ""}</div>
        </div>
      </div>`;

    // 逐词反馈：绿色命中关键词 / 红色被语法纠正 / 灰色普通词
    if (r.tokens && r.tokens.length) {
      html += `<div class="wfb" title="绿色 = 命中关键词，红色 = 被语法纠正，中性 = 其他词">${
        r.tokens.map(t => `<span class="wf ${t.tag}">${escapeHtml(t.w)}</span>`).join("")
      }</div>`;
    }

    const items = [];
    if (r.alt) items.push(`<li><span class="k ok">追问</span><div>你主动追问了一个好问题，对方给了额外信息——真实对话里很加分。</div></li>`);
    if (r.hits.length) items.push(`<li><span class="k ok">命中</span><div>抓住了关键信息：${r.hits.slice(0, 5).map(w => `<code>${escapeHtml(w)}</code>`).join(" ")}</div></li>`);
    if (r.kwHits.length) items.push(`<li><span class="k ok">地道</span><div>用上了 ${r.kwHits.slice(0, 3).map(w => `<code>${escapeHtml(w)}</code>`).join(" ")}，语气更自然。</div></li>`);
    (r.fixes || []).forEach(f => items.push(`<li><span class="k fix">纠正</span><div><code>${escapeHtml(f.from)}</code> → <code>${escapeHtml(f.to)}</code><br><span style="color:#93a1c0">${escapeHtml(f.note)}</span></div></li>`));
    (r.tips || []).forEach(t => items.push(`<li><span class="k tip">建议</span><div>${escapeHtml(t)}</div></li>`));
    if (items.length) html += `<ul class="c-list">${items.join("")}</ul>`;

    html += `
      <div class="say-this">
        <div class="lbl">Try saying it like this</div>
        <div class="txt">${escapeHtml(r.better)}</div>
        <button id="btnSayBetter">🔊 听一遍</button>
        <button id="btnShadow">🎧 跟读练习</button>
        <button id="btnAddBetter" title="收藏这句到生词本">＋生词本</button>
        <button id="btnDeconstruct" title="用「12句英文解构法」拆解这句，再换句型重说">🔍 拆这句</button>
      </div>`;

    if (r.passed) {
      html += `<div class="next-row"><button class="primary small" id="btnNextStep">下一句 →</button><span class="next-tip">几秒后自动继续，也可以先跟读一遍</span></div>`;
    }

    if (!r.passed && G.attempts >= tune().maxTry) {
      html += `<div style="margin-top:10px"><button class="ghost small" id="btnSkipStep">先跳过这一轮（记 40 分）</button></div>`;
    }

    el.coachBody.innerHTML = html;
    el.coachBody.scrollTop = 0;

    const say = $("#btnSayBetter");
    if (say) say.onclick = () => Speech.speak(r.better, { locale: locale(), rate: 0.92, gender: npcGender(G.npc) });
    const sh = $("#btnShadow");
    if (sh) sh.onclick = () => beginShadow(r.better);
    const addB = $("#btnAddBetter");
    if (addB) addB.onclick = () => addVocab(r.better, step.sampleZh || "");
    const dcB = $("#btnDeconstruct");
    if (dcB) dcB.onclick = () => { if (window.PatternLab) PatternLab.openWith(r.better); };

    const nextBtn = $("#btnNextStep");
    if (nextBtn) nextBtn.onclick = () => goNext();

    const skip = $("#btnSkipStep");
    if (skip) skip.onclick = () => {
      G.roundScores.push(40);
      el.turnScore.textContent = 40;
      G.step++;
      lockMic(true, "跳过这一轮…");
      goNext();
    };
  }

  /* ---------------- 跟读（影子练习） ---------------- */
  function beginShadow(sampleText) {
    if (!sampleText || !G.dialogue || shadow.active) return;
    clearAdvanceTimer();
    shadow.active = true;
    shadow.text = sampleText;
    World.setTalking(false);
    World.setListening(false);
    lockMic(true, "🎧 示范播放中，仔细听…");
    const btn = $("#btnShadow");
    if (btn) btn.textContent = "🎧 示范中…";
    if (window.Sound) Sound.sfx("shadow");
    Promise.resolve(Speech.speak(sampleText, {
      locale: locale(), rate: 0.78, gender: npcGender(G.npc)
    })).then(() => {
      if (!shadow.active || !G.dialogue) return;
      startShadowListen();
    });
  }

  function startShadowListen() {
    if (!Speech.listenSupported) {
      shadow.active = false;
      const b = document.getElementById("btnShadow");
      if (b) b.textContent = "🎧 跟读练习";
      lockMic(false, "轮到你了");
      toast("当前浏览器不支持语音识别，跟读需要 Chrome / Edge。");
      return;
    }
    lockMic(true, "🎤 跟着示范读出来…");
    World.setListening(true);
    let failed = false;
    const resetShadowBtn = () => {
      const b = document.getElementById("btnShadow");
      if (b) b.textContent = "🎧 跟读练习";
    };
    const armStop = ms => {
      if (shadowStopTimer) clearTimeout(shadowStopTimer);
      shadowStopDueAt = Date.now() + ms;
      shadowStopTimer = setTimeout(() => {
        shadowStopTimer = null;
        shadowStopDueAt = 0;
        if (shadow.active) { try { Speech.stopListen(); } catch (e) { /* ignore */ } }
      }, ms);
    };
    const ok = Speech.startListen({
      onInterim: txt => {
        el.live.textContent = txt || "…";
        el.live.classList.add("typing");
        if (txt) armStop(1400);
      },
      onError: err => {
        failed = true;
        shadow.active = false;
        resetShadowBtn();
        if (shadowStopTimer) { clearTimeout(shadowStopTimer); shadowStopTimer = null; }
        World.setListening(false);
        el.live.classList.remove("typing");
        lockMic(false, "轮到你了");
        if (err === "not-allowed" || err === "service-not-allowed") toast("麦克风被拒绝，无法跟读。");
        else if (err === "no-speech") toast("没听到声音，再点一次跟读。");
      },
      onEnd: text => {
        if (failed) return;
        shadow.active = false;
        if (shadowStopTimer) { clearTimeout(shadowStopTimer); shadowStopTimer = null; }
        World.setListening(false);
        el.live.classList.remove("typing");
        if (!G.dialogue) return;
        if (text) handleShadow(text);
        else {
          resetShadowBtn();
          lockMic(false, "轮到你了");
          el.coachState.textContent = "没听到声音，点击跟读再试一次";
        }
      }
    });
    if (ok) {
      el.live.textContent = "🎤 跟着示范读…";
      el.coachState.textContent = "🎤 跟着示范读出来（说完稍等，会自动结束）";
      armStop(5200);
    }
  }

  function handleShadow(text) {
    const sample = shadow.text;
    const res = Coach.shadowScore(text, sample);
    const shBtn = document.getElementById("btnShadow");
    if (shBtn) shBtn.textContent = "🎧 跟读练习";
    if (window.Sound) Sound.sfx(res.pct >= 65 ? "success" : "fail");
    sess.shadowCount++;
    sess.shadowBest = Math.max(sess.shadowBest, res.pct);
    World.setEmotion(res.pct >= 65 ? "happy" : "neutral");
    lockMic(false, "跟读完成 — 可以再跟读一次，或继续下一句");
    let box = document.getElementById("shadowBox");
    if (!box) {
      box = document.createElement("div");
      box.id = "shadowBox";
      el.coachBody.appendChild(box);
    }
    box.innerHTML = `
      <div class="shadow-res ${res.pct >= 65 ? "good" : res.pct >= 40 ? "mid" : "bad"}">
        <div class="sr-head"><b>🎧 跟读相似度 ${res.pct}%</b><span>${escapeHtml(res.label)}</span></div>
        <div class="sr-bars"><u style="width:${res.pct}%"></u></div>
        <div class="sr-tip">${escapeHtml(res.tip)}</div>
        <div class="sr-said"><span>你说：</span>${escapeHtml(text)}</div>
        <div class="sr-actions">
          <button class="ghost small" id="btnShadowAgain">🔁 再跟读一次</button>
          ${pendingNext ? `<button class="ghost small" id="btnShadowNext">下一句 →</button>` : ""}
        </div>
      </div>`;
    el.coachBody.scrollTop = el.coachBody.scrollHeight;
    const again = $("#btnShadowAgain");
    if (again) again.onclick = () => beginShadow(sample);
    const nx = $("#btnShadowNext");
    if (nx) nx.onclick = () => goNext();
  }

  /* ---------------- 结算 ---------------- */
  function finishTalk() {
    lockMic(true, "对话结束");
    pendingNext = false;
    clearAdvanceTimer();
    shadow.active = false;
    if (shadowTimer) { clearTimeout(shadowTimer); shadowTimer = null; }

    const scores = G.roundScores.length ? G.roundScores : [0];
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const bestRound = Math.max(...scores);

    // 任务链推进：当前任务步正好是「和这位角色对话」
    let questAdv = false;
    if (G.quest) questAdv = advanceQuest(q => q.type === "talk" && q.npc === G.npcIndex);
    const questBonus = questAdv ? (G.questDone ? 35 : 15) : 0;

    const xpGain = Math.round(avg * 0.9) + G.npc.script.length * 8 + questBonus;
    const coinGain = Math.round(avg / 12) + 2 + (G.questDone && questAdv ? 5 : 0);

    G.xp += xpGain;
    G.coins += coinGain;
    G.fluency = G.fluency == null ? avg : Math.round(G.fluency * 0.65 + avg * 0.35);

    const prevBest = G.best[G.scene.id];
    if (prevBest == null || avg > prevBest) G.best[G.scene.id] = avg;

    const d = today();
    if (G.lastDay !== d) {
      if (G.lastDay && dayDiff(d, G.lastDay) === 1) G.streak += 1;
      else G.streak = 1;
      G.lastDay = d;
    }

    save();
    updateHud();

    const prevLv = levelOf(G.xp - xpGain).lv;
    const nowLv = levelOf(G.xp).lv;
    const lvUp = nowLv > prevLv
      ? `<div class="res-row"><span>升级！</span><b class="up">Lv.${prevLv} → Lv.${nowLv} ${levelOf(G.xp).title}</b></div>`
      : "";

    const words = [...G.learned].slice(0, 12);
    const nextQ = questStep();

    // ---- 学习文件：评级 + 成就解锁 ----
    const durationMs = sess.start ? Date.now() - sess.start : 0;
    let rating = null, unlocked = [];
    if (window.Progress) {
      try {
        const res = Progress.recordSession({
          sceneId: G.scene.id, sceneName: G.scene.name, diff: G.scene.diff,
          avg, best: bestRound, scores: G.roundScores.slice(),
          attempts: sess.failAttempts, rounds: G.npc.script.length,
          durationMs, questDone: !!G.questDone,
          learnedWords: [...G.learned], vocabAdded: sess.vocabAdded,
          shadowCount: sess.shadowCount, shadowBest: sess.shadowBest,
          aiUsed: sess.aiUsed, keyboardOnly: sess.usedKeyboard && !sess.usedVoice,
          locale: G.scene.locale
        });
        rating = res.rating;
        unlocked = res.unlocked || [];
      } catch (e) { /* 文件失败不影响结算 */ }
    }
    if (rating && window.Sound) Sound.sfx("quest");
    const ratingHtml = rating ? `
      <div class="rating-badge ${rating.key}">
        <div class="rb-key">${rating.key === "clean" ? "🏅" : rating.key === "precise" ? "🎯" : "🌱"}</div>
        <div class="rb-main">
          <b>本次评级 · ${escapeHtml(rating.label)}（${rating.score}）</b>
          <p>${escapeHtml(rating.summary)}</p>
        </div>
      </div>` : "";
    const unlockHtml = unlocked.length ? `
      <div class="word-list" style="margin-top:8px">${unlocked.map(a => `<span class="w" title="${escapeHtml(a.desc)}">🏆 ${escapeHtml(a.name)}</span>`).join("")}</div>` : "";

    el.overlayCard.innerHTML = `
      <h3>${G.questDone && questAdv ? "🏆 任务完成！" : avg >= 80 ? "这段对话很漂亮" : avg >= 60 ? "完成了一次真实对话" : "这次有点吃力，但你开口了"}</h3>
      <div class="sub">${escapeHtml(G.npc.name)} · ${escapeHtml(G.npc.role)}　场景任务：${escapeHtml(G.scene.goal)}</div>
      ${ratingHtml}
      <div class="res-row"><span>平均分</span><b>${avg}</b></div>
      <div class="res-row"><span>单轮最高</span><b>${bestRound}</b></div>
      <div class="res-row"><span>经验</span><b class="up">+${xpGain} XP${questBonus ? `（任务奖励 +${questBonus}）` : ""}</b></div>
      <div class="res-row"><span>金币</span><b class="up">+${coinGain}</b></div>
      <div class="res-row"><span>口语力</span><b>${G.fluency}</b></div>
      ${G.quest ? `<div class="res-row"><span>任务进度</span><b>${G.questIndex}/${G.quest.length}${G.questDone ? " · 已完成 🏆" : ""}</b></div>` : ""}
      ${lvUp}
      ${words.length ? `<div class="word-list">${words.map(w => `<span class="w">${escapeHtml(w)}</span>`).join("")}</div>` : ""}
      ${unlockHtml}
      <div class="overlay-actions">
        <button id="btnAgain">再练一次</button>
        <button id="btnSessionProgress">📊 学习文件</button>
        ${nextQ ? `<button id="btnQuestNext" class="primary">继续任务 →</button>` : `<button id="btnBackHub" class="primary">回到大厅</button>`}
      </div>`;

    el.overlay.classList.add("show");
    if (window.Sound) Sound.sfx("coin");
    $("#btnAgain").onclick = () => { closeOverlay(); startRound(); };
    const sp = $("#btnSessionProgress");
    if (sp) sp.onclick = () => showProgress();
    const back = $("#btnBackHub");
    if (back) back.onclick = () => { closeOverlay(); leaveScene(); };
    const qn = $("#btnQuestNext");
    if (qn) qn.onclick = () => {
      closeOverlay();
      closeDialogueInScene();
      if (nextQ.type === "talk" && typeof nextQ.npc === "number" && nextQ.npc !== G.npcIndex) {
        toast("下一步：" + nextQ.text + " — 走到对应角色前按 E 或点击他", 3800);
      } else {
        toast("下一步：" + nextQ.text, 3400);
      }
    };
    // 成就解锁提示
    unlocked.slice(0, 3).forEach((a, i) => {
      setTimeout(() => toast(`🏆 成就解锁：${a.icon || ""} ${a.name}`, 3400), 500 + i * 1300);
    });
  }

  /* ---------------- 冻结（切走页面自动冻结 / 主动冻结） ---------------- */
  /* 冻结期间：
     · 渲染循环停摆（由 World.setFrozen → engine.setPaused 负责）
     · 环境音与配乐停摆（AudioContext 保留，解除后原地续播）
     · 语音合成 / 识别 / 麦克风采集中止
     · 对话推进计时器与跟读超时计时器停表（解冻后按剩余时间续跑）
     · 玩家输入清空、指针锁定释放
     进度不丢：解冻后从当前状态继续。 */
  let frozen = false;
  /* 冻结前需要暂停的计时器：记录剩余时间，解冻后续跑 */
  let frozenAdvanceRemain = 0;
  let frozenShadowRemain = 0;
  let frozenShadowText = "";   // 跟读被打断时保留示范句，解冻后重新开始跟读

  function onFreeze(reason) {
    if (frozen) return;
    frozen = true;

    // 渲染循环停摆
    if (window.World && World.setFrozen) World.setFrozen(true);

    // 音频：环境音与配乐停摆（AudioContext 不关，解除后原地续播）
    if (window.Sound) Sound.pause();
    if (window.Music) Music.pause();

    // 语音：中止合成与识别
    try { Speech.abort(); } catch (e) { /* ignore */ }
    // 麦克风采集：本地 Whisper 会话直接取消，释放设备
    if (voice.recording && voice.handle) {
      try { voice.handle.cancel(); } catch (e) { /* ignore */ }
      voice.handle = null;
      voice.recording = false;
      el.mic.classList.remove("listening");
      el.mic.textContent = "🎙️ 按住说话";
      const w = $("#micWave i"); if (w) w.style.width = "0%";
    }
    World.setListening(false);

    // 计时器停表：记录剩余时间
    if (advanceTimer) {
      frozenAdvanceRemain = Math.max(0, advanceDueAt - Date.now());
      clearTimeout(advanceTimer);
      advanceTimer = null;
      advanceDueAt = 0;
    }
    if (shadowStopTimer) {
      frozenShadowRemain = Math.max(0, shadowStopDueAt - Date.now());
      clearTimeout(shadowStopTimer);
      shadowStopTimer = null;
      shadowStopDueAt = 0;
    }
    if (shadowTimer) { clearTimeout(shadowTimer); shadowTimer = null; }
    frozenShadowText = shadow.active ? (shadow.text || "") : "";
    shadow.active = false;

    if (reason === "manual") toast("已冻结：渲染、音频与对话计时全部暂停 · 按 P 或点右上角 ⏸ 继续", 3200);
  }

  function onUnfreeze() {
    if (!frozen) return;
    frozen = false;

    if (window.World && World.setFrozen) World.setFrozen(false);
    if (window.Sound) Sound.resume();
    if (window.Music) Music.play();

    // 计时器续跑：按冻结前记录的剩余时间接着倒计时
    if (frozenAdvanceRemain > 0 && pendingNext && G.dialogue) {
      const ms = frozenAdvanceRemain;
      advanceDueAt = Date.now() + ms;
      advanceTimer = setTimeout(() => { advanceTimer = null; advanceDueAt = 0; goNext(); }, ms);
    }
    if (frozenShadowRemain > 0 && shadow.active) {
      const ms = frozenShadowRemain;
      shadowStopDueAt = Date.now() + ms;
      shadowStopTimer = setTimeout(() => {
        shadowStopTimer = null;
        shadowStopDueAt = 0;
        if (shadow.active) { try { Speech.stopListen(); } catch (e) { /* ignore */ } }
      }, ms);
    }
    frozenAdvanceRemain = 0;
    frozenShadowRemain = 0;

    // 恢复对话：
    // ① 跟读被冻结打断 → 重新放示范并回到跟读
    // ② NPC 正在朗读时被冻结 → 重念当前句
    // ③ 其余情况（轮到玩家作答 / 等待下一句）→ 不动，避免重复播报
    const shadowText = frozenShadowText;
    frozenShadowText = "";
    if (shadowText && G.dialogue) {
      beginShadow(shadowText);
    } else if (G.dialogue && currentStep() && !pendingNext && micLocked) {
      const step = currentStep();
      World.setTalking(true);
      World.setSubtitle(step.npc);
      lockMic(true, "对方正在说话…");
      Promise.resolve(Speech.speak(step.npc, {
        locale: locale(),
        rate: (G.npc.voice?.rate ?? 0.95) * tune().rate,
        pitch: G.npc.voice?.pitch ?? 1,
        gender: npcGender(G.npc),
        onWord: () => World.viseme(0.55 + Math.random() * 0.45)
      })).then(() => {
        if (!G.dialogue) return;
        World.setTalking(false);
        lockMic(false, "轮到你了 — 按住麦克风说英语");
        if (window.Music) Music.setIntensity(0.8);
      });
    }
  }

  /* ---------------- 标题页 / 暂停 / 设置 ---------------- */
  function showTitle() {
    const ts = $("#titleScreen");
    if (!ts) return;
    ts.classList.remove("hidden");
    const cont = $("#btnContinue");
    const lv = $("#tsLevel");
    if (cont) cont.classList.toggle("hidden", !(G.xp > 0));
    if (lv) lv.textContent = levelOf(G.xp).lv;
    if (window.Music) Music.setTheme("hub");
  }
  function hideTitle() {
    const ts = $("#titleScreen");
    if (ts) ts.classList.add("hidden");
    if (window.Sound) Sound.sfx("start");
    try { localStorage.setItem("englishverse.seen.v1", "1"); } catch (e) { /* ignore */ }
  }

  function setPaused(v, silent) {
    const p = $("#pauseMenu");
    if (!p) return;
    G.paused = !!v;
    p.classList.toggle("hidden", !v);
    if (v) {
      if (!G.dialogue) { try { Speech.abort(); } catch (e) { /* ignore */ } }
    } else if (!silent && window.Sound) {
      Sound.sfx("click");
    }
  }
  function togglePause() {
    if (G.paused) { setPaused(false, true); return; }
    if ($("#settingsPanel") && !$("#settingsPanel").classList.contains("hidden")) return;
    if ($("#titleScreen") && !$("#titleScreen").classList.contains("hidden")) return;
    setPaused(true);
  }

  function openSettings() {
    const sp = $("#settingsPanel");
    if (!sp) return;
    sp.classList.remove("hidden");
    // 同步控件值
    const q = $("#setQuality"); if (q) q.value = SET.quality;
    const sens = $("#setSens"); if (sens) sens.value = SET.sens;
    const viewSel = $("#setView"); if (viewSel) viewSel.value = SET.view;
    const sensV = $("#setSensVal"); if (sensV) sensV.textContent = Number(SET.sens).toFixed(1);
    const vol = $("#setVol"); if (vol && window.Sound) vol.value = Sound.volume;
    const mv = $("#setMusicVol"); if (mv) mv.value = SET.musicVol;
    const ve = $("#setVoiceEngine"); if (ve) ve.value = SET.voiceEngine;
    const am = $("#setASRModel"); if (am && window.ASR) am.value = SET.asrModel;
    if (window.ASR) {
      const st = $("#asrStatus");
      if (st) st.textContent = ASR.status === "ready"
        ? `本地识别就绪（${ASR.device === "webgpu" ? "WebGPU 加速" : "CPU 推理"}）`
        : ASR.notice || "首次使用本地识别需下载模型（约 80MB，之后离线可用）。";
    }
    if (window.AI) {
      const c = AI.config;
      const on = $("#setAIOn"); if (on) on.checked = !!c.enabled;
      const md = $("#setAIMode"); if (md) md.value = c.mode;
      const url = $("#setAIUrl"); if (url) url.value = c.baseUrl || "";
      const model = $("#setAIModel"); if (model) model.value = c.model || "";
      const key = $("#setAIKey"); if (key) key.value = c.apiKey || "";
      const st = $("#aiStatus");
      if (st) st.textContent = c.enabled
        ? `已启用 · ${c.mode === "ollama" ? "本地 Ollama" : "OpenAI 兼容"} · ${c.model}`
        : "未启用 — 教练使用本地规则引擎";
    }
    if (window.Sound) Sound.sfx("open");
  }
  function closeSettings() {
    const sp = $("#settingsPanel");
    if (sp) sp.classList.add("hidden");
    closeOverlay();
  }

  /* ---------------- 世界空间目标指引（屏幕投影 + 罗盘） ---------------- */
  const _v3 = { x: 0, y: 0, z: 0 };
  let guidanceAcc = 0;  function updateGuidance(dt) {
    const pin = $("#targetPin"), cp = $("#compass");
    if (!pin || !cp) return;
    guidanceAcc += dt;
    if (guidanceAcc < 0.05) return;
    guidanceAcc = 0;
    if (World.mode !== "scene" || G.dialogue) {
      pin.classList.add("hidden");
      cp.classList.add("hidden");
      return;
    }
    // 有任务链就指向当前任务目标，否则指向第一位角色（始终给个"去找谁"的指引）
    const qs = questStep();
    const targetIdx = (qs && typeof qs.npc === "number") ? qs.npc : 0;
    if (!World.npcs[targetIdx]) { pin.classList.add("hidden"); cp.classList.add("hidden"); return; }
    const av = World.npcs[targetIdx];
    if (!av) { pin.classList.add("hidden"); cp.classList.add("hidden"); return; }

    // 指示针投影到世界标记菱形的高度（2.35m），而不是 NPC 名牌高度（1.86m）：
    // 投影到名牌处会让黄色菱形和「4.4m」标签正好压在名牌文字上，读不清。
    const tx = av.position.x, ty = av.position.y + 2.35, tz = av.position.z;
    const pr = World.project(tx, ty, tz);
    if (!pr) { pin.classList.add("hidden"); cp.classList.add("hidden"); return; }
    const dist = pr.dist;
    const W = window.innerWidth, H = window.innerHeight;
    const sx = (pr.x * 0.5 + 0.5) * W;
    const sy = (-pr.y * 0.5 + 0.5) * H;
    const onScreen = pr.z < 1 && sx > 30 && sx < W - 30 && sy > 40 && sy < H - 40;

    pin.classList.remove("hidden");
    cp.classList.remove("hidden");
    const clampedX = Math.max(46, Math.min(W - 46, sx));
    const clampedY = Math.max(96, Math.min(H - 130, sy));
    pin.style.left = (onScreen ? sx : clampedX) + "px";
    pin.style.top = (onScreen ? sy : clampedY) + "px";
    pin.style.opacity = onScreen ? "1" : "0.72";
    const dEl = pin.querySelector(".tp-dist");
    const lEl = pin.querySelector(".tp-label");
    if (dEl) dEl.textContent = dist.toFixed(1) + "m";
    if (lEl) lEl.textContent = onScreen ? "" : "目标在视野外";

    // 罗盘：把目标方位角映射到 300px 的条带上（±90°）
    const basePos = World.engine.camera.position;
    const bearing = Math.atan2(tx - basePos.x, tz - basePos.z);
    const yaw = World.cameraBearing();
    let rel = bearing - yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const relClamped = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, rel));
    const mark = cp.querySelector(".cp-mark");
    if (mark) mark.style.left = (150 + (relClamped / (Math.PI / 2)) * 136) + "px";
    const cd = cp.querySelector(".cp-dist");
    if (cd) cd.textContent = dist.toFixed(0) + "m" + (Math.abs(rel) > Math.PI / 2 ? (rel > 0 ? " →" : "←") : "");
  }

  /* ---------------- 任务简报卡 ---------------- */
  function showBriefing(sc) {
    const card = $("#briefCard");
    if (!card) return;
    $("#briefFlag").textContent = sc.flag || "🌍";
    $("#briefName").textContent = sc.name;
    $("#briefMeta").textContent = `${sc.en || ""} · ${sc.place || ""} · ${localeName(sc.locale)}`;
    $("#briefGoal").textContent = sc.goal || "";
    const steps = sc.quest
      ? sc.quest.map(q => `<li><b>${"·"}</b>${escapeHtml(q.text)}</li>`).join("")
      : (sc.npcs[0].script.map((s, i) => `<li><b>${i + 1}</b>${escapeHtml(String(s.zh || "").slice(0, 24))}</li>`).join(""));
    $("#briefSteps").innerHTML = steps;
    $("#briefNpc").innerHTML = sc.npcs.map(n =>
      `<span class="npc-chip"><i>${n.face}</i>${escapeHtml(n.name)}<em>${escapeHtml(n.role)}</em></span>`
    ).join("");
    card.classList.remove("hidden");
    $("#btnBriefGo").onclick = () => {
      card.classList.add("hidden");
      if (window.Sound) Sound.sfx("start");
      toast(G.quest ? `🎯 当前任务：${questStep().text}` : "靠近角色按 E 或点击他交谈", 4200);
    };
  }
  function showProgress() {
    const html = window.Progress ? Progress.panelHtml() : "<div>文件模块未加载</div>";
    el.overlayCard.innerHTML = `
      <h3>📊 学习文件</h3>
      <div class="sub">练习记录、场景评级与成就墙</div>
      <div class="progress-wrap">${html}</div>
      <div class="overlay-actions"><button class="primary" id="btnProgressClose">关闭</button></div>`;
    el.overlay.classList.add("show");
    $("#btnProgressClose").onclick = closeOverlay;
    if (window.Sound) Sound.sfx("open");
  }

  /** 对话结束后留在场景里继续任务（关闭对话 UI，回到走动视角） */
  function closeDialogueInScene() {
    G.dialogue = false;
    micLocked = true;
    pendingNext = false;
    clearAdvanceTimer();
    shadow.active = false;
    if (shadowTimer) { clearTimeout(shadowTimer); shadowTimer = null; }
    World.setTalking(false);
    World.setListening(false);
    World.setSubtitle("");
    World.focusDialogue(false);
    World.setEmotion("neutral");
    Speech.abort();
    el.talk.classList.add("hidden");
    el.objective.classList.remove("hidden");
    renderObjectiveSteps();
    refreshTarget();
  }

  function closeOverlay() {
    el.overlay.classList.remove("show");
    el.overlayCard.innerHTML = "";
  }

  /* ---------------- 键盘输入 ---------------- */
  function openTypeBar() {
    if (pendingNext) { toast("先听完这一句，点「下一句」继续"); return; }
    let bar = document.getElementById("typeBar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "typeBar";
      bar.innerHTML = `<input id="typeInput" type="text" placeholder="Type your English answer, then press Enter…" autocomplete="off" />
        <button class="ghost" id="btnSendType">发送</button>`;
      el.talk.appendChild(bar);
      $("#btnSendType").onclick = submitType;
    }
    bar.classList.add("show");
    typeOpen = true;
    const input = $("#typeInput");
    input.value = "";
    input.focus();
    input.onkeydown = e => {
      if (e.key === "Enter") submitType();
      if (e.key === "Escape") closeTypeBar();
    };
  }

  function closeTypeBar() {
    const bar = document.getElementById("typeBar");
    if (bar) bar.classList.remove("show");
    typeOpen = false;
  }

  function submitType() {
    const input = $("#typeInput");
    const v = (input.value || "").trim();
    if (!v) return;
    closeTypeBar();
    el.live.textContent = v;
    sess.usedKeyboard = true;
    handleUtterance(v);
  }

  /* ---------------- 瞬移面板（T 键：指定目标 → 带过渡动画闪到目标面前） ---------------- */
  let tpOpen = false, tpList = [];
  function toggleTeleport() { tpOpen ? closeTeleport() : openTeleport(); }
  function openTeleport() {
    if (World.mode !== "scene" || !World.player) return;
    let p = document.getElementById("tpPanel");
    if (!p) {
      p = document.createElement("div");
      p.id = "tpPanel";
      p.className = "tp-panel";
      document.body.appendChild(p);
      p.addEventListener("click", e => {
        const b = e.target.closest("[data-tp]");
        if (b) pickTeleport(parseInt(b.dataset.tp, 10));
      });
    }
    tpList = World.teleportTargets ? World.teleportTargets() : [];
    p.innerHTML = `<div class="tp-title">🌀 瞬移 · 选择目标<span>点击 / 数字键 1~9 · Esc 取消</span></div>` +
      (tpList.length
        ? tpList.map((t, i) =>
            `<button class="tp-item" data-tp="${i}"><b>${i + 1}</b><span>${escapeHtml(t.label)}</span>${t.role ? `<em>${escapeHtml(t.role)}</em>` : ""}</button>`).join("")
        : `<div class="tp-empty">这个场景没有可瞬移的目标</div>`);
    p.classList.remove("hidden");
    tpOpen = true;
  }
  function closeTeleport() {
    const p = document.getElementById("tpPanel");
    if (p) p.classList.add("hidden");
    tpOpen = false;
  }
  function pickTeleport(i) {
    const t = tpList[i];
    if (!t) return;
    closeTeleport();
    if (!World.teleportTo(t)) return;
    warpFx();
    toast(`🌀 已瞬移到 ${t.label} 前面`);
  }
  function warpFx() {
    let fx = document.getElementById("warpFx");
    if (!fx) {
      fx = document.createElement("div");
      fx.id = "warpFx";
      document.body.appendChild(fx);
    }
    fx.classList.remove("go");
    void fx.offsetWidth;   // 重启动画
    fx.classList.add("go");
  }

  /* ---------------- 帮助 ---------------- */
  function showHelp() {
    el.overlayCard.innerHTML = `
      <h3>怎么玩</h3>
      <div class="sub">EnglishVerse · 用英语在虚拟世界里活一次</div>
      <div style="font-size:13.5px;line-height:1.9;color:#c3d0e8">
        1. 大厅里 14 道传送门，按难度从 ★ 到 ★★★★★ 分组，左侧列表也能直接点。<br>
        2. 大厅里拖动旋转视角、滚轮缩放，点发光的门就走进去。<br>
        3. 进入场景后<b>点击一下画面锁定鼠标</b>（像 CS:GO 一样），移动鼠标转动视角，WASD 走动，按 Esc 释放鼠标。<br>
        　· 锁定时屏幕中心出现准星，对准角色点击即可交谈；靠近后按 E 也可以。<br>
        4. 场景里可能有不止一个人：左上角任务面板会告诉你先找谁、再做什么。<br>
        　· 比如咖啡馆要先去吧台找 Emma 点单，再去取餐处找 Sam 取餐结账。<br>
        5. 对方用英语问你，<b>你也必须用英语回答</b>。按住麦克风说话，说完松开（或按空格）：<br>
        　· 教练立刻给分，并用颜色标出你每个词：绿色=命中关键词，红色=语法纠正<br>
        　· 不知道该怎么说？可以主动追问，比如 "What do you recommend?"，NPC 会额外回应<br>
        　· 「🎧 跟读练习」：先听慢速示范，再跟着读，系统给出跟读相似度<br>
        　· 「🔊 听一遍」可以重听地道说法，「＋生词本」收藏整句<br>
        6. 没接住的关键词会自动进生词本（顶部 📒）。生词本用<b>间隔重复（SRS）</b>安排复习：答对推远下次时间，答错很快重考。<br>
        7. 右下角喇叭按钮可切换程序化环境音与音效（咖啡馆、街道、海滩…每个场景都不同，全部本地合成）。<br>
        8. 没有麦克风？点“⌨️ 键盘”也能玩，教练照样评分。<br>
        9. 顶部 <b>🧩 句型工坊</b>（基于《12句英文解构法》）：① 解构——输入任何英文句子，自动拆出主语 / 动词 / 宾语 / 补语 / 介词短语并判定落在 12 句型中的哪一个；② 句型替换——同一句话换一种句型重说；③ 造句——给定句型公式和场景词汇，自己造一句；④ 12 句型表随时查阅。<br>
        　· 对话教练面板里的「🔍 拆这句」会直接把地道范例送进句型工坊拆给你看。<br>
        10. 顶部 <b>⏸</b> 可以随时冻结程序（快捷键 <b>P</b>）：渲染、音频、对话计时全部停摆；<b>切走页面 / 切到别的应用会自动冻结</b>，回来即自动恢复，学习进度不会丢。<br>
        11. 移动扩展：<b>默认奔跑</b>，按住 <b>Shift</b> 慢走；<b>C</b> 蹲下 / 起身；<b>空格</b> 跳跃（对话中空格仍是说话键）；<b>F</b> 开关<b>飞行模式</b>（空格上升 / Ctrl 下降 / Shift 慢飞，可飞遍整个空间）；<b>T</b> 打开<b>瞬移面板</b>，点目标（或按数字键）就带着一道光直接闪到目标面前。
      </div>
      <div class="overlay-actions"><button class="primary" id="btnHelpClose">知道了</button></div>`;
    el.overlay.classList.add("show");
    $("#btnHelpClose").onclick = closeOverlay;
  }

  /* ---------------- 绑定 ---------------- */
  function bind() {
    $("#btnLeave").onclick = leaveScene;
    el.exit.onclick = leaveScene;
    $("#btnHelp").onclick = showHelp;
    const vb = $("#btnVocab");
    if (vb) vb.onclick = showVocab;
    const pb2 = $("#btnPattern");
    if (pb2) pb2.onclick = () => { if (window.PatternLab) PatternLab.openLab(); };
    const sb = $("#btnSound");
    if (sb) {
      const syncSound = () => {
        const muted = !!(window.Sound && Sound.muted);
        sb.textContent = muted ? "🔇" : "🔊";
        sb.classList.toggle("muted", muted);
        sb.title = muted ? "开启声音" : "静音（环境音 + 音效）";
      };
      syncSound();
      sb.onclick = () => {
        if (!window.Sound) return;
        Sound.toggle();
        syncSound();
        toast(Sound.muted ? "已静音：环境音与音效关闭" : "已开启声音：环境音与音效（本地程序化合成）");
      };
    }
    document.addEventListener("click", e => {
      if (window.Sound && e.target && e.target.closest && e.target.closest("button")) Sound.sfx("click");
    });
    el.search.addEventListener("input", renderSidebar);

    /* ---- 标题页 / 暂停 / 设置 ---- */
    const startBtn = $("#btnStart");
    if (startBtn) startBtn.onclick = () => hideTitle();
    const contBtn = $("#btnContinue");
    if (contBtn) contBtn.onclick = () => hideTitle();
    const titleSet = $("#btnTitleSettings");
    if (titleSet) titleSet.onclick = openSettings;
    const titleHow = $("#btnTitleHowto");
    if (titleHow) titleHow.onclick = showHelp;
    const pb = $("#btnProgress");
    if (pb) pb.onclick = showProgress;
    const stBtn = $("#btnSettings");
    if (stBtn) stBtn.onclick = openSettings;

    /* ---- 冻结：切走页面自动冻结 + 主动冻结（⏸ 按钮 / P 键） ---- */
    if (window.Freeze) {
      Freeze.on("freeze", onFreeze);
      Freeze.on("unfreeze", onUnfreeze);
    }
    const fb = $("#btnFreeze");
    if (fb) fb.onclick = () => { if (window.Freeze) Freeze.toggle("manual"); };
    const resBtn = $("#btnResume");
    if (resBtn) resBtn.onclick = () => setPaused(false);
    const pset = $("#btnPauseSettings");
    if (pset) pset.onclick = openSettings;
    const phub = $("#btnPauseHub");
    if (phub) phub.onclick = () => { setPaused(false, true); closeSettings(); leaveScene(); };
    const ptitle = $("#btnPauseTitle");
    if (ptitle) ptitle.onclick = () => {
      setPaused(false, true);
      closeSettings();
      if (G.scene) leaveScene();
      showTitle();
    };
    const sClose = $("#btnSettingsClose");
    if (sClose) sClose.onclick = closeSettings;
    const chip = $("#chipASR");
    if (chip) chip.onclick = openSettings;

    // 设置项即时生效
    const qs = $("#setQuality");
    if (qs) qs.onchange = () => {
      SET.quality = qs.value; saveSettings(); applySettings();
      toast("画质：" + (SET.quality === "auto" ? "自动适配" : SET.quality === "2" ? "高" : SET.quality === "1" ? "中" : "低"));
    };
    const ss = $("#setSens");
    if (ss) ss.oninput = () => {
      SET.sens = parseFloat(ss.value) || 1;
      const v = $("#setSensVal"); if (v) v.textContent = SET.sens.toFixed(1);
      if (World.player && World.player.setSensitivity) World.player.setSensitivity(SET.sens);
      saveSettings();
    };
    const vs = $("#setView");
    if (vs) vs.onchange = () => {
      SET.view = vs.value === "first" ? "first" : "third";
      saveSettings();
      applyView(SET.view);
    };
    const volS = $("#setVol");
    if (volS) volS.oninput = () => {
      SET.vol = parseFloat(volS.value) || 0; saveSettings();
      if (window.Sound) Sound.setVolume(SET.vol);
    };
    const mvolS = $("#setMusicVol");
    if (mvolS) mvolS.oninput = () => {
      SET.musicVol = parseFloat(mvolS.value) || 0; saveSettings();
      if (window.Music) Music.setVolume(SET.musicVol);
    };
    const veS = $("#setVoiceEngine");
    if (veS) veS.onchange = () => {
      SET.voiceEngine = veS.value; saveSettings(); syncEngineChip();
      toast("语音识别引擎：" + (SET.voiceEngine === "local" ? "本地 Whisper" : SET.voiceEngine === "webspeech" ? "浏览器云端" : "自动"));
      if (SET.voiceEngine === "local") ensureASR();
    };
    const amS = $("#setASRModel");
    if (amS) amS.onchange = () => {
      SET.asrModel = amS.value; saveSettings();
      if (window.ASR) { ASR.unload(); ASR.setModel(SET.asrModel); }
      const p = $("#asrProg"); if (p) p.style.width = "0%";
      const st = $("#asrStatus");
      if (st) st.textContent = "模型已切换，首次加载需下载权重（之后离线可用）";
    };
    const asrBtn = $("#btnASRLoad");
    if (asrBtn) asrBtn.onclick = async () => {
      await ensureASR();
      syncEngineChip();
    };
    // AI 设置
    const aiOn = $("#setAIOn");
    if (aiOn) aiOn.onchange = () => {
      if (!window.AI) return;
      AI.setConfig({ enabled: !!aiOn.checked });
      const st = $("#aiStatus");
      if (st) st.textContent = aiOn.checked ? "已启用 — 每轮会请求大模型精评" : "未启用 — 教练使用本地规则引擎";
    };
    const aiMode = $("#setAIMode");
    if (aiMode) aiMode.onchange = () => {
      if (!window.AI) return;
      const c = AI.setConfig({ mode: aiMode.value });
      const url = $("#setAIUrl"); if (url) url.value = c.baseUrl || "";
      const md = $("#setAIModel"); if (md) md.value = c.model || "";
    };
    const aiUrl = $("#setAIUrl");
    if (aiUrl) aiUrl.onchange = () => { if (window.AI) AI.setConfig({ baseUrl: aiUrl.value.trim() }); };
    const aiModel = $("#setAIModel");
    if (aiModel) aiModel.onchange = () => { if (window.AI) AI.setConfig({ model: aiModel.value.trim() }); };
    const aiKey = $("#setAIKey");
    if (aiKey) aiKey.onchange = () => { if (window.AI) AI.setConfig({ apiKey: aiKey.value.trim() }); };
    const aiTest = $("#btnAITest");
    if (aiTest) aiTest.onclick = async () => {
      const st = $("#aiStatus");
      if (!window.AI) { if (st) st.textContent = "AI 模块未加载"; return; }
      if (st) st.textContent = "正在测试连接…";
      const r = await AI.testConnection();
      if (st) st.textContent = r.message;
    };
    const rp = $("#btnResetProgress");
    if (rp) rp.onclick = () => {
      if (!window.Progress) return;
      Progress.reset();
      toast("学习文件已重置");
      if (el.overlay.classList.contains("show")) showProgress();
    };
    const cv2 = $("#btnClearVocab2");
    if (cv2) cv2.onclick = () => {
      G.vocab = []; saveVocab();
      toast("生词本已清空");
    };

    document.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        const sp = $("#settingsPanel");
        if (sp && !sp.classList.contains("hidden")) { closeSettings(); return; }
        const ov = el.overlay;
        if (ov.classList.contains("show")) { closeOverlay(); return; }
        if (tpOpen) { closeTeleport(); return; }
        if (typeOpen) { closeTypeBar(); return; }
        togglePause();
      }
    });

    el.mic.addEventListener("pointerdown", e => {
      e.preventDefault();
      try { el.mic.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      beginListen();
    });
    el.mic.addEventListener("pointerup", e => { e.preventDefault(); endListen(); });
    el.mic.addEventListener("pointercancel", () => endListen());

    document.addEventListener("keydown", e => {
      if (isTyping(e)) return;   // 正在输入文字（复习拼写 / 键盘输入）：空格、V 等都不拦截
      // P 键：主动冻结 / 解冻（任何界面下都可用）
      if (!e.repeat && e.key && e.key.toLowerCase() === "p" && window.Freeze) {
        e.preventDefault();
        Freeze.toggle("manual");
        return;
      }
      const k = e.key ? e.key.toLowerCase() : "";
      // 瞬移面板打开时：数字键 1~9 选择目标
      if (tpOpen && /^[1-9]$/.test(e.key)) {
        e.preventDefault(); pickTeleport(parseInt(e.key, 10) - 1); return;
      }
      // 空格：自由探索时跳跃；对话中仍是「按住说话」
      if (e.code === "Space" && !typeOpen && G.scene && !e.repeat) {
        e.preventDefault();
        if (!G.dialogue && World.player && World.player.active) { World.player.jump(); return; }
        beginListen();
      }
      // C 键：蹲下 / 起身
      if (!e.repeat && !typeOpen && k === "c" && G.scene && World.player && World.player.active) {
        e.preventDefault();
        const c = World.player.toggleCrouch();
        toast(c ? "已蹲下（C 键起身）" : "已起身");
      }
      // F 键：飞行模式（整个空间自由飞）
      if (!e.repeat && !typeOpen && k === "f" && G.scene && World.player && World.player.active) {
        e.preventDefault();
        const on = World.player.toggleFly();
        toast(on ? "✈️ 飞行模式：空格上升 / Ctrl 下降 / Shift 慢飞 / F 退出" : "已退出飞行模式", 3000);
      }
      // T 键：瞬移面板（指定目标，闪到目标面前）
      if (!e.repeat && !typeOpen && k === "t" && G.scene && World.player && World.player.active) {
        e.preventDefault();
        toggleTeleport();
        return;
      }
      // V 键切换第一人称 / 第三人称
      if (!e.repeat && !typeOpen && k === "v"
        && World.player && World.player.active) {
        const v = applyView(World.player.view === "first" ? "third" : "first");
        toast(v === "first" ? "已切换到第一人称（V 键可切回）" : "已切换到第三人称");
      }
    });
    document.addEventListener("keyup", e => {
      if (isTyping(e)) return;
      if (e.code === "Space" && !typeOpen && G.scene && G.dialogue) {
        e.preventDefault();
        endListen();
      }
    });

    el.type.onclick = () => (typeOpen ? closeTypeBar() : openTypeBar());

    $("#btnHint").onclick = () => {
      const step = currentStep();
      if (!step) return;
      const t = tune();
      const h = Coach.hint(step);
      const kw = (step.expect || []).slice(0, 6).join(" / ");

      if (t.hint === "keyword") {
        el.coachState.textContent = "提示：把这些关键词连成一句完整的英文";
        el.coachBody.innerHTML = `
          <div class="say-this"><div class="lbl">Keywords</div><div class="txt">${escapeHtml(kw)}</div></div>`;
        return;
      }

      el.coachState.textContent = t.hint === "full" ? "提示：照着首字母把整句说出来" : "Hint: use the first letters";
      el.coachBody.innerHTML = `
        <ul class="c-list">
          ${t.hint === "full" ? `<li><span class="k tip">中文</span><div>这一步要回应的是：${escapeHtml(step.sampleZh || "用英文回应对方（照着下面的结构说）")}</div></li>` : ""}
          <li><span class="k tip">结构</span><div><code>${escapeHtml(h)}</code></div></li>
        </ul>
        <div class="say-this"><div class="lbl">Keywords</div><div class="txt">${escapeHtml(kw)}</div></div>`;
    };

    $("#btnRepeat").onclick = replay;

    el.walk.onclick = () => {
      World.focusDialogue(false);
      toast("已切回自由视角：WASD 走走看看，回到角色身边按 E 继续这场对话", 3600);
    };

    el.overlay.addEventListener("click", e => { if (e.target === el.overlay) closeOverlay(); });
    window.addEventListener("beforeunload", () => Speech.abort());
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    load();
    loadSettings();
    renderSidebar();
    updateHud();
    if (window.Sound) { Sound.init(); Sound.loadVolume(); }
    if (window.Music) Music.init({ master: 0.7 });
    if (window.AI) AI.load();
    if (window.Progress) Progress.load();
    if (window.PatternLab) {
      PatternLab.onProgress = r => {
        const xp = r.ok ? 10 : 2;
        G.xp += xp;
        if (r.ok) G.coins += 1;
        save();
        updateHud();
      };
    }

    Promise.resolve()
      .then(() => World.init())
      .then(() => {
        applySettings();
        syncEngineChip();
        if (World.engine && World.engine.onUpdate) {
          World.engine.onUpdate(updateGuidance);
          // 实时帧率：约每 0.3s 刷新一次 HUD 显示，并按档位着色
          let fpsAt = 0;
          World.engine.onUpdate(() => {
            const now = performance.now();
            if (now - fpsAt < 300 || !el.fps) return;
            fpsAt = now;
            const f = Math.round(World.engine.fps || 0);
            el.fps.textContent = f;
            const box = el.fps.parentElement;
            if (box) box.className = "stat fps " + (f >= 50 ? "good" : f >= 30 ? "mid" : "bad");
          });
        }
        World.onPickScene(id => enterScene(id));
        World.onNpcTap(idx => (G.dialogue ? replay() : startDialogue(idx)));
        World.onNear(it => {
          if (G.dialogue || !it) { el.near.classList.add("hidden"); return; }
          el.nearLabel.textContent = it.label || "交谈 · Talk";
          el.near.classList.remove("hidden");
        });
        World.onAct(it => {
          if (!G.dialogue) {
            if (it && it.npc != null) { startDialogue(it.npc); return; }
            if (it && it.act && it.act !== "talk") { tryInteract(it); return; }
            startDialogue(G.npcIndex);
            return;
          }
          if (World.player && World.player.mode !== "focus") {
            World.focusDialogue(true);
            World.setSubtitle(currentStep() ? currentStep().npc : "");
          }
        });
      })
      .catch(e => {
        console.error(e);
        toast("3D 世界初始化失败，请用支持 WebGPU / WebGL2 的 Chrome / Edge 打开。", 6000);
      });

    bind();

    // 标题页（首次进入 / 每次启动都展示，像正式游戏那样）
    showTitle();
    if (window.Music) Music.setTheme("hub");

    setTimeout(() => {
      el.loading.classList.add("done");
      if (!Speech.listenSupported) {
        el.coachState.textContent = "当前浏览器不支持语音识别，请用 Chrome / Edge，或点“键盘”输入。";
      }
    }, 620);
  }

  return { init, state: G };
})();
