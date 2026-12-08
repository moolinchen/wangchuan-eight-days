// 批量模拟：比较规则版本、起始器物与机器人策略。
// 用法：node tools/simulate.js [games=400] [policy=greedy|mc] [K=3]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeEngine } from '../engine/engine.js';
import { makeBot } from '../engine/bot.js';
import { makeStreams } from '../engine/rng.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const N = Number(process.argv[2] || 400);
const POLICY = process.argv[3] || 'greedy';
const K = Number(process.argv[4] || 3);
// 可选：实验补丁 PATCH='{"rules":{...},"cards":{"E02":{"params":{...}}}}' 叠加到 v1.1 上，作为第三列
const PATCH = process.env.PATCH ? JSON.parse(process.env.PATCH) : null;
const deepMerge = (a, b) => { for (const [k, v] of Object.entries(b)) { if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') deepMerge(a[k], v); else a[k] = v; } return a; };
function loadVersion(ver) {
  if (ver !== 'patch') return [load(`data/${ver}/cards.json`), load(`data/${ver}/rules.json`)];
  const c = load('data/v1.1/cards.json'); const r = load('data/v1.1/rules.json');
  deepMerge(r, PATCH.rules || {});
  for (const [id, p] of Object.entries(PATCH.cards || {})) deepMerge(c.cards.find((x) => x.id === id), p);
  return [c, r];
}
const VERSIONS = PATCH ? ['v1.0', 'v1.1', 'patch'] : ['v1.0', 'v1.1'];
const EQUIPS = ['E01', 'E02', 'E03', 'E04', 'E05', 'E06'];

function play(E, bot, seed, forcedEquip) {
  const s = E.createRun({
    seed, mode: 'standard',
    setup: {
      chooser: bot.chooser,
      pickEquip: (st, display) => (forcedEquip && display.includes(forcedEquip) ? forcedEquip : display[0]),
    },
  });
  if (forcedEquip && s.stats.startEquip !== forcedEquip) return null; // 未展示该器物，跳过此种子
  const brng = makeStreams('bot', seed);
  let guard = 0;
  while (s.phase !== 'RUN_END') {
    if (++guard > 400) throw new Error('对局未终止');
    const a = POLICY === 'mc' ? bot.mc(s, brng, K) : bot.greedy(s);
    if (a) E.perform(s, a, bot.chooser); else E.endDay(s, bot.chooser);
    const inv = E.checkInvariants(s);
    if (inv.length) throw new Error(`守恒失败 ${seed}: ${inv.join(';')}`);
  }
  return s;
}

function summarize(E, games) {
  const n = games.length;
  const avg = (f) => games.reduce((a, s) => a + f(s), 0) / n;
  const rate = (f) => games.filter(f).length / n;
  const R = E.rules;
  const res = games.map((s) => E.result(s));
  const verifiedRate = games.reduce((a, s) => a + Object.values(s.completed).filter((c) => c.verified).length, 0)
    / Math.max(1, games.reduce((a, s) => a + Object.keys(s.completed).length, 0));
  const actionUse = {};
  for (const s of games) for (const [k, v] of Object.entries(s.stats.actions)) actionUse[k] = (actionUse[k] || 0) + v / n;
  return {
    n,
    avgScore: avg((s) => E.result(s).total),
    avgPoems: avg((s) => E.result(s).poems),
    winStd: res.filter((r) => r.total >= R.modes.standard.score && r.poems >= R.modes.standard.poems).length / n,
    winChal: res.filter((r) => r.total >= R.modes.challenge.score && r.poems >= R.modes.challenge.poems).length / n,
    p10: percentile(res.map((r) => r.total), 0.1),
    p50: percentile(res.map((r) => r.total), 0.5),
    p90: percentile(res.map((r) => r.total), 0.9),
    verifiedRate,
    quietOverflow: avg((s) => s.stats.quietOverflow),
    guanzhao: avg((s) => s.stats.guanzhao),
    jiejing: avg((s) => s.stats.jiejing),
    kongming: avg((s) => s.stats.kongming),
    techEndDiscard: avg((s) => s.stats.techEndDiscard),
    invitesDeclined: avg((s) => s.stats.invitesDeclined),
    responses: avg((s) => s.responses),
    companyPts: avg((s) => E.result(s).company),
    verifiedPts: avg((s) => Object.values(s.completed).filter((c) => c.verified).length * 2),
    apWasted: avg((s) => s.stats.apWasted),
    allSix: rate((s) => Object.keys(s.completed).length === 6),
    actionUse,
  };
}
function percentile(arr, p) { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; }

const out = { policy: POLICY, K, games_per_cell: N, versions: {} };
const t0 = Date.now();
for (const ver of VERSIONS) {
  const [cj, rj] = loadVersion(ver);
  const E = makeEngine(cj, rj);
  const bot = makeBot(E);
  const byEquip = {};
  const all = [];
  for (const eq of EQUIPS) {
    const games = [];
    for (let i = 0; games.length < N; i++) {
      const s = play(E, bot, `sim-${eq}-${i}`, eq);
      if (s) games.push(s);
    }
    byEquip[eq] = summarize(E, games);
    all.push(...games);
    process.stderr.write(`${ver} ${eq} done (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
  }
  out.versions[ver] = { overall: summarize(E, all), byEquip, rules: { standard: rj.modes.standard, challenge: rj.modes.challenge } };
}

// ───────── 输出 ─────────
const pct = (x) => `${(x * 100).toFixed(0)}%`;
const f1 = (x) => x.toFixed(1);
const name = { E01: '古琴', E02: '画卷', E03: '书匣', E04: '轻舟', E05: '竹杖', E06: '风灯' };
console.log(`\n策略 ${POLICY}${POLICY === 'mc' ? ` K=${K}` : ''}，每格 ${N} 局`);
for (const v of VERSIONS) { const m = out.versions[v].rules; console.log(`  ${v} 门槛：标准 ${m.standard.score}分+${m.standard.poems}景，挑战 ${m.challenge.score}分+${m.challenge.poems}景`); }
if (PATCH) console.log(`  patch = v1.1 + ${JSON.stringify(PATCH)}`);
console.log(`\n| 指标 | ${VERSIONS.join(' | ')} |`);
console.log(`|---|${VERSIONS.map(() => '---').join('|')}|`);
const O = VERSIONS.map((v) => out.versions[v].overall);
const row = (label, f) => console.log(`| ${label} | ${O.map(f).join(' | ')} |`);
row('平均总分', (o) => f1(o.avgScore));
row('分数 P10 / P50 / P90', (o) => `${o.p10} / ${o.p50} / ${o.p90}`);
row('平均完成景数', (o) => f1(o.avgPoems));
row('标准通关率', (o) => pct(o.winStd));
row('挑战通关率', (o) => pct(o.winChal));
row('六景全成', (o) => pct(o.allSix));
row('印证成功率（已完成诗景中）', (o) => pct(o.verifiedRate));
row('静意溢出/局', (o) => f1(o.quietOverflow));
row('观照次数/局', (o) => f1(o.guanzhao));
row('空明次数/局', (o) => f1(o.kongming));
row('借景次数/局', (o) => f1(o.jiejing));
row('日末被迫弃技巧/局', (o) => f1(o.techEndDiscard));
row('研读次数/局', (o) => f1(o.actionUse.yandu || 0));
row('静观次数/局', (o) => f1(o.actionUse.jingguan || 0));
row('置办次数/局', (o) => f1(o.actionUse.zhiban || 0));
row('未应邀天数/局', (o) => f1(o.invitesDeclined));
row('成功应邀/局（交游分）', (o) => `${f1(o.responses)}（${f1(o.companyPts)}）`);
row('印证得分/局', (o) => f1(o.verifiedPts));
console.log('\n起始器物（强制开局装备，其余同策略）：均分 / 标准通关');
console.log(`| 器物 | ${VERSIONS.join(' | ')} |`);
console.log(`|---|${VERSIONS.map(() => '---').join('|')}|`);
for (const e of EQUIPS) console.log(`| ${name[e]} | ${VERSIONS.map((v) => { const x = out.versions[v].byEquip[e]; return `${f1(x.avgScore)} / ${pct(x.winStd)}`; }).join(' | ')} |`);
console.error(`耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
const dir = join(ROOT, '..', '..', '90-tmp', 'T001_规则引擎与数值模拟');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `sim_${POLICY}_${N}${PATCH ? '_patch' : ''}.json`), JSON.stringify({ ...out, patch: PATCH }, null, 2));
