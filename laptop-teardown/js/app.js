/* ==========================================================================
 * app.js — 交互式笔记本拆解（three.js：优先仓库内置副本 vendor/three，CDN 仅兜底）
 *   场景装配 · 爆炸视图 · 点选与标注 · 引导拆解（拧螺丝 / 取件 / 翻面工位）
 * ========================================================================== */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { PART_DEFS, STEPS, CATS, TOTALS, buildPart, box as gbox, cyl as gcyl, tor as gtor, C as PAL } from './parts.js';

const $ = (s) => document.querySelector(s);
const stage = $('#stage');
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DEG = THREE.MathUtils.degToRad;
const ACCENT = 0xf0a63a;
const EXPLODE_SCALE = 0.72;   // 爆炸位移系数：既有层次感又不至于画面过大

/* ============================== 微补间引擎 ============================== */
const tweens = [];
const easeOut = (k) => 1 - Math.pow(1 - k, 3);
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
function tween(o) {
  const t = { t: 0, dur: o.dur ?? 620, delay: o.delay ?? 0, ease: o.ease ?? easeInOut, onUpdate: o.onUpdate, onDone: o.onDone, tag: o.tag };
  if (o.tag) for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].tag === o.tag) tweens.splice(i, 1);
  tweens.push(t);
  return t;
}
function stepTweens(dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const t = tweens[i];
    if (t.delay > 0) { t.delay -= dt; continue; }
    t.t += dt / t.dur;
    const k = Math.min(1, t.t);
    if (t.onUpdate) t.onUpdate(t.ease(k), k);
    if (k >= 1) { tweens.splice(i, 1); if (t.onDone) t.onDone(); }
  }
}

/* ============================== 渲染器 / 场景 ============================== */
let renderer, scene, camera, controls, labelRenderer, pmrem;
const parts = new Map();
const pickables = [];
const fans = [];
let root, lidPivot, ground, groundMat, selHelper, clipPlane;
const clipNormal = new THREE.Vector3(0, 0, -1);
const TOTAL_SCREWS = TOTALS.screws;

const state = {
  mode: 'free', explode: 0, step: 0, selected: null, hovered: null,
  labels: true, xray: false, spin: false, clip: false, clipPos: 11,
  lid: 105, pose: 'B', poseK: 0, isolate: null, auto: true
};

function initThree() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;
  stage.appendChild(renderer.domElement);

  labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(stage.clientWidth, stage.clientHeight);
  $('#labels').appendChild(labelRenderer.domElement);

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x080b11, 95, 280);

  camera = new THREE.PerspectiveCamera(34, stage.clientWidth / Math.max(1, stage.clientHeight), 0.5, 600);
  camera.position.set(34, 29, 46);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.target.set(0, 1.5, -1);
  controls.minDistance = 14;
  controls.maxDistance = 190;
  controls.minPolarAngle = 0.04;
  controls.maxPolarAngle = Math.PI * 0.965;
  controls.autoRotateSpeed = 0.8;
  if ('zoomToCursor' in controls) controls.zoomToCursor = true;

  // 环境光照（PBR 反射）
  pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.02).texture;

  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x1a1d22, 0.55));
  const key = new THREE.DirectionalLight(0xfff2df, 2.2);
  key.position.set(26, 44, 22);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 6; key.shadow.camera.far = 160;
  const s = 42;
  Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x6fd8ff, 1.15);
  rim.position.set(-30, 16, -28);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffb056, 0.55);
  fill.position.set(6, -20, 18);
  scene.add(fill);

  // 工作台（网格贴图 + 接收阴影）
  groundMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.62, metalness: 0.28, map: gridTexture(), transparent: true, opacity: 0.92 });
  ground = new THREE.Mesh(new THREE.CircleGeometry(74, 64), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.68;
  ground.receiveShadow = true;
  scene.add(ground);

  selHelper = new THREE.BoxHelper(new THREE.Object3D(), ACCENT);
  selHelper.visible = false;
  selHelper.material.depthTest = false;
  selHelper.material.transparent = true;
  selHelper.material.opacity = 0.85;
  scene.add(selHelper);

  clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -11);   // 保留 z <= 剖切位置：从正面切掉近侧才看得见内部

  window.addEventListener('resize', onResize);
  if (window.ResizeObserver) new ResizeObserver(onResize).observe(stage);
}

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

/* ============================== 装配模型 ============================== */
function buildLaptop() {
  root = new THREE.Group();
  scene.add(root);
  lidPivot = new THREE.Group();
  lidPivot.position.set(0, 1.05, -11.15);
  root.add(lidPivot);

  for (const def of PART_DEFS) {
    const built = buildPart(def);
    const parent = def.parent === 'lid' ? lidPivot : root;
    parent.add(built.group);

    const rec = {
      def, group: built.group, mats: built.mats,
      base: built.group.position.clone(),
      explodeV: V(def.explode || [0, 12, 0]),
      meshes: [], screws: [], label: null,
      vis: true, removed: false, fly: 0, center: new THREE.Vector3(), size: new THREE.Vector3()
    };
    built.group.traverse((o) => { if (o.isMesh) { o.userData.part = rec; rec.meshes.push(o); pickables.push(o); } });
    parts.set(def.id, rec);
    if (built.named.fanL) fans.push(built.named.fanL);
    if (built.named.fanR) fans.push(built.named.fanR);
  }

  scene.updateMatrixWorld(true);

  // 包围盒 / 标注锚点 / 螺丝
  parts.forEach((p) => {
    const bb = new THREE.Box3().setFromObject(p.group);
    const ctr = bb.getCenter(new THREE.Vector3());
    const size = bb.getSize(new THREE.Vector3());
    p.center.copy(ctr);
    p.centerLocal = p.group.worldToLocal(ctr.clone());
    p.size = size;
    const div = document.createElement('div');
    div.className = 'lbl';
    div.innerHTML = `<i style="background:${(CATS[p.def.cat] || {}).color || '#888'}"></i>${p.def.name}`;
    const lab = new CSS2DObject(div);
    lab.position.set(p.centerLocal.x, p.centerLocal.y + Math.max(1.4, size.y * 0.5) * 0.75, p.centerLocal.z);
    lab.center.set(0.5, 1);
    p.group.add(lab);
    p.label = lab;
    p.screws = (p.def.screws || []).map((pos, i) => makeScrew(p, pos, p.def.screwN || [0, -1, 0], i));
  });
}

/* ------------------------------ 螺丝 ------------------------------ */
let screwMats = null;
function makeScrew(part, pos, normal, index) {
  if (!screwMats) {
    const mk = (color, rough, metal) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: 1 });
      return m;
    };
    screwMats = {
      head: mk(0x9aa2ac, 0.34, 0.92),
      slot: mk(0x1a1d22, 0.5, 0.6),
      washer: mk(0x4a5058, 0.6, 0.5),
      ring: new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, toneMapped: false })
    };
  }
  const n = V(normal).normalize();
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  part.group.add(g);

  const head = new THREE.Mesh(gcyl(0.34, 0.31, 0.17, 14), screwMats.head);
  head.position.y = 0.085; head.castShadow = true;
  const slot = new THREE.Mesh(gbox(0.5, 0.06, 0.1), screwMats.slot);
  slot.position.y = 0.175;
  const slot2 = slot.clone(); slot2.rotation.y = Math.PI / 2;
  const washer = new THREE.Mesh(gtor(0.4, 0.055, 8, 18), screwMats.washer);
  washer.rotation.x = Math.PI / 2; washer.position.y = 0.005;
  g.add(head, slot, slot2, washer);

  const ring = new THREE.Mesh(gtor(0.62, 0.05, 8, 26), screwMats.ring.clone());
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.2; ring.visible = false;
  g.add(ring);

  const rec = { part, group: g, body: [head, slot, slot2], ring, index, removed: false, out: 0, pos: pos.slice(), n, hole: V(pos) };
  [head, slot, slot2].forEach((m) => (m.userData.screw = rec));
  pickables.push(head, slot, slot2);
  return rec;
}
function markRing(s, out) {
  s.ring.material.color.setHex(out ? 0x7d8590 : ACCENT);
  s.ring.material.opacity = out ? 0.5 : 0.9;
  s.ring.scale.setScalar(1);
}

function unscrew(rec) {
  if (rec.removed) return;
  rec.removed = true; rec.out = 1;
  rec.body.forEach((m) => (m.visible = false));
  tween({
    dur: 640, tag: 'scr' + rec.part.def.id + rec.index, ease: easeOut,
    onUpdate: (k) => {
      rec.group.position.copy(rec.hole).addScaledVector(rec.n, k * 1.6);
      rec.group.rotateOnAxis(new THREE.Vector3(0, 1, 0), -k * Math.PI * 5);
      rec.group.scale.setScalar(1 - k * 0.18);
    },
    onDone: () => {
      const from = rec.group.position.clone();
      markRing(rec, true);
      tween({ dur: 300, tag: 'scrh' + rec.part.def.id + rec.index, ease: easeOut, onUpdate: (k) => rec.group.position.lerpVectors(from, rec.hole, k) });
    }
  });
  toast(`螺丝 <b>#${rec.index + 1}</b> 已卸下`, `${rec.part.def.name} · 剩余 ${screwsLeft(rec.part)} 颗`);
  refreshGuide();
}
function rescrew(rec) {
  rec.removed = false; rec.out = 0;
  rec.body.forEach((m) => (m.visible = true));
  rec.group.position.copy(rec.hole);
  rec.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rec.n);
  rec.group.scale.setScalar(1);
  markRing(rec, false);
}
function unscrewQuiet(s) {
  if (s.removed) return;
  s.removed = true; s.out = 1;
  s.group.position.copy(s.hole);
  s.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), s.n);
  s.group.scale.setScalar(1);
  s.body.forEach((m) => (m.visible = false));
  markRing(s, true);
}
const screwsLeft = (p) => p.screws.reduce((n, s) => n + (s.removed ? 0 : 1), 0);

/* ------------------------------ 拆除 / 复位 ------------------------------ */
function setRemoved(p, on, instant) {
  p.removed = on;
  if (on) p.screws.forEach(unscrewQuiet);
  else p.screws.forEach(rescrew);
  if (instant) { p.fly = on ? 1 : 0; }
  else {
    const from = p.fly, to = on ? 1 : 0;
    tween({
      dur: 760, tag: 'fly' + p.def.id, ease: on ? easeOut : easeInOut,
      onUpdate: (k) => { p.fly = from + (to - from) * k; applyPositions(); },
      onDone: () => { refreshLabels(); }
    });
  }
  applyPositions(); refreshMaterials();
}

function applyPositions() {
  parts.forEach((p) => p.group.position.copy(p.base).addScaledVector(p.explodeV, (state.explode + p.fly * 1.15) * EXPLODE_SCALE));
  if (selHelper.visible && state.selected) {
    const p = parts.get(state.selected);
    if (p) selHelper.setFromObject(p.group);
  }
}
function setLid(deg, sync = true) {
  state.lid = clamp(deg, 4, 140);
  lidPivot.rotation.x = DEG(90 - state.lid);
  if (sync) {
    const r = $('#lidRange');
    r.value = Math.round(state.lid);
    $('#lidVal').textContent = Math.round(state.lid) + '°';
    fillRange(r);
  }
}
function applyPose() {
  const k = state.poseK;
  root.rotation.x = Math.PI * k;                       // 绕 X 轴翻面，左右不变
  root.position.y = 0.95 * k + 5.5 * Math.sin(Math.PI * k);   // 翻转途中抬离台面
  groundMat.opacity = 0.92 * (1 - Math.sin(Math.PI * k) * 0.85) * (1 - state.explode * 0.9);
}
function setPose(pose, instant) {
  if (state.pose === pose && !instant) return;
  state.pose = pose;
  const from = state.poseK, to = pose === 'A' ? 1 : 0;
  const lidFrom = state.lid, lidTo = pose === 'A' ? 7 : 105;
  $('#hudHint').textContent = pose === 'A' ? '工位：底部朝上（翻面到维修垫）' : '工位：正面朝上';
  if (instant) { state.poseK = to; setLid(lidTo); applyPose(); return; }
  tween({
    dur: 1150, tag: 'pose', ease: easeInOut,
    onUpdate: (k) => { state.poseK = from + (to - from) * k; setLid(lidFrom + (lidTo - lidFrom) * k); applyPose(); },
    onDone: () => { state.poseK = to; setLid(lidTo); applyPose(); }
  });
}

/* ============================== 材质状态（高亮 / 透视 / 淡化） ============================== */
function targetsOf(i) { return new Set((STEPS[clamp(i, 0, STEPS.length - 1)] || {}).parts || []); }
function refreshMaterials() {
  const targets = state.mode === 'guide' ? targetsOf(state.step) : null;
  parts.forEach((p) => {
    const isTarget = !!targets && targets.has(p.def.id) && !p.removed;
    let op = state.xray ? 0.3 : 1;
    if (state.isolate && state.isolate !== p.def.id) op = Math.min(op, 0.05);
    if (targets && !isTarget) op = Math.min(op, 0.07);
    if (p.removed) op = Math.min(op, 0.1);
    const glow = p.def.id === state.selected ? 0.5 : p.def.id === state.hovered ? 0.26 : 0;
    const glowColor = new THREE.Color(ACCENT);
    for (const m of p.mats) {
      const h = m.userData.home;
      m.opacity = op * h.opacity;
      m.transparent = op < 0.995 || h.transparent;
      m.depthWrite = op > 0.85;
      if (m.emissive && h.emissive) { m.emissive.copy(h.emissive); if (glow) m.emissive.lerp(glowColor, glow); }
    }
    p.group.visible = p.vis;
    const inGuide = state.mode === 'guide';
    const showRings = !p.removed && (inGuide ? isTarget : p.def.id === state.selected || p.def.id === state.hovered);
    p.screws.forEach((s) => {
      s.body.forEach((m) => (m.visible = !s.removed));
      s.ring.visible = !p.removed && (s.removed || showRings);
    });
  });
  refreshLabels();
  if (state.selected && parts.get(state.selected)) {
    const sp = parts.get(state.selected);
    selHelper.object = sp.group;
    selHelper.visible = sp.vis && !sp.removed;
    if (selHelper.visible) selHelper.setFromObject(sp.group);
  } else selHelper.visible = false;
}
function refreshLabels() {
  // 装配状态下 18 个标注会叠成一团：爆炸超过 12%、或零件被选中/悬停时才显示
  const spread = state.explode > 0.12;
  parts.forEach((p) => {
    if (!p.label) return;
    const hot = p.def.id === state.selected || p.def.id === state.hovered;
    p.label.visible = state.labels && p.vis && !p.removed && (spread || hot);
    p.label.element.classList.toggle('sel', hot);
  });
}
function refreshClip() {
  const mats = [];
  parts.forEach((p) => p.mats.forEach((m) => mats.push(m)));
  Object.values(screwMats || {}).forEach((m) => mats.push(m));
  mats.forEach((m) => { m.clippingPlanes = state.clip ? [clipPlane] : null; m.needsUpdate = true; });
}
function refreshExplodeUI() {
  const r = $('#explodeRange');
  r.value = Math.round(state.explode * 100);
  $('#explodeVal').textContent = Math.round(state.explode * 100) + '%';
  fillRange(r);
  groundMat.opacity = 0.92 * (1 - Math.sin(Math.PI * state.poseK) * 0.85) * (1 - state.explode * 0.9);
  refreshLabels();
}
function fillRange(el) {
  if (!el) return;
  const min = +el.min, max = +el.max;
  el.style.setProperty('--fill', (((+el.value - min) / (max - min)) * 100).toFixed(1) + '%');
}

/* ============================== 相机 ============================== */
function flyTo(pos, target, dur = 760) {
  const p0 = camera.position.clone(), t0 = controls.target.clone();
  tween({
    dur, tag: 'cam', ease: easeInOut,
    onUpdate: (k) => { camera.position.lerpVectors(p0, pos, k); controls.target.lerpVectors(t0, target, k); }
  });
}
const DIRS = {
  iso: V([0.62, 0.55, 0.82]).normalize(),
  top: V([0.02, 1, 0.12]).normalize(),
  front: V([0.05, 0.34, 1]).normalize(),
  rear: V([0.05, 0.34, -1]).normalize(),
  left: V([-1, 0.3, 0.1]).normalize(),
  bottom: V([0.02, -1, -0.12]).normalize(),
  A: V([0.42, 0.9, -0.34]).normalize(),   // 翻面工位常用视角
  B: V([0.34, 0.9, 0.72]).normalize()     // 正面工位常用视角
};
function fitBox(bb, dir, pad, dur) {
  const c = bb.getCenter(new THREE.Vector3());
  const r = Math.max(bb.getSize(new THREE.Vector3()).length() * 0.5, 3.2);
  const dist = r / Math.tan(DEG(camera.fov * 0.5)) * pad;
  flyTo(c.clone().add(dir.clone().multiplyScalar(dist)), c, dur);
}
function frameAll(dir, dur = 760) {
  scene.updateMatrixWorld(true);
  fitBox(new THREE.Box3().setFromObject(root), dir, 1.12, dur);
}
/** 保持当前视角，自动缩放到能装下整机（爆炸 / 复装之后用） */
function fitToModel(dur = 820) {
  const dir = camera.position.clone().sub(controls.target);
  if (dir.lengthSq() < 1e-6) dir.copy(DIRS.iso);
  frameAll(dir.normalize(), dur);
}
function focusPart(p) {
  scene.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(p.group);
  if (!isFinite(bb.min.x)) return;
  const dir = state.mode === 'guide' && state.pose === 'A' ? DIRS.A : DIRS.B;
  fitBox(bb, dir, 1.5, 700);
}
function viewPreset(name) {
  const map = { iso: DIRS.iso, top: DIRS.top, front: DIRS.front, bottom: DIRS.bottom, rear: DIRS.rear, left: DIRS.left };
  frameAll((map[name] || DIRS.iso).clone());
  document.querySelectorAll('#viewSeg button[data-act="view"]').forEach((b) => b.classList.toggle('on', b.dataset.arg === name));
}

/* ============================== 拾取交互 ============================== */
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let down = { x: 0, y: 0, t: 0, moved: false };

function pointerAt(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(pickables, false);
  for (const h of hits) {
    const sc = h.object.userData.screw;
    if (sc) {
      if (!sc.removed && sc.part.vis && !sc.part.removed && sc.ring.visible) return { type: 'screw', screw: sc };
      continue;
    }
    const p = h.object.userData.part;
    if (!p || !p.vis || p.removed) continue;
    if (state.mode === 'guide' && !targetsOf(state.step).has(p.def.id)) continue;
    return { type: 'part', part: p };
  }
  return null;
}
function onMove(ev) {
  const tip = $('#tip');
  const hit = ev.pointerType === 'touch' ? null : pointerAt(ev);
  const id = hit ? (hit.type === 'screw' ? hit.screw.part.def.id : hit.part.def.id) : null;
  if (id !== state.hovered) { state.hovered = id; refreshMaterials(); }
  stage.classList.toggle('pick', !!hit);
  if (hit) {
    tip.classList.remove('hidden');
    tip.style.left = ev.clientX + 'px';
    tip.style.top = ev.clientY + 'px';
    if (hit.type === 'screw') {
      tip.innerHTML = `<span class="screw">◇ 拧下螺丝 #${hit.screw.index + 1}</span><small>${hit.screw.part.def.name} · 剩 ${screwsLeft(hit.screw.part)} 颗</small>`;
    } else {
      const p = hit.part, left = screwsLeft(p);
      tip.innerHTML = `${p.def.name}<small>${state.mode === 'guide' ? (left ? `需先卸 ${left} 颗螺丝` : '点击取下零件') : '点击查看规格'}</small>`;
    }
  } else tip.classList.add('hidden');
}
function onClick(ev) {
  const hit = pointerAt(ev);
  if (!hit) { select(null); return; }
  if (hit.type === 'screw') { unscrew(hit.screw); checkStepDone(); return; }
  const p = hit.part;
  select(p.def.id);
  if (state.mode === 'guide') {
    const left = screwsLeft(p);
    if (left > 0) { toast('还有 <b>' + left + '</b> 颗螺丝未卸', '点击视口中闪烁的孔位逐个拧下'); return; }
    setRemoved(p, true);
    refreshGuide();
    toast(`<b>${p.def.name}</b> 已取下`, '自动进入下一步…');
    checkStepDone();
  }
}
function select(id) {
  state.selected = id;
  refreshMaterials();
  renderInfo();
  document.querySelectorAll('.pitem').forEach((n) => n.classList.toggle('sel', n.dataset.id === id));
}

/* ============================== 引导拆解 ============================== */
function goStep(i, opts = {}) {
  state.step = clamp(i, 0, STEPS.length - 1);
  const st = STEPS[state.step];
  syncToStep(state.step);
  let poseWait = 0;
  if (st.pose && opts.pose !== false) {
    if (state.pose !== st.pose) poseWait = 1250;          // 翻面动画结束前取景会拍到空处
    setPose(st.pose, !!opts.instant);
  }
  refreshGuide();
  let focus = null;
  targetsOf(state.step).forEach((id) => { const p = parts.get(id); if (p && !focus) focus = p; });
  if (opts.focus !== false) {
    setTimeout(() => { if (focus) focusPart(focus); else frameAll(DIRS.iso.clone()); }, opts.instant ? 30 : poseWait + 620);
  }
  toast(`<b>${String(state.step + 1).padStart(2, '0')} ${st.t}</b>`, st.body);
}
function syncToStep(i) {
  parts.forEach((p) => {
    const before = i > p.def.step;
    p.removed = before; p.fly = before ? 1 : 0;
    if (before) p.screws.forEach(unscrewQuiet); else p.screws.forEach(rescrew);
  });
  applyPositions();
}
function stepComplete(i) {
  const targets = targetsOf(i);
  if (!targets.size) return true;
  let done = true;
  targets.forEach((id) => { const p = parts.get(id); if (p && (!p.removed || screwsLeft(p) > 0)) done = false; });
  return done;
}
function checkStepDone() {
  if (state.mode !== 'guide' || !state.auto) return;
  if (!stepComplete(state.step) || state.step >= STEPS.length - 1) return;
  tween({ dur: 1, delay: 1050, tag: 'auto', onUpdate: () => {}, onDone: () => { if (state.mode === 'guide') goStep(state.step + 1); } });
}
function forceCompleteStep() {
  targetsOf(state.step).forEach((id) => { const p = parts.get(id); if (p && !p.removed) setRemoved(p, true); });
}
function stepNav(delta) {
  if (state.mode !== 'guide') { setMode('guide'); return; }
  if (delta > 0 && !stepComplete(state.step)) forceCompleteStep();
  goStep(state.step + delta);
}
function completeAll() {
  parts.forEach((p) => setRemoved(p, true, true));
  goStep(STEPS.length - 1, { focus: false });
}
function rebuildAll() {
  parts.forEach((p) => setRemoved(p, false, true));
  goStep(0, { focus: false });
}

/* ============================== UI 渲染 ============================== */
function renderList() {
  const q = ($('#search').value || '').trim().toLowerCase();
  const byCat = new Map();
  PART_DEFS.forEach((def) => {
    if (q && !(def.name + ' ' + def.en + ' ' + def.tool + ' ' + (def.mat || '')).toLowerCase().includes(q)) return;
    if (!byCat.has(def.cat)) byCat.set(def.cat, []);
    byCat.get(def.cat).push(def);
  });
  let html = '', n = 0;
  byCat.forEach((list, cid) => {
    html += `<div class="plabel">${(CATS[cid] || {}).name || cid}</div>`;
    list.forEach((def) => {
      const p = parts.get(def.id);
      n++;
      html += `<div class="pitem${state.selected === def.id ? ' sel' : ''}${p && p.removed ? ' done' : ''}${p && !p.vis ? ' off' : ''}" data-act="select" data-arg="${def.id}" data-id="${def.id}">
        <span class="sw" style="background:${(CATS[cid] || {}).color}"></span>
        <span class="nm">${def.name}<small>${def.en}</small></span>
        ${def.screws && def.screws.length ? `<span class="sc">${def.screws.length}✕</span>` : ''}
        <button class="eye" data-act="vis" data-arg="${def.id}" title="显示 / 隐藏">${p && p.vis ? '👁' : '—'}</button>
      </div>`;
    });
  });
  $('#partList').innerHTML = html || '<div class="empty">没有匹配的零件</div>';
  $('#listCount').textContent = `${n} / ${PART_DEFS.length} 个零件 · ${TOTAL_SCREWS} 颗螺丝`;
}

function renderInfo() {
  const host = $('#info');
  if (state.mode === 'guide' && renderStepCard(host)) return;
  const p = state.selected ? parts.get(state.selected) : null;
  if (!p) {
    host.innerHTML = `<div class="empty"><span>◇</span>点击机身任意零件，或从左侧清单选择<br>查看规格、螺丝清单与拆装提示</div>
      <div class="sec">机型概览 MODEL X14</div>
      <dl class="kv">
        <dt>屏幕</dt><dd>14″ 2.8K OLED · 120Hz</dd>
        <dt>部件数</dt><dd class="mono">${TOTALS.parts}</dd>
        <dt>螺丝</dt><dd class="mono">${TOTALS.screws} 颗 · 5 种规格</dd>
        <dt>工序</dt><dd class="mono">${STEPS.length} 步 · 约 ${TOTALS.minutes} 分钟</dd>
        <dt>工具</dt><dd>PH0 / PH1 十字 · 撬片 · 起线棒</dd>
      </dl>
      <div class="iact"><button data-act="anim" data-arg="explode">看一次爆炸动画</button><button data-act="mode" data-arg="guide">进入引导拆解</button></div>`;
    return;
  }
  const d = p.def, cat = CATS[d.cat] || {};
  const riskCls = d.risk === '高' ? 'warn' : d.risk === '中' ? 'amber' : 'ok';
  const left = screwsLeft(p);
  const cells = (d.screws || []).map((s, i) => {
    const out = p.screws[i] && p.screws[i].removed;
    return `<div class="sccell${out ? ' out' : ''}"><b>${out ? '✓' : '◇'}</b>${String(i + 1).padStart(2, '0')}</div>`;
  }).join('');
  host.innerHTML = `<div class="card">
    <div class="ic-hd"><span class="sw" style="background:${cat.color}"></span>
      <div><h4>${d.name}</h4><small>${d.en} · ${cat.name}</small></div></div>
    <div class="badges">
      <span class="badge cyan">STEP ${String(d.step + 1).padStart(2, '0')}</span>
      <span class="badge ${riskCls}">风险 ${d.risk}</span>
      <span class="badge">${d.time} min</span>
      <span class="badge">${d.weight} g</span>
      ${p.removed ? '<span class="badge ok">已拆下</span>' : ''}
    </div>
    ${p.removed ? '<div class="done-flag">✓ 该零件已从整机分离，可在清单或下方按钮装回</div>' : ''}
    <div class="note${d.risk === '高' ? ' warnc' : ''}">${d.note}</div>
    <dl class="kv">
      <dt>材质/规格</dt><dd>${d.mat}</dd>
      <dt>工具</dt><dd>${d.tool}</dd>
      <dt>紧固件</dt><dd class="mono">${d.screwLabel}</dd>
      <dt>爆炸方向</dt><dd class="mono">[${d.explode.map((v) => v.toFixed(0)).join(', ')}]</dd>
    </dl>
    ${cells ? `<div class="sec">螺丝清单 ${d.screws.length - left} / ${d.screws.length} 已卸</div><div class="scwrap">${cells}</div>` : ''}
    <div class="sec">操作要点</div>
    <ol class="tips">${d.tips.map((t) => `<li>${t}</li>`).join('')}</ol>
    <div class="iact">
      <button data-act="focus" data-arg="${d.id}">聚焦</button>
      <button data-act="iso" data-arg="${d.id}">${state.isolate === d.id ? '取消隔离' : '隔离'}</button>
      <button data-act="vis" data-arg="${d.id}">${p.vis ? '隐藏' : '显示'}</button>
    </div>
    ${p.removed ? `<div class="iact"><button data-act="undo" data-arg="${d.id}">装回该零件</button></div>` : ''}
  </div>`;
}

function renderStepCard(host) {
  const st = STEPS[state.step];
  if (!st) return false;
  const targets = [...targetsOf(state.step)];
  const allLeft = targets.reduce((n, id) => n + (parts.get(id) ? screwsLeft(parts.get(id)) : 0), 0);
  const allOut = targets.every((id) => { const p = parts.get(id); return !p || p.removed; });
  host.innerHTML = `<div class="card">
    <div class="ic-hd"><div><h4>${String(state.step + 1).padStart(2, '0')} ${st.t}</h4><small>${st.d}</small></div></div>
    <div class="badges">
      <span class="badge ${allOut ? 'ok' : 'amber'}">${allOut ? (targets.length ? '本步完成' : '拆解完成') : allLeft ? `待卸 ${allLeft} 颗螺丝` : '待取零件'}</span>
      <span class="badge">${state.pose === 'A' ? '底部朝上' : '正面朝上'}</span>
      <span class="badge cyan">${targets.length ? targets.length + ' 个部件' : '清点复装'}</span>
    </div>
    <div class="note">${st.body}</div>
    <div class="note warnc">⚠ ${st.warn}</div>
    ${targets.length ? `<div class="sec">本步涉及零件</div>` : ''}
    ${targets.map((id) => {
      const p = parts.get(id); if (!p) return '';
      return `<div class="pitem${p.removed ? ' done' : ''}" data-act="select" data-arg="${id}" data-id="${id}">
        <span class="sw" style="background:${(CATS[p.def.cat] || {}).color}"></span>
        <span class="nm">${p.def.name}<small>${p.removed ? '已取下' : screwsLeft(p) ? screwsLeft(p) + ' 颗螺丝待卸' : '可直接取下'}</small></span></div>`;
    }).join('')}
    <div class="iact">
      <button data-act="step" data-arg="-1">上一步</button>
      <button data-act="step" data-arg="1">下一步</button>
      <button data-act="toggle" data-arg="auto">${state.auto ? '自动连拆 ✓' : '自动连拆 ✕'}</button>
    </div>
    <div class="iact"><button data-act="rebuild">一键复装全部零件</button><button data-act="complete">跳到完成</button></div>
  </div>`;
  return true;
}

function refreshGuide() {
  const removed = [...parts.values()].filter((p) => p.removed).length;
  const out = [...parts.values()].reduce((n, p) => n + p.screws.filter((s) => s.removed).length, 0);
  $('#gStep').textContent = String(state.step + 1).padStart(2, '0');
  $('#gScrews').textContent = out;
  $('#gParts').textContent = removed;
  $('#gBar').style.width = (state.step / (STEPS.length - 1) * 100).toFixed(1) + '%';
  $('#navLabel').textContent = `步骤 ${String(state.step + 1).padStart(2, '0')} / ${STEPS.length}`;
  document.querySelectorAll('#stepList li').forEach((li, i) => {
    li.classList.toggle('on', i === state.step);
    li.classList.toggle('past', i < state.step);
  });
  document.querySelectorAll('.chip').forEach((c, i) => {
    c.classList.toggle('on', i === state.step);
    c.classList.toggle('past', i < state.step);
  });
  refreshMaterials();
  renderInfo();
}

function renderSteps() {
  $('#stepList').innerHTML = STEPS.map((s, i) =>
    `<li data-act="jump" data-arg="${i}"><i>${String(i + 1).padStart(2, '0')}</i>
      <div>${s.t}<s>${s.parts.map((id) => (parts.get(id) || {}).def?.name || '').filter(Boolean).join(' + ') || '清点与复装'}</s></div></li>`).join('');
  $('#chips').innerHTML = STEPS.map((s, i) =>
    `<button class="chip" data-act="jump" data-arg="${i}"><s>${String(i + 1).padStart(2, '0')}</s>${s.t}</button>`).join('');
}

let toastTimer = null;
function toast(title, sub) {
  const el = $('#stepToast');
  el.innerHTML = `<b>${title}</b>${sub ? `<small>${sub}</small>` : ''}`;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3600);
}

/* ============================== 模式 ============================== */
function setMode(m) {
  state.mode = m;
  document.querySelectorAll('#modeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.arg === m));
  $('#panel-free').classList.toggle('hidden', m !== 'free');
  $('#panel-guide').classList.toggle('hidden', m !== 'guide');
  $('#hudMode').textContent = m === 'guide' ? '引导拆解' : '自由浏览';
  if (m === 'guide') {
    state.isolate = null;
    goStep(state.step, { focus: true });
  } else {
    parts.forEach((p) => { p.removed = false; p.fly = 0; p.screws.forEach(rescrew); });
    applyPositions();
    state.isolate = null;
    setPose('B');
    refreshGuide();
    $('#hudHint').textContent = '拖动旋转 / 滚轮缩放 / 点击零件查看详情';
    renderList();
  }
  refreshMaterials();
  renderInfo();
}

/* ============================== 动作分发 ============================== */
function doAct(act, arg, el) {
  switch (act) {
    case 'mode': setMode(arg); break;
    case 'select': {
      select(arg);
      const p = parts.get(arg);
      if (p && state.mode === 'free' && !p.vis) { p.vis = true; renderList(); refreshMaterials(); }
      break;
    }
    case 'vis': { const p = parts.get(arg); if (p) { p.vis = !p.vis; renderList(); refreshMaterials(); renderInfo(); } break; }
    case 'showall': parts.forEach((p) => { p.vis = true; }); state.isolate = null; renderList(); refreshMaterials(); renderInfo(); break;
    case 'iso': state.isolate = state.isolate === arg ? null : arg; refreshMaterials(); renderInfo(); break;
    case 'focus': { const p = parts.get(arg); if (p) focusPart(p); break; }
    case 'undo': { const p = parts.get(arg); if (p) { setRemoved(p, false); refreshGuide(); } break; }
    case 'view': viewPreset(arg); break;
    case 'pose': setPose(state.pose === 'A' ? 'B' : 'A'); break;
    case 'toggle': {
      if (arg === 'labels') {
        state.labels = !state.labels;
        if (state.labels && state.explode <= 0.12) toast('标注已开启', '装配状态只显示选中/悬停零件的标注，爆炸到 12% 以上自动全部铺开');
      } else if (arg === 'xray') state.xray = !state.xray;
      else if (arg === 'spin') { state.spin = !state.spin; controls.autoRotate = state.spin; }
      else if (arg === 'clip') {
        state.clip = !state.clip;
        if (state.clip && state.clipPos > 10) {    // 默认切在机身中段，否则开了看不出效果
          state.clipPos = 0;
          const cp = $('#clipRange'); cp.value = 0; fillRange(cp);
        }
        $('#clipRange').disabled = !state.clip; refreshClip();
      }
      else if (arg === 'auto') state.auto = !state.auto;
      syncToggleButtons();
      refreshMaterials(); renderInfo();
      break;
    }
    case 'anim': {
      const to = arg === 'explode' ? 1 : 0;
      const from = state.explode;
      tween({
        dur: 1500, tag: 'ex', ease: easeInOut,
        onUpdate: (k) => { state.explode = from + (to - from) * k; applyPositions(); refreshExplodeUI(); },
        onDone: () => { state.explode = to; applyPositions(); refreshExplodeUI(); fitToModel(700); }
      });
      break;
    }
    case 'step': stepNav(+arg); break;
    case 'jump': if (state.mode !== 'guide') setMode('guide'); goStep(+arg); break;
    case 'complete': completeAll(); break;
    case 'rebuild': rebuildAll(); break;
    case 'reset':
      state.explode = 0; state.isolate = null; state.xray = false; state.clip = false; state.hovered = null;
      $('#clipRange').disabled = true; syncToggleButtons(); refreshClip();
      applyPositions(); refreshExplodeUI(); refreshMaterials();
      setLid(105); setPose('B'); select(null); frameAll(DIRS.iso.clone());
      break;
    case 'shot': {
      renderer.render(scene, camera);
      const a = document.createElement('a');
      a.download = 'laptop-teardown-' + Date.now() + '.png';
      a.href = renderer.domElement.toDataURL('image/png');
      a.click();
      toast('已保存当前视图', a.download);
      break;
    }
    case 'help': $('#help').classList.remove('hidden'); break;
    case 'goto': location.href = 'standalone.html'; break;
    case 'help-close': $('#help').classList.add('hidden'); break;
    case 'collapse-left': $('#left').classList.toggle(window.innerWidth <= 980 ? 'open' : 'collapsed'); break;
    case 'collapse-right': $('#right').classList.toggle(window.innerWidth <= 980 ? 'open' : 'collapsed'); break;
  }
}
function syncToggleButtons() {
  document.querySelectorAll('[data-act="toggle"]').forEach((b) => {
    const a = b.dataset.arg;
    const v = a === 'labels' ? state.labels : a === 'xray' ? state.xray : a === 'spin' ? state.spin : a === 'clip' ? state.clip : a === 'auto' ? state.auto : false;
    b.classList.toggle('on', !!v);
  });
}

/* ============================== 事件绑定 ============================== */
function bindUI() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (t) { e.stopPropagation(); doAct(t.dataset.act, t.dataset.arg, t); }
  });
  $('#search').addEventListener('input', renderList);
  const ex = $('#explodeRange');
  ex.addEventListener('input', () => { state.explode = +ex.value / 100; applyPositions(); refreshExplodeUI(); });
  const ld = $('#lidRange');
  ld.addEventListener('input', () => setLid(+ld.value));
  const cp = $('#clipRange');
  cp.addEventListener('input', () => { state.clipPos = +cp.value; fillRange(cp); });

  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; stage.classList.add('dragging'); });
  dom.addEventListener('pointermove', (e) => {
    if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 5) down.moved = true;
    onMove(e);
  });
  dom.addEventListener('pointerleave', () => { $('#tip').classList.add('hidden'); state.hovered = null; refreshMaterials(); });
  dom.addEventListener('pointerup', (e) => {
    stage.classList.remove('dragging');
    if (!down.moved && performance.now() - down.t < 500 && e.button === 0) onClick(e);
  });
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { $('#help').classList.add('hidden'); select(null); }
    else if (k === '1') setMode('free');
    else if (k === '2') setMode('guide');
    else if (k === 'e') doAct('anim', state.explode > 0.5 ? 'assemble' : 'explode');
    else if (k === 'l') doAct('toggle', 'labels');
    else if (k === 'x') doAct('toggle', 'xray');
    else if (k === 'c') doAct('toggle', 'clip');
    else if (k === 'r') doAct('reset');
    else if (k === 'f' && state.selected) focusPart(parts.get(state.selected));
    else if (k === ' ') { e.preventDefault(); doAct('toggle', 'spin'); }
    else if (e.key === 'ArrowRight') stepNav(1);
    else if (e.key === 'ArrowLeft') stepNav(-1);
    else if (k === '?' || k === '/') $('#help').classList.toggle('hidden');
  });
}

/* ============================== 主循环 ============================== */
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(64, now - last); last = now;
  stepTweens(dt);

  const fs = dt * 0.0025 * (state.spin ? 3.2 : 1);
  fans.forEach((f, i) => { f.rotation.y += fs * (i ? -1 : 1); });

  const pulse = 0.55 + 0.45 * Math.sin(now * 0.005);
  parts.forEach((p) => p.screws.forEach((s) => {
    if (s.ring.visible && !s.removed) { s.ring.material.opacity = 0.35 + 0.5 * pulse; s.ring.scale.setScalar(0.9 + pulse * 0.22); }
  }));

  if (state.clip) {   // 剖切面跟随翻面姿态（Plane 语义：保留 n·p + constant <= 0 的一侧）
    clipNormal.set(0, 0, 1).applyQuaternion(root.quaternion);
    const pt = root.localToWorld(new THREE.Vector3(0, 0, state.clipPos));
    clipPlane.normal.copy(clipNormal);
    clipPlane.constant = -clipNormal.dot(pt);
  }
  if (selHelper.visible && state.selected) { const p = parts.get(state.selected); if (p) selHelper.setFromObject(p.group); }

  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

function onResize() {
  const w = stage.clientWidth, h = Math.max(1, stage.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  labelRenderer.setSize(w, h);
}

/* ============================== 启动 ============================== */
try {
  initThree();
  buildLaptop();
  renderList(); renderSteps(); bindUI(); syncToggleButtons();
  refreshExplodeUI(); setLid(105); fillRange($('#clipRange'));
  applyPositions(); refreshMaterials(); renderInfo(); refreshGuide(); applyPose();
  $('#viewSeg button[data-arg="iso"]').classList.add('on');

  const chip = document.querySelector('.model-chip');
  if (chip) chip.textContent = `MODEL X14 · 14″ · ${TOTALS.parts} 个部件 · ${TOTALS.screws} 颗螺丝 · ${STEPS.length} 道工序`;
  const gs = document.querySelector('.gsum .grow span:first-child');
  if (gs) gs.innerHTML = `已卸螺丝 <b id="gScrews">0</b>/${TOTALS.screws}`;
  const gp = document.querySelector('.gsum .grow span:last-child');
  if (gp) gp.innerHTML = `已拆零件 <b id="gParts">0</b>/${TOTALS.parts}`;
  const src = (window.__LTD_CDN && window.__LTD_CDN.base) || '内置';
  const tip = document.querySelector('#boot p');
  if (tip) tip.textContent = `three.js 来源：${src.indexOf('http') === 0 ? 'CDN ' + src : '仓库内置副本（离线可用）'}`;

  window.__LTD_READY = true;
  // 调试与自动化测试钩子
  window.__LTD = {
    state, parts, STEPS, TOTALS, doAct, goStep, setMode, unscrew, setRemoved, select, focusPart, toast,
    stats: () => ({
      parts: parts.size, screws: TOTAL_SCREWS, step: state.step,
      removed: [...parts.values()].filter((p) => p.removed).length,
      out: [...parts.values()].reduce((n, p) => n + p.screws.filter((s) => s.removed).length, 0)
    })
  };

  const boot = $('#boot');
  boot.classList.add('out');
  setTimeout(() => boot.classList.add('hidden'), 600);
  if (!sessionStorage.getItem('ltd_help')) { $('#help').classList.remove('hidden'); sessionStorage.setItem('ltd_help', '1'); }
  requestAnimationFrame(loop);
  setTimeout(() => frameAll(DIRS.iso.clone()), 140);
} catch (err) {
  console.error(err);
  if (window.__LTD_BOOTFAIL) window.__LTD_BOOTFAIL('三维场景初始化失败', String((err && err.message) || err));
}
