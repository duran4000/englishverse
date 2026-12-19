/* =====================================================================
 * EnglishVerse · 程序化材质实验室（WebGPU / TSL）
 * 所有纹理由 canvas 实时绘制，所有特殊材质由 TSL 节点生成，零外部素材
 * 性能：材质 / 纹理视图按参数缓存共享，大幅减少 WebGPU 管线编译与绘制切换
 * 画质：解析天空（太阳/云/星/星云）、动态海面、湿地面水洼、GPU 粒子、体积光
 * ===================================================================== */

import * as THREE from "three/webgpu";
import {
  mix, color, float, vec3, vec2, smoothstep,
  uv, time, positionLocal, positionWorld, oscSine, sin, cos,
  mx_noise_float, mx_fractal_noise_float,
  positionViewDirection, cameraPosition, dot, normalize, reflect, fract, floor, length, oneMinus, texture
} from "three/tsl";

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (cur, tgt, lambda, dt) => lerp(cur, tgt, 1 - Math.exp(-lambda * dt));
export const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function shadeM(colorHex, dl, ds = 0) {
  const c = new THREE.Color(colorHex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.max(0, Math.min(1, hsl.s + ds)), Math.max(0.02, Math.min(0.96, hsl.l + dl)));
  return c.getHex();
}

export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i); h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ==================== 缓存工具 ==================== */
const matCache = new Map();
const texViewCache = new Map();

function serVal(v) {
  if (v && v.isTexture) return "t:" + v.uuid;
  if (v && v.isColor) return "c:" + v.getHex();
  if (Array.isArray(v)) return "[" + v.map(serVal).join(",") + "]";
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = serVal(v[k]);
    return "{" + JSON.stringify(o) + "}";
  }
  return String(v);
}
function cacheKey(kind, a, b, c) {
  return kind + "|" + serVal(a) + "|" + serVal(b) + "|" + serVal(c);
}
function cachedMat(key, build) {
  let m = matCache.get(key);
  if (!m) {
    m = build();
    m.userData.__sharedMat = true;
    matCache.set(key, m);
  }
  return m;
}

/* ==================== 程序化纹理 ==================== */
const texCache = new Map();
function cachedTex(key, build) {
  let t = texCache.get(key);
  if (!t) { t = build(); texCache.set(key, t); }
  return t;
}

function canvas2d(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")];
}

function makeTex(c, repeat = [1, 1], srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

/* 同一张纹理按 repeat 复用视图（避免每个地板克隆一张 GPU 纹理） */
export function texView(tex, rx = 1, ry = 1) {
  const key = tex.uuid + "|" + rx + "|" + ry;
  let t = texViewCache.get(key);
  if (!t) {
    t = tex.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    t.userData.__texView = true;
    texViewCache.set(key, t);
  }
  return t;
}

function noiseFill(g, w, h, base, dots, rnd) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < dots; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "0,0,0"},${0.02 + rnd() * 0.07})`;
    const s = 1 + rnd() * 3;
    g.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

export const TEX = {
  wood(light = "#8a5a34", dark = "#5f3a1e", plank = 26) {
    return cachedTex(`wood${light}${dark}${plank}`, () => {
      const [c, g] = canvas2d(512, 512);
      g.fillStyle = dark; g.fillRect(0, 0, 512, 512);
      const rnd = seeded(91);
      for (let y = 0; y < 512; y += plank) {
        g.fillStyle = `hsl(${26 + rnd() * 8} 34% ${28 + rnd() * 14}%)`;
        g.fillRect(0, y + 1, 512, plank - 2);
        for (let i = 0; i < 26; i++) {
          g.strokeStyle = `rgba(0,0,0,${0.05 + rnd() * 0.1})`;
          g.lineWidth = 1;
          g.beginPath();
          const yy = y + rnd() * plank;
          g.moveTo(0, yy);
          g.bezierCurveTo(160, yy + (rnd() - 0.5) * 6, 340, yy + (rnd() - 0.5) * 6, 512, yy + (rnd() - 0.5) * 4);
          g.stroke();
        }
      }
      g.fillStyle = "rgba(255,240,210,0.05)";
      for (let y = 0; y < 512; y += plank) g.fillRect(0, y, 512, 2);
      return makeTex(c, [1, 1]);
    });
  },
  tiles(a = "#d9dde3", b = "#9aa4b0", n = 4) {
    return cachedTex(`tiles${a}${b}${n}`, () => {
      const [c, g] = canvas2d(512, 512);
      const s = 512 / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const rnd = seeded(x * 31 + y * 97);
        g.fillStyle = rnd() < 0.5 ? a : b;
        g.fillRect(x * s, y * s, s, s);
        g.fillStyle = "rgba(255,255,255,0.06)";
        g.fillRect(x * s, y * s, s, 2);
      }
      g.strokeStyle = "rgba(30,36,46,0.55)"; g.lineWidth = 3;
      for (let i = 0; i <= n; i++) {
        g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 512); g.stroke();
        g.beginPath(); g.moveTo(0, i * s); g.lineTo(512, i * s); g.stroke();
      }
      return makeTex(c);
    });
  },
  marble(base = "#e8e6e2", vein = "#8d8880") {
    return cachedTex(`marble${base}${vein}`, () => {
      const [c, g] = canvas2d(512, 512);
      g.fillStyle = base; g.fillRect(0, 0, 512, 512);
      const rnd = seeded(2024);
      for (let i = 0; i < 34; i++) {
        g.strokeStyle = `rgba(120,110,100,${0.08 + rnd() * 0.16})`;
        g.lineWidth = 1 + rnd() * 2.4;
        g.beginPath();
        let x = rnd() * 512, y = 0;
        g.moveTo(x, y);
        while (y < 512) { y += 40; x += (rnd() - 0.5) * 70; g.lineTo(x, y); }
        g.stroke();
      }
      return makeTex(c);
    });
  },
  asphalt(tone = "#3b3f46") {
    return cachedTex(`asphalt${tone}`, () => {
      const [c, g] = canvas2d(512, 512);
      noiseFill(g, 512, 512, tone, 12000, seeded(7));
      const rnd = seeded(73);
      for (let i = 0; i < 120; i++) {
        g.fillStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "0,0,0"},${0.03 + rnd() * 0.05})`;
        g.beginPath(); g.arc(rnd() * 512, rnd() * 512, 1 + rnd() * 5, 0, 7); g.fill();
      }
      return makeTex(c);
    });
  },
  concrete(tone = "#8f9297") {
    return cachedTex(`concrete${tone}`, () => {
      const [c, g] = canvas2d(512, 512);
      noiseFill(g, 512, 512, tone, 12000, seeded(19));
      const rnd = seeded(31);
      for (let i = 0; i < 60; i++) {
        g.fillStyle = `rgba(0,0,0,${0.04 + rnd() * 0.08})`;
        g.beginPath(); g.arc(rnd() * 512, rnd() * 512, 1 + rnd() * 5, 0, 7); g.fill();
      }
      g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 3;
      for (let i = 0; i <= 2; i++) {
        g.beginPath(); g.moveTo(i * 256, 0); g.lineTo(i * 256, 512); g.stroke();
        g.beginPath(); g.moveTo(0, i * 256); g.lineTo(512, i * 256); g.stroke();
      }
      return makeTex(c);
    });
  },
  brick(a = "#8d4a35", b = "#6d3524") {
    return cachedTex(`brick${a}${b}`, () => {
      const [c, g] = canvas2d(512, 512);
      g.fillStyle = "#3a3630"; g.fillRect(0, 0, 512, 512);
      const bw = 64, bh = 32;
      const rnd = seeded(151);
      for (let r = 0; r < 16; r++) for (let i = -1; i < 9; i++) {
        const x = i * bw + (r % 2 ? bw / 2 : 0), y = r * bh;
        g.fillStyle = r % 3 === 0 ? a : b;
        g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        g.fillStyle = `rgba(255,255,255,${0.02 + rnd() * 0.05})`;
        g.fillRect(x + 3, y + 3, bw - 6, 2);
      }
      return makeTex(c);
    });
  },
  carpet(base = "#2b3a52") {
    return cachedTex(`carpet${base}`, () => {
      const [c, g] = canvas2d(256, 256);
      noiseFill(g, 256, 256, base, 5000, seeded(45));
      return makeTex(c, [1, 1]);
    });
  },
  grass(a = "#3d6b34") {
    return cachedTex(`grass${a}`, () => {
      const [c, g] = canvas2d(512, 512);
      noiseFill(g, 512, 512, a, 8000, seeded(55));
      const rnd = seeded(66);
      for (let i = 0; i < 1400; i++) {
        g.strokeStyle = `rgba(${80 + rnd() * 60},${120 + rnd() * 70},${50 + rnd() * 40},0.5)`;
        g.lineWidth = 1;
        const x = rnd() * 512, y = rnd() * 512;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 5); g.stroke();
      }
      return makeTex(c);
    });
  },
  sand(a = "#d8c295") {
    return cachedTex(`sand${a}`, () => {
      const [c, g] = canvas2d(512, 512);
      noiseFill(g, 512, 512, a, 16000, seeded(77));
      const rnd = seeded(78);
      for (let i = 0; i < 70; i++) {
        g.strokeStyle = `rgba(255,245,220,${0.05 + rnd() * 0.06})`;
        g.lineWidth = 2 + rnd() * 2;
        g.beginPath();
        const y = rnd() * 512;
        g.moveTo(0, y);
        g.bezierCurveTo(170, y + (rnd() - 0.5) * 22, 340, y + (rnd() - 0.5) * 22, 512, y + (rnd() - 0.5) * 12);
        g.stroke();
      }
      return makeTex(c);
    });
  },
  waterMask() {
    return cachedTex("waterMask", () => {
      const [c, g] = canvas2d(512, 512);
      const rnd = seeded(202);
      g.fillStyle = "#2c5f86"; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 260; i++) {
        g.strokeStyle = `rgba(220,240,255,${0.05 + rnd() * 0.16})`;
        g.lineWidth = 1 + rnd() * 3;
        g.beginPath();
        const y = rnd() * 512;
        g.moveTo(0, y);
        g.bezierCurveTo(140, y + (rnd() - 0.5) * 30, 360, y + (rnd() - 0.5) * 30, 512, y + (rnd() - 0.5) * 18);
        g.stroke();
      }
      return makeTex(c, [3, 3], true);
    });
  },
  metal(slat = 8) {
    return cachedTex(`metal${slat}`, () => {
      const [c, g] = canvas2d(256, 256);
      g.fillStyle = "#8d949c"; g.fillRect(0, 0, 256, 256);
      for (let x = 0; x < 256; x += slat) {
        g.fillStyle = `rgba(255,255,255,${0.05 + (x % 16 ? 0.04 : 0)})`;
        g.fillRect(x, 0, 1, 256);
        g.fillStyle = "rgba(0,0,0,0.06)";
        g.fillRect(x + slat - 1, 0, 1, 256);
      }
      return makeTex(c);
    });
  },
  cloth(base = "#3c4a63") {
    return cachedTex(`cloth${base}`, () => {
      const [c, g] = canvas2d(256, 256);
      noiseFill(g, 256, 256, base, 3000, seeded(88));
      g.strokeStyle = "rgba(255,255,255,0.05)"; g.lineWidth = 1;
      for (let i = 0; i < 256; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); }
      return makeTex(c, [1, 1]);
    });
  },
  /* 可染色木纹（浅中性底 + 细纹 + 木节）：由材质 color 染成任意木色，用于桌面/柜门/书架 */
  woodTint() {
    return cachedTex("woodTint", () => {
      const [c, g] = canvas2d(512, 512);
      g.fillStyle = "#efe7db"; g.fillRect(0, 0, 512, 512);
      const rnd = seeded(913);
      // 宽色带（年轮疏密）
      for (let i = 0; i < 26; i++) {
        const y = rnd() * 512;
        g.fillStyle = `rgba(120,84,46,${0.025 + rnd() * 0.035})`;
        g.fillRect(0, y, 512, 6 + rnd() * 22);
      }
      // 细木纹
      for (let i = 0; i < 180; i++) {
        const y = rnd() * 512;
        g.strokeStyle = `rgba(88,56,26,${0.05 + rnd() * 0.11})`;
        g.lineWidth = 0.6 + rnd() * 1.8;
        g.beginPath(); g.moveTo(0, y);
        for (let px = 0; px <= 512; px += 16) {
          g.lineTo(px, y + Math.sin(px * 0.015 + i) * 2.8 + (rnd() - 0.5) * 1.4);
        }
        g.stroke();
      }
      // 高光细丝
      for (let i = 0; i < 46; i++) {
        const y = rnd() * 512;
        g.strokeStyle = `rgba(255,252,244,${0.12 + rnd() * 0.14})`;
        g.lineWidth = 0.6 + rnd();
        g.beginPath(); g.moveTo(0, y);
        for (let px = 0; px <= 512; px += 22) g.lineTo(px, y + Math.sin(px * 0.013 + i * 2) * 2.2);
        g.stroke();
      }
      // 木节
      for (let k = 0; k < 3; k++) {
        const cx = rnd() * 512, cy = rnd() * 512;
        for (let r = 2; r < 18; r += 3) {
          g.strokeStyle = `rgba(74,46,22,${Math.max(0.02, 0.11 - r * 0.005)})`;
          g.lineWidth = 1.3;
          g.beginPath(); g.ellipse(cx, cy, r * 1.9, r, 0.2, 0, Math.PI * 2); g.stroke();
        }
      }
      return makeTex(c, [1, 1]);
    });
  },
  /* 可染色皮革（细毛孔 + 折痕）：沙发 / 吧台软包 */
  leatherTint() {
    return cachedTex("leatherTint", () => {
      const [c, g] = canvas2d(256, 256);
      g.fillStyle = "#ebe5de"; g.fillRect(0, 0, 256, 256);
      const rnd = seeded(517);
      for (let i = 0; i < 5200; i++) {
        g.fillStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "40,30,20"},${0.03 + rnd() * 0.07})`;
        const s = 0.8 + rnd() * 1.6;
        g.fillRect(rnd() * 256, rnd() * 256, s, s);
      }
      g.strokeStyle = "rgba(60,44,28,0.06)"; g.lineWidth = 1.2;
      for (let i = 0; i < 16; i++) {
        const y = rnd() * 256;
        g.beginPath(); g.moveTo(0, y);
        g.bezierCurveTo(80, y + (rnd() - 0.5) * 14, 170, y + (rnd() - 0.5) * 14, 256, y + (rnd() - 0.5) * 8);
        g.stroke();
      }
      return makeTex(c, [1, 1]);
    });
  },
  /* 仪表小表盘（压力表 / 刻度盘）：只画底与刻度，指针用几何体 */
  gauge() {
    return cachedTex("gauge", () => {
      const [c, g] = canvas2d(256, 256);
      g.fillStyle = "#0e1114"; g.fillRect(0, 0, 256, 256);
      g.fillStyle = "#e9e4d6";
      g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#1c1d20"; g.lineWidth = 8; g.stroke();
      // 红区弧
      g.strokeStyle = "#c0392b"; g.lineWidth = 10;
      g.beginPath(); g.arc(128, 128, 92, -0.35, 0.45); g.stroke();
      // 刻度
      for (let i = 0; i <= 24; i++) {
        const a = Math.PI * 0.78 + (i / 24) * Math.PI * 1.44;
        const r1 = i % 4 === 0 ? 76 : 88, r2 = 102;
        g.strokeStyle = "#202226"; g.lineWidth = i % 4 === 0 ? 4 : 2;
        g.beginPath();
        g.moveTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1);
        g.lineTo(128 + Math.cos(a) * r2, 128 + Math.sin(a) * r2);
        g.stroke();
      }
      g.fillStyle = "#202226"; g.font = "bold 18px Consolas, monospace"; g.textAlign = "center";
      g.fillText("BAR", 128, 170);
      g.fillStyle = "#2c2e33";
      g.beginPath(); g.arc(128, 128, 10, 0, Math.PI * 2); g.fill();
      const t = makeTex(c, [1, 1]);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    });
  },
  /* 挂钟表盘 */
  clockFace() {
    return cachedTex("clockFace", () => {
      const [c, g] = canvas2d(512, 512);
      g.fillStyle = "#f3efe4"; g.beginPath(); g.arc(256, 256, 250, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#1f2226"; g.lineWidth = 10;
      g.beginPath(); g.arc(256, 256, 243, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        const major = i % 5 === 0;
        const r1 = major ? 206 : 222, r2 = 238;
        g.strokeStyle = major ? "#1b1d21" : "rgba(30,32,36,0.55)";
        g.lineWidth = major ? 7 : 3;
        g.beginPath();
        g.moveTo(256 + Math.sin(a) * r1, 256 - Math.cos(a) * r1);
        g.lineTo(256 + Math.sin(a) * r2, 256 - Math.cos(a) * r2);
        g.stroke();
      }
      g.fillStyle = "#1b1d21";
      g.font = "600 46px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
      for (let n = 1; n <= 12; n++) {
        const a = (n / 12) * Math.PI * 2;
        g.fillText(String(n), 256 + Math.sin(a) * 170, 256 - Math.cos(a) * 170);
      }
      g.font = "600 20px 'Segoe UI', sans-serif"; g.fillStyle = "rgba(40,44,52,0.6)";
      g.fillText("ENGLISHVERSE", 256, 256 + 92);
      g.fillStyle = "#2a2d33"; g.beginPath(); g.arc(256, 256, 10, 0, Math.PI * 2); g.fill();
      const t = makeTex(c, [1, 1]);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    });
  },
  neon(text, colA = "#ff4fd8", colB = "#59f6ff", w = 1024, h = 256) {
    return cachedTex(`neon${text}${colA}${colB}`, () => {
      const [c, g] = canvas2d(w, h);
      g.clearRect(0, 0, w, h);
      const grad = g.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, colA); grad.addColorStop(1, colB);
      g.font = `700 ${Math.round(h * 0.5)}px "Segoe UI", "Microsoft YaHei", sans-serif`;
      g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = colA; g.shadowBlur = 46;
      g.fillStyle = grad;
      g.fillText(text, w / 2, h / 2);
      g.shadowBlur = 0;
      g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 2;
      g.strokeText(text, w / 2, h / 2);
      const t = makeTex(c, [1, 1]);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    });
  },
  plate(lines, opts = {}) {
    const key = `plate${lines.join("|")}${JSON.stringify(opts)}`;
    return cachedTex(key, () => {
      // 2x 超采样 + 关闭 mipmap，避免 3D 名牌/气泡在屏幕上发虚
      const S = 2;
      const fs = (opts.fontSize || 48) * S;
      const pad = (opts.padding || 26) * S;
      const font = `600 ${fs}px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`;
      const [meas, mctx] = canvas2d(8, 8);
      mctx.font = font;
      let w = 0;
      for (const l of lines) w = Math.max(w, mctx.measureText(l).width);
      const [c, g] = canvas2d(Math.ceil(w) + pad * 2, lines.length * (fs * 1.34) + pad * 2);
      const r = (opts.radius ?? 26) * S;
      g.fillStyle = opts.bg ?? "rgba(6,12,24,0.78)";
      g.beginPath();
      g.roundRect ? g.roundRect(S, S, c.width - S * 2, c.height - S * 2, r) : g.rect(S, S, c.width - S * 2, c.height - S * 2);
      g.fill();
      if (opts.border !== false) {
        g.strokeStyle = opts.border ?? "rgba(120,180,255,0.45)";
        g.lineWidth = S * 2; g.stroke();
      }
      g.font = font; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = opts.color ?? "#eaf4ff";
      // 字晕：只留一层极淡的柔光。原先 shadowBlur=24px 的白色光晕会被 Bloom 与
      // 色差放大成「每个字都带一份彩色副本」的重影，改为 4px 且降低不透明度。
      g.shadowColor = opts.color ?? "#eaf4ff";
      g.shadowBlur = 4 * S;
      g.globalAlpha = 0.5;
      lines.forEach((l, i) => g.fillText(l, c.width / 2, pad + fs * 0.66 + i * fs * 1.34));
      g.globalAlpha = 1;
      const t = makeTex(c, [1, 1], true);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      return t;
    });
  },
  poster(title, sub, opts = {}) {
    return cachedTex(`poster${title}${sub}${JSON.stringify(opts)}`, () => {
      const [c, g] = canvas2d(512, 640);
      const bg = opts.bg || ["#16213a", "#0b101f"];
      const grad = g.createLinearGradient(0, 0, 0, 640);
      grad.addColorStop(0, bg[0]); grad.addColorStop(1, bg[1]);
      g.fillStyle = grad; g.fillRect(0, 0, 512, 640);
      const rnd = seeded(303);
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(255,255,255,${0.02 + rnd() * 0.06})`;
        g.fillRect(rnd() * 512, rnd() * 640, 1 + rnd() * 3, 1 + rnd() * 3);
      }
      g.fillStyle = opts.accent || "#6ff0d0";
      g.fillRect(40, 52, 70, 6);
      g.font = `700 62px "Segoe UI", sans-serif`;
      g.fillStyle = "#f2f8ff"; g.textAlign = "left"; g.textBaseline = "top";
      const words = String(title).split(" ");
      let y = 96;
      for (const wd of words) { g.fillText(wd, 40, y); y += 70; }
      g.font = `400 30px "Segoe UI", "PingFang SC", sans-serif`;
      g.fillStyle = "rgba(200,220,245,0.75)";
      y += 24;
      g.fillText(String(sub).slice(0, 30), 40, y);
      return makeTex(c, [1, 1]);
    });
  },
  /* 径向柔光（glow） */
  glow() {
    return cachedTex("glow", () => {
      const [c, g] = canvas2d(256, 256);
      const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      grd.addColorStop(0, "rgba(255,255,255,1)");
      grd.addColorStop(0.25, "rgba(255,255,255,0.5)");
      grd.addColorStop(0.6, "rgba(255,255,255,0.1)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
      return makeTex(c, [1, 1]);
    });
  },
  /* 接触阴影（脚下软阴影贴片） */
  contact() {
    return cachedTex("contact", () => {
      const [c, g] = canvas2d(128, 128);
      const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
      grd.addColorStop(0, "rgba(0,0,0,0.72)");
      grd.addColorStop(0.55, "rgba(0,0,0,0.32)");
      grd.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
      return makeTex(c, [1, 1]);
    });
  },
  /* 雨丝贴图（Points 纹理） */
  rainStreak() {
    return cachedTex("rainStreak", () => {
      const [c, g] = canvas2d(32, 128);
      const grd = g.createLinearGradient(0, 0, 0, 128);
      grd.addColorStop(0, "rgba(210,230,255,0)");
      grd.addColorStop(0.35, "rgba(210,230,255,0.85)");
      grd.addColorStop(1, "rgba(210,230,255,0)");
      g.fillStyle = grd;
      g.fillRect(14, 6, 4, 116);
      const t = makeTex(c, [1, 1], true);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    });
  },
  /* 窗外夜色 / 城市远景贴图 */
  cityWindows(cols = 10, rows = 8, warm = true) {
    return cachedTex(`citywin${cols}${rows}${warm}`, () => {
      const [c, g] = canvas2d(512, 512);
      const base = g.createLinearGradient(0, 0, 0, 512);
      base.addColorStop(0, "#0a1228");
      base.addColorStop(1, "#1b2744");
      g.fillStyle = base; g.fillRect(0, 0, 512, 512);
      const rnd = seeded(cols * 131 + rows * 17 + (warm ? 1 : 2));
      const cw = 512 / cols, ch = 512 / rows;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const r = rnd();
        const on = r < 0.5;
        g.fillStyle = on
          ? `hsl(${warm ? 36 : 210} ${on ? 85 : 30}% ${50 + rnd() * 28}%)`
          : "rgba(12,20,38,0.92)";
        g.fillRect(x * cw + cw * 0.16, y * ch + ch * 0.18, cw * 0.68, ch * 0.58);
        if (on && rnd() < 0.4) {
          g.fillStyle = "rgba(255,255,255,0.25)";
          g.fillRect(x * cw + cw * 0.16, y * ch + ch * 0.18, cw * 0.68, ch * 0.1);
        }
      }
      return makeTex(c, [1, 1]);
    });
  }
};

/* ==================== 地球贴图（大厅用） ==================== */
export function earthTexture() {
  return cachedTex("earthTex", () => {
    const [c, g] = canvas2d(1024, 512);
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, "#0d3c6e");
    grad.addColorStop(0.5, "#0f5f9e");
    grad.addColorStop(1, "#0b2f57");
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 512);
    const rnd = seeded(2026);
    const blobs = [
      [180, 150, 150, 110], [460, 120, 190, 120], [700, 300, 130, 150],
      [880, 180, 110, 90], [260, 340, 120, 100], [560, 420, 90, 70]
    ];
    for (const [x, y, rx, ry] of blobs) {
      g.fillStyle = "#1f7a44";
      g.beginPath(); g.ellipse(x, y, rx, ry, rnd() * 3, 0, 7); g.fill();
      g.fillStyle = "rgba(60,150,80,0.85)";
      for (let i = 0; i < 12; i++) {
        g.beginPath();
        g.ellipse(x + (rnd() - 0.5) * rx * 1.6, y + (rnd() - 0.5) * ry * 1.6, 12 + rnd() * 26, 10 + rnd() * 20, rnd() * 3, 0, 7);
        g.fill();
      }
    }
    // 云带
    g.fillStyle = "rgba(255,255,255,0.28)";
    for (let i = 0; i < 40; i++) {
      g.beginPath(); g.ellipse(rnd() * 1024, 60 + rnd() * 400, 30 + rnd() * 70, 8 + rnd() * 16, rnd() * 0.6 - 0.3, 0, 7); g.fill();
    }
    g.fillStyle = "rgba(255,255,255,0.82)";
    g.fillRect(0, 0, 1024, 22); g.fillRect(0, 490, 1024, 22);
    return makeTex(c, [1, 1]);
  });
}

/* ==================== 天空 / 环境 ==================== */
/**
 * 程序化解析天空：三段渐变 + 太阳光晕 / 日轮 + 噪声流云 + 夜空星点 + 星云。
 * 支持旧签名 skyDome(top, mid, bottom, radius) 或对象参数。
 */
export function skyDome(a, b, c, d) {
  const o = (a && typeof a === "object")
    ? a
    : { top: a, mid: b, bottom: c, radius: d };
  const {
    top = 0x1b5fb4, mid = 0x66a8d8, bottom = 0xf0e0c8, radius = 320,
    sun = null, clouds = 0, cloudColor = 0xffffff, cloudShade = 0x8c9cc0,
    cloudScale = 1, cloudSpeed = 1, stars = 0, nebula = 0, nebulaA = 0x3552d8, nebulaB = 0xc060e8
  } = o;

  const geo = new THREE.SphereGeometry(radius, 48, 32);
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });

  const dir = normalize(positionLocal);
  const h = dir.y;
  let col = mix(color(bottom), color(mid), smoothstep(float(-0.22), float(0.06), h));
  col = mix(col, color(top), smoothstep(float(0.04), float(0.62), h));

  if (sun && sun.dir) {
    const sd3 = vec3(sun.dir[0], sun.dir[1], sun.dir[2]).normalize();
    const sd = dot(dir, sd3).max(0.0);
    const sc = color(sun.color ?? 0xfff2d0);
    const k = float(sun.intensity ?? 1.0);
    col = col.add(sc.mul(sd.pow(6.0)).mul(0.28).mul(k));
    col = col.add(sc.mul(sd.pow(64.0)).mul(0.42).mul(k));
    col = col.add(sc.mul(sd.pow(700.0)).mul(1.1).mul(k));
    col = col.add(color(0xffffff).mul(sd.pow(float(sun.disc ?? 1800.0))).mul(3.5).mul(k));
  }

  if (nebula > 0) {
    const np = vec3(dir.x.mul(2.2), dir.y.mul(2.2).add(time.mul(0.006)), dir.z.mul(2.2));
    const n1 = mx_fractal_noise_float(np, 4, 2.0, 0.55).mul(0.5).add(0.5);
    const n2 = mx_fractal_noise_float(np.mul(1.9).add(vec3(13.1, 4.2, 8.7)), 3, 2.0, 0.5).mul(0.5).add(0.5);
    const band = n1.mul(n2).pow(2.2).mul(nebula * 2.4).mul(smoothstep(float(0.0), float(0.3), h));
    col = col.add(mix(color(nebulaA), color(nebulaB), n2).mul(band));
  }

  if (stars > 0) {
    const cell = floor(dir.mul(170.0));
    const rnd = fract(sin(cell.x.mul(12.9898).add(cell.y.mul(78.233)).add(cell.z.mul(37.719))).mul(43758.5453));
    const star = smoothstep(float(0.9935), float(0.9992), rnd).mul(smoothstep(float(0.02), float(0.25), h));
    const tw = sin(time.mul(1.6).add(rnd.mul(60.0))).mul(0.35).add(0.65);
    col = col.add(color(0xcfe2ff).mul(star.mul(tw)).mul(stars * 2.2));
  }

  if (clouds > 0) {
    const inv = h.add(0.16).max(0.06);
    const cu = vec2(dir.x, dir.z).div(inv).mul(cloudScale);
    const t = time.mul(cloudSpeed);
    const w = vec2(t.mul(0.012), t.mul(0.005));
    const n1 = mx_noise_float(vec3(cu.x.mul(0.9).add(w.x), cu.y.mul(0.9).add(w.y), float(1.3)));
    const n2 = mx_noise_float(vec3(cu.x.mul(2.1).sub(w.x.mul(1.7)), cu.y.mul(2.1).sub(w.y.mul(1.7)), float(4.7)));
    const f = n1.mul(0.62).add(n2.mul(0.38));                 // ≈ -0.9..0.9，均值 0
    const lo = float(0.66 - clouds * 1.2);                    // 云量越大覆盖面越大
    const cover = smoothstep(lo, lo.add(0.34), f);
    const lit = smoothstep(float(0.05), float(0.7), f);
    let ccol = mix(color(cloudShade), color(cloudColor), lit);
    if (sun && sun.dir) {
      const sd3 = vec3(sun.dir[0], sun.dir[1], sun.dir[2]).normalize();
      const rim = dot(dir, sd3).max(0.0).pow(4.0);
      ccol = ccol.add(color(sun.color ?? 0xfff2d0).mul(rim.mul(0.35)).mul(lit.oneMinus().mul(0.6).add(0.4)));
    }
    const fadeH = smoothstep(float(0.015), float(0.22), h);
    col = mix(col, ccol, cover.mul(fadeH).mul(0.94));
  }

  mat.colorNode = col;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.userData.noMerge = true;
  mesh.userData.isSky = true;
  return mesh;
}

/* ==================== 发光 / 光柱 ==================== */
export function glowTexture() { return TEX.glow(); }

export function makeGlow(c = 0xffffff, size = 1, opacity = 1, cache = true) {
  const build = () => new THREE.SpriteNodeMaterial({
    map: TEX.glow(), color: c, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  });
  const mat = cache
    ? cachedMat(cacheKey("glow", c, opacity, null), build)
    : build();
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  s.userData.noMerge = true;
  return s;
}

/* 体积光柱：沿高度渐隐 + 流动噪声 + 双面加色 */
export function beam(cHex, rTop, rBot, h, opacity = 0.16, tilt = 0) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, 24, 1, true);
  const mat = new THREE.MeshBasicNodeMaterial({
    color: cHex, transparent: true, opacity,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false
  });
  const v = uv().y;
  const fadeV = smoothstep(float(0.0), float(0.22), v).mul(smoothstep(float(0.12), float(1.0), v));
  const n = mx_noise_float(vec3(uv().x.mul(3.4), uv().y.mul(2.6).sub(time.mul(0.22)), float(hashStr(String(cHex)) % 23))).mul(0.5).add(0.5);
  mat.opacityNode = fadeV.mul(n.mul(0.45).add(0.55)).mul(opacity * 1.55);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = h / 2;
  if (tilt) mesh.rotation.z = tilt;
  mesh.userData.noMerge = true;
  mesh.userData.beamBaseOpacity = opacity;
  return mesh;
}

/* ==================== 粒子 ==================== */
export function dust(count = 420, area = 18, cHex = 0xa8ccff) {
  const pos = new Float32Array(count * 3);
  const rnd = seeded(1234);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * area;
    pos[i * 3 + 1] = rnd() * area * 0.45 + 0.2;
    pos[i * 3 + 2] = (rnd() - 0.5) * area;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsNodeMaterial({
    size: 0.055, color: cHex, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, fog: false
  });
  mat.opacityNode = float(0.45).add(mx_noise_float(positionWorld.mul(3).add(vec3(time.mul(0.4)))).mul(0.3));
  mat.positionNode = positionLocal.add(vec3(
    sin(time.mul(0.35).add(positionLocal.z.mul(0.6))).mul(0.18),
    sin(time.mul(0.21).add(positionLocal.x.mul(0.5))).mul(0.12),
    sin(time.mul(0.29).add(positionLocal.y.mul(0.4))).mul(0.18)
  ));
  const pts = new THREE.Points(geo, mat);
  pts.userData.area = area;
  pts.userData.noMerge = true;
  pts.frustumCulled = false;
  return pts;
}

export function stars(count = 1500, radius = 120, cHex = 0xbcd4ff) {
  const pos = new Float32Array(count * 3);
  const rnd = seeded(777);
  for (let i = 0; i < count; i++) {
    const r = radius * (0.75 + rnd() * 0.5);
    const th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = Math.abs(r * Math.cos(ph)) * 0.9 + 2;
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsNodeMaterial({
    size: 1.1, color: cHex, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, fog: false
  });
  mat.opacityNode = float(0.55).add(oscSine(time.mul(0.7).add(positionLocal.x)).mul(0.45));
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.userData.noMerge = true;
  return pts;
}

/* 天气粒子：位置完全由 TSL 顶点节点计算（循环下落），无 CPU 每帧更新 */
export function weather(count = 900, area = 24, cHex = 0xbfd8ff, kind = "rain") {
  const pos = new Float32Array(count * 3);
  const rnd = seeded(kind === "rain" ? 808 : 909);
  const top = kind === "rain" ? 18 : 14;
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * area;
    pos[i * 3 + 1] = rnd() * top;
    pos[i * 3 + 2] = (rnd() - 0.5) * area;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));

  const mat = new THREE.PointsNodeMaterial({
    size: kind === "rain" ? 1.1 : 0.16,
    color: cHex,
    transparent: true,
    opacity: kind === "rain" ? 0.68 : 0.9,
    blending: kind === "rain" ? THREE.NormalBlending : THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
    fog: false
  });
  if (kind === "rain") {
    mat.map = TEX.rainStreak();
    mat.alphaTest = 0.02;
  }
  const fall = kind === "rain" ? 15.0 : 0.9;
  const y = fract(positionLocal.y.div(top).sub(time.mul(fall / top))).mul(top);
  const driftX = kind === "rain"
    ? time.mul(1.1)
    : sin(time.mul(0.7).add(positionLocal.z.mul(0.9))).mul(0.7);
  const driftZ = kind === "rain"
    ? time.mul(0.25)
    : cos(time.mul(0.5).add(positionLocal.x.mul(0.8))).mul(0.5);
  mat.positionNode = vec3(positionLocal.x.add(driftX), y, positionLocal.z.add(driftZ));
  mat.opacityNode = kind === "rain"
    ? float(0.5).add(mx_noise_float(vec3(positionLocal.xz.mul(0.3), time.mul(0.2))).mul(0.15))
    : float(0.7).add(oscSine(time.mul(1.4).add(positionLocal.x)).mul(0.3));

  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.userData.kind = kind;
  pts.userData.noMerge = true;
  return pts;
}

/* ==================== 文字 / 招牌 ==================== */
export function makeText(text, opts = {}) {
  const {
    fontSize = 52, color: fg = "#ffffff", bg = "rgba(6,12,24,0.8)",
    border = "rgba(140,190,255,0.4)", worldHeight = 0.6, maxChars = 34
  } = opts;
  const wrap = (src) => String(src).split("\n").flatMap(l => {
    const words = l.split(" ");
    const out = [];
    let cur = "";
    for (const w of words) {
      if ((cur + " " + w).trim().length > maxChars) { out.push(cur.trim()); cur = w; }
      else cur += " " + w;
    }
    out.push(cur.trim());
    return out;
  }).filter(Boolean);
  const lines = wrap(text);

  const tex = TEX.plate(lines, { fontSize, color: fg, bg, border });
  const mat = new THREE.SpriteNodeMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const sprite = new THREE.Sprite(mat);
  const ratio = tex.image.width / tex.image.height;
  sprite.scale.set(worldHeight * ratio, worldHeight, 1);
  sprite.userData.noMerge = true;
  sprite.userData.setText = (next) => {
    const t = TEX.plate(wrap(next), { fontSize, color: fg, bg, border });
    mat.map = t;
    mat.needsUpdate = true;
    sprite.scale.set(worldHeight * (t.image.width / t.image.height), worldHeight, 1);
  };
  return sprite;
}

export function signPlane(text, w = 4, h = 1, cHex = 0x6ff0d0, colA = "#59f6ff", colB = "#ff4fd8") {
  const tex = TEX.neon(text, colA, colB);
  const mat = new THREE.MeshBasicNodeMaterial({
    map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false
  });
  mat.opacityNode = float(0.9).add(oscSine(time.mul(3.1).add(hashStr(text) * 0.001)).mul(0.1));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.userData.glow = cHex;
  mesh.userData.noMerge = true;
  return mesh;
}

export function posterBoard(title, sub, w = 1.6, h = 2) {
  const tex = TEX.poster(title, sub);
  const mat = cachedMat(cacheKey("poster", tex, null, null), () =>
    new THREE.MeshBasicNodeMaterial({ map: tex, side: THREE.DoubleSide }));
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

/* ==================== 材质工厂（缓存共享） ==================== */
export function mat(cHex, opts = {}) {
  const { cache = true, ...rest } = opts;
  if (!cache) return new THREE.MeshStandardNodeMaterial({ color: cHex, roughness: 0.7, metalness: 0.08, ...rest });
  return cachedMat(cacheKey("mat", cHex, rest, null), () =>
    new THREE.MeshStandardNodeMaterial({ color: cHex, roughness: 0.7, metalness: 0.08, ...rest }));
}

export function texMat(cHex, tex, opts = {}) {
  const { cache = true, ...rest } = opts;
  if (!cache) return new THREE.MeshStandardNodeMaterial({ color: cHex, map: tex, roughness: 0.72, metalness: 0.06, ...rest });
  return cachedMat(cacheKey("tex", cHex, tex, rest), () =>
    new THREE.MeshStandardNodeMaterial({ color: cHex, map: tex, roughness: 0.72, metalness: 0.06, ...rest }));
}

export function emissiveMat(cHex, intensity = 1.6, opts = {}) {
  const { cache = true, ...rest } = opts;
  const build = () => new THREE.MeshStandardNodeMaterial({
    color: cHex, emissive: cHex, emissiveIntensity: intensity, roughness: 0.35, metalness: 0.25, ...rest
  });
  if (!cache) return build();
  return cachedMat(cacheKey("emis", cHex, intensity, rest), build);
}

export function glassMat(cHex = 0xa9ddff, opacity = 0.22, opts = {}) {
  const { cache = true, ...rest } = opts;
  const build = () => new THREE.MeshPhysicalNodeMaterial({
    color: cHex, transparent: true, opacity, roughness: 0.06, metalness: 0.1,
    transmission: 0.6, thickness: 0.25, side: THREE.DoubleSide, ...rest
  });
  if (!cache) return build();
  return cachedMat(cacheKey("glass", cHex, opacity, rest), build);
}

export function metalMat(cHex = 0x9aa3ad, roughness = 0.35, opts = {}) {
  const { cache = true, ...rest } = opts;
  const build = () => new THREE.MeshStandardNodeMaterial({ color: cHex, roughness, metalness: 0.85, ...rest });
  if (!cache) return build();
  return cachedMat(cacheKey("metal", cHex, roughness, rest), build);
}

/* 木纹材质：浅色中性木纹贴图 + 材质色染色，任意木色都带纹理 */
export function woodMat(cHex = 0x8a5a34, opts = {}) {
  const { cache = true, roughness = 0.5, metalness = 0.02, ...rest } = opts;
  const build = () => new THREE.MeshStandardNodeMaterial({
    map: TEX.woodTint(), color: cHex, roughness, metalness, ...rest
  });
  if (!cache) return build();
  return cachedMat(cacheKey("woodm", cHex, { roughness, metalness, ...rest }, null), build);
}

/* 皮革 / 软包材质：毛孔贴图 + 染色 */
export function leatherMat(cHex = 0x3a4a66, opts = {}) {
  const { cache = true, roughness = 0.82, metalness = 0.02, ...rest } = opts;
  const build = () => new THREE.MeshStandardNodeMaterial({
    map: TEX.leatherTint(), color: cHex, roughness, metalness, ...rest
  });
  if (!cache) return build();
  return cachedMat(cacheKey("leather", cHex, { roughness, metalness, ...rest }, null), build);
}

/* 大理石饰面（台面 / 前台） */
export function marbleMat(base = "#e8e6e2", vein = "#8d8880", opts = {}) {
  const { cache = true, roughness = 0.3, metalness = 0.12, ...rest } = opts;
  const build = () => new THREE.MeshStandardNodeMaterial({
    map: TEX.marble(base, vein), color: 0xffffff, roughness, metalness, ...rest
  });
  if (!cache) return build();
  return cachedMat(cacheKey("marble", base + vein, { roughness, metalness, ...rest }, null), build);
}

export function holoMat(cHex = 0x66ccff) {
  return cachedMat(cacheKey("holo", cHex, null, null), () => {
    const m = new THREE.MeshBasicNodeMaterial({
      color: cHex, transparent: true, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, depthWrite: false, fog: false
    });
    const s = uv().y.sub(time.mul(float(0.3)).mod(float(1)));
    const band = oneMinus(s.abs());
    const grid = sin(uv().x.mul(46.0)).mul(sin(uv().y.mul(46.0))).mul(0.5).add(0.5);
    m.colorNode = color(cHex).mul(float(0.2).add(band.mul(band).mul(0.85)).add(grid.mul(0.08)));
    m.opacityNode = float(0.12).add(band.mul(0.32));
    return m;
  });
}

/* TSL 动态水面（手写光照：波法线 + 菲涅尔天空反射 + 太阳闪烁 + 岸边泡沫） */
export function waterMat(opts = {}) {
  if (typeof opts === "number") opts = { deep: opts };
  const {
    deep = 0x0b466e, shallow = 0x3aa8c4, horizon = 0xcfeaff,
    sunColor = 0xfff0c8, sunDir = [0.25, 0.5, -0.82],
    foam = 0.9, shoreZ = -8.0, waveScale = 0.55, speed = 1.0
  } = opts;

  const matKey = cacheKey("water", { deep, shallow, horizon, sunColor, sunDir, foam, shoreZ, waveScale, speed }, null, null);
  return cachedMat(matKey, () => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.97, fog: true });
    const p = positionWorld.xz.mul(waveScale);
    const t = time.mul(speed);

    const d1x = 0.86, d1z = 0.5, k1 = 1.9, w1 = 1.1;
    const d2x = -0.6, d2z = 0.8, k2 = 3.1, w2 = 1.5;
    const d3x = 0.3, d3z = -0.95, k3 = 5.7, w3 = 2.1;
    const a1 = 0.10, a2 = 0.055, a3 = 0.028;
    const f1 = p.x.mul(d1x * k1).add(p.y.mul(d1z * k1)).add(t.mul(w1));
    const f2 = p.x.mul(d2x * k2).add(p.y.mul(d2z * k2)).add(t.mul(w2));
    const f3 = p.x.mul(d3x * k3).add(p.y.mul(d3z * k3)).add(t.mul(w3));
    const c1 = cos(f1), c2 = cos(f2), c3 = cos(f3);
    const dx = c1.mul(d1x * k1 * a1).add(c2.mul(d2x * k2 * a2)).add(c3.mul(d3x * k3 * a3));
    const dz = c1.mul(d1z * k1 * a1).add(c2.mul(d2z * k2 * a2)).add(c3.mul(d3z * k3 * a3));

    const nuv = p.mul(1.7).add(vec2(t.mul(0.12), t.mul(0.08)));
    const nA = mx_noise_float(vec3(nuv.x, nuv.y, float(0.5)));
    const nB = mx_noise_float(vec3(nuv.x.mul(2.3).add(7.0), nuv.y.mul(2.3).add(3.0), float(2.5)));
    const dx2 = dx.add(nA.mul(0.16)).add(nB.mul(0.08));
    const dz2 = dz.add(nA.mul(0.12)).sub(nB.mul(0.07));

    const nrm = normalize(vec3(dx2.negate(), float(1.0), dz2.negate()));
    const V = normalize(cameraPosition.sub(positionWorld));
    const ndv = dot(nrm, V).max(0.0);
    const fres = oneMinus(ndv).pow(3.0).clamp(0.0, 1.0);
    const refl = reflect(V.negate(), nrm);
    const skyCol = mix(color(horizon), color(deep), refl.y.max(0.0).oneMinus().mul(0.55));
    const wave = sin(f1).mul(0.5).add(0.5);
    const baseCol = mix(color(deep), color(shallow), wave.mul(0.55).add(0.12));
    const sd = vec3(sunDir[0], sunDir[1], sunDir[2]).normalize();
    const spec = refl.dot(sd).max(0.0).pow(140.0);
    const glit = mx_noise_float(vec3(p.x.mul(3.3), p.y.mul(3.3), t.mul(0.6))).mul(0.5).add(0.5);
    let col = baseCol.mul(oneMinus(fres.mul(0.5))).add(skyCol.mul(fres.mul(0.7)));
    col = col.add(color(sunColor).mul(spec.mul(2.4)).mul(glit.mul(0.65).add(0.35)));

    if (foam > 0) {
      const shore = smoothstep(float(shoreZ - 9.0), float(shoreZ + 2.5), positionWorld.z);
      const foamN = mx_noise_float(vec3(p.x.mul(2.1), p.y.mul(2.1), t.mul(0.9))).mul(0.5).add(0.5);
      const foamMask = smoothstep(float(0.58), float(0.95), shore.mul(0.78).add(foamN.mul(0.36)));
      col = mix(col, color(0xf2fbff), foamMask.mul(foam));
    }
    m.colorNode = col;
    return m;
  });
}

/* TSL 湿地面（程序化水洼 + 雨滴涟漪 + 高光反射感），用于雨后街道 / 室内反光地板 */
export function wetMat(tex, opts = {}) {
  const {
    color: baseColor = 0xffffff, wetness = 0.55, tile = 0.16,
    puddleColor = 0x8fb6de, ripple = 1.0, skyTint = 0x9cc4f0, puddleMetal = 0.55
  } = opts;
  const key = cacheKey("wet", tex, { baseColor, wetness, tile, puddleColor, ripple, skyTint, puddleMetal }, null);
  return cachedMat(key, () => {
    const m = new THREE.MeshStandardNodeMaterial({ color: baseColor, roughness: 0.9, metalness: 0.05 });
    const p = positionWorld.xz;
    const n = mx_fractal_noise_float(vec3(p.x.mul(0.11), p.y.mul(0.11), float(3.7)), 3, 2.0, 0.55).mul(0.5).add(0.5);
    const puddle = smoothstep(float(1.0 - wetness), float(1.0 - wetness + 0.16), n);
    const rip = sin(p.x.mul(9.0).add(time.mul(2.2))).mul(sin(p.y.mul(8.0).sub(time.mul(1.8)))).mul(0.5).add(0.5);
    m.roughnessNode = mix(float(0.92), float(0.08), puddle);
    m.metalnessNode = mix(float(0.04), float(puddleMetal), puddle);
    let col = tex ? texture(tex, p.mul(tile)).rgb : color(baseColor);
    col = mix(col, color(puddleColor), puddle.mul(0.5));
    col = col.add(color(skyTint).mul(puddle).mul(rip).mul(0.08 * ripple));
    m.colorNode = col;
    return m;
  });
}

/* 接触阴影贴片（角色脚下 / 小物件落地感） */
export function contactShadow(size = 1.2, opacity = 0.55) {
  const m = cachedMat(cacheKey("contact", opacity, null, null), () =>
    new THREE.MeshBasicNodeMaterial({ map: TEX.contact(), transparent: true, opacity, depthWrite: false, fog: false }));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.014;
  mesh.renderOrder = 1;
  mesh.userData.noMerge = true;
  return mesh;
}

/* ==================== 释放 ==================== */
export function disposeTree(root) {
  root.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) {
      if (m.userData && m.userData.__sharedMat) continue;
      m.dispose();
    }
  });
}
