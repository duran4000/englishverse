/* =====================================================================
 * EnglishVerse · 程序化 3D 角色（精修版）
 * 无外部模型：Lathe 塑造人体轮廓，分层做出服装 / 发型 / 五官 / 职业配件
 * 动画：呼吸 / 眨眼 / 口型 / 手势 / 情绪 / 行走 / 面向玩家
 * ===================================================================== */

import * as THREE from "three/webgpu";
import { mat, emissiveMat, damp, makeText, contactShadow } from "./materials.js";

const TALK_MOUTH = 1.9;

function shade(colorHex, dl, ds = 0) {
  const c = new THREE.Color(colorHex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.max(0, Math.min(1, hsl.s + ds)), Math.max(0.02, Math.min(0.96, hsl.l + dl)));
  return c.getHex();
}

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (const ch of String(s || "")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* 旋转体：profile = [[半径, y], ...]，y 递增 */
function latheGeom(profile, seg = 22) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0006, r), y));
  return new THREE.LatheGeometry(pts, seg);
}

export function makeAvatar(npc = {}) {
  const p = npc.palette || {};
  const role = npc.role || "";
  const isFemale = /👩|👵|🧕|👰|👱‍♀️|💁‍♀️/.test((npc.face || "") + (npc.gender || "")) || /女|woman|female/i.test(npc.gender || "");
  const seed = hashStr((npc.name || "") + (npc.role || ""));

  const isPlayer = !npc.name && !npc.role;
  const isDoctor = /医生|护士|nurse|doctor|dentist/i.test(role);
  const isBarista = /咖啡师|店员|收银|点餐员|服务员|售货员|barista|cashier|clerk|waiter|waitress|server/i.test(role);
  const isChef = /主厨|厨师|chef|cook/i.test(role);
  const isCrew = /空乘|机长|空服|乘务|地勤|flight|pilot|cabin/i.test(role);
  const isBoss = /面试官|hr|interviewer|经理|manager|boss|考官/i.test(role);
  const isHost = /主持|讲师|导师|教授|老师|host|anchor|speaker|辩手|judge|prof|mentor|teacher/i.test(role);
  const isBarman = /酒保|bartender|barman/i.test(role);
  const isCasual = /路人|热心|游客|冲浪|surfer|tourist|passerby|stranger/i.test(role);

  const skin = p.skin ?? 0xf0c8a0;
  const hair = p.hair ?? (isFemale ? 0x4a2e1e : 0x24242a);
  let shirt = p.shirt ?? 0x3b5a8c;
  if (isDoctor) shirt = 0xf1f4f7;
  if (isChef) shirt = 0xf3f3ee;
  const pants = p.pants ?? (isBoss ? 0x2a303c : 0x333b4a);
  const accent = p.accent ?? shade(shirt, 0.2);

  const mSkin = mat(skin, { roughness: 0.56, metalness: 0.0 });
  const mSkinD = mat(shade(skin, -0.08), { roughness: 0.6 });
  const mHair = mat(hair, { roughness: 0.42, metalness: 0.05 });
  const mTop = mat(shirt, { roughness: 0.84 });
  const mTopL = mat(shade(shirt, 0.08), { roughness: 0.8 });
  const mBottom = mat(pants, { roughness: 0.88 });
  const mShoe = mat(0x1c1e24, { roughness: 0.55, metalness: 0.15 });
  const mSole = mat(0x2d3038, { roughness: 0.8 });
  const mBelt = mat(0x17191e, { roughness: 0.5, metalness: 0.2 });
  const mMetal = mat(0xc9ced6, { roughness: 0.28, metalness: 0.85 });
  const mEyeW = emissiveMat(0xf2eee6, 0.07, { roughness: 0.2, metalness: 0 });   // 眼白：原先发光过强像两颗灯泡
  const mIris = mat(p.eye ?? (seed % 3 === 0 ? 0x5b7a9c : seed % 3 === 1 ? 0x6b4a2a : 0x3c5a44), { roughness: 0.25 });
  const mPupil = mat(0x0c0d10, { roughness: 0.2 });
  const mSpark = emissiveMat(0xffffff, 1.1, { roughness: 0.1 });
  const mBrow = mat(shade(hair, -0.04), { roughness: 0.65 });
  const mLip = mat(shade(skin, -0.13, 0.02), { roughness: 0.52 });       // 嘴唇：比肤色略深略红，不用高饱和粉
  const mLash = mat(shade(hair, -0.12), { roughness: 0.5 });
  const mMouthIn = mat(0x3a1c1b, { roughness: 0.75 });
  const mAccent = mat(accent, { roughness: 0.55 });
  const mAccentE = emissiveMat(accent, 0.5, { roughness: 0.4 });
  const mGlass = emissiveMat(0xbfe6ff, 0.25, { transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.05 });
  const mFrame = mat(0x1b1d22, { roughness: 0.35, metalness: 0.75 });

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.88;
  root.add(body);
  const spine = new THREE.Group();
  body.add(spine);

  const add = (parent, mesh, x = 0, y = 0, z = 0) => {
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  /* ---------------- 骨盆 ---------------- */
  const pelvis = new THREE.Mesh(latheGeom([
    [0.092, -0.105], [0.125, -0.07], [0.136, -0.02], [0.132, 0.035], [0.12, 0.065]
  ]), mBottom);
  pelvis.scale.z = 0.74;
  spine.add(pelvis);

  /* ---------------- 腿 + 鞋 ---------------- */
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(0.086 * side, 0, 0);
    const thigh = new THREE.Mesh(latheGeom([
      [0.05, -0.43], [0.06, -0.4], [0.072, -0.34], [0.08, -0.2], [0.084, -0.06], [0.076, 0.012], [0.042, 0.03]
    ]), mBottom);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.43;
    hip.add(knee);
    const calf = new THREE.Mesh(latheGeom([
      [0.033, -0.37], [0.042, -0.32], [0.057, -0.2], [0.062, -0.11], [0.055, -0.03], [0.048, 0.018]
    ]), mBottom);
    knee.add(calf);
    const shoeG = new THREE.Group();
    shoeG.position.y = -0.365;
    knee.add(shoeG);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.11, 4, 12), mShoe);
    upper.rotation.x = Math.PI / 2;
    upper.scale.set(0.95, 1.0, 0.78);
    upper.position.set(0, -0.032, 0.045);
    shoeG.add(upper);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.02, 0.235), mSole);
    sole.position.set(0, -0.074, 0.04);
    shoeG.add(sole);
    return { hip, knee };
  }
  const legL = makeLeg(-1), legR = makeLeg(1);
  body.add(legL.hip, legR.hip);

  /* ---------------- 躯干 ---------------- */
  const torsoProfile = isFemale
    ? [[0.122, -0.045], [0.146, 0.0], [0.137, 0.075], [0.104, 0.165], [0.123, 0.27], [0.142, 0.365], [0.146, 0.435], [0.108, 0.49], [0.06, 0.522]]
    : [[0.12, -0.045], [0.137, 0.0], [0.13, 0.08], [0.118, 0.17], [0.134, 0.28], [0.156, 0.37], [0.168, 0.44], [0.12, 0.495], [0.066, 0.525]];
  const torso = new THREE.Mesh(latheGeom(torsoProfile, 24), mTop);
  torso.scale.z = isFemale ? 0.75 : 0.7;
  spine.add(torso);

  // 衣领
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.016, 8, 22), mTopL);
  collar.rotation.x = Math.PI / 2;
  collar.scale.z = 0.82;
  collar.position.y = 0.512;
  spine.add(collar);
  // 门襟 + 纽扣
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.24, 0.01), mat(shade(shirt, -0.05), { roughness: 0.8 }));
  placket.position.set(0, 0.34, 0.113);
  spine.add(placket);
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.007, 12), mTopL);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0.002, 0.42 - i * 0.085, 0.121);
    spine.add(btn);
  }
  // 腰带 + 带扣
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.132, 0.045, 26), mBelt);
  belt.scale.z = 0.72;
  belt.position.y = 0.025;
  spine.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.036, 0.012), mMetal);
  buckle.position.set(0, 0.025, 0.094);
  spine.add(buckle);

  /* ---------------- 服装层次（外套 / 马甲 / 背包） ---------------- */
  if (isCasual) {
    const jm = mat(shade(shirt, -0.24), { roughness: 0.86 });
    for (const s of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.42, 0.022), jm);
      panel.position.set(0.072 * s, 0.33, 0.096);
      panel.rotation.z = 0.05 * s;
      spine.add(panel);
      const lap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.17, 0.018), jm);
      lap.position.set(0.05 * s, 0.455, 0.1);
      lap.rotation.z = 0.3 * s;
      spine.add(lap);
    }
  }
  if (isBarman) {
    const vm = mat(0x1c2230, { roughness: 0.7 });
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.022), vm);
    vest.position.set(0, 0.34, 0.104);
    spine.add(vest);
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.02), mat(0x16181d, { roughness: 0.5 }));
    bow.position.set(0, 0.475, 0.12);
    spine.add(bow);
  }
  if (isPlayer) {
    const pm = mat(shade(shirt, -0.42), { roughness: 0.82 });
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.35, 0.14), pm);
    pack.position.set(0, 0.33, -0.15);
    spine.add(pack);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.045), mat(shade(accent, -0.15), { roughness: 0.75 }));
    pocket.position.set(0, 0.25, -0.232);
    spine.add(pocket);
    for (const s of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.3, 0.014), pm);
      strap.position.set(0.082 * s, 0.42, 0.092);
      strap.rotation.x = -0.12;
      spine.add(strap);
    }
  }
  if (!isPlayer && /前台|reception|收银|cashier|店员|clerk|地勤|agent|空乘/i.test(role)) {
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.032, 0.008), mMetal);
    tag.position.set(0.095, 0.38, 0.108);
    spine.add(tag);
  }

  /* ---------------- 手臂 ---------------- */
  const shortSleeve = (isBarista && !isChef) || isCasual || isBarman;
  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.17 * side * (isFemale ? 0.92 : 1), 0.435, 0);
    const upper = new THREE.Mesh(latheGeom([
      [0.043, -0.27], [0.05, -0.22], [0.055, -0.12], [0.061, -0.03], [0.055, 0.022], [0.02, 0.045]
    ]), mTop);
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.27;
    shoulder.add(elbow);
    const forearm = new THREE.Mesh(latheGeom([
      [0.031, -0.25], [0.038, -0.2], [0.044, -0.1], [0.05, -0.02], [0.046, 0.015]
    ]), shortSleeve ? mSkin : mTop);
    elbow.add(forearm);
    if (!shortSleeve) {
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.037, 0.024, 12), mTopL);
      cuff.position.y = -0.24;
      elbow.add(cuff);
    }
    const hand = new THREE.Group();
    hand.position.y = -0.25;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), mSkin);
    palm.scale.set(0.8, 1.2, 0.62);
    palm.position.y = -0.045;
    hand.add(palm);
    const fingers = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), mSkin);
    fingers.scale.set(0.72, 1.05, 0.5);
    fingers.position.set(0, -0.1, 0.008);
    hand.add(fingers);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.03, 4, 8), mSkin);
    thumb.position.set(-side * 0.036, -0.045, 0.026);
    thumb.rotation.z = -side * 0.55;
    hand.add(thumb);
    elbow.add(hand);
    return { shoulder, elbow, hand };
  }
  const armL = makeArm(-1), armR = makeArm(1);
  spine.add(armL.shoulder, armR.shoulder);

  /* ---------------- 头 ---------------- */
  const head = new THREE.Group();
  head.position.y = 0.56;
  spine.add(head);
  // 脖子（上细下粗，略前倾）
  // 脖子（上细下粗，略前倾；用 Lathe 做圆锥过渡，避免圆柱的硬边）
  const neck = new THREE.Mesh(new THREE.LatheGeometry([
    [0.050, -0.045], [0.047, -0.020], [0.043, 0.010], [0.040, 0.032], [0.036, 0.046]
  ].map(([r, y]) => new THREE.Vector2(r, y)), 18), mSkin);
  neck.position.set(0, 0.020, -0.012);
  head.add(neck);

  /* 头部尺寸按人体测量比例给（头高 23.6cm / 头宽 16.6cm / 头深 19.2cm）。
     截面用「圆角超椭球」（指数 2.5）而不是普通椭球 ——
     普通椭球一旦纵向拉长 1.5 倍，颅顶就会收成一个尖（像鸡蛋），
     超椭球在同样的高度下能保持宽而圆的穹顶。 */
  const HC = { y: 0.142, hx: 0.084, hy: 0.114, hz: 0.097 };
  const EYE = { x: 0.0315, y: 0.1480, r: 0.0118 };
  const BROW = { y: 0.1700 };
  const MOUTH = { y: 0.0855 };
  /* 五官高度（颅骨局部坐标 = 头部局部坐标 - HC.y） */
  const SL = {
    eye: EYE.y - HC.y,        //  +0.0060 眼窝中心
    brow: BROW.y - HC.y,      //  +0.0280 眉弓
    noseTip: -0.0320,         //  鼻尖
    ala: -0.0380,             //  鼻翼
    nostril: -0.0425,         //  鼻孔
    subnasale: -0.0460,       //  鼻底
    lipTop: -0.0505,          //  上唇缘
    lipSeam: -0.0540,         //  唇缝
    lipLow: -0.0595,          //  下唇
    chin: -0.0980             //  下巴
  };

  /* 颅骨截面：圆角超椭球。
     指数 N=2.5 时 r(y) = (1-|y|^N)^(1/N)，
     在 90% 高度处仍有 56% 宽度（普通椭球只有 44%），颅顶因此是圆穹顶而非尖顶。 */
  const N_SKULL = 2.5;
  function skullRadius(uy) {
    const ay = Math.min(1, Math.abs(uy));
    return Math.pow(Math.max(0, 1 - Math.pow(ay, N_SKULL)), 1 / N_SKULL);
  }

  /** 给定 uy 与 y，返回 x 方向相对 hx 的缩放（颧骨 / 下颌收窄 / 颌角） */
  function xScaleAt(uy, y) {
    let mx = 1;
    if (uy < 0) {
      const t = -uy;
      // 下颌收窄要「慢」：指数 1.9 让收窄集中在最下方，
      // 指数太小会在下巴处收成一个尖（之前像鸡蛋就是这么来的）
      mx *= 1 - 0.26 * Math.pow(t, 1.9);
      mx *= 1 + 0.05 * Math.exp(-Math.pow((y + 0.048) / 0.030, 2)); // 颌角外扩
    } else {
      mx *= 1 - 0.02 * uy * uy;                                    // 颅顶略收
    }
    mx *= 1 + 0.04 * Math.exp(-Math.pow((y + 0.020) / 0.030, 2));  // 颧骨
    return mx;
  }

  /* 颅骨曲面：单位球方向 (ux,uy,uz) → 颅骨局部坐标（原点在下颌中心上方 HC.y 处）。
     鼻梁、唇线、眼窝、下巴全部「雕」进这张曲面里 —— 几何上属于同一张脸，
     不会出现鼻子浮在脸外、眉毛埋进肉里的问题（那正是之前最假的原因）。
     头部与头发共用这个函数，头发才能严丝合缝地贴住颅骨。 */
  function skullPoint(ux, uy, uz, out) {
    const radial = skullRadius(uy);
    const y = uy * HC.hy;
    const mx = xScaleAt(uy, y);
    let x = ux * HC.hx * radial * mx;
    let z = uz * HC.hz * radial;
    if (uy < 0) {
      z *= 1 - 0.18 * Math.pow(-uy, 1.4);                         // 后脑下部内收
      if (uz > 0) z *= 1 + 0.14 * Math.pow(-uy, 2.6);             // 下巴前突
    } else if (uz > 0) {
      z *= 1 - 0.05 * uy;                                         // 额头后倾
    }

    if (uz > 0.05) {
      const fz = uz;                                           // 正面权重
      /* ---- 下巴：局部球状前突 + 下方颏唇沟 ---- */
      {
        const cy = (y - SL.chin) / 0.030, cx = x / 0.032;
        const d2 = cx * cx + cy * cy;
        if (d2 < 1) z += 0.011 * Math.pow(1 - d2, 0.45) * fz;
      }
      /* ---- 眉弓：眼球上方的横向隆起 ---- */
      {
        const ry = (y - SL.brow) / 0.011, rx = x / 0.050;
        const d2 = rx * rx + ry * ry;
        if (d2 < 1) z += 0.0050 * Math.pow(1 - d2, 0.55) * fz;
      }
      /* ---- 眼窝：两个椭球凹陷 ---- */
      for (const s of [-1, 1]) {
        const ex = (x - s * EYE.x) / 0.027, ey = (y - SL.eye) / 0.015;
        const d2 = ex * ex + ey * ey;
        if (d2 < 1) z -= 0.0110 * Math.pow(1 - d2, 0.7) * fz;
      }
      /* ---- 鼻梁：眉间到鼻尖的窄条隆起（越往下越突出） ---- */
      {
        const t = Math.max(0, Math.min(1, (SL.eye - 0.004 - y) / 0.040));
        if (y < SL.eye - 0.004 && y > SL.noseTip - 0.012) {
          const w = 0.0075 * (1 - 0.30 * t);                    // 鼻根窄、鼻头宽
          const nx = x / w;
          if (Math.abs(nx) < 1) {
            const k = Math.pow(1 - nx * nx, 0.9);
            z += (0.0020 + 0.0060 * Math.pow(t, 1.5)) * k * fz;
          }
        }
      }
      /* ---- 鼻头：鼻梁末端一个圆钝的球状凸起 ---- */
      {
        const ty = (y - SL.noseTip) / 0.014, tx = x / 0.0092;
        const d2 = tx * tx + ty * ty;
        if (d2 < 1) z += 0.0050 * Math.pow(1 - d2, 0.6) * fz;
      }
      /* ---- 鼻翼：鼻头两侧的小凸起 ---- */
      for (const s of [-1, 1]) {
        const ay = (y - SL.ala) / 0.010, ax = (x - s * 0.0086) / 0.0052;
        const d2 = ax * ax + ay * ay;
        if (d2 < 1) z += 0.0028 * Math.pow(1 - d2, 0.6) * fz;
      }
      /* ---- 鼻孔：鼻翼下方的两个小凹陷 ---- */
      for (const s of [-1, 1]) {
        const ny = (y - SL.nostril) / 0.0052, nx = (x - s * 0.0056) / 0.0032;
        const d2 = nx * nx + ny * ny;
        if (d2 < 1) z -= 0.0028 * Math.pow(1 - d2, 0.6) * fz;
      }
      /* ---- 鼻底沟：鼻头与上唇之间 ---- */
      {
        const by = (y - SL.subnasale) / 0.0055, bx = x / 0.0100;
        const d2 = bx * bx + by * by;
        if (d2 < 1) z -= 0.0032 * Math.pow(1 - d2, 0.5) * fz;
      }
      /* ---- 唇线：唇缝凹陷 + 上下唇凸起 + 人中沟 ---- */
      {
        const ly = (y - SL.lipSeam) / 0.0050, lx = x / 0.022;
        const d2 = lx * lx + ly * ly;
        if (d2 < 1) z -= 0.0044 * Math.pow(1 - d2, 0.45) * fz;   // 唇缝
        const uy2 = (y - SL.lipTop) / 0.0088, ux2 = x / 0.020;
        const d3 = ux2 * ux2 + uy2 * uy2;
        if (d3 < 1) z += 0.0036 * Math.pow(1 - d3, 0.5) * fz;      // 上唇（含唇珠）
        const ly2 = (y - SL.lipLow) / 0.0072, lx2 = x / 0.018;
        const d4 = lx2 * lx2 + ly2 * ly2;
        if (d4 < 1) z += 0.0042 * Math.pow(1 - d4, 0.5) * fz;      // 下唇
        const py = (y - (SL.subnasale + SL.lipTop) / 2) / 0.009, px = x / 0.0040;
        const d5 = px * px + py * py;
        if (d5 < 1) z -= 0.0024 * Math.pow(1 - d5, 0.5) * fz;      // 人中
      }
    }
    out.set(x, y, z);
    return out;
  }

  function makeHeadGeo() {
    const g = new THREE.SphereGeometry(1, 44, 34);
    const pos = g.attributes.position;
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      skullPoint(pos.getX(i), pos.getY(i), pos.getZ(i), p);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    g.computeVertexNormals();
    return g;
  }
  const skull = new THREE.Mesh(makeHeadGeo(), mSkin);
  skull.position.y = HC.y;
  head.add(skull);

  /* 面部表面反查：给定头部局部坐标 (x, yHead)，返回该处脸面最前端的 z。
     skullPoint() 中 x 只由 ux 决定、y 只由 uy 决定，因此可以解析反解，
     无需网格采样 —— 五官就能精确「贴」在脸上，而不是靠手填常数硬摆。 */
  function surfaceZ(x, yHead) {
    const yl = yHead - HC.y;
    const uy = Math.max(-0.999, Math.min(0.999, yl / HC.hy));
    const y = uy * HC.hy;
    const radial = skullRadius(uy);
    const mx = xScaleAt(uy, y);
    const ux = Math.max(-0.999, Math.min(0.999, x / (HC.hx * radial * mx)));
    // ux² + uz² = 1 - |uy|^N  →  uz = sqrt(radial² - ux²)
    const rem = radial * radial - ux * ux;
    if (rem <= 0) return 0;
    const uz = Math.sqrt(rem);
    return skullPoint(ux, uy, uz, new THREE.Vector3()).z;
  }

  // 耳朵（贴着头两侧，略向后倾；耳廓内凹用深一档肤色）
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.0205, 12, 10), mSkin);
    ear.scale.set(0.34, 0.95, 0.66);
    ear.position.set(0.0800 * s, 0.1480, -0.010);
    ear.rotation.y = -0.25 * s;
    head.add(ear);
    const earIn = new THREE.Mesh(new THREE.SphereGeometry(0.0120, 10, 8), mSkinD);
    earIn.scale.set(0.26, 0.76, 0.48);
    earIn.position.set(0.0840 * s, 0.1470, -0.006);
    earIn.rotation.y = -0.25 * s;
    head.add(earIn);
  }

  /* 鼻孔：颅骨曲面上已雕出凹陷，这里只加两个深色小点增加可读性 */
  for (const s of [-1, 1]) {
    const nx = 0.0050 * s, ny = HC.y + SL.nostril;
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.0012, 6, 5), mat(shade(skin, -0.45), { roughness: 0.85 }));
    nostril.position.set(nx, ny, surfaceZ(nx, ny) - 0.0016);
    head.add(nostril);
  }

  /* 眼睛：杏仁形眼裂。眼球嵌在眼窝里，但角膜要略微突出于眼窝底，
     否则整个眼球都埋在颅骨里看不见（只剩两个高光点）。 */
  function makeEye(side) {
    const g = new THREE.Group();
    const ey = EYE.y;
    const ez = surfaceZ(EYE.x * side, ey);
    // 眼球中心后移量：让眼球前缘刚好探出眼窝底 ~2mm
    g.position.set(EYE.x * side, ey, ez - EYE.r * 0.30);
    const white = new THREE.Mesh(new THREE.SphereGeometry(EYE.r, 18, 14), mEyeW);
    white.scale.set(1.00, 0.50, 0.50);
    g.add(white);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 16, 12), mIris);
    iris.position.set(0, 0.0000, 0.0036);
    iris.scale.set(1, 1, 0.5);
    g.add(iris);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0020, 10, 8), mPupil);
    pupil.position.set(0, 0.0000, 0.0050);
    pupil.scale.set(1, 1, 0.5);
    g.add(pupil);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.0010, 8, 6), mSpark);
    spark.position.set(0.0016 * side, 0.0014, 0.0056);
    g.add(spark);
    // 上眼睑：盖住眼球上缘（皮肤色），眨眼时缩放
    const lid = new THREE.Mesh(new THREE.SphereGeometry(EYE.r * 1.03, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.30), mSkin);
    lid.scale.set(1.02, 0.56, 0.54);
    lid.rotation.x = -0.46;
    lid.position.set(0, 0.0020, 0.0010);
    g.add(lid);
    // 睫毛线：沿上眼睑前缘的弧线
    {
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const f = i / 6;
        pts.push(new THREE.Vector3(
          (-0.5 + f) * EYE.r * 1.90,
          0.0058 * (1 - Math.pow(f * 2 - 1, 2)) + 0.0016,
          0.0050 - 0.0013 * Math.abs(f * 2 - 1)
        ));
      }
      const lash = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.0008, 5, false), mLash);
      g.add(lash);
    }
    // 下眼线
    {
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const f = i / 6;
        pts.push(new THREE.Vector3(
          (-0.5 + f) * EYE.r * 1.76,
          -0.0056 * (1 - Math.pow(f * 2 - 1, 2)) - 0.0016,
          0.0040 - 0.0010 * Math.abs(f * 2 - 1)
        ));
      }
      const lower = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.0005, 4, false), mat(shade(skin, -0.14), { roughness: 0.7 }));
      g.add(lower);
    }
    head.add(g);
    return g;
  }
  const eyeL = makeEye(-1), eyeR = makeEye(1);

  /* 眉毛：沿眉骨贴面生长的细管。
     每条眉有自己的枢轴（眉心），几何体存相对坐标、Group 放在枢轴上，
     这样 rotation.z 是绕眉心倾斜（做情绪），position.y 直接是绝对高度。 */
  function makeBrow(side) {
    const g = new THREE.Group();
    const pivotX = 0.0300 * side, pivotY = BROW.y;
    // 眉头（靠鼻侧）→ 眉峰 → 眉尾（鬓角侧）
    const pts = [
      [0.0095 * side, pivotY - 0.0014, 0.0014],
      [0.0205 * side, pivotY + 0.0018, 0.0018],
      [0.0320 * side, pivotY + 0.0014, 0.0016],
      [0.0435 * side, pivotY - 0.0022, 0.0011]
    ];
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, lift]) =>
      new THREE.Vector3(x - pivotX, y - pivotY, surfaceZ(x, y) + lift)));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.0008, 6, false), mBrow);
    g.add(tube);
    g.position.set(pivotX, pivotY, 0);
    head.add(g);
    return g;
  }
  const browL = makeBrow(-1), browR = makeBrow(1);

  /* 嘴：唇缝已雕进颅骨曲面，这里只保留「唇色」与口腔（说话时张合） */
  const mouthGroup = new THREE.Group();
  const mouthZ = surfaceZ(0, MOUTH.y);
  mouthGroup.position.set(0, MOUTH.y, mouthZ);
  head.add(mouthGroup);
  {
    // 上唇缘：只是一条很浅的唇线，避免「香肠嘴」
    const half = [
      [-0.0150, 0.0014], [-0.0075, -0.0007], [0, 0.0005], [0.0075, -0.0007], [0.0150, 0.0014]
    ];
    const pts = half.map(([x, dy]) =>
      new THREE.Vector3(x, dy, surfaceZ(x, MOUTH.y + dy) - mouthZ + 0.0002));
    const lipLine = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0009, 5, false), mLip);
    mouthGroup.add(lipLine);
  }
  // 下唇：只做一点点体积，靠颅骨曲面上的下唇隆起撑出形状
  const mLipLo = new THREE.Mesh(new THREE.SphereGeometry(0.0068, 14, 10), mLip);
  mLipLo.scale.set(1.26, 0.30, 0.24);
  mLipLo.position.set(0, -0.0024, -0.0004);
  mouthGroup.add(mLipLo);
  const mouthInner = new THREE.Mesh(new THREE.SphereGeometry(0.0104, 12, 8), mMouthIn);
  mouthInner.scale.set(0.82, 0.09, 0.16);
  mouthInner.position.set(0, -0.0004, -0.0026);
  mouthGroup.add(mouthInner);

  /* ---------------- 发型 ---------------- */
  const hairGroup = new THREE.Group();
  head.add(hairGroup);

  /* 发帽：贴合颅骨的壳体。
     不用「更大的椭球」扣在头上（那是之前最像碗盖、最显假的一处），而是沿颅骨曲面
     铺一层带厚度的壳，壳的下边界按方位角定义成自然的发际线：
     正面留额头、两侧压到鬓角、后脑一直包到后颈。 */
  /* 发际线高度随方位角变化。
     用 sin² / (1-cos)/2 这类平滑基函数，而不是 |sin| —— 后者在正前方有折角，
     会在额头正中形成一个人为的「美人尖」尖角，看着很假。 */
  function hairEdgeElevation(a) {
    const back = (1 - Math.cos(a)) / 2;      // 0 = 正前, 1 = 正后（平滑）
    const side = Math.sin(a) * Math.sin(a);  // 0 = 前后, 1 = 两侧（平滑）
    return 1.10 + 0.68 * back + 0.36 * side;
  }
  function makeHairCap() {
    const AS = 48, ES = 18;
    const pos = [], idx = [], uvs = [];
    const d = new THREE.Vector3();
    const p = new THREE.Vector3();
    // 沿颅骨曲面取点，再沿外法线方向推出发量厚度
    const put = (a, e, thick, out) => {
      const se = Math.sin(e), ce = Math.cos(e);
      d.set(Math.sin(a) * se, ce, Math.cos(a) * se);
      skullPoint(d.x, d.y, d.z, p);
      p.addScaledVector(d, thick);
      out.push(p.x, p.y, p.z);
      return (out.length / 3) - 1;
    };
    const rings = [];
    for (let j = 0; j <= ES; j++) {
      const row = [];
      const f = j / ES;
      for (let i = 0; i <= AS; i++) {
        const a = (i / AS) * Math.PI * 2 - Math.PI;
        const e = hairEdgeElevation(a) * f;
        row.push(put(a, e, 0.0040 + 0.0055 * f, pos));
      }
      rings.push(row);
    }
    for (let j = 0; j < ES; j++) for (let i = 0; i < AS; i++) {
      const a = rings[j][i], b = rings[j][i + 1], c = rings[j + 1][i], d2 = rings[j + 1][i + 1];
      idx.push(a, c, b, b, c, d2);
      uvs.push(i / AS, j / ES, i / AS, (j + 1) / ES, (i + 1) / AS, j / ES);
      uvs.push((i + 1) / AS, j / ES, (i + 1) / AS, (j + 1) / ES, i / AS, (j + 1) / ES);
    }
    // 发缘：外圈连回贴头的一圈，形成可见厚度（不再是一张无厚度的膜）
    const inner = [];
    for (let i = 0; i <= AS; i++) {
      const a = (i / AS) * Math.PI * 2 - Math.PI;
      inner.push(put(a, hairEdgeElevation(a), 0.0006, pos));
    }
    for (let i = 0; i < AS; i++) {
      const o0 = rings[ES][i], o1 = rings[ES][i + 1], n0 = inner[i], n1 = inner[i + 1];
      idx.push(o0, n0, o1, o1, n0, n1);
      uvs.push(i / AS, 1, i / AS, 1, (i + 1) / AS, 1);
      uvs.push((i + 1) / AS, 1, i / AS, 1, (i + 1) / AS, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  const cap = new THREE.Mesh(makeHairCap(), mHair);
  cap.position.set(0, HC.y, 0);
  hairGroup.add(cap);

  let hairStyle = p.hairStyle;
  if (!hairStyle) {
    if (isChef || isCrew) hairStyle = "short";
    else if (isFemale) hairStyle = ["bob", "ponytail", "long", "bun"][seed % 4];
    else hairStyle = seed % 5 === 0 ? "side" : "short";
  }
  if (hairStyle === "short" || hairStyle === "side") {
    for (const s of [-1, 1]) {
      const sb = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.048, 0.024), mHair);
      sb.position.set(0.0765 * s, 0.1450, 0.006);
      hairGroup.add(sb);
    }
    if (hairStyle === "side") {
      const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 10), mHair);
      fringe.scale.set(1.45, 0.24, 0.48);
      fringe.position.set(0.009, 0.214, 0.050);
      fringe.rotation.z = -0.12;
      hairGroup.add(fringe);
    }
  } else if (hairStyle === "bob") {
    for (const s of [-1, 1]) {
      const sideHair = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), mHair);
      sideHair.scale.set(0.48, 1.30, 0.90);
      sideHair.position.set(0.0755 * s, 0.110, -0.008);
      hairGroup.add(sideHair);
    }
    const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 12), mHair);
    backHair.scale.set(0.94, 1.14, 0.60);
    backHair.position.set(0, 0.108, -0.050);
    hairGroup.add(backHair);
  } else if (hairStyle === "ponytail") {
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.17, 6, 12), mHair);
    tail.position.set(0, 0.094, -0.112);
    tail.rotation.x = 0.55;
    hairGroup.add(tail);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.009, 6, 18), mAccent);
    tie.position.set(0, 0.145, -0.096);
    tie.rotation.x = 0.9;
    hairGroup.add(tie);
  } else if (hairStyle === "bun") {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 12), mHair);
    bun.position.set(0, 0.214, -0.070);
    hairGroup.add(bun);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.008, 6, 16), mAccent);
    tie.position.set(0, 0.185, -0.062);
    tie.rotation.x = Math.PI / 2;
    hairGroup.add(tie);
  } else if (hairStyle === "long") {
    const backHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.20, 6, 12), mHair);
    backHair.scale.set(1.15, 1, 0.64);
    backHair.position.set(0, 0.066, -0.062);
    hairGroup.add(backHair);
    for (const s of [-1, 1]) {
      const strand = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.15, 4, 8), mHair);
      strand.position.set(0.0785 * s, 0.082, 0.014);
      strand.rotation.z = 0.06 * s;
      hairGroup.add(strand);
    }
  }

  /* ---------------- 职业配件 ---------------- */
  const accessory = new THREE.Group();
  head.add(accessory);

  if (isDoctor) {
    const scope = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 22, Math.PI * 1.25), mMetal);
    scope.position.set(0, 0.005, 0.03);
    scope.rotation.set(1.35, 0, 0.4);
    spine.add(scope);
    for (const s of [-1, 0]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.2, 8), mMetal);
      tube.position.set(s * 0.03, 0.42, 0.112);
      tube.rotation.x = -0.12;
      spine.add(tube);
    }
    const chestPiece = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 14), mMetal);
    chestPiece.rotation.x = Math.PI / 2;
    chestPiece.position.set(0.035, 0.315, 0.118);
    spine.add(chestPiece);
  } else if (isBarista) {
    // 围裙
    const apronMat = mat(shade(accent, -0.1), { roughness: 0.85 });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.46, 0.02), apronMat);
    apron.position.set(0, 0.19, 0.098);
    spine.add(apron);
    const bib = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.018), apronMat);
    bib.position.set(0, 0.43, 0.112);
    spine.add(bib);
    for (const s of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.24, 0.012), apronMat);
      strap.position.set(0.055 * s, 0.5, 0.082);
      strap.rotation.x = -0.25;
      spine.add(strap);
    }
    // 小帽
    const capM = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mAccent);
    capM.position.y = 0.2;
    capM.scale.set(1, 0.72, 1.05);
    accessory.add(capM);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.012, 0.07), mAccent);
    brim.position.set(0, 0.2, 0.105);
    accessory.add(brim);
  } else if (isChef) {
    const hatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.074, 0.09, 18), mTopL);
    hatBase.position.y = 0.25;
    accessory.add(hatBase);
    const hatTop = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), mTopL);
    hatTop.scale.set(1, 0.72, 1);
    hatTop.position.y = 0.31;
    accessory.add(hatTop);
    // 双排扣
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 12), mMetal);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(0.045 * s, 0.44 - i * 0.1, 0.112);
      spine.add(btn);
    }
  } else if (isCrew) {
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.09, 0.055, 18), mAccent);
    hat.position.y = 0.235;
    accessory.add(hat);
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.012, 18), mTopL);
    hatTop.position.y = 0.266;
    accessory.add(hatTop);
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 12), mMetal);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 0.232, 0.088);
    accessory.add(badge);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.024, 8, 20), mat(0xd8455a, { roughness: 0.7 }));
    scarf.position.set(0, 0.015, 0.01);
    scarf.rotation.x = Math.PI / 2;
    scarf.scale.z = 0.85;
    spine.add(scarf);
  } else if (isBoss) {
    // 西装翻领 + 衬衫 V 区 + 领带
    const lapelM = mat(shade(shirt, -0.08), { roughness: 0.8 });
    for (const s of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.26, 0.018), lapelM);
      lapel.position.set(0.052 * s, 0.4, 0.108);
      lapel.rotation.z = 0.24 * s;
      lapel.rotation.x = -0.06;
      spine.add(lapel);
    }
    const shirtV = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.2, 0.014), mat(0xf2f4f7, { roughness: 0.7 }));
    shirtV.position.set(0, 0.41, 0.112);
    spine.add(shirtV);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.18, 0.014), mAccent);
    tie.position.set(0, 0.36, 0.121);
    spine.add(tie);
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.016), mAccent);
    knot.position.set(0, 0.468, 0.122);
    spine.add(knot);
    // 胸牌
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.035, 0.008), mMetal);
    tag.position.set(0.095, 0.37, 0.105);
    spine.add(tag);
  } else if (isHost) {
    const mic = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.09, 4, 8), mFrame);
    const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), emissiveMat(0xd8e6ff, 0.5, { roughness: 0.3 }));
    micHead.position.y = -0.062;
    mic.position.set(0, -0.03, 0.025);
    mic.rotation.x = 0.5;
    mic.add(micHead);
    armL.hand.add(mic);
  }

  /* 眼镜 */
  if (p.glasses || isBoss || isDoctor) {
    const gm2 = new THREE.Group();
    const eyeZ = surfaceZ(EYE.x, EYE.y) + 0.006;
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0038, 6, 20), mFrame);
      rim.position.set(EYE.x * s, EYE.y + 0.001, eyeZ);
      gm2.add(rim);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.021, 20), mGlass);
      lens.position.set(EYE.x * s, EYE.y + 0.001, eyeZ - 0.0006);
      gm2.add(lens);
      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.006, 0.09), mFrame);
      temple.position.set(0.069 * s, EYE.y + 0.002, eyeZ - 0.048);
      gm2.add(temple);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.005, 0.005), mFrame);
    bridge.position.set(0, EYE.y + 0.003, eyeZ + 0.001);
    gm2.add(bridge);
    accessory.add(gm2);
  }

  /* 名牌 + 焦点环 + 接地阴影 */
  const nameTag = makeText(npc.name ? `${npc.name}${npc.role ? " · " + npc.role : ""}` : "NPC", {
    worldHeight: 0.17, fontSize: 54, bg: "rgba(5,10,20,0.72)", border: "rgba(130,190,255,0.5)"
  });
  nameTag.position.y = 1.86;
  root.add(nameTag);
  // 对话气泡弹出时隐藏名牌，避免两块深色面板叠在一起印出重影
  nameTag.userData.baseY = 1.86;

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.34, 40),
    emissiveMat(accent, 1.0, { transparent: true, opacity: 0.5, side: THREE.DoubleSide, cache: false })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.02;
  halo.userData.noMerge = true;
  root.add(halo);

  const footShadow = contactShadow(1.25, 0.5);
  root.add(footShadow);

  // 角色部件投影（透明部件除外，半透明眼镜/镜片不投影）
  root.traverse(o => {
    if (o.isMesh && !(o.material && o.material.transparent) && o !== halo) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  /* ---------------- 动画 ---------------- */
  const state = {
    talking: false, listening: false, thinking: false, walking: false,
    emotion: "neutral", yaw: 0, autoFace: false, viseme: 0,
    crouch: 0,      // 蹲下平滑量 0..1（仅玩家使用）
    flying: false   // 飞行模式（仅玩家使用）
  };
  let blinkTimer = 1.6 + Math.random() * 2.4, blinkT = 99;
  let gesture = 0;
  let walkPhase = 0;
  const baseTopY = nameTag.position.y;

  function update(dt, t = 0) {
    // 呼吸 + 站姿微动
    const breathe = Math.sin(t * 1.45) * 0.012;
    spine.position.y = breathe * 0.4;
    spine.rotation.z = Math.sin(t * 0.7) * 0.014;
    torso.scale.x = 1 + breathe * 0.35;
    torso.scale.z = (isFemale ? 0.75 : 0.7) * (1 + breathe * 0.2);
    head.rotation.y = Math.sin(t * 0.42) * 0.06;
    head.rotation.z = Math.sin(t * 0.62) * 0.02;
    head.rotation.x = Math.sin(t * 0.33) * 0.015;

    // 眨眼
    blinkTimer -= dt;
    if (blinkTimer <= 0) { blinkT = 0; blinkTimer = 2.2 + Math.random() * 3.4; }
    blinkT += dt;
    const blinkScale = blinkT < 0.2 ? Math.max(0.07, Math.abs(blinkT * 10 - 1.05)) : 1;
    eyeL.scale.y = eyeR.scale.y = blinkScale;

    // 说话：口型（词边界脉冲驱动 + 基础律动）+ 右手手势 + 头部轻点
    if (state.talking) {
      gesture = damp(gesture, 1, 6, dt);
      state.viseme = Math.max(0, state.viseme - dt * 5.2);
      const m = Math.max(state.viseme * 0.95, Math.abs(Math.sin(t * 13)) * 0.32);
      mouthInner.scale.y = 0.18 + m * 0.95;
      mouthInner.scale.x = 0.92 + Math.sin(t * 9) * 0.12;
      mouthGroup.position.y = MOUTH.y - m * 0.006;
      armR.shoulder.rotation.x = -0.52 * gesture + Math.sin(t * 5.2) * 0.12 * gesture;
      armR.shoulder.rotation.z = 0.09 + 0.14 * gesture;
      armR.elbow.rotation.x = -0.18 - 0.72 * gesture + Math.sin(t * 6.4) * 0.2 * gesture;
      armL.shoulder.rotation.x = -0.18 * gesture;
      armL.elbow.rotation.x = -0.14 - 0.25 * gesture;
      head.rotation.x = Math.sin(t * 7) * 0.035 * gesture;
      browL.position.y = browR.position.y = BROW.y + Math.sin(t * 6) * 0.0035;
    } else {
      gesture = damp(gesture, 0, 4, dt);
      mouthInner.scale.y = damp(mouthInner.scale.y, 0.16, 10, dt);
      mouthGroup.position.y = damp(mouthGroup.position.y, MOUTH.y, 10, dt);
      armR.shoulder.rotation.x = damp(armR.shoulder.rotation.x, -0.02 + Math.sin(t * 0.9) * 0.035, 6, dt);
      armR.shoulder.rotation.z = damp(armR.shoulder.rotation.z, 0.09, 6, dt);
      armR.elbow.rotation.x = damp(armR.elbow.rotation.x, -0.16, 6, dt);
      armL.shoulder.rotation.x = damp(armL.shoulder.rotation.x, -0.02 + Math.sin(t * 1.1) * 0.035, 6, dt);
      armL.elbow.rotation.x = damp(armL.elbow.rotation.x, -0.16, 6, dt);
      browL.position.y = browR.position.y = damp(browL.position.y, BROW.y, 6, dt);
    }
    armL.shoulder.rotation.z = -0.09;

    // 倾听：点头 + 微笑
    if (state.listening) {
      head.rotation.x = Math.sin(t * 3.2) * 0.06;
      mouthGroup.scale.x = 1.22;
      mouthInner.scale.y = 0.16;
      browL.position.y = browR.position.y = BROW.y + 0.0035;
    } else {
      mouthGroup.scale.x = damp(mouthGroup.scale.x, 1, 8, dt);
    }

    // 行走：步频与真实速度挂钩（原先固定 6.5 rad/s，跑起来像在滑步）
    if (state.walking) {
      const spd = state.speed || 2.6;
      // 倒退走时步态反向（脚往后蹬）
      walkPhase += dt * (3.4 + spd * 1.45) * (state.back ? -1 : 1);
      const amp = 0.55 + Math.min(0.5, spd * 0.085);
      const sw = Math.sin(walkPhase) * 0.5 * amp;
      legL.hip.rotation.x = sw;
      legR.hip.rotation.x = -sw;
      legL.knee.rotation.x = Math.max(0, -sw) * 0.7;
      legR.knee.rotation.x = Math.max(0, sw) * 0.7;
      armL.shoulder.rotation.x = -sw * 0.42;
      armR.shoulder.rotation.x = sw * 0.42;
      body.position.y = 0.88 + Math.abs(Math.sin(walkPhase)) * 0.025;
      spine.rotation.x = 0.04 + Math.min(0.08, spd * 0.012);
    } else {
      legL.hip.rotation.x = damp(legL.hip.rotation.x, 0, 8, dt);
      legR.hip.rotation.x = damp(legR.hip.rotation.x, 0, 8, dt);
      legL.knee.rotation.x = damp(legL.knee.rotation.x, 0, 8, dt);
      legR.knee.rotation.x = damp(legR.knee.rotation.x, 0, 8, dt);
      body.position.y = damp(body.position.y, 0.88, 6, dt);
      spine.rotation.x = damp(spine.rotation.x, 0, 6, dt);
    }

    // 蹲下：整体压扁（root.scale.y）+ 屈膝前倾；飞行：身体前倾滑翔、双腿后摆
    const ck = state.crouch || 0;
    if (ck > 0.01) {
      spine.rotation.x += 0.26 * ck;
      legL.hip.rotation.x += 0.5 * ck;
      legR.hip.rotation.x += 0.5 * ck;
      legL.knee.rotation.x += 0.85 * ck;
      legR.knee.rotation.x += 0.85 * ck;
    }
    root.scale.y = hScale * (1 - 0.24 * ck);
    if (root.rotation.order !== "YXZ") root.rotation.order = "YXZ";
    const lean = state.flying ? (state.walking ? 0.42 : 0.16) : 0;
    root.rotation.x = damp(root.rotation.x, lean, 6, dt);
    if (state.flying) {
      const fw = Math.sin(t * 2.4) * 0.08;
      legL.hip.rotation.x = -0.28 + fw;
      legR.hip.rotation.x = 0.12 - fw;
      legL.knee.rotation.x = 0.35;
      legR.knee.rotation.x = 0.35;
    }

    // 情绪
    const em = state.emotion;
    const browTarget = em === "happy" ? BROW.y + 0.008 : em === "angry" ? BROW.y - 0.010 : em === "surprised" ? BROW.y + 0.014 : BROW.y;
    if (!state.talking && !state.listening) {
      browL.position.y = damp(browL.position.y, browTarget, 6, dt);
      browR.position.y = browL.position.y;
    }
    const browRot = em === "angry" ? 0.26 : em === "surprised" ? -0.08 : 0.12;
    browL.rotation.z = damp(browL.rotation.z, -browRot, 6, dt);
    browR.rotation.z = damp(browR.rotation.z, browRot, 6, dt);
    const smileX = em === "happy" ? 1.35 : em === "angry" ? 0.85 : 1;
    if (!state.talking && !state.listening) mouthGroup.scale.x = damp(mouthGroup.scale.x, smileX, 6, dt);

    // 面向玩家（最短角插值）
    if (state.autoFace) {
      let d = ((state.yaw - root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      root.rotation.y += d * Math.min(1, dt * 4);
    }
    halo.rotation.z = (halo.rotation.z || 0) + dt * 0.4;
    halo.material.opacity = (0.32 + Math.sin(t * 2.2) * 0.12) * (0.6 + gesture * 0.4);
    nameTag.position.y = baseTopY + Math.sin(t * 1.2) * 0.02;
  }

  // 身高体态差异：玩家固定 1.0，NPC 按姓名 hash 微调，避免站一起像双胞胎
  const hScale = isPlayer ? 1.0 : (isFemale ? 0.93 + (seed % 4) * 0.014 : 0.97 + (seed % 5) * 0.012);
  root.scale.setScalar(hScale);

  root.userData = {
    state, update, isAvatar: true,
    npc, nameTag,
    lookAtPoint(pnt) {
      const dx = pnt.x - root.position.x, dz = pnt.z - root.position.z;
      state.yaw = Math.atan2(dx, dz);
      state.autoFace = true;
    },
    setEmotion(e) { state.emotion = e; },
    viseme(v) { state.viseme = Math.min(1, Math.max(state.viseme, v)); },
    dispose() { /* 由场景统一释放 */ }
  };
  return root;
}
