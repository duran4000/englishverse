/* =====================================================================
 * EnglishVerse · 场景构件库（全部程序化生成）
 * 地板 / 墙体 / 家具 / 街区 / 灯具 / 植被 / 车辆 / 人群 / 静态网格合并
 * ===================================================================== */

import * as THREE from "three/webgpu";
import * as M from "./materials.js";

export const put = (parent, obj, x = 0, y = 0, z = 0, ry = 0) => {
  // box/cyl/plane/lathe 生成的网格自带「底面高度」信息（userData.__yBase）。
  // 调用方两种习惯并存：put(...,0,...) 依赖几何自带高度（历史上会被覆盖导致
  // 柜台/货架商品/杯子整体沉入地面），或显式传 y 覆盖。统一规则：
  // 显式 y ≠ 0 → 以 put 为准；y === 0 且几何自带高度 → 沿用几何高度。
  const yBase = obj.userData && obj.userData.__yBase;
  obj.position.set(x, (y === 0 && yBase != null) ? yBase : y, z);
  if (ry) obj.rotation.y = ry;
  parent.add(obj);
  return obj;
};

/* ---------- 基础几何 ---------- */

/* CPU 3D value noise（移植自 crimson-loong 的 n3/h3）：给顶点抖动 / 有机形变用 */
function h3i(i, j, k) {
  let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function vnoise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const fx = x - X, fy = y - Y, fz = z - Z;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h3i(X, Y, Z), h3i(X + 1, Y, Z), sx), l(h3i(X, Y + 1, Z), h3i(X + 1, Y + 1, Z), sx), sy),
    l(l(h3i(X, Y, Z + 1), h3i(X + 1, Y, Z + 1), sx), l(h3i(X, Y + 1, Z + 1), h3i(X + 1, Y + 1, Z + 1), sx), sy),
    sz);
}

/* 软倒角盒体（移植自 jimao 的 p3()）：每个角 3 个轴向顶点向内收 n，
   大面完整 + 12 条棱倒角带 + 8 个三向角。
   规则盒体边缘那道「硬直角高光」正是塑料感的最大来源。 */
export function cboxGeo(w, h, d, cham) {
  const nx = w / 2, ny = h / 2, nz = d / 2;
  const n = Math.max(0.002, Math.min(cham ?? Math.min(0.014, Math.min(nx, ny, nz) * 0.42), nx * 0.9, ny * 0.9, nz * 0.9));
  const P = [], N = [], U = [], I = [];
  const vid = (cx, cy, cz, ax) => (((cx > 0 ? 1 : 0) + (cy > 0 ? 2 : 0) + (cz > 0 ? 4 : 0)) * 3 + ax);
  const cpos = (cx, cy, cz, ax) => ax === 0 ? [cx * nx, cy * (ny - n), cz * (nz - n)]
    : ax === 1 ? [cx * (nx - n), cy * ny, cz * (nz - n)]
      : [cx * (nx - n), cy * (ny - n), cz * nz];
  for (const cx of [-1, 1]) for (const cy of [-1, 1]) for (const cz of [-1, 1]) {
    for (let ax = 0; ax < 3; ax++) {
      const p = cpos(cx, cy, cz, ax);
      P.push(p[0], p[1], p[2]);
      const nm = [0, 0, 0]; nm[ax] = [cx, cy, cz][ax];
      N.push(nm[0], nm[1], nm[2]);
      // UV 仍按面归一化到 0..1（与 BoxGeometry 语义一致，贴图材质零改动）
      if (ax === 0) U.push((p[2] / nz + 1) / 2, (p[1] / ny + 1) / 2);
      else if (ax === 1) U.push((p[0] / nx + 1) / 2, (p[2] / nz + 1) / 2);
      else U.push((p[0] / nx + 1) / 2, (p[1] / ny + 1) / 2);
    }
  }
  const crossN = (a, b, c, nn) => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    return (uy * vz - uz * vy) * nn[0] + (uz * vx - ux * vz) * nn[1] + (ux * vy - uy * vx) * nn[2];
  };
  const quad = (a, b, c, d2, nn) => {
    if (crossN(a, b, c, nn) >= 0) I.push(a, b, c, a, c, d2); else I.push(a, c, b, a, d2, c);
  };
  const tri = (a, b, c, nn) => {
    if (crossN(a, b, c, nn) >= 0) I.push(a, b, c); else I.push(a, c, b);
  };
  // 大面（每轴 2 片；角点按「环」序排列，quad() 会按法线自动校正绕序）
  const RING = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let ax = 0; ax < 3; ax++) {
    const others = [0, 1, 2].filter(k => k !== ax);
    for (const s of [-1, 1]) {
      const cs = [];
      for (const [s1, s2] of RING) {
        const c = [0, 0, 0]; c[ax] = s; c[others[0]] = s1; c[others[1]] = s2;
        cs.push(c);
      }
      const nn = [0, 0, 0]; nn[ax] = s;
      quad(vid(...cs[0], ax), vid(...cs[1], ax), vid(...cs[2], ax), vid(...cs[3], ax), nn);
    }
  }
  // 棱倒角带（法线 = 两邻面法线的 45° 混合）
  for (let e = 0; e < 3; e++) {
    const others = [0, 1, 2].filter(k => k !== e);
    for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
      const cA = [0, 0, 0], cB = [0, 0, 0];
      cA[e] = -1; cB[e] = 1;
      cA[others[0]] = cB[others[0]] = s1; cA[others[1]] = cB[others[1]] = s2;
      const nn = [0, 0, 0]; nn[others[0]] = s1; nn[others[1]] = s2;
      const l = Math.hypot(nn[0], nn[1], nn[2]) || 1;
      quad(vid(...cA, others[0]), vid(...cB, others[0]), vid(...cB, others[1]), vid(...cA, others[1]), [nn[0] / l, nn[1] / l, nn[2] / l]);
    }
  }
  // 角三角（法线 = 体对角方向）
  for (const cx of [-1, 1]) for (const cy of [-1, 1]) for (const cz of [-1, 1]) {
    const l = Math.hypot(cx, cy, cz);
    tri(vid(cx, cy, cz, 0), vid(cx, cy, cz, 1), vid(cx, cy, cz, 2), [cx / l, cy / l, cz / l]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  return g;
}

/* 有机形变：按 3D value noise 抖动顶点并重算法线，让几何体不再是完美曲面 */
export function jitterGeo(geo, amp = 0.04, freq = 1.6, seed = 0) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const d = vnoise3(x * freq + seed * 17.3, y * freq + seed * 9.1, z * freq + seed * 5.7) - 0.5;
    const d2 = vnoise3(x * freq * 2.7 + seed * 3.1, y * freq * 2.7, z * freq * 2.7 + seed * 8.3) - 0.5;
    const k = (d * 0.72 + d2 * 0.28) * 2 * amp;
    pos.setXYZ(i, x + nor.getX(i) * k, y + nor.getY(i) * k, z + nor.getZ(i) * k);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export function box(w, h, d, material, y = 0, opts = {}) {
  const geo = opts.cham === 0 ? new THREE.BoxGeometry(w, h, d) : cboxGeo(w, h, d, opts.cham);
  if (opts.jitter) jitterGeo(geo, opts.jitter[0], opts.jitter[1], opts.jitter[2] ?? 0);
  const m = new THREE.Mesh(geo, material);
  m.userData.__yBase = y + h / 2;   // 底面高度 + 半高，供 put() 在 y=0 时沿用
  m.position.y = y + h / 2;
  return m;
}
export function cyl(rt, rb, h, material, y = 0, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.userData.__yBase = y + h / 2;
  m.position.y = y + h / 2;
  return m;
}
/* 旋转体：profile = [[半径, y], ...]，比圆柱多一份轮廓感（移植自 crimson-loong 的 lathe） */
export function lathe(profile, material, y = 0, seg = 22) {
  const pts = profile.map(([r, yy]) => new THREE.Vector2(Math.max(0.0006, r), yy));
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, seg), material);
  m.userData.__yBase = y;
  m.position.y = y;
  return m;
}
/* 平行传输扫掠管（移植自 crimson-loong 的 tubeGeo）：路径任意折线不翻转，
   radii 可为数组做锥度。用于树枝 / 扶手 / 灯杆弯头 */
export function tube(pts, radii, material, seg = 8, upHint = null) {
  const n = pts.length;
  const rArr = Array.isArray(radii) ? radii : pts.map(() => radii);
  const P = [], N = [], U = [], I = [];
  const T = new THREE.Vector3(), Nv = new THREE.Vector3(0.13, 0.2, 0.97), B = new THREE.Vector3(), t0 = new THREE.Vector3();
  if (upHint) Nv.copy(upHint);
  let len = 0;
  for (let i = 0; i < n; i++) {
    t0.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    T.copy(t0);
    Nv.addScaledVector(T, -Nv.dot(T));
    if (Nv.lengthSq() < 1e-8) Nv.set(1, 0, 0).addScaledVector(T, -T.x);
    Nv.normalize();
    B.crossVectors(T, Nv);
    if (i) len += pts[i].distanceTo(pts[i - 1]);
    const r = Math.max(0.002, rArr[i]);
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const cx = Math.cos(a) * Nv.x + Math.sin(a) * B.x, cy = Math.cos(a) * Nv.y + Math.sin(a) * B.y, cz = Math.cos(a) * Nv.z + Math.sin(a) * B.z;
      P.push(pts[i].x + cx * r, pts[i].y + cy * r, pts[i].z + cz * r);
      N.push(cx, cy, cz);
      U.push(s / seg * 4, len * 2);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < seg; s++) {
    const a = i * (seg + 1) + s, b = a + seg + 1;
    I.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  return new THREE.Mesh(g, material);
}
export function plane(w, h, material, y = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.userData.__yBase = y;
  m.position.y = y;
  return m;
}

/* ---------- 局部纹理 ---------- */
const kitTex = new Map();
function tex(key, build, repeat = [1, 1], srgb = true) {
  if (!kitTex.has(key)) kitTex.set(key, build());
  const t = kitTex.get(key);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  return t;
}
function cv(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d"), THREE];
}
function toTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData.__sharedTex = true;
  return t;
}

export function windowsTex(cols = 6, rows = 5, warm = true, hue = 200) {
  return tex(`win${cols}${rows}${warm}${hue}`, () => {
    const [c, g] = cv(512, 512);
    g.fillStyle = "#0a1020"; g.fillRect(0, 0, 512, 512);
    const cw = 512 / cols, ch = 512 / rows;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const on = Math.random() < 0.62;
      const l = warm ? 55 + Math.random() * 30 : 30 + Math.random() * 30;
      g.fillStyle = on ? `hsl(${warm ? 36 : hue} 60% ${l}%)` : "rgba(18,26,42,0.9)";
      g.fillRect(x * cw + cw * 0.12, y * ch + ch * 0.14, cw * 0.76, ch * 0.68);
      if (on) {
        g.fillStyle = "rgba(255,255,255,0.25)";
        g.fillRect(x * cw + cw * 0.12, y * ch + ch * 0.14, cw * 0.76, ch * 0.12);
      }
    }
    return toTex(c);
  });
}

export function billboardTex(text, bg = "#101828", fg = "#9fd8ff") {
  return tex(`bb${text}${bg}${fg}`, () => {
    const [c, g] = cv(512, 256);
    g.fillStyle = bg; g.fillRect(0, 0, 512, 256);
    g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(10, 10, 492, 236);
    g.font = "700 64px 'Segoe UI', sans-serif";
    g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, 256, 128);
    return toTex(c);
  });
}

/* ---------- 地板 ---------- */
const floorMatCache = new Map();
export function floor(w, d, materialTex, colorHex = 0xffffff, opts = {}) {
  const tile = opts.tileSize || 2;
  const t = materialTex ? M.texView(materialTex, w / tile, d / tile) : null;
  const key = `${colorHex}|${t ? t.uuid : "none"}|${opts.roughness ?? 0.6}|${opts.metalness ?? 0.05}`;
  let mat = floorMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardNodeMaterial({
      color: colorHex, map: t, roughness: opts.roughness ?? 0.6, metalness: opts.metalness ?? 0.05
    });
    mat.userData.__sharedMat = true;
    floorMatCache.set(key, mat);
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  mesh.userData.noCastShadow = true;
  return mesh;
}

export function carpet(w, d, colorHex = 0x2b3a52, y = 0.012) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M.mat(colorHex, { roughness: 0.95 }));
  m.rotation.x = -Math.PI / 2; m.position.y = y;
  return m;
}

/* ---------- 墙 ---------- */
export function wall(w, h, mat, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, opts.t ?? 0.22), mat);
  m.userData.__yBase = h / 2;   // put(...,0,...) 时保持墙体立在地面（否则会半沉入地板）
  m.position.y = h / 2;
  return m;
}

export function roomShell(parent, opts = {}) {
  const { w = 12, d = 12, h = 3.4, wallColor = 0xd8dce2, floorTex = M.TEX.tiles(), floorColor = 0xffffff,
    ceiling = true, ceilColor = 0x2a2f3a, texOpts = {} } = opts;
  const g = new THREE.Group();
  const mWall = M.mat(wallColor, { roughness: 0.85 });
  const wBack = put(g, wall(w, h, mWall, { t: 0.24 }), 0, 0, -d / 2);
  const wFront = put(g, wall(w, h, mWall, { t: 0.24 }), 0, 0, d / 2);
  const mWall2 = M.mat(M.shadeM(wallColor, -0.03), { roughness: 0.85 });
  const side1 = wall(d, h, mWall2, { t: 0.24 }); side1.rotation.y = Math.PI / 2;
  put(g, side1, -w / 2, 0, 0);
  const side2 = wall(d, h, mWall2, { t: 0.24 }); side2.rotation.y = Math.PI / 2;
  put(g, side2, w / 2, 0, 0);
  // 墙体/天花板不投影：室内的主光当作天光补光，只让家具与角色在地面投下阴影
  for (const wm of [wBack, wFront, side1, side2]) wm.userData.noCastShadow = true;
  const base = floor(w, d, floorTex, floorColor, texOpts);
  g.add(base);
  if (ceiling) {
    const cm = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M.mat(ceilColor, { roughness: 0.9 }));
    cm.rotation.x = Math.PI / 2; cm.position.y = h;
    cm.userData.noCastShadow = true;
    g.add(cm);
  }
  // 踢脚线 + 顶角线（提升室内精致度，合并后零额外 draw call）
  const mTrim = M.mat(M.shadeM(wallColor, -0.14), { roughness: 0.65 });
  put(g, box(w - 0.1, 0.11, 0.06, mTrim), 0, 0, -d / 2 + 0.17);
  put(g, box(w - 0.1, 0.11, 0.06, mTrim), 0, 0, d / 2 - 0.17);
  const t1 = box(d - 0.1, 0.11, 0.06, mTrim); t1.rotation.y = Math.PI / 2;
  put(g, t1, -w / 2 + 0.17, 0, 0);
  const t2 = box(d - 0.1, 0.11, 0.06, mTrim); t2.rotation.y = Math.PI / 2;
  put(g, t2, w / 2 - 0.17, 0, 0);
  const mCrown = M.mat(M.shadeM(wallColor, 0.06), { roughness: 0.7 });
  put(g, box(w - 0.16, 0.1, 0.08, mCrown), 0, h - 0.1, -d / 2 + 0.2);
  put(g, box(w - 0.16, 0.1, 0.08, mCrown), 0, h - 0.1, d / 2 - 0.2);
  const c1 = box(d - 0.16, 0.1, 0.08, mCrown); c1.rotation.y = Math.PI / 2;
  put(g, c1, -w / 2 + 0.2, h - 0.1, 0);
  const c2 = box(d - 0.16, 0.1, 0.08, mCrown); c2.rotation.y = Math.PI / 2;
  put(g, c2, w / 2 - 0.2, h - 0.1, 0);

  // 护墙板（下半墙木饰面 + 腰线 + 竖条分缝），让墙面有层次
  const wh = 0.95;
  const mWain = M.mat(M.shadeM(wallColor, -0.2), { roughness: 0.72 });
  put(g, box(w - 0.3, wh, 0.03, mWain), 0, 0, -d / 2 + 0.13);
  put(g, box(w - 0.3, wh, 0.03, mWain), 0, 0, d / 2 - 0.13);
  const wp1 = box(d - 0.3, wh, 0.03, mWain); wp1.rotation.y = Math.PI / 2;
  put(g, wp1, -w / 2 + 0.13, 0, 0);
  const wp2 = box(d - 0.3, wh, 0.03, mWain); wp2.rotation.y = Math.PI / 2;
  put(g, wp2, w / 2 - 0.13, 0, 0);
  const mRail = M.mat(M.shadeM(wallColor, -0.08), { roughness: 0.5 });
  put(g, box(w - 0.24, 0.05, 0.07, mRail), 0, wh, -d / 2 + 0.155);
  put(g, box(w - 0.24, 0.05, 0.07, mRail), 0, wh, d / 2 - 0.155);
  const rp1 = box(d - 0.24, 0.05, 0.07, mRail); rp1.rotation.y = Math.PI / 2;
  put(g, rp1, -w / 2 + 0.155, 0, 0);
  const rp2 = box(d - 0.24, 0.05, 0.07, mRail); rp2.rotation.y = Math.PI / 2;
  put(g, rp2, w / 2 - 0.155, 0, 0);
  const mGroove = M.mat(M.shadeM(wallColor, -0.32), { roughness: 0.8 });
  for (let x = -w / 2 + 0.55; x <= w / 2 - 0.45; x += 1.05) {
    put(g, box(0.016, wh - 0.08, 0.018, mGroove), x, 0.04, -d / 2 + 0.146);
    put(g, box(0.016, wh - 0.08, 0.018, mGroove), x, 0.04, d / 2 - 0.146);
  }
  for (let z = -d / 2 + 0.55; z <= d / 2 - 0.45; z += 1.05) {
    const g1 = box(0.016, wh - 0.08, 0.018, mGroove); g1.rotation.y = Math.PI / 2;
    put(g, g1, -w / 2 + 0.146, 0.04, z);
    const g2 = box(0.016, wh - 0.08, 0.018, mGroove); g2.rotation.y = Math.PI / 2;
    put(g, g2, w / 2 - 0.146, 0.04, z);
  }
  // 护墙板也不投影（保持室内主光作天光补光）
  g.traverse(o => { if (o.isMesh && !o.userData.noCastShadow) o.userData.noCastShadow = true; });

  // 房间尺寸留给 world.js 生成行走边界（防止穿出墙外）
  g.userData.roomBounds = { w, d, h };   // h 供第三人称大俯仰时夹住相机高度
  parent.add(g);
  return g;
}

/* ---------- 窗 / 发光窗墙 ---------- */
const glowWallMats = new Map();
export function glowWall(w, h, cols = 6, rows = 5, warm = true, tint = 0xffffff) {
  const key = `${cols}|${rows}|${warm}|${tint}`;
  let mat = glowWallMats.get(key);
  if (!mat) {
    const t = windowsTex(cols, rows, warm);
    mat = new THREE.MeshBasicNodeMaterial({ map: t, color: tint, side: THREE.DoubleSide });
    mat.userData.__sharedMat = true;
    glowWallMats.set(key, mat);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.y = h / 2;
  return m;
}

/* 带窗框的窗（室内透光），返回 Group，正面朝 +z */
export function windowPanel(w = 2.2, h = 1.5, opts = {}) {
  const g = new THREE.Group();
  const frameMat = M.mat(opts.frame ?? 0x2f3742, { roughness: 0.55, metalness: 0.25 });
  const t = 0.07;
  put(g, box(w + t, t, 0.1, frameMat), 0, h / 2 - t / 2, 0);
  put(g, box(w + t, t, 0.1, frameMat), 0, -h / 2 - t / 2, 0);
  put(g, box(t, h, 0.1, frameMat), -w / 2 - t / 2, -h / 2, 0);
  put(g, box(t, h, 0.1, frameMat), w / 2 - t / 2, -h / 2, 0);
  put(g, box(t * 0.6, h, 0.08, frameMat), 0, -h / 2, 0);
  put(g, box(w, t * 0.6, 0.08, frameMat), 0, 0, 0);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    opts.night
      ? new THREE.MeshBasicNodeMaterial({ map: M.TEX.cityWindows(opts.cols ?? 8, opts.rows ?? 5, opts.warm !== false), side: THREE.DoubleSide })
      : M.glassMat(0xbfe0ff, 0.35));
  if (opts.night) glass.material.userData.__sharedMat = true;
  glass.position.z = 0.01;
  g.add(glass);
  return g;
}

/* ---------- 家具 ---------- */
export function table(w, d, h = 0.75, topColor = 0x8a5a34, opts = {}) {
  const g = new THREE.Group();
  const mTop = opts.glass ? M.glassMat(0xcfe8ff, 0.3) : M.woodMat(topColor, { roughness: 0.42, metalness: 0.05 });
  // 桌面：厚台面 + 倒角边（边缘高光过渡）+ 裙板
  const topT = 0.055;
  put(g, box(w, topT, d, mTop, h - topT), 0, 0, 0);
  const mApron = M.mat(M.shadeM(topColor, -0.16), { roughness: 0.6 });
  put(g, box(w - 0.14, 0.07, 0.035, mApron, h - topT - 0.075), 0, 0, -d / 2 + 0.07);
  put(g, box(w - 0.14, 0.07, 0.035, mApron, h - topT - 0.075), 0, 0, d / 2 - 0.07);
  const ap1 = box(0.035, 0.07, d - 0.14, mApron, h - topT - 0.075);
  put(g, ap1, -w / 2 + 0.07, 0, 0);
  const ap2 = box(0.035, 0.07, d - 0.14, mApron, h - topT - 0.075);
  put(g, ap2, w / 2 - 0.07, 0, 0);
  if (opts.pedestal) {
    // 中柱 + 底盘（咖啡馆小圆桌）
    const mP = M.mat(M.shadeM(topColor, -0.3), { roughness: 0.4, metalness: 0.35 });
    put(g, lathe([[0.26, 0], [0.24, 0.02], [0.07, 0.05], [0.05, 0.08], [0.055, h - topT - 0.1], [0.075, h - topT - 0.08], [0.07, h - topT]], mP), 0, 0, 0, 18);
  } else {
    // 车削桌腿（上粗下细 + 脚跟收分）
    const mT = M.mat(M.shadeM(topColor, -0.22), { roughness: 0.55 });
    const legH = h - topT;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      put(g, lathe([
        [0.035, 0], [0.042, 0.015], [0.03, 0.06], [0.024, 0.14],
        [0.026, legH * 0.55], [0.03, legH * 0.8], [0.035, legH * 0.93], [0.028, legH]
      ], mT), sx * (w / 2 - 0.09), 0, sz * (d / 2 - 0.09), 12);
    }
  }
  return g;
}

export function chair(color = 0x4a5a78, opts = {}) {
  const g = new THREE.Group();
  const m = M.mat(color, { roughness: 0.72 });
  const mLeg = M.mat(0x8a929c, { roughness: 0.38, metalness: 0.7 });
  // 坐垫：软倒角
  g.add(box(0.4, 0.065, 0.4, m, 0.44, { cham: 0.024 }));
  // 靠背：两根立柱 + 弧形排列的背板条
  const mBack = M.mat(M.shadeM(color, -0.06), { roughness: 0.72 });
  for (const s of [-1, 1]) {
    g.add(tube([
      new THREE.Vector3(s * 0.165, 0.47, -0.16),
      new THREE.Vector3(s * 0.172, 0.62, -0.185),
      new THREE.Vector3(s * 0.168, 0.9, -0.17)
    ], [0.017, 0.014, 0.016], mLeg, 6));
  }
  const segs = 5;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1), x = (t - 0.5) * 0.34;
    const slat = box(0.062, 0.16, 0.028, mBack, 0, { cham: 0.01 });
    slat.position.set(x, 0.76, -0.185 + Math.pow(t - 0.5, 2) * 0.12);
    slat.rotation.y = (t - 0.5) * 0.5;
    g.add(slat);
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    g.add(tube([
      new THREE.Vector3(sx * 0.16, 0.44, sz * 0.16),
      new THREE.Vector3(sx * 0.155, 0.22, sz * 0.168),
      new THREE.Vector3(sx * 0.14, 0, sz * 0.15)
    ], [0.017, 0.016, 0.02], mLeg, 6));
  }
  if (opts.cushion !== false) {
    g.add(box(0.36, 0.05, 0.36, M.mat(M.shadeM(color, 0.18), { roughness: 0.92 }), 0.505, { cham: 0.02 }));
  }
  return g;
}

export function stool(h = 0.62, color = 0x5a4632) {
  const g = new THREE.Group();
  const m = M.mat(color, { roughness: 0.6 });
  // 车削凳面（边缘圆润）+ 中柱 + 斜撑
  put(g, lathe([[0, 0], [0.13, 0], [0.17, 0.018], [0.185, 0.045], [0.175, h - 0.02], [0.15, h]], m), 0, 0, 0, 18);
  const mP = M.mat(0x2b2f38, { roughness: 0.5, metalness: 0.4 });
  put(g, lathe([[0.028, 0], [0.024, h * 0.4], [0.03, h * 0.75], [0.045, h - 0.06]], mP), 0, 0, 0, 14);
  for (const s of [-1, 1]) {
    g.add(tube([
      new THREE.Vector3(0.02, h * 0.28, 0),
      new THREE.Vector3(s * 0.09, h * 0.2, s * 0.07),
      new THREE.Vector3(s * 0.16, 0.01, s * 0.13)
    ], [0.014, 0.012, 0.01], mP, 6));
  }
  return g;
}

export function sofa(w = 1.9, color = 0x37506e) {
  const g = new THREE.Group();
  const m = M.leatherMat(color, { roughness: 0.86 });
  const mD = M.leatherMat(M.shadeM(color, -0.1), { roughness: 0.86 });
  const mC = M.leatherMat(M.shadeM(color, 0.1), { roughness: 0.9 });
  // 底座框架（倒角）+ 圆润扶手（胶囊）+ 分体坐垫 + 软靠背枕
  put(g, box(w, 0.3, 0.82, mD, 0.1, { cham: 0.03 }), 0, 0, 0);
  put(g, box(w - 0.36, 0.55, 0.24, m, 0.36, { cham: 0.05 }), 0, 0, -0.3);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, w / 2 - 0.5, 6, 14), mD);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(s * (w / 2 - 0.13), 0.5, 0);
    arm.scale.z = 1.35;
    g.add(arm);
  }
  const nSeat = Math.max(2, Math.round(w / 0.85));
  for (let i = 0; i < nSeat; i++) {
    const cw = (w - 0.4) / nSeat - 0.03;
    const cx = -((w - 0.4) / 2) + cw / 2 + 0.015 + i * ((w - 0.4) / nSeat);
    put(g, box(cw, 0.14, 0.62, mC, 0.38, { cham: 0.045 }), cx, 0, 0.02);
    const back = box(cw - 0.02, 0.3, 0.14, mC, 0.48, { cham: 0.05 });
    back.position.set(cx, 0.63, -0.2);
    back.rotation.x = -0.16;
    g.add(back);
  }
  // 四只小木脚
  const mFoot = M.mat(0x4a3a2c, { roughness: 0.6 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    put(g, lathe([[0.03, 0], [0.024, 0.05], [0.02, 0.1]], mFoot), sx * (w / 2 - 0.12), 0, sz * 0.28, 8);
  }
  return g;
}

/* 吧台 / 收银台 / 前台：踢脚 + 拼板柜体 + 厚台面倒角 + 黄铜点缀（借鉴 oersted-lab 的叠层建模） */
export function counter(len = 4, h = 1.05, topColor = 0x6d4b2f, bodyColor = 0x2f3a4a, opts = {}) {
  const g = new THREE.Group();
  const bodyH = h - 0.06;
  const mTop = opts.top === "marble"
    ? M.marbleMat("#e9e5dc", "#9a938a", { roughness: 0.28, metalness: 0.1 })
    : M.woodMat(topColor, { roughness: 0.34, metalness: 0.08 });
  const mBody = M.woodMat(bodyColor, { roughness: 0.62 });
  const mTrim = M.mat(M.shadeM(bodyColor, -0.24), { roughness: 0.55 });
  const mBrass = M.metalMat(0xc9a13c, 0.32);

  // 踢脚内缩
  put(g, box(len - 0.14, 0.09, 0.5, mTrim, 0), 0, 0, 0);
  // 柜体
  put(g, box(len, bodyH - 0.09, 0.6, mBody, 0.09), 0, 0, 0);
  // 台面：双层叠出圆润前沿（上板略宽、下板收进）
  put(g, box(len + 0.12, 0.05, 0.74, mTop, h - 0.06, { cham: 0.016 }), 0, 0, 0);
  put(g, box(len + 0.02, 0.025, 0.66, M.mat(M.shadeM(topColor, -0.1), { roughness: 0.46 }), h - 0.085), 0, 0, 0);
  // 正面 / 背面竖向拼板缝 + 黄铜装饰钉
  const n = Math.max(2, Math.round(len / 0.85));
  for (let i = 1; i < n; i++) {
    const x = -len / 2 + (i * len) / n;
    put(g, box(0.016, bodyH - 0.16, 0.02, mTrim, 0.1), x, 0, 0.298);
    put(g, box(0.016, bodyH - 0.16, 0.02, mTrim, 0.1), x, 0, -0.298);
  }
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + ((i + 0.5) * len) / n;
    put(g, cyl(0.014, 0.014, 0.014, mBrass, 0, 8), x, bodyH - 0.13, 0.306);
    put(g, cyl(0.014, 0.014, 0.014, mBrass, 0, 8), x, bodyH - 0.13, -0.306);
  }
  // 黄铜脚踏杆（酒吧）
  if (opts.rail) {
    const rail = tube([
      new THREE.Vector3(-len / 2 + 0.2, 0.16, 0.46),
      new THREE.Vector3(-len / 2 + 0.5, 0.16, 0.46),
      new THREE.Vector3(len / 2 - 0.5, 0.16, 0.46),
      new THREE.Vector3(len / 2 - 0.2, 0.16, 0.46)
    ], [0.024, 0.024, 0.024, 0.024], mBrass, 8);
    g.add(rail);
    for (let i = 0; i < 3; i++) {
      const x = -len / 2 + 0.5 + (i * (len - 1.0)) / 2;
      g.add(tube([
        new THREE.Vector3(x, 0.16, 0.46),
        new THREE.Vector3(x, 0.12, 0.38),
        new THREE.Vector3(x, 0.1, 0.3)
      ], 0.016, mBrass, 6));
    }
  }
  return g;
}

/* 货架：金属立柱 + 层板 + 价格条 + 混合商品（盒装 / 罐装 / 瓶装），不再是清一色方块 */
export function shelfPolicy(w = 2.2, h = 2.1, d = 0.5, color = 0x5c6472, items = 4, opts = {}) {
  const g = new THREE.Group();
  const m = M.mat(color, { roughness: 0.5, metalness: 0.45 });
  const mDark = M.mat(M.shadeM(color, -0.16), { roughness: 0.55, metalness: 0.4 });
  put(g, box(w, h, 0.04, mDark), 0, 0, -d / 2);
  // 两侧立柱 + 顶檐
  put(g, box(0.05, h, d, mDark), -w / 2 + 0.025, 0, 0);
  put(g, box(0.05, h, d, mDark), w / 2 - 0.025, 0, 0);
  put(g, box(w, 0.07, d + 0.04, m), 0, h - 0.07, 0);
  for (let i = 0; i < items; i++) {
    const y = 0.35 + i * ((h - 0.4) / items);
    put(g, box(w, 0.04, d, m), 0, y, 0);
    // 层板前沿价签条
    put(g, box(w - 0.06, 0.035, 0.012, M.mat(0xf2f0e8, { roughness: 0.6 }), y), 0, 0, d / 2 + 0.006);
  }
  const pal = [0xd05a5a, 0x5aa0d0, 0xd8c05a, 0x6ad09a, 0xb07ad0, 0xe08a3c, 0x4ac0c8];
  const rnd = M.seeded(4242 + ((w * 10) | 0));
  for (let i = 0; i < items; i++) {
    const y = 0.39 + i * ((h - 0.4) / items);
    let x = -w / 2 + 0.12;
    while (x < w / 2 - 0.26) {
      const kind = rnd();
      const col = M.mat(pal[(rnd() * pal.length) | 0], { roughness: 0.55 });
      if (kind < 0.42) {
        // 盒装：宽窄高低随机
        const bw = 0.12 + rnd() * 0.08, bh = 0.14 + rnd() * 0.12;
        put(g, box(bw, bh, 0.26 + rnd() * 0.06, col, 0, { cham: 0.012 }), x, y, 0);
        x += bw + 0.05 + rnd() * 0.03;
      } else if (kind < 0.72) {
        // 罐装
        const rr = 0.036 + rnd() * 0.014;
        put(g, lathe([[rr, 0], [rr * 1.04, 0.01], [rr * 1.04, 0.1 + rnd() * 0.03], [rr * 0.86, 0.125 + rnd() * 0.03]], col, 0, 12), x + 0.045, y, 0.02 * (rnd() - 0.5), 0);
        x += 0.12;
      } else {
        // 瓶装：细颈 + 瓶盖
        const bh = 0.22 + rnd() * 0.06;
        put(g, lathe([[0, 0], [0.04, 0], [0.046, 0.015], [0.046, bh * 0.62], [0.022, bh * 0.8], [0.017, bh * 0.94], [0.019, bh]], col, 0, 12), x + 0.045, y, 0);
        put(g, cyl(0.018, 0.018, 0.028, M.mat(0x2a2d33, { roughness: 0.5 }), 0, 10), x + 0.045, bh, 0);
        x += 0.115;
      }
    }
  }
  return g;
}

/* ============ 精细道具（咖啡机 / 甜品柜 / 收银机 / 酒瓶 / 杯具 / 台球桌 / 挂钟 / 衣柜 / 床 / 显示器） ============ */

/* 意式咖啡机：不锈钢机身 + 黄铜饰条 + 冲煮头 + 手柄 + 蒸汽棒 + 压力表 + 温杯架 */
export function espressoMachine() {
  const g = new THREE.Group();
  const mSteel = M.metalMat(0xc3c9d0, 0.26);
  const mDark = M.mat(0x22262c, { roughness: 0.5, metalness: 0.35 });
  const mBrass = M.metalMat(0xc9a13c, 0.3);
  put(g, box(0.96, 0.44, 0.5, mSteel, 0, { cham: 0.02 }), 0, 0, 0);
  // 前面板内嵌 + 黄铜腰线
  put(g, box(0.9, 0.3, 0.02, M.mat(0x2b3038, { roughness: 0.4, metalness: 0.4 }), 0), 0, 0.1, 0.245);
  put(g, box(0.96, 0.018, 0.52, mBrass, 0), 0, 0.44, 0);
  // 冲煮头 ×2 + 手柄
  for (const sx of [-0.22, 0.22]) {
    put(g, cyl(0.06, 0.062, 0.09, mSteel, 0, 16), sx, 0.24, 0.225);
    put(g, cyl(0.052, 0.05, 0.035, mDark, 0, 14), sx, 0.19, 0.225);
    // 手柄（黑檀手柄向右前方伸出）
    const port = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.15, 10), mDark);
    port.rotation.z = Math.PI / 2; port.rotation.y = 0.25;
    port.position.set(sx + 0.08, 0.17, 0.32);
    g.add(port);
  }
  // 滴水盘（格栅）
  put(g, box(0.86, 0.03, 0.16, mDark, 0), 0, 0.36, 0.32);
  for (let i = 0; i < 7; i++) put(g, box(0.08, 0.008, 0.12, mSteel, 0), -0.33 + i * 0.11, 0.39, 0.32);
  // 蒸汽棒（弯管）
  for (const sx of [-0.43, 0.43]) {
    g.add(tube([
      new THREE.Vector3(sx, 0.3, 0.2),
      new THREE.Vector3(sx * 1.04, 0.22, 0.3),
      new THREE.Vector3(sx * 1.06, 0.04, 0.34)
    ], [0.012, 0.01, 0.008], mSteel, 6));
  }
  // 压力表
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.018, 20), mBrass);
  gauge.rotation.x = Math.PI / 2; gauge.position.set(0, 0.33, 0.256);
  g.add(gauge);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.038, 20), new THREE.MeshBasicNodeMaterial({ map: M.TEX.gauge() }));
  face.position.set(0, 0.33, 0.266);
  g.add(face);
  // 指示灯 ×3
  for (let i = 0; i < 3; i++) {
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), M.emissiveMat(i === 0 ? 0x6ff0a0 : i === 1 ? 0xffb066 : 0x6fd0ff, 1.4));
    led.position.set(-0.36 + i * 0.05, 0.13, 0.256);
    g.add(led);
  }
  // 顶部温杯架 + 杯子
  for (const sx of [-0.4, 0.4]) put(g, box(0.02, 0.1, 0.44, mBrass, 0), sx, 0.44, 0);
  put(g, box(0.8, 0.014, 0.014, mBrass, 0), 0, 0.54, 0.21);
  put(g, box(0.8, 0.014, 0.014, mBrass, 0), 0, 0.54, -0.21);
  for (let i = 0; i < 4; i++) {
    const c = lathe([[0.036, 0], [0.04, 0.012], [0.045, 0.07], [0.042, 0.086], [0.036, 0.088]], M.mat(0xf4f1ea, { roughness: 0.3 }), 0, 12);
    put(g, c, -0.27 + i * 0.18, 0.45, 0.02 * (i % 2 ? 1 : -1), 16);
  }
  return g;
}

/* 甜品展示柜：木底座 + 金属框 + 玻璃 + 两层糕点（牛角包 / 玛芬 / 曲奇）+ 价签 */
export function pastryCase(w = 2.1, d = 0.78, h = 0.74) {
  const g = new THREE.Group();
  const mWood = M.woodMat(0x4a3526, { roughness: 0.5 });
  const mFrame = M.metalMat(0xb8bec6, 0.28);
  const baseH = 0.16;
  put(g, box(w, baseH, d, mWood, 0, { cham: 0.014 }), 0, 0, 0);
  put(g, box(w + 0.02, 0.03, d + 0.02, mFrame, 0), 0, baseH - 0.02, 0);
  // 玻璃罩
  const gh = h - baseH;
  const glass = M.glassMat(0xcfe8ff, 0.18);
  put(g, box(w - 0.04, gh, 0.012, glass, 0), 0, baseH, d / 2 - 0.02);
  put(g, box(0.012, gh, d - 0.04, glass, 0), -w / 2 + 0.02, baseH, 0);
  put(g, box(0.012, gh, d - 0.04, glass, 0), w / 2 - 0.02, baseH, 0);
  // 金属顶框
  put(g, box(w, 0.03, 0.04, mFrame, 0), 0, h - 0.03, d / 2 - 0.02);
  put(g, box(w, 0.03, 0.04, mFrame, 0), 0, h - 0.03, -d / 2 + 0.02);
  for (const sx of [-w / 2 + 0.02, w / 2 - 0.02]) put(g, box(0.035, 0.035, d, mFrame, 0), sx, h - 0.035, 0);
  // 中间玻璃搁板
  put(g, box(w - 0.06, 0.012, d - 0.06, glass, 0), 0, baseH + gh * 0.5, 0);
  // 托盘
  const mTray = M.metalMat(0x8d949c, 0.4);
  put(g, box(w - 0.14, 0.012, d - 0.16, mTray, 0), 0, baseH, 0);
  put(g, box(w - 0.14, 0.012, d - 0.16, mTray, 0), 0, baseH + gh * 0.5 + 0.006, 0);
  // 糕点
  const mBread = M.mat(0xc98a45, { roughness: 0.72 });
  const mBreadD = M.mat(0xa86a30, { roughness: 0.75 });
  const mMuffin = M.mat(0xd9b06a, { roughness: 0.8 });
  const mChoco = M.mat(0x5a3520, { roughness: 0.5 });
  const rnd = M.seeded(818);
  for (let i = 0; i < 5; i++) {
    const x = -w / 2 + 0.3 + i * ((w - 0.6) / 4);
    // 下层：牛角包（半环）+ 曲奇
    const cro = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.028, 8, 12, Math.PI * 1.25), mBread);
    cro.rotation.x = Math.PI / 2; cro.rotation.z = rnd() * 2;
    cro.position.set(x, baseH + 0.045, d * 0.12 - 0.02);
    g.add(cro);
    put(g, cyl(0.048, 0.05, 0.022, mBreadD, 0, 16), x - 0.04, baseH + 0.02, -d * 0.14 + 0.02);
    // 上层：玛芬（杯 + 圆顶）或巧克力蛋糕
    if (i % 2 === 0) {
      put(g, lathe([[0.042, 0], [0.05, 0.02], [0.052, 0.055], [0.046, 0.062]], mMuffin, 0, 12), x, baseH + gh * 0.5 + 0.03, 0);
      const top = lathe([[0.0, 0.062], [0.055, 0.045], [0.062, 0.01], [0.052, 0]], mBread, 0, 12);
      put(g, top, x, baseH + gh * 0.5 + 0.03, 0);
    } else {
      put(g, cyl(0.055, 0.055, 0.05, mChoco, 0, 16), x, baseH + gh * 0.5 + 0.02, 0);
      put(g, cyl(0.02, 0.014, 0.012, M.mat(0xd05a5a, { roughness: 0.4 }), 0, 10), x, baseH + gh * 0.5 + 0.07, 0);
    }
    // 前沿小价签
    put(g, box(0.11, 0.045, 0.01, M.mat(0xf6f3e8, { roughness: 0.6 }), 0), x, baseH + 0.03, d / 2 - 0.025);
  }
  return g;
}

/* 收银机：底座 + 按键矩阵 + 客显屏 + 卡槽 */
export function cashRegister() {
  const g = new THREE.Group();
  const mBody = M.mat(0x2b2f36, { roughness: 0.45, metalness: 0.25 });
  const mSteel = M.metalMat(0x9aa3ad, 0.34);
  const mKey = M.mat(0xd8dde3, { roughness: 0.5 });
  put(g, box(0.38, 0.14, 0.34, mBody, 0, { cham: 0.016 }), 0, 0, 0);
  put(g, box(0.36, 0.02, 0.32, mSteel, 0), 0, 0.14, 0);
  // 按键 4×3
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const key = box(0.055, 0.018, 0.045, c === 3 ? M.mat(0xe0704a, { roughness: 0.5 }) : mKey, 0, { cham: 0.008 });
    put(g, key, -0.12 + c * 0.075, 0.16, 0.06 + r * 0.062);
  }
  // 客显屏（朝顾客斜立）
  const disp = new THREE.Group();
  put(disp, box(0.2, 0.12, 0.03, mBody, 0, { cham: 0.01 }), 0, 0, 0);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.09), M.emissiveMat(0x7fe8ff, 0.95));
  scr.position.set(0, 0.06, 0.017);
  disp.add(scr);
  disp.position.set(0.05, 0.14, -0.1);
  disp.rotation.x = -0.35;
  put(disp, box(0.04, 0.12, 0.04, mSteel, 0), 0, -0.12, 0);
  g.add(disp);
  // 钱箱缝 + 小票出口
  put(g, box(0.3, 0.012, 0.012, mSteel, 0), 0, 0.075, 0.172);
  put(g, box(0.14, 0.02, 0.2, mSteel, 0), -0.1, 0.18, -0.04);
  return g;
}

/* 酒瓶（车削瓶身 + 瓶颈 + 瓶盖 + 标签环） */
export function bottle(colorHex = 0x2f5a3a, h = 0.32, labelHex = 0xe8dcc0) {
  const g = new THREE.Group();
  const mGlass = M.mat(colorHex, { roughness: 0.18, metalness: 0.15 });
  const bodyH = h * 0.62;
  put(g, lathe([
    [0, 0], [0.044, 0], [0.048, 0.012], [0.048, bodyH * 0.9], [0.036, bodyH + h * 0.05],
    [0.02, bodyH + h * 0.12], [0.016, h * 0.9], [0.019, h * 0.95], [0.018, h]
  ], mGlass, 0, 16), 0, 0, 0);
  // 标签环
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(0.0492, 0.0492, h * 0.24, 16, 1, true), M.mat(labelHex, { roughness: 0.7, side: THREE.DoubleSide }));
  lab.position.y = h * 0.26;
  g.add(lab);
  // 瓶盖
  put(g, cyl(0.019, 0.019, 0.02, M.metalMat(0xc9a13c, 0.3), 0, 10), 0, h, 0);
  return g;
}

/* 马克杯 / 咖啡杯 + 碟 */
export function mug(colorHex = 0xf4f1ea, opts = {}) {
  const g = new THREE.Group();
  const m = M.mat(colorHex, { roughness: 0.28 });
  const r = opts.r ?? 0.045, h = opts.h ?? 0.09;
  put(g, lathe([[0, 0], [r * 0.86, 0], [r * 0.94, 0.008], [r, h * 0.72], [r * 0.96, h], [r * 0.86, h]], m, 0, 14), 0, 0, 0);
  // 杯耳
  g.add(tube([
    new THREE.Vector3(r * 0.96, h * 0.72, 0),
    new THREE.Vector3(r * 1.5, h * 0.6, 0),
    new THREE.Vector3(r * 1.42, h * 0.26, 0),
    new THREE.Vector3(r * 0.94, h * 0.2, 0)
  ], [0.007, 0.008, 0.008, 0.007], m, 6));
  if (opts.saucer !== false) {
    put(g, lathe([[0, 0], [r * 1.2, 0], [r * 1.65, 0.006], [r * 1.72, 0.014], [r * 1.6, 0.016]], M.mat(0xece7dc, { roughness: 0.32 }), 0, 16), 0, -0.014, 0);
  }
  return g;
}

/* 台球桌：木框 + 绿呢 + 缓冲边 + 袋口 + 桌腿 + 三角摆球 + 球杆 */
export function poolTable() {
  const g = new THREE.Group();
  const mWood = M.woodMat(0x5a3520, { roughness: 0.42 });
  const mWoodD = M.woodMat(0x3a2214, { roughness: 0.5 });
  const mFelt = M.mat(0x1f6b46, { roughness: 0.92 });
  const mPocket = M.mat(0x0c0d10, { roughness: 0.8 });
  const W = 2.5, D = 1.4, H = 0.76;
  // 桌腿（车削）
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    put(g, lathe([[0.09, 0], [0.1, 0.03], [0.07, 0.12], [0.075, H - 0.2], [0.11, H - 0.12], [0.12, H - 0.1]], mWoodD, 0, 12), sx * (W / 2 - 0.22), 0, sz * (D / 2 - 0.18));
  }
  // 桌框 + 台面
  put(g, box(W + 0.24, 0.16, D + 0.24, mWoodD, H - 0.16, { cham: 0.02 }), 0, 0, 0);
  put(g, box(W, 0.05, D, mFelt, H - 0.03), 0, 0, 0);
  // 缓冲边（四条，内缩）
  const cushion = 0.06;
  put(g, box(W + 0.02, 0.05, cushion, mFelt, H + 0.01), 0, 0, -D / 2 + cushion / 2 - 0.01);
  put(g, box(W + 0.02, 0.05, cushion, mFelt, H + 0.01), 0, 0, D / 2 - cushion / 2 + 0.01);
  put(g, box(cushion, 0.05, D + 0.02, mFelt, H + 0.01), -W / 2 + cushion / 2 - 0.01, 0, 0);
  put(g, box(cushion, 0.05, D + 0.02, mFelt, H + 0.01), W / 2 - cushion / 2 + 0.01, 0, 0);
  // 袋口（6 个）
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) {
    if (sx === 0 && false) continue;
    put(g, cyl(0.062, 0.062, 0.03, mPocket, 0, 14), sx * (W / 2 - 0.02), H - 0.01, sz * (D / 2 - 0.02));
  }
  for (const sz of [-1, 1]) put(g, cyl(0.062, 0.062, 0.03, mPocket, 0, 14), 0, H - 0.01, sz * (D / 2 - 0.02));
  // 黄铜角饰
  const mBrass = M.metalMat(0xc9a13c, 0.3);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    put(g, box(0.08, 0.08, 0.08, mBrass, 0, { cham: 0.014 }), sx * (W / 2 + 0.05), H - 0.1, sz * (D / 2 + 0.05));
  }
  // 球：白球 + 三角形摆球
  const cols = [0xd8b23c, 0x2f5fae, 0xc0392b, 0x6a3fa0, 0xd8722c, 0x2f7a4a, 0x8a2a2a, 0x1b1d22, 0xd8b23c, 0x2f5fae];
  const rnd = M.seeded(606);
  for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), M.mat(cols[(row * 4 + i) % cols.length], { roughness: 0.18 }));
    ball.position.set(-0.62 + row * 0.055, H + 0.03, -row * 0.05 + i * 0.105);
    g.add(ball);
  }
  const cueBall = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), M.mat(0xf2f0e8, { roughness: 0.15 }));
  cueBall.position.set(0.66, H + 0.03, 0.16 + rnd() * 0.04);
  g.add(cueBall);
  // 球杆（斜靠在桌边）
  g.add(tube([
    new THREE.Vector3(W / 2 + 0.14, 0.02, -D / 2 + 0.3),
    new THREE.Vector3(W / 2 + 0.1, H * 0.9, -D / 2 + 0.12)
  ], [0.016, 0.008], M.woodMat(0xc9a06a, { roughness: 0.4 }), 8));
  return g;
}

/* 挂钟（金属圈 + 表盘贴图 + 指针）；默认面向 +z，原点在表心 */
export function wallClock(r = 0.24) {
  const g = new THREE.Group();
  const mRim = M.mat(0x22262c, { roughness: 0.4, metalness: 0.5 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.055, 28), mRim);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  const face = new THREE.Mesh(new THREE.CircleGeometry(r * 0.93, 28),
    new THREE.MeshBasicNodeMaterial({ map: M.TEX.clockFace() }));
  face.position.z = 0.029;
  g.add(face);
  // 指针（10:08 经典摆位）
  const mHand = M.mat(0x1b1d21, { roughness: 0.5 });
  const hand = (L, wdt, z, ang) => {
    const geo = new THREE.BoxGeometry(wdt, L, 0.012);
    geo.translate(0, L * 0.38, 0);
    const m = new THREE.Mesh(geo, mHand);
    m.position.z = z;
    m.rotation.z = ang;
    g.add(m);
  };
  hand(r * 0.55, 0.026, 0.04, -0.62);
  hand(r * 0.8, 0.016, 0.046, 0.32);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), M.metalMat(0xc9a13c, 0.3));
  cap.position.z = 0.05;
  g.add(cap);
  return g;
}

/* 衣柜 / 双开门柜体：木纹 + 门缝 + 黄铜把手 + 顶檐 + 柜脚 */
export function wardrobe(w = 1.3, h = 2.1, d = 0.6, color = 0x7a5a3c) {
  const g = new THREE.Group();
  const mBody = M.woodMat(color, { roughness: 0.56 });
  const mDoor = M.woodMat(M.shadeM(color, 0.06), { roughness: 0.48 });
  const mDark = M.mat(M.shadeM(color, -0.28), { roughness: 0.6 });
  const mBrass = M.metalMat(0xc9a13c, 0.32);
  put(g, box(0.06, 0.08, 0.06, mDark, 0), -w / 2 + 0.07, 0, d / 2 - 0.07);
  put(g, box(0.06, 0.08, 0.06, mDark, 0), w / 2 - 0.07, 0, d / 2 - 0.07);
  put(g, box(0.06, 0.08, 0.06, mDark, 0), -w / 2 + 0.07, 0, -d / 2 + 0.07);
  put(g, box(0.06, 0.08, 0.06, mDark, 0), w / 2 - 0.07, 0, -d / 2 + 0.07);
  put(g, box(w, h - 0.08, d, mBody, 0.08, { cham: 0.016 }), 0, 0, 0);
  put(g, box(w + 0.08, 0.06, d + 0.08, mDark, 0), 0, h, 0);
  // 两扇门
  const dw = w / 2 - 0.035;
  for (const s of [-1, 1]) {
    put(g, box(dw, h - 0.24, 0.03, mDoor, 0, { cham: 0.012 }), s * (dw / 2 + 0.015), 0.13, d / 2 + 0.012);
    put(g, cyl(0.013, 0.013, 0.16, mBrass, 0, 10), s * 0.055, h * 0.52, d / 2 + 0.042);
  }
  return g;
}

/* 床：木床架 + 倒角床垫 + 被子 + 两只枕头 + 床头板 */
export function bed(w = 1.5, len = 2.05) {
  const g = new THREE.Group();
  const mFrame = M.woodMat(0x5a4030, { roughness: 0.55 });
  const mSheet = M.leatherMat(0xe8e4dc, { roughness: 0.9 });
  const mBlanket = M.leatherMat(0x5a6d8c, { roughness: 0.92 });
  const mPillow = M.leatherMat(0xf2efe8, { roughness: 0.88 });
  // 床头板（车削顶饰）
  put(g, box(w + 0.06, 0.95, 0.07, mFrame, 0, { cham: 0.02 }), 0, 0, -len / 2 - 0.02);
  put(g, lathe([[0.05, 0], [0.06, 0.03], [0.04, 0.07], [0.055, 0.12], [0.035, 0.16]], mFrame, 0, 12), -w / 2 - 0.02, 0.95, -len / 2 - 0.02);
  put(g, lathe([[0.05, 0], [0.06, 0.03], [0.04, 0.07], [0.055, 0.12], [0.035, 0.16]], mFrame, 0, 12), w / 2 + 0.02, 0.95, -len / 2 - 0.02);
  // 床脚 + 侧板
  put(g, box(0.08, 0.24, 0.08, mFrame, 0), -w / 2 + 0.06, 0, len / 2 - 0.06);
  put(g, box(0.08, 0.24, 0.08, mFrame, 0), w / 2 - 0.06, 0, len / 2 - 0.06);
  put(g, box(w + 0.04, 0.2, len, mFrame, 0, { cham: 0.016 }), 0, 0.2, 0);
  // 床垫
  put(g, box(w - 0.04, 0.2, len - 0.04, mSheet, 0, { cham: 0.05 }), 0, 0.4, 0);
  // 被子（盖住下半段，带翻折边）
  put(g, box(w - 0.02, 0.07, len * 0.56, mBlanket, 0, { cham: 0.035 }), 0, 0.56, len * 0.2);
  put(g, box(w - 0.04, 0.06, 0.16, M.leatherMat(M.shadeM(0x5a6d8c, 0.14), { roughness: 0.9 }), 0, { cham: 0.03 }), 0, 0.6, len * 0.2 - len * 0.28 + 0.06);
  // 两只枕头
  for (const sx of [-1, 1]) {
    const p = box(0.58, 0.12, 0.38, mPillow, 0, { cham: 0.055 });
    p.position.set(sx * 0.33, 0.66, -len / 2 + 0.32);
    p.rotation.x = -0.1;
    g.add(p);
  }
  return g;
}

/* 显示器 / 一体机（带支架与发光屏） */
export function monitor(w = 0.52, h = 0.32, screenHex = 0x8fd0ff) {
  const g = new THREE.Group();
  const mBody = M.mat(0x1b1e24, { roughness: 0.4, metalness: 0.3 });
  const mStand = M.metalMat(0x8a929c, 0.4);
  put(g, cyl(0.1, 0.12, 0.02, mStand, 0, 16), 0, 0, 0);
  put(g, box(0.04, 0.16, 0.03, mStand, 0), 0, 0.02, -0.02);
  const body = box(w, h, 0.03, mBody, 0, { cham: 0.012 });
  body.position.set(0, 0.2 + h / 2, 0);
  body.rotation.x = -0.06;
  g.add(body);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), M.emissiveMat(screenHex, 0.5));
  scr.position.set(0, 0.2 + h / 2, 0.017);
  scr.rotation.x = -0.06;
  g.add(scr);
  return g;
}

export function plant(h = 1.2) {
  const g = new THREE.Group();
  // 陶盆：车削轮廓（盆沿外翻 + 圈足），打破圆柱的呆板
  put(g, lathe([[0.16, 0], [0.175, 0.02], [0.17, 0.05], [0.15, 0.14], [0.2, 0.3], [0.205, 0.33], [0.185, 0.34]], M.mat(0xa8613c, { roughness: 0.8 })), 0, 0, 0, 20);
  put(g, lathe([[0, 0.28], [0.16, 0.28], [0.185, 0.34]], M.mat(0x3a2e22, { roughness: 0.95 })), 0, 0, 0, 20);
  const rand = M.seeded(717);
  const mLeaf = M.mat(0x3e7a44, { roughness: 0.72, side: THREE.DoubleSide });
  const mLeaf2 = M.mat(0x2f5f38, { roughness: 0.78, side: THREE.DoubleSide });
  // 叶片：弯曲的条带面片（沿抛物线弯曲 + 宽度收尖），不再是锥体
  function blade(len, wdt, mat, lean) {
    const segs = 6, P = [], N = [], U = [], I = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y = len * t;
      const droop = Math.pow(t, 2) * len * 0.45 * lean;
      const w = wdt * (1 - t * 0.92);
      P.push(-w, y - droop, 0, w, y - droop, 0);
      N.push(0, 0.35, 1, 0, 0.35, 1);
      U.push(0, t, 1, t);
      if (i < segs) {
        const a = i * 2;
        I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(I);
    return new THREE.Mesh(geo, mat);
  }
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2 + rand() * 0.5;
    const len = (0.5 + rand() * 0.4) * h;
    const b = blade(len, 0.075 + rand() * 0.045, i % 2 ? mLeaf : mLeaf2, 0.4 + rand() * 0.5);
    b.position.set(Math.cos(a) * 0.03, 0.33, Math.sin(a) * 0.03);
    b.rotation.set((rand() - 0.3) * 0.4, a, Math.cos(a) * (0.35 + rand() * 0.4));
    g.add(b);
  }
  return g;
}

export function lampPost(colorHex = 0xffd9a0, height = 3.4) {
  const g = new THREE.Group();
  const mPole = M.mat(0x2b2f36, { roughness: 0.5, metalness: 0.5 });
  // 底座（铸铁座圈）+ 直杆 + 顶端弯臂（扫掠管）
  put(g, lathe([[0.2, 0], [0.16, 0.05], [0.1, 0.14], [0.06, 0.3]], mPole), 0, 0, 0, 14);
  g.add(tube([
    new THREE.Vector3(0, 0.28, 0),
    new THREE.Vector3(0, height * 0.55, 0),
    new THREE.Vector3(0, height - 0.18, 0)
  ], [0.045, 0.038, 0.034], mPole, 8));
  // 灯头：梯形灯罩 + 四面发光玻璃 + 顶盖
  put(g, lathe([[0.16, 0], [0.1, 0.05], [0.1, 0.3], [0.13, 0.34]], mPole), 0, height - 0.2, 0, 10);
  const lampGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.26, 10, 1, true), M.emissiveMat(colorHex, 1.25, { transparent: true, opacity: 0.95 }));
  lampGlass.position.y = height + 0.05;
  g.add(lampGlass);
  const halo = M.makeGlow(colorHex, 1.35, 0.2);
  halo.position.y = height + 0.05;
  g.add(halo);
  return g;
}

export function ceilingLamp(colorHex = 0xfff0d0, size = 0.6) {
  const g = new THREE.Group();
  // 灯具本身只保留柔和的漫射亮面（原 1.6 + 3.2 倍光晕是室内刺眼的主因）
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(size, size * 0.92, 0.06, 18), M.emissiveMat(colorHex, 0.85));
  disc.position.y = -0.03;
  g.add(disc);
  const halo = M.makeGlow(colorHex, size * 2.0, 0.14);
  g.add(halo);
  return g;
}

/* 长条灯带（商店 / 机场 / 办公室） */
export function ceilingStrip(colorHex = 0xf2fbff, len = 2.4, width = 0.18, intensity = 1.8) {
  const g = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, width), M.emissiveMat(colorHex, intensity * 0.58));
  bar.position.y = -0.03;
  g.add(bar);
  const halo = M.makeGlow(colorHex, len * 1.05, 0.12);
  halo.scale.set(len * 1.05, width * 4.2, 1);
  g.add(halo);
  return g;
}

/* ---------- 招牌 / 指示 ---------- */
export function billboard(text, w = 1.6, h = 0.8, bg = "#101828", fg = "#9fd8ff", height = 2.6) {
  const t = billboardTex(text, bg, fg);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicNodeMaterial({ map: t, side: THREE.DoubleSide }));
  m.position.y = height;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

export function hangingSign(text, colorA = "#59f6ff", colorB = "#ff4fd8", w = 3.2, h = 0.7, y = 2.9) {
  const g = new THREE.Group();
  const sign = M.signPlane(text, w, h, 0x6ff0d0, colorA, colorB);
  sign.position.y = y;
  const halo = M.makeGlow(0x7fe8ff, w * 0.9, 0.15);
  halo.position.y = y - 0.1;
  g.add(sign, halo);
  return g;
}

/* ---------- 街区（室外） ---------- */
export function buildingBlock(w, h, d, blockColor = 0x2c3442, warm = true) {
  const g = new THREE.Group();
  const rnd01 = M.seeded(((w * 31 + h * 17 + d * 7) | 0) || 5);
  const m = M.mat(blockColor, { roughness: 0.8 });
  const body = box(w, h, d, m);
  g.add(body);
  if (w > 3 || d > 3) {
    const winA = glowWall(Math.min(w, d) + 0.02, h * 0.82, Math.max(2, Math.round(Math.min(w, d) / 1.6)), Math.max(2, Math.round(h / 1.5)), warm);
    winA.position.z = d / 2 + 0.02;
    winA.position.y = h / 2;
    g.add(winA);
    const winB = winA.clone();
    winB.rotation.y = Math.PI; winB.position.z = -d / 2 - 0.02;
    g.add(winB);
    if (w > d) {
      const winC = glowWall(d + 0.02, h * 0.82, Math.max(2, Math.round(d / 1.6)), Math.max(2, Math.round(h / 1.5)), warm);
      winC.rotation.y = -Math.PI / 2; winC.position.x = w / 2 + 0.02; winC.position.y = h / 2;
      g.add(winC);
      const winD = winC.clone();
      winD.rotation.y = Math.PI / 2; winD.position.x = -w / 2 - 0.02;
      g.add(winD);
    }
  }
  const top = box(w * 0.9, 0.16, d * 0.9, M.mat(M.shadeM(blockColor, -0.1), { roughness: 0.9 }), h);
  g.add(top);
  // 楼层腰线（每 ~3.5m 一圈窄檐），打破大平面的单调
  const mLed = M.mat(M.shadeM(blockColor, -0.18), { roughness: 0.85 });
  for (let y = 3.2; y < h - 1.2; y += 3.4 + rnd01() * 0.8) {
    put(g, box(w + 0.14, 0.16, d + 0.14, mLed), 0, y, 0);
  }
  // 屋顶女儿墙 + 楼顶杂物（水箱 / 空调机组）
  const mPar = M.mat(M.shadeM(blockColor, -0.22), { roughness: 0.9 });
  put(g, box(w * 0.96, 0.5, 0.12, mPar, h + 0.14), 0, 0, d * 0.44);
  put(g, box(w * 0.96, 0.5, 0.12, mPar, h + 0.14), 0, 0, -d * 0.44);
  put(g, box(0.12, 0.5, d * 0.9, mPar, h + 0.14), w * 0.44, 0, 0);
  put(g, box(0.12, 0.5, d * 0.9, mPar, h + 0.14), -w * 0.44, 0, 0);
  put(g, cyl(0.55, 0.62, 1.3, M.mat(M.shadeM(blockColor, 0.1), { roughness: 0.7 }), h + 0.1, 14), w * 0.18, 0, -d * 0.15);
  put(g, box(0.9, 0.5, 0.7, mPar, h + 0.08), -w * 0.22, 0, d * 0.2);
  put(g, box(0.6, 0.36, 0.5, mPar, h + 0.08), w * 0.05, 0, d * 0.24);
  // 楼顶航空障碍灯
  const beacon = M.makeGlow(0xff3b3b, 1.4, 0.7);
  beacon.position.set(0, h + 0.6, 0);
  g.add(beacon);
  return g;
}

export function tree(h = 4.2) {
  const g = new THREE.Group();
  const rnd = M.seeded(1234 + (h * 37 | 0));
  const mBark = M.mat(0x6b4a2a, { roughness: 0.88 });
  // 树干：根盘外扩 + 向上收分 + 轻微弯曲的扫掠管
  const lean = (rnd() - 0.5) * 0.24;
  const mid = h * 0.5;
  const trunkPts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(lean * 0.3, mid * 0.5, lean * 0.2),
    new THREE.Vector3(lean, mid, -lean * 0.15),
    new THREE.Vector3(lean * 1.35, h * 0.78, -lean * 0.3)
  ];
  g.add(tube(trunkPts, [0.15, 0.115, 0.085, 0.06], mBark, 8));
  // 根盘（3~4 条外扩的锥根）
  for (let i = 0; i < 4; i++) {
    const a = rnd() * Math.PI * 2;
    g.add(tube([
      new THREE.Vector3(Math.cos(a) * 0.3, -0.02, Math.sin(a) * 0.3),
      new THREE.Vector3(Math.cos(a + 0.3) * 0.08, 0.18, Math.sin(a + 0.3) * 0.08)
    ], [0.05, 0.09], mBark, 5));
  }
  // 主枝：3 根从树干上部分叉的弯管
  const greens = [0x2f6b36, 0x3e8a44, 0x255c2e, 0x46984d];
  const top = trunkPts[3];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rnd();
    const up = 0.45 + rnd() * 0.3;
    const branch = [
      top.clone(),
      top.clone().add(new THREE.Vector3(Math.cos(a) * 0.5, up * 0.7, Math.sin(a) * 0.5)),
      top.clone().add(new THREE.Vector3(Math.cos(a) * 0.95, up * 1.25, Math.sin(a) * 0.95))
    ];
    g.add(tube(branch, [0.05, 0.032, 0.016], mBark, 6));
  }
  // 树冠：多个 icosahedron 团块（噪声抖动轮廓）+ 顶点色微差
  const mLeafCache = new Map();
  const leafMat = c => {
    if (!mLeafCache.has(c)) mLeafCache.set(c, M.mat(c, { roughness: 0.9 }));
    return mLeafCache.get(c);
  };
  for (let i = 0; i < 6; i++) {
    const r = 0.62 + rnd() * 0.5;
    const geo = new THREE.IcosahedronGeometry(r, 1);
    jitterGeo(geo, r * 0.24, 2.2, rnd() * 100);
    const leaf = new THREE.Mesh(geo, leafMat(greens[(rnd() * greens.length) | 0]));
    leaf.position.set((rnd() - 0.5) * 1.35 + lean * 0.6, h * 0.52 + r * 0.5 + rnd() * 0.75, (rnd() - 0.5) * 1.35);
    leaf.scale.set(1.12, 0.82, 1.12);
    g.add(leaf);
  }
  return g;
}

export function car(colorHex = 0xc0392b, ry = 0) {
  const g = new THREE.Group();
  const rnd = M.seeded((colorHex ^ 0x9e37) | 0);
  const m = M.mat(colorHex, { roughness: 0.28, metalness: 0.5 });
  const mDark = M.mat(M.shadeM(colorHex, -0.28), { roughness: 0.35, metalness: 0.45 });
  const mTyre = M.mat(0x14161a, { roughness: 0.92 });
  const mRim = M.mat(0xb9c0c8, { roughness: 0.3, metalness: 0.85 });
  const mGlass = M.glassMat(0x223044, 0.42);
  const L = 4.1, W = 1.8, H = 0.52;
  // 车身：主壳（大倒角）+ 前后舱盖的楔形 + 车顶（座舱）
  put(g, box(W, H, L, m, 0.3, { cham: 0.09 }), 0, 0, 0);
  // 引擎盖微降 + 尾部微翘（两段楔形盒）
  const hood = box(W - 0.16, 0.1, 1.35, m, 0.78, { cham: 0.05 });
  hood.position.set(0, 0.83, 1.32); hood.rotation.x = -0.045;
  g.add(hood);
  const trunk = box(W - 0.16, 0.1, 1.0, m, 0.79, { cham: 0.05 });
  trunk.position.set(0, 0.84, -1.62); trunk.rotation.x = 0.035;
  g.add(trunk);
  // 座舱：窄一点的倒角盒 + 前后风挡玻璃（斜面）
  put(g, box(W - 0.24, 0.42, 1.85, mDark, 0.82, { cham: 0.08 }), 0, 0, -0.18);
  const wsF = new THREE.Mesh(new THREE.BoxGeometry(W - 0.34, 0.4, 0.06), mGlass);
  wsF.position.set(0, 1.06, 0.72); wsF.rotation.x = 0.62;
  g.add(wsF);
  const wsR = new THREE.Mesh(new THREE.BoxGeometry(W - 0.34, 0.38, 0.06), mGlass);
  wsR.position.set(0, 1.06, -1.1); wsR.rotation.x = -0.55;
  g.add(wsR);
  for (const s of [-1, 1]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 0.05), mGlass);
    sw.position.set(s * (W / 2 - 0.14), 1.03, -0.2);
    sw.rotation.y = s * Math.PI / 2;
    g.add(sw);
    // 后视镜
    put(g, box(0.05, 0.07, 0.16, mDark, 0.98), s * (W / 2 + 0.06), 0, 0.62);
    // 保险杠
    put(g, box(W - 0.02, 0.14, 0.14, M.mat(0x2a2e34, { roughness: 0.55, metalness: 0.3 }), 0.22), s * 0, 0, s === 1 ? 2.02 : -2.02);
    // 车轮：轮胎（柱）+ 轮毂（盘）+ 轮辋高光
    for (const zz of [-1.2, 1.3]) {
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 20), mTyre);
      tyre.rotation.z = Math.PI / 2;
      tyre.position.set(s * 0.88, 0.33, zz);
      g.add(tyre);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.255, 16), mRim);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(s * 0.885, 0.33, zz);
      g.add(rim);
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mRim);
      hub.position.set(s * (0.885 + s * 0.12), 0.33, zz);
      g.add(hub);
    }
    // 大灯 / 尾灯（发光片，贴在壳面上）
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.05), M.emissiveMat(0xfff0c0, 2.4));
    hl.position.set(s * 0.52, 0.52, 2.06);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.05), M.emissiveMat(0xff4040, 2.0));
    tl.position.set(s * 0.52, 0.55, -2.1);
    g.add(tl);
  }
  // 车牌 + 排气管
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.03), M.mat(0xe8e8e0, { roughness: 0.5 }));
  plate.position.set(0, 0.36, 2.1);
  g.add(plate);
  for (const s of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.16, 10), M.metalMat(0x777d84, 0.25));
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(s * 0.42, 0.2, -2.05);
    g.add(pipe);
  }
  const beamA = M.makeGlow(0xfff0c0, 0.9, 0.5); beamA.position.set(0, 0.55, 2.18);
  const tail = M.makeGlow(0xff4040, 0.7, 0.5); tail.position.set(0, 0.55, -2.2);
  g.add(beamA, tail);
  g.rotation.y = ry;
  return g;
}

export function passerby(colorSeeds = []) {
  const g = new THREE.Group();
  const rnd = M.seeded(555 + (colorSeeds[0] || 1));
  const clothes = [0x4a5a8c, 0x7a4a4a, 0x3f6b5a, 0x6b5a3f, 0x5a4a7a];
  const skin = [0xf0c8a0, 0xd8a878, 0x8f6a4a, 0xf4d8b8];
  const mTop = M.mat(clothes[(rnd() * clothes.length) | 0], { roughness: 0.85 });
  const mSkin = M.mat(skin[(rnd() * skin.length) | 0], { roughness: 0.75 });
  const mBot = M.mat(0x2b3038, { roughness: 0.9 });
  const mHair = M.mat([0x2b2118, 0x181818, 0x6b4a2a, 0x8a7a5a][(rnd() * 4) | 0], { roughness: 0.55 });
  // 躯干：肩宽 → 腰收 → 臀放的旋转体（比直筒圆柱更像人）
  put(g, lathe([
    [0.055, 0.0], [0.13, 0.06], [0.17, 0.16], [0.175, 0.28],
    [0.16, 0.44], [0.145, 0.62], [0.155, 0.78], [0.145, 0.9]
  ], mTop), 0, 0.85, 0, 14);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.128, 16, 13), mSkin);
  head.scale.set(0.9, 1.06, 0.95);
  head.position.y = 1.9;
  g.add(head);
  // 头发帽壳（半椭球扣在头顶）
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.132, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mHair);
  hair.position.y = 1.915;
  hair.scale.set(0.94, 1.05, 1.0);
  g.add(hair);
  for (const s of [-1, 1]) {
    // 手臂：肩部略外张 + 手肘内收，行进摆姿
    g.add(tube([
      new THREE.Vector3(s * 0.175, 1.72, 0),
      new THREE.Vector3(s * 0.21, 1.44, 0.05),
      new THREE.Vector3(s * 0.17, 1.1, 0.09)
    ], [0.045, 0.038, 0.032], mTop, 6));
    // 腿：迈步姿态（前后错开）
    const legDir = s * 0.14;
    g.add(tube([
      new THREE.Vector3(s * 0.08, 0.88, legDir),
      new THREE.Vector3(s * 0.085, 0.5, legDir * 1.4),
      new THREE.Vector3(s * 0.09, 0.06, legDir * 2.1)
    ], [0.075, 0.06, 0.05], mBot, 6));
    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.09, 4, 8), mBot);
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(1, 1, 0.75);
    shoe.position.set(s * 0.09, 0.045, legDir * 2.1 + 0.05);
    g.add(shoe);
  }
  g.userData.strolling = (rnd() - 0.5) * 0.6;
  return g;
}

/* ---------- 组合：室外地面 / 天际线 ---------- */
export function exteriorGround(w, d, texLight, colorHex) {
  return floor(w, d, texLight, colorHex, { tileSize: 8, roughness: 0.9 });
}

export function skyline(count = 18, radius = 90, warm = true) {
  const g = new THREE.Group();
  const rnd = M.seeded(2027);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rnd() * 0.2;
    const r = radius * (0.75 + rnd() * 0.5);
    const h = 14 + rnd() * 46;
    const w = 8 + rnd() * 14, d = 8 + rnd() * 14;
    const b = buildingBlock(w, h, d, new THREE.Color().setHSL(0.62, 0.18, 0.1 + rnd() * 0.08).getHex(), warm);
    b.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    b.rotation.y = -a + Math.PI / 2;
    g.add(b);
  }
  return g;
}

/* ---------- 光柱 / 焦点环 ---------- */
export function spotlight(colorHex = 0xffe0a8, rTop = 0.12, rBot = 1.5, h = 6, opacity = 0.18, x = 0, y = 0, z = 0, tilt = 0) {
  const beam = M.beam(colorHex, rTop, rBot, h, opacity);
  beam.position.set(x, y, z);
  if (tilt) beam.rotation.z = tilt;
  return beam;
}

export function focusRing(colorHex = 0x66ccff, radius = 0.5) {
  const m = M.emissiveMat(colorHex, 1.1, { transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.86, radius, 44), m);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.015;
  ring.userData.noMerge = true;
  return ring;
}

/* ---------- 接触阴影 ---------- */
export function contactShadow(size = 1.2, opacity = 0.55) {
  return M.contactShadow(size, opacity);
}

/* ---------- 静态碰撞代理提取 ----------
 * 在 mergeStatic 之前调用（合并会把网格从父节点摘走）。
 * 策略：顶层子节点整体取世界 AABB（桌子/椅子/货架这类组合家具就有完整占位），
 * 超大块（房间壳体、天空穹顶、海面）拆到网格级再筛。
 * 过滤：高度 < 0.35（地毯/贴片/路面）、整体悬空 > 1.8（吊灯/吊牌）、
 *       投影面积 > 250㎡（天空/远景天际线）都不参与碰撞。
 * ------------------------------------------------------------------ */
export function buildColliders(root) {
  const boxes = [];
  if (!root) return boxes;
  root.updateMatrixWorld(true);
  const bb = new THREE.Box3();

  const push = (min, max) => {
    const w = max.x - min.x, d = max.z - min.z;
    if (w < 0.12 || d < 0.12) return;
    // top 供第三人称相机遮挡判定使用（只有高于相机视线的障碍才需要拉近镜头）
    boxes.push({ x: (min.x + max.x) / 2, z: (min.z + max.z) / 2, hw: w / 2, hd: d / 2, ry: 0, top: max.y });
  };

  const meshPass = obj => {
    obj.traverse(o => {
      // noMerge 标记的都是光柱/光晕/贴片等特效，不能当实体
      if (!o.isMesh || o.userData.noCollide || o.userData.noMerge) return;
      bb.setFromObject(o);
      if (bb.isEmpty()) return;
      const h = bb.max.y - bb.min.y;
      if (h < 0.35 || bb.min.y > 1.8) return;
      const area = (bb.max.x - bb.min.x) * (bb.max.z - bb.min.z);
      if (area > 400) return;
      push(bb.min, bb.max);
    });
  };

  for (const child of root.children) {
    if (child.userData && (child.userData.noCollide || child.userData.noMerge)) continue;
    bb.setFromObject(child);
    if (bb.isEmpty()) continue;
    const h = bb.max.y - bb.min.y;
    if (h < 0.35 || bb.min.y > 1.8) continue;
    const area = (bb.max.x - bb.min.x) * (bb.max.z - bb.min.z);
    if (area > 24) { meshPass(child); continue; }
    push(bb.min, bb.max);
  }
  return boxes;
}

/* ---------- 静态网格合并 ----------
 * 阶段 1：相同材质的多份网格合并（保留材质）
 * 阶段 2：不同颜色的纯色标准材质合并为一个「顶点色材质」网格（大幅减少 draw call）
 * 返回节省的网格数量
 * ------------------------------------------------------------------ */
export function mergeStatic(root) {
  if (!root) return 0;
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const skip = new Set();

  root.traverse(o => {
    if (o !== root && o.userData && o.userData.noMerge) o.traverse(c => skip.add(c));
    if (o.isSprite || o.isPoints || o.isLight || o.isInstancedMesh || o.isSkinnedMesh || o.isLine) skip.add(o);
  });

  const _m = new THREE.Matrix4();
  const _nm = new THREE.Matrix3();
  const _v = new THREE.Vector3();
  const _n = new THREE.Vector3();
  let saved = 0;

  function bake(meshes) {
    let vCount = 0, iCount = 0;
    for (const mesh of meshes) {
      const g = mesh.geometry;
      const n = g.attributes.position.count;
      vCount += n;
      iCount += g.index ? g.index.count : n;
    }
    const pos = new Float32Array(vCount * 3);
    const nor = new Float32Array(vCount * 3);
    const uvs = new Float32Array(vCount * 2);
    const idx = new Uint32Array(iCount);
    let vo = 0, io = 0;
    for (const mesh of meshes) {
      const g = mesh.geometry;
      _m.multiplyMatrices(invRoot, mesh.matrixWorld);
      _nm.getNormalMatrix(_m);
      const gp = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv;
      const n = gp.count;
      for (let i = 0; i < n; i++) {
        _v.fromBufferAttribute(gp, i).applyMatrix4(_m);
        const o3 = (vo + i) * 3;
        pos[o3] = _v.x; pos[o3 + 1] = _v.y; pos[o3 + 2] = _v.z;
        if (gn) {
          _n.fromBufferAttribute(gn, i).applyMatrix3(_nm).normalize();
          nor[o3] = _n.x; nor[o3 + 1] = _n.y; nor[o3 + 2] = _n.z;
        } else {
          nor[o3] = 0; nor[o3 + 1] = 1; nor[o3 + 2] = 0;
        }
        if (gu) { uvs[(vo + i) * 2] = gu.getX(i); uvs[(vo + i) * 2 + 1] = gu.getY(i); }
      }
      if (g.index) {
        const gi = g.index;
        const count = gi.count;
        for (let i = 0; i < count; i++) idx[io + i] = gi.getX(i) + vo;
        io += count;
      } else {
        for (let i = 0; i < n; i++) idx[io + i] = vo + i;
        io += n;
      }
      vo += n;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }

  function makeMesh(geo, material, cast = true) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.userData.__mergedStatic = true;
    return mesh;
  }

  /* 移除被合并的旧网格后，回收不再被引用的几何体（避免反复切场景累积显存） */
  const orphanGeos = new Set();
  function dropOld(meshes) {
    for (const old of meshes) {
      if (old.parent) old.parent.remove(old);
      if (old.geometry) orphanGeos.add(old.geometry);
    }
  }

  /* ---------- 阶段 1：同材质合并 ---------- */
  const buckets = new Map();
  root.traverse(o => {
    if (!o.isMesh || skip.has(o)) return;
    const m = o.material;
    if (!m || Array.isArray(m)) return;
    if (m.transparent || m.depthWrite === false || m.visible === false) return;
    if (!m.isNodeMaterial) return;
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position) return;
    if (g.groups && g.groups.length > 1) return;
    let arr = buckets.get(m);
    if (!arr) { arr = []; buckets.set(m, arr); }
    arr.push(o);
  });
  for (const [material, meshes] of buckets) {
    if (meshes.length < 2) continue;
    const cast = meshes.some(m => !m.userData.noCastShadow);
    const mesh = makeMesh(bake(meshes), material, cast);
    root.add(mesh);
    dropOld(meshes);
    saved += meshes.length - 1;
  }

  /* ---------- 阶段 2：纯色标准材质 → 顶点色合并 ---------- */
  const vBuckets = new Map();
  root.traverse(o => {
    if (!o.isMesh || skip.has(o) || o.userData.__mergedStatic) return;
    const m = o.material;
    if (!m || Array.isArray(m) || !m.isMeshStandardNodeMaterial) return;
    if (m.transparent || m.depthWrite === false || m.visible === false) return;
    if (m.map || m.normalMap || m.aoMap || m.roughnessMap || m.metalnessMap) return;
    if (m.colorNode || m.roughnessNode || m.metalnessNode || m.normalNode || m.emissiveNode) return;
    const em = m.emissive;
    if (em && (em.r + em.g + em.b) > 0.004) return;
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position) return;
    if (g.groups && g.groups.length > 1) return;
    const sig = [
      Math.round((m.roughness ?? 0.7) * 16) / 16,
      Math.round((m.metalness ?? 0.08) * 16) / 16,
      m.flatShading ? 1 : 0,
      m.side ?? 0
    ].join("|");
    let b = vBuckets.get(sig);
    if (!b) {
      b = { rough: Math.round((m.roughness ?? 0.7) * 16) / 16, metal: Math.round((m.metalness ?? 0.08) * 16) / 16, flat: !!m.flatShading, side: m.side ?? 0, meshes: [] };
      vBuckets.set(sig, b);
    }
    b.meshes.push(o);
  });
  for (const b of vBuckets.values()) {
    if (b.meshes.length < 2) continue;
    const geo = bake(b.meshes);
    // 逐顶点写入各自颜色（Color 已在线性工作空间）
    // 叠加「顶点脏化」（移植自 jimao 的 hv()）：贴地处变暗 + 大尺度污渍噪声
    // + 稀疏的锈斑色相偏移，让纯色家具/墙体摆脱「塑料模型」感
    const cnt = geo.attributes.position.count;
    const colAttr = new Float32Array(cnt * 3);
    const bpos = geo.attributes.position;
    let off = 0;
    for (const mesh of b.meshes) {
      const n = mesh.geometry.attributes.position.count;
      const mc = mesh.material.color || { r: 1, g: 1, b: 1 };
      // 每个网格 ±3% 的明度差，避免同材质物件像流水线复制品
      const meshVar = 0.97 + (h3i((mesh.id * 13) | 0, 7, 3) - 0.5) * 0.06;
      for (let i = 0; i < n; i++) {
        const o3 = (off + i) * 3;
        const wx = bpos.getX(off + i), wy = bpos.getY(off + i), wz = bpos.getZ(off + i);
        // 贴地压暗（0~1.1m 渐亮）+ 大尺度污渍
        const ground = 0.84 + 0.16 * Math.min(1, Math.max(0, wy / 1.1));
        const grunge = vnoise3(wx * 1.15 + 11.3, wy * 1.15 + 5.1, wz * 1.15 + 3.7);
        const stain = 1 - 0.14 * Math.max(0, 0.6 - grunge) / 0.6;
        let k = ground * stain * meshVar;
        let r = mc.r * k, gg = mc.g * k, bb = mc.b * k;
        // 稀疏锈斑：R↑ G↓ B↓ → 偏橙褐（只在低频噪声高位处出现）
        const spot = vnoise3(wx * 0.55 + 40.2, wy * 0.55 + 9.5, wz * 0.55 + 17.9);
        if (spot > 0.72 && mc.r - mc.b > 0.08) {
          const hs = Math.min(1, (spot - 0.72) / 0.28) * 0.5;
          r *= 1 + 0.4 * hs; gg *= 1 - 0.28 * hs; bb *= 1 - 0.5 * hs;
        }
        colAttr[o3] = r; colAttr[o3 + 1] = gg; colAttr[o3 + 2] = bb;
      }
      off += n;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colAttr, 3));
    const mat = new THREE.MeshStandardNodeMaterial({
      vertexColors: true, color: 0xffffff,
      roughness: b.rough, metalness: b.metal, flatShading: b.flat, side: b.side
    });
    const cast = b.meshes.some(m => !m.userData.noCastShadow);
    const mesh = makeMesh(geo, mat, cast);
    root.add(mesh);
    dropOld(b.meshes);
    saved += b.meshes.length - 1;
  }

  if (orphanGeos.size) {
    const used = new Set();
    root.traverse(o => { if (o.isMesh && o.geometry) used.add(o.geometry); });
    for (const g of orphanGeos) if (!used.has(g)) g.dispose();
  }

  return saved;
}
