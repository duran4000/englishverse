/* =====================================================================
 * EnglishVerse · AI 评审层
 * 可配置的 LLM 评审：口语打分 / 语法纠正 / 剧本外自由追问的 NPC 回应。
 * 零外部依赖：只用浏览器原生 fetch + localStorage，不 import 任何包。
 * 优雅降级：任何失败（无配置 / 网络错误 / 超时 / 格式不对）一律返回 null，
 * 由调用方回退到本地规则教练 Coach，绝不阻塞游戏。
 * ===================================================================== */

const AI = (() => {

  /* ---------------- 配置存储 ---------------- */
  const STORAGE_KEY = "englishverse.ai.v1";

  /** 两种接入方式的默认地址与默认模型 */
  const MODE_DEFAULTS = {
    ollama: { baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" },
    openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" }
  };

  const DEFAULTS = {
    enabled: false,
    mode: "ollama",
    baseUrl: MODE_DEFAULTS.ollama.baseUrl,
    model: MODE_DEFAULTS.ollama.model,
    apiKey: "",
    timeoutMs: 20000,
    temperature: 0.4
  };

  /** 当前生效配置（内存副本） */
  let cfg = Object.assign({}, DEFAULTS);
  /** 最近一次失败的原因，供 status 使用 */
  let lastError = "";

  /* ---------------- 工具函数 ---------------- */
  function clampNum(v, min, max, fallback) {
    const n = Number(v);
    if (!isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  /** 文本归一化：小写、只保留字母数字与空格 */
  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/[^a-z0-9'\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /** 短语命中（带词边界，避免 no 命中 not） */
  function hasPhrase(text, phrase) {
    const p = norm(phrase);
    if (!p) return false;
    const t = " " + norm(text) + " ";
    if (p.includes(" ")) return t.includes(" " + p + " ");
    return new RegExp("(^|\\s)" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\s|$)").test(t);
  }

  /** 拼接 chat completions 地址，容忍用户直接贴了完整路径 */
  function chatUrl(baseUrl) {
    const b = String(baseUrl || "").trim().replace(/\/+$/, "");
    if (!b) return "";
    if (/\/chat\/completions$/.test(b)) return b;
    return b + "/chat/completions";
  }

  /** 配置是否可用于发请求 */
  function isConfigured() {
    return !!cfg.enabled && /^https?:\/\//i.test(String(cfg.baseUrl || "").trim());
  }

  /** 补齐 / 裁剪配置字段，返回干净副本 */
  function normalize(src) {
    const s = src && typeof src === "object" ? src : {};
    const out = Object.assign({}, DEFAULTS);
    out.mode = (s.mode === "openai" || s.mode === "ollama") ? s.mode : DEFAULTS.mode;
    const d = MODE_DEFAULTS[out.mode];
    out.baseUrl = (typeof s.baseUrl === "string" && s.baseUrl.trim()) ? s.baseUrl.trim() : d.baseUrl;
    out.model = (typeof s.model === "string" && s.model.trim()) ? s.model.trim() : d.model;
    out.apiKey = typeof s.apiKey === "string" ? s.apiKey.trim() : "";
    out.enabled = !!s.enabled;
    out.timeoutMs = clampNum(s.timeoutMs, 1000, 120000, DEFAULTS.timeoutMs);
    out.temperature = clampNum(s.temperature, 0, 2, DEFAULTS.temperature);
    return out;
  }

  /** 对外暴露的配置副本（防止调用方误改内部状态） */
  function configView() {
    return {
      enabled: cfg.enabled,
      mode: cfg.mode,
      baseUrl: cfg.baseUrl,
      model: cfg.model,
      apiKey: cfg.apiKey,
      timeoutMs: cfg.timeoutMs,
      temperature: cfg.temperature
    };
  }

  /** 持久化（localStorage 不可用时静默忽略） */
  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch (e) {
      /* 隐私模式等场景下写入失败不影响使用 */
    }
  }

  /* ---------------- 提示词 ---------------- */
  const REVIEW_SYSTEM = [
    "你是一名资深的英语口语考官，同时是一位耐心的中文教练。",
    "请结合对话语境评估学习者刚说的这一句话：是否接住了对方的意图、语法是否正确、用词是否地道、语气是否自然礼貌。",
    "严格只输出一个 JSON 对象，不要输出任何解释文字，不要用 Markdown 代码块。",
    "JSON 字段固定为：",
    '{"score": 0-100 的整数,',
    ' "verdict": "一句中文点评",',
    ' "level": "Native-like|Great|Clear|Almost|Not yet",',
    ' "fixes": [{"from": "错误片段", "to": "正确写法", "note": "中文说明"}],',
    ' "tips": ["中文建议，最多3条"],',
    ' "better": "更地道的一句英文",',
    ' "praise": "中文鼓励语",',
    ' "passed": true 或 false,',
    ' "intentHit": true 或 false}',
    "fixes 没有要纠正的错误时返回空数组 []；tips 最多 3 条；better 必须是完整可直接说出口的英文句子。"
  ].join("\n");

  const FOLLOWUP_SYSTEM = [
    "你正在扮演一个 3D 英语学习场景中的 NPC 角色，和学习者进行对话。",
    "学习者说了剧本之外的话，请给出符合角色设定的自然回应。",
    "回应要求：1~2 句，总词数不超过 30 个词，口语化、地道、符合角色身份。",
    "严格只输出一个 JSON 对象，不要输出任何解释文字，不要用 Markdown 代码块。",
    'JSON 字段固定为：{"reply": "NPC 的英文回应", "replyZh": "中文翻译", "tag": "简短主题标签"}',
    'tag 用一个小写的英文短语，例如 ask-price、small-talk、greeting。'
  ].join("\n");

  /** 评审用的 user prompt：必须带上 NPC 原句、期望关键词、范例、玩家话语、场景与难度 */
  function buildReviewUser(text, step, ctx) {
    const s = step || {};
    const c = ctx || {};
    const scene = c.scene || null;
    const sceneName = (scene && (scene.name || scene.en)) || "未知场景";
    const difficulty = c.difficulty || (scene && scene.diff) || "未指定";
    const locale = c.locale || (scene && scene.locale) || "en-US";
    const lines = [
      `场景：${sceneName}`,
      `难度：${difficulty}`,
      `语言地区：${locale}`,
      `对方刚说的英文原句：${s.npc || ""}`,
      s.zh ? `对方这句话的意思：${s.zh}` : "",
      `本轮期望关键词：${(s.expect || []).join(", ") || "无"}`,
      s.keywords && s.keywords.length ? `加分表达：${s.keywords.join(", ")}` : "",
      s.sample ? `参考范例：${s.sample}` : "",
      s.sampleZh ? `参考范例中文：${s.sampleZh}` : "",
      `学习者说的话：${String(text || "").trim()}`,
      "",
      "请按要求输出 JSON。"
    ];
    return lines.filter(Boolean).join("\n");
  }

  /** 自由追问的 user prompt：带上 NPC 人格与上一句台词，保证衔接自然 */
  function buildFollowupUser(text, step, ctx) {
    const s = step || {};
    const c = ctx || {};
    const npc = c.npc || null;
    const scene = c.scene || null;
    const lines = [
      `角色：${npc ? (npc.name || "店员") : "店员"}（${npc ? (npc.role || "NPC") : "NPC"}）`,
      `场景：${scene ? (scene.name || scene.en) : "未知场景"}`,
      `语言地区：${c.locale || (scene && scene.locale) || "en-US"}`,
      `对方刚说的英文原句：${s.npc || ""}`,
      s.zh ? `对方这句话的意思：${s.zh}` : "",
      `学习者说的话：${String(text || "").trim()}`,
      "",
      "请以该角色的口吻给出回应，并按要求输出 JSON。"
    ];
    return lines.filter(Boolean).join("\n");
  }

  /* ---------------- 网络请求 ---------------- */
  /** 从响应里取出 message.content（兼容 content 为数组分片的情况） */
  function extractContent(data) {
    const msg = data && data.choices && data.choices[0] && data.choices[0].message;
    if (!msg) return null;
    const c = msg.content;
    if (typeof c === "string") return c;
    if (Array.isArray(c)) {
      const t = c.map(p => (p && (p.text || p.content)) || "").join("");
      return t || null;
    }
    return null;
  }

  /** 宽松解析 JSON：去掉 ```json 包裹，或截取首尾大括号 */
  function parseJsonLoose(text) {
    if (typeof text !== "string") return null;
    let s = text.trim();
    const fence = s.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fence) s = fence[1].trim();
    if (!s) return null;
    try { return JSON.parse(s); } catch (e) { /* 继续尝试截取 */ }
    const a = s.indexOf("{");
    const b = s.lastIndexOf("}");
    if (a >= 0 && b > a) {
      try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { /* 放弃 */ }
    }
    return null;
  }

  /**
   * 调用 OpenAI 兼容的 chat completions 接口
   * @returns {Promise<{ok:boolean, message?:string, content?:string, data?:object}>}
   */
  async function callApi(messages, opts) {
    const o = opts || {};
    if (!isConfigured()) return { ok: false, message: "AI 未启用或服务地址无效" };

    const url = chatUrl(cfg.baseUrl);
    if (!url) return { ok: false, message: "服务地址无效" };

    const timeoutMs = clampNum(o.timeoutMs, 1000, 120000, cfg.timeoutMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = { "Content-Type": "application/json" };
      if (cfg.apiKey) headers.Authorization = "Bearer " + cfg.apiKey;

      const body = {
        model: o.model || cfg.model,
        messages,
        temperature: (typeof o.temperature === "number") ? o.temperature : cfg.temperature
      };
      if (o.json !== false) body.response_format = { type: "json_object" };

      let res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal
      });

      // 部分服务（老版本 ollama 等）不支持 response_format，去掉后重试一次
      if (!res.ok && o.json !== false && (res.status === 400 || res.status === 422)) {
        delete body.response_format;
        res = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: controller.signal
        });
      }

      if (!res.ok) {
        let detail = "";
        try { detail = String(await res.text() || "").slice(0, 200); } catch (e) { /* 忽略 */ }
        return { ok: false, message: `服务返回 HTTP ${res.status}${detail ? "：" + detail : ""}` };
      }

      let data = null;
      try {
        data = await res.json();
      } catch (e) {
        return { ok: false, message: "响应不是合法 JSON" };
      }

      const content = extractContent(data);
      if (content == null) return { ok: false, message: "响应缺少 choices[0].message.content" };
      return { ok: true, content, data };
    } catch (err) {
      if (err && err.name === "AbortError") return { ok: false, message: `请求超时（${timeoutMs}ms）` };
      return { ok: false, message: "网络错误：" + (err && err.message ? err.message : String(err)) };
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------------- 结果归一化 ---------------- */
  /** 分数对应的档位标签 */
  function levelOf(score) {
    if (score >= 85) return "Native-like";
    if (score >= 70) return "Great";
    if (score >= 55) return "Clear";
    if (score >= 35) return "Almost";
    return "Not yet";
  }

  const LEVEL_SET = ["Native-like", "Great", "Clear", "Almost", "Not yet"];

  const VERDICTS = {
    "Native-like": "地道！这句母语者也会这么说。",
    "Great": "很好，意思清楚、语气自然。",
    "Clear": "能听懂，再补一点细节就更好。",
    "Almost": "方向对了，但还不够完整。",
    "Not yet": "这次没接住，我们再来一遍。"
  };

  const PRAISE = [
    "Nice one — 说得很自然。",
    "That sounded great! 保持这个状态。",
    "Perfect — 完全听得懂。",
    "Smooth! 你越来越像本地人了。"
  ];

  const PUSH = [
    "差一点，再说一遍就顺了。",
    "意思够了，把整句说完整试试。",
    "别急，先慢慢把关键词说出来。",
    "把短句连成一句，会更像真人对话。"
  ];

  /** 命中词统计（保持与 Coach.evaluate 同名，方便统一渲染） */
  function collectHits(text, step) {
    const s = step || {};
    const expect = s.expect || [];
    const keywords = s.keywords || [];
    return {
      hits: expect.filter(e => hasPhrase(text, e)),
      kwHits: keywords.filter(k => hasPhrase(text, k))
    };
  }

  /** 逐词反馈：命中期望词标 key，其余 ok */
  function buildTokens(text, step) {
    const raw = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!raw.length) return [];
    const expect = ((step && step.expect) || []).concat((step && step.keywords) || []);
    return raw.map(w => {
      const tag = expect.some(e => hasPhrase(w, e)) ? "key" : "ok";
      return { w, tag };
    });
  }

  /**
   * 把模型返回的 JSON 校正成安全结构
   * @returns {object|null} 校验不通过返回 null
   */
  function normalizeReview(json, text, step) {
    if (!json || typeof json !== "object") return null;

    // 分数：夹在 0–100，非法直接判失败
    const num = typeof json.score === "number" ? json.score : Number(json.score);
    if (!isFinite(num)) return null;
    const score = Math.max(0, Math.min(100, Math.round(num)));

    // 档位：只接受约定的 5 个值，否则按分数推导
    let level = typeof json.level === "string" ? json.level.trim() : "";
    if (!LEVEL_SET.includes(level)) level = levelOf(score);

    const verdict = (typeof json.verdict === "string" && json.verdict.trim())
      ? json.verdict.trim()
      : (VERDICTS[level] || VERDICTS.Clear);

    // 语法纠正：必须是数组，逐项规整
    let fixes = [];
    if (Array.isArray(json.fixes)) {
      fixes = json.fixes
        .filter(f => f && typeof f === "object")
        .map(f => ({
          from: String(f.from == null ? "" : f.from).trim(),
          to: String(f.to == null ? "" : f.to).trim(),
          note: String(f.note == null ? "" : f.note).trim()
        }))
        .filter(f => f.from || f.to)
        .slice(0, 5);
    }

    // 建议：必须是字符串数组，最多 3 条
    let tips = [];
    if (Array.isArray(json.tips)) {
      tips = json.tips
        .map(t => (typeof t === "string" ? t.trim() : (t && t.text ? String(t.text).trim() : "")))
        .filter(Boolean)
        .slice(0, 3);
    }

    // 更地道的说法：缺失时退回参考范例
    const sample = (step && step.sample) || "";
    const better = (typeof json.better === "string" && json.better.trim())
      ? json.better.trim()
      : sample;

    const praise = (typeof json.praise === "string" && json.praise.trim())
      ? json.praise.trim()
      : (score >= 70 ? PRAISE[0] : PUSH[0]);

    // 及格判定：模型给的值保留，但分数过低强制不过
    let passed = (typeof json.passed === "boolean") ? json.passed : (score >= 55);
    if (score < 55) passed = false;

    const h = collectHits(text, step);

    return {
      score,
      level,
      verdict,
      fixes,
      tips,
      better,
      praise,
      passed,
      hits: h.hits,
      kwHits: h.kwHits,
      tokens: buildTokens(text, step),
      source: "ai",
      raw: json
    };
  }

  /** 截断过长回复，保证 NPC 对话简短 */
  function clampReply(reply) {
    const s = String(reply || "").trim();
    if (!s) return "";
    const parts = s.match(/[^.!?]+[.!?]*/g) || [s];
    let out = "";
    let count = 0;
    for (const p of parts) {
      const w = p.trim().split(/\s+/).filter(Boolean).length;
      if (count && count + w > 30) break;
      out += (out ? " " : "") + p.trim();
      count += w;
      if (count >= 30) break;
    }
    out = out.trim();
    if (!out) out = s;
    const words = out.split(/\s+/);
    if (words.length > 30) out = words.slice(0, 30).join(" ") + "…";
    return out;
  }

  /* ---------------- 对外 API ---------------- */
  /** 从 localStorage 读取配置 */
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          cfg = normalize(parsed);
          return configView();
        }
      }
    } catch (e) {
      /* 解析失败就用默认值 */
    }
    cfg = normalize(cfg);
    return configView();
  }

  /** 合并配置并持久化，返回新配置 */
  function setConfig(patch) {
    const p = (patch && typeof patch === "object") ? patch : {};
    const next = Object.assign({}, cfg);

    // 切换接入方式时，若地址/模型仍是旧默认值，则跟着换成新默认值
    if (typeof p.mode === "string" && (p.mode === "ollama" || p.mode === "openai") && p.mode !== cfg.mode) {
      const oldD = MODE_DEFAULTS[cfg.mode];
      const newD = MODE_DEFAULTS[p.mode];
      next.mode = p.mode;
      if (!("baseUrl" in p) && cfg.baseUrl === oldD.baseUrl) next.baseUrl = newD.baseUrl;
      if (!("model" in p) && cfg.model === oldD.model) next.model = newD.model;
    }

    Object.assign(next, p);
    cfg = normalize(next);
    persist();
    return configView();
  }

  /** 设置面板里的「测试连接」 */
  async function testConnection() {
    if (!isConfigured()) {
      return { ok: false, message: "尚未启用，或服务地址无效" };
    }
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    const res = await callApi(
      [
        { role: "system", content: "你是一个连通性测试助手，只回复一个词。" },
        { role: "user", content: "回复 OK" }
      ],
      { json: false, temperature: 0, timeoutMs: Math.min(cfg.timeoutMs, 15000) }
    );
    const ms = Math.round(((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()) - t0);
    if (!res.ok) return { ok: false, message: res.message || "连接失败" };
    const echo = String(res.content || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return { ok: true, message: `连接成功（${ms}ms）· 模型 ${cfg.model}${echo ? " · " + echo : ""}` };
  }

  /**
   * 评审一句玩家口语
   * @param {string} text 玩家说的话
   * @param {object} step 当前脚本轮 { npc, zh, expect, sample, sampleZh, keywords }
   * @param {object} ctx  上下文 { scene, npc, locale, difficulty, timeoutMs }
   * @returns {Promise<object|null>} 失败返回 null，交给本地规则教练兜底
   */
  async function review(text, step, ctx) {
    if (!isConfigured()) return null;
    const s = step || {};
    const c = ctx || {};
    try {
      const res = await callApi(
        [
          { role: "system", content: REVIEW_SYSTEM },
          { role: "user", content: buildReviewUser(text, s, c) }
        ],
        { timeoutMs: c.timeoutMs }
      );
      if (!res.ok) {
        lastError = res.message || "请求失败";
        return null;
      }
      const json = parseJsonLoose(res.content);
      if (!json || typeof json !== "object") {
        lastError = "模型返回的不是 JSON";
        return null;
      }
      const out = normalizeReview(json, text, s);
      if (!out) {
        lastError = "模型返回缺少有效分数";
        return null;
      }
      lastError = "";
      return out;
    } catch (e) {
      lastError = "评审异常：" + (e && e.message ? e.message : String(e));
      return null;
    }
  }

  /**
   * 玩家说了剧本之外的话时，让 NPC 自由回应
   * @returns {Promise<{reply:string, replyZh:string, tag:string}|null>}
   */
  async function followup(text, step, ctx) {
    if (!isConfigured()) return null;
    const s = step || {};
    const c = ctx || {};
    try {
      const res = await callApi(
        [
          { role: "system", content: FOLLOWUP_SYSTEM },
          { role: "user", content: buildFollowupUser(text, s, c) }
        ],
        { timeoutMs: c.timeoutMs }
      );
      if (!res.ok) {
        lastError = res.message || "请求失败";
        return null;
      }
      const json = parseJsonLoose(res.content);
      if (!json || typeof json !== "object") {
        lastError = "模型返回的不是 JSON";
        return null;
      }
      const reply = clampReply(typeof json.reply === "string" ? json.reply : "");
      if (!reply) {
        lastError = "模型没有给出有效回应";
        return null;
      }
      const replyZh = typeof json.replyZh === "string" ? json.replyZh.trim() : "";
      const tag = typeof json.tag === "string" && json.tag.trim() ? json.tag.trim() : "chitchat";
      lastError = "";
      return { reply, replyZh, tag };
    } catch (e) {
      lastError = "追问异常：" + (e && e.message ? e.message : String(e));
      return null;
    }
  }

  return {
    get config() { return configView(); },
    get enabled() { return isConfigured(); },
    get status() {
      if (!isConfigured()) return "off";
      return lastError ? "error" : "ready";
    },
    load,
    setConfig,
    testConnection,
    review,
    followup
  };
})();

window.AI = AI;
