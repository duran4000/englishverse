/* =====================================================================
 * EnglishVerse · 世界（WebGPU）对外 API
 * 大厅 ↔ 场景切换、玩家走位、NPC 对话舞台、任务道具、交互点检测
 * ===================================================================== */

import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createEngine } from "./engine.js";
import * as M from "./materials.js";
import { makeAvatar } from "./avatar.js";
import { createPlayer } from "./player.js";
import { buildHub, HUB_ENV } from "./hub.js";
import * as K from "./kit.js";
import { builderFor } from "./scenes/index.js";
import { makeTargetMarker } from "./marker.js";

const World = (() => {
  let engine = null, hub = null, player = null, npc = null, controls = null;
  let npcList = [], activeNpcIndex = 0;
  let stageGroup = null, stageInfo = null, bubble = null;
  let targetMarker = null, targetIndex = -1;
  let mode = "hub";
  let pickCb = null, npcCb = null, nearCb = null, stepCb = null, actCb = null;
  let downAt = null, hoverGate = null, activeInteract = null;
  let stepTimer = 0;
  const propMap = new Map();
  const tmp = new THREE.Vector3();

  /* NPC 名牌（avatar.js 里 y=1.86）与对话气泡的高度：
     名牌与气泡互斥显示（见 showNamePlate），气泡略高于头顶即可。
     高度必须控制在第一人称近景的 FOV 内，否则气泡会跑到画面外。 */
  const NAMEPLATE_Y = 1.86;
  const BUBBLE_Y = 2.08;
  /* 对话中：3D 文字让位给 DOM 字幕层 */
  let bubbleText = "";
  let dialogueUi = false;

  /* ---------------- 初始化 ---------------- */
  async function init() {
    const canvas = document.getElementById("stage");
    engine = await createEngine(canvas);
    engine.applyEnv(HUB_ENV);

    const scenes = typeof SCENES !== "undefined" ? SCENES : [];
    hub = buildHub(scenes);
    engine.scene.add(hub.root);

    engine.camera.position.set(0, 15, 46);
    controls = new OrbitControls(engine.camera, canvas);
    controls.target.set(0, 3.0, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 14;
    controls.maxDistance = 62;
    controls.minPolarAngle = 0.32;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.3;
    controls.rotateSpeed = 0.6;
    controls.update();

    bindPointer(canvas);
    window.addEventListener("resize", () => engine.requestResize());
    window.addEventListener("keydown", e => {
      if (mode !== "scene") return;
      // 焦点在输入框（如复习单词拼写）时，字母 e 只是普通输入，不触发交互
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "e" || e.key === "E") {
        if (activeInteract && actCb) { e.preventDefault(); actCb(activeInteract); }
      }
    });
    engine.resize();

    engine.onUpdate(loop);
    engine.start();
    return engine;
  }

  /* ---------------- 指针 ---------------- */
  function bindPointer(canvas) {
    canvas.addEventListener("pointerdown", e => {
      downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    canvas.addEventListener("pointerup", e => {
      if (!downAt) return;
      const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
      const dur = performance.now() - downAt.t;
      downAt = null;
      if (moved > 10 || dur > 800) return;
      click(e);
    });
    canvas.addEventListener("pointermove", e => {
      if (mode !== "hub" || !hub) return;
      const g = gateAt(e);
      if (g === hoverGate) return;
      if (hoverGate) hoverGate.hover = 0;
      hoverGate = g;
      if (hoverGate) hoverGate.hover = 1;
      canvas.style.cursor = g ? "pointer" : "grab";
    });
    canvas.addEventListener("pointerleave", () => {
      if (hoverGate) hoverGate.hover = 0;
      hoverGate = null;
    });
  }

  function gateAt(e) {
    if (!hub) return null;
    const hit = engine.pick(e.clientX, e.clientY, hub.gates.map(g => g.hit), false);
    if (!hit) return null;
    return hub.gates.find(g => g.hit === hit.object) || null;
  }

  function click(e) {
    if (mode === "hub") {
      const g = gateAt(e);
      if (g && pickCb) pickCb(g.scene.id);
      return;
    }
    if (!npcList.length || !player) return;

    // 鼠标锁定后：用屏幕中心准星点选 NPC（CS:GO 式瞄准）
    if (player.locked) {
      const hit = engine.pick(window.innerWidth / 2, window.innerHeight / 2, npcList, true);
      if (hit) {
        const idx = npcIndexOf(hit.object);
        if (idx >= 0 && npcCb) npcCb(idx);
      }
      return;
    }

    // 未锁定：点中 NPC 直接交谈；点在空处则请求锁定鼠标（进入 CS:GO 式转向）
    const hit = engine.pick(e.clientX, e.clientY, npcList, true);
    if (hit) {
      const idx = npcIndexOf(hit.object);
      if (idx >= 0 && npcCb) npcCb(idx);
      return;
    }
    if (player.mode === "free" && player.lockSupported) player.requestLock();
  }

  function npcIndexOf(obj) {
    let o = obj;
    while (o) {
      if (o.userData && typeof o.userData.npcIndex === "number") return o.userData.npcIndex;
      o = o.parent;
    }
    return -1;
  }

  /* 室内场景没有显式 bounds 时，用房间尺寸兜一层行走边界（距墙 0.5m） */
  function roomBoundsOf(root) {
    let room = null;
    root.traverse(o => { if (!room && o.userData && o.userData.roomBounds) room = o.userData.roomBounds; });
    if (!room) return null;
    const hx = Math.max(0.5, room.w / 2 - 0.5);
    const hz = Math.max(0.5, room.d / 2 - 0.5);
    return (x, z) => ({
      x: Math.max(-hx, Math.min(hx, x)),
      z: Math.max(-hz, Math.min(hz, z))
    });
  }
  /* 室内天花板高度（第三人称大俯仰时给镜头做高度夹取；室外为 null） */
  function roomHeightOf(root) {
    let h = null;
    root.traverse(o => { if (h == null && o.userData && o.userData.roomBounds && o.userData.roomBounds.h) h = o.userData.roomBounds.h; });
    return h;
  }

  /* ---------------- 场景生命周期 ---------------- */
  function clearStage() {
    if (stageGroup) {
      engine.scene.remove(stageGroup);
      M.disposeTree(stageGroup);
      stageGroup = null;
    }
    propMap.clear();
    npc = null;
    npcList = [];
    activeNpcIndex = 0;
    bubble = null;
    targetMarker = null;
    targetIndex = -1;
    stageInfo = null;
    activeInteract = null;
  }

  async function enterScene(sceneData) {
    if (!engine) return;
    clearStage();
    hub.root.visible = false;

    stageGroup = new THREE.Group();
    engine.scene.add(stageGroup);

    const built = builderFor(sceneData.theme)({ parent: stageGroup, sceneData, diff: sceneData.diff || 1 });
    stageInfo = built;
    controls.enabled = false;

    engine.applyEnv(built.env || {});

    // 静态碰撞代理必须在 mergeStatic 之前提取（合并会把网格从父节点摘走）
    const colliders = K.buildColliders(stageGroup);
    stageInfo.colliders = colliders;

    // 静态网格按材质合并，减少 draw call 与 WebGPU 管线切换
    stageInfo.merged = K.mergeStatic(stageGroup);

    // 统一阴影标记（合并后的网格 + 未合并的动态网格）；地板/墙体/天花板不投影
    stageGroup.traverse(o => {
      if (o.isMesh) {
        o.receiveShadow = true;
        if (!o.material || !o.material.transparent) {
          if (o.userData.noCastShadow) o.castShadow = false;
          else if (!o.userData.__mergedStatic) o.castShadow = true;
        }
      }
    });

    // NPC（支持多角色：第 1 个用 built.npc，其余用 built.npcs[i]；
    // 未显式给出位置时，在主角位旁左右交替错位，避免全部挤在一条线上）
    const npcDatas = sceneData.npcs || [];
    const obs = (built.obstacles || []).slice();
    const npc0 = built.npc || { x: 0, z: -2, ry: 0 };
    npcDatas.forEach((npcData, i) => {
      const av = makeAvatar(npcData);
      let pos;
      if (i === 0) pos = npc0;
      else if (built.npcs && built.npcs[i]) pos = built.npcs[i];
      else {
        const side = (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2);
        pos = { x: npc0.x + side * 1.25, z: npc0.z + (i === 1 ? 0.35 : 0), ry: npc0.ry ?? 0 };
      }
      av.position.set(pos.x, 0, pos.z);
      av.rotation.y = pos.ry ?? 0;
      av.userData.npcIndex = i;
      av.userData.baseRy = pos.ry ?? 0;
      av.userData.npcName = npcData.name || "";
      av.userData.npcRole = npcData.role || "";
      stageGroup.add(av);
      npcList.push(av);
      obs.push({ x: pos.x, z: pos.z, r: 0.55 });
    });
    npc = npcList[0] || null;
    activeNpcIndex = 0;

    // 任务目标标记（世界空间菱形）
    targetMarker = makeTargetMarker(0xffd45a);
    stageGroup.add(targetMarker.root);
    targetIndex = -1;

    // 对话气泡（挂在当前对话角色头顶）
    // 气泡高度 BUBBLE_Y 必须明显高于名牌 NAMEPLATE_Y(1.86)：
    // 两者只差 0.16m 时，深色面板会叠在一起、文字互相压印出重影。
    bubble = M.makeText("", { worldHeight: 0.28, fontSize: 46, maxChars: 30, bg: "rgba(4,10,22,0.85)" });
    bubble.position.set(0, BUBBLE_Y, 0);
    bubble.visible = false;
    if (npc) npc.add(bubble);
    else stageGroup.add(bubble);

    // 交互点：把每个 NPC 也注册成可交互目标（builder 已显式指定 npc 的则沿用）
    const interacts = (built.interact || []).slice();
    npcDatas.forEach((npcData, i) => {
      if (interacts.some(it => it.npc === i)) return;
      const av = npcList[i];
      interacts.push({
        x: av.position.x, z: av.position.z, r: 1.7,
        label: `与 ${npcData.name} 交谈 · Talk`, act: "talk", npc: i
      });
    });
    stageInfo.interact = interacts;

    // 玩家
    if (!player) player = createPlayer(engine, engine.scene);
    player.reset(built.spawn);
    player.enable();
    player.setObstacles(obs);
    player.setBoxes(colliders);
    player.setBounds(built.bounds || roomBoundsOf(stageGroup));
    player.setCeiling(roomHeightOf(stageGroup));
    player.cam.dist = built.cam.dist ?? 3.0;
    player.setYaw(built.cam.yaw ?? 0, built.cam.pitch ?? 0.14);
    if (npc) player.face(npc);

    // 任务道具
    propMap.clear();
    for (const p of built.props || []) {
      const mesh = p.build();
      mesh.position.set(p.at.x, p.at.y ?? 0, p.at.z);
      mesh.visible = false;
      mesh.userData.propStep = p.step;
      mesh.userData.propName = p.name;
      stageGroup.add(mesh);
      propMap.set(p.name, mesh);
    }

    mode = "scene";
    syncLockUi();
  }

  function leaveScene() {
    if (!engine) return;
    if (player) player.disable();
    clearStage();
    engine.applyEnv(HUB_ENV);
    hub.root.visible = true;
    mode = "hub";
    controls.enabled = true;
    controls.autoRotate = true;
    engine.camera.position.set(0, 15, 46);
    controls.target.set(0, 3.0, 0);
    controls.update();
    if (nearCb) nearCb(null);
    syncLockUi();
  }

  /* ---------------- 冻结（切走页面 / 主动冻结） ---------------- */
  /* 冻结 = 渲染循环整体停摆：GPU 不再出帧，画面定格在最后一帧。
     同时清掉玩家按键并释放指针锁定，解冻后人物不会「自己走」。 */
  function setFrozen(v) {
    if (!engine) return;
    engine.setPaused(!!v);
    if (player) player.setFrozen(!!v);
  }

  /* ---------------- 鼠标锁定 UI（准星 + 点击提示） ---------------- */
  const lockUi = { free: false, locked: false };
  let lockHintEl = null, crosshairEl = null;

  function syncLockUi() {
    const free = mode === "scene" && !!player && player.mode === "free";
    const locked = free && !!player.locked;
    if (lockUi.free === free && lockUi.locked === locked) return;
    lockUi.free = free; lockUi.locked = locked;
    lockHintEl = lockHintEl || document.getElementById("lockHint");
    crosshairEl = crosshairEl || document.getElementById("crosshair");
    if (lockHintEl) {
      if (free && !locked && player) {
        lockHintEl.textContent = (player.lockSupported
          ? "点击画面锁定鼠标 · 移动鼠标转动视角 · Esc 释放"
          : "按住鼠标拖动转动视角 · WASD 移动") + " · Shift 走 · 空格跳 · C 蹲 · F 飞 · T 瞬移";
      }
      lockHintEl.classList.toggle("hidden", !(free && !locked));
    }
    if (crosshairEl) crosshairEl.classList.toggle("show", locked);
  }

  /* ---------------- 任务 / 道具 ---------------- */
  function advanceStep(step) {
    progressProps(step);
    if (stepCb && stageInfo) stepCb(step, stageInfo);
  }

  function progressProps(step) {
    for (const [, mesh] of propMap) {
      const on = mesh.userData.propStep <= step;
      mesh.visible = on;
      mesh.userData.pop = on && !mesh.userData.wasOn ? 1 : 0;
      mesh.userData.wasOn = on;
    }
  }

  /* ---------------- 对话舞台 ---------------- */
  /** 任务目标：把菱形标记挂到第 i 个 NPC 头顶；-1/null 隐藏 */
  function setTarget(i) {
    const idx = (typeof i === "number" && npcList[i]) ? i : -1;
    targetIndex = idx;
    if (!targetMarker) return;
    if (idx < 0) { targetMarker.hide(); return; }
    const av = npcList[idx];
    targetMarker.root.position.set(av.position.x, 0, av.position.z);
    targetMarker.show(2.35 + (av.userData.state ? 0 : 0));
  }

  /** 口型脉冲（0~1，语音词边界驱动） */
  function viseme(v) {
    if (npc && npc.userData.viseme) npc.userData.viseme(v);
  }

  function setActiveNpc(i) {
    if (!npcList.length) return;
    const idx = Math.max(0, Math.min(npcList.length - 1, typeof i === "number" ? i : 0));
    if (npc && npc !== npcList[idx]) {
      npc.userData.state.talking = false;
      npc.userData.state.listening = false;
    }
    const next = npcList[idx];
    // 切换对话对象：恢复旧对象的名牌，隐藏新对象的名牌（气泡会接管）
    if (npc && npc !== next && npc.userData && npc.userData.nameTag) {
      npc.userData.nameTag.visible = true;
    }
    if (bubble && bubble.parent !== next) {
      if (bubble.parent) bubble.parent.remove(bubble);
      next.add(bubble);
      bubble.position.set(0, BUBBLE_Y, 0);
      bubble.visible = false;
    }
    npc = next;
    activeNpcIndex = idx;
  }

  function setTalking(v) {
    if (npc) { npc.userData.state.talking = !!v; npc.userData.state.listening = false; }
    if (player && npc) { v ? player.lookAt(npc) : player.face(npc); }
  }
  function setListening(v) {
    if (npc) { npc.userData.state.listening = !!v; if (v) npc.userData.state.talking = false; }
  }
  function setSubtitle(text) {
    if (!bubble) return;
    bubbleText = text || "";
    if (bubbleText) bubble.userData.setText(bubbleText);
    applyTextVisibility();
  }

  /* 对话时 3D 文字全部让位给 DOM 字幕层（#talkLayer 的聊天栏已经显示同一句台词）。
     两份字幕同时存在既是重复信息，也会在第一人称近景里挤出画面、互相叠印成重影。 */
  function setDialogueUi(on) {
    dialogueUi = !!on;
    applyTextVisibility();
  }

  function applyTextVisibility() {
    if (!bubble) return;
    const tag = npc && npc.userData ? npc.userData.nameTag : null;
    if (dialogueUi) {
      bubble.visible = false;
      if (tag) tag.visible = false;
    } else {
      if (tag) tag.visible = true;
      bubble.visible = !!bubbleText;
    }
  }
  function pulse() {
    if (npc) npc.userData.state.talking = true;
  }
  function setEmotion(e) { if (npc) npc.userData.setEmotion(e); }

  function focusDialogue(on) {
    if (!npc || !player) return;
    on ? player.lookAt(npc) : player.face(npc);
    setDialogueUi(!!on);
  }

  /* ---------------- 主循环 ---------------- */
  const _pv = new THREE.Vector3(), _pd = new THREE.Vector3();
  /** 世界坐标 → 屏幕 NDC 投影（供 HUD 目标指引使用） */
  function project(x, y, z) {
    if (!engine) return null;
    const cam = engine.camera;
    _pv.set(x, y, z);
    const dist = cam.position.distanceTo(_pv);
    _pv.project(cam);
    return { x: _pv.x, y: _pv.y, z: _pv.z, dist };
  }
  /** 相机朝向的方位角（弧度，atan2(x, z)） */
  function cameraBearing() {
    if (!engine) return 0;
    engine.camera.getWorldDirection(_pd);
    return Math.atan2(_pd.x, _pd.z);
  }

  function loop(dt, t) {
    syncLockUi();
    if (mode === "hub" && hub) {
      hub.update(dt, t);
      hub.root.position.y = Math.sin(t * 0.5) * 0.03;
      if (controls) controls.update();
    } else if (mode === "scene") {
      if (stageInfo && stageInfo.update) stageInfo.update(dt, t);
      for (const av of npcList) av.userData.update(dt, t);
      if (player) player.update(dt, t);
      if (targetMarker && targetMarker.root.visible) {
        targetMarker.update(dt, t);
        if (targetIndex >= 0 && npcList[targetIndex]) {
          const av = npcList[targetIndex];
          targetMarker.root.position.x = av.position.x;
          targetMarker.root.position.z = av.position.z;
        }
      }
      // 脚步声
      if (player && player.moving) {
        stepTimer -= dt;
        if (stepTimer <= 0) {
          stepTimer = 0.44;
          if (window.Sound) Sound.sfx("step");
        }
      } else {
        stepTimer = 0;
      }
      if (bubble && bubble.visible && npc) {
        bubble.position.y = BUBBLE_Y + Math.sin(t * 1.6) * 0.03;
      }
      // 道具出现动画
      for (const [, mesh] of propMap) {
        if (mesh.userData.pop > 0) {
          mesh.userData.pop = Math.max(0, mesh.userData.pop - dt * 2);
          const k = 1 - mesh.userData.pop;
          mesh.scale.setScalar(0.4 + k * 0.6);
        } else if (mesh.scale.x !== 1) {
          mesh.scale.setScalar(1);
        }
      }
      // 交互点检测
      if (stageInfo && player) {
        const near = nearestInteract();
        if (near !== activeInteract) {
          activeInteract = near;
          if (nearCb) nearCb(near);
        }
      }
    }
  }

  function nearestInteract() {
    const p = player.position;
    let best = null, bestD = Infinity;
    for (const it of stageInfo.interact || []) {
      const d = Math.hypot(p.x - it.x, p.z - it.z);
      if (d < it.r && d < bestD) { best = it; bestD = d; }
    }
    if (best) {
      tmp.set(best.x, 0, best.z);
      return best;
    }
    return null;
  }

  /* ---------------- 瞬移（目标清单 + 落到目标面前） ---------------- */
  /** 当前场景可瞬移的目标：NPC / 交互点 / 场景入口 */
  function teleportTargets() {
    if (mode !== "scene" || !stageInfo) return [];
    const list = [];
    npcList.forEach((av, i) => {
      list.push({
        type: "npc", label: av.userData.npcName || `角色 ${i + 1}`,
        role: av.userData.npcRole || "对话",
        x: av.position.x, z: av.position.z,
        ry: av.userData.baseRy ?? av.rotation.y
      });
    });
    for (const it of stageInfo.interact || []) {
      if (it.act === "talk") continue;    // NPC 已单独列出
      list.push({ type: "spot", label: it.label || "交互点", role: "", x: it.x, z: it.z });
    }
    if (stageInfo.spawn) list.push({ type: "spawn", label: "场景入口", role: "", x: stageInfo.spawn.x, z: stageInfo.spawn.z });
    return list;
  }

  /** 瞬移到目标前面：NPC 站到其正前方 1.4m 并面向它；交互点站到 1.3m 外并面向它 */
  function teleportTo(t) {
    if (mode !== "scene" || !player || !t) return false;
    let x, z, yaw;
    if (t.type === "npc") {
      const ry = t.ry || 0;
      x = t.x + Math.sin(ry) * 1.4;
      z = t.z + Math.cos(ry) * 1.4;
      yaw = Math.atan2(-(t.x - x), -(t.z - z));
    } else if (t.type === "spawn") {
      const sp = stageInfo && stageInfo.spawn;
      if (!sp) return false;
      x = sp.x; z = sp.z;
      yaw = (stageInfo.cam && typeof stageInfo.cam.yaw === "number") ? stageInfo.cam.yaw : 0;
    } else {
      const p = player.position;
      let dx = p.x - t.x, dz = p.z - t.z;
      let d = Math.hypot(dx, dz);
      if (d < 0.35) { dx = 0; dz = 1; d = 1; }
      x = t.x + (dx / d) * 1.3;
      z = t.z + (dz / d) * 1.3;
      yaw = Math.atan2(-(t.x - x), -(t.z - z));
    }
    return player.warpTo(x, z, yaw, { dur: 0.55, arc: 0.42 });
  }

  /* ---------------- 对外 ---------------- */
  return {
    init,
    enterScene,
    leaveScene,
    showHub: leaveScene,
    setFrozen,
    teleportTargets,
    teleportTo,
    advanceStep,
    setActiveNpc,
    setTarget,
    viseme,
    project,
    cameraBearing,
    setTalking,
    setListening,
    setSubtitle,
    setDialogueUi,
    setEmotion,
    pulse,
    focusDialogue,
    onPickScene(fn) { pickCb = fn; },
    onNpcTap(fn) { npcCb = fn; },
    onNear(fn) { nearCb = fn; },
    onAct(fn) { actCb = fn; },
    onStep(fn) { stepCb = fn; },
    get mode() { return mode; },
    get engine() { return engine; },
    get player() { return player; },
    get npc() { return npc; },
    get npcIndex() { return activeNpcIndex; },
    get npcs() { return npcList; },
    get stage() { return stageInfo; }
  };
})();

window.World = World;
export default World;
