// 对局机器人：只使用玩家可见信息。
// - greedy：规则式策略，快，用于大样本；
// - mc：对每个合法动作做若干次“随机补全隐藏信息 + greedy 推演到终局”，取平均分最高者。
// 机器人强度≠真人强度；本工具只用于版本之间的相对比较与发现异常。

import { shuffle } from './rng.js';

const CATS = ['WATER', 'WOOD', 'LIGHT', 'SOUND', 'TRAVEL', 'HUMAN'];

export function makeBot(E) {
  const cat = E.catOf;
  const def = E.defOf;
  const R = E.rules;
  const QMAX = R.quiet.max;

  // 每类意象对当前局面的需求权重：缺口越接近完成、分值越高，权重越高
  function need(s) {
    const w = Object.fromEntries(CATS.map((c) => [c, 0]));
    const have = {};
    for (const id of s.z.hand) have[cat(id)] = (have[cat(id)] || 0) + 1;
    const daysLeft = R.days - s.day + (s.flags.poem ? 0 : 1);
    const open = s.poems.filter((p) => !s.completed[p]).map((p) => E.defs[p]);
    for (const p of open) {
      const h = { ...have };
      const miss = [];
      for (const c of p.recipe) { if (h[c] > 0) h[c]--; else miss.push(c); }
      const value = p.base + 1;
      const urgency = miss.length === 0 ? 0 : value / (miss.length * miss.length);
      for (const c of miss) w[c] += urgency;
      for (const c of p.recipe) w[c] += 0.15 * value / p.recipe.length; // 已有材料也有保留价值
    }
    if (daysLeft <= 0) for (const c of CATS) w[c] = 0;
    return w;
  }
  const holdValue = (s, id, w = need(s)) => w[cat(id)];

  function bestSeenSlot(s, opts, w = need(s)) {
    let best = opts[0];
    for (const i of opts) if (w[cat(s.z.seen[i])] > w[cat(s.z.seen[best])]) best = i;
    return best;
  }
  function weakestHand(s, w = need(s), except = []) {
    const pool = s.z.hand.filter((x) => !except.includes(x));
    let worst = pool[0];
    for (const id of pool) if (w[cat(id)] < w[cat(worst)]) worst = id;
    return worst;
  }
  // 当前未完成目标里，哪些踪迹能让“今天可完成的诗景”印证成立
  function helpfulTraces(s, options) {
    const today = todaysPoems(s);
    for (const tr of options) {
      for (const a of today) {
        const p = E.defs[a.poem];
        const env = { weather: s.effWeather, traces: [...s.traces, tr], quiet: s.quiet };
        if (!E.evalCond(p.verify, { ...env, traces: s.traces }) && E.evalCond(p.verify, env)) return tr;
      }
    }
    return options[0];
  }
  function todaysPoems(s) {
    if (s.flags.poem || s.ap < 1) return [];
    const out = [];
    for (const pid of s.poems) if (!s.completed[pid]) out.push(...E.poemPayments(s, pid));
    return out;
  }

  const chooser = {
    pickSeen: (s, ctx) => bestSeenSlot(s, ctx.options),
    pickDiscard(s, ctx) {
      const w = need(s);
      const worst = weakestHand(s, w);
      if (!ctx.optional) return worst;
      const bestSeen = Math.max(...s.z.seen.filter(Boolean).map((x) => w[cat(x)]), 0);
      return worst && w[cat(worst)] + 0.3 < bestSeen ? worst : null;
    },
    pickView(s, ctx) {
      const w = need(s);
      return [...ctx.cards].sort((a, b) => w[cat(b)] - w[cat(a)]).slice(0, ctx.keep);
    },
    pickRefresh(s) {
      const w = need(s);
      let worst = null;
      s.z.seen.forEach((x, i) => { if (x && w[cat(x)] < 0.2 && (worst === null || w[cat(x)] < w[cat(s.z.seen[worst])])) worst = i; });
      return worst;
    },
    pickTrace: (s, ctx) => helpfulTraces(s, ctx.options),
    pickSketch(s, ctx) {
      const w = need(s);
      return [...ctx.cards].sort((a, b) => w[cat(b)] - w[cat(a)])[0];
    },
    fangyouInvite(s, ctx) {
      const pay = s.z.hand.filter((x) => cat(x) === ctx.need).sort((a, b) => holdValue(s, a) - holdValue(s, b))[0];
      return pay || null;
    },
    endDiscard(s, ctx) {
      if (ctx.kind === 'imagery') {
        const w = need(s);
        return [...s.z.hand].sort((a, b) => w[cat(a)] - w[cat(b)]).slice(0, ctx.count);
      }
      const rank = (t) => ({ T02: 0, T06: 1, T05: 2, T01: 3 }[def(t).id] ?? 5);
      return [...s.z.techHand].sort((a, b) => rank(a) - rank(b)).slice(0, ctx.count);
    },
  };

  // 规则式策略：返回一个动作或 null（结束今日）
  function greedy(s) {
    const legal = E.legalActions(s);
    const has = (pred) => legal.find(pred);
    const w = need(s);
    // 1 能成景：先补印证，再取分最高者
    const poems = legal.filter((a) => a.type === 'chengjing');
    if (poems.length) {
      const val = (a) => {
        const p = E.defs[a.poem];
        const q = s.quiet - (a.convert?.via === 'guanzhao' ? 1 : 0);
        const ok = E.evalCond(p.verify, { weather: s.effWeather, traces: s.traces, quiet: q });
        return p.base + (ok ? 2 : 0) - (a.convert ? 0.3 : 0) - (a.convert?.via === 'jiejing' ? 0.2 : 0);
      };
      poems.sort((a, b) => val(b) - val(a));
      const best = poems[0];
      const p = E.defs[best.poem];
      const verified = E.evalCond(p.verify, { weather: s.effWeather, traces: s.traces, quiet: s.quiet - (best.convert?.via === 'guanzhao' ? 1 : 0) });
      if (!verified) {
        // 空明补踪迹（不耗时辰）
        const km = legal.filter((a) => a.type === 'kongming').find((a) => {
          const q = s.quiet - R.abilities.kongming.quiet_cost - (best.convert?.via === 'guanzhao' ? 1 : 0);
          return q >= 0 && E.evalCond(p.verify, { weather: s.effWeather, traces: [...s.traces, a.trace], quiet: q });
        });
        if (km) return km;
        // 随遇而安改天气
        const sy = legal.filter((a) => a.type === 'play' && def(a.card).effect_id === 'suiyu').find((a) =>
          E.evalCond(p.verify, { weather: a.weather, traces: s.traces, quiet: s.quiet }));
        if (sy) return sy;
        // 还有2时辰：先打能产生所需踪迹的行动牌
        if (s.ap >= 2) {
          const tr = legal.filter((a) => a.type === 'play' && def(a.card).type === 'action' && def(a.card).params.trace).find((a) =>
            E.evalCond(p.verify, { weather: s.effWeather, traces: [...s.traces, def(a.card).params.trace], quiet: s.quiet + (def(a.card).params.quiet || 0) }));
          if (tr) return tr;
        }
      }
      return best;
    }
    // 2 免费的取牌锦囊
    const kz = has((a) => a.type === 'play' && def(a.card).effect_id === 'kuizeng');
    if (kz && Math.max(...s.z.seen.filter(Boolean).map((x) => w[cat(x)])) > 0.3) return kz;
    // 2.5 研读（弃技巧换静意）：手中技巧偏多或今日将结束时，弃最不需要的一张
    const pitches = legal.filter((a) => a.type === 'yandu' && a.card);
    if (pitches.length && (s.z.techHand.length >= 3 || s.ap < 1)) {
      const rank = (t) => ({ T02: 0, T06: 1, T05: 2, T01: 3 }[def(t).id] ?? 5);
      return pitches.sort((a, b) => rank(a.card) - rank(b.card))[0];
    }
    if (s.ap < 1) {
      const lg = has((a) => a.type === 'play' && def(a.card).effect_id === 'linguang');
      if (lg) return lg;
      return null;
    }
    // 3 应邀：交游未满且支付牌价值低
    const inv = legal.filter((a) => a.type === 'yingyao');
    if (inv.length && s.responses < 3) {
      const pay = inv.sort((a, b) => holdValue(s, a.pay, w) - holdValue(s, b.pay, w))[0];
      if (holdValue(s, pay.pay, w) < 1.5) return pay;
    }
    // 4 行动牌（增材料）
    const pref = ['fanzhou', 'denggao', 'fangyou', 'caixie', 'yeyou', 'fuqin'];
    for (const eff of pref) {
      const a = has((x) => x.type === 'play' && def(x.card).effect_id === eff);
      if (a) {
        if (eff === 'fangyou' && s.flags.invite) continue;
        return a;
      }
    }
    // 5 采风（轻舟优先）
    const boat = has((a) => a.type === 'caifeng' && a.boat);
    if (boat) return boat;
    const pub = has((a) => a.type === 'caifeng' && a.mode === 'public' && !a.boat);
    const bestSeen = Math.max(...s.z.seen.filter(Boolean).map((x) => w[cat(x)]), 0);
    if (pub && bestSeen >= 0.6) return pub;
    const blind = has((a) => a.type === 'caifeng' && a.mode === 'blind');
    if (blind) return blind;
    return pub || has((a) => a.type === 'jingguan') || null;
  }

  // ───────── 蒙特卡洛：隐藏信息随机补全后推演 ─────────
  function determinize(s, rng) {
    shuffle(rng, 'imagery', s.z.imgDeck);
    shuffle(rng, 'technique', s.z.techDeck);
    const d = s.day; // 今日索引 d-1，明日 d，后续隐藏
    const hw = s.weatherSeq.slice(d + 1); shuffle(rng, 'weather', hw); s.weatherSeq.splice(d + 1, hw.length, ...hw);
    const hi = s.invSeq.slice(d + 1); shuffle(rng, 'invitation', hi); s.invSeq.splice(d + 1, hi.length, ...hi);
    shuffle(rng, 'equipment', s.z.equipDeck);
  }
  function finishGreedy(s) {
    let guard = 0;
    while (s.phase !== 'RUN_END') {
      if (++guard > 400) throw new Error('rollout 未终止');
      const a = greedy(s);
      if (a) E.perform(s, a, chooser); else E.endDay(s, chooser);
    }
    const r = E.result(s);
    return r.total + (r.win ? 3 : 0);
  }
  function prune(s, legal) {
    const w = need(s);
    const out = [];
    const seen = new Set();
    for (const a of legal) {
      if (a.type === 'zhiban') { // 只考虑用最不需要的牌置办
        if (a.pay !== weakestHand(s, w)) continue;
      }
      if (a.type === 'play' && def(a.card).effect_id === 'yibu' && a.slots.length === 2) continue;
      const k = JSON.stringify(a);
      if (!seen.has(k)) { seen.add(k); out.push(a); }
    }
    return out;
  }
  function mc(s, rng, K = 3) {
    const cands = [...prune(s, E.legalActions(s)), null];
    if (cands.length === 1) return null;
    let best = null; let bestV = -Infinity;
    for (const a of cands) {
      let sum = 0;
      for (let k = 0; k < K; k++) {
        const c = structuredClone(s);
        c.log = [];
        determinize(c, rng);
        if (a) E.perform(c, a, chooser); else E.endDay(c, chooser);
        sum += finishGreedy(c);
      }
      const v = sum / K - (a === null && s.ap > 0 ? 0.01 : 0);
      if (v > bestV) { bestV = v; best = a; }
    }
    return best;
  }

  return { need, chooser, greedy, mc, finishGreedy };
}
