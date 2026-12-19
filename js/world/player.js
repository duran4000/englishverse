/* =====================================================================
 * EnglishVerse · 玩家（过肩第三人称 / 第一人称 + 走位 + 视角控制）
 * WASD/方向键移动；点击画面锁定鼠标后移动鼠标转视角（CS:GO 式），
 * 未锁定时可拖拽转视角，滚轮推拉镜头，靠近道具自动检测
 *
 * 操作约定：
 *   W / S —— 沿视线前进 / 倒退（倒退不转身，人物朝向不变）
 *   A / D —— 向左 / 向右平移（strafe），不改变朝向
 *   鼠标 —— 转视角，同时带动人物朝向
 * ===================================================================== */

import * as THREE from "three/webgpu";
import { damp, clamp } from "./materials.js";
import { makeAvatar } from "./avatar.js";

export function createPlayer(engine, scene) {
  const { camera } = engine;
  const avatar = makeAvatar({
    name: "", role: "", face: "🧑",
    palette: { skin: 0xf0c0a0, hair: 0x2a2622, shirt: 0xf0f2f6, pants: 0x2f3a50, accent: 0x3d7bff }
  });
  avatar.children.filter(c => c.userData && c.userData.setText).forEach(c => c.removeFromParent());
  scene.add(avatar);

  const FOV_THIRD = 55, FOV_FIRST = 72;
  const cam = { yaw: 0, pitch: 0.16, dist: 3.1, height: 1.95, lag: 12, view: "third", fov: FOV_THIRD };

  let active = false;
  let mode = "free";          // free | focus
  let focusTarget = null;
  let frozen = false;         // 冻结中：忽略输入，防止解冻后人物自己走
  const focusCam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };

  const keys = new Set();
  let dragging = false, moved = 0;
  const last = { x: 0, y: 0 };
  let locked = false;
  let onLockCb = null;
  // 指针锁定转向灵敏度（rad / px）：水平与俯仰统一，手感一致；
  // 0.0032 时约 490px 即可转 90°，一次正常滑动能到正上/正下
  const LOOK_SENS = 0.0032;
  const PITCH_SENS = 0.0032;
  const DRAG_YAW_SENS = 0.0042;   // 未锁定拖拽时的水平灵敏度
  const DRAG_PITCH_SENS = 0.0046; // 未锁定拖拽时的俯仰灵敏度（同样放大，一次拖拽即可到顶/底）
  let sensMul = 1.0;          // 用户灵敏度倍率（设置面板可调）
  let skipLockMove = false;   // 锁定指针后的第一帧偶发大跳变，只跳过这一帧
  const velocity = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const camTargetPos = new THREE.Vector3();
  const camLookAt = new THREE.Vector3();
  const camEuler = new THREE.Euler();
  let bounds = null;          // (x, z) => {x, z} | null
  let obstacles = null;       // [{x,z,r}] 圆形障碍
  let boxes = null;           // [{x,z,hw,hd,ry}] 旋转盒体碰撞代理（墙体 / 家具）
  let ceilingH = null;        // 室内天花板高度（第三人称大俯仰时把相机夹在屋顶以下）
  const RADIUS = 0.30;        // 玩家碰撞半径
  /* 移动参数：默认「跑」（SPEED_RUN），按住 Shift 切「走」（SPEED_WALK）；
     蹲下更慢；飞行模式无碰撞，可在整个空间自由飞。 */
  const SPEED_RUN = 5.8;
  const SPEED_WALK = 3.2;
  const SPEED_CROUCH = 1.75;
  const SPEED_FLY = 7.5;
  const SPEED_FLY_SLOW = 3.4;
  const ACCEL = 16;
  const ACCEL_FLY = 9;
  const EYE_H = 1.62;           // 第一人称眼高
  const JUMP_V = 5.2;           // 起跳初速（约 0.85m 高）
  const GRAVITY = 16;
  const FLY_Y_MAX = 120;

  /* 运动状态：飞行 / 蹲下 / 跳跃竖直速度 / 瞬移过渡 */
  let fly = false;
  let crouch = false;
  let crouchK = 0;              // 蹲下平滑量 0..1
  let vy = 0;                   // 竖直速度（跳跃 / 下落）
  let grounded = true;
  let warp = null;              // 瞬移过渡 { t, dur, from, to, yaw0, faceYaw, arc, fov0 }

  /* ---------------- 输入 ---------------- */
  function onKey(down) {
    return e => {
      if (!active || frozen) return;
      // 在输入框里打字（复习单词 / 键盘输入）时不控制角色走动
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "shift", "control", " ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        if (down) keys.add(k); else keys.delete(k);
        if (k.startsWith("arrow")) e.preventDefault();
      }
    };
  }
  const kd = onKey(true), ku = onKey(false);
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);

  function onPointerDown(e) {
    if (!active || frozen || e.button !== 0 || locked) return;
    dragging = true; moved = 0;
    last.x = e.clientX; last.y = e.clientY;
    engine.renderer.domElement.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e) {
    if (!active || frozen) return;
    if (locked) {
      if (mode === "focus") return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      // 只跳过刚进入锁定后的第一帧（浏览器偶发超大跳变）。
      // 原先「任意一帧 >300px 就整帧丢弃」会把快速甩鼠标的那几帧吃掉，手感就像画面跟不上手；
      // 现在改为钳制单帧上限，正常快速滑动仍然生效。
      if (skipLockMove) { skipLockMove = false; return; }
      const mx = Math.max(-240, Math.min(240, dx));
      const my = Math.max(-240, Math.min(240, dy));
      cam.yaw -= mx * LOOK_SENS * sensMul;
      cam.pitch = clamp(cam.pitch + my * PITCH_SENS * sensMul, pitchMin(), pitchMax());
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    moved += Math.abs(dx) + Math.abs(dy);
    last.x = e.clientX; last.y = e.clientY;
    cam.yaw -= dx * DRAG_YAW_SENS;
    cam.pitch = clamp(cam.pitch + dy * DRAG_PITCH_SENS, pitchMin(), pitchMax());
  }
  /* 俯仰范围：两种视角都允许看到正上方 / 正下方（±90°）。
     第一人称用 YXZ 四元数写入姿态，不走 lookAt，±90° 不翻转；
     第三人称在 placeCamera 里把相机高度夹在 [0.28, 天花板-0.25] 之间，不会穿出屋顶/地板。 */
  const PITCH_LIMIT_FIRST = Math.PI / 2;
  const PITCH_LIMIT_THIRD = Math.PI / 2 - 0.02;
  function pitchMin() { return cam.view === "first" ? -PITCH_LIMIT_FIRST : -PITCH_LIMIT_THIRD; }
  function pitchMax() { return cam.view === "first" ? PITCH_LIMIT_FIRST : PITCH_LIMIT_THIRD; }

  function onPointerUp(e) {
    if (!dragging) return;
    dragging = false;
    try { engine.renderer.domElement.releasePointerCapture?.(e.pointerId); } catch (err) { /* ignore */ }
  }
  function onWheel(e) {
    if (!active || frozen) return;
    if (cam.view === "first") {
      // 第一人称用滚轮调视野（狙击镜式的推近感）
      cam.fov = clamp(cam.fov + e.deltaY * 0.02, 55, 95);
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
      return;
    }
    cam.dist = clamp(cam.dist + e.deltaY * 0.0022, 1.6, 6.5);
  }
  const el = engine.renderer.domElement;
  el.addEventListener("pointerdown", onPointerDown);
  el.addEventListener("pointermove", onPointerMove);
  el.addEventListener("pointerup", onPointerUp);
  el.addEventListener("pointercancel", onPointerUp);
  el.addEventListener("wheel", onWheel, { passive: true });

  /* ---------------- 鼠标锁定（CS:GO 式转向） ---------------- */
  function onLockChange() {
    locked = document.pointerLockElement === el;
    if (!locked) dragging = false;
    if (locked) skipLockMove = true;
    if (onLockCb) onLockCb(locked);
  }
  document.addEventListener("pointerlockchange", onLockChange);

  function requestLock() {
    if (locked || !active || mode !== "free") return false;
    if (typeof el.requestPointerLock !== "function") return false;
    const plain = () => { try { const q = el.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (e) { /* ignore */ } };
    try {
      // 优先请求「原始输入」(unadjustedMovement: true)：绕开系统鼠标加速/平滑，转向更跟手；
      // 浏览器不支持时会 reject，再退回普通锁定
      const p = el.requestPointerLock({ unadjustedMovement: true });
      if (p && typeof p.catch === "function") p.catch(() => plain());
      return true;
    } catch (err) {
      plain();
      return true;
    }
  }
  function exitLock() {
    if (document.pointerLockElement === el) document.exitPointerLock?.();
  }

  function disposeInput() {
    window.removeEventListener("keydown", kd);
    window.removeEventListener("keyup", ku);
    el.removeEventListener("pointerdown", onPointerDown);
    el.removeEventListener("pointermove", onPointerMove);
    el.removeEventListener("pointerup", onPointerUp);
    el.removeEventListener("pointercancel", onPointerUp);
    el.removeEventListener("wheel", onWheel);
    document.removeEventListener("pointerlockchange", onLockChange);
  }

  /* ---------------- 更新 ---------------- */
  function update(dt, t) {
    if (frozen) { placeCamera(dt); return; }
    avatar.userData.update(dt, t);

    if (!active) { placeCamera(dt); return; }

    // 瞬移过渡：按弧线插值位置 + 朝向过渡 + 轻微 FOV 冲击
    if (warp) { updateWarp(dt); placeCamera(dt); return; }

    // 蹲下平滑（飞行中自动站立）
    const crouchT = (crouch && !fly) ? 1 : 0;
    crouchK += (crouchT - crouchK) * Math.min(1, dt * 12);
    avatar.userData.state.crouch = crouchK;
    avatar.userData.state.flying = fly;

    // 前后沿视线方向：后退是「倒着走」，人物朝向保持不变
    let fz = 0;
    if (keys.has("w") || keys.has("arrowup")) fz += 1;
    if (keys.has("s") || keys.has("arrowdown")) fz -= 1;
    // 左右 = 平移（strafe），不改变视线/人物朝向
    let fx = 0;
    if (keys.has("d") || keys.has("arrowright")) fx += 1;
    if (keys.has("a") || keys.has("arrowleft")) fx -= 1;
    const slow = keys.has("shift");   // 按住 Shift：走（慢速）

    let spd = 0;
    if (fly) {
      /* ---------- 飞行模式：沿完整视线方向（含俯仰）自由飞，无碰撞 ---------- */
      let up = 0;
      if (keys.has(" ")) up += 1;          // 空格：上升
      if (keys.has("control")) up -= 1;     // Ctrl：下降
      const speed = slow ? SPEED_FLY_SLOW : SPEED_FLY;
      desired.set(0, 0, 0);
      if (fz || fx || up) {
        const sinY = Math.sin(cam.yaw), cosY = Math.cos(cam.yaw);
        const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
        // 视线前方 = (-sinY*cosP, -sinP, -cosY*cosP)；左右保持水平
        let vx = -sinY * cp * fz + cosY * fx;
        let vyv = -sp * fz + up;
        let vz = -cosY * cp * fz - sinY * fx;
        const len = Math.hypot(vx, vyv, vz) || 1;
        desired.set((vx / len) * speed, (vyv / len) * speed, (vz / len) * speed);
      }
      velocity.lerp(desired, 1 - Math.exp(-ACCEL_FLY * dt));
      avatar.position.x += velocity.x * dt;
      avatar.position.z += velocity.z * dt;
      avatar.position.y = clamp(avatar.position.y + velocity.y * dt, 0.05, FLY_Y_MAX);
      vy = 0; grounded = false;
      spd = velocity.length();
    } else {
      /* ---------- 地面：默认跑 / Shift 走 / 蹲下慢移 + 跳跃重力 ---------- */
      const speed = crouchK > 0.5 ? SPEED_CROUCH : (slow ? SPEED_WALK : SPEED_RUN);
      desired.set(0, 0, 0);
      if (fz || fx) {
        const sinY = Math.sin(cam.yaw), cosY = Math.cos(cam.yaw);
        // 前方 = (-sin yaw, -cos yaw)，右方 = (cos yaw, -sin yaw)
        let vx = -sinY * fz + cosY * fx;
        let vz = -cosY * fz - sinY * fx;
        const len = Math.hypot(vx, vz) || 1;   // 斜向走不加速
        desired.x = (vx / len) * speed;
        desired.z = (vz / len) * speed;
      }
      velocity.x += (desired.x - velocity.x) * (1 - Math.exp(-ACCEL * dt));
      velocity.z += (desired.z - velocity.z) * (1 - Math.exp(-ACCEL * dt));
      velocity.y = 0;

      // 跳跃 / 下落
      if (!grounded) {
        vy -= GRAVITY * dt;
        avatar.position.y += vy * dt;
        if (avatar.position.y <= 0) { avatar.position.y = 0; vy = 0; grounded = true; }
      } else {
        avatar.position.y = 0;
      }
      avatar.position.x += velocity.x * dt;
      avatar.position.z += velocity.z * dt;
      applyCollision();
      spd = Math.hypot(velocity.x, velocity.z);
    }

    const moving = spd > 0.35;
    if (moving && mode === "focus") mode = "free";
    avatar.userData.state.walking = moving;
    avatar.userData.state.speed = spd;
    avatar.userData.state.back = moving && !fly && fz < 0;   // 倒着走：步态反向

    // 人物朝向 = 视线方向（与移动方向无关），所以后退时不会转身
    const wantYaw = cam.yaw + Math.PI;
    let diff = (wantYaw - avatar.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    avatar.rotation.y += diff * Math.min(1, dt * 22);   // 角色转身更快跟上视角（原先 14 略拖）

    placeCamera(dt);
  }

  /* 瞬移过渡：easeInOutCubic 位置插值 + 弧线抬升 + 朝向旋转 + FOV 冲击 */
  function updateWarp(dt) {
    warp.t = Math.min(1, warp.t + dt / warp.dur);
    const u = warp.t;
    const k = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    avatar.position.x = warp.from.x + (warp.to.x - warp.from.x) * k;
    avatar.position.z = warp.from.z + (warp.to.z - warp.from.z) * k;
    avatar.position.y = warp.from.y * (1 - k) + Math.sin(Math.PI * k) * warp.arc;
    // 朝向：从起跳时的视角转到落点看向目标
    let dY = ((warp.faceYaw - warp.yaw0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    cam.yaw = warp.yaw0 + dY * k;
    avatar.rotation.y = cam.yaw + Math.PI;
    // FOV 冲击（第一/第三人称都生效）
    cam.fov = warp.fov0 + Math.sin(Math.PI * k) * 9;
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();

    if (warp.t >= 1) {
      avatar.position.set(warp.to.x, 0, warp.to.z);
      cam.yaw = warp.faceYaw;
      avatar.rotation.y = cam.yaw + Math.PI;
      cam.fov = warp.fov0;
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
      velocity.set(0, 0, 0); vy = 0; grounded = true;
      crouch = false;
      warp = null;
      applyCollision();
    }
  }

  function applyCollision() {
    if (bounds) {
      const p = bounds(avatar.position.x, avatar.position.z);
      if (p) { avatar.position.x = p.x; avatar.position.z = p.z; }
    }
    if (boxes) {
      // 两次迭代：贴墙滑行时一次解算可能又被另一盒体推回
      for (let pass = 0; pass < 2; pass++) {
        let hit = false;
        for (const b of boxes) if (resolveBox(b)) hit = true;
        if (!hit) break;
      }
    }
    if (obstacles) {
      for (const o of obstacles) {
        const dx = avatar.position.x - o.x, dz = avatar.position.z - o.z;
        const d = Math.hypot(dx, dz);
        const min = o.r + RADIUS;
        if (d < min && d > 0.0001) {
          avatar.position.x = o.x + (dx / d) * min;
          avatar.position.z = o.z + (dz / d) * min;
        }
      }
    }
  }

  /* 旋转盒体的圆-盒推出（最小穿透轴），保证贴墙时能顺墙滑动而不是被粘住 */
  function resolveBox(b) {
    const dx = avatar.position.x - b.x, dz = avatar.position.z - b.z;
    const ry = b.ry || 0;
    const c = Math.cos(ry), s = Math.sin(ry);
    // 世界 → 盒体局部
    let lx = dx * c - dz * s;
    let lz = dx * s + dz * c;
    const hw = b.hw + RADIUS, hd = b.hd + RADIUS;
    if (lx <= -hw || lx >= hw || lz <= -hd || lz >= hd) return false;
    const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
    if (px < pz) lx += lx >= 0 ? px : -px;
    else lz += lz >= 0 ? pz : -pz;
    // 局部 → 世界
    avatar.position.x = b.x + lx * c + lz * s;
    avatar.position.z = b.z - lx * s + lz * c;
    return true;
  }

  /* 第三人称相机遮挡：从角色头部向理想机位做 2D 线段 vs 旋转矩形求交，
     只考虑高于相机视线的障碍（墙体 / 高柜），低矮家具不遮挡镜头。
     返回进入扩张盒体的线段比例 t（0~1），无命中返回 1。 */
  const CAM_R = 0.26;
  let camDistCur = 3.2;
  let camHideSelf = false;
  function rayBoxEnterT(ax, az, bx, bz, b) {
    const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0);
    const dax = ax - b.x, daz = az - b.z;
    const lx0 = dax * c - daz * s, lz0 = dax * s + daz * c;
    const dbx = bx - b.x, dbz = bz - b.z;
    const lx1 = dbx * c - dbz * s, lz1 = dbx * s + dbz * c;
    const dx = lx1 - lx0, dz = lz1 - lz0;
    const hw = b.hw + CAM_R, hd = b.hd + CAM_R;
    // 起点已在扩张盒内（角色紧贴障碍）：不参与遮挡，由最小距离兜底
    if (Math.abs(lx0) < hw && Math.abs(lz0) < hd) return 1;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-6) {
      if (lx0 < -hw || lx0 > hw) return 1;
    } else {
      let a = (-hw - lx0) / dx, e = (hw - lx0) / dx;
      if (a > e) { const tmp = a; a = e; e = tmp; }
      if (a > t0) t0 = a;
      if (e < t1) t1 = e;
      if (t0 > t1) return 1;
    }
    if (Math.abs(dz) < 1e-6) {
      if (lz0 < -hd || lz0 > hd) return 1;
    } else {
      let a = (-hd - lz0) / dz, e = (hd - lz0) / dz;
      if (a > e) { const tmp = a; a = e; e = tmp; }
      if (a > t0) t0 = a;
      if (e < t1) t1 = e;
      if (t0 > t1) return 1;
    }
    return t0;
  }

  function placeCamera(dt) {
    if (cam.view === "first") { placeFirst(dt); return; }
    if (mode === "focus" && focusTarget) {
      camera.position.lerp(focusCam.pos, 1 - Math.exp(-6 * dt));
      camLookAt.lerp(focusCam.look, 1 - Math.exp(-6 * dt));
      camera.lookAt(camLookAt);
      avatar.lookAtPointNormalized(focusCam.look);
      return;
    }
    // 对话时双方对视
    if (focusTarget && focusTarget.userData && focusTarget.userData.lookAtPoint) {
      focusTarget.userData.lookAtPoint(avatar.position, dt);
    }

    const sh = Math.sin(cam.yaw), ch = Math.cos(cam.yaw);
    const dist = cam.dist * 1.15;
    const pitchLift = Math.sin(cam.pitch) * dist;
    // 蹲下时相机与注视点一起压低
    const crouchDrop = crouchK * 0.52;
    camTargetPos.set(
      avatar.position.x + sh * dist + ch * 0.62,
      avatar.position.y + cam.height - crouchDrop + pitchLift * 0.72 + Math.sin(performance.now() * 0.0009) * 0.02,
      avatar.position.z + ch * dist - sh * 0.62
    );
    // 大俯仰时（pitch 接近 ±90°）相机想飞到屋顶上方 / 地板下方：
    // 夹在天花板以下、地面以上，保证仰视/俯视都不会穿出房间（飞行模式不受限）
    if (ceilingH && !fly) camTargetPos.y = Math.min(camTargetPos.y, ceilingH - 0.25);
    if (!fly) camTargetPos.y = Math.max(camTargetPos.y, 0.28);

    // 遮挡检测：角色头部 → 理想机位，遇到高障碍就把相机拉到障碍前（飞行模式不遮挡）
    const ax = avatar.position.x, az = avatar.position.z, ay = avatar.position.y + 1.55 - crouchDrop;
    const fullDist = Math.hypot(camTargetPos.x - ax, camTargetPos.y - ay, camTargetPos.z - az) || 0.001;
    let safeT = 1;
    if (boxes && boxes.length && !fly) {
      for (const b of boxes) {
        if ((b.top ?? 99) < 1.9) continue;      // 低矮家具不挡镜头
        const t = rayBoxEnterT(ax, az, camTargetPos.x, camTargetPos.z, b);
        if (t < safeT) safeT = t;
      }
    }
    const allowed = Math.max(0.45, fullDist * safeT - 0.16);
    // 被挡时立即拉近（不能穿墙），解除遮挡后缓慢恢复
    if (allowed < camDistCur) camDistCur = allowed;
    else camDistCur += (allowed - camDistCur) * (1 - Math.exp(-5 * dt));

    const inv = 1 / fullDist;
    camera.position.set(
      ax + (camTargetPos.x - ax) * inv * camDistCur,
      ay + (camTargetPos.y - ay) * inv * camDistCur,
      az + (camTargetPos.z - az) * inv * camDistCur
    );
    // 贴墙时镜头已逼近角色，临时隐藏本体避免看到后脑勺穿模
    const hide = camDistCur < 0.85;
    if (hide !== camHideSelf) {
      camHideSelf = hide;
      avatar.visible = !hide && cam.view !== "first";
    }
    camLookAt.set(
      avatar.position.x - sh * 2.7 - ch * 0.25,
      avatar.position.y + 1.5 - crouchDrop - Math.sin(cam.pitch) * 1.7,
      avatar.position.z - ch * 2.7 + sh * 0.25
    );
    camera.lookAt(camLookAt);
  }

  /* 第一人称：相机放在眼睛高度，沿 yaw/pitch 自由看；走路带轻微头部起伏 */
  function placeFirst(dt) {
    const spd = velocity.length();
    const bobAmt = Math.min(1.2, spd / 3.0);
    const bob = Math.sin(performance.now() * 0.0095) * 0.014 * bobAmt;
    const sway = Math.cos(performance.now() * 0.0048) * 0.010 * bobAmt;
    const eyeY = avatar.position.y + EYE_H - crouchK * 0.52 + bob;

    camera.position.set(
      avatar.position.x + Math.cos(cam.yaw) * sway,
      eyeY,
      avatar.position.z - Math.sin(cam.yaw) * sway
    );

    // 对话中：视线落在对方头部
    if (mode === "focus" && focusTarget) {
      if (focusTarget.userData && focusTarget.userData.lookAtPoint) {
        focusTarget.userData.lookAtPoint(avatar.position, dt);
      }
      const tp = focusTarget.position;
      const dx = tp.x - avatar.position.x, dz = tp.z - avatar.position.z;
      const hd = Math.hypot(dx, dz);
      cam.yaw = Math.atan2(-dx, -dz);
      // 几乎贴在对方正下方时退化为水平注视，避免 lookAt 万向节翻转
      const pitch = hd < 0.15 ? 0 : Math.atan2(-(1.44 - eyeY), hd);
      applyFirstOrientation(pitch);
      return;
    }

    applyFirstOrientation(cam.pitch);
  }

  /* 用 YXZ 四元数直接定姿：俯仰接近 ±90° 时 lookAt 会因 up 向量与视线共线而翻转，
     而第一人称允许看到正上方/正下方，所以必须走旋转矩阵而不是 lookAt。 */
  function applyFirstOrientation(pitch) {
    camEuler.set(-pitch, cam.yaw, 0, "YXZ");
    camera.quaternion.setFromEuler(camEuler);
  }

  avatar.lookAtPointNormalized = (v) => {
    const dx = v.x - avatar.position.x, dz = v.z - avatar.position.z;
    const yaw = Math.atan2(dx, dz);
    let d = (yaw - avatar.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    avatar.rotation.y += d * 0.06;
  };

  const player = {
    avatar, cam,
    update,
    enable() { active = true; },
    disable() {
      active = false; keys.clear(); dragging = false; exitLock();
      fly = false; crouch = false; crouchK = 0; vy = 0; grounded = true; warp = null;
      velocity.set(0, 0, 0);
      if (avatar.userData.state) { avatar.userData.state.flying = false; avatar.userData.state.crouch = 0; }
    },
    /* ---------- 跳跃 / 蹲下 / 飞行 / 瞬移 ---------- */
    jump() {
      if (!active || fly || !grounded || warp) return false;
      if (crouch) crouch = false;
      vy = JUMP_V; grounded = false;
      return true;
    },
    toggleCrouch() {
      if (fly || warp) return crouch;
      crouch = !crouch;
      return crouch;
    },
    get crouching() { return crouch; },
    setFly(v) {
      const next = !!v;
      if (next === fly || warp) return fly;
      fly = next;
      if (fly) { crouch = false; grounded = false; vy = 0; velocity.y = 0; }
      else {
        velocity.y = 0;
        // 退出飞行：若离地则自然下落；贴在最低高度时直接落地
        grounded = avatar.position.y <= 0.06;
        if (grounded) avatar.position.y = 0;
      }
      if (avatar.userData.state) avatar.userData.state.flying = fly;
      return fly;
    },
    toggleFly() { return player.setFly(!fly); },
    get flying() { return fly; },
    /* 瞬移：带过渡动画闪到 (x,z)，落到后朝向 faceYaw（视线朝向） */
    warpTo(x, z, faceYaw, opts = {}) {
      if (!active) return false;
      // 取消飞行 / 蹲下，清理速度与按键
      fly = false; crouch = false; grounded = false; vy = 0;
      velocity.set(0, 0, 0); keys.clear();
      if (avatar.userData.state) avatar.userData.state.flying = false;
      mode = "free"; focusTarget = null;
      warp = {
        t: 0, dur: opts.dur ?? 0.55,
        from: avatar.position.clone(),
        to: { x, z },
        yaw0: cam.yaw, faceYaw: (typeof faceYaw === "number" ? faceYaw : cam.yaw),
        arc: opts.arc ?? 0.42,
        fov0: cam.fov
      };
      return true;
    },
    get warping() { return !!warp; },
    /* 冻结：清空按键、停掉拖拽、释放指针锁定。
       解冻后不会因为「按住 W 时切走页面」而人物自己跑起来。 */
    setFrozen(v) {
      frozen = !!v;
      if (frozen) { keys.clear(); dragging = false; moved = 0; exitLock(); }
    },
    get frozen() { return frozen; },
    setBounds(fn) { bounds = fn; },
    setObstacles(list) { obstacles = list; },
    setBoxes(list) { boxes = list && list.length ? list : null; },
    setCeiling(h) { ceilingH = (typeof h === "number" && h > 1.5) ? h : null; },
    setSensitivity(v) { sensMul = Math.max(0.2, Math.min(3, v || 1)); },
    get moving() { return velocity.length() > 0.35; },
    get dragging() { return dragging && moved > 6; },
    get locked() { return locked; },
    get mode() { return mode; },
    get active() { return active; },
    get lockSupported() { return typeof el.requestPointerLock === "function"; },
    requestLock, exitLock,
    onLockChange(fn) { onLockCb = fn; },
    lookAt(target) {           // 进入对话：相机移到玩家身后过肩位，双方对视
      if (!target) return;
      exitLock();
      mode = "focus"; focusTarget = target;
      const dx = avatar.position.x - target.position.x;
      const dz = avatar.position.z - target.position.z;
      const d = Math.hypot(dx, dz) || 1;
      const nx = dx / d, nz = dz / d;
      focusCam.pos.set(avatar.position.x + nx * 1.55 - nz * 1.35, 1.82, avatar.position.z + nz * 1.55 + nx * 1.35);
      focusCam.look.set(target.position.x - nx * 0.4, 1.42, target.position.z - nz * 0.4);
    },
    face(target) {             // 回到自由模式，但仍注视 NPC
      mode = "free"; focusTarget = target || null;
    },
    reset(pos) {               // 进入新场景：重置位置与视角
      exitLock();
      mode = "free"; focusTarget = null;
      if (pos) avatar.position.set(pos.x, 0, pos.z);
      velocity.set(0, 0, 0);
      keys.clear();
      fly = false; crouch = false; crouchK = 0; vy = 0; grounded = true; warp = null;
      if (avatar.userData.state) { avatar.userData.state.flying = false; avatar.userData.state.crouch = 0; }
      camDistCur = 3.2; camHideSelf = false;
      avatar.visible = cam.view !== "first";
    },
    setYaw(yaw, pitch = cam.pitch) {
      cam.yaw = yaw; cam.pitch = pitch;
      avatar.rotation.y = yaw + Math.PI;   // 人物朝向与视线一致，进场景时直接对上
    },
    setView(v) {
      const next = v === "first" ? "first" : "third";
      if (cam.view === next) return next;
      cam.view = next;
      // 第一人称隐藏自身模型，避免看到后脑勺 / 穿帮
      camHideSelf = false;
      avatar.visible = next === "third";
      cam.fov = next === "first" ? FOV_FIRST : FOV_THIRD;
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
      return next;
    },
    toggleView() { return player.setView(cam.view === "first" ? "third" : "first"); },
    get view() { return cam.view; },
    moveTo(x, z) { avatar.position.x = x; avatar.position.z = z; },
    get position() { return avatar.position; },
    dispose() { disposeInput(); }
  };
  return player;
}
