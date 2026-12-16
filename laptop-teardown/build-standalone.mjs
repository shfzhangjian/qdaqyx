/* ==========================================================================
 * build-standalone.mjs — 生成单文件版 standalone.html
 *
 *   node laptop-teardown/build-standalone.mjs          # 离线版（默认）
 *   node laptop-teardown/build-standalone.mjs --cdn    # 改为 CDN 引用，体积约 120KB
 *
 * 默认把 vendor/three（仓库内置的 three r160 副本）一并内联，产出的
 * standalone.html 不请求任何外部地址：双击即可打开，断网也能跑。
 *
 * 为什么要单文件版：浏览器禁止 file:// 页面加载外部 ES 模块文件（CORS），
 * 所以 index.html 必须走本地 HTTP；而把所有脚本内联成一个普通 <script>
 * 就没有跨源取模块的问题。源码以 index.html + styles.css + js/ 为准，
 * 本脚本只做机械合并（去 import / 去 export / 包一层作用域），不改逻辑。
 * ========================================================================== */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(resolve(here, p), 'utf8').replace(/\r\n/g, '\n');
const USE_CDN = process.argv.includes('--cdn');
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.160.0';

/* ---------------- 本地模块合并（parts.js / app.js） ---------------- */
const IMPORT_RE = /^[ \t]*import[ \t]+(?<spec>[\s\S]*?)[ \t]*from[ \t]+['"](?<src>[^'"]+)['"];?[ \t]*$/gm;
function collect(code) {
  const imports = [], localAliases = [];
  const body = code.replace(IMPORT_RE, (_m, ...rest) => {
    const { spec, src } = rest[rest.length - 1];
    if (src.startsWith('.')) {
      // 同一作用域：只需为改名导入补别名
      const named = spec.match(/\{([^}]*)\}/);
      if (named) named[1].split(',').map((s) => s.trim()).filter(Boolean).forEach((entry) => {
        const pair = entry.split(/\s+as\s+/);
        if (pair.length === 2) localAliases.push(`const ${pair[1].trim()} = ${pair[0].trim()};`);
      });
    } else {
      imports.push(`import ${spec.replace(/\s+/g, ' ').trim()} from '${src}';`);
    }
    return '';
  });
  return {
    imports: [...new Set(imports)],
    aliases: [...new Set(localAliases)],
    body: body.replace(/^[ \t]*export[ \t]+(?=(const|let|var|function|class)\b)/gm, '')
  };
}

/* ---------------- three 内置副本 → 普通脚本写法 ---------------- */
const ADDONS = [
  ['examples/jsm/controls/OrbitControls.js', ['OrbitControls']],
  ['examples/jsm/renderers/CSS2DRenderer.js', ['CSS2DRenderer', 'CSS2DObject']],
  ['examples/jsm/environments/RoomEnvironment.js', ['RoomEnvironment']],
  ['examples/jsm/geometries/RoundedBoxGeometry.js', ['RoundedBoxGeometry']]
];
function threeCoreScript() {
  const src = read('vendor/three/build/three.module.js');
  const m = src.match(/^export\s*\{([\s\S]*?)\};[ \t]*$/m);
  if (!m) throw new Error('未找到 three.module.js 的导出表，内置副本可能已变更');
  const total = (src.match(/^export\b/gm) || []).length;
  if (total !== 1) throw new Error(`three.module.js 有 ${total} 处顶层 export，转换脚本需要跟进`);
  const entries = m[1].split(',').map((s) => s.trim()).filter(Boolean)
    .map((e) => { const p = e.split(/\s+as\s+/); return p.length === 2 ? `${p[0]}: ${p[1]}` : e; });
  return {
    code: src.replace(m[0], () => `const THREE = {\n  ${entries.join(',\n  ')}\n};`),
    count: entries.length
  };
}
function addonScript(rel, names) {
  let s = read('vendor/three/' + rel);
  s = s.replace(/^[ \t]*import\s*\{[^}]*\}\s*from\s*['"]three['"];?[ \t]*$/gm, '');
  const left = s.match(/^[ \t]*import\b[^\n]*$/gm);
  if (left) throw new Error(`${rel} 存在未处理的 import：${left.join(' | ')}`);
  const exp = s.match(/^[ \t]*export\s*\{([^}]*)\};[ \t]*$/m);
  if (!exp) throw new Error(`${rel} 未找到具名导出表`);
  s = s.replace(exp[0], () => `return { ${exp[1].trim()} };`);
  return `const { ${names.join(', ')} } = (function () {\n${s}\n})();`;
}

/* ---------------- 组装 ---------------- */
const parts = collect(read('js/parts.js'));
const app = collect(read('js/app.js'));
const aliases = [...new Set([...parts.aliases, ...app.aliases])];
const css = read('styles.css');
const core = USE_CDN ? null : threeCoreScript();
const banner = `单文件版 · 生成于 ${new Date().toISOString()} · 请勿直接编辑；修改 index.html / styles.css / js/*.js 后重新运行 build-standalone.mjs。` +
  (USE_CDN ? ' three.js 走 CDN，需要外网。' : ' three.js r160 (MIT) 内置副本，本文件不请求任何外部地址。');

const appBlock = `${parts.body.trim()}\n\n/* 合并后的改名别名（必须在 parts 之后，避免 TDZ） */\n${aliases.join('\n')}\n\n${app.body.trim()}`;
const scriptTag = USE_CDN
  ? `<script type="module">\n/* ${banner} */\n${[...new Set([...parts.imports, ...app.imports])].join('\n')}\n${appBlock}\n<\/script>`
  : `<script>\n/* ${banner} */\n(function () {\n'use strict';\n${core.code}\n\n/* ===== three addons ===== */\n${ADDONS.map(([f, n]) => addonScript(f, n)).join('\n\n')}\n\n/* ===== 应用：parts.js + app.js ===== */\n(function () {\n${appBlock}\n})();\n})();\n<\/script>`;

/* 注意：replace 的替换串里 $' / $` / $& 会被当成捕获替换！全部用函数形式规避 */
let html = read('index.html')
  .replace('<link rel="stylesheet" href="./styles.css" />', () => '<style>\n' + css.trim() + '\n</style>')
  .replace(/<!-- CDN-BOOTSTRAP:START[\s\S]*?CDN-BOOTSTRAP:END -->/g, () => (USE_CDN
    ? `<script>\n/* three.js 走 CDN（需要外网） */\n(function(){var b=${JSON.stringify(CDN)};var s=document.createElement('script');s.type='importmap';s.textContent=JSON.stringify({imports:{three:b+'/build/three.module.js','three/addons/':b+'/examples/jsm/'}});document.head.appendChild(s);})();\n<\/script>`
    : ''))
  .replace('<script type="module" src="./js/app.js"></script>', () => scriptTag);

if (html.includes('./js/app.js') || html.includes('./styles.css')) {
  console.error('× 合并失败：index.html 结构已变化，请检查占位标签');
  process.exit(1);
}
if (!html.includes(scriptTag)) {
  console.error('× 替换未原样插入（替换串里的 $ 被当成了捕获引用）');
  process.exit(1);
}
// 内联脚本里出现 </script 或 <!-- 会提前终止脚本块，必须挡在门外
const CLOSE = '</scr' + 'ipt>';
const inner = scriptTag.slice(0, scriptTag.lastIndexOf(CLOSE));
if (inner.includes(CLOSE) || inner.includes('<!--')) {
  console.error('× 源码含 </script 或 <!-- 片段，内联会截断脚本块，请先处理');
  process.exit(1);
}
/* 语法自检：new Function 只编译不执行，可抓出重名声明 / 语法错误 */
if (!USE_CDN) {
  try { new Function(inner.slice(inner.indexOf('\n'))); }
  catch (e) { console.error('× 内联脚本语法自检失败：' + e.message); process.exit(1); }
}
if (!USE_CDN && /(?:src|href)\s*=\s*["']https?:/i.test(html)) {
  console.error('× 离线版产物里仍有外部地址'); process.exit(1);
}
writeFileSync(join(here, 'standalone.html'), html, 'utf8');
console.log(`✓ standalone.html ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB · ` +
  (USE_CDN ? 'CDN 版（需外网）' : `离线版（零外部请求，three 导出 ${core.count} 个符号）`));
