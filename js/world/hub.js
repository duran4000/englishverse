/* =====================================================================
 * EnglishVerse · 传送门大厅（WebGPU 程序化星环）
 * 深空星云 + 地球大气核心 + 全息流动地面 + 按难度分层的旋涡传送门
 * ===================================================================== */

import * as THREE from "three/webgpu";
import {
  float, vec2, vec3, mix, color, uv, smoothstep, sin, cos, time, positionLocal, positionWorld,
  normalize, dot, oneMinus, length, fract, mx_noise_float, mx_atan2, cameraPosition
} from "three/tsl";
import * as M from "./materials.js";
import * as K from "./kit.js";

const DIFF_HEX = { 1: 0x4ade80, 2: 0x38bdf8, 3: 0xa78bfa, 4: 0xfbbf24, 5: 0xfb7185 };

export const HUB_ENV = {
  bg: 0x05070f,
  fog: null,
  ambient: 0.22,
  hemi: 0.44, hemiSky: 0x9fd0ff, hemiGround: 0x0c1424,
  sun: { color: 0xd6e6ff, intensity: 1.15, pos: [18, 26, 16], shadowR: 26, shadow: false },
  envI: 0.55,
  post: { bloom: 0.74, radius: 0.62, threshold: 0.72, exposure: 1.05, vignette: 0.85, saturation: 1.1, contrast: 0.34, grain: 0.03 }
};

export function buildHub(scenes) {
  const root = new THREE.Group();
  const gates = [];

  /* ---------- 环境 ---------- */
  root.add(M.skyDome({
    top: 0x03060f, mid: 0x0a1630, bottom: 0x040812, radius: 320,
    stars: 1.0, nebula: 0.55, nebulaA: 0x2748c8, nebulaB: 0x9a44e0
  }));
  root.add(M.stars(700, 150));
  // 两盏中心氛围点光
  const pl1 = new THREE.PointLight(0x59f6ff, 70, 34, 2); pl1.position.set(0, 5.5, 4); root.add(pl1);
  const pl2 = new THREE.PointLight(0xa78bfa, 50, 30, 2); pl2.position.set(-7, 4, -6); root.add(pl2);

  /* ---------- 地面：TSL 全息流动网格 + 扫描脉冲 ---------- */
  const gridMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  {
    const gp = positionWorld.xz.mul(1 / 1.6);
    const lx = fract(gp.x).sub(0.5).abs();
    const lz = fract(gp.y).sub(0.5).abs();
    const lineK = smoothstep(float(0.46), float(0.5), lx).max(smoothstep(float(0.46), float(0.5), lz));
    const dist = length(positionWorld.xz);
    const fade = oneMinus(smoothstep(float(36.0), float(46.0), dist));
    const pulse = sin(dist.mul(0.5).sub(time.mul(1.7))).mul(0.5).add(0.5).pow(3.0);
    gridMat.colorNode = color(0x62c8ff).mul(float(0.62).add(pulse.mul(0.9)));
    gridMat.opacityNode = lineK.mul(0.42).add(pulse.mul(0.17)).mul(fade).clamp(0.0, 1.0);
    gridMat.userData.__sharedMat = true;
  }
  const floorMesh = new THREE.Mesh(new THREE.CircleGeometry(46, 72), gridMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.userData.noMerge = true;
  root.add(floorMesh);

  // 难度环（旋转）
  const spinners = [];
  for (let i = 1; i <= 5; i++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(6 + i * 3.6 - 0.06, 6 + i * 3.6 + 0.06, 90),
      M.emissiveMat(DIFF_HEX[i], 1.3, { transparent: true, opacity: 0.5, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02 + i * 0.004;
    ring.userData.noMerge = true;
    spinners.push({ o: ring, speed: 0.02 * (i % 2 ? 1 : -1) });
    root.add(ring);
  }

  /* ---------- 中央地球核心 ---------- */
  const coreGroup = new THREE.Group();
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(2.1, 48, 32),
    new THREE.MeshStandardNodeMaterial({ map: M.earthTexture(), roughness: 0.42, metalness: 0.15 })
  );
  coreGroup.add(earth);

  // 大气辉光（菲涅尔边缘发光球）
  const atmoMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false, fog: false
  });
  {
    const dir = normalize(positionLocal);
    const v = normalize(cameraPosition.sub(positionWorld));
    const fres = oneMinus(dot(dir, v).abs().max(0.0)).pow(2.4);
    atmoMat.colorNode = color(0x4fb0ff).mul(fres.mul(2.2).add(0.08));
    atmoMat.opacityNode = fres.mul(0.85).clamp(0.0, 1.0);
  }
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(2.32, 32, 24), atmoMat);
  atmo.userData.noMerge = true;
  coreGroup.add(atmo);

  const coreRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.08, 8, 96),
    M.emissiveMat(0x59f6ff, 1.8, { transparent: true, opacity: 0.9 })
  );
  coreRing.rotation.x = Math.PI / 2.4;
  coreRing.userData.noMerge = true;
  coreGroup.add(coreRing);
  const coreRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(4.0, 0.06, 8, 96),
    M.emissiveMat(0xa78bfa, 1.6, { transparent: true, opacity: 0.8 })
  );
  coreRing2.rotation.set(Math.PI / 2, 0.4, 0.2);
  coreRing2.userData.noMerge = true;
  coreGroup.add(coreRing2);
  coreGroup.position.y = 3.4;
  root.add(coreGroup);
  const coreGlow = M.makeGlow(0x7fd8ff, 10, 0.5);
  coreGlow.position.y = 3.4;
  root.add(coreGlow);

  /* ---------- 传送门（按难度分层） ---------- */
  const byDiff = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  for (const s of scenes) (byDiff[s.diff] || byDiff[1]).push(s);

  for (let d = 1; d <= 5; d++) {
    const list = byDiff[d];
    if (!list.length) continue;
    const radius = 7.5 + d * 3.8;
    const baseY = 0.06 + d * 0.06;
    list.forEach((scene, i) => {
      const a = (i / list.length) * Math.PI * 2 + d * 0.5;
      const gate = buildGate(scene, radius, a, baseY, d);
      root.add(gate.group);
      gates.push(gate);
    });
  }

  /* ---------- 大厅悬浮标题 ---------- */
  const title = M.makeText("ENGLISHVERSE", { worldHeight: 1.1, fontSize: 60, bg: "rgba(4,10,22,0.75)" });
  title.position.set(0, 8.4, 0);
  root.add(title);
  const sub = M.makeText("点亮的传送门 = 可进入的英语世界", { worldHeight: 0.34, fontSize: 44, bg: "rgba(4,10,22,0.5)" });
  sub.position.set(0, 7.4, 0);
  root.add(sub);
  const coreHalo = M.makeGlow(0x59f6ff, 22, 0.22);
  coreHalo.position.y = 0.1;
  root.add(coreHalo);

  // 合并静态底座 / 立柱（每扇门的静态部分合并为按颜色分桶的少量网格）
  K.mergeStatic(root);

  /* ---------- 更新 ---------- */
  function update(dt, t) {
    coreGroup.rotation.y += dt * 0.12;
    coreRing.rotation.z += dt * 0.25;
    coreRing2.rotation.z -= dt * 0.18;
    coreGroup.position.y = 3.4 + Math.sin(t * 0.6) * 0.18;
    coreGlow.position.y = coreGroup.position.y;
    for (const g of gates) g.update(dt, t);
    for (const s of spinners) s.o.rotation.z += s.speed * dt;
  }

  return { root, gates, update, focus: coreGroup, env: HUB_ENV };
}

/* ---------- 单个传送门 ---------- */
function buildGate(scene, radius, angle, baseY, diff) {
  const hex = DIFF_HEX[diff] || 0x59f6ff;
  const group = new THREE.Group();
  const x = Math.sin(angle) * radius;
  const z = Math.cos(angle) * radius;
  group.position.set(x, 0, z);
  group.rotation.y = Math.atan2(-x, -z);      // 面向大厅中心

  const lift = 1.15 + diff * 0.34;

  /* 静态底座 / 立柱（可合并） */
  const staticPart = new THREE.Group();
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.25, 0.34, 24),
    M.metalMat(0x39424f, 0.35)
  );
  pedestal.position.y = 0.17;
  staticPart.add(pedestal);
  const pedestalGlow = new THREE.Mesh(
    new THREE.RingGeometry(1.02, 1.18, 40),
    M.emissiveMat(hex, 1.5, { transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  );
  pedestalGlow.rotation.x = -Math.PI / 2;
  pedestalGlow.position.y = 0.35;
  staticPart.add(pedestalGlow);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, lift, 16), M.metalMat(0x2f3742, 0.4));
  pillar.position.y = lift / 2 + 0.3;
  staticPart.add(pillar);
  group.add(staticPart);

  /* 动态部分：门环 + 旋涡 */
  const ringPivot = new THREE.Group();
  ringPivot.position.y = lift + 0.5;
  ringPivot.userData.noMerge = true;
  group.add(ringPivot);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.32, 0.13, 12, 72),
    M.emissiveMat(hex, 1.9)
  );
  ringPivot.add(ring);
  const ringBack = new THREE.Mesh(
    new THREE.TorusGeometry(1.5, 0.05, 8, 72),
    M.emissiveMat(0xffffff, 1.2, { transparent: true, opacity: 0.5 })
  );
  ringPivot.add(ringBack);

  // 门面：TSL 旋涡光膜
  const portalMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  });
  {
    const p = uv().sub(0.5).mul(2.0);
    const r = length(p);
    const ang = mx_atan2(p.y, p.x);
    const swirl = ang.add(r.mul(5.0)).sub(time.mul(1.4));
    const n = mx_noise_float(vec3(cos(swirl).mul(r).mul(2.2), sin(swirl).mul(r).mul(2.2), time.mul(0.45))).mul(0.5).add(0.5);
    const edge = smoothstep(float(0.12), float(1.0), r);
    const rim = smoothstep(float(0.7), float(1.0), r);
    portalMat.colorNode = mix(color(hex), color(0xffffff), n.mul(0.42).add(rim.mul(0.45)));
    portalMat.opacityNode = oneMinus(edge.mul(0.8)).mul(n.mul(0.35).add(0.65)).clamp(0.0, 1.0);
  }
  const portal = new THREE.Mesh(new THREE.CircleGeometry(1.3, 40), portalMat);
  portal.userData.noMerge = true;
  ringPivot.add(portal);

  // 名牌
  const label = M.makeText(`${scene.icon}  ${scene.name}`, {
    worldHeight: 0.42, fontSize: 54, bg: "rgba(6,12,24,0.72)", border: "rgba(140,200,255,0.5)"
  });
  label.position.y = lift + 2.4;
  group.add(label);
  const labelEn = M.makeText(`${scene.en} · ${scene.place}`, {
    worldHeight: 0.24, fontSize: 40, bg: "rgba(6,12,24,0.45)", border: false
  });
  labelEn.position.y = lift + 2.05;
  group.add(labelEn);

  // 光晕
  const glow = M.makeGlow(hex, 3.8, 0.5);
  glow.position.y = lift + 0.5;
  group.add(glow);

  // 命中体（拾取用）
  const hitMat = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0, depthWrite: false });
  hitMat.visible = false;
  hitMat.userData.__sharedMat = true;
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 3.6, 12), hitMat);
  hit.position.y = lift * 0.5 + 1.0;
  hit.userData.sceneId = scene.id;
  hit.userData.noMerge = true;
  group.add(hit);

  const state = { hover: 0 };
  const baseRingRot = ring.rotation.z;

  function update(dt, t) {
    ringPivot.rotation.z += dt * 0.35;
    ringBack.rotation.z -= dt * 0.22;
    const h = state.hover;
    const pulse = 1 + Math.sin(t * 2 + angle) * 0.04 + h * 0.12;
    ringPivot.scale.setScalar(pulse);
    glow.scale.setScalar(3.8 * (1 + h * 0.35));
    portal.scale.setScalar(1 + h * 0.1);
    label.position.y = lift + 2.4 + Math.sin(t * 1.4 + angle) * 0.05;
    portal.rotation.z = baseRingRot;
  }

  return { group, scene, hit, state, set hover(v) { state.hover = v; }, get hover() { return state.hover; }, update };
}
