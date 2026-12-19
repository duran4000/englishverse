/* =====================================================================
 * EnglishVerse · 程序化音频层（零外部音频资源）
 * 1) 环境音：按场景 theme 用 WebAudio 合成（咖啡馆/街道/海滩/派对…）
 * 2) 音效：UI 点击 / 答对 / 答错 / 任务推进 / 金币 …
 * 3) 静音持久化：localStorage englishverse.sound.v1
 * 首次用户手势后解锁 AudioContext，避免浏览器自动播放限制。
 * ===================================================================== */

const Sound = (() => {
  const MUTE_KEY = "englishverse.sound.v1";
  const MASTER = 0.55;

  let ctx = null, master = null, ambBus = null, sfxBus = null;
  let noiseBuf = null;
  let muted = false;
  let volume = 1.0;
  let unlocked = false;
  let pendingTheme = "hub";
  let currentTheme = null;
  let ambNodes = [];
  let evTimers = new Set();
  let ambKillTimer = null;

  const targetMasterGain = () => muted ? 0 : MASTER * volume;

  function loadMuted() {
    try { muted = localStorage.getItem(MUTE_KEY) === "1"; } catch (e) { muted = false; }
  }
  function saveMuted() {
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch (e) { /* ignore */ }
  }

  /* ---------------- 基础设施 ---------------- */
  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch (e) {
      ctx = null;
      return null;
    }
    master = ctx.createGain();
    master.gain.value = targetMasterGain();
    master.connect(ctx.destination);

    ambBus = ctx.createGain();
    ambBus.gain.value = 0.9;
    ambBus.connect(master);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.9;
    sfxBus.connect(master);

    // 2 秒白噪声缓冲，所有环境声/音效共用
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function unlock() {
    if (unlocked) return;
    const c = ensureCtx();
    if (!c) return;
    unlocked = true;
    if (c.state === "suspended") {
      c.resume().then(() => {
        // 首次解锁后补播环境音
        if (pendingTheme && !currentTheme) startAmbient(pendingTheme);
      }).catch(() => { /* ignore */ });
    } else if (pendingTheme && !currentTheme) {
      startAmbient(pendingTheme);
    }
  }

  function init() {
    loadMuted();
    ensureCtx();
    const kick = () => unlock();
    window.addEventListener("pointerdown", kick, { passive: true });
    window.addEventListener("keydown", kick, { passive: true });
    window.addEventListener("touchstart", kick, { passive: true });
  }

  /* ---------------- 通用节点 ---------------- */
  function noiseSrc(loop = true) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = loop;
    return s;
  }

  function envGain(v = 0) {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }

  function lfo(freq, depth, target) {
    const o = ctx.createOscillator();
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = depth;
    o.connect(g);
    g.connect(target);
    o.start();
    return o;
  }

  /** 持续噪声层：type=filters 类型 */
  function bed(freq, q, gain, type = "bandpass", opts = {}) {
    const s = noiseSrc(true);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = envGain(gain);
    s.connect(f);
    f.connect(g);
    g.connect(ambBus);
    s.start(0, Math.random() * 1.5);
    const nodes = [s, f, g];
    if (opts.lfo) {
      const l = lfo(opts.lfo[0], opts.lfo[1], g.gain);
      nodes.push(l);
    }
    return nodes;
  }

  /** 持续振荡层（pad / hum） */
  function drone(freq, gain, type = "sine", detune = 0) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    const g = envGain(gain);
    o.connect(g);
    g.connect(ambBus);
    o.start();
    return [o, g];
  }

  function every(minMs, maxMs, fn) {
    const tick = () => {
      if (!ctx || ctx.state === "closed") return;
      try { fn(); } catch (e) { /* ignore */ }
      const id = setTimeout(() => {
        evTimers.delete(id);
        tick();
      }, minMs + Math.random() * Math.max(0, maxMs - minMs));
      evTimers.add(id);
    };
    const id = setTimeout(() => {
      evTimers.delete(id);
      tick();
    }, minMs + Math.random() * Math.max(0, maxMs - minMs));
    evTimers.add(id);
  }

  /* ---------------- 环境音配方 ---------------- */
  function ambNode(nodes) { ambNodes.push(...nodes); }

  function startAmbient(theme) {
    if (!ctx || !unlocked) { pendingTheme = theme; return; }
    if (theme === currentTheme) return;
    stopAmbient();

    currentTheme = theme;
    if (ambKillTimer) { clearTimeout(ambKillTimer); ambKillTimer = null; }

    const add = (...groups) => groups.forEach(gr => ambNode(gr));

    switch (theme) {
      case "cafe": {
        // 室内人声低语 + 咖啡机蒸汽 + 偶发杯碟
        add(bed(360, 0.7, 0.05, "bandpass", { lfo: [0.13, 0.018] }));
        add(bed(1800, 0.9, 0.016, "bandpass", { lfo: [0.07, 0.008] }));
        add(bed(90, 0.5, 0.03, "lowpass"));
        every(2200, 5200, () => clink(0.05));
        every(5000, 9000, () => steamBurst(0.03));
        break;
      }
      case "restaurant": {
        add(bed(420, 0.6, 0.055, "bandpass", { lfo: [0.11, 0.02] }));
        add(bed(2400, 0.8, 0.014, "bandpass"));
        add(bed(120, 0.5, 0.035, "lowpass"));
        every(1800, 4200, () => clink(0.06));
        every(4000, 8000, () => beep(880, 0.03));
        break;
      }
      case "pub": {
        add(bed(300, 0.5, 0.065, "bandpass", { lfo: [0.09, 0.025] }));
        add(bed(110, 0.5, 0.045, "lowpass"));
        add(drone(196, 0.012, "triangle", -8), drone(246.9, 0.01, "triangle", 6));
        every(1600, 3600, () => clink(0.06));
        every(7000, 13000, () => murmurSwell(0.05));
        break;
      }
      case "street": {
        // 城市车流 + 远车掠过 + 鸟鸣
        add(bed(220, 0.4, 0.07, "lowpass", { lfo: [0.16, 0.025] }));
        add(bed(900, 0.5, 0.022, "bandpass", { lfo: [0.09, 0.01] }));
        every(3500, 8000, () => whoosh(0.07));
        every(6000, 12000, () => chirp(0.045));
        break;
      }
      case "shop": {
        add(drone(55, 0.03, "sine"), drone(110, 0.012, "triangle"));
        add(bed(600, 0.4, 0.022, "lowpass"));
        add(bed(2800, 0.8, 0.012, "bandpass"));
        every(8000, 15000, () => beep(1320, 0.028));
        break;
      }
      case "room": {
        add(bed(240, 0.4, 0.028, "lowpass"));
        add(drone(62, 0.012, "sine"));
        every(1000, 1000, () => tick(0.022));
        break;
      }
      case "clinic": {
        add(bed(320, 0.4, 0.024, "lowpass"));
        add(drone(120, 0.008, "sine"));
        every(1000, 1000, () => tick(0.02));
        every(9000, 16000, () => beep(1047, 0.025, true));
        break;
      }
      case "hotel": {
        // 大堂：暖 pad + 偶发钢琴音
        add(bed(260, 0.4, 0.03, "lowpass", { lfo: [0.08, 0.01] }));
        add(drone(196, 0.016, "sine"), drone(246.94, 0.012, "sine", 5), drone(293.66, 0.01, "sine", -4));
        every(3000, 6000, () => pianoNote());
        break;
      }
      case "party": {
        // 低频鼓点 + 高帽 + 合成贝斯，低音量循环
        add(drone(55, 0.022, "sine"));
        every(500, 500, () => kick(0.1));
        every(250, 250, () => hat(0.02));
        every(2000, 2000, () => synthBar());
        break;
      }
      case "beach": {
        // 海浪：低通噪声缓慢起伏 + 海鸥
        add(bed(520, 0.35, 0.075, "lowpass", { lfo: [0.14, 0.045] }));
        add(bed(180, 0.4, 0.05, "lowpass", { lfo: [0.09, 0.025] }));
        every(5000, 11000, () => gull(0.04));
        break;
      }
      case "office": {
        add(bed(280, 0.4, 0.03, "lowpass"));
        add(drone(100, 0.01, "sine"));
        every(3500, 7500, () => keys());
        break;
      }
      case "airport": {
        add(bed(380, 0.5, 0.05, "bandpass", { lfo: [0.1, 0.015] }));
        add(bed(140, 0.5, 0.04, "lowpass"));
        every(11000, 18000, () => paChime());
        break;
      }
      case "stage": {
        add(bed(260, 0.4, 0.028, "lowpass"));
        add(drone(82.4, 0.014, "sine"), drone(164.8, 0.008, "triangle", 4));
        every(7000, 14000, () => murmurSwell(0.035));
        break;
      }
      default: {
        // hub 大厅：空灵 pad + 闪烁高音
        add(bed(320, 0.4, 0.024, "lowpass", { lfo: [0.06, 0.01] }));
        add(drone(130.81, 0.02, "sine"), drone(196, 0.014, "sine", 6), drone(329.63, 0.008, "triangle", -5));
        every(2600, 5200, () => sparkle(0.028));
        break;
      }
    }
  }

  function stopAmbient() {
    for (const id of evTimers) clearTimeout(id);
    evTimers.clear();
    const old = ambNodes;
    ambNodes = [];
    currentTheme = null;
    if (!ctx || !old.length) return;
    // 淡出后断开，避免切场景爆音
    const t = ctx.currentTime;
    try {
      for (const n of old) {
        if (n.gain && typeof n.gain.gain === "object") {
          n.gain.gain.cancelScheduledValues(t);
          n.gain.gain.setValueAtTime(n.gain.gain.value, t);
          n.gain.gain.linearRampToValueAtTime(0, t + 0.35);
        }
      }
    } catch (e) { /* ignore */ }
    ambKillTimer = setTimeout(() => {
      for (const n of old) {
        try { if (n.stop) n.stop(); } catch (e) { /* ignore */ }
        try { n.disconnect(); } catch (e) { /* ignore */ }
      }
    }, 420);
  }

  function setTheme(theme) {
    pendingTheme = theme || "hub";
    if (!ctx) { ensureCtx(); return; }
    if (!unlocked) return; // 解锁后统一补播
    startAmbient(pendingTheme);
  }

  /* ---------------- 冻结 / 恢复 ---------------- */
  /* 冻结时停掉环境音（AudioContext 保持运行，解除后原地续播，不重建节点） */
  let pausedTheme = null;
  function pause() {
    pausedTheme = currentTheme || pendingTheme || null;
    stopAmbient();
    return pausedTheme;
  }
  function resume() {
    if (!pausedTheme) return false;
    const t = pausedTheme;
    pausedTheme = null;
    if (!ctx || !unlocked) { pendingTheme = t; return true; }
    startAmbient(t);
    return true;
  }

  /* ---------------- 环境音小事件（也是程序化合成） ---------------- */
  function ping(freq, dur, gain, type = "sine", dest) {
    if (!ctx || !unlocked) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = envGain(0);
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g);
    g.connect(dest || sfxBus);
    o.start();
    o.stop(ctx.currentTime + dur + 0.03);
  }

  function clink(gain = 0.05) {
    if (!ctx || !unlocked) return;
    const f = 1900 + Math.random() * 1400;
    ping(f, 0.18, gain, "sine", ambBus);
    ping(f * 1.5, 0.1, gain * 0.5, "sine", ambBus);
  }
  function steamBurst(gain = 0.03) {
    if (!ctx || !unlocked) return;
    const s = noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = 2400;
    const g = envGain(0);
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    s.connect(f); f.connect(g); g.connect(ambBus);
    s.start(); s.stop(ctx.currentTime + 1);
  }
  function murmurSwell(gain = 0.05) {
    if (!ctx || !unlocked) return;
    const s = noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass"; f.frequency.value = 380 + Math.random() * 180; f.Q.value = 0.6;
    const g = envGain(0);
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + 1.2);
    g.gain.linearRampToValueAtTime(0, ctx.currentTime + 3.4);
    s.connect(f); f.connect(g); g.connect(ambBus);
    s.start(0, Math.random()); s.stop(ctx.currentTime + 3.5);
  }
  function whoosh(gain = 0.07) {
    if (!ctx || !unlocked) return;
    const s = noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass"; f.Q.value = 1.2;
    const t = ctx.currentTime;
    f.frequency.setValueAtTime(260, t);
    f.frequency.exponentialRampToValueAtTime(1100, t + 0.7);
    f.frequency.exponentialRampToValueAtTime(240, t + 1.6);
    const g = envGain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.7);
    g.gain.linearRampToValueAtTime(0, t + 1.7);
    s.connect(f); f.connect(g); g.connect(ambBus);
    s.start(0, Math.random()); s.stop(t + 1.8);
  }
  function chirp(gain = 0.045) {
    if (!ctx || !unlocked) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(2400 + Math.random() * 500, t + i * 0.14);
      o.frequency.exponentialRampToValueAtTime(3400, t + i * 0.14 + 0.07);
      const g = envGain(0);
      g.gain.setValueAtTime(0, t + i * 0.14);
      g.gain.linearRampToValueAtTime(gain, t + i * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.14 + 0.1);
      o.connect(g); g.connect(ambBus);
      o.start(t + i * 0.14); o.stop(t + i * 0.14 + 0.12);
    }
  }
  function beep(freq = 880, gain = 0.03, two = false) {
    if (!ctx || !unlocked) return;
    ping(freq, 0.14, gain, "sine", ambBus);
    if (two) ping(freq * 0.75, 0.22, gain, "sine", ambBus);
  }
  function tick(gain = 0.02) {
    if (!ctx || !unlocked) return;
    ping(1600 + Math.random() * 200, 0.035, gain, "square", ambBus);
  }
  function pianoNote() {
    if (!ctx || !unlocked) return;
    const scale = [261.6, 293.7, 329.6, 392, 440, 523.3];
    const f = scale[Math.floor(Math.random() * scale.length)];
    ping(f, 1.6, 0.035, "sine", ambBus);
    ping(f * 2, 1.1, 0.015, "sine", ambBus);
  }
  function kick(gain = 0.1) {
    if (!ctx || !unlocked) return;
    const o = ctx.createOscillator();
    o.type = "sine";
    const t = ctx.currentTime;
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    const g = envGain(0);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(ambBus);
    o.start(t); o.stop(t + 0.25);
  }
  function hat(gain = 0.02) {
    if (!ctx || !unlocked) return;
    const s = noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = 7000;
    const g = envGain(0);
    const t = ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f); f.connect(g); g.connect(ambBus);
    s.start(0, Math.random()); s.stop(t + 0.06);
  }
  function synthBar() {
    if (!ctx || !unlocked) return;
    const notes = [110, 130.8, 146.8, 110];
    const t = ctx.currentTime;
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      const fl = ctx.createBiquadFilter();
      fl.type = "lowpass"; fl.frequency.value = 420;
      const g = envGain(0);
      g.gain.setValueAtTime(0, t + i * 0.5);
      g.gain.linearRampToValueAtTime(0.035, t + i * 0.5 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.5 + 0.42);
      o.connect(fl); fl.connect(g); g.connect(ambBus);
      o.start(t + i * 0.5); o.stop(t + i * 0.5 + 0.46);
    });
  }
  function gull(gain = 0.04) {
    if (!ctx || !unlocked) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      const s = t + i * 0.35;
      o.frequency.setValueAtTime(1500, s);
      o.frequency.exponentialRampToValueAtTime(950, s + 0.28);
      const g = envGain(0);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(gain, s + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.3);
      o.connect(g); g.connect(ambBus);
      o.start(s); o.stop(s + 0.32);
    }
  }
  function keys() {
    if (!ctx || !unlocked) return;
    const t = ctx.currentTime;
    const n = 4 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const s = t + i * 0.09 + Math.random() * 0.03;
      const src = noiseSrc(false);
      const f = ctx.createBiquadFilter();
      f.type = "bandpass"; f.frequency.value = 1800 + Math.random() * 900; f.Q.value = 2;
      const g = envGain(0);
      g.gain.setValueAtTime(0.025, s);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.035);
      src.connect(f); f.connect(g); g.connect(ambBus);
      src.start(0, Math.random()); src.stop(s + 0.05);
    }
  }
  function paChime() {
    if (!ctx || !unlocked) return;
    ping(784, 0.5, 0.04, "sine", ambBus);
    setTimeout(() => ping(659.3, 0.7, 0.04, "sine", ambBus), 320);
  }
  function sparkle(gain = 0.028) {
    if (!ctx || !unlocked) return;
    const scale = [880, 1046.5, 1174.7, 1318.5, 1568];
    const f = scale[Math.floor(Math.random() * scale.length)];
    ping(f, 1.2, gain, "sine", ambBus);
    ping(f * 2, 0.8, gain * 0.4, "sine", ambBus);
  }

  /* ---------------- 前景音效 ---------------- */
  const SFX = {
    click() {
      if (!ctx || !unlocked) return;
      ping(680, 0.07, 0.08, "triangle");
      ping(920, 0.05, 0.04, "sine");
    },
    open() {
      if (!ctx || !unlocked) return;
      whooshSfx(0.06);
      ping(523.3, 0.12, 0.07, "sine");
      setTimeout(() => ping(784, 0.18, 0.06, "sine"), 90);
    },
    success() {
      if (!ctx || !unlocked) return;
      const notes = [523.3, 659.3, 784, 1046.5];
      notes.forEach((f, i) => setTimeout(() => {
        ping(f, 0.28, 0.09, "sine");
        ping(f * 2, 0.18, 0.025, "triangle");
      }, i * 85));
    },
    fail() {
      if (!ctx || !unlocked) return;
      ping(233, 0.22, 0.08, "triangle");
      setTimeout(() => ping(185, 0.3, 0.07, "triangle"), 130);
    },
    quest() {
      if (!ctx || !unlocked) return;
      const notes = [392, 523.3, 659.3, 784, 1046.5];
      notes.forEach((f, i) => setTimeout(() => ping(f, 0.34, 0.085, "sine"), i * 95));
    },
    coin() {
      if (!ctx || !unlocked) return;
      ping(1318.5, 0.09, 0.06, "square");
      setTimeout(() => ping(1760, 0.16, 0.05, "square"), 75);
    },
    pop() {
      if (!ctx || !unlocked) return;
      const o = ctx.createOscillator();
      o.type = "sine";
      const t = ctx.currentTime;
      o.frequency.setValueAtTime(420, t);
      o.frequency.exponentialRampToValueAtTime(880, t + 0.1);
      const g = envGain(0);
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.16);
    },
    step() {
      if (!ctx || !unlocked) return;
      const s = noiseSrc(false);
      const f = ctx.createBiquadFilter();
      f.type = "lowpass"; f.frequency.value = 260;
      const t = ctx.currentTime;
      const g = envGain(0);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      s.connect(f); f.connect(g); g.connect(sfxBus);
      s.start(0, Math.random()); s.stop(t + 0.1);
    },
    start() {
      if (!ctx || !unlocked) return;
      ping(440, 0.18, 0.06, "sine");
      setTimeout(() => ping(660, 0.28, 0.06, "sine"), 110);
    },
    shadow() {
      if (!ctx || !unlocked) return;
      ping(880, 0.12, 0.05, "sine");
      setTimeout(() => ping(1174.7, 0.22, 0.05, "sine"), 100);
    }
  };

  function whooshSfx(gain = 0.06) {
    const s = noiseSrc(false);
    const f = ctx.createBiquadFilter();
    f.type = "bandpass"; f.Q.value = 1.0;
    const t = ctx.currentTime;
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(1400, t + 0.25);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.5);
    const g = envGain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.2);
    g.gain.linearRampToValueAtTime(0, t + 0.52);
    s.connect(f); f.connect(g); g.connect(sfxBus);
    s.start(0, Math.random()); s.stop(t + 0.55);
  }

  function sfx(name) {
    if (!ctx || muted || !unlocked) return;
    try { if (SFX[name]) SFX[name](); } catch (e) { /* ignore */ }
  }

  /* ---------------- 音量 / 静音 ---------------- */
  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    try { localStorage.setItem("englishverse.vol.v1", String(volume)); } catch (e) { /* ignore */ }
    if (master && ctx) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(targetMasterGain(), t + 0.15);
    }
    return volume;
  }
  function setMuted(v) {
    muted = !!v;
    saveMuted();
    if (master && ctx) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(targetMasterGain(), t + 0.18);
    }
    return muted;
  }
  function toggle() { return setMuted(!muted); }
  function loadVolume() {
    try { const v = parseFloat(localStorage.getItem("englishverse.vol.v1")); if (!isNaN(v)) volume = Math.max(0, Math.min(1, v)); } catch (e) { /* ignore */ }
    return volume;
  }

  return {
    init,
    setTheme,
    sfx,
    toggle,
    setMuted,
    setVolume,
    loadVolume,
    pause,
    resume,
    get volume() { return volume; },
    get muted() { return muted; },
    get unlocked() { return unlocked; },
    get theme() { return currentTheme; }
  };
})();

window.Sound = Sound;
