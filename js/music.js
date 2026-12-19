/* =====================================================================
 * EnglishVerse · 程序化配乐层（零外部音频资源）
 * ---------------------------------------------------------------------
 * 与 audio.js 的环境音总线完全独立：这里只负责"场景氛围音乐"。
 * 1) 每个场景主题一套和声 + 配器方案，全部用 WebAudio 原生节点合成
 * 2) 前瞻式调度器（lookahead scheduler）按音频时钟排程，避免漂移
 * 3) 切换主题：旧曲 0.9s 淡出，新曲 1.4s 淡入（交叉淡化）
 * 4) 音量整体压低（peak 约 0.06~0.12），不盖过人声 TTS
 * ===================================================================== */

const Music = (() => {
  /* ---------------- 全局状态 ---------------- */
  const FADE_OUT = 0.9;      // 切歌淡出时长（秒）
  const FADE_IN = 1.4;       // 新曲淡入时长（秒）
  const SCHED_AHEAD = 0.28;  // 调度前瞻（秒）
  const SCHED_TICK = 60;     // 调度器心跳（毫秒）
  const MASTER_GAIN = 0.7;   // 整体衰减基准，把峰值压在约 0.06~0.12

  let ctx = null;            // 自己的 AudioContext（或外部传入的）
  let master = null;         // 总输出增益
  let masterLevel = MASTER_GAIN;
  let intensityGain = null;  // 动态强度（说话时音乐退后）
  let ilp = null;            // 强度低通（强度低时音乐变闷、更退后）
  let musicBus = null;       // 配乐总线
  let convolver = null;      // 程序化混响（卷积）
  let verbIn = null;         // 混响送出
  let revGain = null;        // 混响回送
  let noiseBuf = null;

  let timerId = null;        // 调度器定时器（唯一，必须能清干净）
  const teardownTimers = new Set(); // 淡出清理定时器
  let cur = null;            // 当前主题实例
  let theme = null;          // 当前主题名
  let paused = false;
  let unlockBound = false;   // 是否已绑定用户手势解锁
  let intensity = 1;         // 动态强度 0~1
  let pendingTheme = null;   // 未解锁时暂存的主题

  /* ---------------- 小工具 ---------------- */
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /** 记录节点，便于切歌时统一断开 */
  function reg(inst, node) {
    inst.nodes.push(node);
    return node;
  }

  /** 淡入淡出某条增益线 */
  function ramp(param, to, dur, ctxT) {
    const t = ctxT === undefined ? ctx.currentTime : ctxT;
    try {
      if (typeof param.cancelAndHoldAtTime === "function") {
        param.cancelAndHoldAtTime(t); // 从当前实际值继续，避免爆音
      } else {
        param.cancelScheduledValues(t);
        param.setValueAtTime(param.value, t);
      }
      param.linearRampToValueAtTime(to, t + dur);
    } catch (e) { param.value = to; }
  }

  /* ---------------- 音色合成器 ---------------- */
  /**
   * 钢琴式拨奏：三角波 + 高次泛音 + 低通扫频 + 指数衰减
   */
  function pluck(inst, freq, t, dur, gain, opts) {
    opts = opts || {};
    const cut = opts.cutoff || 2600;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(cut, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(260, cut * 0.3), t + dur);
    f.Q.value = opts.q || 0.8;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + (opts.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const o1 = ctx.createOscillator();
    o1.type = opts.type || "triangle";
    o1.frequency.setValueAtTime(freq, t);
    if (opts.detune) o1.detune.setValueAtTime(opts.detune, t);
    o1.connect(f);

    const o2 = ctx.createOscillator();
    o2.type = "sine";
    o2.frequency.setValueAtTime(freq * (opts.ratio || 2), t);
    const g2 = ctx.createGain();
    g2.gain.value = opts.harm === undefined ? 0.22 : opts.harm;
    o2.connect(g2); g2.connect(f);

    f.connect(g); g.connect(inst.bus);
    o1.start(t); o1.stop(t + dur + 0.05);
    o2.start(t); o2.stop(t + dur + 0.05);
    reg(inst, o1); reg(inst, o2); reg(inst, f); reg(inst, g); reg(inst, g2);
  }

  /**
   * 长音 pad：多振荡器失谐叠加，慢起慢落，可加 LFO 滤波扫描
   */
  function pad(inst, freqs, t, dur, gain, opts) {
    opts = opts || {};
    const attack = opts.attack === undefined ? 1.4 : opts.attack;
    const release = opts.release === undefined ? 2.2 : opts.release;

    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(opts.cutoff || 900, t);
    f.Q.value = opts.q || 0.7;

    const g = ctx.createGain();
    const detunes = opts.detunes || [-6, 6];
    // 按振荡器数量均分，保证叠加后整体电平可控
    const per = gain / Math.max(1, freqs.length * detunes.length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(per, t + attack);
    g.gain.setValueAtTime(per, t + Math.max(attack, dur));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack, dur) + release);

    for (let i = 0; i < freqs.length; i++) {
      for (let d = 0; d < detunes.length; d++) {
        const o = ctx.createOscillator();
        o.type = opts.type || "triangle";
        o.frequency.setValueAtTime(freqs[i], t);
        o.detune.setValueAtTime(detunes[d], t);
        o.connect(f);
        o.start(t);
        o.stop(t + Math.max(attack, dur) + release + 0.1);
        reg(inst, o);
      }
    }
    f.connect(g); g.connect(inst.bus);
    reg(inst, f); reg(inst, g);

    // 缓慢 LFO 滤波扫描（制造"呼吸感"）
    if (opts.lfo) {
      const lo = ctx.createOscillator();
      lo.type = "sine";
      lo.frequency.setValueAtTime(opts.lfo[0], t);
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(opts.lfo[1], t);
      lo.connect(lg); lg.connect(f.frequency);
      lo.start(t); lo.stop(t + Math.max(attack, dur) + release + 0.1);
      reg(inst, lo); reg(inst, lg);
    }
  }

  /**
   * 铃状点缀音：FM 合成（载波 + 3.5 倍调制），长尾
   */
  function bell(inst, freq, t, dur, gain, opts) {
    opts = opts || {};
    const car = ctx.createOscillator();
    car.type = "sine";
    car.frequency.setValueAtTime(freq, t);

    const mod = ctx.createOscillator();
    mod.type = "sine";
    mod.frequency.setValueAtTime(freq * (opts.ratio || 3.5), t);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(freq * (opts.index || 1.6), t);
    mg.gain.exponentialRampToValueAtTime(freq * 0.03, t + dur * 0.7);
    mod.connect(mg); mg.connect(car.frequency);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + (opts.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    car.connect(g); g.connect(inst.bus);

    car.start(t); car.stop(t + dur + 0.05);
    mod.start(t); mod.stop(t + dur + 0.05);
    reg(inst, car); reg(inst, mod); reg(inst, mg); reg(inst, g);
  }

  /**
   * 低音：三角波 + 低通，短促包络
   */
  function bass(inst, freq, t, dur, gain, opts) {
    opts = opts || {};
    const o = ctx.createOscillator();
    o.type = opts.type || "triangle";
    o.frequency.setValueAtTime(freq, t);
    if (opts.glide) o.frequency.linearRampToValueAtTime(opts.glide, t + dur);

    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(opts.cutoff || 420, t);
    f.Q.value = opts.q || 1.1;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.014);
    g.gain.exponentialRampToValueAtTime(gain * 0.22, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(inst.bus);
    o.start(t); o.stop(t + dur + 0.05);
    reg(inst, o); reg(inst, f); reg(inst, g);
  }

  /**
   * 噪声打击：鼓刷 / hi-hat / 军鼓 / 沙锤
   */
  function noise(inst, t, dur, gain, opts) {
    opts = opts || {};
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    s.playbackRate.value = opts.rate || 1;

    const f = ctx.createBiquadFilter();
    f.type = opts.type || "highpass";
    f.frequency.setValueAtTime(opts.freq || 5200, t);
    if (opts.sweep) f.frequency.exponentialRampToValueAtTime(opts.sweep, t + dur);
    f.Q.value = opts.q || 0.8;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + (opts.attack || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    s.connect(f); f.connect(g); g.connect(inst.bus);
    s.start(t, Math.random() * 1.2); s.stop(t + dur + 0.03);
    reg(inst, s); reg(inst, f); reg(inst, g);
  }

  /** 底鼓：正弦扫频 + 短点击层 */
  function kick(inst, t, gain) {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.13);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g); g.connect(inst.bus);
    o.start(t); o.stop(t + 0.34);
    reg(inst, o); reg(inst, g);
    noise(inst, t, 0.03, gain * 0.22, { type: "highpass", freq: 2600 });
  }

  /**
   * 弦乐式 pad：锯齿波失谐叠加 + 低通包络（缓慢开启再收拢）
   */
  function strings(inst, freqs, t, dur, gain, opts) {
    opts = opts || {};
    const c0 = opts.cutoff0 || 320;
    const c1 = opts.cutoff1 || 1700;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.Q.value = opts.q || 1.3;
    f.frequency.setValueAtTime(c0, t);
    f.frequency.linearRampToValueAtTime(c1, t + dur * 0.72);
    f.frequency.linearRampToValueAtTime(c0 * 1.5, t + dur);

    const g = ctx.createGain();
    const detunes = opts.detunes || [-9, 0, 8];
    const per = gain / Math.max(1, freqs.length * detunes.length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(per, t + (opts.attack || 1.6));
    g.gain.setValueAtTime(per, t + dur * 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + (opts.release || 1.8));

    for (let i = 0; i < freqs.length; i++) {
      for (let d = 0; d < detunes.length; d++) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(freqs[i], t);
        o.detune.setValueAtTime(detunes[d], t);
        o.connect(f);
        o.start(t); o.stop(t + dur + (opts.release || 1.8) + 0.1);
        reg(inst, o);
      }
    }
    f.connect(g); g.connect(inst.bus);
    reg(inst, f); reg(inst, g);
  }

  /* ---------------- 主题配方 ----------------
   * 每个主题声明：dur(每步秒数) / loop(循环步数) / chords(和声) / step(排音符)
   * step(inst, i, t) 由调度器按音频时钟调用，i 为循环内步序号
   */
  const THEMES = {
    /* hub：空灵的太空 pad —— C 大调九和弦 + 低频铺底 + 缓慢 LFO 滤波扫描 */
    hub: {
      dur: 2.0,
      loop: 16,
      chords: [
        [48, 52, 55, 59, 62], // Cmaj9
        [45, 48, 52, 55, 59], // Am9
        [48, 53, 57, 60, 64], // Fmaj9
        [43, 50, 55, 59, 62]  // Gsus2
      ],
      step(inst, i, t) {
        const ch = this.chords[(i >> 2) % 4];
        if (i % 4 === 0) {
          // 低频铺底（C2 + G2），几乎听不见但撑住空间
          pad(inst, [mtof(36), mtof(43)], t, 8.4, 0.030,
            { type: "sine", attack: 3.0, release: 3.4, cutoff: 320, detunes: [0] });
          // 主 pad：缓慢 LFO 滤波扫描
          pad(inst, ch.map(mtof), t, 8.6, 0.018,
            { type: "triangle", attack: 3.2, release: 3.6, cutoff: 760, lfo: [0.06, 300], detunes: [-7, 7] });
        }
        // 缓慢琶音：每两步一个音，长混响尾
        if (i % 2 === 0) {
          const n = ch[(i >> 1) % ch.length] + 12;
          bell(inst, mtof(n), t, 3.4, 0.030, { ratio: 2.01, index: 0.5 });
        }
      }
    },

    /* cafe：温暖爵士咖啡馆 —— 慢速钢琴琶音 + 行走贝斯 + 轻微鼓刷 */
    cafe: {
      dur: 0.5,
      loop: 16,
      chords: [
        [50, 53, 57, 60], // Dm7
        [55, 59, 62, 65], // G7
        [48, 52, 55, 59], // Cmaj7
        [45, 48, 52, 55]  // Am7
      ],
      walks: [
        [38, 41, 45, 44], // Dm7 走向 G
        [43, 47, 50, 48], // G7 走向 C
        [36, 40, 43, 44], // Cmaj7 走向 A
        [45, 48, 52, 49]  // Am7 走向 D
      ],
      step(inst, i, t) {
        const ci = (i >> 2) % 4;
        const ch = this.chords[ci];
        // 钢琴式琶音（三角波 + 快起慢落包络）
        const pat = [0, 1, 2, 3, 2, 1];
        const idx = pat[i % pat.length] % ch.length;
        pluck(inst, mtof(ch[idx] + 12), t, 1.7, 0.026,
          { type: "triangle", cutoff: 2500, ratio: 2, harm: 0.16, attack: 0.005 });
        // 低音区偶尔补一个根音
        if (i % 4 === 0) {
          pluck(inst, mtof(ch[0] + 12), t, 2.4, 0.015,
            { type: "triangle", cutoff: 1700, ratio: 2, harm: 0.10, attack: 0.004 });
        }
        // 低音行走贝斯（每两步 = 一拍）
        if (i % 2 === 0) {
          const w = this.walks[ci];
          bass(inst, mtof(w[(i >> 1) % 4]), t, 0.58, 0.050, { type: "triangle", cutoff: 360 });
        }
        // 爵士鼓刷：弱拍轻扫
        if (i % 4 === 3) {
          noise(inst, t, 0.38, 0.013, { type: "bandpass", freq: 4200, q: 0.7, attack: 0.13 });
        }
      }
    },

    /* restaurant：中速摇摆 —— 低音律动 + 底鼓/军鼓/踩镲 */
    restaurant: {
      dur: 0.35,
      loop: 16,
      chords: [
        [57, 60, 64, 67], // Am7
        [62, 65, 69, 72], // Dm7
        [55, 59, 62, 65], // G7
        [60, 64, 67, 71]  // Cmaj7
      ],
      step(inst, i, t) {
        const ci = (i >> 3) % 4;
        const ch = this.chords[ci];
        const bar = i % 8;
        // 底鼓：正拍 + 切分
        if (bar === 0 || bar === 5) kick(inst, t, 0.055);
        // 军鼓：二四拍
        if (bar === 4) {
          noise(inst, t, 0.16, 0.030, { type: "bandpass", freq: 1900, q: 0.9 });
          const o = ctx.createOscillator();
          o.type = "triangle";
          o.frequency.setValueAtTime(200, t);
          o.frequency.exponentialRampToValueAtTime(140, t + 0.1);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.028, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
          o.connect(g); g.connect(inst.bus);
          o.start(t); o.stop(t + 0.18);
          reg(inst, o); reg(inst, g);
        }
        // 踩镲：反拍弱音
        if (i % 2 === 1) noise(inst, t, 0.045, 0.012, { type: "highpass", freq: 8200 });
        // 沙锤：填充
        if (bar === 7) noise(inst, t, 0.10, 0.010, { type: "bandpass", freq: 6200, q: 1.4 });
        // 低音律动：八分音符走根音/五音
        if (i % 2 === 0) {
          const root = ch[0] - 24;
          const semi = (i % 4 === 2) ? 7 : 0;
          bass(inst, mtof(root + semi), t, 0.30, 0.052, { type: "triangle", cutoff: 320 });
        }
        // 键盘和弦垫
        if (bar === 0) {
          pluck(inst, mtof(ch[0] + 12), t, 1.1, 0.014, { type: "triangle", cutoff: 1600, ratio: 3, harm: 0.06 });
          pluck(inst, mtof(ch[2] + 12), t, 1.1, 0.012, { type: "triangle", cutoff: 1600, ratio: 3, harm: 0.06 });
        }
      }
    },

    /* pub：更快更摇滚 —— 四踩底鼓 + 强军鼓 + 八分贝斯 */
    pub: {
      dur: 0.28,
      loop: 16,
      chords: [
        [48, 52, 55, 59], // C
        [55, 59, 62, 65], // G
        [57, 60, 64, 67], // Am
        [53, 57, 60, 64]  // F
      ],
      step(inst, i, t) {
        const ci = (i >> 2) % 4;
        const ch = this.chords[ci];
        const bar = i % 4;
        if (bar === 0) kick(inst, t, 0.062);
        if (bar === 2) {
          noise(inst, t, 0.18, 0.034, { type: "bandpass", freq: 1700, q: 0.8 });
        }
        // 八分踩镲
        noise(inst, t, 0.035, bar === 0 ? 0.014 : 0.009, { type: "highpass", freq: 7600 });
        // 八分贝斯：根音 + 跳进
        if (i % 2 === 0) {
          const root = ch[0] - 24;
          const jump = (i % 8 === 6) ? 12 : 0;
          bass(inst, mtof(root + jump), t, 0.24, 0.055, { type: "sawtooth", cutoff: 480, q: 2.4 });
        }
        // 电钢式和弦点
        if (i % 8 === 0) {
          pluck(inst, mtof(ch[1]), t, 0.5, 0.016, { type: "square", cutoff: 1300, ratio: 2, harm: 0.08 });
          pluck(inst, mtof(ch[3]), t, 0.5, 0.014, { type: "square", cutoff: 1300, ratio: 2, harm: 0.08 });
        }
      }
    },

    /* party：明快舞曲感 —— 强律动 + 铃状点缀 */
    party: {
      dur: 0.24,
      loop: 16,
      chords: [
        [52, 55, 59, 62], // Em
        [48, 52, 55, 60], // C
        [55, 59, 62, 67], // G
        [50, 54, 57, 62]  // D
      ],
      step(inst, i, t) {
        const ci = (i >> 2) % 4;
        const ch = this.chords[ci];
        const bar = i % 4;
        if (bar === 0 || (i % 8 === 6)) kick(inst, t, 0.058);
        if (bar === 2) {
          noise(inst, t, 0.14, 0.030, { type: "bandpass", freq: 2100, q: 0.9 });
          noise(inst, t, 0.14, 0.014, { type: "highpass", freq: 4800 });
        }
        noise(inst, t, 0.03, bar === 0 ? 0.013 : 0.008, { type: "highpass", freq: 9000 });
        // 低音八分 + 切分
        if (i % 2 === 0) {
          const root = ch[0] - 24;
          const semi = (i % 4 === 2) ? 3 : (i % 8 === 6 ? 7 : 0);
          bass(inst, mtof(root + semi), t, 0.20, 0.050, { type: "sawtooth", cutoff: 520, q: 2.0 });
        }
        // 跳跃感的高音铃
        if (i % 8 === 3) bell(inst, mtof(ch[3] + 12), t, 0.9, 0.018, { ratio: 3.02, index: 0.7 });
      }
    },

    /* street：城市留白 —— 极慢低频铺底 + 偶尔远处车流声 + 稀疏铃音 */
    street: {
      dur: 4.0,
      loop: 8,
      chords: [
        [45, 52, 57, 60], // Am
        [43, 50, 55, 59]  // G
      ],
      step(inst, i, t) {
        const ch = this.chords[(i >> 2) % 2];
        if (i % 4 === 0) {
          pad(inst, [mtof(ch[0] - 12), mtof(ch[1] - 12)], t, 16.5, 0.030,
            { type: "sine", attack: 5.0, release: 6.0, cutoff: 420, detunes: [0] });
          pad(inst, ch.map(mtof), t, 16.5, 0.012,
            { type: "triangle", attack: 6.0, release: 6.0, cutoff: 620, lfo: [0.05, 180], detunes: [-5, 5] });
        }
        // 远处车流（极低音量、带通噪声缓慢掠过）
        if (i === 2 || i === 6) {
          noise(inst, t, 3.4, 0.010, { type: "bandpass", freq: 320, q: 0.6, sweep: 140, attack: 1.4 });
        }
        // 稀疏铃状点缀
        if (i === 3) bell(inst, mtof(ch[3] + 12), t, 3.6, 0.016, { ratio: 2.41, index: 0.4 });
        if (i === 7) bell(inst, mtof(ch[2] + 24), t, 4.2, 0.012, { ratio: 3.11, index: 0.35 });
      }
    },

    /* beach：开阔明亮 —— 长音铺底 + 缓慢上行三度 + 偶尔海鸥式铃音 */
    beach: {
      dur: 3.2,
      loop: 8,
      chords: [
        [50, 57, 62, 66], // D major add9
        [45, 52, 57, 61]  // Am add9
      ],
      step(inst, i, t) {
        const ch = this.chords[(i >> 2) % 2];
        if (i % 4 === 0) {
          pad(inst, [mtof(ch[0]), mtof(ch[1])], t, 13.0, 0.026,
            { type: "triangle", attack: 4.0, release: 5.0, cutoff: 780, lfo: [0.07, 240], detunes: [-8, 8] });
          // 低频衬底
          pad(inst, [mtof(ch[0] - 24)], t, 13.0, 0.020,
            { type: "sine", attack: 5.0, release: 5.0, cutoff: 320, detunes: [0] });
        }
        // 缓慢上行的分解和弦
        const seq = [0, 1, 2, 3];
        if (i % 2 === 0) {
          const n = ch[seq[(i >> 1) % 4]] + 12;
          pluck(inst, mtof(n), t, 2.6, 0.017, { type: "sine", cutoff: 2200, ratio: 2, harm: 0.10, attack: 0.10 });
        }
        // 海鸥式铃音（长下滑）
        if (i === 5) {
          const o = ctx.createOscillator();
          o.type = "sine";
          o.frequency.setValueAtTime(1750, t);
          o.frequency.exponentialRampToValueAtTime(880, t + 0.55);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(0.020, t + 0.05);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
          o.connect(g); g.connect(inst.bus);
          o.start(t); o.stop(t + 0.75);
          reg(inst, o); reg(inst, g);
        }
      }
    },

    /* airport：公共空间留白 —— 悬浮感 pad + 极稀疏提示音 */
    airport: {
      dur: 4.0,
      loop: 8,
      chords: [
        [48, 55, 60, 64], // C sus2 / C6
        [43, 50, 55, 59]  // G
      ],
      step(inst, i, t) {
        const ch = this.chords[(i >> 2) % 2];
        if (i % 4 === 0) {
          pad(inst, ch.map(mtof), t, 16.5, 0.020,
            { type: "triangle", attack: 6.0, release: 6.5, cutoff: 700, lfo: [0.045, 260], detunes: [-6, 6] });
          pad(inst, [mtof(ch[0] - 24)], t, 16.5, 0.024,
            { type: "sine", attack: 6.0, release: 6.0, cutoff: 300, detunes: [0] });
        }
        // 广播提示音（两声木琴式）
        if (i === 2) {
          pluck(inst, mtof(84), t, 0.9, 0.016, { type: "triangle", cutoff: 3000, ratio: 3, harm: 0.12 });
          pluck(inst, mtof(79), t + 0.26, 1.2, 0.016, { type: "triangle", cutoff: 3000, ratio: 3, harm: 0.12 });
        }
        // 极轻的空气声
        if (i === 6) noise(inst, t, 2.6, 0.006, { type: "bandpass", freq: 700, q: 0.5, attack: 1.1 });
      }
    },

    /* office：极简克制 —— 单音钢琴点 + 低频 pad，大量留白 */
    office: {
      dur: 2.6,
      loop: 8,
      chords: [
        [45, 52, 57, 60], // Am
        [41, 48, 53, 57]  // F
      ],
      step(inst, i, t) {
        const ch = this.chords[(i >> 2) % 2];
        if (i === 0) {
          pad(inst, [mtof(ch[0] - 12), mtof(ch[1] - 12)], t, 10.6, 0.024,
            { type: "sine", attack: 4.5, release: 5.0, cutoff: 380, detunes: [0] });
        }
        // 单音钢琴点：疏密不均
        const hit = { 1: 0, 3: 2, 5: 1 }[i];
        if (hit !== undefined) {
          const n = ch[hit] + 12;
          pluck(inst, mtof(n), t, 2.8, 0.026, { type: "triangle", cutoff: 2100, ratio: 2, harm: 0.14, attack: 0.006 });
        }
      }
    },

    /* clinic：更克制的留白 —— 极稀疏高音单点 + 几乎听不见的低频 */
    clinic: {
      dur: 3.4,
      loop: 8,
      chords: [
        [50, 57, 62, 66], // D
        [48, 55, 60, 64]  // C
      ],
      step(inst, i, t) {
        const ch = this.chords[(i >> 3) % 2];
        if (i === 0) {
          pad(inst, [mtof(ch[0] - 12)], t, 13.8, 0.020,
            { type: "sine", attack: 6.0, release: 6.0, cutoff: 300, detunes: [0] });
        }
        if (i === 2 || i === 6) {
          const n = ch[(i === 2) ? 3 : 2] + 24;
          pluck(inst, mtof(n), t, 3.2, 0.020, { type: "sine", cutoff: 2600, ratio: 2, harm: 0.10, attack: 0.02 });
        }
      }
    },

    /* room：居家温暖 —— 简单钢琴动机 + 低频 pad */
    room: {
      dur: 2.2,
      loop: 8,
      chords: [
        [48, 55, 60, 64], // C
        [45, 52, 57, 60]  // Am
      ],
      step(inst, i, t) {
        const ch = this.chords[(i >> 2) % 2];
        if (i % 4 === 0) {
          pad(inst, [mtof(ch[0] - 12)], t, 9.0, 0.026,
            { type: "sine", attack: 3.5, release: 4.0, cutoff: 340, detunes: [0] });
        }
        // 钢琴动机：两个音一组
        if (i % 2 === 0) {
          const idx = (i >> 1) % 4;
          const n = ch[idx] + 12;
          pluck(inst, mtof(n), t, 2.4, 0.024, { type: "triangle", cutoff: 2200, ratio: 2, harm: 0.15, attack: 0.007 });
        }
      }
    },

    /* hotel：大堂 —— 柔和钢琴 + 远处铃音 */
    hotel: {
      dur: 2.0,
      loop: 8,
      chords: [
        [48, 52, 55, 59], // Cmaj7
        [43, 50, 55, 59]  // G
      ],
      step(inst, i, t) {
        const ch = this.chords[(i >> 2) % 2];
        if (i % 4 === 0) {
          pad(inst, [mtof(ch[0] - 12), mtof(ch[2] - 12)], t, 8.4, 0.024,
            { type: "sine", attack: 3.5, release: 4.0, cutoff: 380, detunes: [0] });
        }
        // 和弦式钢琴点
        if (i === 0 || i === 4) {
          pluck(inst, mtof(ch[0] + 12), t, 2.6, 0.022, { type: "triangle", cutoff: 2000, ratio: 2, harm: 0.14 });
          pluck(inst, mtof(ch[2] + 12), t, 2.6, 0.018, { type: "triangle", cutoff: 2000, ratio: 2, harm: 0.14 });
          pluck(inst, mtof(ch[1] + 12), t, 2.6, 0.012, { type: "triangle", cutoff: 2000, ratio: 2, harm: 0.14 });
        }
        // 远处电梯铃
        if (i === 6) bell(inst, mtof(88), t, 2.2, 0.013, { ratio: 2.76, index: 0.4 });
      }
    },

    /* stage / debate：庄重弦乐 —— 锯齿波 + 低通包络，缓慢上行 */
    stage: {
      dur: 3.6,
      loop: 8,
      chords: [
        [50, 57, 62, 65], // Dm
        [46, 53, 58, 62], // Bb
        [48, 55, 60, 64], // C
        [45, 52, 57, 60]  // Am
      ],
      step(inst, i, t) {
        const ci = (i >> 1) % 4;
        const ch = this.chords[ci];
        // 每两步换和弦，弦乐缓慢铺开
        if (i % 2 === 0) {
          strings(inst, ch.map(mtof), t, 7.6, 0.036, {
            cutoff0: 300, cutoff1: 1500, attack: 2.2, release: 2.6, q: 1.4, detunes: [-11, 0, 9]
          });
        }
        // 低音支撑（缓慢上行）
        if (i % 4 === 0) {
          bass(inst, mtof(ch[0] - 24), t, 7.4, 0.045, { type: "sawtooth", cutoff: 260, q: 1.6 });
        }
        // 缓慢上行的单音（每步一个音，音阶逐级抬升）
        const asc = [0, 1, 2, 3];
        if (i % 1 === 0) {
          const n = ch[asc[i % 4]] + 12;
          pluck(inst, mtof(n), t, 2.2, 0.014, { type: "sawtooth", cutoff: 1500, ratio: 2, harm: 0.10, attack: 0.18 });
        }
      }
    },

    /* shop：轻快 —— 简单琶音 + 沙锤 */
    shop: {
      dur: 0.42,
      loop: 16,
      chords: [
        [48, 52, 55, 60], // C
        [45, 48, 52, 57], // Am
        [41, 48, 53, 57], // F
        [43, 50, 55, 59]  // G
      ],
      step(inst, i, t) {
        const ci = (i >> 2) % 4;
        const ch = this.chords[ci];
        const pat = [0, 2, 1, 3, 2, 0];
        const idx = pat[i % pat.length] % ch.length;
        pluck(inst, mtof(ch[idx] + 12), t, 1.2, 0.022, { type: "triangle", cutoff: 2800, ratio: 2, harm: 0.18, attack: 0.004 });
        if (i % 2 === 1) noise(inst, t, 0.07, 0.009, { type: "bandpass", freq: 5600, q: 1.2 });
        if (i % 4 === 0) bass(inst, mtof(ch[0] - 24), t, 0.4, 0.045, { type: "triangle", cutoff: 340 });
      }
    }
  };

  /* ---------------- 主题混响送出量 ---------------- */
  const REVERB_SEND = {
    hub: 0.55, cafe: 0.22, restaurant: 0.18, pub: 0.16, party: 0.18,
    street: 0.45, beach: 0.50, airport: 0.45, office: 0.30, clinic: 0.35,
    room: 0.32, hotel: 0.40, stage: 0.50, shop: 0.22
  };

  /* 主题名归一化：'none'/空 表示静音；'debate' 等价 'stage'
   * 注：任务书 API 注释把 "hub" 也列进静音，但"音乐设计要求"里给了 hub 专属的太空 pad 方案，
   * 这里按后者实现（hub 播放 pad）。若确实希望 hub 静音，把下一行改成 true 即可。 */
  const HUB_SILENT = false;
  const ALIAS = { debate: "stage", apartment: "room", lobby: "hub" };
  function normalizeTheme(name) {
    if (name === null || name === undefined) return null;
    let t = String(name).trim().toLowerCase();
    if (!t || t === "none" || t === "off" || t === "silent") return null;
    if (t === "hub" && HUB_SILENT) return null;
    t = ALIAS[t] || t;
    if (!THEMES[t]) return null;
    return t;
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
    buildBuses();
    return ctx;
  }

  /** 在 ctx 上建立全部总线（自建 ctx 与复用 ctx 共用） */
  function buildBuses() {
    // 噪声缓冲（2 秒白噪声，鼓组/鼓刷/空气声共用）
    const len = Math.floor(ctx.sampleRate * 2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // 总线：主题 → 音乐总线 → 强度滤波/增益 → 主增益 → 输出
    master = ctx.createGain();
    master.gain.value = masterLevel;
    master.connect(ctx.destination);

    intensityGain = ctx.createGain();
    intensityGain.gain.value = 1;
    intensityGain.connect(master);

    ilp = ctx.createBiquadFilter();
    ilp.type = "lowpass";
    ilp.frequency.value = 6000;
    ilp.Q.value = 0.4;
    ilp.connect(intensityGain);

    musicBus = ctx.createGain();
    musicBus.gain.value = 1;
    musicBus.connect(ilp);

    // 程序化混响（噪声指数衰减脉冲响应，无外部资源）
    convolver = ctx.createConvolver();
    convolver.buffer = makeImpulse(ctx, 2.4, 2.6);
    verbIn = ctx.createGain();
    verbIn.gain.value = 1;
    verbIn.connect(convolver);
    revGain = ctx.createGain();
    revGain.gain.value = 0.9;
    convolver.connect(revGain);
    revGain.connect(musicBus);

    return ctx;
  }

  /** 生成混响脉冲响应（噪声 * 指数衰减） */
  function makeImpulse(context, seconds, decay) {
    const len = Math.floor(context.sampleRate * seconds);
    const ir = context.createBuffer(2, len, context.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    return ir;
  }

  /* ---------------- 主题实例 ---------------- */
  function createInstance(themeName) {
    const inst = {
      theme: themeName,
      bus: ctx.createGain(),
      send: ctx.createGain(),
      nodes: [],
      step: 0,
      nextTime: 0
    };
    inst.bus.gain.value = 0;
    inst.bus.connect(musicBus);
    inst.send.gain.value = REVERB_SEND[themeName] || 0.25;
    inst.bus.connect(inst.send);
    inst.send.connect(verbIn);
    return inst;
  }

  /** 拆解实例：停掉所有音源并断开，避免泄漏 */
  function destroyInstance(inst) {
    if (!inst) return;
    for (const n of inst.nodes) {
      try { if (typeof n.stop === "function") n.stop(); } catch (e) { /* ignore */ }
      try { n.disconnect(); } catch (e) { /* ignore */ }
    }
    inst.nodes.length = 0;
    try { inst.bus.disconnect(); } catch (e) { /* ignore */ }
    try { inst.send.disconnect(); } catch (e) { /* ignore */ }
  }

  /* ---------------- 调度器 ---------------- */
  function startScheduler() {
    stopScheduler();
    timerId = setInterval(tick, SCHED_TICK);
  }
  function stopScheduler() {
    if (timerId !== null) { clearInterval(timerId); timerId = null; }
  }

  /**
   * 前瞻式调度：每次心跳把未来 SCHED_AHEAD 内的音符排进音频时钟，
   * 用 ctx.currentTime 推进，避免定时器累积漂移。
   */
  function tick() {
    if (!ctx || !cur || cur.theme !== theme) return;
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    // 后台标签页回来后可能落后太多，直接对齐到当下
    if (cur.nextTime < now) cur.nextTime = now + 0.04;
    const horizon = now + SCHED_AHEAD;
    let guard = 0;
    while (cur.nextTime < horizon && guard++ < 64) {
      const t = cur.nextTime;
      const def = THEMES[cur.theme];
      try {
        def.step(cur.inst, cur.step % def.loop, t);
      } catch (e) { /* ignore */ }
      cur.step++;
      cur.nextTime += def.dur;
    }
    // 长会话保护：早期音符早已结束，定期回收引用避免节点表无限增长
    const nodes = cur.inst.nodes;
    if (nodes.length > 600) {
      const drop = nodes.splice(0, nodes.length - 300);
      for (const n of drop) {
        try { if (typeof n.stop === "function") n.stop(); } catch (e) { /* ignore */ }
        try { n.disconnect(); } catch (e) { /* ignore */ }
      }
    }
  }

  /* ---------------- 淡入淡出 / 切换 ---------------- */
  function fadeIn(inst) {
    const t = ctx.currentTime;
    const g = inst.bus.gain;
    try {
      g.cancelScheduledValues(t);
      g.setValueAtTime(0.0001, t);
      g.linearRampToValueAtTime(1, t + FADE_IN);
    } catch (e) { g.value = 1; }
  }
  function fadeOut(inst) {
    if (!inst) return;
    ramp(inst.bus.gain, 0.0001, FADE_OUT);
    const id = setTimeout(() => {
      teardownTimers.delete(id);
      destroyInstance(inst);
    }, (FADE_OUT + 0.25) * 1000);
    teardownTimers.add(id);
  }

  /** 应用主题：淡出旧曲 → 淡入新曲 */
  function applyTheme(next) {
    if (!ctx) return;
    const old = cur;
    cur = null;
    if (old) fadeOut(old.inst);

    if (!next) {
      theme = null;
      stopScheduler();
      return;
    }
    theme = next;
    paused = false; // 起新曲即视为播放状态
    const inst = createInstance(next);
    cur = { theme: next, inst, step: 0, nextTime: ctx.currentTime + 0.06 };
    fadeIn(inst);
    startScheduler();
  }

  /* ---------------- 对外 API ---------------- */

  /**
   * 启动：建立（或复用）AudioContext 与 master 总线
   * opts: { master?: number(0~1 初始主音量), context?: AudioContext }
   */
  function init(opts) {
    opts = opts || {};
    if (opts.master !== undefined && opts.master !== null) {
      // opts.master 视为用户音量（0~1），内部再乘固定衰减
      masterLevel = clamp(Number(opts.master), 0, 1) * MASTER_GAIN;
    }
    if (opts.context && !ctx) {
      // 复用外部 AudioContext：在它上面另建我们的总线
      ctx = opts.context;
      buildBuses();
    } else if (!ctx) {
      if (!ensureCtx()) return false;
    }
    if (master) master.gain.value = masterLevel;
    // 首次用户手势解锁（只绑一次）
    if (!unlockBound) {
      unlockBound = true;
      const kick = () => { unlock(); };
      window.addEventListener("pointerdown", kick, { passive: true });
      window.addEventListener("keydown", kick, { passive: true });
      window.addEventListener("touchstart", kick, { passive: true });
    }
    // 若解锁前已请求过主题，这里补播
    if (pendingTheme !== null) {
      const t = pendingTheme;
      pendingTheme = null;
      if (ctx.state === "running" || !ctx.resume) applyTheme(t);
      else pendingTheme = t;
    }
    return true;
  }

  /** 在用户手势里调用：恢复 AudioContext */
  function unlock() {
    const c = ensureCtx();
    if (!c) return false;
    const go = () => {
      if (pendingTheme !== null) {
        const t = pendingTheme;
        pendingTheme = null;
        applyTheme(t);
      } else if (theme && cur) {
        cur.nextTime = c.currentTime + 0.06;
        if (!paused) startScheduler();
      }
    };
    if (c.state === "suspended" && c.resume) {
      try {
        const p = c.resume();
        if (p && p.then) p.then(go).catch(() => { /* ignore */ });
        else go();
      } catch (e) { go(); }
    } else {
      go();
    }
    return true;
  }

  /** 切换场景主题：旧曲 0.9s 淡出，新曲 1.4s 淡入；"none"/null 静音 */
  function setTheme(name) {
    const next = normalizeTheme(name);
    if (!ctx) {
      pendingTheme = next;
      ensureCtx();
      return;
    }
    if (next === theme) return;
    if (ctx.state === "suspended" && ctx.resume) {
      // 浏览器尚未解锁：等 unlock()/play() 后再起播
      pendingTheme = next;
      return;
    }
    applyTheme(next);
  }

  /** 恢复播放（用于用户手势后解锁） */
  function play() {
    const c = ensureCtx();
    if (!c) return false;
    if (c.state === "suspended" && c.resume) {
      try { const p = c.resume(); if (p && p.catch) p.catch(() => { /* ignore */ }); } catch (e) { /* ignore */ }
    }
    paused = false;
    if (theme && cur) {
      cur.nextTime = c.currentTime + 0.06;
      startScheduler();
      ramp(cur.inst.bus.gain, 1, 0.6);
    } else if (pendingTheme !== null) {
      const t = pendingTheme;
      pendingTheme = null;
      applyTheme(t);
    }
    return true;
  }

  /** 暂停：停调度器并把音乐淡出（保留主题，play() 可续） */
  function pause() {
    paused = true;
    stopScheduler();
    if (cur) ramp(cur.inst.bus.gain, 0, 0.4);
  }

  function setVolume(v) {
    const vol = clamp(Number(v), 0, 1);
    masterLevel = vol * MASTER_GAIN;
    if (master && ctx) {
      const t = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(masterLevel, t + 0.15);
      } catch (e) { master.gain.value = masterLevel; }
    }
  }

  function setIntensity(v) {
    intensity = clamp(Number(v), 0, 1);
    if (!ctx || !intensityGain) return;
    const t = ctx.currentTime;
    const g = 0.45 * intensity + 0.55 * intensity * intensity;
    try {
      intensityGain.gain.setTargetAtTime(Math.max(0.0001, g), t, 0.25);
      if (ilp) ilp.frequency.setTargetAtTime(700 + 5300 * intensity, t, 0.3);
    } catch (e) { /* ignore */ }
  }

  return {
    init,
    setTheme,
    play,
    pause,
    setVolume,
    setIntensity,
    unlock,
    get theme() { return theme; },
    get playing() { return !!(cur && !paused && ctx && ctx.state === "running"); }
  };
})();

window.Music = Music;
