/* =====================================================================
 * EnglishVerse · 室外主题场景（程序化生成）
 * 街头问路（雨后湿路 + 解析天空 + 雨丝）/ 海滩度假（TSL 动态海面）/ 机场航站楼（夜航站楼）
 * 光照由 engine.applyEnv(env) 统一驱动
 * ===================================================================== */

import * as THREE from "three/webgpu";
import * as M from "../materials.js";
import * as K from "../kit.js";

function envOf(o = {}) {
  const rawSun = o.sun ?? { color: 0xfff0d6, intensity: 2.3, pos: [8, 12, -9], shadowR: 22, far: 90 };
  // 太阳直射收敛到 0.72 倍，配合更高的环境光/半球光做柔和漫反射（避免过曝白斑）
  const sun = rawSun ? { ...rawSun, intensity: (rawSun.intensity ?? 2.3) * 0.72 } : rawSun;
  return {
    bg: o.bg ?? 0x2a6cb4,
    fog: o.fog ?? [0x8fa8bc, 26, 110],
    ambient: (o.ambient ?? 0.36) * 1.05,
    hemi: (o.hemi ?? 0.75) * 0.98,
    hemiSky: o.hemiSky ?? 0xd4eaff,
    hemiGround: o.hemiGround ?? 0x4a4438,
    sun,
    envI: (o.envI ?? 0.68) * 1.06,
    post: o.post ?? { bloom: 0.3, radius: 0.55, threshold: 0.9, exposure: 1.0, vignette: 0.8, saturation: 1.06, contrast: 0.3, grain: 0.028 }
  };
}

/* 室外场景的行走边界（矩形夹取），避免玩家走出场景外 */
function rect(x0, x1, z0, z1) {
  return (x, z) => ({
    x: Math.max(x0, Math.min(x1, x)),
    z: Math.max(z0, Math.min(z1, z))
  });
}

/* 统一材质亮窗建筑（减少材质种类，便于静态合并） */
function streetBuilding(w, h, d, tone = 0x3a4150, warm = false) {
  const g = new THREE.Group();
  g.add(K.box(w, h, d, M.mat(tone, { roughness: 0.78 }), 0));
  const glowMat = new THREE.MeshBasicNodeMaterial({ map: K.windowsTex(5, 5, warm), color: 0xffffff, side: THREE.DoubleSide });
  glowMat.userData.__sharedMat = true;
  const mk = (ww) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ww, h * 0.82), glowMat);
    m.position.y = h * 0.52;
    return m;
  };
  const a = mk(w * 0.86); a.position.z = d / 2 + 0.03; g.add(a);
  const b = mk(w * 0.86); b.position.z = -d / 2 - 0.03; b.rotation.y = Math.PI; g.add(b);
  const c = mk(d * 0.86); c.position.x = w / 2 + 0.03; c.rotation.y = -Math.PI / 2; g.add(c);
  const e = mk(d * 0.86); e.position.x = -w / 2 - 0.03; e.rotation.y = Math.PI / 2; g.add(e);
  const top = K.box(w * 0.9, 0.18, d * 0.9, M.mat(M.shadeM(tone, -0.1), { roughness: 0.9 }), h);
  g.add(top);
  const beacon = M.makeGlow(0xff3b3b, 1.6, 0.65);
  beacon.position.set(0, h + 0.7, 0);
  g.add(beacon);
  return g;
}

/* ============================ 街头问路 ============================ */
export const street = ctx => {
  const g = ctx.parent;
  const sky = M.skyDome({
    top: 0x1a5ec0, mid: 0x6fb0e6, bottom: 0xf0e2cc, radius: 280,
    sun: { dir: [0.55, 0.6, -0.35], color: 0xfff0d0, intensity: 1.15, disc: 2200 },
    clouds: 0.6, cloudColor: 0xffffff, cloudShade: 0x9fb0cc, cloudScale: 1.5, cloudSpeed: 0.7
  });
  g.add(sky);

  // 雨后湿路面（TSL 水洼 + 涟漪 + 低粗糙度高光）
  const road = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), M.wetMat(M.TEX.asphalt("#3e4248"), {
    wetness: 0.52, tile: 0.14, puddleColor: 0x86aad4, skyTint: 0xbcd8ff, ripple: 1.0
  }));
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  g.add(road);

  // 车道中线 + 边线 + 斑马线
  const paint = M.mat(0xe8e2c0, { roughness: 0.55 });
  for (let i = 0; i < 14; i++) {
    const dash = K.box(0.22, 0.012, 1.8, paint, 0);
    K.put(g, dash, 0, 0.012, -22 + i * 3.4);
  }
  for (const sx of [-1, 1]) {
    const edge = K.box(0.34, 0.012, 46, M.mat(0xd8d2b8, { roughness: 0.7 }), 0);
    K.put(g, edge, sx * 6.4, 0.012, 0);
  }
  for (let i = 0; i < 7; i++) {
    const stripe = K.box(0.5, 0.012, 2.6, paint, 0);
    K.put(g, stripe, -3.0 + i * 1.0, 0.014, 4.5);
  }

  // 人行道（抬高路缘）
  for (const sx of [-1, 1]) {
    const walk = K.box(5.6, 0.2, 46, M.texMat(0xffffff, M.TEX.concrete("#9a9a94"), { roughness: 0.82 }), 0);
    K.put(g, walk, sx * 10.4, 0, 0);
    const kerb = K.box(0.3, 0.24, 46, M.mat(0xb8b6ae, { roughness: 0.8 }), 0);
    K.put(g, kerb, sx * 7.5, 0, 0);
  }

  // 两侧楼房
  const rnd = M.seeded(2028);
  for (let i = 0; i < 7; i++) {
    const z = -24 + i * 8;
    const w = 9 + rnd() * 3, h = 12 + rnd() * 14;
    const b = streetBuilding(w, h, 8, new THREE.Color().setHSL(0.6, 0.12, 0.16 + rnd() * 0.1).getHex(), false);
    K.put(g, b, -15.0, 0, z + rnd() * 2, Math.PI / 2);
    const b2 = streetBuilding(w * 0.9, h * 0.82, 8, new THREE.Color().setHSL(0.58, 0.1, 0.18 + rnd() * 0.1).getHex(), true);
    K.put(g, b2, 15.0, 0, z + rnd() * 2, -Math.PI / 2);
  }
  // 行道树 / 路灯 / 车辆 / 行人
  for (const [x, z] of [[-9.2, -8], [9.2, -3], [-9.2, 6], [9.2, 10], [-9.2, -18], [9.2, -16]]) K.put(g, K.tree(4.6), x, 0.2, z);
  for (const [x, z] of [[-8.0, -13], [8.0, -7], [-8.0, 1], [8.0, 4], [-8.0, 14], [8.0, 15]]) K.put(g, K.lampPost(0xfff0c0, 4.4), x, 0.2, z);
  K.put(g, K.car(0xb8452f), 3.4, 0.02, 8.5, Math.PI / 2);
  K.put(g, K.car(0x2f5db8), -3.4, 0.02, -11, -Math.PI / 2);
  K.put(g, K.car(0x2f7a5a), 3.4, 0.02, -19, Math.PI / 2);
  const p1 = K.passerby([3]); K.put(g, p1, 9.0, 0.2, -2, 1.6);
  const p2 = K.passerby([7]); K.put(g, p2, -9.0, 0.2, 8, -1.2);
  const p3 = K.passerby([11]); K.put(g, p3, 9.4, 0.2, 14, 2.4);

  // 路牌 + 候车亭
  const sign = K.billboard("British Museum  ➜", 2.4, 0.7, "#101828", "#ffe08a", 2.6);
  K.put(g, sign, 9.4, 0.2, -8, -Math.PI / 2 + 0.3);
  const shelter = new THREE.Group();
  K.put(shelter, K.box(3.4, 0.12, 1.4, M.metalMat(0x4a525c, 0.4), 2.5));
  K.put(shelter, K.box(0.1, 2.5, 0.1, M.metalMat(0x4a525c, 0.4)), -1.6, 0, -0.55);
  K.put(shelter, K.box(0.1, 2.5, 0.1, M.metalMat(0x4a525c, 0.4)), 1.6, 0, -0.55);
  const shGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.2), M.glassMat(0xbfe0ff, 0.22));
  shGlass.position.set(0, 1.35, -0.55);
  shGlass.userData.noMerge = true;
  shelter.add(shGlass);
  K.put(shelter, K.box(1.6, 0.08, 0.4, M.mat(0x6a5a48, { roughness: 0.7 }), 0.45), 0, 0, -0.2);
  K.put(g, shelter, -9.2, 0.2, 3.5, Math.PI / 2);

  g.add(K.skyline(12, 82, false));
  // 细雨
  const rain = M.weather(650, 34, 0xd8e8ff, "rain");
  rain.position.y = 0;
  g.add(rain);
  g.add(M.dust(160, 22, 0xfff4e0));

  return {
    spawn: { x: -1.6, z: 1.4 }, npc: { x: 1.6, z: -1.2, ry: -2.2 },
    cam: { yaw: 0.2, pitch: 0.12, dist: 3.4 },
    bounds: rect(-11.2, 11.2, -21.5, 21.5),
    env: envOf({
      bg: 0x6a9bd0, fog: [0xa8c4dc, 28, 120],
      ambient: 0.42, hemi: 0.82, hemiSky: 0xcfe8ff, hemiGround: 0x4a4438,
      sun: { color: 0xfff0d6, intensity: 2.3, pos: [8, 12, -9], shadowR: 22, far: 90 },
      post: { bloom: 0.52, radius: 0.55, threshold: 0.84, exposure: 1.04, vignette: 0.84, saturation: 1.08, contrast: 0.32, grain: 0.03 }
    }),
    interact: [
      { x: 1.6, z: -1.2, r: 1.7, label: "问路 · Ask directions", act: "ask" },
      { x: 9.6, z: -6, r: 1.8, label: "路牌 · Street sign", act: "read" }
    ],
    props: [{ name: "map", step: 2, at: { x: 0.4, z: 0.6, y: 1.2 }, build: () => { const p = K.plane(0.3, 0.42, M.emissiveMat(0x9fe8ff, 0.7)); p.rotation.x = -0.7; return p; } }]
  };
};

/* 海鸥（合并静态） */
function gull() {
  const g = new THREE.Group();
  const m = M.mat(0xf4f6f8, { roughness: 0.7 });
  const wingL = K.box(0.9, 0.04, 0.28, m); K.put(g, wingL, -0.5, 0, 0, 0); wingL.rotation.z = 0.25;
  const wingR = K.box(0.9, 0.04, 0.28, m); K.put(g, wingR, 0.5, 0, 0, 0); wingR.rotation.z = -0.25;
  const body = K.box(0.5, 0.1, 0.16, M.mat(0xe8ecf0, { roughness: 0.7 })); g.add(body);
  return g;
}

/* ============================ 海滩 ============================ */
export const beach = ctx => {
  const g = ctx.parent;
  const sky = M.skyDome({
    top: 0x0f52b0, mid: 0x5fb0e8, bottom: 0xffe8c8, radius: 300,
    sun: { dir: [0.45, 0.44, -0.58], color: 0xfff4dc, intensity: 1.3, disc: 2600 },
    clouds: 0.42, cloudColor: 0xffffff, cloudShade: 0xa8bcd8, cloudScale: 1.2, cloudSpeed: 0.5
  });
  g.add(sky);

  // 沙滩
  const sand = K.floor(64, 38, M.TEX.sand(), 0xffffff, { tileSize: 6, roughness: 0.95 });
  K.put(g, sand, 0, 0, 9);

  // TSL 动态海面（波法线 + 菲涅尔 + 太阳闪烁 + 岸边泡沫）
  const seaMat = M.waterMat({
    deep: 0x0a4a7a, shallow: 0x35a7c6, horizon: 0xd4eeff, sunColor: 0xfff0c8,
    sunDir: [0.45, 0.44, -0.58], foam: 0.95, shoreZ: -8.0, waveScale: 0.5, speed: 1.0
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(260, 130), seaMat);
  sea.rotation.x = -Math.PI / 2;
  K.put(g, sea, 0, -0.14, -52);
  const shallowMat = M.waterMat({
    deep: 0x1d7fa0, shallow: 0x7fd4dc, horizon: 0xe4f6ff, sunColor: 0xfff0c8,
    sunDir: [0.45, 0.44, -0.58], foam: 0.7, shoreZ: -9.5, waveScale: 0.95, speed: 1.35
  });
  const shallow = new THREE.Mesh(new THREE.PlaneGeometry(64, 8), shallowMat);
  shallow.rotation.x = -Math.PI / 2;
  K.put(g, shallow, 0, -0.07, -7.2);

  // 遮阳伞 + 躺椅
  for (const [x, ry] of [[-3.4, 0], [3.4, 0.2]]) {
    const um = new THREE.Group();
    K.put(um, K.cyl(0.05, 0.06, 2.3, M.metalMat(0xcfc6b0, 0.4), 0, 10), 0, 0, 0);
    const can = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.5, 12), M.mat(ry ? 0xd85a5a : 0x59a0d8, { roughness: 0.7 }));
    can.position.y = 2.4;
    um.add(can);
    K.put(um, K.box(0.7, 0.24, 1.9, M.mat(0xe8d8b0, { roughness: 0.8 }), 0.2), 1.1, 0, 0, Math.PI / 2);
    K.put(um, K.box(0.74, 0.1, 0.9, M.mat(ry ? 0xd85a5a : 0x59a0d8, { roughness: 0.85 }), 0.36), 2.05, 0, 0.0, Math.PI / 2);
    const sh = M.contactShadow(2.4, 0.42);
    sh.position.set(0, 0.02, 0);
    um.add(sh);
    K.put(g, um, x, 0, 0.6, ry * 3);
  }

  // 棕榈树
  for (const [x, z] of [[-9, -2], [-13, 5], [11, -3], [16, 6]]) {
    const t = new THREE.Group();
    const trunk = K.cyl(0.13, 0.2, 3.6, M.mat(0x7a5a3a, { roughness: 0.85 }), 0, 10);
    t.add(trunk);
    t.rotation.z = (x > 0 ? -1 : 1) * 0.12;
    const rnd = M.seeded(11 + x);
    for (let i = 0; i < 8; i++) {
      const fr = new THREE.Mesh(new THREE.ConeGeometry(0.18, 2.5, 5), M.mat(0x3f8a44, { roughness: 0.8 }));
      const a = (i / 8) * Math.PI * 2;
      fr.position.set(Math.cos(a) * 0.55, 3.65, Math.sin(a) * 0.55);
      fr.rotation.set(Math.sin(a) * 1.1, a, -Math.cos(a) * 1.1 + 0.3 + rnd() * 0.3);
      t.add(fr);
    }
    K.put(g, t, x, 0, z);
  }

  // 排球网
  const net = new THREE.Group();
  K.put(net, K.box(0.08, 2.0, 0.08, M.mat(0x2b2f36, { roughness: 0.5 }), 0), -1.1, 0, 0);
  K.put(net, K.box(0.08, 2.0, 0.08, M.mat(0x2b2f36, { roughness: 0.5 }), 0), 1.1, 0, 0);
  const netMesh = K.plane(2.0, 0.8, M.holoMat(0xcfe8ff));
  netMesh.userData.noMerge = true;
  K.put(net, netMesh, 0, 1.5, 0);
  K.put(g, net, -6.6, 0, 3.2, 0.3);

  // 帆船 / 浮标 / 海鸥 / 沙堡
  const sail = new THREE.Group();
  K.put(sail, K.box(0.16, 0.4, 3.2, M.mat(0x5a4632, { roughness: 0.6 }), 0.5), 0, 0, 0);
  K.put(sail, K.box(0.1, 2.6, 1.8, M.mat(0xf4f6f8, { roughness: 0.6 }), 0.9), 0, 0, 0.2);
  K.put(sail, K.cyl(0.04, 0.05, 3.6, M.metalMat(0xcfc6b0, 0.4), 0.8, 8), 0, 0, 0);
  K.put(g, sail, 26, -0.12, -42, 0.5);
  for (const [bx, bz] of [[-14, -16], [12, -20], [22, -28]]) {
    const buoy = K.cyl(0.28, 0.34, 0.5, M.emissiveMat(0xff5a4a, 0.9), 0, 12);
    K.put(g, buoy, bx, -0.12, bz);
    const bg = M.makeGlow(0xff6a4a, 1.2, 0.5);
    K.put(g, bg, bx, 0.45, bz);
  }
  const birdRnd = M.seeded(4242);
  for (let i = 0; i < 7; i++) {
    const b = gull();
    b.position.set((birdRnd() - 0.5) * 40, 9 + birdRnd() * 9, -16 - birdRnd() * 26);
    b.rotation.y = birdRnd() * 2.4;
    b.scale.setScalar(0.8 + birdRnd() * 0.6);
    g.add(b);
  }
  // 沙滩上的小沙堡 + 浮尘
  const castle = new THREE.Group();
  K.put(castle, K.cyl(0.55, 0.75, 0.34, M.mat(0xd2b888, { roughness: 0.95 }), 0, 12), 0, 0, 0);
  K.put(castle, K.cyl(0.2, 0.24, 0.3, M.mat(0xd8c090, { roughness: 0.95 }), 0.34, 10), 0, 0, 0);
  K.put(castle, K.cyl(0.14, 0.17, 0.24, M.mat(0xd8c090, { roughness: 0.95 }), 0, 10), 0.5, 0, 0);
  K.put(g, castle, 6.2, 0, 6.6);
  g.add(M.dust(220, 26, 0xfff0d0));

  return {
    spawn: { x: 0, z: 5.2 }, npc: { x: 0.4, z: 1.0, ry: 0 },
    cam: { yaw: 0, pitch: 0.1, dist: 3.6 },
    bounds: rect(-24, 24, -6.5, 26),
    env: envOf({
      bg: 0x1a63b4, fog: [0x9fc4dc, 36, 160],
      ambient: 0.42, hemi: 0.86, hemiSky: 0xdff4ff, hemiGround: 0xe0d0b0,
      sun: { color: 0xfff2d6, intensity: 2.5, pos: [9, 10, -11], shadowR: 24, far: 80 },
      post: { bloom: 0.55, radius: 0.55, threshold: 0.82, exposure: 1.05, vignette: 0.82, saturation: 1.12, contrast: 0.32, grain: 0.028 }
    }),
    interact: [
      { x: 0.4, z: 1.0, r: 1.8, label: "闲聊 · Small talk", act: "chat" },
      { x: -6.6, z: 3.2, r: 1.8, label: "排球网 · Volleyball", act: "play" }
    ],
    props: [{ name: "ball", step: 2, at: { x: -5.2, z: 2.2, y: 0.24 }, build: () => new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), M.mat(0xf0f4f8, { roughness: 0.6 })) }]
  };
};

/* ============================ 机场 ============================ */
export const airport = ctx => {
  const g = ctx.parent;
  const floor = K.floor(26, 26, M.TEX.tiles("#dfe4ea", "#b8c0c8", 6), 0xffffff, { tileSize: 3, roughness: 0.28, metalness: 0.22 });
  g.add(floor);

  // 天花板 + 横梁
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(28, 28), M.mat(0x232a33, { roughness: 0.85 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = 7.2;
  g.add(ceil);
  for (const bz of [-8, -3.5, 1, 5.5, 10]) {
    K.put(g, K.box(27, 0.28, 0.35, M.metalMat(0x4a545e, 0.45), 6.75), 0, 0, bz);
  }

  // 两侧大玻璃幕墙（夜景城市 + 竖向龙骨）
  const nightMat = new THREE.MeshBasicNodeMaterial({ map: M.TEX.cityWindows(14, 6, true), side: THREE.DoubleSide });
  nightMat.userData.__sharedMat = true;
  for (const sx of [-1, 1]) {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(26, 7.0), nightMat);
    glass.position.set(sx * 12.9, 3.5, 0);
    glass.rotation.y = -Math.PI / 2 * sx;
    g.add(glass);
    for (let i = -4; i <= 4; i++) {
      K.put(g, K.box(0.16, 7.0, 0.16, M.metalMat(0x3a444e, 0.4), 0), sx * 12.75, 0, i * 3.0);
    }
    K.put(g, K.box(0.2, 0.25, 26, M.metalMat(0x3a444e, 0.4), 3.4), sx * 12.75, 0, 0);
  }

  // 值机柜台
  K.put(g, K.counter(7.0, 1.12, 0xd8dde2, 0x3f4a56), 0, 0, -6.2);
  for (let i = -1; i <= 1; i++) K.put(g, K.box(0.7, 0.45, 0.06, M.emissiveMat(0x9fd8ff, 0.7), 1.9), i * 2.3, 0, -6.5);
  // 行李传送带
  const belt = new THREE.Group();
  K.put(belt, K.box(8.0, 0.5, 1.6, M.mat(0x4a525c, { roughness: 0.6, metalness: 0.2 }), 0));
  K.put(belt, K.box(7.8, 0.06, 1.4, M.mat(0x24282e, { roughness: 0.85 }), 0.5));
  for (let i = 0; i < 5; i++) K.put(belt, K.box(0.5, 0.32, 0.34, M.mat([0x8a4a3a, 0x3a5a8a, 0x4a6a4a][i % 3], { roughness: 0.6 }), 0.56), -3 + i * 1.5, 0, 0.2);
  K.put(g, belt, -8.5, 0, 2.6, Math.PI / 2);
  // 座椅排
  for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) {
    K.put(g, K.box(0.62, 0.5, 0.6, M.mat(0x3a4652, { roughness: 0.7 }), 0.4), -3.2 + i * 0.7, 0, 5.4 + r * 1.3);
  }
  // 大屏航班表
  const board = M.makeText("✈ DEPARTURES\n08:40  BA 212   LONDON     GATE A12\n09:15  AA 108   NEW YORK   GATE B04\n10:05  QF 023   SYDNEY     DELAYED", { worldHeight: 1.5, fontSize: 44 });
  K.put(g, board, 0, 3.2, -8.6);
  K.put(g, K.box(5.6, 1.9, 0.12, M.mat(0x141a22, { roughness: 0.35 }), 2.3), 0, 0, -8.75);
  // 指示牌
  const sg = K.billboard("⬆ Gates   ⬅ Security   ➜ Baggage", 5.0, 0.8, "#0c1420", "#9fe8ff", 4.6);
  K.put(g, sg, 0, 0, 1.0);
  K.put(g, K.plant(1.2), -11.4, 0, -3.0);
  K.put(g, K.plant(1.2), 11.4, 0, -3.0);

  // 顶棚灯带 + 冷色体积光
  for (const lx of [-8, -4, 0, 4, 8]) {
    for (const lz of [-6, 0, 6]) {
      const strip = K.ceilingStrip(0xf2fbff, 2.6, 0.2, 1.9);
      strip.position.set(lx, 7.12, lz);
      g.add(strip);
    }
  }
  for (const [bx, bz] of [[-6, -2], [0, -4], [6, 2]]) {
    g.add(K.spotlight(0xcfe6ff, 0.4, 2.6, 6.6, 0.075, bx, 0.2, bz));
  }
  const lMain = new THREE.PointLight(0xd8f0ff, 22, 22, 2);
  lMain.position.set(0, 5.6, 0);
  g.add(lMain);
  g.add(M.dust(180, 22, 0xcfe6ff));

  return {
    spawn: { x: 0, z: 1.4 }, npc: { x: 0, z: -4.6, ry: 0 },
    cam: { yaw: 0, pitch: 0.12, dist: 3.4 },
    bounds: rect(-12.2, 12.2, -12.2, 12.2),
    env: envOf({
      bg: 0x0b1220, fog: [0x0d1626, 20, 70],
      ambient: 0.32, hemi: 0.55, hemiSky: 0xbcd8ff, hemiGround: 0x1a2230,
      sun: { color: 0xcfe2ff, intensity: 1.45, pos: [7, 12, 6], shadowR: 18, far: 60, shadow: false },
      post: { bloom: 0.68, radius: 0.58, threshold: 0.76, exposure: 1.04, vignette: 0.9, saturation: 1.06, contrast: 0.34, grain: 0.035 }
    }),
    interact: [
      { x: 0, z: -4.8, r: 1.9, label: "值机柜台 · Check-in", act: "checkin" },
      { x: -8.5, z: 2.6, r: 1.8, label: "行李带 · Baggage claim", act: "claim" }
    ],
    props: [
      { name: "pass", step: 1, at: { x: 1.2, z: -5.9, y: 1.14 }, build: () => { const p = K.plane(0.22, 0.14, new THREE.MeshBasicNodeMaterial({ map: M.TEX.poster("BOARDING PASS", "Gate A12"), side: THREE.DoubleSide })); p.rotation.x = -0.9; return p; } },
      { name: "gate", step: 3, at: { x: 6.4, z: -8.2, y: 2.2 }, build: () => K.billboard("A12  BOARDING NOW", 2.4, 0.6, "#0a2a18", "#7fffb0", 0) }
    ]
  };
};
