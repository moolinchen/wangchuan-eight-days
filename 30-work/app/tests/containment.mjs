// 引擎唯一性验收：正式工程内不得存在规则库副本，且产物必须嵌入正本。
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join, relative} from 'node:path';
import {createHash} from 'node:crypto';

const dir = dirname(dirname(fileURLToPath(import.meta.url))); // 30-work/app
const root = join(dir, '../..');
const sha = (b) => createHash('sha256').update(b).digest('hex');

// 1. 工程内不得出现规则库同名文件（跳过产物目录，产物是合法内联）
const forbidden = new Set(['engine.js', 'rng.js', 'bot.js', 'cards.json', 'rules.json']);
const hits = [];
function walk(p) {
  for (const name of readdirSync(p)) {
    const full = join(p, name);
    if (name === 'node_modules' || name === 'dist') continue;
    const st = statSync(full);
    if (st.isDirectory()) walk(full);
    else if (forbidden.has(name)) hits.push(relative(dir, full));
  }
}
walk(dir);
assert.deepEqual(hits, [], `发现规则库副本：${hits.join('、')}`);

// 2. 会话层必须直接引用正本
const session = readFileSync(join(dir, 'src/session.js'), 'utf8');
assert.ok(
  session.includes("from '../../game/engine/engine.js'"),
  'session.js 未引用 30-work/game 正本引擎',
);

// 3. 构建产物必须嵌入正本引擎，且哈希与正本一致
// 默认验开发产物；传 --release 验正式 manifest（可能是已登记版本）。
const which = process.argv.includes('--release') ? 'build-manifest.json' : 'build-manifest-dev.json';
const manifestPath = join(dir, 'dist', which);
assert.ok(existsSync(manifestPath), `缺少 dist/${which}，请先运行 build.mjs`);
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const canonical = {
  'engine/engine.js': join(root, '30-work/game/engine/engine.js'),
  'engine/rng.js': join(root, '30-work/game/engine/rng.js'),
  'data/v1.1/cards.json': join(root, '30-work/game/data/v1.1/cards.json'),
  'data/v1.1/rules.json': join(root, '30-work/game/data/v1.1/rules.json'),
};
for (const [key, full] of Object.entries(canonical)) {
  assert.equal(manifest.canonical[key], sha(readFileSync(full)), `${key} 哈希与正本不一致`);
}

const html = readFileSync(join(root, manifest.output), 'utf8');
assert.equal(sha(Buffer.from(html)), manifest.outputSha256, '产物在构建后被改动过');
for (const marker of [
  'function makeEngine',
  'class RuleError',
  'wangchuan-1.1',
]) {
  assert.ok(html.includes(marker), `产物缺少引擎标记：${marker}`);
}

console.log(`通过：工程内无规则库副本（扫描 ${dir}）；会话层引用正本；产物嵌入正本引擎，4 项哈希一致。`);
console.log(`产物 ${manifest.output} · ${manifest.bytes} bytes`);
