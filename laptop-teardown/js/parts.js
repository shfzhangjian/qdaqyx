/* ==========================================================================
 * parts.js — 虚构机型 MODEL X14 的零件建模与拆解数据
 * 坐标单位 1 = 1cm；机身底面在 y<0，屏轴在 z 负方向（后方）。
 * 除上盖相关零件在 lid 局部坐标系（原点在屏轴，+Y 为竖起方向）外，
 * 其余零件直接按装配坐标建模，爆炸位移由 app.js 施加。
 * ========================================================================== */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* ------------------------------ 几何缓存 ------------------------------ */
const G = new Map();
const key = (a) => a.join('_');
export function rbox(w, h, d, r = 0.12, s = 2) {
  r = Math.max(0.01, Math.min(r, Math.min(w, h, d) * 0.49));
  const k = key(['rb', w, h, d, r, s]);
  if (!G.has(k)) G.set(k, new RoundedBoxGeometry(w, h, d, s, r));
  return G.get(k);
}
export function box(w, h, d) {
  const k = key(['b', w, h, d]);
  if (!G.has(k)) G.set(k, new THREE.BoxGeometry(w, h, d));
  return G.get(k);
}
export function cyl(rt, rb, h, s = 20, open = false) {
  const k = key(['c', rt, rb, h, s, open]);
  if (!G.has(k)) G.set(k, new THREE.CylinderGeometry(rt, rb, h, s, 1, open));
  return G.get(k);
}
export function pln(w, h) {
  const k = key(['p', w, h]);
  if (!G.has(k)) G.set(k, new THREE.PlaneGeometry(w, h));
  return G.get(k);
}
export function tor(r = 0.55, tube = 0.05, a = 10, b = 26) {
  const k = key(['t', r, tube, a, b]);
  if (!G.has(k)) G.set(k, new THREE.TorusGeometry(r, tube, a, b));
  return G.get(k);
}
export function tube(points, r = 0.18, seg = 42) {
  const k = key(['tb', r, seg, points.map((p) => p.join(',')).join(';')]);
  if (!G.has(k)) {
    G.set(k, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), seg, r, 9, false));
  }
  return G.get(k);
}
/** 确定性伪随机（保证每次刷新模型一致） */
export function rnd(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------ 配色 ------------------------------ */
export const C = {
  alu: 0x848c96, aluMid: 0x6d747d, shell: 0x33383f, shellDark: 0x1d2126,
  pcb: 0x15241d, gold: 0xd7b263, copper: 0xc2793c, steel: 0xb9c0c8,
  black: 0x0e1014, dark: 0x191d23, grey: 0x565d66, white: 0xdfe4ea,
  orange: 0xe0912f, fan: 0x24282e, blade: 0x3b414a, pad: 0x2e6b54,
  key: 0x1c2026, flex: 0xb0763c, rubber: 0x14161a
};

export const CATS = {
  shell: { name: '结构外壳', color: '#8d97a5' },
  power: { name: '电源', color: '#4bbd83' },
  board: { name: '电路板', color: '#57cfd6' },
  memory: { name: '内存', color: '#a78bfa' },
  storage: { name: '存储', color: '#f0a63a' },
  wireless: { name: '无线', color: '#7ea6f0' },
  cooling: { name: '散热', color: '#e2705f' },
  audio: { name: '声学', color: '#d8b45a' },
  input: { name: '输入', color: '#9fd356' },
  hinge: { name: '转轴', color: '#c9ced6' },
  display: { name: '显示', color: '#5ec8f0' },
  wire: { name: '线材', color: '#b0763c' }
};

/* ------------------------------ 构建上下文 ------------------------------ */
function context() {
  const group = new THREE.Group();
  const mats = [];
  const seen = new Map();
  const named = {};
  const reg = (m, label) => {
    m.userData.home = {
      color: m.color.clone(), emissive: m.emissive ? m.emissive.clone() : null,
      opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite,
      rough: m.roughness, metal: m.metalness
    };
    m.userData.label = label;
    mats.push(m);
    return m;
  };
  const ctx = {
    group, mats, named,
    mat(color, o = {}) {
      const k = 's' + color + JSON.stringify(o);
      if (seen.has(k)) return seen.get(k);
      const m = new THREE.MeshStandardMaterial({
        color, roughness: o.rough ?? 0.62, metalness: o.metal ?? 0.08,
        emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1,
        transparent: !!o.transparent, opacity: o.opacity ?? 1,
        envMapIntensity: o.env ?? 0.8, side: o.side ?? THREE.FrontSide,
        flatShading: !!o.flat
      });
      seen.set(k, m);
      return reg(m, o.label);
    },
    plain(color, o = {}) {
      const k = 'b' + color + JSON.stringify(o);
      if (seen.has(k)) return seen.get(k);
      const m = new THREE.MeshBasicMaterial({
        color, map: o.map ?? null, transparent: !!o.transparent,
        opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, toneMapped: o.toneMapped ?? true
      });
      seen.set(k, m);
      return reg(m, o.label);
    },
    add(geo, mat, p = [0, 0, 0], r = null, o = {}) {
      const me = new THREE.Mesh(geo, mat);
      me.position.set(p[0], p[1], p[2]);
      if (r) me.rotation.set(r[0] || 0, r[1] || 0, r[2] || 0);
      me.castShadow = o.shadow !== false;
      me.receiveShadow = o.shadow !== false;
      group.add(me);
      return me;
    },
    sub(name, p = [0, 0, 0], r = null) {
      const g = new THREE.Group();
      g.position.set(p[0], p[1], p[2]);
      if (r) g.rotation.set(r[0] || 0, r[1] || 0, r[2] || 0);
      group.add(g);
      if (name) named[name] = g;
      return g;
    }
  };
  return ctx;
}

/* ------------------------------ 屏幕贴图 ------------------------------ */
let screenTex = null;
export function screenTexture() {
  if (screenTex) return screenTex;
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 610;
  const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1024, 610);
  g.addColorStop(0, '#0d2438'); g.addColorStop(0.55, '#123a52'); g.addColorStop(1, '#0a1725');
  x.fillStyle = g; x.fillRect(0, 0, 1024, 610);
  x.strokeStyle = 'rgba(255,255,255,.05)';
  for (let i = 0; i < 26; i++) { x.beginPath(); x.moveTo(i * 42, 0); x.lineTo(i * 42 - 90, 610); x.stroke(); }
  x.fillStyle = 'rgba(240,166,58,.16)'; x.fillRect(70, 78, 470, 250);
  x.fillStyle = 'rgba(255,255,255,.85)';
  x.font = '700 46px "Segoe UI", sans-serif'; x.fillText('MODEL X14', 96, 152);
  x.font = '400 22px "Segoe UI", sans-serif'; x.fillStyle = 'rgba(255,255,255,.6)';
  x.fillText('14″ 2.8K · 120Hz · 拆解演示屏', 98, 190);
  x.fillStyle = 'rgba(87,207,214,.85)'; x.fillRect(98, 224, 220, 6);
  x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(0, 556, 1024, 54);
  for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(30 + i * 46, 570, 26, 26); }
  x.fillStyle = 'rgba(255,255,255,.45)'; x.font = '400 18px monospace';
  x.fillText('teardown · three.js', 830, 590);
  screenTex = new THREE.CanvasTexture(cv);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  return screenTex;
}

/* ------------------------------ 零件定义 ------------------------------ */
const W = 32, D = 22; // 机身外轮廓

export const PART_DEFS = [
  /* ===================== 底盖 ===================== */
  {
    id: 'bottom_cover', name: '底盖 · D 面', en: 'Bottom Cover / D-side', cat: 'shell',
    color: 0x3a4048, step: 0, tool: 'PH0 十字螺丝刀 + 撬片', screwLabel: '11 × M2×5 / M2×3',
    time: 4, risk: '低', weight: 148, mat: 'AL6063 冲压铝板',
    note: '11 颗螺丝分两种长度：转轴侧 3 颗为 M2×5 长钉，其余 M2×3。装回时长钉误入短孔会顶穿主板走线。',
    tips: ['先贴膜/戴指环，铝板边缘锋利', '沿四周划开 12 处卡扣，从尾部缺口起撬，别用金属起子', '螺丝按画格板收纳，方向与长度拍照记录'],
    explode: [0, -30, 0],
    screwN: [0, -1, 0],
    screws: [[-14.4, -0.64, -9.6], [-14.4, -0.64, -1], [-14.4, -0.64, 9.4],
             [14.4, -0.64, -9.6], [14.4, -0.64, -1], [14.4, -0.64, 9.4],
             [-7, -0.64, -9.6], [0, -0.64, -9.6], [7, -0.64, -9.6],
             [-5.5, -0.64, 9.4], [5.5, -0.64, 9.4]],
    build(c) {
      const alu = c.mat(C.shell, { metal: 0.55, rough: 0.42, env: 1 });
      const dark = c.mat(C.shellDark, { metal: 0.3, rough: 0.72 });
      const rub = c.mat(C.rubber, { rough: 0.95 });
      c.add(rbox(W, 0.45, D, 0.6), alu, [0, -0.3, 0]);
      // 内部加强筋与电池/风扇减重槽
      c.add(box(27, 0.08, 15), dark, [0, -0.55, -1.5]);
      for (let i = 0; i < 5; i++) c.add(box(0.16, 0.14, 15), dark, [-10.8 + i * 5.4, -0.56, -1.5]);
      // 进风栅（电池区 + 尾部）
      for (let i = 0; i < 16; i++) c.add(box(0.3, 0.12, 4.2), c.mat(C.black, { rough: 0.9 }), [-6.9 + i * 0.62, -0.56, 5.4]);
      for (let i = 0; i < 9; i++) c.add(box(0.3, 0.12, 1.9), c.mat(C.black, { rough: 0.9 }), [-2.8 + i * 0.7, -0.56, -8.4]);
      // 橡胶脚垫
      [[-13.6, -9.1], [13.6, -9.1], [-13.6, 9], [13.6, 9]].forEach(([x, z]) => c.add(cyl(0.95, 1.02, 0.16, 20), rub, [x, -0.6, z]));
      // 侧边端口开口装饰
      c.add(box(2.6, 0.3, 0.5), dark, [-11.5, -0.35, 11.05]);
      c.add(box(3.4, 0.32, 0.5), dark, [11.5, -0.35, 11.05]);
      c.add(box(W, 0.22, 0.9), dark, [0, -0.2, -10.85]);
      // 型号铭牌
      c.add(box(5.4, 0.02, 1.4), c.mat(0x5b636d, { metal: 0.7, rough: 0.35 }), [10.6, -0.53, 4.2]);
    }
  },

  /* ===================== 电池 ===================== */
  {
    id: 'battery', name: '锂聚合物电池', en: 'Li-Po Battery 4-Cell', cat: 'power',
    color: 0x2b5f8a, step: 1, tool: 'PH0 + 绝缘撬棒', screwLabel: '4 × M2×4 扭矩 0.8kgf·cm',
    time: 3, risk: '高', weight: 246, mat: '65.9Wh / 11.55V 锂聚合物',
    note: '第一步必须断电：先撕掉排线胶带、垂直拔出电池连接器，再卸固定螺丝。整机内部所有操作都必须在断电后进行。',
    tips: ['严禁金属起子直接撬电池本体，锂聚合物刺穿会起火',
      '鼓包电池（厚度 >9mm）不要拆装，直接送修并单独隔离存放',
      '插回连接器时对准防呆缺口，硬压会压弯针脚',
      '装回后建议在 BIOS 内做一次电池电量重置校准'],
    explode: [0, 4, 15],
    screwN: [0, -1, 0],
    screws: [[-12.2, -0.6, 2.2], [-12.2, -0.6, 7.6], [5.2, -0.6, 2.2], [5.2, -0.6, 7.6]],
    build(c) {
      const body = c.mat(0x1b1f26, { metal: 0.2, rough: 0.55 });
      const lab = c.mat(C.orange, { rough: 0.55, emissive: 0x2a1400 });
      const conn = c.mat(0x2b3038, { rough: 0.5 });
      const gold = c.mat(C.gold, { metal: 0.95, rough: 0.22 });
      c.add(rbox(19, 0.62, 6.6, 0.14), body, [-3.5, 0.32, 4.9]);
      for (let i = 0; i < 2; i++) c.add(box(0.14, 0.66, 6.4), c.mat(0x101318, { rough: 0.85 }), [-8.4 + i * 5.2, 0.32, 4.9]);
      c.add(box(15.4, 0.02, 4.6), lab, [-3.9, 0.64, 5.5]);
      c.add(box(4.2, 0.02, 1.1), c.mat(0x0f1115, { rough: 0.6 }), [-11.6, 0.64, 2.6]);
      // 保护板 + 连接器（朝主板一侧，坐在 PCB 上表面之上）
      c.add(box(3.4, 0.5, 1.1), conn, [-3.5, 0.5, 0.9]);
      for (let i = 0; i < 7; i++) c.add(box(0.16, 0.12, 0.6), gold, [-4.6 + i * 0.36, 0.76, 0.9]);
      c.add(box(1.6, 0.06, 1.2), c.mat(C.flex, { rough: 0.5 }), [-3.5, 0.28, 0.3]);
    }
  },

  /* ===================== 主板 ===================== */
  {
    id: 'mainboard', name: '主板（含 CPU/GPU）', en: 'System Board', cat: 'board',
    color: 0x57cfd6, step: 7, tool: 'PH0 + 尖头镊子', screwLabel: '6 × M2×3 十字',
    time: 12, risk: '高', weight: 192, mat: '8 层 PCB · BGA 封装处理器',
    note: '拆主板前先确认电池已断开，并逐一给排线拍照：键盘、触控板、屏线、扬声器、IO 小板共 8 组连接器。',
    tips: ['BGA 芯片与散热模组粘连，若硅脂干涸可用吹风机加热 30 秒再分离',
      '排线接口是翻盖式（flip-lock），掀起黑色压条后才可水平抽出，硬拽必断',
      '取板时先向尾部倾斜，让侧边接口从壳体槽位脱出',
      '放置主板时静电垫朝下，不要手持金手指部分'],
    explode: [0, 14, 0],
    screwN: [0, -1, 0],
    screws: [[-12.6, -0.5, -1], [-12.6, -0.5, -8.6], [-4.5, -0.5, -10.2],
             [4.5, -0.5, -10.2], [12.6, -0.5, -1], [12.6, -0.5, -8.6]],
    build(c) {
      const pcb = c.mat(C.pcb, { rough: 0.78, metal: 0.05 });
      const chip = c.mat(0x22262c, { rough: 0.55, metal: 0.2 });
      const die = c.mat(0x9aa1aa, { metal: 0.92, rough: 0.24 });
      const can = c.mat(C.steel, { metal: 0.9, rough: 0.3 });
      const white = c.mat(C.white, { rough: 0.5 });
      const gold = c.mat(C.gold, { metal: 0.95, rough: 0.22 });
      c.add(box(27.5, 0.22, 12), pcb, [0, 0.11, -5]);
      // 屏蔽罩
      c.add(box(5, 0.5, 3.4), can, [-11.4, 0.45, -5.4]);
      c.add(box(3.6, 0.42, 2.6), can, [-6.5, 0.42, -8.6]);
      // CPU / GPU / PCH
      c.add(box(4.4, 0.16, 4.4), chip, [-3, 0.3, -5.6]); c.add(box(3.2, 0.06, 3.2), die, [-3, 0.4, -5.6]);
      c.add(box(4.8, 0.16, 3.8), chip, [5.2, 0.3, -5.6]); c.add(box(3.4, 0.06, 2.8), die, [5.2, 0.4, -5.6]);
      c.add(box(2.4, 0.2, 2.4), chip, [11, 0.32, -3.2]);
      // 内存插槽 / M.2 座 / 无线座
      const slot = c.mat(0x0d1013, { rough: 0.65 });
      [-1.2, -3.6].forEach((z) => {
        c.add(box(7.2, 0.24, 0.5), slot, [-5.5, 0.34, z + 1.15]);
        c.add(box(0.4, 0.34, 0.55), c.mat(0x30363d, { metal: 0.6, rough: 0.4 }), [-9.2, 0.4, z + 1.15]);
        c.add(box(0.4, 0.34, 0.55), c.mat(0x30363d, { metal: 0.6, rough: 0.4 }), [-1.8, 0.4, z + 1.15]);
      });
      c.add(box(0.9, 0.36, 2.5), slot, [-0.3, 0.36, -1.6]);
      c.add(box(0.8, 0.3, 2.0), slot, [-10.1, 0.36, 0]);
      // 贴片元件（确定性随机）
      const R = rnd(20260);
      const p1 = c.mat(0x2c3138, { rough: 0.8 }), p2 = c.mat(0x1a222c, { metal: 0.5, rough: 0.4 });
      const g1 = new THREE.Group(); c.group.add(g1);
      for (let i = 0; i < 150; i++) {
        const x = -13.2 + R() * 26.4, z = -10.4 + R() * 11.2, s = 0.12 + R() * 0.3;
        const me = new THREE.Mesh(box(s, 0.1 + R() * 0.16, s * (0.6 + R())), R() > 0.5 ? p1 : p2);
        me.position.set(x, 0.28, z); me.rotation.y = R() > 0.5 ? 0 : Math.PI / 2;
        g1.add(me);
      }
      // 连接器（白色 FPC 座）
      [[-8.6, -0.1], [-5.6, 0.2], [2.6, -0.2], [7.4, 0.1], [10.4, -0.4]].forEach(([x, z]) => c.add(box(1.5, 0.36, 0.7), white, [x, 0.36, z - 4.6]));
      c.add(box(2.2, 0.5, 1.2), c.mat(0x2a2f36, { rough: 0.5 }), [-11.6, 0.42, -1.6]);
      // 后侧接口
      const port = c.mat(0x8d939b, { metal: 0.9, rough: 0.28 });
      c.add(box(1.2, 0.6, 0.8), port, [-5.6, 0.2, -10.7]);
      c.add(box(1.2, 0.6, 0.8), port, [-4, 0.2, -10.7]);
      c.add(box(3.2, 0.85, 0.8), port, [0, 0.2, -10.75]);
      c.add(box(0.9, 0.5, 0.6), gold, [0, 0.05, -10.8]);
      c.add(cyl(0.62, 0.62, 0.9, 18), c.mat(0x2b3038, { metal: 0.6, rough: 0.4 }), [6.2, 0.24, -10.75], [Math.PI / 2, 0, 0]);
      // 左侧接口
      c.add(box(0.8, 0.55, 1.5), port, [-13.9, 0.22, -6.4]);
      c.add(box(0.8, 0.55, 1.5), port, [-13.9, 0.22, -4.4]);
      c.add(cyl(0.32, 0.32, 0.7, 14), c.mat(0x2f6b54, { metal: 0.5, rough: 0.4 }), [-13.9, 0.24, -2.2], [0, 0, Math.PI / 2]);
      c.add(box(0.6, 0.5, 2.6), c.mat(0x3a4048, { metal: 0.4, rough: 0.5 }), [-13.85, 0.2, -0.3]);
      // 固定孔铜环
      [[-12.6, -1], [-12.6, -8.6], [-4.5, -10.2], [4.5, -10.2], [12.6, -1], [12.6, -8.6]].forEach(([x, z]) =>
        c.add(tor(0.34, 0.07, 8, 18), gold, [x, 0.23, z], [Math.PI / 2, 0, 0]));
    }
  },

  /* ===================== 内存 ×2 ===================== */
  ...[
    { id: 'ram_a', z: -1.2, label: 'SO-DIMM 1 · DDR5-5600 16GB', name: '内存插槽 A', note: '插槽 1 必须插内存（单条时使用），装回时金手指缺口对齐防呆位。' },
    { id: 'ram_b', z: -3.6, label: 'SO-DIMM 2 · DDR5-5600 16GB', name: '内存插槽 B', note: '组成双通道时两条容量/频率需一致，混用会降频运行。' }
  ].map((d) => ({
    id: d.id, name: d.name, en: 'SO-DIMM Memory', cat: 'memory', color: 0xa78bfa,
    step: 2, tool: '拇指（无需工具）', screwLabel: '两侧金属卡扣 ×2', time: 1, risk: '低',
    weight: 9, mat: '260pin DDR5 SO-DIMM',
    note: d.note + ' 向外掰开两侧卡扣，内存条会自动弹起约 30°，再沿斜向抽出。',
    tips: ['捏住板边，不要触碰金手指与颗粒', '弹起角度下抽出，避免刮伤插槽触点'],
    explode: [-1, 21, 0],
    screwN: [0, -1, 0], screws: [],
    build(c) {
      const pcb = c.mat(0x14211b, { rough: 0.72 });
      const chip = c.mat(0x1d2127, { rough: 0.5, metal: 0.25 });
      const gold = c.mat(C.gold, { metal: 0.95, rough: 0.22 });
      c.add(box(6.9, 0.28, 2.0), pcb, [0, 0, 0], null, { shadow: true });
      for (let i = 0; i < 4; i++) c.add(box(1.35, 0.1, 1.5), chip, [-2.4 + i * 1.6, 0.19, 0]);
      c.add(box(1.0, 0.12, 1.5), chip, [-2.4, -0.19, 0]);
      c.add(box(6.9, 0.06, 0.18), gold, [0, -0.15, 0.88]);
      c.add(box(6.9, 0.06, 0.18), gold, [0, -0.15, -0.88]);
      c.add(box(0.24, 0.3, 2.02), c.mat(0x0a0d10, { rough: 0.9 }), [1.05, 0, 0]);
      c.group.position.set(-5.5, 0.62, d.z);
    }
  })),

  /* ===================== SSD ===================== */
  {
    id: 'ssd', name: '固态硬盘 M.2 2280', en: 'NVMe SSD', cat: 'storage',
    color: 0xf0a63a, step: 3, tool: 'PH0 十字螺丝刀', screwLabel: '1 × M2×3 固定钉',
    time: 1, risk: '低', weight: 8, mat: 'PCIe 4.0 ×4 · 1TB · 单面颗粒',
    note: '卸掉尾部固定钉后，沿插槽方向水平抽出（抬起角 ≤ 15°），切勿向上撬起，会撬坏插槽触点。',
    tips: ['拆前先在系统内“安全删除硬件”并关机断电', '装回时先以 15° 角插入到位，再压下锁钉',
      '标签上的 SN 建议拍照留档，保修核对需要', '无散热片时高性能盘会降速，可另贴导热垫'],
    explode: [1, 19, 1],
    screwN: [0, -1, 0],
    screws: [[7.7, -0.42, -1.6]],
    build(c) {
      const pcb = c.mat(C.pcb, { rough: 0.75 });
      const lab = c.mat(0xeceff3, { rough: 0.5 });
      const chip = c.mat(0x22262c, { rough: 0.5, metal: 0.25 });
      const gold = c.mat(C.gold, { metal: 0.95, rough: 0.22 });
      c.add(box(8, 0.22, 2.3), pcb, [4, 0.42, -1.6]);
      c.add(box(7.2, 0.02, 1.9), lab, [4.2, 0.54, -1.6]);
      c.add(box(1.5, 0.12, 1.5), chip, [1.6, 0.6, -1.6]);
      for (let i = 0; i < 2; i++) c.add(box(1.7, 0.12, 1.4), chip, [4.4 + i * 1.9, 0.6, -1.6]);
      c.add(box(0.9, 0.2, 2.32), gold, [0.35, 0.42, -1.6]);
      c.add(cyl(0.3, 0.3, 0.24, 14), c.mat(0x8d939b, { metal: 0.9, rough: 0.3 }), [7.7, 0.3, -1.6]);
    }
  },

  /* ===================== 无线网卡 ===================== */
  {
    id: 'wlan', name: '无线网卡 M.2 2230', en: 'Wi-Fi 6E / BT Module', cat: 'wireless',
    color: 0x7ea6f0, step: 4, tool: 'PH0 + 网卡起线棒', screwLabel: '1 × M2×2.5 半螺纹',
    time: 2, risk: '中', weight: 4, mat: 'Wi-Fi 6E 2×2 + 蓝牙 5.3 CNVio2',
    note: '天线扣是整机最容易拆坏的地方：用绝缘起线棒顶住扣子边缘垂直向上拔，禁止拽线。',
    tips: ['先拔 MAIN（白线）再拔 AUX（黑线），装回时顺序相反',
      '扣上时听到“咔”一声才算到位，虚接表现为信号弱、断流',
      '部分机型在 BIOS 里有 WLAN 白名单，换卡前确认兼容'],
    explode: [-2, 18, 2],
    screwN: [0, -1, 0],
    screws: [[-13.3, -0.42, 0]],
    build(c) {
      const pcb = c.mat(0x16241d, { rough: 0.75 });
      const shield = c.mat(C.steel, { metal: 0.92, rough: 0.26 });
      const gold = c.mat(C.gold, { metal: 0.95, rough: 0.22 });
      c.add(box(3, 0.2, 2.2), pcb, [-11.9, 0.4, 0]);
      c.add(box(1.6, 0.16, 1.4), shield, [-12.2, 0.56, 0]);
      c.add(box(0.7, 0.12, 0.7), shield, [-10.7, 0.54, 0.4]);
      c.add(box(0.62, 0.18, 2.2), gold, [-13.35, 0.4, 0]);
      // 天线扣 + 两根馈线
      const w1 = c.mat(0xe8ecf1, { rough: 0.6 }), w2 = c.mat(0x111418, { rough: 0.6 });
      [-0.35, 0.35].forEach((dz, i) => {
        c.add(cyl(0.19, 0.19, 0.3, 10), i ? w2 : w1, [-10.5, 0.55, 0 + dz]);
        c.add(tube([[-10.5, 0.55, 0 + dz], [-12.6, 0.62, 0 + dz * 2.4], [-14.4, 0.5, -2.4 + dz], [-14.6, 0.35, -7.4]], 0.07, 30), i ? w2 : w1);
      });
    }
  }
];

/* 以下零件在装配层级上更靠外，追加到定义表末尾 */
PART_DEFS.push(
  /* ===================== 散热模组 ===================== */
  {
    id: 'cooling', name: '散热模组（双风扇+热管）', en: 'Cooling Module', cat: 'cooling',
    color: 0xe2705f, step: 5, tool: 'PH1 十字螺丝刀', screwLabel: '4 × M2.5×5 弹簧螺丝（带编号）',
    time: 6, risk: '中', weight: 184, mat: '2×φ8 铜热管 + VC 均热板 · 双 75mm 风扇',
    note: '按散热片上 1→4 的对角顺序逐圈松开弹簧螺丝。CPU/GPU 为裸 die，受力不均会导致 die 崩边。',
    tips: ['硅脂干涸时用吹风机加热 30~40 秒再平行上提，切勿硬撬',
      '擦净旧硅脂，CPU 中央重新点 0.15ml，靠压力摊平',
      '导热垫按原厚度更换（VRM 0.5mm / 显存 1.0mm），厚度不对会压弯板子',
      '清灰时按住风扇叶轮，防止高速反转发电损坏控制电路'],
    explode: [0, 26, -3],
    screwN: [0, -1, 0],
    screws: [[-5.9, -0.42, -3.4], [-5.9, -0.42, -7.8], [8.1, -0.42, -3.4], [8.1, -0.42, -7.8]],
    build(c) {
      const house = c.mat(C.fan, { metal: 0.25, rough: 0.55 });
      const blade = c.mat(C.blade, { metal: 0.4, rough: 0.4 });
      const ring = c.mat(C.black, { rough: 0.8 });
      const fin = c.mat(C.steel, { metal: 0.85, rough: 0.32 });
      const cop = c.mat(C.copper, { metal: 0.9, rough: 0.3 });
      const plate = c.mat(0x767d86, { metal: 0.88, rough: 0.3 });
      [-11.6, 11.6].forEach((x, i) => {
        c.add(rbox(5.2, 0.62, 5.0, 0.25), house, [x, 0.55, -5.2]);
        c.add(cyl(2.35, 2.35, 0.1, 28, true), ring, [x, 0.87, -5.2], null, { shadow: false });
        c.add(cyl(2.05, 2.2, 0.14, 26), ring, [x, 0.86, -5.2]);
        // 叶轮（app.js 会驱动 named 组旋转）
        const rot = new THREE.Group(); rot.position.set(x, 0.55, -5.2); c.group.add(rot);
        const hub = new THREE.Mesh(cyl(0.72, 0.72, 0.34, 18), blade); hub.castShadow = true; rot.add(hub);
        const bg = box(1.9, 0.05, 0.44);
        for (let b = 0; b < 15; b++) {
          const a = (b / 15) * Math.PI * 2;
          const me = new THREE.Mesh(bg, blade);
          me.position.set(Math.cos(a) * 1.45, 0, Math.sin(a) * 1.45);
          me.rotation.set(0, -a, 0.38); me.castShadow = true; rot.add(me);
        }
        c.named[i === 0 ? 'fanL' : 'fanR'] = rot;
        // 出风管
        c.add(box(4.2, 0.6, 2.4), house, [x, 0.6, -8.4]);
        // 鳍片组
        for (let k = 0; k < 17; k++) c.add(box(3.0, 0.95, 0.05), fin, [x, 0.62, -10.6 + k * 0.1]);
        c.add(box(3.1, 0.06, 1.9), fin, [x, 1.12, -9.7]);
      });
      // 均热板 + 热管
      c.add(rbox(16, 0.3, 5.2, 0.1), plate, [1, 0.5, -5.6]);
      c.add(box(5, 0.34, 5), plate, [-3, 0.52, -5.6]);
      c.add(box(5.2, 0.34, 4.4), plate, [5.2, 0.52, -5.6]);
      [[-3, -11.6], [5.2, 11.6], [-3, -11.6], [5.2, 11.6]].forEach(([dx, fx], i) => {
        const off = i % 2 ? 0.42 : -0.42;
        c.add(tube([[dx, 0.66, -4.2 + off], [dx * 0.7, 0.72, -7 + off], [fx * 0.62, 0.78, -9.2 + off * 0.6], [fx, 0.72, -9.8 + off * 0.4]], 0.19, 34), cop);
      });
      // 导热垫
      const pd = c.mat(C.pad, { rough: 0.9 });
      [[-9.6, -2.2], [10.6, -6.6], [-6.5, -8.6]].forEach(([x, z]) => c.add(box(1.7, 0.1, 1.4), pd, [x, 0.68, z]));
      // 螺丝柱与编号片
      [[-5.9, -3.4], [-5.9, -7.8], [8.1, -3.4], [8.1, -7.8]].forEach(([x, z], i) => {
        c.add(cyl(0.42, 0.42, 0.22, 14), c.mat(0x9aa2ac, { metal: 0.9, rough: 0.3 }), [x, 0.72, z]);
        c.add(box(1.1, 0.02, 0.55), c.mat(0xeceff3, { rough: 0.6 }), [x, 0.84, z - 1.15]);
      });
      // 风扇线
      c.add(tube([[-11.6, 0.86, -3.4], [-9, 0.7, -2.2], [-6.5, 0.42, -1.4]], 0.08, 20), c.mat(0x111418, { rough: 0.7 }));
      c.add(tube([[11.6, 0.86, -3.4], [9, 0.7, -2.2], [6.6, 0.42, -1.4]], 0.08, 20), c.mat(0x111418, { rough: 0.7 }));
    }
  },

  /* ===================== 扬声器 ===================== */
  {
    id: 'speakers', name: '扬声器 ×2', en: 'Stereo Speakers', cat: 'audio',
    color: 0xd8b45a, step: 6, tool: 'PH0', screwLabel: '2 × M2×3',
    time: 2, risk: '低', weight: 34, mat: '2×2W 全频 + 被动振膜',
    note: '扬声器腔体被 2 处双面胶辅助固定，卸螺丝后需稍用力才能分离，注意别扯断功放过载线。',
    tips: ['红黑线序拍照记录，反接会相位抵消、低音变薄', '双面胶残留用无水酒精擦净'],
    explode: [0, 2, 17],
    screwN: [0, -1, 0],
    screws: [[-12.5, -0.5, 9.6], [12.5, -0.5, 9.6]],
    build(c) {
      const body = c.mat(0x23272d, { rough: 0.6, metal: 0.2 });
      const mag = c.mat(0x3f454d, { metal: 0.8, rough: 0.35 });
      const grill = c.mat(C.black, { rough: 0.85 });
      [-12.5, 12.5].forEach((x) => {
        c.add(rbox(5.5, 0.85, 1.8, 0.2), body, [x, 0.42, 9.6]);
        c.add(cyl(0.85, 0.85, 0.5, 18), mag, [x + (x < 0 ? 1.6 : -1.6), 0.42, 9.6]);
        for (let i = 0; i < 9; i++) c.add(box(0.18, 0.06, 1.3), grill, [x - 2.2 + i * 0.34, 0.86, 9.6]);
        c.add(box(0.5, 0.4, 0.9), c.mat(C.white, { rough: 0.5 }), [x, 0.5, 8.4]);
      });
      c.add(tube([[-12.5, 0.4, 8.4], [-8, 0.28, 6], [-4, 0.2, 1.6]], 0.07, 24), c.mat(0x8d2f2f, { rough: 0.6 }));
      c.add(tube([[12.5, 0.4, 8.4], [9, 0.28, 6], [6, 0.2, 1.6]], 0.07, 24), c.mat(0x1a1d22, { rough: 0.6 }));
    }
  },

  /* ===================== IO 小板 ===================== */
  {
    id: 'ioboard', name: '右侧 IO 小板', en: 'Side I/O Board', cat: 'board',
    color: 0x6fe0c0, step: 6, tool: 'PH0 + 镊子', screwLabel: '1 × M2×2.5',
    time: 2, risk: '中', weight: 11, mat: 'USB-C 3.2 / USB-A ×1 / 3.5mm',
    note: '连接主板的 FPC 排线很长，拆装时容易被夹在壳缝里。先分离排线再取板。',
    tips: ['排线折痕处最易断裂，弯折半径不小于 3mm', 'USB-C 座是整机最易松动的接口，检查焊点是否开裂'],
    explode: [18, 4, 2],
    screwN: [0, -1, 0],
    screws: [[15.1, -0.42, 5.6]],
    build(c) {
      const pcb = c.mat(C.pcb, { rough: 0.78 });
      const port = c.mat(0x8d939b, { metal: 0.9, rough: 0.28 });
      c.add(box(1.2, 1.1, 6), pcb, [15, 0.3, 4]);
      c.add(box(0.5, 0.6, 1.2), port, [15.55, 0.32, 5.6]);
      c.add(box(0.5, 0.6, 1.2), port, [15.55, 0.32, 3.6]);
      c.add(box(0.5, 0.55, 1.6), port, [15.55, 0.3, 1.8]);
      c.add(box(0.9, 0.3, 0.7), c.mat(C.white, { rough: 0.5 }), [14.5, 0.7, 6.3]);
      c.add(box(1.1, 0.05, 3), c.mat(C.flex, { rough: 0.5 }), [13.9, 0.1, 1.6], [0, 0.5, 0]);
    }
  },

  /* ===================== 触控板 ===================== */
  {
    id: 'touchpad', name: '触控板', en: 'Touchpad / ClickPad', cat: 'input',
    color: 0x9fd356, step: 8, tool: 'PH0 + 撬片', screwLabel: '无螺丝（双面胶 + 1 处卡扣）',
    time: 2, risk: '低', weight: 22, mat: '玻璃盖板 120×75mm · Windows Precision',
    note: '玻璃盖板与掌托之间是双面胶，用吹风机加热 30 秒后以薄片分离，冷拆易崩边。',
    tips: ['排线短，掀起角度不要超过 30°', '装回前用酒精擦净 ITO 表面指纹，否则会出现误触漂移'],
    explode: [0, 37, 3],
    screwN: [0, -1, 0], screws: [],
    build(c) {
      const glass = c.mat(0x20242b, { rough: 0.12, metal: 0.35, env: 1.3 });
      c.add(rbox(11, 0.16, 6.2, 0.1, 3), glass, [0, 1.15, 6]);
      c.add(box(9.6, 0.02, 5), c.mat(0x2b3038, { rough: 0.3, metal: 0.4 }), [0, 1.24, 6]);
      c.add(box(6.4, 0.16, 3.4), c.mat(0x2a2f36, { rough: 0.6 }), [0, 0.98, 6]);
      c.add(box(1.2, 0.05, 1.6), c.mat(C.flex, { rough: 0.5 }), [0, 0.9, 2.6]);
    }
  },

  /* ===================== 键盘 ===================== */
  {
    id: 'keyboard', name: '键盘总成', en: 'Keyboard Assembly', cat: 'input',
    color: 0x8fd0ff, step: 8, tool: 'PH0 + 撬片', screwLabel: '6 处塑料铆柱 + 1 排线',
    time: 8, risk: '中', weight: 126, mat: '剪刀脚 · 1.4mm 键程 · 白色背光',
    note: '本机型键盘由 6 处热熔铆柱固定，理论上不可无损拆卸；维修站通常整机更换 C 面。撬开铆柱后基本无法复原。',
    tips: ['排线接口在板背面的 0.5mm 翻盖座上，压条非常脆',
      '键帽可徒手垂直拔下清洁，剪刀脚卡扣极易装反',
      '若只是个别按键失灵，先检查该键下是否卡入碎屑再决定是否换总成'],
    explode: [0, 54, 0],
    screwN: [0, 1, 0], screws: [],
    build(c) {
      const base = c.mat(0x2a2f36, { rough: 0.6, metal: 0.2 });
      const cap = c.mat(C.key, { rough: 0.48, metal: 0.08 });
      const hot = c.mat(0x2f3a2c, { rough: 0.45, emissive: 0x1a2c10 });
      c.add(box(26.4, 0.12, 9.0), base, [0, 1.16, -4.1]);
      const rows = [[-7.6, 1.05], [-5.8, 1.6], [-4, 1.6], [-2.2, 1.6], [-0.4, 1.6]];
      rows.forEach(([z, hh], ri) => {
        const n = ri === 0 ? 14 : 13;
        const pitch = 26 / n;
        for (let i = 0; i < n; i++) {
          if (ri === 4 && i > 2 && i < 10) continue; // 空格位置
          const x = -13 + pitch * (i + 0.5);
          const isHot = ri === 3 && (i === 2 || i === 4 || i === 5 || i === 6);
          c.add(rbox(pitch - 0.22, 0.16, hh - 0.16, 0.06, 2), isHot ? hot : cap, [x, 1.3, z]);
        }
        if (ri === 4) c.add(rbox(12.4, 0.16, 1.42, 0.06, 2), cap, [0.6, 1.3, z]);
      });
      // 电源键（独立）
      c.add(rbox(1.7, 0.2, 1.3, 0.12, 2), c.mat(0x2b3038, { rough: 0.4, metal: 0.4, emissive: 0x121a1c }), [14.2, 1.28, -9.4]);
      c.add(box(1.9, 0.05, 1.5), c.mat(C.flex, { rough: 0.5 }), [0, 1.06, 1.4]);
    }
  },

  /* ===================== 掌托 C 面 ===================== */
  {
    id: 'topcase', name: '掌托总成 · C 面', en: 'Palmrest / C-cover', cat: 'shell',
    color: 0x9aa2ac, step: 9, tool: 'PH0 + 撬片', screwLabel: '4 × M2×3 + 周边 22 处卡扣',
    time: 9, risk: '中', weight: 212, mat: '镁铝合金 + 类肤涂层',
    note: 'C 面与底盖之间是环形卡扣圈，键盘、触控板、屏线、天线全部穿过它，分离时留意图中走线孔位。',
    tips: ['先拆键盘与触控板，否则会扯断排线', '卡扣从两侧起撬，四角最紧，别硬掰屏轴侧',
      '类肤涂层被酒精久擦会发白，清洁用中性清洁剂'],
    explode: [0, 44, 0],
    screwN: [0, 1, 0],
    screws: [[-11, 1.28, 5.5], [11, 1.28, 5.5], [0, 1.28, -9.4], [0, 1.28, 10.2]],
    build(c) {
      const alu = c.mat(C.alu, { metal: 0.7, rough: 0.34, env: 1.1 });
      const dark = c.mat(C.shellDark, { rough: 0.7 });
      c.add(box(32, 0.3, 1.9), alu, [0, 1.02, -9.45]);
      c.add(box(3, 0.3, 9), alu, [-14.5, 1.02, -4]);
      c.add(box(3, 0.3, 9), alu, [14.5, 1.02, -4]);
      c.add(box(26, 0.3, 2.4), alu, [0, 1.02, 1.7]);
      c.add(box(10, 0.3, 10.5), alu, [-11, 1.02, 5.75]);
      c.add(box(10, 0.3, 10.5), alu, [11, 1.02, 5.75]);
      c.add(box(12, 0.3, 1.9), alu, [0, 1.02, 10.05]);
      // 边缘倒角与卡扣柱
      for (let i = 0; i < 14; i++) c.add(box(0.5, 0.22, 0.5), dark, [-15 + i * 2.3, 0.9, -10.6]);
      for (let i = 0; i < 4; i++) {
        c.add(box(0.5, 0.22, 0.5), dark, [-15.6, 0.9, -8 + i * 4.6]);
        c.add(box(0.5, 0.22, 0.5), dark, [15.6, 0.9, -8 + i * 4.6]);
      }
      // 出音孔 & 指示灯
      for (let i = 0; i < 12; i++) c.add(box(0.16, 0.32, 0.16), dark, [-15 + i * 0.42, 1.02, 10.7]);
      c.add(box(0.5, 0.1, 0.28), c.mat(0x60e0ff, { emissive: 0x1a5060, ei: 1.6, rough: 0.3 }), [7.6, 1.14, 10.4]);
      c.add(box(1.1, 0.06, 0.5), c.mat(0x767d86, { metal: 0.85, rough: 0.3 }), [-13.4, 1.16, 9.4]);
    }
  },

  /* ===================== 屏线 ===================== */
  {
    id: 'edp_cable', name: '屏线（eDP）', en: 'eDP Display Cable', cat: 'wire',
    color: 0xb0763c, step: 10, tool: '镊子', screwLabel: '无（30pin 翻盖座 + 胶带）',
    time: 2, risk: '高', weight: 6, mat: '30pin eDP 窄排线 · 含触摸信号线',
    note: '排线座在主板背面靠近屏轴处，被绝缘胶带覆盖。掀起胶带、抬起黑色压条后才能水平抽出排线。',
    tips: ['排线金手指氧化可用橡皮轻擦，切勿用刀片',
      '走线必须回到原线槽，被压屏轴夹到会出现闪屏横纹',
      '换屏时先断电池再插排线，带电插拔会烧背光保险'],
    explode: [0, 12, -16],
    screwN: [0, 1, 0], screws: [],
    build(c) {
      const fl = c.mat(C.flex, { rough: 0.5 });
      const cn = c.mat(0x2a2f36, { rough: 0.5 });
      c.add(box(3.4, 0.07, 1.6), fl, [2, 1.0, -10.5]);
      c.add(box(1.6, 0.3, 0.8), cn, [2, 1.06, -10.1]);
      c.add(box(1.3, 0.26, 0.7), c.mat(C.gold, { metal: 0.95, rough: 0.25 }), [2, 1.16, -10.9]);
      c.add(box(2.4, 0.04, 1.2), c.mat(0xd8d2c4, { rough: 0.8 }), [-0.4, 1.03, -10.6]);
    }
  },

  /* ===================== 转轴 ===================== */
  {
    id: 'hinge', name: '转轴总成 ×2', en: 'Hinge Assembly', cat: 'hinge',
    color: 0xc9ced6, step: 10, tool: 'PH1 十字螺丝刀', screwLabel: '4 × M2.5×4 扭矩 1.2kgf·cm',
    time: 4, risk: '中', weight: 28, mat: '阻尼转轴 · 150° 开合 · 寿命 3 万次',
    note: '左右转轴独立固定。拆装时务必两人配合或先把屏幕垂直立起，否则阻尼力矩会撬裂 C 面螺柱。',
    tips: ['开合卡顿先清灰上硅油，不要直接紧螺丝', '螺丝扭矩过大会拧裂螺母柱，返修率最高的一项',
      '屏轴侧有屏线穿过，装配前确认线缆未被压到'],
    explode: [0, 20, -13],
    screwN: [0, 1, 0],
    screws: [[-9.6, 1.24, -10.5], [-11.4, 1.24, -10.5], [9.6, 1.24, -10.5], [11.4, 1.24, -10.5]],
    build(c) {
      const mt = c.mat(0x767d86, { metal: 0.92, rough: 0.3 });
      const br = c.mat(0x3a4048, { metal: 0.6, rough: 0.45 });
      [-10.5, 10.5].forEach((x) => {
        c.add(cyl(0.55, 0.55, 4.6, 20), mt, [x, 1.05, -11.15], [0, 0, Math.PI / 2]);
        c.add(cyl(0.36, 0.36, 5.2, 14), br, [x, 1.05, -11.15], [0, 0, Math.PI / 2]);
        c.add(box(4.4, 0.34, 1.4), br, [x, 0.86, -10.5]);
        c.add(box(1.2, 0.7, 1.1), br, [x - 1.4, 0.9, -10.9]);
        c.add(box(1.2, 0.7, 1.1), br, [x + 1.4, 0.9, -10.9]);
      });
    }
  },

  /* ===================== 上盖 A 面（lid 局部坐标） ===================== */
  {
    id: 'lid_shell', name: '上盖 · A 面', en: 'Display Cover / A-side', cat: 'display',
    parent: 'lid', color: 0x8d97a5, step: 11, tool: '热风 + 撬片', screwLabel: '无（卡扣 + 双面胶）',
    time: 10, risk: '高', weight: 168, mat: '整块铝板 CNC · 阳极氧化',
    note: 'A 面与屏组通过一圈卡扣和丁基胶结合，需要 70~80℃ 均匀加热后逐边分离。冷拆会拉断排线、压裂偏光片。',
    tips: ['加热集中在一角会留下色差与变形，务必来回移动',
      '胶残留用除胶剂+无尘布，别用丙酮擦涂层',
      '多数机型此步不在保修范围内，先确认是否需要拆'],
    explode: [0, 0, -14],
    screwN: [0, 0, -1], screws: [],
    build(c) {
      const alu = c.mat(C.alu, { metal: 0.72, rough: 0.32, env: 1.15 });
      const fr = c.mat(C.shellDark, { rough: 0.65, metal: 0.2 });
      c.add(rbox(W, 20.6, 0.5, 0.5), alu, [0, 10.4, -0.42]);
      // 内框（四边，与 A 面留出间隙，避免共面闪烁）
      c.add(box(31.4, 1.1, 0.2), fr, [0, 19.95, 0.05]);
      c.add(box(31.4, 1.3, 0.2), fr, [0, 0.85, 0.05]);
      c.add(box(1.0, 17.8, 0.2), fr, [-15.3, 10.3, 0.05]);
      c.add(box(1.0, 17.8, 0.2), fr, [15.3, 10.3, 0.05]);
      c.add(box(3.6, 0.9, 0.05), c.mat(0xf2f5f8, { emissive: 0x515a66, metal: 0.8, rough: 0.25 }), [0, 15.6, -0.68]);
      for (let i = 0; i < 16; i++) c.add(box(0.45, 0.4, 0.22), c.mat(C.black, { rough: 0.8 }), [-14 + i * 1.87, 10.4, 0.16]);
    }
  },

  /* ===================== 显示模组（lid 局部坐标） ===================== */
  {
    id: 'display_panel', name: '液晶显示模组', en: 'LCD Panel Module', cat: 'display',
    parent: 'lid', color: 0x5ec8f0, step: 11, tool: 'PH0 + 吸盘', screwLabel: '4 × M2×2.5（内框）',
    time: 6, risk: '高', weight: 224, mat: '14″ 2.8K 2880×1800 OLED · 120Hz',
    note: '屏体极薄（约 2.4mm），玻璃基板上任何点状受力都会碎裂。取出时用吸盘吸附边角，或双手托持边框。',
    tips: ['先卸内框 4 颗螺丝，再掀开屏体（背面残留胶）',
      'OLED 屏禁止按压显示区，会留下永久亮斑',
      '屏线接口在左下角，抽出时向右上倾斜',
      '换屏核对：接口 pin 数、固定方式（挂耳/胶带）、分辨率与刷新率'],
    explode: [0, 0, 16],
    screwN: [0, 0, 1],
    screws: [[-14.9, 1.0, 0.74], [14.9, 1.0, 0.74], [-14.9, 19.6, 0.74], [14.9, 19.6, 0.74]],
    build(c) {
      const frame = c.mat(C.black, { rough: 0.55, metal: 0.15 });
      const back = c.mat(0x8d939b, { metal: 0.85, rough: 0.35 });
      c.add(rbox(31.2, 20, 0.3, 0.12), frame, [0, 10.3, 0.55]);
      c.add(box(30, 18.8, 0.12), back, [0, 10.3, 0.28]);
      c.add(pln(29.4, 17.4), c.plain(0xffffff, { map: screenTexture(), toneMapped: false }), [0, 10.5, 0.73], null, { shadow: false });
      c.add(box(29.8, 0.12, 0.04), c.mat(0x2b3038, { rough: 0.4 }), [0, 1.05, 0.73]);
      c.add(box(1.4, 0.5, 0.4), c.mat(0x2a2f36, { rough: 0.5 }), [-13.2, 0.6, 0.42]);
      [[-14.9, 1.0], [14.9, 1.0], [-14.9, 19.6], [14.9, 19.6]].forEach(([x, y]) =>
        c.add(tor(0.34, 0.06, 8, 16), c.mat(C.gold, { metal: 0.95, rough: 0.22 }), [x, y, 0.71], null, { shadow: false }));
    }
  },

  /* ===================== 摄像头（lid 局部坐标） ===================== */
  {
    id: 'camera', name: '摄像头模组', en: 'Camera Module + IR', cat: 'display',
    parent: 'lid', color: 0xb9c0c8, step: 11, tool: '撬片', screwLabel: '无（卡扣 + 双面胶）',
    time: 3, risk: '中', weight: 5, mat: 'FHD 1080p + IR 红外（支持人脸解锁）',
    note: '模组排线仅 4cm，掀起不得超过 20mm。含生物识别组件，更换后需在系统内重新注册人脸。',
    tips: ['排线座在模组上方，先掀压条', '镜头镀膜只能用无尘布，擦出划痕会永久眩光',
      '隐私盖/物理开关的连杆容易漏装'],
    explode: [0, 4, 22],
    screwN: [0, 0, 1], screws: [],
    build(c) {
      const pcb = c.mat(0x16241d, { rough: 0.75 });
      const lens = c.mat(0x0a1420, { rough: 0.1, metal: 0.6, env: 1.4 });
      c.add(box(2.6, 0.6, 0.24), pcb, [0, 19.6, 0.55]);
      c.add(cyl(0.3, 0.26, 0.22, 18), lens, [0, 19.6, 0.72], [Math.PI / 2, 0, 0]);
      c.add(cyl(0.12, 0.12, 0.1, 12), c.mat(0x5ec8f0, { emissive: 0x1a4a60, ei: 2, rough: 0.2 }), [0, 19.6, 0.83], [Math.PI / 2, 0, 0]);
      c.add(cyl(0.16, 0.16, 0.16, 12), c.mat(0x2b3038, { rough: 0.4 }), [1.0, 19.6, 0.72], [Math.PI / 2, 0, 0]);
      c.add(box(0.9, 2.4, 0.06), c.mat(C.flex, { rough: 0.5 }), [0, 18.3, 0.2]);
    }
  }
);

/* ------------------------------ 拆解工序 ------------------------------ */
export const TOTALS = {
  parts: PART_DEFS.length,
  screws: PART_DEFS.reduce((n, d) => n + (d.screws ? d.screws.length : 0), 0),
  minutes: PART_DEFS.reduce((n, d) => n + (d.time || 0), 0)
};

export const STEPS = [
  {
    t: '断电翻面 · 卸底盖螺丝', d: 'STEP 01 · POWER OFF & BACK COVER', pose: 'A',
    parts: ['bottom_cover'],
    body: '先关机、拔电源，用撬片从尾缝起开 12 处卡扣，取下底盖。',
    warn: '翻面前先把屏幕合到接近水平，避免屏轴受力。'
  },
  {
    t: '断开电池 → 卸电池', d: 'STEP 02 · BATTERY', pose: 'A',
    parts: ['battery'],
    body: '撕掉绝缘胶带，垂直拔出电池连接器（先断电！），再卸 4 颗固定螺丝。',
    warn: '电池鼓包、外皮破损时立即停止操作并单独隔离。'
  },
  {
    t: '弹出内存条', d: 'STEP 03 · SO-DIMM', pose: 'A',
    parts: ['ram_a', 'ram_b'],
    body: '无需工具：同时向外掰开两侧金属卡扣，内存自动弹起后斜向抽出。',
    warn: '记下单条时的插槽位置（插槽 1 必须插）。'
  },
  {
    t: '卸 M.2 固态硬盘', d: 'STEP 04 · SSD', pose: 'A',
    parts: ['ssd'],
    body: '卸掉尾部 1 颗固定钉，沿插槽方向水平抽出，抬起角不超过 15°。',
    warn: '拆盘前先关机断电，热插拔会损坏文件系统。'
  },
  {
    t: '无线网卡与天线扣', d: 'STEP 05 · WLAN', pose: 'A',
    parts: ['wlan'],
    body: '用起线棒垂直拔下 2 个天线扣（先 MAIN 后 AUX），再卸 1 颗固定钉。',
    warn: '拽线是网卡报废的第一原因，必须顶住扣子本体拔。'
  },
  {
    t: '按编号松开散热模组', d: 'STEP 06 · COOLING', pose: 'A',
    parts: ['cooling'],
    body: '按 1→4 对角顺序逐圈松开 4 颗弹簧螺丝，断开风扇线，平行取下散热模组。',
    warn: '裸 die 受力不均会崩边；硅脂干涸时先加热再分离。'
  },
  {
    t: '扬声器与右侧 IO 小板', d: 'STEP 07 · SPEAKERS & I/O', pose: 'A',
    parts: ['speakers', 'ioboard'],
    body: '卸 3 颗螺丝（扬声器 2 + IO 板 1），剥离双面胶，抽出 IO 板 FPC 排线。',
    warn: '扬声器线序拍照记录，反接会导致低音相位抵消。'
  },
  {
    t: '取出主板', d: 'STEP 08 · SYSTEM BOARD', pose: 'A',
    parts: ['mainboard'],
    body: '确认所有排线已断开、6 颗螺丝已卸，向尾部倾斜让侧边接口脱出槽位后取板。',
    warn: 'BGA 芯片与散热片可能粘连，切勿硬拽。'
  },
  {
    t: '翻回正面 · 触控板与键盘', d: 'STEP 09 · TOUCHPAD & KEYBOARD', pose: 'B',
    parts: ['touchpad', 'keyboard'],
    body: '把机器翻回正面、屏幕立起。掀开 0.5mm 翻盖座取出两条排线，再分离键盘与触控板。',
    warn: '键盘为热熔铆柱固定，撬开基本不可复原，通常整机更换 C 面。'
  },
  {
    t: '卸掌托 C 面', d: 'STEP 10 · PALMREST', pose: 'B',
    parts: ['topcase'],
    body: '卸 4 颗螺丝，沿四周划开 22 处卡扣，注意天线馈线穿过 C 面的走线孔。',
    warn: '屏轴侧最紧，硬掰会撬裂螺母柱。'
  },
  {
    t: '屏线与转轴', d: 'STEP 11 · eDP CABLE & HINGES', pose: 'B',
    parts: ['edp_cable', 'hinge'],
    body: '掀起绝缘胶带断开 30pin 屏线，卸 4 颗转轴螺丝，屏体保持垂直由另一人托住。',
    warn: '单人拆屏轴极易导致 C 面开裂。'
  },
  {
    t: '显示模组与上盖分离', d: 'STEP 12 · DISPLAY MODULE', pose: 'B',
    parts: ['display_panel', 'lid_shell', 'camera'],
    body: '卸内框 4 颗螺丝，吸盘取出屏体；加热分离 A 面卡扣，最后撬出摄像头模组。',
    warn: 'OLED 屏禁止按压显示区，点状受力即碎裂/亮斑。'
  },
  {
    t: '拆解完成 · 清点与复装', d: 'STEP 13 · DONE', pose: 'B',
    parts: [],
    body: `${TOTALS.parts} 个部件、${TOTALS.screws} 颗螺丝已全部卸下。按相反顺序复装，扭矩与线序以本页面标注为准。`,
    warn: '复装后先不装底盖，接电源测试开机与键盘/屏幕功能，再合盖。'
  }
];

export function buildPart(def) {
  const c = context();
  def.build(c);
  c.group.name = def.id;
  return c;
}
