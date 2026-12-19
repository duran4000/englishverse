/* =====================================================================
 * EnglishVerse · 世界空间任务指引标记（jimao 式目标菱形）
 * 悬浮旋转菱形 + 底部光柱 + 脉冲光圈，跟随目标 NPC 头顶
 * ===================================================================== */

import * as THREE from "three/webgpu";
import * as M from "./materials.js";

export function makeTargetMarker(hex = 0xffd45a) {
  const root = new THREE.Group();
  root.visible = false;

  /* 悬浮菱形（八面体，双层） */
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    M.emissiveMat(hex, 2.6)
  );
  root.add(gem);
  const shell = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    M.emissiveMat(0xffffff, 1.1, { transparent: true, opacity: 0.35 })
  );
  root.add(shell);

  /* 光晕 */
  const glow = M.makeGlow(hex, 1.5, 0.6);
  root.add(glow);

  /* 底部光柱（从标记到 NPC 头顶的指引线） */
  const beamGeo = new THREE.CylinderGeometry(0.015, 0.045, 1, 8, 1, true);
  const beam = new THREE.Mesh(beamGeo, M.emissiveMat(hex, 1.6, {
    transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false
  }));
  beam.position.y = -0.62;
  root.add(beam);

  const state = { pop: 0, baseY: 2.35 };

  function update(dt, t) {
    gem.rotation.y += dt * 1.8;
    shell.rotation.y -= dt * 1.2;
    shell.scale.setScalar(1 + Math.sin(t * 3.1) * 0.08);
    const bob = Math.sin(t * 2.1) * 0.06;
    root.position.y = state.baseY + bob;
    glow.scale.setScalar(1.5 * (1 + Math.sin(t * 2.6) * 0.14));
    // 出现/消失的弹性缩放
    if (state.pop > 0) {
      state.pop = Math.max(0, state.pop - dt * 2.6);
      const k = 1 - state.pop;
      root.scale.setScalar(0.3 + k * 0.7);
    }
  }

  return {
    root, update,
    show(y = 2.35) { state.baseY = y; state.pop = 1; root.visible = true; },
    hide() { root.visible = false; }
  };
}
