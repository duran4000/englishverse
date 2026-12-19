/* =====================================================================
 * EnglishVerse · WebGPU 渲染引擎
 * WebGPURenderer + 阴影主光 + RenderPipeline（Bloom / 暗角 / 胶片调色 / 颗粒）
 * + 像素预算自适应分辨率（6 档迟滞升降） + 阴影/后处理分档 + 拾取 + 主循环
 * ===================================================================== */

import * as THREE from "three/webgpu";
import {
  pass, screenUV, vec2, vec3, vec4, float, smoothstep, length, uniform, time,
  saturation, dot, mix, fract, sin, renderOutput
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";

export const DEG = Math.PI / 180;

/* 分辨率档位（线性缩放）。
   下限从 0.5 提到 0.75：0.5 档在 1080p 下等于把画面糊成马赛克，
   与「隔着玻璃瓶」的观感直接相关，宁可降画质档也保留清晰度。 */
const QL = [1, 0.92, 0.85, 0.8, 0.75, 0.75];
/* 画面像素预算（≈3.6MP）：高分屏自动降采样，把 GPU 花在刀刃上
   （4.4MP 时中端显卡转动视角会有输入延迟感，3.6MP 视觉几乎无差但帧时间明显更低） */
const PIXEL_BUDGET = 3.6e6;
/* 场景 Pass 的 MSAA 采样数：2x 边缘已足够平滑，比 4x 省一半带宽、降低操作延迟 */
const SCENE_MSAA = 2;

export async function createEngine(canvas) {
  // antialias: false —— 抗锯齿由场景 Pass 的 MSAA 负责；最终输出只是一块全屏四边形，
  // 再给画布开 MSAA 只会白白多花一份带宽
  const renderer = new THREE.WebGPURenderer({
    canvas, antialias: false, powerPreference: "high-performance"
  });
  const maxDpr = Math.min(window.devicePixelRatio || 1, 2);
  let dpr = maxDpr;
  renderer.setPixelRatio(dpr);
  // ACES 胶片调色（与参考项目 crimson-loong 同款）：黑位更实、层次更硬朗。
  // 原先用 AgX，但 AgX 会整体压平对比度，观感偏「发灰发糊」，故换回 ACES。
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();

  /* 探测显示器刷新周期（≈1/Hz）：自适应画质用它区分「30Hz 屏的 33ms」与「真的掉帧」。
     原先用运行期观测到的最快帧间隔当作刷新周期，机器一旦持续只有 25fps，
     bestDt 就停在 40ms，永远判不出「慢」，画质档位一次都不会降。 */
  let refreshDt = 1 / 60;
  await new Promise(resolve => {
    let last = 0, n = 0, best = 1;
    const tick = t => {
      if (last) {
        const d = (t - last) / 1000;
        if (d > 0.002 && d < 0.1) { best = Math.min(best, d); n++; }
      }
      last = t;
      if (n < 8) requestAnimationFrame(tick);
      else { refreshDt = Math.min(1 / 24, Math.max(1 / 240, best)); resolve(); }
    };
    requestAnimationFrame(tick);
  });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070f);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 600);
  camera.position.set(0, 1.65, 4.2);

  /* ---------------- 光照 rig（场景只配置参数，主光负责阴影） ---------------- */
  const ambient = new THREE.AmbientLight(0xffffff, 0.4);
  const hemi = new THREE.HemisphereLight(0xdff0ff, 0x2a2430, 0.5);
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.0);
  sun.position.set(6, 12, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 70;
  sun.shadow.camera.left = -12; sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.2;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(ambient, hemi, sun, sun.target);

  /* ---------------- 程序化环境贴图（等距柱状：天空渐变 + 地平线辉光 + 太阳高光） ---------------- */
  const envMapCache = new Map();
  const rgbOf = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const cssOf = (a, t = 1) => `rgba(${Math.round(a[0])},${Math.round(a[1])},${Math.round(a[2])},${t})`;
  const lerpRgb = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function makeEnvMap(skyHex, groundHex, sunHex, sunPos) {
    const key = skyHex + "|" + groundHex + "|" + (sunHex ?? "") + "|" + (sunPos ? sunPos.join(",") : "");
    let tex = envMapCache.get(key);
    if (tex) return tex;
    const W = 256, H = 128;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const sky = rgbOf(skyHex), gnd = rgbOf(groundHex), white = [255, 255, 255], warm = [255, 240, 214];
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, cssOf(lerpRgb(sky, white, 0.1)));
    grad.addColorStop(0.26, cssOf(sky));
    grad.addColorStop(0.46, cssOf(lerpRgb(sky, warm, 0.12)));
    grad.addColorStop(0.55, cssOf(lerpRgb(sky, gnd, 0.68)));
    grad.addColorStop(0.78, cssOf(lerpRgb(sky, gnd, 0.94)));
    grad.addColorStop(1.0, cssOf(gnd));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    if (sunHex != null && sunPos) {
      const len = Math.hypot(sunPos[0], sunPos[1], sunPos[2]) || 1;
      const dx = sunPos[0] / len, dy = sunPos[1] / len, dz = sunPos[2] / len;
      const lon = Math.atan2(dx, dz);
      const lat = Math.acos(Math.max(-1, Math.min(1, dy)));
      const sx = (((lon / (Math.PI * 2)) + 0.5) % 1 + 1) % 1 * W;
      const sy = (lat / Math.PI) * H;
      const sc = rgbOf(sunHex);
      const rad = W * 0.24;
      const blob = (cx, cy) => {
        const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        rg.addColorStop(0, "rgba(255,255,255,0.42)");
        rg.addColorStop(0.14, cssOf(sc, 0.3));
        rg.addColorStop(0.5, cssOf(sc, 0.07));
        rg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = rg;
        ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      };
      blob(sx, sy);
      if (sx < rad) blob(sx + W, sy);
      if (sx > W - rad) blob(sx - W, sy);
    }
    tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    envMapCache.set(key, tex);
    return tex;
  }

  /* ---------------- 后处理 ---------------- */
  const pipeline = new THREE.RenderPipeline(renderer);
  // 场景 Pass 开 MSAA：WebGPU 后期链默认是 1x 采样，边缘会碎成锯齿，
  // 这正是「不精细」观感的一大来源。4x 在 WebGPU 下开销可接受。
  const scenePass = pass(scene, camera, { samples: SCENE_MSAA });
  const sceneColor = scenePass.getTextureNode("output");

  // Bloom 收敛：原 0.62 / 阈值 0.8 会把灯具与自发光面糊成大片光污染，
  // 降到 0.34 / 0.9 后只保留高光边缘的柔和溢光
  const uStrength = uniform(0.34);
  const uRadius = uniform(0.55);
  const uThreshold = uniform(0.9);

  const uVignette = uniform(0.78);
  const uSaturation = uniform(1.08);
  const uContrast = uniform(0.34);
  const uGrain = uniform(0.014);
  const uBloomK = uniform(1.0);
  const uRes = uniform(new THREE.Vector2(1280, 720));
  // 注：原「电影景深」「色差」「锐化」三个全屏后期 pass 均已移除（各自要额外读写一张全分辨率 RT，
  // 在核显上代价不小却只有极弱的镜头味）——后期链现在只剩 Bloom + 暗角 + 调色，全部融进最后一道合成。

  // 暗角：起点外移到 0.62、上限 0.7，避免四角被压成「透过镜头/玻璃瓶看」的套筒感
  const vig = float(1).sub(
    smoothstep(float(0.62), float(1.32), length(screenUV.sub(float(0.5)).mul(vec2(1.24, 1.0)))).mul(uVignette)
  );

  /* 后期链只在启动时构建一次：重建会反复分配全屏 RenderTarget，容易耗尽显存。 */
  let bloomNode = null;

  function buildChain() {
    const base = sceneColor;
    bloomNode = bloom(base, uStrength, uRadius, uThreshold);
    // Bloom 内部渲染目标降到 0.35 倍分辨率：半分辨率下泛光质量几乎无差，但填充率省一半
    bloomNode.setResolutionScale(0.35);
    const lit = base.add(bloomNode.mul(uBloomK)).mul(vig);
    const lin = saturation(lit, uSaturation);

    // ACES 色调映射 + 显示空间调色（胶片 S 曲线 / 分离色调 / 颗粒）
    const tone = renderOutput(lin, THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace).rgb;
    const sc = tone.mul(tone).mul(float(3.0).sub(tone.mul(2.0)));
    let graded = mix(tone, sc, uContrast);
    const luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
    graded = graded.mul(mix(vec3(0.968, 1.004, 1.038), vec3(1.03, 1.0, 0.972), smoothstep(float(0.05), float(0.6), luma)));
    const px = screenUV.mul(uRes);
    const noise = fract(sin(dot(px, vec2(12.9898, 78.233))).add(time.mul(7.13)).mul(43758.5453));
    graded = graded.add(noise.sub(0.5).mul(uGrain));
    const outColor = graded.clamp(0.0, 1.0);
    pipeline.outputColorTransform = false;
    pipeline.outputNode = vec4(outColor.x, outColor.y, outColor.z, float(1.0));
    pipeline.needsUpdate = true;
  }

  /* ---------------- 状态 ---------------- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const updaters = new Set();
  let running = false;
  let lastTime = 0;
  let fps = 60, frames = 0, acc = 0;
  /* 冻结：渲染循环整体停摆（不再出帧、不再跑更新回调），画面定格在最后一帧 */
  let paused = false;

  /* ---------------- 画质档位 ----------------
   * level 0..5：0 最高（1.0 像素比），5 最低（0.5 像素比 + 关阴影 + 关 Bloom）
   * 像素预算 PIXEL_BUDGET 控制高分屏渲染分辨率
   * ?q=high|medium|low|0..5 可强制固定档位（不再自动调节）
   */
  const qParam = (new URLSearchParams(location.search)).get("q");
  function parseQ(q) {
    if (q == null) return -1;
    if (q === "high") return 0;
    if (q === "medium") return 2;
    if (q === "low") return 5;
    const n = parseInt(q, 10);
    return isNaN(n) ? -1 : Math.max(0, Math.min(QL.length - 1, n));
  }
  const fixedLevel = parseQ(qParam);
  let level = fixedLevel >= 0 ? fixedLevel : 0;
  let shadowAllowed = true;
  let tier = 2;
  let sizeDirty = false, sizeAt = 0;
  let adaptT = 0, adaptFrames = 0, goodFor = 0, upWait = 3.2;

  function applyQuality() {
    tier = level <= 1 ? 2 : level <= 3 ? 1 : 0;
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const cap = Math.sqrt(PIXEL_BUDGET / (w * h));
    // 像素比至少 1.0：浏览器缩放到 90% 之类的情况下 devicePixelRatio < 1，
    // 照抄会把画面渲染成 0.9× 再拉伸，直接造成发虚。
    const base = Math.min(Math.max(window.devicePixelRatio || 1, 1), Math.max(0.5, cap));
    dpr = Math.max(0.5, base * QL[level]);

    // 阴影贴图 2048→1024（核显上阴影 pass 是第二大开销，减半分辨率后帧率明显回升）
    const sz = tier === 2 ? 1024 : 512;
    if (sun.shadow.mapSize.x !== sz) sun.shadow.mapSize.set(sz, sz);
    sun.castShadow = shadowAllowed && tier >= 1;
    sun.shadow.radius = tier === 2 ? 2.0 : 1.3;

    uBloomK.value = tier === 2 ? 1.0 : tier === 1 ? 0.7 : 0.0;
    uGrain.value = tier === 0 ? 0.007 : 0.014;
    engine.resize();
  }

  /* 用户档位对应的「最高档」：自动降档后最多恢复到这一档；
     高/中/低 不再冻结自适应——帧率撑不住时仍会自动往下调，避免选「高」后被锁死在 25fps */
  let maxLevel = 0;

  const engine = {
    THREE, renderer, scene, camera, pipeline, bloomNode, raycaster, sun, hemi, ambient,
    autoQuality: fixedLevel < 0,

    get quality() { return tier; },
    get level() { return level; },
    get tier() { return tier; },
    get frozen() { return fixedLevel >= 0; },   // ?q= 强制档位（调参/测试用），不参与自适应
    /* 画质档位 0/1/2（低/中/高）：设为该档位并允许自动降档 */
    setQuality(q) {
      q = Math.max(0, Math.min(2, q | 0));
      maxLevel = q === 2 ? 0 : q === 1 ? 2 : 5;
      if (maxLevel === level) return;
      level = maxLevel;
      applyQuality();
    },

    setBlend(strength, radius, threshold) {
      if (strength != null) { uStrength.value = strength; bloomNode.strength.value = strength; }
      if (radius != null) { uRadius.value = radius; bloomNode.radius.value = radius; }
      if (threshold != null) { uThreshold.value = threshold; bloomNode.threshold.value = threshold; }
    },
    setVignette(v) { uVignette.value = v; },
    setExposure(v) { renderer.toneMappingExposure = v * 0.9; },
    setBackground(color, fogColor, near, far) {
      scene.background = new THREE.Color(color);
      scene.fog = fogColor != null ? new THREE.Fog(fogColor, near, far) : null;
    },

    /* 场景环境配置：背景 / 雾 / 环境光 / 半球光 / 主光与阴影 / 环境反射 / 后处理 */
    applyEnv(env = {}) {
      if (env.bg != null) scene.background = new THREE.Color(env.bg);
      if (env.fog == null) scene.fog = null;
      else scene.fog = new THREE.Fog(env.fog[0], env.fog[1], env.fog[2]);

      const amb = env.ambient;
      if (amb != null && typeof amb === "object") {
        ambient.color.set(amb.color ?? 0xffffff);
        ambient.intensity = amb.intensity ?? 0.35;
      } else {
        ambient.color.set(0xffffff);
        ambient.intensity = amb ?? 0.35;
      }
      hemi.intensity = env.hemi ?? 0.5;
      hemi.color.set(env.hemiSky ?? 0xdff0ff);
      hemi.groundColor.set(env.hemiGround ?? 0x2a2430);

      const s = env.sun;
      if (s === false || s === null) {
        sun.intensity = 0;
        sun.castShadow = false;
        shadowAllowed = false;
      } else if (s) {
        sun.color.set(s.color ?? 0xfff2dd);
        sun.intensity = s.intensity ?? 2.0;
        const p = s.pos || [6, 12, 8];
        sun.position.set(p[0], p[1], p[2]);
        const f = s.focus || [0, 0, 0];
        sun.target.position.set(f[0], f[1] ?? 0.6, f[2] ?? 0);
        sun.target.updateMatrixWorld();
        const r = s.shadowR ?? 12;
        const c = sun.shadow.camera;
        c.left = -r; c.right = r; c.top = r; c.bottom = -r;
        c.near = 1; c.far = s.far ?? 70;
        c.updateProjectionMatrix();
        shadowAllowed = s.shadow !== false;
        sun.castShadow = shadowAllowed && tier >= 1;
      } else {
        sun.color.set(0xfff2dd);
        sun.intensity = 2.0;
        shadowAllowed = true;
        sun.castShadow = tier >= 1;
      }

      // 环境反射：程序化天空等距柱状贴图（金属 / 玻璃 / 大理石 / 湿地面基础反射）
      const sunInfo = (s && s !== false) ? s : null;
      scene.environment = makeEnvMap(
        env.hemiSky ?? 0xdff0ff,
        env.hemiGround ?? 0x2a2430,
        sunInfo ? (sunInfo.color ?? 0xfff2dd) : null,
        sunInfo ? (sunInfo.pos || [6, 12, 8]) : null
      );
      if ("environmentIntensity" in scene) scene.environmentIntensity = env.envI ?? 0.42;

      const post = env.post || {};
      // Bloom 收紧：场景里 0.6~0.95 的强度会让灯光糊成大片眩光（光污染），
      // 统一压到 0.26 以内并把阈值提到 0.9，只让真正的强高光轻微溢光
      engine.setBlend(
        Math.min(post.bloom ?? 0.3, 0.26),
        post.radius ?? 0.55,
        Math.max(post.threshold ?? 0.9, 0.9)
      );
      engine.setVignette(Math.min(post.vignette ?? 0.7, 0.7));
      engine.setExposure(post.exposure ?? 1.0);
      uSaturation.value = post.saturation ?? 1.08;
      uContrast.value = post.contrast ?? 0.34;
      // 颗粒收紧上限：场景里 0.03~0.045 的胶片颗粒在 1080p 上会糊成噪点
      uGrain.value = Math.min(post.grain ?? 0.014, 0.02);
      if (tier === 0) uGrain.value = 0.007;
    },

    onUpdate(fn) { updaters.add(fn); return () => updaters.delete(fn); },
    get fps() { return fps; },

    ndcOf(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      return ndc;
    },
    pick(clientX, clientY, objects, recursive = true) {
      engine.ndcOf(clientX, clientY);
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(objects, recursive);
      return hits.length ? hits[0] : null;
    },

    /* 窗口拖拽会连续触发 resize：标记脏位，由主循环合并（最多每 90ms 一次） */
    requestResize() { sizeDirty = true; },

    resize() {
      sizeDirty = false;
      const w = window.innerWidth, h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      uRes.value.set(w * dpr, h * dpr);
    },

    renderOnce() { pipeline.render(); },

    start() {
      if (running) return;
      running = true;
      lastTime = 0;
      if (paused) { haltLoop(); return; }
      renderer.setAnimationLoop(loop);
    },
    stop() {
      running = false;
      haltLoop();
    },

    /* 冻结：整个动画循环停摆（GPU 不再出帧、rAF 也不再排队），
       但保留 running 状态，解冻时能原样续上；
       恢复时重置 lastTime，避免冻结期间累积的巨大 dt 一次性把动画快进。 */
    setPaused(v) {
      if (paused === !!v) return;
      paused = !!v;
      if (paused) {
        haltLoop();
      } else if (running) {
        lastTime = 0;
        renderer.setAnimationLoop(loop);
      }
    },
    get paused() { return paused; }
  };

  /* 彻底停掉 rAF 队列：setAnimationLoop(null) 只是把回调摘掉，
     three.js 内部的 requestAnimationFrame 仍会一直空转。
     这里直接停掉 Animation（私有字段，但本项目 vendor 已固定版本）。 */
  function haltLoop() {
    try { renderer.setAnimationLoop(null); } catch (e) { /* ignore */ }
    try { if (renderer._animation) renderer._animation.stop(); } catch (e) { /* ignore */ }
  }

  function loop(timeMs) {
    const rawDt = lastTime ? Math.min((timeMs - lastTime) / 1000, 0.25) : 0.016;
    const dt = Math.min(rawDt || 0.016, 0.05);
    lastTime = timeMs;
    const t = timeMs * 0.001;

    if (sizeDirty && timeMs - sizeAt > 90) { sizeAt = timeMs; engine.resize(); }

    const t0 = performance.now();
    for (const fn of updaters) fn(dt, t, engine);
    pipeline.render();
    engine.frameMs = performance.now() - t0;

    // FPS 统计（0.5s 窗口）
    frames++; acc += rawDt;
    if (acc >= 0.5) { fps = Math.round(frames / acc); frames = 0; acc = 0; }

    // 自适应画质：按帧间隔迟滞升降；长时间稳定才升级，降级后退避等待
    if (rawDt < 0.12) {
      adaptT += rawDt; adaptFrames++;
    }
    if (engine.autoQuality !== false && fixedLevel < 0 && adaptT >= 0.9 && adaptFrames > 8) {
      const avg = adaptT / adaptFrames;
      adaptT = 0; adaptFrames = 0;
      // 判据基于实测显示器刷新周期：明显超出刷新周期（掉帧）就降档，30Hz 屏不会被误降
      const slow = Math.max(refreshDt * 1.45, 0.016);
      const fast = Math.max(refreshDt * 1.12, 0.008);
      if (avg > slow && level < QL.length - 1) {
        // 掉得越狠一次降越多档（例如 25fps 一次降 2 档），尽快回到流畅
        const steps = avg > refreshDt * 1.9 ? 2 : 1;
        level = Math.min(QL.length - 1, level + steps);
        applyQuality(); goodFor = 0; upWait = Math.min(24, upWait * 1.6);
      } else if (avg < fast) {
        goodFor += 0.9;
        if (goodFor >= upWait && level > maxLevel) {
          level--; applyQuality(); goodFor = 0;
        }
      } else {
        goodFor = Math.max(0, goodFor - 0.45);
      }
    }
  }

  engine.resize();
  applyQuality();
  buildChain();
  return engine;
}
