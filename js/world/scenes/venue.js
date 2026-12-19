/* =====================================================================
 * EnglishVerse · 演讲 / 辩论场（程序化生成）
 * 褶皱幕布 + 讲台 + 聚光灯光束 + 观众席 + 大屏
 * ===================================================================== */

import * as THREE from "three/webgpu";
import * as M from "../materials.js";
import * as K from "../kit.js";

export const stage = ctx => {
  const g = ctx.parent;

  /* 舞台木地板 */
  const floor = K.floor(22, 20, M.TEX.wood("#4a3222", "#2b1c10"), 0xffffff, { tileSize: 5, roughness: 0.42 });
  g.add(floor);

  /* 后墙幕布（交替明暗竖条模拟褶皱） */
  const redA = M.mat(0x6e2030, { roughness: 0.95 });
  const redB = M.mat(0x4a1420, { roughness: 0.95 });
  const sw = 0.7;
  for (let i = 0; i < 26; i++) {
    K.put(g, K.box(sw, 6.4, 0.34, i % 2 ? redA : redB), -8.75 + i * sw + sw / 2, 0, -9.4);
  }
  // 侧幕
  for (const sx of [-7.6, 7.6]) {
    K.put(g, K.box(1.3, 6.4, 0.7, M.mat(0x8a2a3e, { roughness: 0.95 })), sx, 0, -9.0);
    K.put(g, K.box(1.5, 6.4, 0.5, redB), sx * 0.82, 0, -8.4);
  }
  // 幕顶横帘
  K.put(g, K.box(17.4, 0.5, 0.5, M.mat(0x3a1018, { roughness: 0.95 }), 5.9), 0, 0, -9.2);

  /* 讲台高台 + 演讲台 */
  K.put(g, K.box(6.2, 0.5, 3.4, M.mat(0x3a2a1c, { roughness: 0.7 }), 0), 0, 0, -5.4);
  K.put(g, K.box(6.4, 0.08, 3.6, M.mat(0x5a3a22, { roughness: 0.55 }), 0.5), 0, 0, -5.4);
  K.put(g, K.box(1.4, 0.9, 0.6, M.mat(0x2b3038, { roughness: 0.4, metalness: 0.3 }), 0.5), 0, 0, -5.2);
  K.put(g, K.box(1.44, 0.06, 0.66, M.mat(0x6a4a2c, { roughness: 0.4 }), 1.4), 0, 0, -5.2);

  /* 麦克风 */
  const mic = new THREE.Group();
  K.put(mic, K.cyl(0.03, 0.05, 0.9, M.metalMat(0x9aa3ad, 0.3), 0, 10), 0, 0, 0);
  const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.1, 4, 8), M.emissiveMat(0xd8e6ff, 0.8));
  capsule.position.set(0, 1.0, 0);
  mic.add(capsule);
  K.put(g, mic, 0.7, 1.42, -5.2);

  /* 大屏 */
  K.put(g, K.box(7.6, 3.6, 0.2, M.mat(0x14171c, { roughness: 0.4 }), 2.2), 0, 0, -9.0);
  K.put(g, K.box(7.8, 0.08, 0.26, M.emissiveMat(0x9fd8ff, 1.2), 4.05), 0, 0, -9.0);
  const screen = M.makeText("TODAY'S TALK\nTell us your story", { worldHeight: 1.5, fontSize: 56 });
  screen.position.set(0, 4.0, -8.86);
  g.add(screen);

  /* 观众席（程序化人群，静态合并，落在玩家身后远处） */
  const rnd = M.seeded(3131);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 10; i++) {
    if (rnd() < 0.1) continue;
    const p = K.passerby([r * 13 + i + rnd() * 40]);
    K.put(g, p, -7.2 + i * 1.6, 0, 4.9 + r * 1.9, Math.PI + rnd() * 0.5);
    p.scale.setScalar(0.88 + rnd() * 0.14);
  }

  /* 顶部灯光桁架 */
  const trussMat = M.metalMat(0x353b44, 0.4);
  K.put(g, K.box(14, 0.16, 0.16, trussMat), 0, 7.0, -4.4);
  K.put(g, K.box(14, 0.16, 0.16, trussMat), 0, 6.6, -4.4);
  for (let i = 0; i <= 7; i++) K.put(g, K.box(0.1, 0.6, 0.1, trussMat), -7 + i * 2, 6.6, -4.4);

  /* 聚光灯：灯具 + 光束 + 光晕 */
  const spotDefs = [
    [-3.2, 0xfff0d0, -0.05], [0, 0xfff0d0, 0], [3.2, 0x9fd0ff, 0.05]
  ];
  for (const [sx, col, tilt] of spotDefs) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.34, 12), M.mat(0x22262c, { roughness: 0.5, metalness: 0.5 }));
    K.put(g, lamp, sx, 6.6, -4.4);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), M.emissiveMat(col, 3.0));
    K.put(g, bulb, sx, 6.96, -4.4);
    const halo = M.makeGlow(col, 2.6, 0.45);
    K.put(g, halo, sx, 6.95, -4.4);
    g.add(K.spotlight(col, 0.3, 2.5, 6.5, 0.15, sx, 0.35, -4.4, tilt));
  }
  // 两侧染色光束
  g.add(K.spotlight(0x8a6aff, 0.22, 1.8, 7.0, 0.1, -6.6, 0.3, -2.2, -0.35));
  g.add(K.spotlight(0x59f6ff, 0.22, 1.8, 7.0, 0.1, 6.6, 0.3, -2.2, 0.35));

  K.put(g, K.focusRing(0xffe0a8, 1.4), 0, 0.58, -5.2);
  // 舞台前缘脚灯
  for (let i = 0; i < 8; i++) {
    const foot = K.box(0.34, 0.06, 0.1, M.emissiveMat(0xffd8a0, 1.8), 0.56);
    K.put(g, foot, -3.5 + i * 1.0, 0, -3.72);
  }
  g.add(M.dust(300, 24, 0xfff0d0));
  const lStage = new THREE.PointLight(0xfff0d8, 34, 16, 2);
  lStage.position.set(0, 3.2, -4.6);
  g.add(lStage);

  return {
    spawn: { x: 0, z: 0.4 }, npc: { x: 0, z: -3.4, ry: 0 },
    cam: { yaw: 0, pitch: 0.12, dist: 3.6 },
    // 场地没有围墙，用矩形边界把玩家留在观众区（不让他走上 0.5m 高的舞台）
    bounds: (x, z) => ({
      x: Math.max(-9.2, Math.min(9.2, x)),
      z: Math.max(-2.9, Math.min(12.4, z))
    }),
    env: {
      bg: 0x07060b,
      fog: [0x0d0a14, 14, 50],
      ambient: 0.16,
      hemi: 0.3, hemiSky: 0x8aa0ff, hemiGround: 0x140f18,
      sun: { color: 0xffe8c8, intensity: 1.0, pos: [4, 12, 6], shadowR: 13, far: 44, shadow: false },
      envI: 0.4,
      post: { bloom: 0.88, radius: 0.6, threshold: 0.68, exposure: 1.0, vignette: 0.96, saturation: 1.08, contrast: 0.38, grain: 0.042 }
    },
    interact: [
      { x: 0, z: -3.6, r: 2.0, label: "讲台 · Speak up", act: "speak" },
      { x: 6.4, z: -8.4, r: 1.8, label: "大屏 · Screen", act: "present" }
    ],
    props: [
      { name: "note", step: 1, at: { x: 0.4, z: -5.2, y: 1.42 }, build: () => K.box(0.2, 0.01, 0.28, M.mat(0xf6f8fa, { roughness: 0.5 }), 0) },
      { name: "award", step: 3, at: { x: -0.7, z: -5.2, y: 1.42 }, build: () => { const m = M.emissiveMat(0xffd45a, 1.4, { roughness: 0.2, metalness: 0.8 }); return new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), m); } }
    ]
  };
};
