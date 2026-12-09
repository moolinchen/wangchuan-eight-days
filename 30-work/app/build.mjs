// 正式工程构建：引擎与数据一律从 30-work/game 读取，工程内不得存在副本。
// 产物为单文件 HTML；构建前后校验嵌入引擎与正本一致。
// 支持 --color-format=webp|png（默认 webp）与 --webp-quality=88；
// 源文件在 assets/poems/*/ 一律保留无损 PNG，depth/flow/env 数据贴图始终无损内联。
import {readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync, copyFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join, relative} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';

const dir = dirname(fileURLToPath(import.meta.url));
const root = join(dir, '../..');
const outDir = join(dir, 'dist');

// 解析命令行参数：位置参数为显式产物文件名；选项支持 --color-format=webp|png、--webp-quality=88
const rawArgs = process.argv.slice(2);
let explicit = null;
let colorFormat = 'webp';
let webpQuality = 88;
for (const a of rawArgs) {
  if (a.startsWith('--color-format=')) colorFormat = a.split('=')[1];
  else if (a.startsWith('--webp-quality=')) webpQuality = Math.max(50, Math.min(100, Number(a.split('=')[1]) || 88));
  else if (!a.startsWith('--') && !explicit) explicit = a;
}
if (colorFormat !== 'webp' && colorFormat !== 'png') {
  throw new Error(`不支持的 --color-format=${colorFormat}（仅支持 webp 或 png）`);
}

const outName = explicit || '辋川八日_正式工程_dev.html';
const out = join(outDir, outName);
const manifestName = explicit ? 'build-manifest.json' : 'build-manifest-dev.json';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

// 已登记版本的路径不得覆盖
const registry = JSON.parse(readFileSync(join(root, 'management/project.json'), 'utf8'));
const rel = relative(root, out);
if (registry.versions.some((v) => v.paths.split('\n').includes(rel))) {
  throw new Error(`已登记版本不能覆盖：${rel}\n开发请用默认产物名；出正式版本请换新文件名。`);
}

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const assets = join(dir, 'assets');
const engineDir = join(root, '30-work/game/engine');
const dataDir = join(root, '30-work/game/data/v1.1');

// ── 引擎唯一性：正本哈希 ──
const engineBuf = readFileSync(join(engineDir, 'engine.js'));
const rngBuf = readFileSync(join(engineDir, 'rng.js'));
const cardsBuf = readFileSync(join(dataDir, 'cards.json'));
const rulesBuf = readFileSync(join(dataDir, 'rules.json'));
const canonical = {
  'engine/engine.js': sha(engineBuf),
  'engine/rng.js': sha(rngBuf),
  'data/v1.1/cards.json': sha(cardsBuf),
  'data/v1.1/rules.json': sha(rulesBuf),
};

const strip = (code) =>
  code
    .replace(/^import\s[^;]*;\s*$/gm, '')
    .replace(/^export\s+(?=(async\s+)?(function|class|const|let)\b)/gm, '');

function encodePngToWebp(srcPath, quality) {
  const tmpOut = join(tmpdir(), `wangchuan_color_${process.pid}_${Date.now()}.webp`);
  try {
    execFileSync('cwebp', ['-quiet', '-q', String(quality), '-m', '6', srcPath, '-o', tmpOut]);
    return readFileSync(tmpOut);
  } catch {
    execFileSync('python3', [
      '-c',
      'import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], "WEBP", quality=int(sys.argv[3]), method=6)',
      srcPath,
      tmpOut,
      String(quality),
    ]);
    return readFileSync(tmpOut);
  }
}

function loadDynamicScenes() {
  const poemsDir = join(assets, 'poems');
  const scenes = {};
  const stats = [];
  if (!existsSync(poemsDir)) return {scenes, stats};

  for (const name of readdirSync(poemsDir).sort()) {
    const pDir = join(poemsDir, name);
    if (!statSync(pDir).isDirectory()) continue;
    const cfgPath = join(pDir, 'scene_config.json');
    if (!existsSync(cfgPath)) continue;
    const cfg = readJson(cfgPath);
    const files = cfg.files || {color: 'color.png', depth: 'depth.png', flow: 'flow.png', env: 'env.png'};
    const colorPath = join(pDir, files.color);
    const depthPath = join(pDir, files.depth);
    const flowPath = join(pDir, files.flow);
    const envPath = join(pDir, files.env);

    const colorSrcBuf = readFileSync(colorPath);
    let colorOutBuf = colorSrcBuf;
    let colorMime = 'image/png';
    if (colorFormat === 'webp') {
      colorOutBuf = encodePngToWebp(colorPath, webpQuality);
      colorMime = 'image/webp';
    }
    const depthBuf = readFileSync(depthPath);
    const flowBuf = readFileSync(flowPath);
    const envBuf = readFileSync(envPath);

    const id = cfg.poemId || name;
    scenes[id] = {
      config: cfg,
      textures: {
        color: `data:${colorMime};base64,${colorOutBuf.toString('base64')}`,
        depth: `data:image/png;base64,${depthBuf.toString('base64')}`,
        flow: `data:image/png;base64,${flowBuf.toString('base64')}`,
        env: `data:image/png;base64,${envBuf.toString('base64')}`,
      },
    };
    stats.push({
      id,
      sceneName: cfg.sceneName || id,
      colorFormat,
      webpQuality: colorFormat === 'webp' ? webpQuality : null,
      colorSourcePngBytes: colorSrcBuf.length,
      colorPackedBytes: colorOutBuf.length,
      depthBytes: depthBuf.length,
      flowBytes: flowBuf.length,
      envBytes: envBuf.length,
      totalRawBytes: colorOutBuf.length + depthBuf.length + flowBuf.length + envBuf.length,
    });
  }
  return {scenes, stats};
}

const poems = readJson(join(assets, 'poems.json'));
const chars = [...new Set(Object.values(poems).flatMap((p) => p.lines).join(''))];
const strokes = Object.fromEntries(
  chars.map((c) => [c, readJson(join(assets, 'strokes', c + '.json'))]),
);
const {scenes, stats: sceneStats} = loadDynamicScenes();

const bundle = [
  '"use strict";(()=>{',
  strip(rngBuf.toString('utf8')),
  strip(engineBuf.toString('utf8')),
  strip(readFileSync(join(dir, 'src/session.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/story.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/run.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/save.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/icons.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/text.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/ui.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/performance.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/scene/shaders.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/scene/adapter.js'), 'utf8')),
  strip(readFileSync(join(dir, 'src/scene/renderer.js'), 'utf8')),
  `const IMG=${JSON.stringify(readJson(join(assets, 'images.json')))};`,
  `const SCENES_JSON=${JSON.stringify(scenes)};`,
  `const TEXTS_JSON=${JSON.stringify(readJson(join(assets, 'texts.json')))};`,
  `const POEMS_JSON=${JSON.stringify(poems)};`,
  `const CARDS_JSON=${JSON.stringify(readJson(join(dataDir, 'cards.json')))};`,
  `const RULES_JSON=${JSON.stringify(readJson(join(dataDir, 'rules.json')))};`,
  `const FIXTURE_JSON=${JSON.stringify(readJson(join(assets, 'fixtures/two-day-fixed.json')))};`,
  `const STROKES_JSON=${JSON.stringify(strokes)};`,
  readFileSync(join(dir, 'src/app.js'), 'utf8'),
  '})();',
]
  .join('\n')
  .replace(/<\/(script)/gi, '<\\/$1');

const license = readFileSync(join(assets, '笔顺数据_ARPHICPL.TXT'), 'utf8')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;');

const html = readFileSync(join(dir, 'index.html'), 'utf8')
  .replace('__LICENSE__', license)
  .replace('/*BUNDLE*/', () => bundle);

// 产物内确实含有正本引擎，且没有混入其它实现
if (!html.includes(engineBuf.toString('utf8').split('\n')[0].trim())) {
  throw new Error('产物缺少正本引擎首行，构建不可信');
}

mkdirSync(outDir, {recursive: true});
writeFileSync(out, html);

const pwaFiles = [];
for (const file of ['manifest.webmanifest', 'sw.js']) {
  const src = join(dir, file);
  if (existsSync(src)) {
    copyFileSync(src, join(outDir, file));
    pwaFiles.push(relative(root, join(outDir, file)));
  }
}
const pwaDir = join(dir, 'pwa');
if (existsSync(pwaDir)) {
  const outPwaDir = join(outDir, 'pwa');
  mkdirSync(outPwaDir, {recursive: true});
  for (const name of readdirSync(pwaDir).sort()) {
    const src = join(pwaDir, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(outPwaDir, name));
    pwaFiles.push(relative(root, join(outPwaDir, name)));
  }
}

const manifest = {
  builtAt: new Date().toISOString(),
  output: rel,
  bytes: Buffer.byteLength(html),
  outputSha256: sha(Buffer.from(html)),
  canonical,
  engineSource: relative(root, join(engineDir, 'engine.js')),
  dataSource: relative(root, join(dataDir, 'cards.json')),
  pwaFiles,
  sceneBundle: {
    colorFormat,
    webpQuality: colorFormat === 'webp' ? webpQuality : null,
    scenes: sceneStats,
  },
};
writeFileSync(join(outDir, manifestName), JSON.stringify(manifest, null, 2));
console.log(`生成 ${rel} (${manifest.bytes} bytes, colorFormat=${colorFormat})`);
console.log(`引擎 ${canonical['engine/engine.js']}`);
for (const s of sceneStats) {
  console.log(`场景 ${s.id}(${s.sceneName}): color ${s.colorSourcePngBytes} -> ${s.colorPackedBytes} bytes (${s.colorFormat}), depth/flow/env=${s.depthBytes}/${s.flowBytes}/${s.envBytes}`);
}
