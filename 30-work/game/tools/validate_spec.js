// 结构校验 + 固定八日回归（规格书附录B QA001/QA002/QA069 及守恒检查）。
// 用法：node tools/validate_spec.js
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeEngine } from '../engine/engine.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`); if (!cond) fails++; };

// ───────── 结构校验 ─────────
function structural(ver) {
  console.log(`\n[结构] ${ver}`);
  const cards = load(`data/${ver}/cards.json`);
  const rules = load(`data/${ver}/rules.json`);
  const cs = cards.cards;
  const ids = cs.map((c) => c.id);
  ok(new Set(ids).size === ids.length, `卡面ID唯一（${ids.length}）`);
  ok(cs.length === 49, `卡面种数 49（实际 ${cs.length}）`);
  const total = cs.reduce((a, c) => a + c.copies, 0);
  ok(total === 83, `实体总数 83（实际 ${total}）`);
  const count = (t) => cs.filter((c) => c.type === t).reduce((a, c) => a + c.copies, 0);
  ok(count('imagery') === 24 && count('action') + count('tip') === 24 && count('equipment') === 6, '意象24 / 技巧24 / 器物6');
  ok(count('poem') === 12 && cs.filter((c) => c.type === 'poem' && c.size === 2).length === 6, '诗景12（二材6、三材6）');
  ok(count('weather') === 8 && count('invitation') === 8, '天气8 / 邀约8');
  const cats = Object.keys(cards.categories);
  const ops = new Set(cards.condition_ops);
  const walk = (n) => ops.has(n.op) && (n.op === 'any' || n.op === 'all' ? n.args.every(walk) : true);
  ok(cs.filter((c) => c.type === 'poem').every((p) => p.recipe.every((r) => cats.includes(r)) && walk(p.verify)), '诗景配方类别与条件AST合法');
  ok(cs.filter((c) => c.type === 'invitation').every((n) => cats.includes(n.pay)), '邀约支付类别合法');
  ok(rules.ruleset_id === cards.ruleset_id, 'rules 与 cards 规则集一致');
  // 理论上限
  const E = makeEngine(cards, rules);
  const poems = cs.filter((c) => c.type === 'poem');
  const max = 3 * 3 + 3 * 5 + 6 * 2 + rules.scoring.company_cap;
  ok(max === rules.max_score, `理论上限 ${max} = rules.max_score`);
  return E;
}

// ───────── 固定八日回归 ─────────
function replay(fx, ver) {
  console.log(`\n[固定八日] ${fx.fixture_id} @ ${ver}`);
  const E = makeEngine(load(`data/${ver}/cards.json`), load(`data/${ver}/rules.json`));
  const cat = E.catOf;
  let want = {}; // 当前步骤的期望选择
  const pickByCat = (list, c) => list.find((id) => cat(id) === c);
  const ch = {
    pickSeen(s, ctx) {
      const c = want.take.shift();
      const slot = ctx.options.find((i) => cat(s.z.seen[i]) === c);
      if (slot === undefined) throw new Error(`第${s.day}日 所见中没有 ${c}：${s.z.seen.map(cat)}`);
      return slot;
    },
    pickDiscard(s, ctx) {
      if (ctx.reason === 'boat' || ctx.reason === 'caixie') {
        // 轻舟弃牌：弃最近获得的同类
        const id = [...s.z.hand].reverse().find((x) => cat(x) === want.discard);
        return id;
      }
      return null;
    },
    pickView(s, ctx) {
      const keep = []; const pool = [...ctx.cards];
      for (const c of want.keep) { const id = pool.find((x) => cat(x) === c && !keep.includes(x)); keep.push(id); }
      return keep;
    },
    pickRefresh() { return null; },
    pickTrace(s, ctx) { return ctx.options[0]; },
    pickSketch(s, ctx) { return want.sketch ? pickByCat(ctx.cards, want.sketch) : null; },
    fangyouInvite(s) {
      if (!want.invite) return null;
      want.take = [...want.invite.take];
      return pickByCat(s.z.hand, want.invite.pay);
    },
    endDiscard(s, ctx) {
      if (ctx.kind === 'imagery') return (want.endDiscard || []).map((c) => pickByCat(s.z.hand, c));
      return s.z.techHand.slice(0, ctx.count);
    },
  };
  const s = E.createRun({ fixture: fx });
  E.startDay(s, ch);
  const handCats = () => s.z.hand.map(cat).sort().join(',');
  for (const dayPlan of fx.script) {
    if (s.day !== dayPlan.day) throw new Error(`日期错位 ${s.day}`);
    for (const st of dayPlan.steps) {
      want = { take: [], ...st };
      const tech = (d) => s.z.techHand.find((t) => t.split('#')[0] === d);
      let a;
      switch (st.do) {
        case 'tip':
          want.take = st.take ? [st.take] : [];
          a = { type: 'play', card: tech(st.card), trace: st.trace }; break;
        case 'action':
          want.take = st.take ? [st.take] : [];
          a = { type: 'play', card: tech(st.card) }; break;
        case 'poem': {
          const pay = []; const pool = [...s.z.hand];
          for (const c of st.pay) { const id = pool.find((x) => cat(x) === c && !pay.includes(x)); pay.push(id); }
          a = { type: 'poem', poem: st.poem, pay };
          a.type = 'chengjing';
          if (st.convert) {
            a.convert = { id: pay[st.pay.indexOf(st.convert.card)], as: st.convert.as, via: st.convert.via };
            if (st.convert.via === 'jiejing') a.convert.tip = tech('T03');
          }
          break;
        }
        case 'yingyao':
          want.take = [...st.take];
          a = { type: 'yingyao', pay: pickByCat(s.z.hand, st.pay) }; break;
        case 'zhiban':
          a = { type: 'zhiban', pay: pickByCat(s.z.hand, st.pay), row: s.z.equipRow.indexOf(st.equip) }; break;
        case 'caifeng':
          want.take = [...st.take];
          a = { type: 'caifeng', mode: st.mode, boat: st.boat }; break;
        default: throw new Error(st.do);
      }
      E.perform(s, a, ch);
      const inv = E.checkInvariants(s);
      if (inv.length) { ok(false, `第${s.day}日 ${st.do} 后守恒失败：${inv.join('；')}`); }
    }
    want = { endDiscard: dayPlan.end_discard };
    const exp = fx.expected_daily[dayPlan.day - 1];
    const sc = E.score(s);
    // 日末前快照手牌需先弃牌，因此在 endDay 内部比较不便：先执行弃牌后的比较
    const before = { ap: s.ap };
    const dayNo = s.day;
    // 执行日末弃牌但在晨起前比较：拆成两段
    const handAfterDiscard = (() => {
      const h = [...s.z.hand];
      for (const c of dayPlan.end_discard || []) h.splice(h.findIndex((x) => cat(x) === c), 1);
      return h.map(cat).sort().join(',');
    })();
    const sketchCat = s.z.sketch ? cat(s.z.sketch) : null;
    const good = sc.poem === exp.poem_score && s.responses === exp.responses && sc.total === exp.total && s.quiet === exp.quiet
      && handAfterDiscard === [...exp.hand].sort().join(',') && sketchCat === exp.sketch && before.ap === 0;
    ok(good, `第${dayNo}日 日末：诗景${sc.poem} 应邀${s.responses} 总分${sc.total} 静意${s.quiet} 手牌[${handAfterDiscard}] 画稿${sketchCat ?? '无'}`
      + (good ? '' : `  ← 期望 诗景${exp.poem_score} 应邀${exp.responses} 总分${exp.total} 静意${exp.quiet} 手牌[${[...exp.hand].sort()}] 画稿${exp.sketch ?? '无'}`));
    E.endDay(s, ch);
  }
  const f = fx.expected_final;
  const r = E.result(s);
  ok(s.stats.timedActions === f.timed_actions, `耗时行动 ${s.stats.timedActions}/${f.timed_actions}`);
  ok(r.poems === f.poems && r.poem === f.poem_score && r.company === f.company && r.total === f.total, `完成${r.poems}景 诗景${r.poem} 交游${r.company} 总分${r.total}`);
  ok(s.stats.imgReshuffles === f.imagery_reshuffles, `意象重洗 ${s.stats.imgReshuffles} 次`);
  ok(s.z.techHand.map((t) => t.split('#')[0]).sort().join() === [...f.technique_hand].sort().join(), `剩余技巧 ${s.z.techHand.map((t) => E.defOf(t).name).join('、')}`);
  ok(E.checkInvariants(s).length === 0, '全程实体守恒（意象24 / 技巧24 / 器物6）');
  ok(r.win === true, '标准模式通关');
}

// ───────── 若干边界断言（附录B节选） ─────────
function edgeCases() {
  console.log('\n[边界用例节选]');
  const E = makeEngine(load('data/v1.0/cards.json'), load('data/v1.0/rules.json'));
  const fx = load('data/fixtures/playthrough_v1.0.json');
  const nop = { pickSeen: (s, c) => c.options[0], pickDiscard: () => null, pickView: (s, c) => c.cards.slice(0, c.keep), pickRefresh: () => null, pickTrace: (s, c) => c.options[0], pickSketch: () => null, fangyouInvite: () => null, endDiscard: (s, c) => (c.kind === 'imagery' ? s.z.hand : s.z.techHand).slice(0, c.count) };
  const fresh = () => { const s = E.createRun({ fixture: fx }); E.startDay(s, nop); return s; };
  const illegal = (s, a) => { try { E.perform(s, a, nop); return false; } catch (e) { return e.code === 'ILLEGAL'; } };

  let s = fresh();
  ok(s.z.hand.length === 4 && s.z.techHand.length === 3 && s.z.seen.filter(Boolean).length === 3 && s.ap === 2 && s.quiet === 0, 'QA004 初始数量：意象4 技巧3 所见3 时辰2 静意0');
  s = fresh(); s.quiet = 2;
  ok(illegal(s, { type: 'jingguan' }) && s.ap === 2, 'QA010 静意满时不可静观，不扣时辰');
  s = fresh();
  ok(illegal(s, { type: 'yingyao', pay: s.z.hand.find((x) => E.catOf(x) === 'SOUND') }), 'QA012 邀约类别不符被拒绝');
  s = fresh();
  ok(illegal(s, { type: 'chengjing', poem: 'P09', pay: s.z.hand.slice(0, 2) }), 'QA018 三材景只付2张被拒绝');
  s = fresh(); s.quiet = 1;
  const pay = ['I_WOOD#1', 'I_SOUND#1', 'I_HUMAN#1'];
  ok(illegal(s, { type: 'chengjing', poem: 'P01', pay: ['I_WOOD#1', 'I_SOUND#1'], convert: { id: 'I_WOOD#1', as: 'WOOD', via: 'guanzhao' } }), 'QA019/6.1 原生已匹配时不允许额外转换');
  s = fresh();
  const kz = s.z.techHand.find((t) => t.startsWith('T04'));
  E.perform(s, { type: 'play', card: kz }, nop);
  s.z.techHand.push('T03#1'); s.z.techDeck.splice(s.z.techDeck.indexOf('T03#1'), 1);
  ok(illegal(s, { type: 'chengjing', poem: 'P09', pay: ['I_TRAVEL#1', 'I_HUMAN#1', 'I_WOOD#1'], convert: { id: 'I_WOOD#1', as: 'LIGHT', via: 'jiejing', tip: 'T03#1' } }), 'QA030 已用馈赠后不能再响应借景（v1.0）');
  s = fresh(); s.traces = ['COMPANY'];
  s.z.techHand.push('T05#1'); s.z.techDeck.splice(s.z.techDeck.indexOf('T05#1'), 1);
  const legalDay1 = !E.check(s, { type: 'play', card: 'T05#1', trace: 'COMPANY' });
  s.day = 8;
  ok(legalDay1 && illegal(s, { type: 'play', card: 'T05#1', trace: 'COMPANY' }), 'QA038 第1日可留住片刻，第8日拒绝');
  // v1.1 借景不占锦囊名额
  const E2 = makeEngine(load('data/v1.1/cards.json'), load('data/v1.1/rules.json'));
  s = E2.createRun({ fixture: fx }); E2.startDay(s, nop);
  E2.perform(s, { type: 'play', card: s.z.techHand.find((t) => t.startsWith('T04')) }, nop);
  s.z.techHand.push('T03#1'); s.z.techDeck.splice(s.z.techDeck.indexOf('T03#1'), 1);
  s.z.hand.push('I_LIGHT#4'); s.z.imgDeck.splice(s.z.imgDeck.indexOf('I_LIGHT#4'), 1);
  let okv = true; try { E2.perform(s, { type: 'chengjing', poem: 'P09', pay: ['I_TRAVEL#1', 'I_HUMAN#1', 'I_WOOD#1'], convert: { id: 'I_WOOD#1', as: 'LIGHT', via: 'jiejing', tip: 'T03#1' } }, nop); } catch (e) { okv = false; }
  ok(okv, 'C06 v1.1：已用馈赠后仍可响应借景');
  s = E2.createRun({ fixture: fx }); E2.startDay(s, nop); s.quiet = 2;
  E2.perform(s, { type: 'kongming', trace: 'SUMMIT' }, nop);
  ok(s.quiet === 0 && s.traces.includes('SUMMIT') && illegal(s, { type: 'kongming', trace: 'COMPANY' }), 'C02 v1.1：空明消耗2静意得登高；不能得会友');
}

structural('v1.0');
structural('v1.1');
const fx = load('data/fixtures/playthrough_v1.0.json');
try { replay(fx, 'v1.0'); } catch (e) { ok(false, `回放异常：${e.message}`); console.error(e.stack); }
try { edgeCases(); } catch (e) { ok(false, `边界用例异常：${e.message}`); console.error(e.stack); }
console.log(fails ? `\n失败 ${fails} 项` : '\n全部通过');
process.exit(fails ? 1 : 0);
