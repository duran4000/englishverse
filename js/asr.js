/* =====================================================================
 * EnglishVerse · 端侧语音识别（transformers.js / Whisper）
 * 1) 按需从 CDN 动态加载 transformers.js（ESM），主源失败自动换备用源
 * 2) 模型默认 onnx-community/whisper-base，优先 WebGPU，失败退回 WASM
 * 3) 模型文件由 transformers.js 写入浏览器 Cache Storage：
 *    首次使用需联网下载（几十~几百 MB），之后可离线使用
 * 4) 任何失败都不影响主游戏：load() 返回 false，transcribe() 返回 null
 * ===================================================================== */

const ASR = (() => {
  const CDN_LIST = [
    "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6",
    "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.js",
    "https://unpkg.com/@huggingface/transformers@3.7.6",
    "https://unpkg.com/@huggingface/transformers@3.7.6/dist/transformers.js"
  ];
  const DEFAULT_MODEL = "onnx-community/whisper-base";
  const MODEL_IDS = [
    "onnx-community/whisper-tiny.en",
    "onnx-community/whisper-base",
    "onnx-community/whisper-small"
  ];
  const TARGET_SR = 16000;
  const TIMEOUT_MS = 60000;   // 单次识别 60 秒上限
  const NOTICE = "首次使用需联网下载本地模型（几十~几百 MB），下载后缓存在浏览器中，之后可离线识别。";

  let status = "idle";        // idle | loading | ready | error
  let progress = 0;           // 0~1
  let modelId = DEFAULT_MODEL;
  let device = "";            // webgpu | wasm
  let pipe = null;            // transformers.js pipeline 实例
  let loading = null;         // 正在进行的加载任务（避免重复加载）
  const fileState = new Map(); // 每个模型文件的下载进度

  /* ---------------- 工具 ---------------- */
  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  /** 把回调包一层，UI 侧异常不外泄到识别流程 */
  function emit(cb, payload) {
    if (!cb) return;
    try { cb(payload); } catch (e) { /* ignore */ }
  }

  /** 由 CDN 地址推出 onnxruntime-web 的 wasm 目录 */
  function distBase(url) {
    if (/\.js$/i.test(url)) return url.replace(/\/[^/]*$/, "/");
    return url.replace(/\/?$/, "/") + "dist/";
  }

  /** 汇总所有模型文件的进度 */
  function aggregate() {
    if (!fileState.size) return 0;
    let sum = 0;
    fileState.forEach(v => { sum += (typeof v === "number" ? v : 0); });
    return clamp01(sum / fileState.size);
  }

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

  /** 重采样到 16kHz 单声道 */
  async function resampleTo16k(data, srcRate) {
    if (Math.abs(srcRate - TARGET_SR) < 1) return data;
    try {
      const len = Math.max(1, Math.round(data.length * TARGET_SR / srcRate));
      const off = new OfflineAudioContext(1, len, TARGET_SR);
      const buf = off.createBuffer(1, data.length, srcRate);
      buf.copyToChannel(data, 0);
      const src = off.createBufferSource();
      src.buffer = buf;
      src.connect(off.destination);
      src.start(0);
      const rendered = await off.startRendering();
      return rendered.getChannelData(0).slice();
    } catch (e) {
      return resampleLinear(data, srcRate, TARGET_SR);
    }
  }

  /** 给 Promise 加超时上限 */
  function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("asr-timeout")), ms);
      promise.then(
        v => { clearTimeout(timer); resolve(v); },
        e => { clearTimeout(timer); reject(e); }
      );
    });
  }

  /** 英文专用模型（*.en）不接受 language / task 参数 */
  function isEnglishOnly(id) {
    return /\.en$/i.test(id || "");
  }

  /* ---------------- 引擎加载 ---------------- */
  /** 依次尝试各 CDN 源，返回 transformers.js 模块 */
  async function importLib(cb) {
    let lastErr = null;
    for (let i = 0; i < CDN_LIST.length; i++) {
      const base = CDN_LIST[i];
      try {
        emit(cb, {
          status: "loading", progress: 0,
          message: i === 0 ? "正在加载识别引擎…" : "正在切换备用下载源…"
        });
        const mod = await import(/* webpackIgnore: true */ base);
        if (mod && typeof mod.pipeline === "function") return { mod: mod, base: base };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("transformers.js 加载失败");
  }

  /** 探测 WebGPU 是否可用 */
  async function pickDevice() {
    try {
      if (!navigator.gpu) return "wasm";
      const adapter = await navigator.gpu.requestAdapter();
      return adapter ? "webgpu" : "wasm";
    } catch (e) {
      return "wasm";
    }
  }

  /** 处理 transformers.js 的进度事件 */
  function onProgressEvent(ev, cb) {
    if (!ev) return;
    const st = ev.status;
    const file = ev.file || ev.name || "";

    if (st === "initiate") {
      fileState.set(file, 0);
    } else if (st === "download" || st === "progress") {
      fileState.set(file, typeof ev.progress === "number" ? ev.progress : 0);
    } else if (st === "done") {
      fileState.set(file, 1);
    } else if (st === "ready") {
      progress = 1;
      emit(cb, { status: "ready", progress: 1, file: file, message: "模型加载完成" });
      return;
    }

    if (st === "initiate" || st === "download" || st === "progress" || st === "done") {
      progress = aggregate();
      emit(cb, {
        status: "progress",
        progress: progress,
        file: file,
        message: file ? "正在下载模型文件：" + file : "正在准备模型文件…"
      });
    }
  }

  /** 创建 pipeline：依次尝试设备/精度组合，任一成功即可 */
  async function buildPipeline(mod, first, want, cb) {
    // 首选 WebGPU + fp32；WebGPU 不可用或初始化失败时退回 WASM（q8 优先，必要时 fp32）
    const attempts = first === "webgpu"
      ? [["webgpu", "fp32"], ["wasm", "q8"], ["wasm", "fp32"]]
      : [["wasm", "q8"], ["wasm", "fp32"]];

    let lastErr = null;
    for (let i = 0; i < attempts.length; i++) {
      const d = attempts[i][0];
      const dtype = attempts[i][1];
      try {
        if (i > 0) {
          emit(cb, {
            status: "loading", progress: progress,
            message: d === "wasm" ? "WebGPU 不可用，改用 WASM 模式…" : "切换模型精度重试…"
          });
        }
        const p = await mod.pipeline("automatic-speech-recognition", want, {
          device: d,
          dtype: dtype,
          progress_callback: ev => onProgressEvent(ev, cb)
        });
        return { pipe: p, device: d };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("模型初始化失败");
  }

  /**
   * 加载本地识别模型（不会因失败而抛异常）
   * @param {function} onProgress 回调 { status, progress, file, message }
   * @returns {Promise<boolean>} true=就绪，false=失败
   */
  function load(onProgress) {
    const cb = typeof onProgress === "function" ? onProgress : null;
    if (status === "ready" && pipe) return Promise.resolve(true);
    if (loading) return loading;

    const want = modelId;
    loading = (async () => {
      status = "loading";
      progress = 0;
      fileState.clear();
      emit(cb, { status: "loading", progress: 0, message: "正在准备本地识别引擎…" });

      let mod = null;
      let base = "";
      try {
        const r = await importLib(cb);
        mod = r.mod;
        base = r.base;
      } catch (e) {
        status = "error";
        progress = 0;
        emit(cb, { status: "error", progress: 0, message: "无法加载识别引擎（可能处于离线环境），请改用浏览器语音识别。" });
        return false;
      }

      try {
        const env = mod.env;
        env.allowLocalModels = false;  // 只用 CDN 上的模型，不读本地模型目录
        env.useBrowserCache = true;     // 模型文件缓存在 Cache Storage，之后可离线
        try { env.backends.onnx.wasm.wasmPaths = distBase(base); } catch (e) { /* ignore */ }
        // 未开启跨源隔离时无法使用多线程，强制单线程避免运行时报错
        if (!self.crossOriginIsolated) {
          try { env.backends.onnx.wasm.numThreads = 1; } catch (e) { /* ignore */ }
        }
      } catch (e) { /* ignore */ }

      let built = null;
      try {
        built = await buildPipeline(mod, await pickDevice(), want, cb);
      } catch (e) {
        status = "error";
        progress = 0;
        emit(cb, { status: "error", progress: 0, message: "识别模型初始化失败，请换用浏览器语音识别。" });
        return false;
      }

      pipe = built.pipe;
      device = built.device;

      // 加载期间用户换了模型 → 丢弃本次结果，等下次 load() 重新加载
      if (modelId !== want) {
        unload();
        return false;
      }

      status = "ready";
      progress = 1;
      emit(cb, {
        status: "ready", progress: 1,
        message: device === "webgpu" ? "本地识别引擎就绪（WebGPU 加速）" : "本地识别引擎就绪（WASM 模式）"
      });
      return true;
    })().catch(e => {
      // 兜底：任何意外都只降级为 error，绝不把异常抛给主游戏
      try { if (pipe && typeof pipe.dispose === "function") pipe.dispose(); } catch (e2) { /* ignore */ }
      pipe = null;
      device = "";
      status = "error";
      progress = 0;
      emit(cb, { status: "error", progress: 0, message: "识别引擎加载异常，请改用浏览器语音识别。" });
      return false;
    }).finally(() => { loading = null; });

    return loading;
  }

  /**
   * 识别一段 PCM
   * @param {Float32Array} pcmFloat32 音频数据
   * @param {number} sampleRate 采样率
   * @returns {Promise<{text:string, segments?:Array}|null>} 失败返回 null
   */
  async function transcribe(pcmFloat32, sampleRate) {
    if (status !== "ready" || !pipe) return null;
    if (!pcmFloat32 || !pcmFloat32.length) return null;

    let audio = pcmFloat32 instanceof Float32Array ? pcmFloat32 : Float32Array.from(pcmFloat32);
    const sr = sampleRate || TARGET_SR;
    if (Math.abs(sr - TARGET_SR) > 1) {
      audio = await resampleTo16k(audio, sr);
      if (!audio || !audio.length) return null;
    }

    const opts = { chunk_length_s: 30, stride_length_s: 5 };
    if (!isEnglishOnly(modelId)) {
      opts.language = "english";
      opts.task = "transcribe";
    }

    try {
      const out = await withTimeout(pipe(audio, opts), TIMEOUT_MS);
      const text = ((out && out.text) || "").trim();
      if (!text) return null;
      const res = { text: text };
      if (out && out.chunks && out.chunks.length) res.segments = out.chunks;
      return res;
    } catch (e) {
      // 超时 / 推理失败一律降级为 null，绝不打断主游戏
      return null;
    }
  }

  /** 切换模型（需要重新 load） */
  function setModel(id) {
    const next = (typeof id === "string" && id.trim()) ? id.trim() : DEFAULT_MODEL;
    if (next === modelId) return modelId;
    modelId = next;
    if (pipe) unload();
    else { status = "idle"; progress = 0; }
    return modelId;
  }

  /** 释放模型引用 */
  function unload() {
    try { if (pipe && typeof pipe.dispose === "function") pipe.dispose(); } catch (e) { /* ignore */ }
    pipe = null;
    device = "";
    status = "idle";
    progress = 0;
    fileState.clear();
  }

  /** 当前环境能否运行端侧识别 */
  function isSupported() {
    return typeof WebAssembly === "object" && typeof fetch === "function";
  }

  return {
    isSupported,
    load,
    transcribe,
    setModel,
    unload,

    /** "idle" | "loading" | "ready" | "error" */
    get status() { return status; },
    /** 0~1 */
    get progress() { return progress; },
    /** 当前模型 id */
    get modelId() { return modelId; },
    /** 推理设备：webgpu | wasm */
    get device() { return device; },
    /** 可选模型列表 */
    get models() { return MODEL_IDS.slice(); },
    /** UI 提示文案（首次下载模型 / 之后离线可用） */
    get notice() { return NOTICE; }
  };
})();

window.ASR = ASR;
