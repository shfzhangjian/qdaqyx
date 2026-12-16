/* headless 校验：把 parts.js 在 node 里跑一遍
 * 依赖解析用仓库内置副本 vendor/three（不用联网、不用装 node_modules）：
 * 在临时目录搭一个 node_modules/three 的最小外壳，再 import 复制过去的 parts.mjs。 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));   // laptop-teardown/
const vendor = path.join(here, 'vendor/three');
if (!fs.existsSync(vendor)) { console.error('× 缺少内置副本 ' + vendor); process.exit(2); }

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'ltd-model-'));
const NM = path.join(T, 'node_modules/three');
for (const rel of ['build/three.module.js', 'examples/jsm/geometries/RoundedBoxGeometry.js']) {
  const dst = path.join(NM, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(vendor, rel), dst);
}
fs.writeFileSync(path.join(NM, 'package.json'), JSON.stringify({
  name: 'three', version: '0.160.0', type: 'module',
  exports: { '.': './build/three.module.js', './addons/*': './examples/jsm/*' }
}));
fs.copyFileSync(path.join(here, 'js/parts.js'), path.join(T, 'parts.mjs'));

// 最小 DOM 替身：只需要 canvas 2d 上下文
const ctx2d = new Proxy({}, { get: (o, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const THREE = await import(pathToFileURL(path.join(NM, 'build/three.module.js')).href);
const { PART_DEFS, STEPS, CATS, buildPart } = await import(pathToFileURL(path.join(T, 'parts.mjs')).href);

let fail = 0;
const bad = (m) => { console.log('  ✗ ' + m); fail++; };
const ok = (m) => console.log('  ✓ ' + m);

/* 1. 定义完整性 */
const REQUIRED = ['id', 'name', 'en', 'cat', 'color', 'step', 'tool', 'screwLabel', 'time', 'risk', 'weight', 'mat', 'note', 'tips', 'explode', 'build'];
const ids = new Set();
for (const d of PART_DEFS) {
  if (ids.has(d.id)) bad(`重复 id: ${d.id}`);
  ids.add(d.id);
  REQUIRED.forEach((k) => { if (d[k] === undefined) bad(`${d.id} 缺字段 ${k}`); });
  if (!CATS[d.cat]) bad(`${d.id} 未知分类 ${d.cat}`);
  if (!Array.isArray(d.screws)) bad(`${d.id} screws 非数组`);
  if (d.screws.length && !d.screwN) bad(`${d.id} 有螺丝但缺 screwN`);
  if (d.risk && !['低', '中', '高'].includes(d.risk)) bad(`${d.id} 风险等级异常: ${d.risk}`);
}
ok(`零件定义 ${PART_DEFS.length} 个，字段与分类完整`);

/* 2. 工序引用 */
STEPS.forEach((s, i) => s.parts.forEach((id) => { if (!ids.has(id)) bad(`STEP ${i + 1} 引用未知零件 ${id}`); }));
PART_DEFS.forEach((d) => { if (!(d.step >= 0 && d.step < STEPS.length)) bad(`${d.id} step=${d.step} 越界`); });
const orphan = PART_DEFS.filter((d) => !STEPS.some((s) => s.parts.includes(d.id)));
if (orphan.length) bad('没有归属工序的零件: ' + orphan.map((d) => d.id).join(','));
if (STEPS[STEPS.length - 1].parts.length) bad('末道工序应为清点步骤（无零件）');
const firstUnused = [...ids].filter((id) => !STEPS.flatMap((s) => s.parts).includes(id));
if (firstUnused.length) bad('零件未出现在任何工序: ' + firstUnused.join(','));
ok(`工序 ${STEPS.length} 步，零件—工序映射完整（每步 pose=${[...new Set(STEPS.map((s) => s.pose))].join('/')}）`);

/* 3. 几何 */
const root = new THREE.Group();
const box = new THREE.Box3();
let tri = 0, meshCount = 0, nanCount = 0;
const screwTotal = PART_DEFS.reduce((n, d) => n + d.screws.length, 0);
for (const d of PART_DEFS) {
  const built = buildPart(d);
  root.add(built.group);
  root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(built.group);
  if (!isFinite(bb.min.x)) bad(`${d.id} 包围盒为空`);
  let mc = 0;
  built.group.traverse((o) => {
    if (!o.isMesh) return;
    mc++; meshCount++;
    const pos = o.geometry.attributes.position;
    tri += (o.geometry.index ? o.geometry.index.count : pos.count) / 3;
    for (let i = 0; i < pos.array.length; i += 3) {
      if (!isFinite(pos.array[i]) || !isFinite(pos.array[i + 1]) || !isFinite(pos.array[i + 2])) { nanCount++; break; }
    }
  });
  if (!mc) bad(`${d.id} 没有任何网格`);
  const size = bb.getSize(new THREE.Vector3());
  if (size.x > 40 || size.y > 30 || size.z > 30) bad(`${d.id} 尺寸异常 ${size.toArray().map((v) => v.toFixed(1))}`);
  // 螺丝落点必须落在零件包围盒附近（放样坐标错误的兜底检查）
  d.screws.forEach((s, i) => {
    const p = new THREE.Vector3(s[0], s[1], s[2]).add(built.group.position);
    const cl = p.clone().clamp(bb.min, bb.max);
    if (cl.distanceTo(p) > 1.2) bad(`${d.id} 第 ${i + 1} 颗螺丝 ${s.join(',')} 距零件表面 ${cl.distanceTo(p).toFixed(1)}cm`);
  });
  console.log(`  · ${d.id.padEnd(14)} ${String(mc).padStart(3)} mesh  size ${size.x.toFixed(1)}×${size.y.toFixed(1)}×${size.z.toFixed(1)}  y[${bb.min.y.toFixed(1)},${bb.max.y.toFixed(1)}] z[${bb.min.z.toFixed(1)},${bb.max.z.toFixed(1)}]`);
}
if (nanCount) bad(`${nanCount} 个网格存在 NaN 顶点`);
else ok(`几何构建通过：${meshCount} 网格 / ${tri.toFixed(0)} 三角面 / ${screwTotal} 颗螺丝 / 无 NaN`);

/* 4. 整机包围盒 + 零件互不穿插（同层级粗查） */
root.updateMatrixWorld(true);
box.setFromObject(root);
const total = box.getSize(new THREE.Vector3());
console.log(`  整机包围盒 ${total.x.toFixed(1)}×${total.y.toFixed(1)}×${total.z.toFixed(1)} @ y[${box.min.y.toFixed(2)},${box.max.y.toFixed(2)}] z[${box.min.z.toFixed(2)},${box.max.z.toFixed(2)}]`);
if (total.x > 36 || total.z > 28) bad('整机尺寸超出预期（应有零件飘出机身）');

const aabb = new Map();
PART_DEFS.forEach((d) => {
  const g = root.getObjectByName(d.id);
  aabb.set(d.id, new THREE.Box3().setFromObject(g));
});
const LID = ['lid_shell', 'display_panel', 'camera'];
const pairs = [];
for (let i = 0; i < PART_DEFS.length; i++) {
  for (let j = i + 1; j < PART_DEFS.length; j++) {
    const a = PART_DEFS[i], b = PART_DEFS[j];
    if (LID.includes(a.id) !== LID.includes(b.id)) continue;         // 上盖零件与机身不比对
    if (Math.abs(a.step - b.step) === 0 && a.id.replace(/_[ab]$/, '') === b.id.replace(/_[ab]$/, '')) continue;
    if (a.parent === 'lid' || b.parent === 'lid') continue;
    if (a.cat === 'wire' || b.cat === 'wire') continue;
    const A = aabb.get(a.id), B = aabb.get(b.id);
    const ov = A.intersect(B, new THREE.Box3());
    if (ov.isEmpty()) continue;
    const s = ov.getSize(new THREE.Vector3());
    const v = s.x * s.y * s.z;
    if (v > 18) pairs.push(`${a.id} × ${b.id} = ${v.toFixed(0)}cm³`);
  }
}
if (pairs.length) console.log('  ! AABB 重叠偏大（外观件互相嵌套可接受，需人工确认）:\n    ' + pairs.join('\n    '));
else ok('零件 AABB 无异常重叠');

console.log(fail ? `\n✗ 失败 ${fail} 项` : '\n✓ 全部通过');
fs.rmSync(T, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
