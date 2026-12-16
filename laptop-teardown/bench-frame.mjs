/* bench-frame.mjs — 量一下本页在无头浏览器里"逐帧截图"的真实速度，用来决定成片分辨率/帧率/时长
 *   node laptop-teardown/bench-frame.mjs [--gpu]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const GPU = process.argv.includes('--gpu');
const PORT = 9411, SRV = 5411;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn(process.execPath, ['-e', `
const http=require('http'),fs=require('fs'),path=require('path');const root=${JSON.stringify(here)};
const type={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.json':'application/json'};
http.createServer((q,s)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';const f=path.join(root,p);
fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);s.end();return}s.writeHead(200,{'content-type':type[path.extname(f)]||'text/plain'});s.end(d)})}).listen(${SRV},'127.0.0.1');`], { stdio: 'ignore' });
await sleep(500);

const profile = fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'ltd-bench-'));
const args = [`--headless=new`, `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--hide-scrollbars', '--window-size=1280,720', 'about:blank'];
if (GPU) args.push('--use-angle=d3d11');
else args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
const chrome = spawn(exe, args, { stdio: 'ignore' });

let tp = null;
for (let i = 0; i < 80 && !tp; i++) {
  try { const j = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); tp = j.find((t) => t.type === 'page'); } catch {}
  if (!tp) await sleep(250);
}
if (!tp) { console.log('浏览器未就绪'); process.exit(2); }
const ws = new WebSocket(tp.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let mid = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); p(m.result); } };
const send = (method, params = {}) => new Promise((r) => { const id = ++mid; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: `http://127.0.0.1:${SRV}/index.html` });
await sleep(4000);
const gpuName = await send('Runtime.evaluate', {
  expression: `(()=>{const c=document.createElement('canvas');const g=c.getContext('webgl2');if(!g)return 'none';
    const x=g.getExtension('WEBGL_debug_renderer_info');return x?g.getParameter(x.UNMASKED_RENDERER_WEBGL):g.getParameter(g.VERSION);})()`,
  returnByValue: true
}).then((r) => r.result.value);
console.log(`模式: ${GPU ? '--use-angle=d3d11 (尝试真 GPU)' : 'swiftshader (软件渲染)'}`);
console.log(`GL_RENDERER: ${gpuName}`);

/* 固定一个有代表性的画面：爆炸 55% + 透视，然后连续截图 */
await send('Runtime.evaluate', { expression: `window.__LTD && (window.__LTD.doAct('help-close'), window.__LTD.state.explode=0.55, window.__LTD.doAct('toggle','xray'))` });
await sleep(1500);
const N = 8;
const t0 = Date.now();
let bytes = 0;
for (let i = 0; i < N; i++) {
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
  bytes += data.length;
  await send('Runtime.evaluate', { expression: `window.__LTD.state.spin=true` });
}
const ms = (Date.now() - t0) / N;
console.log(`逐帧抓取: ${ms.toFixed(0)} ms/帧 → ${(1000 / ms).toFixed(2)} fps（1280×720，含 CDP 往返）`);
console.log(`平均 ${(bytes / N / 1024).toFixed(0)} KB/帧；90 秒 @24fps = 2160 帧 ≈ ${((2160 * ms) / 60000).toFixed(1)} 分钟`);
console.log(`       60 秒 @24fps = 1440 帧 ≈ ${((1440 * ms) / 60000).toFixed(1)} 分钟；45 秒 @20fps = 900 帧 ≈ ${((900 * ms) / 60000).toFixed(1)} 分钟`);
ws.close(); chrome.kill(); srv.kill();
