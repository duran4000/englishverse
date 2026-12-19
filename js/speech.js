/* =====================================================================
 * EnglishVerse · 语音层
 * 1) 识别：Web Speech API（Chrome / Edge 支持，需 localhost 或 https）
 * 2) 合成：speechSynthesis，按国家 locale 切换口音
 * ===================================================================== */

const Speech = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;

  const listenSupported = !!SR;
  const speakSupported = !!synth;

  let locale = "en-US";
  let voices = [];
  let recog = null;
  let listening = false;
  let finalText = "";
  let interimText = "";
  let handlers = {};
  let speakTimer = null;

  /* ---------------- 语音列表 ---------------- */
  function loadVoices() {
    if (!synth) return;
    voices = synth.getVoices() || [];
  }
  loadVoices();
  if (synth) synth.onvoiceschanged = loadVoices;

  const FEMALE = ["samantha", "zira", "susan", "karen", "moira", "tessa", "fiona", "aria", "jenny", "female", "google uk english female", "google us english"];
  const MALE = ["daniel", "alex", "david", "mark", "george", "guy", "ryan", "male", "oliver", "thomas"];

  /**
   * 按 locale 找最合适的声音
   * @param {string} want 目标 locale，如 en-GB
   * @param {string} gender "female" | "male"
   */
  function pickVoice(want, gender) {
    if (!voices.length) loadVoices();
    const pref = (want || "en-US").split("-")[0];
    const exact = voices.filter(v => v.lang && v.lang.replace("_", "-").toLowerCase() === want.toLowerCase());
    const loose = voices.filter(v => v.lang && v.lang.toLowerCase().startsWith(pref));
    const pool = exact.length ? exact : (loose.length ? loose : voices);
    if (!pool.length) return null;

    const bag = gender === "male" ? MALE : FEMALE;
    const scored = pool.map(v => {
      const n = (v.name || "").toLowerCase();
      let s = 0;
      if (bag.some(k => n.includes(k))) s += 10;
      if (n.includes("natural") || n.includes("neural")) s += 4;
      if (n.includes("google")) s += 3;
      if (n.includes("microsoft")) s += 2;
      if (v.localService) s += 1;
      return { v, s };
    });
    scored.sort((a, b) => b.s - a.s);
    return scored[0].v;
  }

  function setLocale(l) {
    locale = l || "en-US";
  }

  /* ---------------- 朗读 ---------------- */
  /**
   * 朗读一句英文，返回 Promise（播完/失败都会 resolve，不会 reject）
   */
  function speak(text, opts = {}) {
    return new Promise(resolve => {
      if (!synth || !text) return resolve();
      stopSpeak();

      const u = new SpeechSynthesisUtterance(text);
      const lang = opts.locale || locale;
      u.lang = lang;
      u.rate = opts.rate != null ? opts.rate : 0.95;
      u.pitch = opts.pitch != null ? opts.pitch : 1.0;
      u.volume = 1;

      const v = pickVoice(lang, opts.gender || "female");
      if (v) u.voice = v;

      // 词边界回调：驱动角色口型（Chrome / Edge 支持 onboundary）
      if (opts.onWord) {
        u.onboundary = ev => {
          try { opts.onWord(ev.charIndex || 0); } catch (e) { /* ignore */ }
        };
      }

      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(speakTimer);
        resolve();
      };
      u.onend = finish;
      u.onerror = finish;

      // 兜底：某些浏览器不触发 onend（英文 TTS 约每秒 16 个字符）
      const est = 800 + (text.length / 16) * 1000 / (u.rate || 1);
      speakTimer = setTimeout(finish, Math.min(est, 20000));

      try {
        synth.speak(u);
      } catch (e) {
        finish();
      }
    });
  }

  function stopSpeak() {
    if (!synth) return;
    try { synth.cancel(); } catch (e) { /* ignore */ }
  }

  /* ---------------- 识别 ---------------- */
  function buildRecog() {
    if (!SR) return null;
    const r = new SR();
    r.lang = locale;
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;

    r.onresult = ev => {
      interimText = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = res[0] ? res[0].transcript : "";
        if (res.isFinal) finalText += " " + txt;
        else interimText += " " + txt;
      }
      if (handlers.onInterim) handlers.onInterim((finalText + " " + interimText).trim());
    };

    r.onerror = ev => {
      listening = false;
      if (handlers.onError) handlers.onError(ev.error || "unknown");
    };

    r.onend = () => {
      const wasListening = listening;
      listening = false;
      const out = (finalText || interimText).trim().replace(/\s+/g, " ");
      if (handlers.onEnd) handlers.onEnd(out, wasListening);
    };

    return r;
  }

  /**
   * 开始录音
   * @param {object} h { onInterim, onEnd, onError }
   */
  function startListen(h) {
    if (!listenSupported) {
      if (h && h.onError) h.onError("unsupported");
      return false;
    }
    handlers = h || {};
    finalText = "";
    interimText = "";
    stopSpeak();

    try {
      recog = buildRecog();
      recog.lang = locale;
      recog.start();
      listening = true;
      return true;
    } catch (e) {
      // 上一次会话未完全释放
      listening = false;
      if (h && h.onError) h.onError("start-failed");
      return false;
    }
  }

  function stopListen() {
    if (!recog) return;
    try { recog.stop(); } catch (e) { /* ignore */ }
  }

  function abort() {
    try { if (recog) recog.abort(); } catch (e) { /* ignore */ }
    listening = false;
    stopSpeak();
  }

  return {
    listenSupported,
    speakSupported,
    setLocale,
    speak,
    stopSpeak,
    startListen,
    stopListen,
    abort,
    get listening() { return listening; }
  };
})();
