// 每局 Demo 的会话层：把引擎的同步提问转成界面可等待的“待选择”。
// 做法：每个动作从已提交状态的副本开始执行；引擎提问时，若已有答案就直接返回，
// 否则抛出 NeedChoice 中断。玩家作答后带着全部答案从同一副本重放。
// 局内随机数完全由状态里的种子流决定，重放结果与首次执行一致，因此不需要修改引擎。

import { makeEngine } from '../../game/engine/engine.js';

export class NeedChoice extends Error {
  constructor(kind, ctx, state) { super(`等待选择：${kind}`); this.kind = kind; this.ctx = ctx; this.state = state; }
}

const clone = (x) => structuredClone(x);

function makeAsker(answers) {
  let i = 0;
  const ask = (kind, s, ctx) => { if (i < answers.length) return answers[i++]; throw new NeedChoice(kind, ctx, s); };
  return {
    mulligan: (s) => ask('mulligan', s, { max: 2 }),
    pickEquip: (s, display) => ask('equip', s, { display }),
    chooser: {
      pickSeen: (s, ctx) => ask('seen', s, ctx),
      pickDiscard: (s, ctx) => ask('discard', s, ctx),
      pickView: (s, ctx) => ask('view', s, ctx),
      pickRefresh: (s, ctx) => ask('refresh', s, ctx),
      pickTrace: (s, ctx) => ask('trace', s, ctx),
      pickSketch: (s, ctx) => ask('sketch', s, ctx),
      fangyouInvite: (s, ctx) => ask('fangyou', s, ctx),
      endDiscard: (s, ctx) => ask('endDiscard', s, ctx),
    },
  };
}

export function buildEngine(cards, rules) { return { ...makeEngine(cards, rules), cards }; }

export function createSession({ seed, mode }) {
  return { seed: String(seed), mode, state: null, pending: null, log: [], rev: 0 };
}

// op: {kind:'setup'} | {kind:'perform', action} | {kind:'endDay'}
// 返回 true 表示已提交；false 表示等待选择（ses.pending）。规则错误照常抛出，且不改动会话。
export function runOp(E, ses, op, answers = []) {
  const a = makeAsker(answers);
  let s;
  try {
    if (op.kind === 'setup') {
      s = E.createRun({ seed: ses.seed, mode: ses.mode, setup: { mulligan: a.mulligan, pickEquip: a.pickEquip, chooser: a.chooser } });
    } else {
      s = clone(ses.state);
      if (op.kind === 'perform') E.perform(s, op.action, a.chooser);
      else if (op.kind === 'endDay') E.endDay(s, a.chooser);
      else throw new Error(`未知操作 ${op.kind}`);
    }
  } catch (e) {
    if (e instanceof NeedChoice) { ses.pending = { op, answers, choice: e }; return false; }
    throw e;
  }
  const prev = ses.state;
  ses.state = s;
  ses.pending = null;
  ses.rev++;
  appendLog(E, ses, op, answers, prev, s);
  return true;
}

export function answer(E, ses, value) {
  const p = ses.pending;
  if (!p) throw new Error('当前没有待选择');
  return runOp(E, ses, p.op, [...p.answers, value]);
}

export function serialize(ses) {
  return { seed: ses.seed, mode: ses.mode, state: ses.state, log: ses.log, rev: ses.rev, pending: ses.pending ? { op: ses.pending.op, answers: ses.pending.answers } : null };
}
export function restore(E, data) {
  const ses = { seed: data.seed, mode: data.mode, state: data.state, log: data.log || [], rev: data.rev || 0, pending: null };
  if (data.pending) runOp(E, ses, data.pending.op, data.pending.answers);
  return ses;
}

// ───────── 日志 ─────────
export function namer(E) {
  const C = E.cards;
  const cat = (c) => C.categories[c] || c;
  const tr = (t) => C.traces[t] || t;
  const wn = (w) => C.weather_names[w] || w;
  const name = (id) => E.defOf(id).name;
  const fix = (text) => text
    .replace(/\b(WATERSIDE|SUMMIT|SOUNDTRACE|COMPANY|MOONLIGHT|BLOSSOM)\b/g, (m) => tr(m))
    .replace(/\b(W0[1-4])\b/g, (m) => wn(m));
  return { cat, tr, wn, name, fix };
}

export function actionLabel(E, s, a) {
  const N = namer(E);
  switch (a.type) {
    case 'caifeng': return a.mode === 'blind' ? '采风（盲摸）' : a.boat ? '采风（轻舟：取2弃1）' : '采风（取所见）';
    case 'jingguan': return '静观';
    case 'yingyao': return `应邀「${E.defs[s.invitation].name}」，付${N.cat(E.catOf(a.pay))}`;
    case 'chengjing': {
      const p = E.defs[a.poem];
      const cv = a.convert ? `（${a.convert.via === 'guanzhao' ? '观照' : '借景成章'}：${N.cat(E.catOf(a.convert.id))}视为${N.cat(a.convert.as)}）` : '';
      return `成景${p.name}${cv}`;
    }
    case 'zhiban': return `置办${E.defs[s.z.equipRow[a.row]].name}，付${N.cat(E.catOf(a.pay))}`;
    case 'yandu': return `研读：弃${N.name(a.card)}，静意+1`;
    case 'kongming': return `空明：得「${N.tr(a.trace)}」`;
    case 'play': {
      const d = E.defOf(a.card);
      let extra = '';
      if (d.effect_id === 'suiyu') extra = `→${N.wn(a.weather)}`;
      if (d.effect_id === 'liuzhu') extra = `「${N.tr(a.trace)}」`;
      if (d.effect_id === 'yibu') extra = `（${a.slots.length}张）`;
      return `打出${d.name}${extra}`;
    }
    default: return a.type;
  }
}

function countCats(E, ids) { const m = {}; for (const id of ids) m[E.catOf(id)] = (m[E.catOf(id)] || 0) + 1; return m; }

function appendLog(E, ses, op, answers, prev, s) {
  const N = namer(E);
  const lines = [];
  if (op.kind === 'setup') {
    const mull = answers[0] || [];
    lines.push(`开局：起手换${mull.length}张，装备${E.defs[s.stats.startEquip].name}`);
  } else if (op.kind === 'perform') {
    lines.push(actionLabel(E, prev, op.action));
  } else {
    lines.push(`结束第${prev.day}日`);
  }
  if (prev) {
    const a = countCats(E, prev.z.hand); const b = countCats(E, s.z.hand);
    const parts = [];
    for (const c of Object.keys({ ...a, ...b })) {
      const d = (b[c] || 0) - (a[c] || 0);
      if (d > 0) parts.push(`+${N.cat(c)}${d > 1 ? '×' + d : ''}`);
      if (d < 0) parts.push(`−${N.cat(c)}${d < -1 ? '×' + -d : ''}`);
    }
    if (parts.length) lines.push(`意象 ${parts.join(' ')}`);
    if (s.quiet !== prev.quiet && s.day === prev.day) lines.push(`静意 ${prev.quiet}→${s.quiet}`);
    const sc = E.score(s).total - E.score(prev).total;
    if (sc) lines.push(`得分 +${sc}`);
    const newTr = s.day === prev.day ? s.traces.filter((t) => !prev.traces.includes(t)) : [];
    if (newTr.length) lines.push(`踪迹 ${newTr.map(N.tr).join('、')}`);
  }
  const fresh = s.log.slice(prev ? prev.log.length : 0).map(N.fix);
  ses.log.push({ day: prev ? prev.day : 1, text: lines.join('；'), detail: fresh });
}

// ───────── 目标辅助（只使用玩家可见信息） ─────────
const ALL_TRACES = ['WATERSIDE', 'SUMMIT', 'SOUNDTRACE', 'COMPANY', 'MOONLIGHT', 'BLOSSOM'];
const ALL_WEATHER = ['W01', 'W02', 'W03', 'W04'];

function usesQuiet(node) { return node.op === 'quiet_at_least' || (node.args || []).some((x) => typeof x === 'object' && usesQuiet(x)); }

export function tiers(E) {
  const m = E.rules.modes;
  return [
    { id: 'standard', name: '成卷', score: m.standard.score, poems: m.standard.poems },
    { id: 'challenge', name: '佳卷', score: m.challenge.score, poems: m.challenge.poems },
    { id: 'perfect', name: '全卷', score: E.rules.max_score, poems: 6 },
  ];
}

// 剩余可达上限：只按剩余天数、每日限次与未完成诗景的满分计算，不考虑材料与天气，因此是乐观上界。
export function upperBound(E, s) {
  const R = E.rules;
  const sc = E.score(s);
  const daysLeft = s.phase === 'RUN_END' ? 0 : R.days - s.day + 1;
  const poemSlots = Math.max(0, daysLeft - (s.flags.poem ? 1 : 0));
  const open = s.poems.filter((p) => !s.completed[p]).map((p) => E.defs[p].base + E.defs[p].verify_bonus).sort((a, b) => b - a);
  const poemAdd = open.slice(0, poemSlots).reduce((x, y) => x + y, 0);
  const invSlots = Math.max(0, daysLeft - (s.flags.invite ? 1 : 0));
  const compAdd = Math.min(R.scoring.company_cap, s.responses + invSlots) - sc.company;
  const poemsMax = sc.poems + Math.min(open.length, poemSlots);
  const upper = sc.total + poemAdd + compAdd;
  return {
    total: sc.total, upper, poemsMax, poemSlots, open: open.length, daysLeft,
    tiers: tiers(E).map((t) => ({ ...t, achieved: sc.total >= t.score && sc.poems >= t.poems, reachable: upper >= t.score && poemsMax >= t.poems })),
  };
}

// 今日可用的踪迹来源（计时来源要求至少还剩2时辰，留1时辰成景）
export function traceSources(E, s) {
  const R = E.rules; const D = E.defs;
  const out = {};
  const add = (t, label) => { (out[t] ||= []); if (!out[t].includes(label)) out[t].push(label); };
  if (s.phase !== 'ACTION_IDLE') return out;
  const timed = s.ap >= (s.flags.poem ? 1 : 2);
  if (timed) {
    for (const t of s.z.techHand) { const d = E.defOf(t); if (d.type === 'action' && d.params?.trace) add(d.params.trace, d.name); }
    const inv = D[s.invitation];
    if (!s.flags.invite && s.z.hand.some((id) => E.catOf(id) === inv.pay)) add('COMPANY', '应邀');
    const tv = s.slots.travel && D[s.slots.travel];
    if (tv && !s.flags.eq[tv.id]) {
      if (tv.effect_id === 'qingzhou') add('WATERSIDE', '轻舟采风');
      if (tv.effect_id === 'zhuzhang') for (const t of tv.params.traces) add(t, '竹杖采风');
      if (tv.effect_id === 'fengdeng' && s.quiet < R.quiet.max) add('MOONLIGHT', '风灯静观');
    }
    const st = s.slots.study && D[s.slots.study];
    if (st?.effect_id === 'guqin' && !s.flags.eq[st.id] && s.z.seen.some((x) => x && E.catOf(x) === 'SOUND')) add('SOUNDTRACE', '古琴（取声音）');
  }
  const km = R.abilities.kongming;
  if (km && !s.flags.kongming && s.quiet >= km.quiet_cost) for (const t of km.traces) add(t, '空明');
  return out;
}

function missingCats(E, s, pid) {
  const have = countCats(E, s.z.hand);
  const miss = [];
  for (const c of E.defs[pid].recipe) { if (have[c] > 0) have[c]--; else miss.push(c); }
  return miss;
}

export function poemToday(E, s, pid) {
  const p = E.defs[pid];
  const N = namer(E);
  const pays = E.poemPayments(s, pid);
  const miss = missingCats(E, s, pid);
  const material = miss.length === 0 ? { level: 'ready', text: '材料齐' }
    : pays.length ? { level: 'convert', text: `缺${miss.map(N.cat).join('')}，可转换补齐` }
      : { level: 'missing', text: `缺${miss.map(N.cat).join('、')}` };
  const qNeed = usesQuiet(p.verify);
  const env = { weather: s.effWeather, traces: s.traces, quiet: qNeed ? 99 : s.quiet };
  const src = traceSources(E, s);
  let verify;
  if (E.evalCond(p.verify, env)) verify = { level: 'ok', text: '今日印证已成立' };
  else {
    const fix = ALL_TRACES.filter((t) => !s.traces.includes(t) && E.evalCond(p.verify, { ...env, traces: [...s.traces, t] }));
    if (fix.length) {
      const reach = fix.filter((t) => src[t]);
      verify = reach.length
        ? { level: 'reach', text: `补踪迹可印证：${reach.map((t) => `${N.tr(t)}（${src[t].join('/')}）`).join('，')}` }
        : { level: 'far', text: `需踪迹：${fix.map(N.tr).join('或')}（今日无现成来源）` };
    } else {
      const ws = ALL_WEATHER.filter((w) => w !== s.effWeather && (E.evalCond(p.verify, { ...env, weather: w }) || ALL_TRACES.some((t) => E.evalCond(p.verify, { ...env, weather: w, traces: [...s.traces, t] }))));
      const tomorrow = s.day < E.rules.days ? s.weatherSeq[s.day] : null;
      const hint = tomorrow && ws.includes(tomorrow) ? `，明日${N.wn(tomorrow)}合适` : '';
      verify = { level: 'weather', text: `天气不符，需${ws.map(N.wn).join('/')}${hint}` };
    }
  }
  if (qNeed && verify.level !== 'weather') verify.text += '；且支付后至少留1静意';
  return { material, verify };
}

export function weatherMemo(E, s) {
  const revealed = s.weatherSeq.slice(0, Math.min(E.rules.days, s.day + 1));
  const left = {};
  for (const w of ALL_WEATHER) left[w] = 2 - revealed.filter((x) => x === w).length;
  const invRevealed = new Set(s.invSeq.slice(0, Math.min(E.rules.days, s.day + 1)));
  const invLeft = E.cards.cards.filter((c) => c.type === 'invitation' && !invRevealed.has(c.id)).map((c) => c.id);
  return { unknownDays: Math.max(0, E.rules.days - s.day - 1), weatherLeft: left, invLeft };
}
