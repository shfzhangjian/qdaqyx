/* ==========================================================================
 * test-browser.mjs — 无头浏览器冒烟检查（CDP，零依赖）
 *
 *   node laptop-teardown/test-browser.mjs
 *
 * 流程：build-standalone → 临时静态服务 → Chrome/Edge headless(SwiftShader WebGL)
 *       → 打开 index.html / standalone.html，抓控制台错误，跑交互脚本，输出 PNG 预览。
 * 软渲染帧率低，动画按帧推进，所以统一用 waitFor 轮询而不是固定 sleep。
 * 退出码非 0 表示存在失败项。预览图输出到 laptop-teardown/preview/。
 * ========================================================================== */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, 'preview');
fs.mkdirSync(outDir, { recursive: true });
const PORT = Number(process.env.LTD_PORT || 9333);
const SRV = Number(process.env.LTD_SRV || 5199);

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
];
const exe = BROWSERS.find((p) => fs.existsSync(p));
if (!exe) { console.error('× 未找到 Chrome/Edge，无法做浏览器检查'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

/* ---------- 1. 单文件版 ---------- */
const build = spawn(process.execPath, [path.join(here, 'build-standalone.mjs')], { stdio: 'inherit' });
await new Promise((r) => build.on('exit', r));

/* ---------- 2. 静态服务（root = laptop-teardown/）---------- */
const localSrv = spawn(process.execPath, ['-e', `
const http=require('http'),fs=require('fs'),path=require('path');
const root=${JSON.stringify(here)};
const type={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.png':'image/png'};
http.createServer((q,s)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';
 const f=path.join(root,p);fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);s.end('404');return}
 s.writeHead(200,{'content-type':type[path.extname(f)]||'application/octet-stream'});s.end(d)})}).listen(${SRV},'127.0.0.1');`], { stdio: 'ignore' });
await sleep(600);

/* ---------- 3. 浏览器 + CDP ---------- */
const profile = fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'ltd-chrome-'));
const chrome = spawn(exe, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu-sandbox', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--hide-scrollbars', '--window-size=1600,940', 'about:blank'
], { stdio: 'ignore' });

async function pageTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const j = await r.json();
      const p = j.find((t) => t.type === 'page');
      if (p) return p;
    } catch {}
    await sleep(250);
  }
  throw new Error('DevTools 端口未就绪');
}
const t = await pageTarget();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

let mid = 0;
const pending = new Map();
const errors = [], warns = [], requests = [];
const LOCAL = /^(file:|data:|blob:|http:\/\/(127\.0\.0\.1|localhost):)/i;
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); return; }
  if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('CON ' + m.params.args.map((a) => a.description || a.value).join(' '));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'warning') warns.push(m.params.args.map((a) => a.description || a.value).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'warning') warns.push(m.params.entry.text);
};
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++mid; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) { errors.push('EVAL ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return null; }
  return r.result.value;
};
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const f = path.join(outDir, name + '.png');
  fs.writeFileSync(f, Buffer.from(data, 'base64'));
  log('  · 预览 → ' + path.relative(here, f));
};
const dump = (tag = '') => {
  if (!errors.length) return;
  console.log('  ! 页面错误 ' + errors.length + ' 条' + tag + ':');
  [...new Set(errors)].slice(0, 8).forEach((e) => console.log('     ' + e.slice(0, 300)));
};

await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Network.enable');

async function open(url, waitMs = 2500) {
  await send('Page.navigate', { url });
  await sleep(waitMs);
  await waitFor('!!window.__LTD_READY', '脚本就绪', 20000);
  await ev(`window.__LTD && window.__LTD.doAct('help-close')`);   // 关掉首屏帮助遮罩
  await sleep(400);
}
async function waitFor(expr, label, ms = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await ev(expr)) return true;
    await sleep(200);
  }
  log(`  · 等待超时：${label} (${expr})`);
  return false;
}
const webglInfo = () => ev(`(()=>{const c=document.createElement('canvas');const g=c.getContext('webgl2')||c.getContext('webgl');
  return g ? g.getParameter(g.VERSION)+' | '+(g.getExtension('WEBGL_debug_renderer_info')?g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL):'') : 'NO WEBGL';})()`);
const pixelStats = () => ev(`(()=>{const c=document.querySelector('#stage canvas');if(!c)return '{}';
  const t=document.createElement('canvas');t.width=240;t.height=140;const x=t.getContext('2d');
  x.drawImage(c,0,0,240,140);const d=x.getImageData(0,0,240,140).data;const n=d.length/4;
  let ink=0,sum=0,mn=255,mx=0;
  for(let i=0;i<d.length;i+=4){const v=(d[i]+d[i+1]+d[i+2])/3;if(d[i+3]>8)ink++;sum+=v;mn=Math.min(mn,v);mx=Math.max(mx,v);}
  return JSON.stringify({w:c.width,h:c.height,ink:+(ink/n*100).toFixed(1),mean:+(sum/n).toFixed(1),range:mx-mn});})()`);

let fail = 0;
const check = (label, cond, extra = '') => { log((cond ? '  ✓ ' : '  ✗ ') + label + (extra ? '  ' + extra : '')); if (!cond) fail++; };
const jparse = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };
/** 可见标注条数（CSS2DRenderer 只切 display，不会把元素移出 DOM，所以不能直接数节点） */
const VIS_LBL = "[...document.querySelectorAll('#labels .lbl')].filter(e=>e.style.display!=='none').length";
/** 直接读一块帧缓冲区域的平均亮度：透视/剖切这类半透明效果用 drawImage 采样会被背景 alpha 稀释 */
const READ_LUM = (x0, y0, w, h) => `(()=>{const c=document.querySelector('#stage canvas');const g=c.getContext('webgl2')||c.getContext('webgl');
  if(!g)return '{}';const buf=new Uint8Array(${w}*${h}*4);g.readPixels(${x0},${y0},${w},${h},g.RGBA,g.UNSIGNED_BYTE,buf);
  let sum=0,ink=0;for(let i=0;i<buf.length;i+=4){const v=(buf[i]+buf[i+1]+buf[i+2])/3;sum+=v;if(buf[i+3]>8)ink++;}
  const n=buf.length/4;return JSON.stringify({mean:+(sum/n).toFixed(1),ink:+(ink/n*100).toFixed(1)});})()`;

/* ================= 用例 A：模块化 index.html ================= */
log('\n[A] http:// 模块化版本 index.html');
requests.length = 0;
await open(`http://127.0.0.1:${SRV}/index.html`);
const extA = [...new Set(requests.filter((u) => !LOCAL.test(u)))];
log('  · 外部请求: ' + (extA.length ? extA.join(' | ') : '无（three.js 走仓库内置副本）'));
check('index.html 不依赖外网', extA.length === 0, extA.slice(0, 2).join(' '));
log('  · WebGL: ' + await webglInfo());
check('three.js 初始化完成（window.__LTD_READY）', await ev('!!window.__LTD_READY'));
const pxi = jparse(await pixelStats());
log('  · 像素: ' + JSON.stringify(pxi));
check('画布尺寸有效', pxi.w > 100 && pxi.h > 100, pxi.w + '×' + pxi.h);
check('视口已绘制几何体（非空白）', pxi.ink > 3 && pxi.range > 30, 'ink ' + pxi.ink + '% / contrast ' + pxi.range);
const st = jparse(await ev('JSON.stringify(window.__LTD.stats())'));
log('  · 状态: ' + JSON.stringify(st));
check('零件 18 / 螺丝 42 装配正确', st.parts === 18 && st.screws === 42, JSON.stringify(st));
check('零件清单已渲染', (await ev(`document.querySelectorAll('.pitem').length`)) >= 18);
check('步骤时间轴 13 个节点', (await ev(`document.querySelectorAll('.chip').length`)) === 13);
check('标注图层已挂载（CSS2DRenderer）', (await ev(`!!document.querySelector('#labels > div')`)) === true);
check('装配状态自动收拢标注（不堆叠）', (await ev(VIS_LBL)) === 0);
check('启动遮罩已关闭', await ev(`document.getElementById('boot').classList.contains('hidden')||getComputedStyle(document.getElementById('boot')).opacity==='0'`));
await shot('a-free-iso');

await ev(`window.__LTD.doAct('anim','explode')`);
await waitFor('window.__LTD.state.explode>0.985', '爆炸动画');
check('爆炸滑杆跟随到 100%', (+await ev('document.getElementById("explodeRange").value')) >= 99);
check('爆炸后 18 条标注全部铺开', (await ev(VIS_LBL)) >= 18, await ev(VIS_LBL));
await shot('b-exploded');
await ev(`window.__LTD.doAct('toggle','xray',document.querySelector('[data-arg="xray"]'));window.__LTD.select('cooling')`);
await waitFor(`window.__LTD.state.xray===true && window.__LTD.state.selected==='cooling'`, '透视+选中');
await sleep(700);
await shot('c-xray-select');
check('信息卡显示所选零件内容', await ev(`(()=>{const c=document.querySelector('#info .card');return !!c&&c.innerText.indexOf('散热')>=0;})()`));
await ev(`window.__LTD.doAct('toggle','xray',document.querySelector('[data-arg="xray"]'))`);
await waitFor('window.__LTD.state.xray===false', '关闭透视');
await sleep(600);
const lumNoCut = jparse(await ev(READ_LUM(120, 120, 520, 320)));
await ev(`window.__LTD.doAct('toggle','clip',document.querySelector('[data-arg="clip"]'))`);
await waitFor('window.__LTD.state.clip===true && window.__LTD.state.clipPos===0', '剖切开关');
check('剖切面已挂到零件材质', await ev(`window.__LTD.parts.get('battery').mats[0].clippingPlanes?.length===1`));
await sleep(900);
const lumCut = jparse(await ev(READ_LUM(120, 120, 520, 320)));
log(`  · 剖切前后帧缓冲亮度: ${lumNoCut.mean} → ${lumCut.mean}`);
check('剖切生效（帧缓冲显著变化）', Math.abs(lumCut.mean - lumNoCut.mean) > 3, JSON.stringify(lumNoCut) + ' → ' + JSON.stringify(lumCut));
await sleep(600);
await shot('c2-section-clip');
await ev(`window.__LTD.doAct('reset')`);
await waitFor('window.__LTD.state.explode<0.02&&window.__LTD.state.clip===false&&window.__LTD.state.xray===false', '重置视图');
await ev(`window.__LTD.select('battery')`);
await waitFor(`${VIS_LBL}===1`, '选中件显示标注');
check('装配状态只显示选中零件的标注', (await ev(VIS_LBL)) === 1);
await shot('c3-selected-label');
await ev(`window.__LTD.select(null)`); await sleep(400);

/* ================= 用例 B：引导拆解 ================= */
log('\n[B] 引导拆解流程');
await ev(`window.__LTD.state.auto=false; window.__LTD.setMode('guide')`);
await waitFor(`window.__LTD.state.mode==='guide'&&window.__LTD.state.poseK>0.99`, '进入引导并翻面到位', 25000);
await sleep(900);
await shot('d-guide-step1');
check('进入引导模式', await ev(`window.__LTD.state.mode`) === 'guide');
check('STEP01 自动切到底部朝上工位', await ev(`window.__LTD.state.pose`) === 'A');
check('底盖 11 个孔位高亮可点', await ev(`window.__LTD.parts.get('bottom_cover').screws.filter(s=>s.ring.visible).length`) === 11);
await ev(`(()=>{window.__LTD.parts.get('bottom_cover').screws.forEach(s=>window.__LTD.unscrew(s));})()`);
await waitFor(`window.__LTD.parts.get('bottom_cover').screws.every(s=>s.removed)`, '拧下 11 颗');
check('拧完 11 颗后底盖可取下', await ev(`window.__LTD.parts.get('bottom_cover').screws.every(s=>s.removed)`));
await ev(`window.__LTD.setRemoved(window.__LTD.parts.get('bottom_cover'),true)`);
await waitFor(`window.__LTD.parts.get('bottom_cover').fly>0.98`, '底盖分离动画');
await shot('e-guide-step1');
await ev(`window.__LTD.doAct('step','1')`);
await waitFor(`window.__LTD.state.step===1`, '推进到 STEP02');
await sleep(700);
const st2 = jparse(await ev('JSON.stringify(window.__LTD.stats())'));
log('  · 进度: ' + JSON.stringify(st2));
check('STEP02 已卸 1 件 / 11 钉', st2.step === 1 && st2.removed === 1 && st2.out === 11, JSON.stringify(st2));
check('STEP02 目标零件 = 电池', await ev(`window.__LTD.STEPS[window.__LTD.state.step].parts.join()`) === 'battery');
check('非本步零件被淡化', await ev(`window.__LTD.parts.get('keyboard').mats.every(m=>m.opacity<0.2)`));
await ev(`window.__LTD.doAct('complete')`);
await waitFor(`window.__LTD.stats().removed===18`, '一键拆完', 25000);
const st3 = jparse(await ev('JSON.stringify(window.__LTD.stats())'));
check('一键拆完：18 件 / 42 钉', st3.removed === 18 && st3.out === st3.screws, JSON.stringify(st3));
await ev(`window.__LTD.goStep(11)`);
await waitFor(`window.__LTD.state.step===11&&window.__LTD.state.poseK<0.01`, 'STEP12 正面工位', 25000);
await sleep(1000);
await shot('f-guide-display');
await ev(`window.__LTD.doAct('rebuild')`);
await waitFor(`window.__LTD.stats().removed===0`, '一键复装', 25000);
const st4 = jparse(await ev('JSON.stringify(window.__LTD.stats())'));
check('一键复装回到初始状态', st4.removed === 0 && st4.out === 0, JSON.stringify(st4));

/* ================= 用例 C：单文件版 file:// ================= */
log('\n[C] file:// 单文件版 standalone.html');
errors.length = 0; warns.length = 0; requests.length = 0;
await open('file:///' + path.join(here, 'standalone.html').replace(/\\/g, '/'), 2500);
check('单文件版在 file:// 下可用', await ev('!!window.__LTD_READY'));
const extC = [...new Set(requests.filter((u) => !LOCAL.test(u)))];
log('  · 外部请求: ' + (extC.length ? extC.join(' | ') : '无（零外部依赖）'));
check('单文件版零外部请求（断网可用）', extC.length === 0, extC.slice(0, 2).join(' '));
check('单文件版场景已绘制', await ev(`!!(window.__LTD && window.__LTD.parts.size===18 && document.querySelector('#stage canvas'))`));
log('  · 依赖来源: ' + await ev(`((document.querySelector('#boot p')||{}).textContent||'').trim()`));
log('  · boot 文案: ' + await ev(`((document.getElementById('boot')||{}).innerText||'').replace(/\\s+/g,' ').slice(0,180)`));
log('  · three 是否已加载: ' + await ev(`!!(window.__LTD_CDN && window.__LTD_CDN.base)`));
dump('（单文件版）');
await ev(`window.__LTD && window.__LTD.doAct('anim','explode')`);
await waitFor('window.__LTD && window.__LTD.state.explode>0.985', '单文件版爆炸动画', 20000);
await shot('g-standalone');

dump();
log('\n' + (errors.length ? `✗ 控制台/页面错误 ${errors.length} 条` : '✓ 无控制台错误与未捕获异常'));
[...new Set(errors)].slice(0, 12).forEach((e) => log('   ! ' + e.slice(0, 260)));
if (errors.length) fail += 1;
[...new Set(warns)].slice(0, 6).forEach((w) => log('   ~ warn: ' + w.slice(0, 150)));

/* 用例 D：仓库自带静态服务（README 记录的打开方式） */
log('\n[D] node serve.mjs（仓库根目录 5173）');
const repoRoot = path.resolve(here, '..');
const repoSrv = spawn(process.execPath, [path.join(repoRoot, 'serve.mjs')], { cwd: repoRoot, stdio: 'ignore' });
let serveOk = false;
for (let i = 0; i < 30; i++) {
  try { const r = await fetch(`http://127.0.0.1:5173/laptop-teardown/index.html`); if (r.ok) { serveOk = true; break; } } catch {}
  await sleep(250);
}
check('serve.mjs 返回 laptop-teardown/index.html 200', serveOk);
if (serveOk) {
  errors.length = 0; requests.length = 0;
  await open('http://127.0.0.1:5173/laptop-teardown/index.html', 2500);
  check('经 serve.mjs 正常渲染', await ev('!!window.__LTD_READY') && (await ev(`window.__LTD.parts.size`)) === 18);
  check('serve.mjs 路径下同样零外部请求', [...new Set(requests.filter((u) => !LOCAL.test(u)))].length === 0,
    [...new Set(requests.filter((u) => !LOCAL.test(u)))].slice(0, 2).join(' '));
  const pxr = jparse(await pixelStats());
  check('serve.mjs 路径已绘制几何体', pxr.ink > 3 && pxr.range > 30, JSON.stringify(pxr));
  await shot('h-serve-5173');
  dump('（serve.mjs）');
  if (errors.length) fail += 1;
}
repoSrv.kill();

ws.close(); chrome.kill(); localSrv.kill();
log(fail ? `\n✗ 浏览器检查失败 ${fail} 项` : '\n✓ 浏览器检查全部通过');
process.exit(fail ? 1 : 0);
