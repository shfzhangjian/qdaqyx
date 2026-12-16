/* ==========================================================================
 * film.js — 笔记本组装指引（HyperFrames three.js 适配）
 *   纯时间函数渲染：renderAt(t) 是 t 的纯函数，hf-seek / GSAP 代理双通道驱动。
 *   场景复用 ../js/parts.js 的 18 个零件建模（lib/parts.js 为同份副本）。
 * ========================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PART_DEFS, buildPart } from '../lib/parts.js';

const DUR = 60.5;
const W = 1280, H = 720;
const DEG = Math.PI / 180;
const LIFT = 2.2;                      // 飞入距离系数（沿爆炸向量反向）
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const lerp = (a, b, k) => a + (b - a) * k;
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/* ---------------- 工序表：安装顺序 = 拆解逆序重排 ---------------- */
const FILM = [
  { ids: ['mainboard'], t0: 3.0, dur: 5.0, p: [13, 11, 7], t: [0, 0.3, -5] },
  { ids: ['ram_a', 'ram_b'], t0: 8.0, dur: 4.5, p: [3, 8, 6], t: [-5.5, 0.7, -2.4] },
  { ids: ['ssd'], t0: 12.5, dur: 3.5, p: [11, 7, 5], t: [4, 0.4, -1.6] },
  { ids: ['wlan'], t0: 16.0, dur: 3.5, p: [-3, 7, 8], t: [-11.5, 0.4, 0] },
  { ids: ['cooling'], t0: 19.5, dur: 5.0, p: [11, 13, 9], t: [0, 0.5, -6] },
  { ids: ['speakers', 'ioboard'], t0: 24.5, dur: 4.0, p: [15, 8, 12], t: [6, 0.4, 5] },
  { ids: ['battery'], t0: 28.5, dur: 4.0, p: [5, 9, 13], t: [-3.5, 0.3, 4.5] },
  { ids: ['bottom_cover'], t0: 32.5, dur: 4.0, p: [13, 4, 16], t: [0, -0.2, 0] },
  { ids: ['keyboard', 'touchpad'], t0: 36.5, dur: 4.5, p: [9, 11, 11], t: [0, 1.2, -1] },
  { ids: ['topcase'], t0: 41.0, dur: 4.0, p: [12, 11, 13], t: [0, 1.0, 1] },
  { ids: ['edp_cable', 'hinge'], t0: 45.0, dur: 4.0, p: [7, 7, 0], t: [0, 1.1, -10.6] },
  { ids: ['display_panel', 'lid_shell', 'camera'], t0: 49.0, dur: 5.5, p: [11, 13, 2], t: [0, 9, -10.5] }
];
const CAM_K = [
  { p: [34, 29, 46], t: [0, 1.5, -1] },          // 片头：空工作台全景
  { p: [18, 15, 10], t: [0, 0.3, -5] },          // 01 主板
  { p: [6, 11, 9], t: [-5.5, 0.7, -2.4] },       // 02 内存
  { p: [14, 10, 8], t: [4, 0.4, -1.6] },         // 03 SSD
  { p: [-6, 10, 11], t: [-11.5, 0.4, 0] },       // 04 无线网卡
  { p: [15, 17, 12], t: [0, 0.5, -6] },          // 05 散热
  { p: [19, 11, 15], t: [6, 0.4, 5] },           // 06 扬声器+IO
  { p: [8, 12, 16], t: [-3.5, 0.3, 4.5] },       // 07 电池
  { p: [14, 6, 18], t: [0, -0.2, 0] },           // 08 底盖：正面滑入机位
  { p: [12, 14, 14], t: [0, 1.2, -1] },          // 09 键盘+触控板
  { p: [16, 14, 17], t: [0, 1.0, 1] },           // 10 掌托
  { p: [9, 9, 2], t: [0, 1.1, -10.6] },          // 11 屏线+转轴
  { p: [32, 28, 14], t: [0, 7, -10] },           // 12 显示模组+上盖
  { p: [40, 32, 52], t: [0, 3, -2] }             // 片尾：拉远抬升
];
const OUTRO_T0 = 54.5;

/* ---------------- 场景 ---------------- */
let renderer, scene, camera, root, lidPivot;
const parts = new Map();
let ready = false, lastT = -1, pendT = 0;

function gridTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const x = cv.getContext('2d');
  x.fillStyle = '#0a0d12'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(255,255,255,.05)'; x.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, 256); x.stroke();
    x.beginPath(); x.moveTo(0, i * 64); x.lineTo(256, i * 64); x.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 9);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildScrew(rec, pos, normal, index) {
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa2ac, roughness: 0.34, metalness: 0.92, envMapIntensity: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.5, metalness: 0.6 });
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.31, 0.17, 14), steel);
  head.position.y = 0.085; head.castShadow = true;
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.1), dark);
  slot.position.y = 0.175;
  const slot2 = slot.clone(); slot2.rotation.y = Math.PI / 2;
  g.add(head, slot, slot2);
  const n = V3(normal).normalize();
  const baseQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  g.position.set(pos[0], pos[1], pos[2]);
  g.quaternion.copy(baseQ);
  g.visible = false;
  rec.group.add(g);
  return { g, baseQ, n, hole: V3(pos), index };
}

function buildScene() {
  const canvas = document.getElementById('film-canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setSize(W, H, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x080b11, 95, 280);
  camera = new THREE.PerspectiveCamera(34, W / H, 0.5, 600);
  camera.position.set(34, 29, 46);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.02).texture;

  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x1a1d22, 0.55));
  const key = new THREE.DirectionalLight(0xfff2df, 2.2);
  key.position.set(26, 44, 22);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 6; key.shadow.camera.far = 160;
  Object.assign(key.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x6fd8ff, 1.15);
  rim.position.set(-30, 16, -28);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffb056, 0.5);
  fill.position.set(6, -20, 18);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(74, 64),
    new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.62, metalness: 0.28, map: gridTexture(), transparent: true, opacity: 0.92 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.68;
  ground.receiveShadow = true;
  scene.add(ground);

  root = new THREE.Group();
  scene.add(root);
  lidPivot = new THREE.Group();
  lidPivot.position.set(0, 1.05, -11.15);
  lidPivot.rotation.x = (90 - 105) * DEG;      // 屏幕常开 105°
  root.add(lidPivot);

  for (const def of PART_DEFS) {
    const built = buildPart(def);
    (def.parent === 'lid' ? lidPivot : root).add(built.group);
    const rec = {
      def, group: built.group,
      base: built.group.position.clone(),
      explodeV: V3(def.explode || [0, 12, 0]),
      screws: []
    };
    rec.screws = (def.screws || []).map((pos, i) => buildScrew(rec, pos, def.screwN || [0, -1, 0], i));
    rec.group.visible = false;
    parts.set(def.id, rec);
  }
}

/* 个别部件的飞入方向覆盖：底盖若按拆解爆炸向量从正下方飞入，会被工作台圆盘
   完全遮挡（步骤长时间空镜）；改为从机身前方略高處滑入，视觉上仍是"扣回底面"。 */
const FLY_OVERRIDE = { bottom_cover: [0, 3, 28] };

/* ---------------- 相机：分段关键帧 + 确定性漂移 ---------------- */
const _p = new THREE.Vector3(), _t = new THREE.Vector3();
function drift(t, out) {
  out.set(Math.sin(t * 0.5) * 0.35, Math.sin(t * 0.37 + 2) * 0.22, Math.cos(t * 0.43) * 0.35);
  return out;
}
function camAt(t) {
  const d = drift(t, new THREE.Vector3());
  if (t < FILM[0].t0) {
    const u = clamp(t / FILM[0].t0, 0, 1);
    _p.copy(V3(CAM_K[0].p)).addScaledVector(d, 0.6);
    _t.copy(V3(CAM_K[0].t));
    // 片头轻微推近
    _p.lerp(V3(CAM_K[0].p).multiplyScalar(0.94), ease(u) * 0.5);
  } else if (t < OUTRO_T0) {
    let i = 1;
    for (let k = 0; k < FILM.length; k++) if (t >= FILM[k].t0) i = k + 1;
    const s = FILM[i - 1];
    const m = ease(clamp((t - s.t0) / (s.dur * 0.42), 0, 1));
    _p.lerpVectors(V3(CAM_K[i - 1].p), V3(CAM_K[i].p), m).add(d);
    _t.lerpVectors(V3(CAM_K[i - 1].t), V3(CAM_K[i].t), m);
  } else {
    const u = clamp((t - OUTRO_T0) / (DUR - OUTRO_T0), 0, 1);
    const m = ease(clamp(u / 0.72, 0, 1));
    _p.lerpVectors(V3(CAM_K[12].p), V3(CAM_K[13].p), m).add(d.clone().multiplyScalar(1.4));
    _t.lerpVectors(V3(CAM_K[12].t), V3(CAM_K[13].t), m);
    root.rotation.y = -0.3 * easeOut(clamp(u / 0.9, 0, 1));
  }
  camera.position.copy(_p);
  camera.lookAt(_t);
}

/* ---------------- 零件与螺丝：t 的纯函数 ---------------- */
const _pos = new THREE.Vector3();
function updateParts(t) {
  for (let i = 0; i < FILM.length; i++) {
    const s = FILM[i];
    s.ids.forEach((id, idx) => {
      const rec = parts.get(id);
      if (!rec) return;
      const on = t >= s.t0;
      rec.group.visible = on;
      if (!on) return;
      const t0i = s.t0 + idx * 0.18;
      const p = ease(clamp((t - t0i) / (s.dur * 0.62), 0, 1));
      const fly = FLY_OVERRIDE[id] ? V3(FLY_OVERRIDE[id]) : rec.explodeV;
      _pos.copy(rec.base).addScaledVector(fly, (1 - p) * LIFT);
      rec.group.position.copy(_pos);
      rec.screws.forEach((sc) => {
        const s0 = s.t0 + s.dur * 0.62 + sc.index * 0.1;
        const q = ease(clamp((t - s0) / 0.5, 0, 1));
        sc.g.visible = t >= s0;
        if (!sc.g.visible) return;
        sc.g.position.copy(sc.hole).addScaledVector(sc.n, (1 - q) * 1.3);
        sc.g.quaternion.copy(sc.baseQ).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (1 - q) * -4 * Math.PI));
        sc.g.scale.setScalar(0.55 + 0.45 * q);
      });
    });
  }
  if (t < OUTRO_T0) root.rotation.y = 0;
}

function renderAt(t) {
  if (!ready) { pendT = t; return; }
  if (Math.abs(t - lastT) < 1e-5) return;
  lastT = t;
  updateParts(t);
  camAt(t);
  renderer.render(scene, camera);
}

/* ---------------- 时间轴（字幕 / 进度 / 淡出）+ 渲染同步 ---------------- */
function buildTimeline() {
  const tl = gsap.timeline({ paused: true });
  const card = (i) => `#film-cap-${i}`;
  tl.fromTo('#film-intro', { opacity: 0, y: 34 }, { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out' }, 0.15);
  tl.to('#film-intro', { opacity: 0, y: -18, duration: 0.5, ease: 'power2.in' }, 2.45);
  FILM.forEach((s, i) => {
    const n = i + 1;
    tl.fromTo(card(n), { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.55, ease: 'power3.out' }, s.t0 + 0.12);
    tl.to(card(n), { opacity: 0, y: -14, duration: 0.42, ease: 'power2.in' }, s.t0 + s.dur - 0.5);
  });
  tl.fromTo('#film-outro', { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 55.0);
  tl.fromTo('#film-wm', { opacity: 0 }, { opacity: 1, duration: 0.6 }, 3.0);
  tl.fromTo('#film-prog-bar', { scaleX: 0 }, { scaleX: 1, duration: DUR, ease: 'none' }, 0);
  tl.fromTo('#film-fade', { opacity: 0 }, { opacity: 1, duration: 1.0, ease: 'power2.in' }, 59.4);
  // three.js 画面同步：GSAP 被 seek 时 onUpdate 携带正确时间
  const clock = { t: 0 };
  tl.to(clock, { t: DUR, duration: DUR, ease: 'none', onUpdate: () => renderAt(clock.t) }, 0);
  window.__timelines = window.__timelines || {};
  window.__timelines['main'] = tl;
}

/* ---------------- 启动 ---------------- */
window.__hf = window.__hf || {};
window.__hf.buildReady = window.__hf.buildReady || {};
window.__hf.buildReady['film-laptop'] = (async () => {
  buildScene();
  buildTimeline();
  window.addEventListener('hf-seek', (e) => renderAt(e.detail.time));
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  ready = true;
  renderAt(pendT || 0);
})();
