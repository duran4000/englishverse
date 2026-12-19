/* =====================================================================
 * EnglishVerse · 室内主题场景（程序化生成）
 * 咖啡馆 / 快餐店 / 便利店 / 酒吧 / 派对 / 出租屋 / 诊所 / 酒店 / 办公室
 * 光照由 engine.applyEnv(env) 统一驱动（主光带阴影），场景内仅保留少量点光氛围
 * ===================================================================== */

import * as THREE from "three/webgpu";
import * as M from "../materials.js";
import * as K from "../kit.js";

/* ---------- 公共：环境配置 ---------- */
function envOf(o = {}) {
  const rawSun = o.sun ?? { color: 0xffe8cc, intensity: 1.7, pos: [5, 9, 6], shadowR: 11, far: 45 };
  const sun = rawSun ? { ...rawSun, intensity: (rawSun.intensity ?? 1.7) * 0.62 } : rawSun;
  const env = {
    bg: o.bg ?? 0x100f12,
    fog: o.fog ?? [0x15161a, 8, 34],
    // 光污染收敛：主光/点光都压下来，由环境光 + 半球光承担柔和均匀的漫反射（室内不再有刺眼光斑）
    ambient: (o.ambient ?? 0.32) * 1.22,
    hemi: (o.hemi ?? 0.55) * 1.08,
    hemiSky: o.hemiSky ?? 0xfff2e0,
    hemiGround: o.hemiGround ?? 0x2a2430,
    sun,
    envI: (o.envI ?? 0.4) * 1.15,
    post: o.post ?? { bloom: 0.3, radius: 0.55, threshold: 0.9, exposure: 1.0, vignette: 0.82, saturation: 1.04, contrast: 0.32, grain: 0.03 }
  };
  // 室内主光：墙体/天花板已标记不投影，主光作为天光补光并让家具、角色在地面投下软阴影
  return env;
}

/* ---------- 公共：室内基础（壳 + 氛围点光 + 浮尘） ---------- */
function interior(ctx, o = {}) {
  const {
    w = 12, d = 11, h = 3.6, wall = 0xd5c9b8,
    floorTex = M.TEX.wood(), floorColor = 0xffffff, ceil = 0x2b2f38, ceilOn = true,
    texOpts = {},
    lampColor = 0xffe0b0, lampIntensity = 32, lampDist = 14, lampAt = [0, 2.6, 0],
    dustCount = 220, dustColor = 0xa8ccff
  } = o;
  const g = ctx.parent;
  K.roomShell(g, { w, d, h, wallColor: wall, floorTex, floorColor, ceiling: ceilOn, ceilColor: ceil, texOpts });
  if (lampIntensity > 0) pointLight(g, lampColor, lampIntensity, lampDist, lampAt[0], lampAt[1], lampAt[2]);
  if (dustCount > 0) g.add(M.dust(dustCount, Math.max(w, d) * 1.5, dustColor));
  return g;
}

function pointLight(parent, colorHex, intensity, dist, x, y, z) {
  // 点光源统一乘 0.45：原强度（26~52）在室内形成过曝白斑与刺眼光晕，
  // 降低后只做局部暖光点缀，整体亮度交给 ambient / hemi 的漫反射
  const I = intensity * 0.45;
  const l = new THREE.PointLight(colorHex, I, dist, 2);
  l.position.set(x, y, z);
  l.userData.baseIntensity = I;
  parent.add(l);
  return l;
}

function ceilingRow(parent, count, spanW, y, colorHex = 0xffe6c0, opts = {}) {
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? 0 : (-spanW / 2 + 0.8 + (i * (spanW - 1.6)) / (count - 1));
    const lamp = K.ceilingLamp(colorHex, opts.size ?? 0.42);
    lamp.position.set(x, y, 0);
    parent.add(lamp);
  }
  const nLights = opts.lights ?? 0;
  for (let i = 0; i < nLights; i++) {
    const x = nLights === 1 ? 0 : (-spanW / 2 + 1.4 + (i * (spanW - 2.8)) / (nLights - 1));
    pointLight(parent, colorHex, opts.intensity ?? 26, opts.dist ?? 14, x, y - 0.35, opts.z ?? 0);
  }
}

/* 吊灯（灯线 + 发光灯罩 + 灯泡 + 光晕） */
function pendantLamp(parent, x, y, z, colorHex = 0xffd9a0, opts = {}) {
  const g = new THREE.Group();
  const cordLen = opts.cord ?? 0.5;
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, cordLen, 6), M.mat(0x1c1c20, { roughness: 0.6 }));
  cord.position.y = cordLen / 2;
  g.add(cord);
  const r = opts.r ?? 0.24, h = opts.h ?? 0.22;
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r * 1.3, h, 20, 1, true),
    M.emissiveMat(colorHex, 0.62, { transparent: true, opacity: 0.9, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.1 })
  );
  shade.position.y = -h / 2;
  g.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), M.emissiveMat(colorHex, 1.5));
  bulb.position.y = -h + 0.03;
  g.add(bulb);
  const halo = M.makeGlow(colorHex, 1.5, 0.22);
  halo.position.y = bulb.position.y;
  g.add(halo);
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

/* 墙面发光窗（室内窗框 + 窗外天光） */
function sideWindow(parent, x, y, z, ry, w = 3.0, h = 1.6, cols = 4, rows = 2, warm = false, tint = 0xcfe6ff) {
  const grp = new THREE.Group();
  const glow = K.glowWall(w, h, cols, rows, warm, tint);
  grp.add(glow);
  const fm = M.mat(0x33291f, { roughness: 0.6 });
  const t = 0.08;
  K.put(grp, K.box(w + t, t, 0.09, fm), 0, h - t, 0.02);
  K.put(grp, K.box(w + t, t, 0.09, fm), 0, -t, 0.02);
  K.put(grp, K.box(t, h, 0.09, fm), -w / 2 - t / 2, -t, 0.02);
  K.put(grp, K.box(t, h, 0.09, fm), w / 2 - t / 2, -t, 0.02);
  K.put(grp, K.box(t * 0.6, h, 0.07, fm), 0, 0, 0.02);
  K.put(grp, K.box(w, t * 0.6, 0.07, fm), 0, h / 2, 0.02);
  // 窗台
  K.put(grp, K.box(w + 0.2, 0.05, 0.22, fm), 0, -0.06, 0.06);
  grp.position.set(x, y, z);
  grp.rotation.y = ry;
  parent.add(grp);
  return grp;
}

/* 墙面装饰画 */
function wallArt(parent, x, y, z, ry, title, sub, w = 1.2, h = 1.5) {
  const art = M.posterBoard(title, sub, w, h);
  const frame = K.box(w + 0.1, h + 0.1, 0.04, M.mat(0x2a2018, { roughness: 0.6 }));
  const grp = new THREE.Group();
  frame.position.set(0, h / 2, -0.03);
  grp.add(frame);
  const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), art.material);
  artMesh.position.set(0, h / 2, 0.01);
  grp.add(artMesh);
  grp.position.set(x, y, z);
  grp.rotation.y = ry;
  parent.add(grp);
  return grp;
}

/* ============================ 咖啡馆 ============================ */
export const cafe = ctx => {
  const g = interior(ctx, {
    w: 12, d: 11, h: 3.6, wall: 0xcbb99b, floorTex: M.TEX.tiles("#e6ddcc", "#cbbfa8", 5),
    ceil: 0x3a2e22, lampColor: 0xffd9a0, lampIntensity: 42, lampDist: 15, lampAt: [0, 2.8, -1.6]
  });
  K.put(g, K.counter(6.2, 1.06, 0x6d4b2f, 0x40342a), 0, 0, -3.4);
  K.put(g, K.shelfPolicy(5.6, 2.3, 0.4, 0x5b4633, 4), 0, 0, -5.0, Math.PI);

  // 意式咖啡机（叠层建模：冲煮头 / 手柄 / 蒸汽棒 / 压力表 / 温杯架）
  K.put(g, K.espressoMachine(), -1.35, 1.06, -3.42);
  // 咖啡机蒸汽
  const steam = M.dust(50, 1.6, 0xfff4e0);
  K.put(g, steam, -1.35, 1.72, -3.32);

  // 吧台上的马克杯（带碟）
  for (let i = 0; i < 4; i++) K.put(g, K.mug(0xf4f1ea), 1.62 + i * 0.16, 1.06, -3.5 + (i % 2) * 0.06);

  // 甜品展示柜（木底座 + 金属框 + 玻璃 + 牛角包 / 玛芬 / 曲奇 + 价签）
  K.put(g, K.pastryCase(2.0, 0.72, 0.74), 0.45, 1.06, -3.42);

  for (const sx of [-4.3, 4.3]) {
    K.put(g, K.table(1.15, 0.85, 0.74, 0x7a4f2c), sx, 0, 2.6);
    K.put(g, K.chair(0x3f6b5a), sx + 0.92 * Math.sign(sx), 0, 2.6, -Math.PI / 2 * Math.sign(sx));
    K.put(g, K.chair(0x3f6b5a), sx, 0, 2.6 + 0.95, Math.PI);
  }
  K.put(g, K.table(1.3, 1.3, 0.72, 0x7a4f2c), 0, 0, 3.4);
  K.put(g, K.stool(0.62, 0x5a4632), 0, 0, 1.8);
  K.put(g, K.stool(0.62, 0x5a4632), 0, 0, 5.0);

  // 座椅区地毯 + 桌上餐具，增加生活气息
  const rug = K.carpet(4.9, 3.2, 0x6a4335, 0.014);
  rug.position.set(0, 0.014, 3.1);
  g.add(rug);
  for (const tx of [-4.3, 4.3]) {
    K.put(g, K.mug(0xf4f1ea), tx - 0.22, 0.74, 2.48);
    K.put(g, K.cyl(0.11, 0.11, 0.015, M.mat(0xe9e4da, { roughness: 0.35 }), 0, 16), tx + 0.2, 0.74, 2.66);
  }
  K.put(g, K.mug(0xf4f1ea), 0.18, 0.72, 3.5);
  K.put(g, K.cyl(0.12, 0.12, 0.015, M.mat(0xe9e4da, { roughness: 0.35 }), 0, 16), -0.2, 0.72, 3.28);

  // 收银机（Sam 的取餐/收银位）
  K.put(g, K.cashRegister(), 2.78, 1.06, -3.46, -0.22);
  // 吧台小费罐 & 餐巾架
  K.put(g, K.cyl(0.06, 0.055, 0.15, M.glassMat(0xcfe8ff, 0.3), 0, 14), 0.95, 1.06, -3.52);
  K.put(g, K.box(0.16, 0.12, 0.08, M.mat(0xd8d2c4, { roughness: 0.7 }), 0), -0.52, 1.06, -3.5);
  // 左墙挂钟（10:08）
  const clk = K.wallClock(0.23);
  clk.position.set(-5.86, 2.42, -2.2);
  clk.rotation.y = Math.PI / 2;
  g.add(clk);

  const sign = K.hangingSign("BLUE BEAN CAFÉ", "#59f6ff", "#ffb84f", 3.6, 0.7, 2.9);
  K.put(g, sign, 0, 0, -5.1, 0);
  K.put(g, K.plant(1.1), -4.6, 0, -2.6);
  K.put(g, K.plant(1.1), 4.6, 0, -2.6);
  K.put(g, K.plant(1.25), -5.05, 0, 4.55);
  K.put(g, K.plant(1.25), 5.05, 0, 4.55);

  // 后墙手写菜单板（左右各一块）
  wallArt(g, -3.55, 1.55, -5.42, 0, "COFFEE MENU", "Latte 5.5 · Mocha 6 · Tea 4", 1.5, 1.15);
  wallArt(g, 3.55, 1.55, -5.42, 0, "FRESH BAKES", "Croissant · Muffin · Bagel", 1.5, 1.15);

  // 左墙大窗 + 斜射光柱 + 右墙小窗 + 吊灯
  sideWindow(g, -5.86, 1.15, 1.6, Math.PI / 2, 3.4, 1.7, 4, 2, true, 0xfff0d4);
  g.add(K.spotlight(0xfff0d4, 0.5, 1.9, 3.4, 0.13, -3.9, 0.0, 1.4, 0.42));
  sideWindow(g, 5.86, 1.25, 3.5, -Math.PI / 2, 2.5, 1.5, 3, 2, true, 0xfff0d4);
  wallArt(g, 5.86, 1.35, 0.9, -Math.PI / 2, "TODAY'S SPECIAL", "Latte · Mocha · Croissant");
  pendantLamp(g, -2.2, 3.35, 2.6, 0xffd9a0, { cord: 0.5 });
  pendantLamp(g, 2.2, 3.35, 2.6, 0xffd9a0, { cord: 0.5 });
  ceilingRow(g, 3, 9, 3.55, 0xffd9a0, { lights: 0 });

  return {
    spawn: { x: 0, z: 2.6 },
    npc: { x: -0.55, z: -2.05, ry: 0 },
    npcs: [
      { x: -0.55, z: -2.05, ry: 0 },
      { x: 2.35, z: -2.05, ry: 0 }
    ],
    cam: { yaw: 0, pitch: 0.14, dist: 3.0 },
    env: envOf({
      bg: 0x120e0a, fog: [0x1a1109, 9, 34],
      ambient: 0.32, hemi: 0.55, hemiSky: 0xffe8cc, hemiGround: 0x2a2018,
      sun: { color: 0xfff0d6, intensity: 2.2, pos: [-9, 6.5, 3], shadowR: 10, far: 36 },
      post: { bloom: 0.55, radius: 0.55, threshold: 0.8, exposure: 1.02, vignette: 0.86, saturation: 1.05, contrast: 0.34, grain: 0.035 }
    }),
    interact: [
      { x: -0.55, z: -2.35, r: 1.6, label: "吧台 · 向 Emma 点单", act: "talk", npc: 0 },
      { x: 2.35, z: -2.35, r: 1.6, label: "取餐处 · 找 Sam 取餐", act: "talk", npc: 1 }
    ],
    props: [
      {
        name: "cup", step: 1, at: { x: 2.25, z: -3.3, y: 1.06 },
        build: () => {
          const grp = new THREE.Group();
          grp.add(K.cyl(0.055, 0.045, 0.13, M.mat(0xf6f9fc, { roughness: 0.3 }), 0, 12));
          grp.add(K.cyl(0.05, 0.05, 0.03, M.emissiveMat(0xffc978, 0.8), 0.13, 12));
          grp.add(K.cyl(0.062, 0.058, 0.02, M.mat(0x6d4b2f, { roughness: 0.7 }), -0.01, 12));
          return grp;
        }
      },
      { name: "receipt", step: 2, at: { x: 2.5, z: -3.22, y: 1.08 }, build: () => K.box(0.16, 0.005, 0.24, M.mat(0xf4f6f8, { roughness: 0.6 }), 0) }
    ]
  };
};

/* ============================ 快餐店 ============================ */
export const restaurant = ctx => {
  const g = interior(ctx, {
    w: 12, d: 11, h: 3.5, wall: 0xd8c8a8, floorTex: M.TEX.tiles("#d9c7a5", "#8f7b5c", 3),
    ceil: 0x3a2c22, lampColor: 0xffb060, lampIntensity: 42, lampDist: 15, lampAt: [0, 2.8, -1.8]
  });
  K.put(g, K.counter(5.4, 1.02, 0xc94f4f, 0x2c2f38), 0, 0, -3.6);

  const menu = M.makeText("BURGERS · FRIES · SHAKES\nCOMBO MEAL — $8.50", { worldHeight: 1.25, fontSize: 52 });
  menu.position.set(0, 2.55, -4.9);
  g.add(menu);
  // 后墙菜单灯箱
  K.put(g, K.box(4.4, 1.5, 0.08, M.mat(0x1e1a16, { roughness: 0.5 }), 1.9), 0, 0, -5.35);
  K.put(g, M.signPlane("BURGERS · FRIES", 3.8, 0.5, 0xffb84f, "#ffd45a", "#ff5a3c"), 0, 3.05, -4.88);

  for (let i = -1; i <= 1; i++) {
    const x = i * 3.4;
    K.put(g, K.table(1.25, 0.9, 0.74, 0xb83f3f), x, 0, 2.4);
    K.put(g, K.sofa(1.8, 0x4a5a8c), x, 0, 1.45, Math.PI);
    K.put(g, K.sofa(1.8, 0x4a5a8c), x, 0, 3.35, 0);
  }

  // 饮料机：不锈钢柜体 + 四色口味灯牌 + 出液嘴 + 滴水盘 + 杯塔
  const dr = new THREE.Group();
  const mSoda = M.metalMat(0xb8bec6, 0.3);
  const mSodaD = M.mat(0x2b3038, { roughness: 0.45, metalness: 0.35 });
  K.put(dr, K.box(1.4, 1.0, 0.6, mSoda, 0, { cham: 0.025 }), 0, 0, 0);
  K.put(dr, K.box(1.44, 0.06, 0.64, mSodaD, 0), 0, 1.0, 0);
  const flavor = [0xff5a5a, 0xffb54a, 0x59d6ff, 0x7cf08a];
  for (let i = 0; i < 4; i++) {
    const fx = -0.5 + i * 0.33;
    K.put(dr, K.box(0.26, 0.3, 0.04, M.emissiveMat(flavor[i], 0.9), 0, { cham: 0.012 }), fx, 0.62, 0.3);
    K.put(dr, K.lathe([[0.022, 0], [0.028, 0.03], [0.03, 0.07], [0.018, 0.1]], mSodaD, 0, 12), fx, 0, 0.34);
  }
  K.put(dr, K.box(1.3, 0.04, 0.24, mSodaD, 0), 0, 0.25, 0.34);
  for (let i = 0; i < 9; i++) K.put(dr, K.box(0.09, 0.01, 0.18, mSoda, 0), -0.48 + i * 0.12, 0.29, 0.34);
  // 纸杯塔
  for (let i = 0; i < 4; i++) K.put(dr, K.lathe([[0.036, 0], [0.04, 0.012], [0.045, 0.09 + i * 0.012], [0.042, 0.1 + i * 0.012]], M.mat(0xf4f1ea, { roughness: 0.35 }), 0, 12), 1.72, 0, 0.1);
  K.put(g, dr, 4.6, 0, -2.8, -Math.PI / 2);

  // 吊灯
  for (const lx of [-3.4, 0, 3.4]) pendantLamp(g, lx, 3.2, 2.4, 0xffc070, { cord: 0.35, r: 0.26 });
  wallArt(g, -5.86, 1.3, 1.2, Math.PI / 2, "COMBO MENU", "Burger + Fries + Shake");
  ceilingRow(g, 3, 9, 3.45, 0xfff0d0, { lights: 0 });

  return {
    spawn: { x: 0, z: 2.0 }, npc: { x: 0, z: -2.35, ry: 0 },
    cam: { yaw: 0, pitch: 0.14, dist: 3.0 },
    env: envOf({
      bg: 0x140f0c, fog: [0x1b1310, 9, 34],
      ambient: 0.32, hemi: 0.55, hemiSky: 0xffe8d0, hemiGround: 0x2a1e18,
      sun: { color: 0xffe4c0, intensity: 1.9, pos: [6, 8, 5], shadowR: 11, far: 40 },
      post: { bloom: 0.62, radius: 0.55, threshold: 0.78, exposure: 1.02, vignette: 0.86, saturation: 1.08, contrast: 0.35, grain: 0.035 }
    }),
    interact: [
      { x: 0, z: -2.5, r: 1.6, label: "点餐台 · Order", act: "order" },
      { x: 4.6, z: -2.2, r: 1.5, label: "饮料机 · Drinks", act: "drink" }
    ],
    props: [{ name: "tray", step: 2, at: { x: 1.4, z: -3.5, y: 1.05 }, build: () => K.box(0.42, 0.04, 0.32, M.mat(0x8d949c, { roughness: 0.5, metalness: 0.5 }), 0) }]
  };
};

/* ============================ 便利店 ============================ */
export const shop = ctx => {
  const g = interior(ctx, {
    w: 13, d: 11, h: 3.4, wall: 0xe2e6ea, floorTex: M.TEX.tiles("#cfd5da", "#a8b0b8", 4),
    ceil: 0x2c3238, lampColor: 0xeaf6ff, lampIntensity: 46, lampDist: 16, lampAt: [0, 3.0, 0.4],
    dustColor: 0xd8ecff
  });
  for (let i = 0; i < 3; i++) K.put(g, K.shelfPolicy(6, 2.15, 0.7, 0x7c8490, 4), 0, 0, -1.2 + i * 2.4);

  const fr = new THREE.Group();
  K.put(fr, K.box(3.6, 2.2, 0.8, M.mat(0x5a636e, { roughness: 0.4, metalness: 0.3 }), 0));
  K.put(fr, K.box(3.4, 2.0, 0.06, M.glassMat(0xbfe8ff, 0.35), 0.1), 0, 0, 0.44);
  const drinks = [0xff5a5a, 0x5aa8ff, 0x6fe08a, 0xffd45a];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) {
    K.put(fr, K.bottle(drinks[(r + c) % 4] === 0xffd45a ? 0xd8b23c : 0x2f5a3a, 0.2 + (c % 3) * 0.015, [0xe8dcc0, 0xd8d0c0, 0xf0e8d8][(r + c) % 3]), -1.5 + c * 0.42, 0.47 + r * 0.58, 0.22);
  }
  K.put(g, fr, -4.2, 0, 3.2, Math.PI / 2);

  K.put(g, K.counter(3.0, 1.02, 0xd0d4d8, 0x4a5560), 4.4, 0, 2.8, -Math.PI / 2);
  K.put(g, K.cashRegister(), 4.4, 1.02, 2.55, -Math.PI / 2 + 0.1);
  // 条码扫描枪 + 立架
  K.put(g, K.box(0.12, 0.16, 0.03, M.mat(0x22262c, { roughness: 0.45 }), 0), 4.4, 1.02, 3.05, -Math.PI / 2);
  K.put(g, K.box(0.1, 0.02, 0.02, M.emissiveMat(0xff5a5a, 1.2), 0), 4.4, 1.1, 3.055, -Math.PI / 2);
  // 天花荧光灯带
  for (const lz of [-2.4, 0, 2.4]) {
    const strip = K.ceilingStrip(0xeaf8ff, 8.5, 0.16, 1.9);
    strip.position.set(0, 3.36, lz);
    g.add(strip);
  }
  wallArt(g, 6.36, 1.4, 1.2, -Math.PI / 2, "OPEN 24H", "Fresh drinks · Snacks");

  return {
    spawn: { x: 3.4, z: 2.2 }, npc: { x: 4.0, z: 3.2, ry: -Math.PI / 2 },
    cam: { yaw: -Math.PI / 2 + 0.35, pitch: 0.12, dist: 3.2 },
    env: envOf({
      bg: 0x0f1418, fog: [0x141a20, 10, 36],
      ambient: 0.4, hemi: 0.7, hemiSky: 0xf2fbff, hemiGround: 0x2a3038,
      sun: { color: 0xf2f8ff, intensity: 1.8, pos: [4, 10, 6], shadowR: 11, far: 40 },
      post: { bloom: 0.42, radius: 0.5, threshold: 0.85, exposure: 1.0, vignette: 0.82, saturation: 1.04, contrast: 0.3, grain: 0.03 }
    }),
    interact: [
      { x: 4.1, z: 2.9, r: 1.6, label: "收银台 · Checkout", act: "pay" },
      { x: -1.0, z: 2.4, r: 1.7, label: "货架 · Aisle 3", act: "browse" }
    ],
    props: [{ name: "basket", step: 1, at: { x: 2.6, z: 2.9, y: 1.05 }, build: () => K.box(0.36, 0.2, 0.26, M.mat(0x3f6b8c, { roughness: 0.7 }), 0) }]
  };
};

/* ============================ 酒吧 ============================ */
export const pub = ctx => {
  const g = interior(ctx, {
    w: 12, d: 12, h: 3.4, wall: 0x4a4034, floorTex: M.TEX.wood("#5d3a22", "#38220f"),
    ceil: 0x1a140f, lampColor: 0xffb066, lampIntensity: 46, lampDist: 15, lampAt: [0, 2.5, -1.8],
    dustColor: 0xffd8a8, dustCount: 180
  });
  // 吧台后砖墙 + 酒架
  K.put(g, K.wall(11.6, 3.3, M.texMat(0xffffff, M.TEX.brick("#7a4634", "#5a3024"), { roughness: 0.9 }), { t: 0.12 }), 0, 0, -5.55);
  K.put(g, K.counter(6.4, 1.12, 0x4a2f1c, 0x241a12, { rail: true }), 0, 0, -2.9);

  const rnd = M.seeded(99);
  const pal = [0x2f5a3a, 0x6a3a1c, 0x8a6a20, 0x4a2a4a, 0x2a4a6a, 0x7a2a2a];
  // 酒架：三层实木搁板 + 酒瓶（车削瓶身 + 标签环 + 黄铜盖）
  for (let s = 0; s < 3; s++) {
    const sy = 1.16 + s * 0.42;
    K.put(g, K.box(5.6, 0.04, 0.3, M.woodMat(0x2b1f16, { roughness: 0.6 }), sy), 0, 0, -4.4);
    for (let i = 0; i < 9; i++) {
      const col = pal[(rnd() * pal.length) | 0];
      const lab = [0xe8dcc0, 0xd8d0c0, 0xe0c8a0, 0xcfd8d0][(rnd() * 4) | 0];
      K.put(g, K.bottle(col, 0.3 + rnd() * 0.08, lab), -2.35 + i * 0.59 + (rnd() - 0.5) * 0.06, sy + 0.04, -4.42, rnd() * 3);
    }
  }
  for (let i = 0; i < 5; i++) K.put(g, K.stool(0.72, 0x3a2a1c), -2.4 + i * 1.2, 0, -1.7);

  for (const sx of [-4.4, 4.4]) {
    K.put(g, K.table(1.15, 0.95, 0.72, 0x3a2a1c), sx, 0, 3.2);
    K.put(g, K.chair(0x53321f), sx + 1.0 * Math.sign(sx), 0, 3.2, -Math.PI / 2 * Math.sign(sx));
  }

  // 台球桌（木框 + 绿呢 + 袋口 + 黄铜角饰 + 摆球 + 球杆）
  K.put(g, K.poolTable(), 0, 0, 5.2, 0.25);
  // 台球桌上方吊灯 + 光柱
  pendantLamp(g, 0, 3.3, 5.2, 0xffe0a8, { cord: 0.9, r: 0.34, h: 0.22, shadeColor: 0x2a3a2e });
  g.add(K.spotlight(0xffe0a8, 0.25, 1.2, 2.3, 0.14, 0.0, 1.15, 5.2));

  const sign = K.hangingSign("THE OLD OAK", "#ffb84f", "#ff5a8a", 3.2, 0.7, 2.7);
  K.put(g, sign, 0, 0, -5.35, 0);
  pendantLamp(g, -1.8, 3.35, -2.1, 0xffb066, { cord: 0.55 });
  pendantLamp(g, 1.8, 3.35, -2.1, 0xffb066, { cord: 0.55 });
  pointLight(g, 0x6a8cff, 26, 12, -4.0, 2.2, 3.4);
  pointLight(g, 0xff9a5a, 24, 12, 4.4, 2.2, 3.4);

  return {
    spawn: { x: 0, z: 1.6 }, npc: { x: 0, z: -1.85, ry: 0 },
    cam: { yaw: 0, pitch: 0.12, dist: 2.8 },
    env: envOf({
      bg: 0x120e0a, fog: [0x1c140c, 9, 32],
      ambient: 0.24, hemi: 0.4, hemiSky: 0x9a86b8, hemiGround: 0x1c1520,
      sun: { color: 0xffc890, intensity: 1.05, pos: [3, 6.5, 4], shadowR: 10, far: 36 },
      envI: 0.28,
      post: { bloom: 0.86, radius: 0.6, threshold: 0.7, exposure: 1.02, vignette: 0.95, saturation: 1.1, contrast: 0.38, grain: 0.045 }
    }),
    interact: [
      { x: 0, z: -2.0, r: 1.5, label: "吧台 · Order a drink", act: "order" },
      { x: 0, z: 5.2, r: 1.7, label: "台球桌 · Pool table", act: "play" }
    ],
    props: [{ name: "glass", step: 1, at: { x: 0.6, z: -3.0, y: 1.12 }, build: () => K.cyl(0.045, 0.04, 0.16, M.mat(0xe8d8a0, { roughness: 0.25, metalness: 0.2 }), 0, 10) }]
  };
};

/* ============================ 派对 ============================ */
export const party = ctx => {
  const g = interior(ctx, {
    w: 13, d: 13, h: 3.8, wall: 0x2b2438, floorTex: M.TEX.tiles("#3a3550", "#241f36", 3),
    ceil: 0x14101f, lampColor: 0xcf6aff, lampIntensity: 26, lampDist: 13, lampAt: [0, 2.6, 3.0],
    dustColor: 0xd0b0ff, dustCount: 220
  });

  const floor = K.plane(7, 5, M.holoMat(0x8a6aff));
  floor.rotation.x = -Math.PI / 2;
  floor.userData.noMerge = true;
  K.put(g, floor, 0, 0.03, 1.8);

  for (const sx of [-4.6, 4.6]) {
    const sp = new THREE.Group();
    const mCab = M.mat(0x14141a, { roughness: 0.48, metalness: 0.15 });
    const mCone = M.mat(0x23252c, { roughness: 0.62 });
    const mRub = M.mat(0x0c0d10, { roughness: 0.75 });
    K.put(sp, K.box(0.72, 1.92, 0.7, mCab, 0, { cham: 0.04 }), 0, 0, 0);
    K.put(sp, K.box(0.62, 0.62, 0.02, mCab, 0), 0, 0.3, 0.36);
    // 低音（喇叭盆 + 橡胶折环 + 防尘帽）
    const sub = K.lathe([[0.0, 0.03], [0.1, 0.035], [0.2, 0.075], [0.225, 0.05], [0.24, 0.0]], mCone, 0, 24);
    K.put(sp, sub, 0, 0.34, 0.37, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.022, 8, 24), mRub);
    ring.position.set(0, 0.34, 0.39);
    sp.add(ring);
    const capSub = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), mRub);
    capSub.position.set(0, 0.34, 0.42);
    sp.add(capSub);
    // 中音 + 高音
    K.put(sp, K.lathe([[0.0, 0.025], [0.06, 0.03], [0.12, 0.055], [0.135, 0.0]], mCone, 0, 20), 0, 0.92, 0.37);
    const tw = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), M.metalMat(0x9aa3ad, 0.3));
    tw.position.set(0, 1.38, 0.4);
    sp.add(tw);
    // LED 环
    for (const ly of [0.34, 1.12]) {
      const led = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.014, 6, 20), M.emissiveMat(0xff4fd8, 1.6));
      led.position.set(0, ly, 0.365);
      sp.add(led);
    }
    K.put(g, sp, sx, 0, -3.2);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    K.put(g, K.sofa(1.8, 0x4a3870), Math.sin(a) * 4.6, 0, Math.cos(a) * 4.6 + 1.8, a);
  }
  K.put(g, K.counter(4.4, 1.04, 0x2a2340, 0x171325), -4.6, 0, 3.4, Math.PI / 2);

  // 镜球
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 16), M.emissiveMat(0xcf6aff, 2.0, { transparent: true, opacity: 0.7 }));
  ball.position.set(0, 3.1, 1.8);
  const halo = M.makeGlow(0xcf6aff, 2.4, 0.26);
  halo.position.set(0, 3.1, 1.8);
  g.add(ball, halo);

  // 旋转彩色光束
  const beams = [];
  const beamDefs = [
    [0xff4fd8, -0.6, 0.0], [0x59f6ff, 0.7, 2.1], [0xcf6aff, 0.0, -0.8], [0xffd45a, 0.35, 1.1]
  ];
  for (const [col, tilt, phase] of beamDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(0, 3.75, 1.8);
    pivot.userData.noMerge = true;
    const b = M.beam(col, 0.12, 1.5, 4.0, 0.16);
    b.position.y = -2.0;
    b.rotation.z = tilt;
    b.rotation.x = phase * 0.2;
    pivot.add(b);
    pivot.userData.phase = phase;
    pivot.userData.noMerge = true;
    g.add(pivot);
    beams.push(pivot);
  }
  const l1 = pointLight(g, 0xff4fd8, 46, 14, -3.4, 3.0, -2.0);
  const l2 = pointLight(g, 0x59f6ff, 46, 14, 3.4, 3.0, -2.0);
  const l3 = pointLight(g, 0xcf6aff, 30, 12, 0, 2.8, 3.0);

  function update(dt, t) {
    for (const p of beams) {
      const ph = p.userData.phase;
      p.rotation.y = t * (0.9 + ph * 0.25) + ph;
      p.rotation.z = Math.sin(t * 1.1 + ph) * 0.75;
    }
    ball.rotation.y += dt * 0.8;
    ball.rotation.x += dt * 0.35;
    const strobe = 0.78 + 0.22 * Math.sin(t * 9.0);
    l1.intensity = l1.userData.baseIntensity * strobe;
    l2.intensity = l2.userData.baseIntensity * (0.78 + 0.22 * Math.sin(t * 9.0 + 2.1));
    l3.intensity = l3.userData.baseIntensity * (0.8 + 0.2 * Math.sin(t * 4.0 + 1.0));
  }

  return {
    spawn: { x: 0, z: 3.4 }, npc: { x: 0, z: -2.6, ry: 0 },
    cam: { yaw: 0, pitch: 0.14, dist: 3.0 },
    env: envOf({
      bg: 0x0a0812, fog: [0x120c1c, 9, 30],
      ambient: 0.2, hemi: 0.32, hemiSky: 0x9a7aff, hemiGround: 0x120c1a,
      sun: { color: 0x9a7aff, intensity: 0.85, pos: [4, 8, 5], shadowR: 12, far: 40 },
      post: { bloom: 0.95, radius: 0.62, threshold: 0.65, exposure: 1.02, vignette: 0.98, saturation: 1.16, contrast: 0.4, grain: 0.045 }
    }),
    interact: [
      { x: 0, z: -2.7, r: 1.7, label: "沙发区 · Chat here", act: "chat" },
      { x: -3.2, z: 3.4, r: 1.6, label: "吧台 · Get a drink", act: "order" }
    ],
    props: [{ name: "cup", step: 1, at: { x: -3.2, z: 3.4, y: 1.04 }, build: () => K.cyl(0.05, 0.045, 0.14, M.emissiveMat(0x59f6ff, 0.4, { transparent: true, opacity: 0.8 }), 0, 10) }],
    update
  };
};

/* ============================ 出租屋 ============================ */
export const room = ctx => {
  const g = interior(ctx, {
    w: 8, d: 8, h: 2.9, wall: 0xd9d2c6, floorTex: M.TEX.wood("#8a6a48", "#5a4128"),
    ceil: 0x3a342c, lampColor: 0xffe0b0, lampIntensity: 26, lampDist: 10, lampAt: [2.4, 1.7, 1.6],
    dustColor: 0xffe8c8, dustCount: 120
  });

  // 床（木床架 + 床头板 + 倒角床垫 + 被子翻边 + 枕头）
  K.put(g, K.bed(1.5, 2.05), -2.4, 0, -1.6, Math.PI / 2);

  // 衣柜（木纹 + 双门缝 + 黄铜把手 + 顶檐）+ 书桌
  K.put(g, K.wardrobe(1.3, 2.1, 0.6, 0x7a5a3c), 2.6, 0, -2.62);
  K.put(g, K.table(1.2, 0.6, 0.74, 0x7a5a3c), 2.4, 0, 1.6, -0.4);
  // 台灯
  const lampBase = K.cyl(0.1, 0.13, 0.04, M.metalMat(0x9a8a6a, 0.4), 0, 14);
  K.put(g, lampBase, 2.85, 0.74, 1.45);
  K.put(g, K.cyl(0.02, 0.02, 0.32, M.metalMat(0x9a8a6a, 0.4), 0, 8), 2.85, 0.78, 1.45);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.2, 16, 1, true), M.emissiveMat(0xffd9a0, 0.95, { side: THREE.DoubleSide }));
  K.put(g, shade, 2.85, 1.2, 1.45);
  const lampGlow = M.makeGlow(0xffd9a0, 0.52, 0.22);
  K.put(g, lampGlow, 2.85, 1.05, 1.45);
  // 书架
  K.put(g, K.shelfPolicy(1.8, 1.9, 0.32, 0x6a5138, 4), 1.4, 0, -2.05, Math.PI);
  // 地毯
  const rug = K.carpet(2.2, 1.6, 0x7a4a52, 0.014);
  rug.position.set(0.2, 0.014, 0.6);
  g.add(rug);

  // 左墙夜色窗（落地城市夜景）
  const win = sideWindow(g, -3.86, 1.1, 2.2, Math.PI / 2, 2.0, 1.4, 6, 4, true, 0xffffff);
  win.rotation.y = Math.PI / 2;
  // 用夜景城市贴图替换天光
  const nightMat = new THREE.MeshBasicNodeMaterial({ map: M.TEX.cityWindows(6, 4, true), side: THREE.DoubleSide });
  nightMat.userData.__sharedMat = true;
  const nightGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.4), nightMat);
  nightGlass.position.set(-3.82, 1.8, 2.2);
  nightGlass.rotation.y = Math.PI / 2;
  g.add(nightGlass);
  wallArt(g, 3.86, 1.3, 1.6, -Math.PI / 2, "RENTAL GUIDE", "Move in · Utilities · Rules", 1.0, 1.3);

  return {
    spawn: { x: 1.4, z: 1.2 }, npc: { x: 1.6, z: -1.4, ry: -0.6 },
    cam: { yaw: 0.3, pitch: 0.12, dist: 3.0 },
    env: envOf({
      bg: 0x100f12, fog: [0x15161a, 7, 26],
      ambient: 0.28, hemi: 0.42, hemiSky: 0xffe6c8, hemiGround: 0x241c18,
      sun: { color: 0xffd9ac, intensity: 1.15, pos: [-6, 5, 5], shadowR: 7, far: 28 },
      post: { bloom: 0.66, radius: 0.55, threshold: 0.76, exposure: 1.02, vignette: 0.9, saturation: 1.06, contrast: 0.34, grain: 0.04 }
    }),
    interact: [
      { x: 1.6, z: 2.0, r: 1.4, label: "书桌 · Desk", act: "read" },
      { x: -2.4, z: -1.6, r: 1.5, label: "床 · Bed", act: "rest" }
    ],
    props: [{ name: "lease", step: 1, at: { x: 1.6, z: 2.0, y: 0.74 }, build: () => K.box(0.2, 0.01, 0.28, M.mat(0xf4f6f8, { roughness: 0.6 }), 0) }]
  };
};

/* ============================ 诊所 ============================ */
export const clinic = ctx => {
  const g = interior(ctx, {
    w: 10, d: 10, h: 3.2, wall: 0xe4eef4, floorTex: M.TEX.tiles("#eaf4f8", "#bcd4de", 5),
    ceil: 0xd2dce2, lampColor: 0xeaf8ff, lampIntensity: 40, lampDist: 14, lampAt: [0, 2.8, 0],
    dustColor: 0xd8f0ff, dustCount: 130
  });

  // 检查床：镀铬四脚 + 床架 + 软包床垫 + 枕头 + 卷纸
  const bed = new THREE.Group();
  const mChrome = M.metalMat(0xc5ced4, 0.3);
  const mPad = M.leatherMat(0xf2f7fa, { roughness: 0.5 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    K.put(bed, K.tube([
      new THREE.Vector3(sx * 0.38, 0.54, sz * 0.86),
      new THREE.Vector3(sx * 0.38, 0.2, sz * 0.9),
      new THREE.Vector3(sx * 0.4, 0.03, sz * 0.86),
      new THREE.Vector3(sx * 0.46, 0.02, sz * 0.84)
    ], 0.022, mChrome, 8));
  }
  K.put(bed, K.box(0.9, 0.08, 2.0, M.mat(0xbcc8d0, { roughness: 0.45, metalness: 0.3 }), 0.5, { cham: 0.02 }));
  K.put(bed, K.box(0.86, 0.11, 1.94, mPad, 0.58, { cham: 0.035 }));
  const pillow = K.box(0.52, 0.09, 0.3, M.leatherMat(0xffffff, { roughness: 0.6 }), 0, { cham: 0.04 });
  pillow.position.set(0, 0.72, -0.74);
  bed.add(pillow);
  K.put(bed, K.cyl(0.075, 0.075, 0.56, M.mat(0xf6f8fa, { roughness: 0.8 }), 0, 14), 0, 0.7, 0.72);
  K.put(g, bed, -2.6, 0, 0.4);

  K.put(g, K.shelfPolicy(2.6, 1.9, 0.5, 0xdde6ec, 4), 2.8, 0, -3.4, Math.PI);
  K.put(g, K.box(1.1, 0.8, 0.08, M.mat(0x1c2430, { roughness: 0.3 }), 1.6), 1.6, 0, -3.0);
  const screen = K.plane(1.0, 0.72, M.holoMat(0x6ff0d0));
  screen.userData.noMerge = true;
  K.put(g, screen, 1.6, 2.0, -2.94);
  K.put(g, K.chair(0x8f9aa4), 0.7, 0, 1.6, Math.PI);
  K.put(g, K.chair(0x8f9aa4), -0.7, 0, 1.6, Math.PI);
  K.put(g, K.box(0.3, 0.24, 0.24, M.emissiveMat(0x9ff2ff, 0.7), 1.0), -2.6, 0, 2.0);
  K.put(g, K.box(1.6, 0.05, 0.5, M.metalMat(0xc5ced4, 0.35), 1.0), 2.6, 0, -1.4);
  ceilingRow(g, 2, 6, 3.1, 0xf0fbff, { lights: 0, size: 0.5 });
  for (const lz of [-2, 1.6]) {
    const strip = K.ceilingStrip(0xf2fbff, 5.2, 0.18, 0.95);
    strip.position.set(0, 3.14, lz);
    g.add(strip);
  }
  wallArt(g, 0, 1.5, -4.86, 0, "HEALTH FIRST", "Walk-in clinic · Hours 8:00–20:00", 1.6, 1.1);

  return {
    spawn: { x: 0, z: 2.6 }, npc: { x: 0, z: -1.9, ry: 0 },
    cam: { yaw: 0, pitch: 0.1, dist: 3.0 },
    env: envOf({
      bg: 0x0d1216, fog: [0x121a1f, 9, 32],
      ambient: 0.26, hemi: 0.52, hemiSky: 0xf4fbff, hemiGround: 0x3a444c,
      sun: { color: 0xf4faff, intensity: 1.2, pos: [5, 9, 6], shadowR: 9, far: 34 },
      post: { bloom: 0.28, radius: 0.5, threshold: 0.9, exposure: 0.9, vignette: 0.8, saturation: 1.02, contrast: 0.28, grain: 0.025 }
    }),
    interact: [
      { x: 0, z: -2.0, r: 1.6, label: "问诊台 · Consultation", act: "describe" },
      { x: -2.6, z: 0.4, r: 1.5, label: "检查床 · Examination", act: "examine" }
    ],
    props: [{ name: "note", step: 2, at: { x: 0.7, z: -2.4, y: 1.0 }, build: () => K.box(0.18, 0.01, 0.26, M.mat(0xf6f8fa, { roughness: 0.5 }), 0) }]
  };
};

/* ============================ 酒店大堂 ============================ */
export const hotel = ctx => {
  const g = interior(ctx, {
    w: 14, d: 13, h: 4.6, wall: 0xcfc6b6, floorTex: M.TEX.marble("#e8e6e2", "#a49c90"),
    floorColor: 0xffffff, texOpts: { tileSize: 4, roughness: 0.26, metalness: 0.22 },
    ceil: 0x3a332a, lampColor: 0xffe0a8, lampIntensity: 52, lampDist: 17, lampAt: [0, 3.6, -1.2],
    dustColor: 0xffe8c0, dustCount: 200
  });

  // 前台：大理石台面 + 木柜体 + 一体机 + 黄铜服务铃
  K.put(g, K.counter(5.6, 1.15, 0xb08a5c, 0x5a4a38, { top: "marble" }), 0, 0, -4.0);
  K.put(g, K.monitor(0.56, 0.34, 0x9fd8ff), 2.0, 1.15, -3.96, -0.12);
  const bell = new THREE.Group();
  const mBrass = M.metalMat(0xc9a13c, 0.26);
  K.put(bell, K.lathe([[0.11, 0], [0.115, 0.012], [0.105, 0.02], [0.06, 0.028]], mBrass, 0, 20), 0, 0, 0, 0);
  K.put(bell, K.lathe([[0.085, 0.02], [0.08, 0.05], [0.055, 0.085], [0.022, 0.1], [0.018, 0.125], [0.028, 0.135]], mBrass, 0, 20), 0, 0, 0, 0);
  K.put(g, bell, -0.9, 1.15, -3.72);
  K.put(g, K.cyl(0.28, 0.3, 0.7, M.mat(0x8a4a3a, { roughness: 0.55 }), 0, 16), 3.0, 0, -1.6);

  // 大理石柱：柱础 + 柱身 + 柱头
  const mCol = M.mat(0xdad4c8, { roughness: 0.5 });
  for (const sx of [-5.4, 5.4]) {
    K.put(g, K.lathe([[0.5, 0], [0.5, 0.1], [0.42, 0.22], [0.34, 0.3], [0.32, 0.42], [0.31, 0.9]], mCol, 0, 22), sx, 0, 1.4);
    K.put(g, K.lathe([[0.31, 0.9], [0.32, 4.1], [0.36, 4.26], [0.46, 4.36], [0.52, 4.42], [0.52, 4.5]], mCol, 0, 22), sx, 0, 1.4);
    K.put(g, K.cyl(0.335, 0.335, 0.08, M.metalMat(0xc9a13c, 0.32), 0, 20), sx, 0.95, 1.4);
    K.put(g, K.cyl(0.34, 0.34, 0.07, M.metalMat(0xc9a13c, 0.32), 0, 20), sx, 4.02, 1.4);
  }

  // 水晶吊灯（多层光球 + 光环 + 大光晕）
  const chand = new THREE.Group();
  K.put(chand, K.cyl(0.06, 0.06, 0.9, M.metalMat(0xc8b070, 0.3), 0.35, 10), 0, 0, 0);
  K.put(chand, K.cyl(0.85, 0.45, 0.18, M.emissiveMat(0xffe8b0, 1.5), 0, 24), 0, 0, 0);
  K.put(chand, K.cyl(0.55, 0.3, 0.14, M.emissiveMat(0xffedc4, 1.7), 0.22, 20), 0, 0, 0);
  const dropMat = M.emissiveMat(0xfff2cc, 1.8, { roughness: 0.1, metalness: 0.6 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const d = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 0), dropMat);
    d.position.set(Math.cos(a) * 0.62, -0.12 - (i % 3) * 0.1, Math.sin(a) * 0.62);
    chand.add(d);
  }
  K.put(g, chand, 0, 4.15, 0.6);
  const chGlow = M.makeGlow(0xffe8b0, 3.0, 0.2);
  K.put(g, chGlow, 0, 4.0, 0.6);
  // 传统沙发区 + 地毯 + 茶几
  const carpetMat = M.TEX.carpet("#6a2f38");
  const rug = K.floor(5.6, 4.0, carpetMat, 0xffffff, { tileSize: 2, roughness: 0.95 });
  rug.position.set(0, 0.016, 3.9);
  g.add(rug);
  K.put(g, K.sofa(2.4, 0x4a5a7a), -3.6, 0, 3.6, 0.5);
  K.put(g, K.sofa(2.4, 0x4a5a7a), 3.6, 0, 3.6, -0.5);
  K.put(g, K.table(1.1, 1.1, 0.5, 0x8a6a48, { glass: true }), 0, 0, 4.2);
  K.put(g, K.plant(1.4), -6.0, 0, -2.0);
  K.put(g, K.plant(1.4), 6.0, 0, -2.0);
  wallArt(g, 0, 1.7, -6.36, 0, "GRAND HOTEL", "Reception · Check-in · Concierge", 2.0, 1.4);
  for (const lx of [-4, 0, 4]) pendantLamp(g, lx, 4.5, -1.4, 0xffe0a8, { cord: 0.45, r: 0.3, h: 0.26, shadeColor: 0x4a3a22 });
  ceilingRow(g, 4, 12, 4.54, 0xffe8b0, { lights: 0, size: 0.5 });

  return {
    spawn: { x: 0, z: 2.6 }, npc: { x: 0, z: -2.9, ry: 0 },
    cam: { yaw: 0, pitch: 0.14, dist: 3.4 },
    env: envOf({
      bg: 0x121016, fog: [0x191720, 11, 44],
      ambient: 0.34, hemi: 0.55, hemiSky: 0xfff0dc, hemiGround: 0x2a241e,
      sun: { color: 0xffe8c6, intensity: 1.9, pos: [7, 10, 6], shadowR: 13, far: 46 },
      post: { bloom: 0.72, radius: 0.58, threshold: 0.76, exposure: 1.02, vignette: 0.86, saturation: 1.08, contrast: 0.34, grain: 0.035 }
    }),
    interact: [
      { x: 0, z: -3.0, r: 1.7, label: "前台 · Check-in", act: "checkin" },
      { x: 0, z: 4.2, r: 1.6, label: "休息区 · Lounge", act: "wait" }
    ],
    props: [
      { name: "keycard", step: 1, at: { x: 0.9, z: -3.9, y: 1.16 }, build: () => K.box(0.09, 0.006, 0.14, M.emissiveMat(0x9fd8ff, 0.6), 0) },
      { name: "luggage", step: 3, at: { x: -1.2, z: 2.6, y: 0 }, build: () => K.cyl(0.3, 0.32, 0.72, M.mat(0x8a4a3a, { roughness: 0.55 }), 0, 16) }
    ]
  };
};

/* ============================ 办公室 / 面试间 ============================ */
export const office = ctx => {
  const g = interior(ctx, {
    w: 12, d: 11, h: 3.4, wall: 0xe4e8ec, floorTex: M.TEX.carpet("#2f3d52"),
    ceil: 0x2f343c, lampColor: 0xeaf2ff, lampIntensity: 40, lampDist: 15, lampAt: [0, 2.8, 1.0],
    dustColor: 0xd8e8ff, dustCount: 140
  });

  K.put(g, K.table(3.4, 1.5, 0.75, 0x8a7a62), 0, 0, 1.4);
  for (let i = 0; i < 3; i++) {
    K.put(g, K.chair(0x3a4552), -1.2 + i * 1.2, 0, 0.2, Math.PI);
    K.put(g, K.chair(0x3a4552), -1.2 + i * 1.2, 0, 2.6, 0);
  }

  K.put(g, K.box(3.2, 1.7, 0.06, M.mat(0xf6f8fa, { roughness: 0.35 }), 0.75), 0, 0, -4.9);
  const board = K.plane(3.0, 1.5, M.holoMat(0x9fd8ff));
  board.userData.noMerge = true;
  K.put(g, board, 0, 1.6, -4.86);

  for (const sx of [-4.4, 4.4]) {
    K.put(g, K.table(1.4, 0.7, 0.74, 0x9a8a72), sx, 0, -2.4, Math.PI / 2 * Math.sign(sx));
    K.put(g, K.monitor(0.56, 0.34, 0x8fd0ff), sx, 0.74, -2.4 - 0.06 * Math.sign(sx), Math.PI / 2 * Math.sign(sx));
    const kb = K.box(0.42, 0.022, 0.15, M.mat(0x22262c, { roughness: 0.5 }), 0, { cham: 0.008 });
    kb.position.set(sx, 0.751, -2.4 + 0.22 * Math.sign(sx) * 0);
    kb.rotation.y = Math.PI / 2 * Math.sign(sx);
    g.add(kb);
  }
  K.put(g, K.plant(1.3), -5.2, 0, 4.4);
  K.put(g, K.plant(1.3), 5.2, 0, 4.4);

  // 侧墙落地夜景窗
  for (const sx of [-1, 1]) {
    const win = sideWindow(g, sx * 5.86, 0.95, 2.4, -Math.PI / 2 * sx, 3.6, 2.0, 8, 4, true, 0xffffff);
    const nightMat = new THREE.MeshBasicNodeMaterial({ map: M.TEX.cityWindows(8, 4, true), side: THREE.DoubleSide });
    nightMat.userData.__sharedMat = true;
    const nightGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.0), nightMat);
    nightGlass.position.set(sx * 5.82, 1.95, 2.4);
    nightGlass.rotation.y = Math.PI / 2 * sx;
    g.add(nightGlass);
  }
  // 会议桌上方的线性吊灯
  const bar = new THREE.Group();
  K.put(bar, K.box(2.6, 0.06, 0.14, M.emissiveMat(0xeef6ff, 1.7), 0));
  const bGlow = M.makeGlow(0xdff0ff, 2.6, 0.3);
  bar.add(bGlow);
  K.put(bar, K.box(0.02, 0.85, 0.02, M.mat(0x1c2026, { roughness: 0.6 }), 0.85), -0.9, 0, 0);
  K.put(bar, K.box(0.02, 0.85, 0.02, M.mat(0x1c2026, { roughness: 0.6 }), 0.85), 0.9, 0, 0);
  K.put(g, bar, 0, 2.6, 1.4);
  ceilingRow(g, 3, 9, 3.32, 0xf4fbff, { lights: 0, size: 0.45 });

  return {
    spawn: { x: 0, z: 3.6 }, npc: { x: 0, z: -2.4, ry: Math.PI },
    cam: { yaw: 0, pitch: 0.14, dist: 3.0 },
    env: envOf({
      bg: 0x0e1114, fog: [0x141a1f, 9, 36],
      ambient: 0.36, hemi: 0.58, hemiSky: 0xdcecff, hemiGround: 0x262c36,
      sun: { color: 0xdbe8ff, intensity: 1.55, pos: [7, 9, 5], shadowR: 11, far: 40 },
      post: { bloom: 0.5, radius: 0.55, threshold: 0.82, exposure: 1.0, vignette: 0.85, saturation: 1.04, contrast: 0.32, grain: 0.03 }
    }),
    interact: [
      { x: 0, z: -2.5, r: 1.7, label: "面试官 · Interview", act: "interview" },
      { x: 0, z: -4.4, r: 1.5, label: "白板 · Whiteboard", act: "present" }
    ],
    props: [{ name: "resume", step: 1, at: { x: 0, z: 1.4, y: 0.75 }, build: () => K.box(0.2, 0.01, 0.28, M.mat(0xf6f8fa, { roughness: 0.5 }), 0) }]
  };
};
