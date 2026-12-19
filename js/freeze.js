/* =====================================================================
 * EnglishVerse · 冻结控制器
 * 1) 离开页面（切标签页 / 最小化 / 切到别的应用）→ 自动冻结
 * 2) 主动冻结：HUD「⏸」按钮 或 P 快捷键
 *
 * 冻结 = 整个程序停摆：
 *   · WebGPU 渲染循环停止（GPU 不再出帧，画面定格在最后一帧）
 *   · 程序化环境音与配乐停止（AudioContext 保持，解除后原地续播）
 *   · 语音合成 / 语音识别 / 麦克风采集全部中止
 *   · 对话推进计时器、跟读超时计时器停表（解冻后按剩余时间续跑）
 *   · 玩家输入清空、指针锁定释放（解冻后人物不会「自己走」）
 * 进度不会因为冻结而丢失：解冻后从当前状态继续。
 * ===================================================================== */

const Freeze = (() => {

  let frozen = false;
  let reason = null;          // "manual" | "hidden" | "blur"
  const hooks = { freeze: [], unfreeze: [] };

  /* ---------------- 事件钩子 ---------------- */
  function on(evt, fn) {
    if (!hooks[evt] || typeof fn !== "function") return;
    hooks[evt].push(fn);
    // 注册时若已处于冻结态，立即同步一次，避免初始化竞态（页面在加载时就被切走）
    if (evt === "freeze" && frozen) { try { fn(reason); } catch (e) { console.warn(e); } }
  }
  function emit(evt, arg) {
    for (const fn of hooks[evt]) { try { fn(arg); } catch (e) { console.warn(e); } }
  }

  /* ---------------- 遮罩 UI ---------------- */
  let veil = null, veilTitle = null, veilHint = null, btn = null;

  function buildVeil() {
    if (veil) return;
    veil = document.createElement("div");
    veil.id = "freezeVeil";
    veil.className = "hidden";
    veil.innerHTML = `
      <div class="fv-card">
        <div class="fv-icon">⏸</div>
        <b id="fvTitle">程序已冻结</b>
        <span id="fvHint">点击任意处或按 P 键继续</span>
      </div>`;
    document.body.appendChild(veil);
    veilTitle = veil.querySelector("#fvTitle");
    veilHint = veil.querySelector("#fvHint");
    veil.addEventListener("click", () => { if (reason === "manual") unfreeze(); });
  }

  function syncUI() {
    buildVeil();
    btn = btn || document.getElementById("btnFreeze");
    if (btn) {
      btn.classList.toggle("on", frozen);
      btn.textContent = frozen ? "▶" : "⏸";
      btn.title = frozen ? "继续运行（P 键）" : "冻结程序（切走页面自动冻结 · P 键）";
    }
    if (!veil) return;
    // 只有「手动冻结」才挡幕布；切走页面时人不在看屏幕，回来即自动恢复
    if (frozen && reason === "manual") {
      if (veilTitle) veilTitle.textContent = "程序已冻结";
      if (veilHint) veilHint.textContent = "点击任意处或按 P 键继续";
      veil.classList.remove("hidden");
      veil.classList.add("show");
    } else {
      veil.classList.remove("show");
      veil.classList.add("hidden");
    }
  }

  /* ---------------- 冻结 / 解冻 ---------------- */
  function freeze(r = "manual") {
    if (frozen) return false;
    frozen = true;
    reason = r;
    emit("freeze", reason);
    syncUI();
    return true;
  }

  function unfreeze() {
    if (!frozen) return false;
    const was = reason;
    frozen = false;
    reason = null;
    emit("unfreeze", was);
    syncUI();
    return true;
  }

  function toggle(r = "manual") { return frozen ? unfreeze() : freeze(r); }

  /* ---------------- 页面离开 / 返回 ---------------- */
  function onVisibility() {
    if (document.hidden) {
      // 切走页面：自动冻结（已手动冻结时保持手动状态，不覆盖）
      if (!frozen) freeze("hidden");
    } else if (frozen && reason === "hidden") {
      unfreeze();
    }
  }

  /* 窗口失焦（切到别的应用但窗口未最小化时，Chrome 不一定触发 visibilitychange）：
     只有在没有输入框 / 下拉框获得焦点时才冻结，避免开设置下拉框时被误冻。
     失焦有 400ms 宽限期——麦克风权限弹窗等瞬时失焦会自动撤销冻结。 */
  let blurTimer = null;
  function onBlur() {
    if (frozen) return;
    const a = document.activeElement;
    if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
    if (document.hidden) return;
    if (blurTimer) clearTimeout(blurTimer);
    blurTimer = setTimeout(() => {
      blurTimer = null;
      if (frozen || document.hidden) return;
      const el2 = document.activeElement;
      if (el2 && (el2.tagName === "INPUT" || el2.tagName === "TEXTAREA" || el2.tagName === "SELECT" || el2.isContentEditable)) return;
      freeze("blur");
    }, 400);
  }
  function onFocus() {
    if (blurTimer) { clearTimeout(blurTimer); blurTimer = null; }
    if (frozen && reason === "blur") unfreeze();
  }

  function init() {
    buildVeil();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    // 页面在加载过程中就被切走：直接进入冻结态（走正规 freeze 路径，
    // 这样 game.js 后续注册钩子时会立即补一次 onFreeze）
    if (document.hidden) freeze("hidden");
    else syncUI();
  }

  document.addEventListener("DOMContentLoaded", init);

  return {
    on,
    freeze,
    unfreeze,
    toggle,
    init,
    get frozen() { return frozen; },
    get reason() { return reason; }
  };
})();

window.Freeze = Freeze;
