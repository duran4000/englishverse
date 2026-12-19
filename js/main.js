/* =====================================================================
 * EnglishVerse · 启动
 * ===================================================================== */

document.addEventListener("DOMContentLoaded", () => {
  Game.init();

  // 首次进入提示麦克风用法，避免用户按住不说话就懵
  if (Speech.listenSupported) {
    setTimeout(() => {
      const state = document.getElementById("coachState");
      if (state && state.textContent.includes("准备说话")) {
        state.textContent = "点发光的传送门进入任意场景，走到角色面前按 E 交谈。按住麦克风说英语。";
      }
    }, 400);
  }
});
