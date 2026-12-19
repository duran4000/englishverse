/* =====================================================================
 * EnglishVerse · 句型工坊
 * 把《12句英文解构法》的三段训练做成一个可操作的训练场：
 *   ① 解构：输入一句英文 → 拆出主句/从句与 S / V / O / 补语 / 介词短语
 *   ② 替换：同一句话换成另一个句型（自动给出骨架 + 人工完成）
 *   ③ 造句：给定句型公式 + 场景词汇，用自己的话造一句
 * 训练结果写入 localStorage，并汇报给 Progress 统计。
 * ===================================================================== */

const PatternLab = (() => {

  const KEY = "englishverse.patterns.v1";

  const ROLE_META = {
    S:  { cn: "主语", en: "Subject", cls: "role-s" },
    V:  { cn: "动词", en: "Verb", cls: "role-v" },
    O:  { cn: "宾语", en: "Object", cls: "role-o" },
    IO: { cn: "间接宾语", en: "Indirect Object", cls: "role-io" },
    DO: { cn: "直接宾语", en: "Direct Object", cls: "role-do" },
    SC: { cn: "主语补语", en: "Subject Complement", cls: "role-sc" },
    OC: { cn: "宾语补语", en: "Object Complement", cls: "role-oc" },
    prep: { cn: "介词短语", en: "Prepositional Phrase", cls: "role-prep" },
    adv: { cn: "修饰语", en: "Modifier", cls: "role-adv" }
  };

  let state = {
    tab: "deconstruct",
    deconstruct: { text: "", result: null },
    swap: { idx: 0, input: "", result: null, done: new Set() },
    build: { idx: 0, input: "", result: null, done: new Set() },
    stats: { deconstruct: 0, swap: 0, build: 0, bestScore: 0, streak: 0 }
  };
  let host = null;
  let onProgress = null;

  /* ================= 存档 ================= */
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
      if (raw && typeof raw === "object") {
        state.stats = Object.assign(state.stats, raw.stats || {});
        state.swap.done = new Set(raw.swapDone || []);
        state.build.done = new Set(raw.buildDone || []);
      }
    } catch (e) { /* 忽略损坏存档 */ }
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        stats: state.stats,
        swapDone: [...state.swap.done],
        buildDone: [...state.build.done]
      }));
    } catch (e) { /* 隐私模式忽略 */ }
  }

  /* ================= 工具 ================= */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function patterns() { return window.PATTERNS || []; }
  function patternOf(id) { return patterns().find(p => p.id === id); }
  function tasks() { return window.PATTERN_TASKS || []; }
  function builds() { return window.PATTERN_BUILD || []; }
  function scenes() { return window.PATTERN_SCENES || {}; }
  function sceneOf(id) { return scenes()[id] || { name: "自由练习", icon: "🗣️", words: [], ask: "自由造句" }; }

  function speak(text, rate) {
    if (window.Speech) Speech.speak(text, { locale: "en-US", rate: rate || 0.92, gender: "female" });
  }

  /* 复用页面顶部的 #toast（game.js 的内部 toast 未对外暴露） */
  function toast(msg, ms = 2600) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), ms);
  }

  /* ================= 渲染：解构 ================= */
  function renderDeconstruct() {
    const d = state.deconstruct;
    const r = d.result;
    let out = `<div class="pl-panel">
      <div class="pl-row">
        <input id="plIn" class="pl-input" type="text" value="${esc(d.text)}"
               placeholder="输入一句英文，例如：I need a large latte, please." autocomplete="off" spellcheck="false" />
        <button class="pl-btn primary" id="plAnalyze">🔍 解构</button>
      </div>
      <div class="pl-hint">先找主语，再找动词 —— 剩下的修饰成分剥掉，就是句型。</div>`;

    if (r) {
      out += `<div class="pl-result">
        <div class="pl-verdict">
          <div class="pl-pill" style="--c:var(--brand-2)">${esc(r.cn)}</div>
          <code class="pl-formula">${esc(r.formula)}</code>
          <span class="pl-conf">解析置信度 ${Math.round(r.confidence * 100)}%</span>
        </div>`;

      // 句子骨架
      out += `<div class="pl-sent">`;
      r.clauses.forEach((c, i) => {
        if (c.conj) out += `<span class="pl-conj">${esc(c.conj)}</span> `;
        c.segs.forEach(sg => {
          const m = ROLE_META[sg.role] || ROLE_META.adv;
          out += `<span class="pl-seg ${m.cls}" title="${esc(m.cn)} · ${esc(m.en)}">${esc(sg.text)}<em>${esc(m.cn)}</em></span>`;
        });
        if (i < r.clauses.length - 1) out += `<span class="pl-gap"></span>`;
      });
      out += `</div>`;

      out += `<div class="pl-legend">` + Object.keys(ROLE_META).map(k =>
        `<span class="pl-lg ${ROLE_META[k].cls}">${esc(ROLE_META[k].cn)}</span>`).join("") + `</div>`;

      out += `<div class="pl-desc"><b>${esc(r.label)}</b> · ${esc(r.desc)}<br><span>${esc(r.note)}</span></div>`;

      // 同句型更多例子
      const same = patterns().filter(p => p.id === r.patternId)[0];
      if (same && same.samples.length) {
        out += `<div class="pl-samples"><div class="pl-lbl">同句型例句</div>` +
          same.samples.map(s => `<div class="pl-sample">
            <div class="en">${esc(s.en)}</div>
            <div class="zh">${esc(s.zh)}</div>
            <button class="pl-mini" data-say="${esc(s.en)}">🔊</button>
          </div>`).join("") + `</div>`;
      }

      // 换成别的句型
      out += `<div class="pl-alt"><div class="pl-lbl">同一句意思，还能怎么说？</div><div class="pl-alt-row">`;
      patterns().filter(p => p.id !== r.patternId).slice(0, 12).forEach(p => {
        out += `<button class="pl-chip" data-to="${esc(p.id)}" title="${esc(p.cn)}">${esc(p.formula)}</button>`;
      });
      out += `</div></div>`;
      out += `</div>`;
    }
    return out;
  }

  /* ================= 渲染：句型替换 ================= */
  function renderSwap() {
    const list = tasks();
    const t = list[state.swap.idx % list.length];
    if (!t) return "<div>暂无题目</div>";
    const from = patternOf(t.from), to = patternOf(t.to);
    const sc = sceneOf(t.scene);
    const done = state.swap.done.has(t.id);

    let out = `<div class="pl-panel">
      <div class="pl-progress">替换训练 ${[...state.swap.done].length}/${list.length}</div>
      <div class="pl-task">
        <div class="pl-task-head">
          <span class="pl-scene">${esc(sc.icon)} ${esc(sc.name)}</span>
          <span class="pl-arrow">${esc(from ? from.formula : "")} → <b>${esc(to ? to.formula : "")}</b></span>
        </div>
        <div class="pl-src">
          <div class="en">${esc(t.en)}</div>
          <div class="zh">${esc(t.zh)}</div>
          <button class="pl-mini" data-say="${esc(t.en)}">🔊</button>
        </div>
        <div class="pl-hint">💡 ${esc(t.hint)}</div>
        <div class="pl-row">
          <input id="plSwapIn" class="pl-input" type="text" value="${esc(state.swap.input)}"
                 placeholder="用「${esc(to ? to.formula : "")}」重说一遍…" autocomplete="off" spellcheck="false" />
          <button class="pl-btn primary" id="plSwapCheck">✓ 检查</button>
        </div>
      </div>`;

    const res = state.swap.result;
    if (res) {
      const cls = res.ok ? "good" : "mid";
      out += `<div class="pl-fb ${cls}">
        <div class="pl-fb-head"><span class="pl-score">${res.score}</span>
        <b>${res.ok ? "替换成功！" : "再想想"}</b></div>
        <ul class="pl-reasons">${res.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>`;
      if (res.analysis) {
        out += `<div class="pl-sent small">` + res.analysis.clauses.map(c =>
          c.segs.map(sg => {
            const m = ROLE_META[sg.role] || ROLE_META.adv;
            return `<span class="pl-seg ${m.cls}">${esc(sg.text)}<em>${esc(m.cn)}</em></span>`;
          }).join(" ")).join(" ") + `</div>`;
      }
      out += `<div class="pl-ans">参考答案：<code>${esc(t.answer)}</code>
        <button class="pl-mini" data-say="${esc(t.answer)}">🔊</button></div>
      </div>`;
    }

    out += `<div class="pl-nav">
      <button class="pl-btn ghost" id="plSwapPrev">← 上一题</button>
      <button class="pl-btn ghost" id="plSwapSkip">跳过</button>
      <button class="pl-btn ${done ? "ghost" : "primary"}" id="plSwapNext">下一题 →</button>
    </div></div>`;
    return out;
  }

  /* ================= 渲染：造句 ================= */
  function renderBuild() {
    const list = builds();
    const b = list[state.build.idx % list.length];
    if (!b) return "<div>暂无题目</div>";
    const p = patternOf(b.pattern);
    const sc = sceneOf(b.scene);
    const done = state.build.done.has(b.id);

    let out = `<div class="pl-panel">
      <div class="pl-progress">造句训练 ${[...state.build.done].length}/${list.length}</div>
      <div class="pl-task">
        <div class="pl-task-head">
          <span class="pl-scene">${esc(sc.icon)} ${esc(sc.name)}</span>
          <span class="pl-arrow">目标句型 <b>${esc(p ? p.formula : "")}</b></span>
        </div>
        <div class="pl-brief">${esc(b.brief)}</div>
        <div class="pl-words">${(sc.words || []).map(w => `<span class="pl-w">${esc(w)}</span>`).join("")}</div>
        <div class="pl-row">
          <input id="plBuildIn" class="pl-input" type="text" value="${esc(state.build.input)}"
                 placeholder="用上面的词造一句自己的话…" autocomplete="off" spellcheck="false" />
          <button class="pl-btn primary" id="plBuildCheck">✓ 批改</button>
        </div>
      </div>`;

    const res = state.build.result;
    if (res) {
      const cls = res.ok ? "good" : "mid";
      out += `<div class="pl-fb ${cls}">
        <div class="pl-fb-head"><span class="pl-score">${res.score}</span>
        <b>${res.ok ? "造得好！" : "再改一版"}</b></div>
        <ul class="pl-reasons">${res.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>`;
      if (res.analysis) {
        out += `<div class="pl-sent small">` + res.analysis.clauses.map(c =>
          c.segs.map(sg => {
            const m = ROLE_META[sg.role] || ROLE_META.adv;
            return `<span class="pl-seg ${m.cls}">${esc(sg.text)}<em>${esc(m.cn)}</em></span>`;
          }).join(" ")).join(" ") + `</div>`;
      }
      out += `<div class="pl-ans">参考例句：<code>${esc(b.example)}</code><br><span>${esc(b.zh)}</span>
        <button class="pl-mini" data-say="${esc(b.example)}">🔊</button></div>
      </div>`;
    }

    out += `<div class="pl-nav">
      <button class="pl-btn ghost" id="plBuildPrev">← 上一题</button>
      <button class="pl-btn ghost" id="plBuildSkip">看例句</button>
      <button class="pl-btn ${done ? "ghost" : "primary"}" id="plBuildNext">下一题 →</button>
    </div></div>`;
    return out;
  }

  /* ================= 渲染：主面板 ================= */
  function render() {
    if (!host) return;
    const tabs = [
      { id: "deconstruct", name: "① 解构", icon: "🔍" },
      { id: "swap", name: "② 句型替换", icon: "🔄" },
      { id: "build", name: "③ 造句", icon: "✍️" },
      { id: "book", name: "📖 12 句型表", icon: "📖" }
    ];
    let body = "";
    if (state.tab === "deconstruct") body = renderDeconstruct();
    else if (state.tab === "swap") body = renderSwap();
    else if (state.tab === "build") body = renderBuild();
    else body = renderBook();

    host.innerHTML = `
      <div class="pl-wrap">
        <div class="pl-head">
          <div class="pl-title">
            <b>12句英文解构法</b>
            <span>句型替换与造句训练手册（加强版）· ${esc(window.PATTERN_BOOK ? window.PATTERN_BOOK.origin : "")}</span>
          </div>
          <div class="pl-tabs">${tabs.map(t =>
            `<button class="pl-tab${state.tab === t.id ? " on" : ""}" data-tab="${t.id}">${t.icon} ${esc(t.name)}</button>`
          ).join("")}</div>
          <button class="pl-close" id="plClose" title="关闭">✕</button>
        </div>
        <div class="pl-body">${body}</div>
        <div class="pl-foot">
          <span>解构 ${state.stats.deconstruct} 次</span>
          <span>替换 ${state.stats.swap} 次</span>
          <span>造句 ${state.stats.build} 次</span>
          <span>最好成绩 ${state.stats.bestScore}</span>
          <button class="pl-btn ghost small" id="plReset">清空进度</button>
        </div>
      </div>`;
    bind();
  }

  /* ================= 12 句型表 ================= */
  function renderBook() {
    const basics = patterns().filter(p => p.group === "basic");
    const ext = patterns().filter(p => p.group === "extend");
    const card = p => `
      <div class="pl-book-card">
        <div class="pl-book-no">${p.no}</div>
        <div class="pl-book-main">
          <div class="pl-book-name">${esc(p.cn)}</div>
          <code class="pl-book-f">${esc(p.formula)}</code>
          <div class="pl-book-desc">${esc(p.desc)}</div>
          <div class="pl-book-note">${esc(p.note)}</div>
          <div class="pl-book-samples">${p.samples.map(s =>
            `<div class="pl-book-s"><span class="en">${esc(s.en)}</span><span class="zh">${esc(s.zh)}</span>
             <button class="pl-mini" data-say="${esc(s.en)}">🔊</button></div>`).join("")}</div>
        </div>
      </div>`;
    return `<div class="pl-panel">
      <div class="pl-creed">${(window.PATTERN_BOOK ? window.PATTERN_BOOK.creed : []).map(c => `<div>· ${esc(c)}</div>`).join("")}</div>
      <div class="pl-book-sec">五大基本句型</div>
      ${basics.map(card).join("")}
      <div class="pl-book-sec">七大扩张句型</div>
      ${ext.map(card).join("")}
    </div>`;
  }

  /* ================= 事件绑定 ================= */
  function bind() {
    // 标签页
    host.querySelectorAll(".pl-tab").forEach(b => {
      b.onclick = () => {
        state.tab = b.dataset.tab;
        if (window.Sound) Sound.sfx("click");
        render();
      };
    });
    const close = host.querySelector("#plClose");
    if (close) close.onclick = closeLab;

    // 朗读
    host.querySelectorAll("[data-say]").forEach(b => {
      b.onclick = () => speak(b.dataset.say);
    });

    // 芯片：换成别的句型
    host.querySelectorAll(".pl-chip").forEach(b => {
      b.onclick = () => {
        const r = state.deconstruct.result;
        if (!r) return;
        const tr = window.PatternEngine.transform(r.text, b.dataset.to);
        const to = patternOf(b.dataset.to);
        if (tr.ok) {
          state.deconstruct.result = window.PatternEngine.analyze(tr.text);
          state.deconstruct.text = tr.text;
          state.stats.deconstruct++;
          save();
          if (window.Sound) Sound.sfx("success");
          toast("已替换成「" + (to ? to.cn : "") + "」：" + tr.text);
          render();
        } else {
          state.deconstruct.text = r.text;
          toast(tr.note, 4200);
        }
      };
    });

    // ① 解构
    const an = host.querySelector("#plAnalyze");
    if (an) {
      const run = () => {
        const input = host.querySelector("#plIn");
        const v = (input.value || "").trim();
        if (!v) { toast("先写一句英文"); return; }
        const res = window.PatternEngine.analyze(v);
        if (!res) { toast("这句暂时解析不了"); return; }
        state.deconstruct.text = v;
        state.deconstruct.result = res;
        state.stats.deconstruct++;
        if (res.clauses.length > 1) state.stats.streak++;
        save();
        if (window.Sound) Sound.sfx("pop");
        render();
      };
      an.onclick = run;
      const input = host.querySelector("#plIn");
      if (input) input.onkeydown = e => { if (e.key === "Enter") run(); };
    }

    // ② 替换
    const sc = host.querySelector("#plSwapCheck");
    if (sc) {
      const run = () => {
        const input = host.querySelector("#plSwapIn");
        const v = (input.value || "").trim();
        if (!v) { toast("先写下替换后的句子"); return; }
        const t = tasks()[state.swap.idx % tasks().length];
        const res = window.PatternEngine.score(v, { patternId: t.to, must: [], accept: t.accept });
        state.swap.input = v;
        state.swap.result = res;
        state.stats.swap++;
        state.stats.bestScore = Math.max(state.stats.bestScore, res.score);
        if (res.ok) {
          state.swap.done.add(t.id);
          if (window.Sound) Sound.sfx("success");
        } else if (window.Sound) Sound.sfx("fail");
        save();
        if (onProgress) onProgress({ kind: "swap", score: res.score, ok: res.ok });
        render();
      };
      sc.onclick = run;
      const input = host.querySelector("#plSwapIn");
      if (input) input.onkeydown = e => { if (e.key === "Enter") run(); };
    }
    const sp = host.querySelector("#plSwapPrev");
    if (sp) sp.onclick = () => {
      state.swap.idx = (state.swap.idx - 1 + tasks().length) % tasks().length;
      state.swap.input = ""; state.swap.result = null;
      render();
    };
    const sn = host.querySelector("#plSwapNext");
    if (sn) sn.onclick = () => {
      state.swap.idx = (state.swap.idx + 1) % tasks().length;
      state.swap.input = ""; state.swap.result = null;
      render();
    };
    const sk = host.querySelector("#plSwapSkip");
    if (sk) sk.onclick = () => {
      const t = tasks()[state.swap.idx % tasks().length];
      speak(t.answer, 0.85);
      toast("参考答案：" + t.answer, 4600);
    };

    // ③ 造句
    const bc = host.querySelector("#plBuildCheck");
    if (bc) {
      const run = () => {
        const input = host.querySelector("#plBuildIn");
        const v = (input.value || "").trim();
        if (!v) { toast("先造一句出来"); return; }
        const b = builds()[state.build.idx % builds().length];
        const res = window.PatternEngine.score(v, { patternId: b.pattern, must: b.must });
        state.build.input = v;
        state.build.result = res;
        state.stats.build++;
        state.stats.bestScore = Math.max(state.stats.bestScore, res.score);
        if (res.ok) {
          state.build.done.add(b.id);
          if (window.Sound) Sound.sfx("success");
        } else if (window.Sound) Sound.sfx("fail");
        save();
        if (onProgress) onProgress({ kind: "build", score: res.score, ok: res.ok });
        render();
      };
      bc.onclick = run;
      const input = host.querySelector("#plBuildIn");
      if (input) input.onkeydown = e => { if (e.key === "Enter") run(); };
    }
    const bp = host.querySelector("#plBuildPrev");
    if (bp) bp.onclick = () => {
      state.build.idx = (state.build.idx - 1 + builds().length) % builds().length;
      state.build.input = ""; state.build.result = null;
      render();
    };
    const bn = host.querySelector("#plBuildNext");
    if (bn) bn.onclick = () => {
      state.build.idx = (state.build.idx + 1) % builds().length;
      state.build.input = ""; state.build.result = null;
      render();
    };
    const bk = host.querySelector("#plBuildSkip");
    if (bk) bk.onclick = () => {
      const b = builds()[state.build.idx % builds().length];
      speak(b.example, 0.85);
      toast("参考例句：" + b.example, 4600);
    };

    const rs = host.querySelector("#plReset");
    if (rs) rs.onclick = () => {
      state.stats = { deconstruct: 0, swap: 0, build: 0, bestScore: 0, streak: 0 };
      state.swap.done = new Set();
      state.build.done = new Set();
      save();
      toast("句型工坊进度已清空");
      render();
    };
  }

  /* ================= 开关 ================= */
  function openLab() {
    if (!host) {
      host = document.createElement("div");
      host.id = "patternLab";
      host.className = "pl-overlay";
      document.body.appendChild(host);
      host.addEventListener("click", e => { if (e.target === host) closeLab(); });
    }
    host.classList.add("show");
    if (window.Sound) Sound.sfx("open");
    render();
  }
  function closeLab() {
    if (host) host.classList.remove("show");
  }
  function isOpen() { return !!(host && host.classList.contains("show")); }

  /** 带着一句话直接进「解构」，用于对话教练里的「拆这句」 */
  function openWith(text) {
    const v = String(text || "").trim();
    if (v) {
      state.tab = "deconstruct";
      state.deconstruct.text = v;
      state.deconstruct.result = window.PatternEngine.analyze(v);
    }
    openLab();
  }

  load();
  return {
    openLab, closeLab, openWith, isOpen, render,
    set onProgress(fn) { onProgress = fn; },
    get stats() { return { ...state.stats }; }
  };
})();

window.PatternLab = PatternLab;
