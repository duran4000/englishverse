/* =====================================================================
 * EnglishVerse · 麦克风采集层（纯本地）
 * 链路：getUserMedia → AudioContext → AnalyserNode(电平 RMS)
 *       → ScriptProcessorNode(原始 PCM) → OfflineAudioContext 重采样 16kHz
 * 只负责"录"，不做识别；识别交给 asr.js（端侧 Whisper）。
 * ===================================================================== */

const Mic = (() => {
  const TARGET_SR = 16000;      // Whisper 要求的输入采样率
  const BLOCK = 2048;           // ScriptProcessor 缓冲帧数（越小电平刷新越快）
  const ATTACK = 0.55;          // 电平上升系数（快起）
  const RELEASE = 0.16;         // 电平回落系数（慢落）

  const AC = window.AudioContext || window.webkitAudioContext;

  let level = 0;       // 当前电平 0~1
  let session = null;  // 当前录音会话

  /* ---------------- 基础判断 ---------------- */
  function isSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && AC);
  }

  /** 把浏览器原生异常统一映射成错误码 */
  function toCode(err) {
    const n = (err && err.name) || "";
    if (n === "NotAllowedError" || n === "PermissionDeniedError" || n === "SecurityError") return "not-allowed";
    if (n === "NotFoundError" || n === "DevicesNotFoundError") return "no-device";
    return "start-failed"; // NotReadableError / OverconstrainedError / 其它
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  /** 计算一帧的 RMS 音量 */
  function rms(buf) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / (buf.length || 1));
  }

  /* ---------------- 重采样 ---------------- */
  /** 纯 JS 线性插值重采样（OfflineAudioContext 不可用时的兜底） */
  function resampleLinear(data, srcRate, dstRate) {
    const len = Math.max(1, Math.round(data.length * dstRate / srcRate));
    const out = new Float32Array(len);
    const ratio = srcRate / dstRate;
    for (let i = 0; i < len; i++) {
      const x = i * ratio;
      const i0 = Math.floor(x);
      const i1 = Math.min(data.length - 1, i0 + 1);
      const f = x - i0;
      out[i] = data[i0] * (1 - f) + data[i1] * f;
    }
    return out;
  }

  /** 用 OfflineAudioContext 重采样到 16kHz 单声道 */
  async function resample(data, srcRate, dstRate) {
    if (!data || !data.length) return new Float32Array(0);
    if (!srcRate || Math.abs(srcRate - dstRate) < 1) return data;
    try {
      const len = Math.max(1, Math.round(data.length * dstRate / srcRate));
      const off = new OfflineAudioContext(1, len, dstRate);
      const buf = off.createBuffer(1, data.length, srcRate);
      buf.copyToChannel(data, 0);
      const src = off.createBufferSource();
      src.buffer = buf;
      src.connect(off.destination);
      src.start(0);
      const rendered = await off.startRendering();
      return rendered.getChannelData(0).slice();
    } catch (e) {
      // OfflineAudioContext 不可用时退回线性插值，保证仍是 16k
      return resampleLinear(data, srcRate, dstRate);
    }
  }

  /* ---------------- 资源回收 ---------------- */
  async function teardown(s) {
    if (!s || s.closed) return;
    s.closed = true;
    try { s.proc.onaudioprocess = null; } catch (e) { /* ignore */ }
    try { s.proc.disconnect(); } catch (e) { /* ignore */ }
    try { s.analyser.disconnect(); } catch (e) { /* ignore */ }
    try { s.source.disconnect(); } catch (e) { /* ignore */ }
    try { s.mute.disconnect(); } catch (e) { /* ignore */ }
    try { s.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* ignore */ }
    try { await s.ctx.close(); } catch (e) { /* ignore */ }
    if (session === s) {
      session = null;
      level = 0;
    }
  }

  /** 把分片拼成一整段 PCM */
  function concat(s) {
    const out = new Float32Array(s.length);
    let off = 0;
    for (let i = 0; i < s.chunks.length; i++) {
      out.set(s.chunks[i], off);
      off += s.chunks[i].length;
    }
    s.chunks.length = 0;
    return out;
  }

  /* ---------------- 对外句柄 ---------------- */
  function makeHandle(s) {
    let result = null;
    return {
      /** 结束录音：返回 16kHz 单声道 PCM */
      async stop() {
        if (result) return result;
        const srcRate = s.ctx ? s.ctx.sampleRate : TARGET_SR;
        const raw = concat(s);
        const durationMs = raw.length ? Math.round(raw.length / srcRate * 1000) : 0;
        await teardown(s);
        const pcm = await resample(raw, srcRate, TARGET_SR);
        result = { pcm: pcm, sampleRate: TARGET_SR, durationMs: durationMs };
        return result;
      },
      /** 放弃录音：停止并释放全部轨道与节点，不产出数据 */
      async cancel() {
        if (!result) result = { pcm: new Float32Array(0), sampleRate: TARGET_SR, durationMs: 0 };
        await teardown(s);
      }
    };
  }

  /* ---------------- 启动录音 ---------------- */
  /**
   * 申请麦克风并开始采集
   * @param {object} opts { onLevel(rms), onError(code) }
   * @returns {Promise<object>} 句柄 { stop(), cancel() }
   */
  async function start(opts) {
    opts = opts || {};
    const onLevel = typeof opts.onLevel === "function" ? opts.onLevel : null;
    const onError = typeof opts.onError === "function" ? opts.onError : null;

    const fail = (code, cause) => {
      // 错误码先回调给 UI，再以异常形式 reject；回调异常不外泄
      if (onError) { try { onError(code); } catch (e) { /* ignore */ } }
      const err = new Error(code);
      err.code = code;
      if (cause) err.cause = cause;
      return err;
    };

    if (!isSupported()) throw fail("unsupported");

    // 同一时刻只允许一路会话，先把旧的收干净
    if (session) { try { await teardown(session); } catch (e) { /* ignore */ } }

    let ctx = null;
    let stream = null;
    try {
      // 关键：必须在用户手势的同一个任务里创建并唤醒 AudioContext，
      // 否则自动播放策略会让 ctx 停在 suspended，采集到全静音
      ctx = new AC();
      if (ctx.state === "suspended") { try { ctx.resume(); } catch (e) { /* ignore */ } }
    } catch (e) {
      throw fail("start-failed", e);
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
    } catch (e) {
      try { ctx.close(); } catch (e2) { /* ignore */ }
      throw fail(toCode(e), e);
    }

    try {
      // 权限弹窗返回后用户手势可能已失效，再补一次唤醒
      if (ctx.state === "suspended") { try { await ctx.resume(); } catch (e) { /* ignore */ } }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.5;
      const timeBuf = new Float32Array(analyser.fftSize); // AnalyserNode 时域缓冲，用于算电平

      const proc = ctx.createScriptProcessor(BLOCK, 1, 1);
      const mute = ctx.createGain();
      mute.gain.value = 0; // ScriptProcessor 必须接入 destination 才会被调度，用 0 增益避免回放

      source.connect(analyser);
      analyser.connect(proc);
      proc.connect(mute);
      mute.connect(ctx.destination);

      const s = {
        ctx: ctx, stream: stream, source: source, analyser: analyser,
        proc: proc, mute: mute, chunks: [], length: 0, closed: false
      };

      proc.onaudioprocess = ev => {
        try {
          const ib = ev.inputBuffer;
          if (!ib || !ib.length || !ib.numberOfChannels) return;
          const data = ib.getChannelData(0);
          if (!data || !data.length) return;

          // 电平：用 AnalyserNode 的时域数据算 RMS，快起慢落，UI 电平条更稳
          analyser.getFloatTimeDomainData(timeBuf);
          const v = clamp01(rms(timeBuf));
          level = v > level ? level + (v - level) * ATTACK : level + (v - level) * RELEASE;
          if (onLevel) { try { onLevel(level); } catch (e) { /* ignore */ } }

          // 原始 PCM 收集（缓冲区会被复用，必须拷贝）
          s.chunks.push(new Float32Array(data));
          s.length += data.length;
        } catch (e) { /* 单帧异常不影响后续采集 */ }
      };

      session = s;
      return makeHandle(s);
    } catch (e) {
      try { stream.getTracks().forEach(t => t.stop()); } catch (e2) { /* ignore */ }
      try { ctx.close(); } catch (e2) { /* ignore */ }
      throw fail("start-failed", e);
    }
  }

  return {
    isSupported,
    start,
    /** 当前电平 0~1 */
    get level() { return level; },
    /** 是否正在录音 */
    get recording() { return !!session; }
  };
})();

window.Mic = Mic;
