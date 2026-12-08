// 辋川八日 规则引擎（无界面）。
// 规则层只接受命令、返回状态变化；界面不得直接改状态。
// 同一份代码可在 Node（校验、批量模拟）与浏览器（正式 Web 版）中运行。
//
// 用法：
//   const E = makeEngine(cardsJson, rulesJson);
//   const s = E.createRun({ seed, mode, setup });   // setup: { mulligan(s), pickEquip(s, ids) }
//   E.perform(s, action, chooser);                   // action 见 legalActions 的返回格式
//   E.endDay(s, chooser);
//
// chooser 负责动作内部的后续选择（依次取牌、可选弃换、查看选牌等），接口见 README。

import { makeStreams, shuffle } from './rng.js';

export class RuleError extends Error {
  constructor(code, msg) { super(msg); this.code = code; }
}

export function makeEngine(cardsJson, rulesJson) {
  const R = rulesJson;
  const defs = {};
  for (const c of cardsJson.cards) defs[c.id] = c;
  const ofType = (t) => cardsJson.cards.filter((c) => c.type === t);
  const defOf = (inst) => defs[inst.split('#')[0]];
  const catOf = (inst) => defOf(inst).category;
  const QMAX = R.quiet.max;

  // ───────── 条件 AST ─────────
  function evalCond(node, env) {
    switch (node.op) {
      case 'any': return node.args.some((a) => evalCond(a, env));
      case 'all': return node.args.every((a) => evalCond(a, env));
      case 'weather_in': return node.args.includes(env.weather);
      case 'trace': return env.traces.includes(node.args[0]);
      case 'quiet_at_least': return env.quiet >= node.args[0];
      default: throw new RuleError('BAD_AST', `未知条件运算符 ${node.op}`);
    }
  }

  // ───────── 实例化 ─────────
  function instancesOf(type) {
    const out = [];
    for (const c of ofType(type)) {
      if (c.copies === 1) out.push(c.id);
      else for (let i = 1; i <= c.copies; i++) out.push(`${c.id}#${i}`);
    }
    return out;
  }
  // 把定义 ID 序列转换为实例 ID（按出现顺序编号）
  function numberer() {
    const n = {};
    return (defId) => {
      if (defs[defId].copies === 1) return defId;
      n[defId] = (n[defId] || 0) + 1;
      return `${defId}#${n[defId]}`;
    };
  }

  // ───────── 状态工具 ─────────
  const log = (s, msg) => { s.log.push(`D${s.day} ${msg}`); };
  const bump = (obj, k, n = 1) => { obj[k] = (obj[k] || 0) + n; };

  function addQuiet(s, n, src) {
    const before = s.quiet;
    s.quiet = Math.min(QMAX, s.quiet + n);
    const lost = before + n - s.quiet;
    if (lost > 0) bump(s.stats, 'quietOverflow', lost);
    bump(s.stats.quietGain, src, s.quiet - before);
  }
  function addTrace(s, tr) { if (!s.traces.includes(tr)) s.traces.push(tr); }

  function drawImg(s) {
    if (s.z.imgDeck.length === 0) {
      if (s.z.imgDiscard.length === 0) return null;
      s.z.imgDeck = shuffle(s.rng, 'imagery', s.z.imgDiscard);
      s.z.imgDiscard = [];
      s.stats.imgReshuffles++;
      log(s, '意象牌库耗尽，重洗弃牌堆');
    }
    return s.z.imgDeck.shift();
  }
  function drawTech(s) {
    if (s.z.techDeck.length === 0) {
      if (s.z.techDiscard.length === 0) return null;
      s.z.techDeck = shuffle(s.rng, 'technique', s.z.techDiscard);
      s.z.techDiscard = [];
      s.stats.techReshuffles++;
    }
    return s.z.techDeck.shift();
  }
  function refill(s, slot) { s.z.seen[slot] = drawImg(s); }
  function gain(s, id) { s.z.hand.push(id); s.queue.push({ ev: 'gain', id }); }
  function takeSeen(s, ch, reason) {
    const opts = s.z.seen.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
    if (opts.length === 0) return null;
    let slot = ch.pickSeen(s, { reason, options: opts });
    if (!opts.includes(slot)) throw new RuleError('BAD_CHOICE', `所见槽位 ${slot} 无牌`);
    const id = s.z.seen[slot];
    s.z.seen[slot] = null;
    gain(s, id);
    refill(s, slot);
    return id;
  }
  function removeFrom(arr, id) {
    const i = arr.indexOf(id);
    if (i < 0) throw new RuleError('NOT_IN_ZONE', `${id} 不在指定区域`);
    arr.splice(i, 1);
  }
  function discardImg(s, id) { removeFrom(s.z.hand, id); s.z.imgDiscard.push(id); }
  function bottomSeen(s, slot) { s.z.imgDeck.push(s.z.seen[slot]); s.z.seen[slot] = null; }

  // ───────── 触发队列：同一事件依次结算 天气 → 文房 → 行具 ─────────
  function processQueue(s, ch) {
    let guard = 0;
    while (s.queue.length) {
      if (++guard > 200) throw new RuleError('LOOP', '触发队列异常循环');
      const e = s.queue.shift();
      const wdef = defs[s.effWeather];
      const study = s.slots.study && defs[s.slots.study];
      const travel = s.slots.travel && defs[s.slots.travel];
      if (e.ev === 'gain') {
        const cat = catOf(e.id);
        if (!s.flags.weatherBonus && wdef.effect_id === 'gain_bonus' && wdef.params.category === cat) {
          s.flags.weatherBonus = true;
          addQuiet(s, wdef.params.quiet, 'weather');
          log(s, `${wdef.name}：获得${defs['I_' + cat]?.name || cat}，静意+1`);
        }
        if (study?.effect_id === 'guqin' && !s.flags.eq[study.id] && cat === 'SOUND') {
          s.flags.eq[study.id] = true;
          addQuiet(s, study.params.quiet, 'guqin');
          if (study.params.trace) addTrace(s, study.params.trace);
          log(s, '古琴触发');
        }
      } else if (e.ev === 'caifeng_end') {
        if (!s.flags.weatherBonus && wdef.effect_id === 'after_caifeng_refresh') {
          s.flags.weatherBonus = true;
          const slot = ch.pickRefresh(s, { reason: 'shanfeng' });
          if (slot != null && s.z.seen[slot]) { bottomSeen(s, slot); refill(s, slot); log(s, '山风：刷新所见'); }
        }
        if (travel?.effect_id === 'zhuzhang' && !s.flags.eq[travel.id]) {
          s.flags.eq[travel.id] = true;
          const opts = travel.params.traces;
          const tr = opts.length > 1 ? ch.pickTrace(s, { reason: 'zhuzhang', options: opts }) : opts[0];
          if (!opts.includes(tr)) throw new RuleError('BAD_CHOICE', '竹杖踪迹不合法');
          addTrace(s, tr);
          const slot = ch.pickRefresh(s, { reason: 'zhuzhang' });
          if (slot != null && s.z.seen[slot]) { bottomSeen(s, slot); refill(s, slot); }
          log(s, `竹杖：获得${tr}`);
        }
      } else if (e.ev === 'jingguan_end') {
        if (!s.flags.weatherBonus && wdef.effect_id === 'after_jingguan_swap') {
          s.flags.weatherBonus = true;
          const d = ch.pickDiscard(s, { reason: 'liuyun', optional: true });
          if (d && s.z.seen.some(Boolean)) { discardImg(s, d); takeSeen(s, ch, 'liuyun'); log(s, '流云：弃1取1'); }
        }
        if (travel?.effect_id === 'fengdeng' && !s.flags.eq[travel.id]) {
          s.flags.eq[travel.id] = true;
          addTrace(s, travel.params.trace);
          if (travel.params.quiet_if_weather.includes(s.effWeather)) addQuiet(s, travel.params.quiet, 'fengdeng');
          log(s, '风灯触发');
        }
      }
    }
  }

  // ───────── 开局 ─────────
  function blankState(seed, mode) {
    return {
      rulesetId: R.ruleset_id, mode, seed, phase: 'SETUP', day: 0, ap: 0, quiet: R.quiet.start,
      z: { imgDeck: [], imgDiscard: [], hand: [], seen: [null, null, null], techDeck: [], techDiscard: [], techHand: [], view: [], cost: [], sketch: null, removed: [], equipRow: [], equipDeck: [], poemsOut: [] },
      slots: { study: null, travel: null },
      poems: [], completed: {},
      weatherSeq: [], invSeq: [], effWeather: null, invitation: null,
      traces: [], pendingTrace: null,
      flags: { poem: false, invite: false, tip: false, weatherBonus: false, kongming: false, yandu: false, eq: {} },
      responses: 0, poemScore: 0, queue: [],
      rng: null,
      stats: { timedActions: 0, imgReshuffles: 0, techReshuffles: 0, quietOverflow: 0, quietGain: {}, actions: {}, tips: {}, techDrawn: 0, techEndDiscard: 0, guanzhao: 0, jiejing: 0, kongming: 0, invitesDeclined: 0, apWasted: 0, startEquip: null, bought: [] },
      log: [],
    };
  }

  function createRun({ seed = 'seed', mode = 'standard', setup = {}, fixture = null } = {}) {
    const s = blankState(seed, mode);
    if (fixture) return createFromFixture(s, fixture);
    s.rng = makeStreams(R.ruleset_id, seed);
    // S02 目标
    const small = shuffle(s.rng, 'poem', ofType('poem').filter((p) => p.size === 2).map((p) => p.id));
    const large = shuffle(s.rng, 'poem', ofType('poem').filter((p) => p.size === 3).map((p) => p.id));
    s.poems = [...small.slice(0, R.opening.poems_small), ...large.slice(0, R.opening.poems_large)];
    s.z.poemsOut = [...small.slice(R.opening.poems_small), ...large.slice(R.opening.poems_large)];
    // S03 发牌
    s.z.imgDeck = shuffle(s.rng, 'imagery', instancesOf('imagery'));
    s.z.techDeck = shuffle(s.rng, 'technique', [...instancesOf('action'), ...instancesOf('tip')]);
    for (let i = 0; i < R.opening.imagery; i++) s.z.hand.push(s.z.imgDeck.shift());
    for (let i = 0; i < 3; i++) s.z.seen[i] = s.z.imgDeck.shift();
    for (let i = 0; i < R.opening.technique; i++) s.z.techHand.push(s.z.techDeck.shift());
    // S04 天气与邀约
    s.weatherSeq = shuffle(s.rng, 'weather', instancesOf('weather')).map((x) => x.split('#')[0]);
    s.invSeq = shuffle(s.rng, 'invitation', instancesOf('invitation'));
    // S05 起手换牌
    const mull = setup.mulligan ? setup.mulligan(s) : [];
    if (mull.length > R.opening.mulligan_max) throw new RuleError('MULLIGAN', '起手最多换2张');
    const ordered = s.z.hand.filter((id) => mull.includes(id));
    for (const id of ordered) { removeFrom(s.z.hand, id); s.z.imgDeck.push(id); }
    for (let i = 0; i < ordered.length; i++) s.z.hand.push(s.z.imgDeck.shift());
    // S06 器物
    const eq = shuffle(s.rng, 'equipment', instancesOf('equipment'));
    const display = eq.slice(0, R.opening.equip_display);
    const pick = setup.pickEquip ? setup.pickEquip(s, display) : display[0];
    if (!display.includes(pick)) throw new RuleError('EQUIP', '只能从展示的3件中选择');
    s.slots[defs[pick].slot] = pick;
    s.stats.startEquip = pick;
    const rest = shuffle(s.rng, 'equipment', eq.filter((x) => x !== pick));
    s.z.equipRow = rest.slice(0, R.opening.equip_row);
    s.z.equipDeck = rest.slice(R.opening.equip_row);
    // S07
    startDay(s, setup.chooser);
    return s;
  }

  function createFromFixture(s, fx) {
    s.rng = makeStreams(R.ruleset_id, fx.reshuffle_seed);
    const ni = numberer();
    s.z.hand = fx.opening_hand.map(ni);
    s.z.seen = fx.opening_seen.map(ni);
    s.z.imgDeck = fx.imagery_deck.map(ni);
    const nt = numberer();
    s.z.techHand = fx.opening_technique.map(nt);
    s.z.techDeck = fx.technique_deck.map(nt);
    s.poems = [...fx.poems];
    s.z.poemsOut = ofType('poem').map((p) => p.id).filter((id) => !fx.poems.includes(id));
    s.weatherSeq = [...fx.weather];
    s.invSeq = [...fx.invitations];
    s.slots[defs[fx.equip_pick].slot] = fx.equip_pick;
    s.stats.startEquip = fx.equip_pick;
    s.z.equipRow = [...fx.equip_row];
    s.z.equipDeck = [...fx.equip_deck];
    return s; // 由调用方 startDay
  }

  // ───────── 晨起 ─────────
  function startDay(s, ch) {
    s.day++;
    s.phase = 'DAY_START';
    s.ap = R.ap_per_day;
    s.traces = [];
    s.flags = { poem: false, invite: false, tip: false, weatherBonus: false, kongming: false, yandu: false, eq: {} };
    s.effWeather = s.weatherSeq[s.day - 1];
    s.invitation = s.invSeq[s.day - 1];
    if (s.pendingTrace) { addTrace(s, s.pendingTrace); s.pendingTrace = null; }
    if (s.slots.study === 'E02' && s.z.sketch) {
      const id = s.z.sketch; s.z.sketch = null; gain(s, id); log(s, '画稿归手');
      processQueue(s, ch);
    }
    const study = s.slots.study && defs[s.slots.study];
    if (study?.effect_id === 'shuxia' && study.params.morning_swap && s.z.hand.length && s.z.seen.some(Boolean)) {
      const d = ch.pickDiscard(s, { reason: 'shuxia', optional: true });
      if (d) { discardImg(s, d); takeSeen(s, ch, 'shuxia'); processQueue(s, ch); log(s, '书匣：晨起换牌'); }
    }
    const t = drawTech(s);
    if (t) { s.z.techHand.push(t); s.stats.techDrawn++; }
    s.phase = 'ACTION_IDLE';
  }

  // ───────── 合法性 ─────────
  const inHand = (s, id) => s.z.hand.includes(id);
  const handCats = (s) => s.z.hand.map(catOf);

  // 校验成景支付，返回 null 或错误码
  function checkPoem(s, a) {
    const p = defs[a.poem];
    if (!p || p.type !== 'poem' || !s.poems.includes(a.poem)) return '目标不在本局';
    if (s.completed[a.poem]) return '目标已完成';
    if (s.flags.poem) return '今日已成景';
    if (s.ap < 1) return '时辰不足';
    const pay = a.pay || [];
    if (pay.length !== p.recipe.length) return `需要${p.recipe.length}张实体意象`;
    if (new Set(pay).size !== pay.length || !pay.every((id) => inHand(s, id))) return '支付牌不在手中';
    const native = pay.map(catOf);
    const sameMulti = (x, y) => [...x].sort().join() === [...y].sort().join();
    if (!a.convert) return sameMulti(native, p.recipe) ? null : '类别不匹配';
    const cv = a.convert;
    if (!pay.includes(cv.id)) return '转换牌不在支付中';
    if (sameMulti(native, p.recipe)) return '原生已匹配，不允许额外转换';
    const conv = pay.map((id) => (id === cv.id ? cv.as : catOf(id)));
    if (!sameMulti(conv, p.recipe)) return '转换后仍不匹配';
    if (cv.via === 'guanzhao') { if (s.quiet < R.abilities.guanzhao.quiet_cost) return '静意不足'; }
    else if (cv.via === 'jiejing') {
      if (!s.z.techHand.includes(cv.tip) || defOf(cv.tip).effect_id !== 'jiejing') return '没有借景成章';
      if (R.jiejing_uses_tip_limit && s.flags.tip) return '今日已使用锦囊';
    } else return '未知转换方式';
    return null;
  }

  function check(s, a) {
    if (s.phase !== 'ACTION_IDLE') return '不在行动空档';
    const needAp = () => (s.ap < 1 ? '时辰不足' : null);
    switch (a.type) {
      case 'caifeng': {
        if (needAp()) return needAp();
        if (a.mode === 'public') {
          if (!s.z.seen.some(Boolean)) return '所见为空';
          if (a.boat && !boatEligible(s)) return '轻舟不可用';
          return null;
        }
        if (a.mode === 'blind') {
          if (a.boat) return '轻舟不能替代盲摸';
          return s.z.imgDeck.length + s.z.imgDiscard.length ? null : '意象库与弃牌堆皆空';
        }
        return '采风方式未知';
      }
      case 'jingguan': return needAp() || (s.quiet >= QMAX ? '静意已满' : null);
      case 'yingyao':
        if (needAp()) return needAp();
        if (s.flags.invite) return '今日已应邀';
        if (!inHand(s, a.pay) || catOf(a.pay) !== defs[s.invitation].pay) return '邀约素材不符';
        return null;
      case 'chengjing': return checkPoem(s, a);
      case 'zhiban':
        if (needAp()) return needAp();
        if (!s.z.equipRow[a.row]) return '器物栏该位置为空';
        return inHand(s, a.pay) ? null : '需要支付1张意象';
      case 'yandu': {
        const cfg = R.basic_actions.yandu;
        if (cfg.mode === 'pitch') { // v1.1：弃1技巧换静意，不耗时辰，每日一次
          if (s.flags.yandu) return '今日已研读';
          if (!s.z.techHand.includes(a.card)) return '需要弃1张技巧牌';
          return s.quiet >= QMAX ? '静意已满' : null;
        }
        if (needAp()) return needAp();
        return s.z.techDeck.length + s.z.techDiscard.length ? null : '技巧库与弃牌堆皆空';
      }
      case 'play': {
        if (!s.z.techHand.includes(a.card)) return '技巧牌不在手中';
        const d = defOf(a.card);
        if (d.type === 'action') return needAp();
        if (d.type !== 'tip') return '不是技巧牌';
        if (d.timing !== 'idle') return '该锦囊只能在成景响应中使用';
        if (s.flags.tip) return '今日已使用锦囊';
        switch (d.effect_id) {
          case 'linguang': return s.quiet >= QMAX ? '静意已满' : null;
          case 'yibu': {
            const sl = a.slots || [];
            if (sl.length < 1 || sl.length > 3 || new Set(sl).size !== sl.length) return '需选择1至3个所见槽位';
            return sl.every((i) => s.z.seen[i]) ? null : '所选槽位无牌';
          }
          case 'kuizeng': return s.z.seen.some(Boolean) ? null : '所见为空';
          case 'liuzhu':
            if (s.day >= R.days) return '最后一日不能保留踪迹';
            return s.traces.includes(a.trace) ? null : '该踪迹本日不存在';
          case 'suiyu':
            return ['W01', 'W02', 'W03', 'W04'].includes(a.weather) && a.weather !== s.effWeather ? null : '必须改为另一种天气';
          default: return '未知锦囊';
        }
      }
      case 'kongming': {
        const k = R.abilities.kongming;
        if (!k) return '本规则版本没有空明';
        if (s.flags.kongming) return '今日已使用空明';
        if (s.quiet < k.quiet_cost) return '静意不足';
        if (!k.traces.includes(a.trace)) return '空明不能获得该踪迹';
        return s.traces.includes(a.trace) ? '已有该踪迹' : null;
      }
      default: return '未知动作';
    }
  }
  function boatEligible(s) {
    const t = s.slots.travel && defs[s.slots.travel];
    return t?.effect_id === 'qingzhou' && !s.flags.eq[t.id];
  }

  // ───────── 执行 ─────────
  function perform(s, a, ch) {
    const err = check(s, a);
    if (err) throw new RuleError('ILLEGAL', `${a.type}: ${err}`);
    bump(s.stats.actions, a.type === 'play' ? defOf(a.card).id : a.type);
    const spendAp = () => { s.ap--; s.stats.timedActions++; };
    switch (a.type) {
      case 'caifeng': {
        spendAp();
        if (a.mode === 'public') {
          const eligible = boatEligible(s);
          if (eligible) s.flags.eq[s.slots.travel] = true; // 首次合格公开采风即消耗轻舟机会
          if (a.boat) {
            const t = defs[s.slots.travel];
            takeSeen(s, ch, 'boat1'); takeSeen(s, ch, 'boat2');
            const d = ch.pickDiscard(s, { reason: 'boat', optional: false });
            discardImg(s, d);
            addTrace(s, t.params.trace);
            log(s, '轻舟采风');
          } else takeSeen(s, ch, 'caifeng');
        } else {
          const id = drawImg(s);
          if (id) gain(s, id);
        }
        s.queue.push({ ev: 'caifeng_end' });
        break;
      }
      case 'jingguan':
        spendAp(); addQuiet(s, R.basic_actions.jingguan.quiet, 'jingguan');
        s.queue.push({ ev: 'jingguan_end' });
        break;
      case 'yingyao':
        spendAp(); doInvite(s, ch, a.pay);
        break;
      case 'chengjing': doPoem(s, ch, a, spendAp); break;
      case 'zhiban': {
        spendAp();
        discardImg(s, a.pay);
        const e = s.z.equipRow[a.row];
        const slot = defs[e].slot;
        const old = s.slots[slot];
        if (old) {
          s.z.removed.push(old);
          if (old === 'E02' && s.z.sketch) { s.z.imgDiscard.push(s.z.sketch); s.z.sketch = null; }
        }
        s.slots[slot] = e;
        s.flags.eq[e] = false;
        s.z.equipRow[a.row] = s.z.equipDeck.length ? s.z.equipDeck.shift() : null;
        s.stats.bought.push(e);
        log(s, `置办${defs[e].name}`);
        break;
      }
      case 'yandu': {
        const cfg = R.basic_actions.yandu;
        if (cfg.mode === 'pitch') {
          removeFrom(s.z.techHand, a.card); s.z.techDiscard.push(a.card);
          s.flags.yandu = true;
          addQuiet(s, cfg.quiet, 'yandu');
          log(s, `研读：弃${defOf(a.card).name}，静意+${cfg.quiet}`);
          break;
        }
        spendAp();
        const view = [];
        for (let i = 0; i < cfg.view; i++) { const t = drawTech(s); if (t) view.push(t); }
        const k = Math.min(cfg.take, view.length);
        const keep = ch.pickView(s, { reason: 'yandu', cards: view, keep: k });
        if (keep.length !== k || !keep.every((x) => view.includes(x))) throw new RuleError('BAD_CHOICE', '研读选择数量不对');
        for (const id of view) (keep.includes(id) ? s.z.techHand : s.z.techDeck).push(id);
        break;
      }
      case 'play': playTech(s, ch, a, spendAp); break;
      case 'kongming':
        s.quiet -= R.abilities.kongming.quiet_cost;
        s.flags.kongming = true;
        addTrace(s, a.trace);
        s.stats.kongming++;
        log(s, `空明：获得${a.trace}`);
        break;
    }
    processQueue(s, ch);
    return s;
  }

  function doInvite(s, ch, pay) {
    s.flags.invite = true;
    discardImg(s, pay);
    takeSeen(s, ch, 'invite1'); takeSeen(s, ch, 'invite2');
    addTrace(s, 'COMPANY');
    s.responses++;
    log(s, `应邀${defs[s.invitation].name}`);
  }

  function doPoem(s, ch, a, spendAp) {
    const p = defs[a.poem];
    spendAp();
    s.flags.poem = true;
    if (a.convert?.via === 'guanzhao') { s.quiet -= R.abilities.guanzhao.quiet_cost; s.stats.guanzhao++; }
    if (a.convert?.via === 'jiejing') {
      removeFrom(s.z.techHand, a.convert.tip); s.z.techDiscard.push(a.convert.tip);
      if (R.jiejing_uses_tip_limit) s.flags.tip = true;
      s.stats.jiejing++; bump(s.stats.tips, 'T03');
    }
    for (const id of a.pay) removeFrom(s.z.hand, id);
    s.z.cost = [...a.pay];
    // 费用提交后的条件快照
    const env = { weather: s.effWeather, traces: [...s.traces], quiet: s.quiet };
    const ok = evalCond(p.verify, env);
    const pts = p.base + (ok ? p.verify_bonus : 0);
    s.poemScore += pts;
    s.completed[a.poem] = { day: s.day, pay: [...a.pay], convert: a.convert || null, env, verified: ok, points: pts };
    log(s, `成景${p.name} ${p.base}${ok ? '+2' : ''}`);
    if (p.reward.quiet) addQuiet(s, p.reward.quiet, 'smallPoem');
    if (p.sketch_eligible && s.slots.study === 'E02' && !s.z.sketch && (!defs.E02.params.require_verified || ok)) {
      const k = ch.pickSketch(s, { cards: [...s.z.cost] });
      if (k) { if (!s.z.cost.includes(k)) throw new RuleError('BAD_CHOICE', '画稿须来自本次支付'); s.z.sketch = k; s.z.cost = s.z.cost.filter((x) => x !== k); }
    }
    s.z.imgDiscard.push(...s.z.cost);
    s.z.cost = [];
  }

  function playTech(s, ch, a, spendAp) {
    const d = defOf(a.card);
    removeFrom(s.z.techHand, a.card);
    s.z.techDiscard.push(a.card);
    if (d.type === 'action') spendAp();
    else { s.flags.tip = true; bump(s.stats.tips, d.id); }
    const P = d.params;
    switch (d.effect_id) {
      case 'fanzhou': takeSeen(s, ch, 'fanzhou'); { const id = drawImg(s); if (id) gain(s, id); } addTrace(s, P.trace); break;
      case 'denggao': {
        const view = [];
        for (let i = 0; i < P.view; i++) { const id = drawImg(s); if (id) view.push(id); }
        const k = Math.min(P.take, view.length);
        const keep = ch.pickView(s, { reason: 'denggao', cards: view, keep: k });
        if (keep.length !== k || !keep.every((x) => view.includes(x))) throw new RuleError('BAD_CHOICE', '登高选择数量不对');
        for (const id of view) { if (keep.includes(id)) gain(s, id); else s.z.imgDeck.push(id); }
        addTrace(s, P.trace); break;
      }
      case 'fuqin': case 'yeyou':
        takeSeen(s, ch, d.effect_id); addQuiet(s, P.quiet, d.effect_id); addTrace(s, P.trace); break;
      case 'fangyou': {
        takeSeen(s, ch, 'fangyou'); addTrace(s, 'COMPANY');
        if (!s.flags.invite) {
          const pay = ch.fangyouInvite(s, { need: defs[s.invitation].pay });
          if (pay) {
            if (!inHand(s, pay) || catOf(pay) !== defs[s.invitation].pay) throw new RuleError('BAD_CHOICE', '访友应邀素材不符');
            doInvite(s, ch, pay);
          }
        }
        break;
      }
      case 'caixie': {
        takeSeen(s, ch, 'caixie');
        const x = ch.pickDiscard(s, { reason: 'caixie', optional: true });
        if (x) { discardImg(s, x); takeSeen(s, ch, 'caixie2'); }
        addTrace(s, P.trace); break;
      }
      case 'linguang': addQuiet(s, P.quiet, 'linguang'); break;
      case 'yibu': {
        const sl = [...a.slots].sort((x, y) => x - y);
        for (const i of sl) bottomSeen(s, i);
        for (const i of sl) refill(s, i);
        break;
      }
      case 'kuizeng': takeSeen(s, ch, 'kuizeng'); break;
      case 'liuzhu': s.pendingTrace = a.trace; break;
      case 'suiyu': s.effWeather = a.weather; break;
      default: throw new RuleError('NO_EFFECT', `未实现效果 ${d.effect_id}`);
    }
    log(s, `打出${d.name}`);
  }

  // ───────── 日末 ─────────
  function endDay(s, ch) {
    if (s.phase !== 'ACTION_IDLE') throw new RuleError('ILLEGAL', '不在行动空档');
    s.stats.apWasted += s.ap;
    if (!s.flags.invite) s.stats.invitesDeclined++;
    s.phase = 'DAY_END_DISCARD';
    const study = s.slots.study && defs[s.slots.study];
    const lim = study?.effect_id === 'shuxia' ? study.params.hand_limit : R.hand_limit.imagery;
    const over = s.z.hand.length - lim;
    if (over > 0) {
      const ids = ch.endDiscard(s, { kind: 'imagery', count: over });
      if (ids.length !== over) throw new RuleError('BAD_CHOICE', '日末意象弃牌数量不对');
      for (const id of ids) discardImg(s, id);
    }
    const overT = s.z.techHand.length - R.hand_limit.technique;
    if (overT > 0) {
      const ids = ch.endDiscard(s, { kind: 'technique', count: overT });
      if (ids.length !== overT) throw new RuleError('BAD_CHOICE', '日末技巧弃牌数量不对');
      for (const id of ids) { removeFrom(s.z.techHand, id); s.z.techDiscard.push(id); }
      s.stats.techEndDiscard += overT;
    }
    s.ap = 0;
    if (s.day >= R.days) { s.phase = 'RUN_END'; return s; }
    startDay(s, ch);
    return s;
  }

  // ───────── 计分与终局 ─────────
  function score(s) {
    const company = Math.min(s.responses, R.scoring.company_cap);
    return { poem: s.poemScore, company, total: s.poemScore + company, poems: Object.keys(s.completed).length };
  }
  function result(s) {
    const sc = score(s);
    const m = R.modes[s.mode];
    return { ...sc, win: m ? sc.total >= m.score && sc.poems >= m.poems : null };
  }

  // ───────── 守恒检查 ─────────
  function checkInvariants(s) {
    const img = [...s.z.imgDeck, ...s.z.imgDiscard, ...s.z.hand, ...s.z.seen.filter(Boolean), ...s.z.view, ...s.z.cost, ...(s.z.sketch ? [s.z.sketch] : [])];
    const tech = [...s.z.techDeck, ...s.z.techDiscard, ...s.z.techHand];
    const eq = [...s.z.equipRow.filter(Boolean), ...s.z.equipDeck, ...s.z.removed, ...Object.values(s.slots).filter(Boolean)];
    const errs = [];
    const uniq = (arr, n, name) => {
      if (arr.length !== n) errs.push(`${name} 数量 ${arr.length}≠${n}`);
      if (new Set(arr).size !== arr.length) errs.push(`${name} 存在重复实例`);
    };
    uniq(img, 24, '意象'); uniq(tech, 24, '技巧'); uniq(eq, 6, '器物');
    if (s.ap < 0 || s.ap > R.ap_per_day) errs.push('时辰越界');
    if (s.quiet < 0 || s.quiet > QMAX) errs.push('静意越界');
    if (score(s).total > R.max_score) errs.push('分数超过理论上限');
    return errs;
  }

  // ───────── 合法动作枚举（供提示与机器人使用；不读取隐藏牌序） ─────────
  function poemPayments(s, pid) {
    const p = defs[pid];
    const byCat = {};
    for (const id of s.z.hand) (byCat[catOf(id)] ||= []).push(id);
    const out = [];
    const need = [...p.recipe];
    // 原生
    const nativeIds = [];
    const used = {};
    let okNative = true;
    for (const c of need) {
      const k = used[c] || 0;
      if (!byCat[c] || byCat[c].length <= k) { okNative = false; break; }
      nativeIds.push(byCat[c][k]); used[c] = k + 1;
    }
    if (okNative) { out.push({ type: 'chengjing', poem: pid, pay: nativeIds }); return out; }
    // 单张转换：缺恰好一类
    const missing = [];
    const used2 = {};
    const have = [];
    for (const c of need) {
      const k = used2[c] || 0;
      if (byCat[c] && byCat[c].length > k) { have.push(byCat[c][k]); used2[c] = k + 1; } else missing.push(c);
    }
    if (missing.length !== 1) return out;
    const spare = s.z.hand.filter((id) => !have.includes(id));
    const seenCat = new Set();
    for (const id of spare) {
      const c = catOf(id);
      if (seenCat.has(c)) continue; seenCat.add(c);
      const pay = [...have, id];
      const conv = { id, as: missing[0] };
      if (!R.abilities.guanzhao || s.quiet >= R.abilities.guanzhao.quiet_cost)
        out.push({ type: 'chengjing', poem: pid, pay, convert: { ...conv, via: 'guanzhao' } });
      const jj = s.z.techHand.find((t) => defOf(t).effect_id === 'jiejing');
      if (jj && !(R.jiejing_uses_tip_limit && s.flags.tip))
        out.push({ type: 'chengjing', poem: pid, pay, convert: { ...conv, via: 'jiejing', tip: jj } });
    }
    return out;
  }

  function legalActions(s) {
    if (s.phase !== 'ACTION_IDLE') return [];
    const acts = [];
    const push = (a) => { if (!check(s, a)) acts.push(a); };
    push({ type: 'caifeng', mode: 'public' });
    if (boatEligible(s)) push({ type: 'caifeng', mode: 'public', boat: true });
    push({ type: 'caifeng', mode: 'blind' });
    push({ type: 'jingguan' });
    if (R.basic_actions.yandu.mode === 'pitch') { const seenT = new Set(); for (const t of s.z.techHand) { const d = defOf(t).id; if (!seenT.has(d)) { seenT.add(d); push({ type: 'yandu', card: t }); } } }
    else push({ type: 'yandu' });
    const invCat = s.invitation && defs[s.invitation].pay;
    const invCard = s.z.hand.find((id) => catOf(id) === invCat);
    if (invCard) push({ type: 'yingyao', pay: invCard });
    for (const pid of s.poems) if (!s.completed[pid]) for (const a of poemPayments(s, pid)) push(a);
    s.z.equipRow.forEach((e, row) => {
      if (!e) return;
      const seen = new Set();
      for (const id of s.z.hand) { const c = catOf(id); if (!seen.has(c)) { seen.add(c); push({ type: 'zhiban', row, pay: id }); } }
    });
    const seenDef = new Set();
    for (const t of s.z.techHand) {
      const d = defOf(t);
      if (seenDef.has(d.id)) continue; seenDef.add(d.id);
      switch (d.effect_id) {
        case 'yibu': for (const sl of [[0], [1], [2], [0, 1], [0, 2], [1, 2], [0, 1, 2]]) push({ type: 'play', card: t, slots: sl }); break;
        case 'liuzhu': for (const tr of s.traces) push({ type: 'play', card: t, trace: tr }); break;
        case 'suiyu': for (const w of ['W01', 'W02', 'W03', 'W04']) push({ type: 'play', card: t, weather: w }); break;
        case 'jiejing': break;
        default: push({ type: 'play', card: t });
      }
    }
    if (R.abilities.kongming) for (const tr of R.abilities.kongming.traces) push({ type: 'kongming', trace: tr });
    return acts;
  }

  return {
    defs, rules: R, catOf, defOf, evalCond,
    createRun, startDay, perform, endDay, check, legalActions, poemPayments,
    score, result, checkInvariants, boatEligible,
  };
}
