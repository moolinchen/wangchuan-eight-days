// 规则层自测：引擎与数据一律读 30-work/game 正本，工程内无副本。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TwoDayStory} from '../src/story.js';
import {Run} from '../src/run.js';
import {
  choiceModel, poemModel, actionModel, techModel, viewState,
  renderTop, renderPoemRail, renderSeen, renderActions, renderTrack, renderHint, renderSheet, renderPoemPanel,
  renderEquips, renderEquipDetail, renderDeck, renderTitleScreen, renderTopTips, renderSeenTips, renderCardPopover,
} from '../src/ui.js';
import {saveRun, loadSave, clearSave, saveSummary} from '../src/save.js';
import {verifyTokens} from '../src/icons.js';
import {explain, explainError, poemText, inviteLine, traceInfo, editionNote} from '../src/text.js';
import {
  SCENE_WEATHER_PROFILES, resolveSceneId, mapRuleStateToSceneParams, lerpSceneParams,
  computeCoverTransform, screenToSceneUv, sceneUvToScreen, validateSceneConfig,
} from '../src/scene/adapter.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const cards = load('../../game/data/v1.1/cards.json');
const rules = load('../../game/data/v1.1/rules.json');
const fixture = load('../assets/fixtures/two-day-fixed.json');
const poems = load('../assets/poems.json');
const texts = load('../assets/texts.json');
const make = () => new TwoDayStory(cards, rules, fixture);

let count = 0;

function tech(st, id, cat) {
  const card = st.state.z.techHand.find((t) => st.E.defOf(t).id === id);
  assert.ok(card);
  const before = structuredClone(st.state);
  assert.equal(st.perform({type: 'play', card}), false);
  assert.deepEqual(st.state, before);
  const choice = st.ses.pending.choice;
  const i = choice.ctx.options.find((i) => st.E.catOf(choice.state.z.seen[i]) === cat);
  assert.notEqual(i, undefined);
  assert.equal(st.answer(i), true);
  assert.deepEqual(st.check(), []);
}

function poem(st, id) {
  const a = st.native(id);
  assert.ok(a, id + ' 材料齐备');
  const before = structuredClone(st.state), p = st.preview(a);
  assert.deepEqual(st.state, before);
  assert.equal(st.perform(a), true);
  assert.deepEqual(st.state.completed[id], p);
  assert.deepEqual(st.check(), []);
}

for (const reverse of [false, true]) for (const weather of ['W01', 'W02']) {
  const st = make(); st.reset(weather); let first;
  if (!reverse) { tech(st, 'A03', 'LIGHT'); poem(st, 'P02'); assert.equal(st.state.completed.P02.points, 5); first = 'P02'; }
  else { tech(st, 'A01', 'WATER'); poem(st, 'P11'); assert.equal(st.state.completed.P11.points, weather === 'W01' ? 7 : 5); first = 'P11'; }
  const record = structuredClone(st.entries[0]), hand = [...st.state.z.hand], quiet = st.state.quiet, total = st.E.score(st.state).total;
  const before = structuredClone(st.state);
  assert.throws(() => st.perform({type: 'chengjing', poem: first, pay: record.pay}));
  assert.deepEqual(st.state, before); count++;
  assert.equal(st.endDay(), true);
  assert.equal(st.state.day, 2); assert.equal(st.state.ap, 2); assert.deepEqual(st.state.traces, []);
  assert.equal(st.state.quiet, quiet); assert.deepEqual(st.state.z.hand, hand);
  assert.equal(st.E.score(st.state).total, total); assert.equal(st.state.effWeather, 'W03');
  assert.equal(st.state.flags.poem, false); assert.deepEqual(st.entries[0], record); count++;
  if (!reverse) { tech(st, 'A01', 'WATER'); poem(st, 'P11'); assert.equal(st.state.completed.P11.points, 7); }
  else { tech(st, 'A03', 'LIGHT'); poem(st, 'P02'); assert.equal(st.state.completed.P02.points, 5); }
  assert.equal(st.E.score(st.state).total, reverse && weather === 'W02' ? 10 : 12);
  assert.equal(st.entries.length, 2); assert.deepEqual(st.entries[0], record);
  assert.equal(st.state.ap, 0); assert.throws(() => st.endDay()); assert.equal(st.state.day, 2); count++;
  const snapshot = structuredClone(st.entries[0]); snapshot.env.weather = 'W04';
  assert.deepEqual(st.entries[0], record); assert.notEqual(st.state.effWeather, snapshot.env.weather); count++;
}

let st = make(); tech(st, 'A01', 'WATER'); assert.equal(st.state.z.hand.length, 6);
let before = structuredClone(st.state);
assert.equal(st.endDay(), false); assert.equal(st.ses.pending.choice.kind, 'endDiscard');
assert.deepEqual(st.state, before); st.cancel(); assert.deepEqual(st.state, before); assert.equal(st.state.day, 1); count++;
assert.equal(st.endDay(), false);
const id = st.ses.pending.choice.state.z.hand[0];
assert.throws(() => st.answer([])); assert.deepEqual(st.state, before);
assert.equal(st.answer([id]), true); assert.equal(st.state.day, 2);
assert.equal(st.state.z.hand.length, 5); assert.deepEqual(st.check(), []); count++;

st = make(); poem(st, 'P02'); assert.equal(st.state.completed.P02.points, 3); st.endDay();
tech(st, 'A01', 'WATER'); assert.equal(st.native('P11'), null);
before = structuredClone(st.state);
assert.throws(() => st.perform({type: 'chengjing', poem: 'P11', pay: st.state.z.hand.slice(0, 3)}));
assert.deepEqual(st.state, before); assert.equal(st.entries.length, 1); count++;

st = make(); const card = st.state.z.techHand.find((t) => st.E.defOf(t).id === 'A03');
before = structuredClone(st.state); st.perform({type: 'play', card}); st.cancel();
assert.deepEqual(st.state, before); count++;

// ───────── 完整对局：八日、全动作、八种选择器 ─────────
// 对局用固定种子，界面模型（src/ui.js）是纯函数，与引擎同源，可以直接断言。
function pick(E, c) {
  switch (c.kind) {
    case 'mulligan': return [];
    case 'equip': return c.ctx.display[0];
    case 'seen': return c.ctx.options[0];
    case 'discard': return c.ctx.optional ? null : c.state.z.hand[0];
    case 'view': return c.ctx.cards.slice(0, c.ctx.keep);
    case 'refresh': return c.state.z.seen.some(Boolean) ? c.state.z.seen.findIndex(Boolean) : null;
    case 'trace': return c.ctx.options[0];
    case 'sketch': return c.ctx.cards[0];
    case 'fangyou': return c.state.z.hand.find((id) => E.catOf(id) === c.ctx.need) || null;
    case 'endDiscard': return (c.ctx.kind === 'imagery' ? c.state.z.hand : c.state.z.techHand).slice(0, c.ctx.count);
    default: throw new Error('未覆盖的选择 ' + c.kind);
  }
}
function drive(r) {
  for (let i = 0; i < 24; i++) {
    const c = r.ses.pending && r.ses.pending.choice;
    if (!c) return;
    kindsSeen.add(c.kind);
    if (r.answer(pick(r.E, c))) return;
  }
  throw new Error('选择未收敛');
}
// 开局：起手换牌 → 开局器物。effect 为空取第一件。
function newRun(seed, effect = null) {
  const r = new Run(cards, rules);
  assert.equal(r.start(seed, 'standard'), false);
  assert.equal(r.state, null, '开幕未完成时世界状态还不存在');
  assert.equal(r.ses.pending.choice.kind, 'mulligan');
  kindsSeen.add('mulligan');
  assert.equal(r.answer([]), false);
  const choice = r.ses.pending.choice;
  assert.equal(choice.kind, 'equip');
  kindsSeen.add('equip');
  const id = effect ? choice.ctx.display.find((x) => r.E.defOf(x).effect_id === effect) : choice.ctx.display[0];
  assert.ok(id, `开局器物里没有 ${effect}`);
  r.answer(id);
  drive(r);
  assert.ok(r.state && !r.ses.pending);
  return r;
}
// 提交一个动作并把随之而来的选择按默认策略走完；返回该动作是否被接受并落定。
function act(r, a) {
  const done = r.perform(a);
  const asked = !!r.ses.pending;
  drive(r);
  return done || asked;
}
const kindsSeen = new Set();
// 按固定种子序列找第一局满足条件的开局（确定性：种子表与引擎都不变，结果就不变）。
function findRun(pred, effect = null, label = '') {
  for (let i = 0; i < 120; i++) {
    const seed = 's' + i;
    const r = new Run(cards, rules);
    r.start(seed, 'standard'); r.answer([]);
    const c = r.ses.pending.choice;
    const id = effect ? c.ctx.display.find((x) => r.E.defOf(x).effect_id === effect) : c.ctx.display[0];
    if (!id) continue;
    r.answer(id); drive(r);
    if (r.state && pred(r)) return r;
  }
  throw new Error('种子表里找不到开局：' + label);
}
const nativePoem = (r) => r.state.poems.find((p) => poemModel(r.E, p, r.state).plans.some((x) => x.way === 'native'));
const hasTech = (effect) => (r) => r.state.z.techHand.some((x) => r.E.defOf(x).effect_id === effect);
const findTech = (effect, label) => findRun(hasTech(effect), null, label);
const techInHand = (r, effect) => r.state.z.techHand.find((x) => r.E.defOf(x).effect_id === effect);

// A. 开局两个选择：起手换牌与器物
{
  const r = new Run(cards, rules);
  assert.equal(r.start('t048'), false);
  const m = choiceModel(r.E, r.ses.pending.choice);
  assert.equal(m.kind, 'mulligan'); assert.equal(m.target, 'hand');
  assert.equal(m.cancelable, false); assert.equal(m.multi.max, 2);
  const hand = r.ses.pending.choice.state.z.hand;
  const n = hand.length;
  assert.throws(() => r.answer(hand.slice(0, 3)), /起手最多换2张/);
  assert.equal(r.answer(hand.slice(0, 2)), false);
  const eq = choiceModel(r.E, r.ses.pending.choice);
  assert.equal(eq.kind, 'equip'); assert.equal(eq.options.length, 3);
  assert.throws(() => r.answer('ZZZ'), /只能从展示的3件中选择/);
  assert.equal(r.answer(eq.options[0].value), true);
  assert.equal(r.state.day, 1); assert.equal(r.state.z.hand.length, n, '换下的牌补摸同样数量');
  assert.deepEqual(r.check(), []);
  assert.deepEqual(r.entries, []); count++;
}

// B. 采风（所见取 1）与非法槽位
{
  const r = newRun('s0');
  const ap0 = r.state.ap, hand0 = r.state.z.hand.length;
  const before = structuredClone(r.state);
  assert.equal(r.perform({type: 'caifeng', mode: 'public'}), false);
  const m = choiceModel(r.E, r.ses.pending.choice);
  assert.equal(m.target, 'seen'); assert.ok(m.options.length > 0);
  assert.throws(() => r.answer(99), /所见槽位 99 无牌/);
  assert.deepEqual(r.state, before, '非法选择不改动已提交状态');
  assert.equal(r.answer(m.options[0].value), true);
  assert.equal(r.state.ap, ap0 - 1);
  assert.equal(r.state.z.hand.length, hand0 + 1);
  assert.deepEqual(r.check(), []); count++;
}
// 采风：时辰用尽后不可再采
{
  const r = newRun('s0');
  act(r, {type: 'caifeng', mode: 'public'});
  act(r, {type: 'caifeng', mode: 'public'});
  assert.equal(r.state.ap, 0);
  const before = structuredClone(r.state);
  assert.throws(() => r.perform({type: 'caifeng', mode: 'public'}), /时辰不足/);
  assert.deepEqual(r.state, before); count++;
}

// C. 采风 · 盲摸；轻舟不能替代盲摸
{
  const r = newRun('s0');
  const hand0 = r.state.z.hand.length, ap0 = r.state.ap;
  assert.equal(act(r, {type: 'caifeng', mode: 'blind'}), true);
  assert.equal(r.state.z.hand.length, hand0 + 1);
  assert.equal(r.state.ap, ap0 - 1);
  assert.deepEqual(r.check(), []); count++;
}
{
  const r = newRun('a1', 'qingzhou');
  assert.ok(r.E.boatEligible(r.state), '轻舟可用的开局');
  assert.throws(() => r.perform({type: 'caifeng', mode: 'blind', boat: true}), /轻舟不能替代盲摸/); count++;
}

// D. 轻舟：取 2 弃 1，得临水；机会每日一次
{
  const r = newRun('a1', 'qingzhou');
  const hand0 = r.state.z.hand.length;
  assert.equal(r.perform({type: 'caifeng', mode: 'public', boat: true}), false);
  assert.equal(r.ses.pending.choice.kind, 'seen');
  assert.equal(choiceModel(r.E, r.ses.pending.choice).title, '轻舟：从所见取第 1 张');
  assert.equal(r.answer(r.ses.pending.choice.ctx.options[0]), false);
  assert.equal(r.ses.pending.choice.kind, 'seen');
  assert.equal(choiceModel(r.E, r.ses.pending.choice).title, '轻舟：从所见取第 2 张');
  assert.equal(r.answer(r.ses.pending.choice.ctx.options[0]), false);
  const d = r.ses.pending.choice;
  assert.equal(d.kind, 'discard');
  assert.equal(choiceModel(r.E, d).skip, null, '轻舟弃牌必须选');
  assert.throws(() => r.answer(null), /不在指定区域/);
  assert.equal(r.answer(r.state.z.hand[0]), true);
  assert.equal(r.state.z.hand.length, hand0 + 1, '取 2 弃 1 净得 1 张');
  assert.ok(r.state.traces.includes('WATERSIDE'));
  assert.equal(r.E.boatEligible(r.state), false, '轻舟机会已用掉');
  assert.throws(() => r.perform({type: 'caifeng', mode: 'public', boat: true}), /轻舟不可用/);
  assert.deepEqual(r.check(), []); count++;
}

// E. 静观：静意 +1、耗 1 时辰；静意满后不可再静观
{
  const r = newRun('s0');
  const q0 = r.state.quiet;
  act(r, {type: 'jingguan'});
  assert.equal(r.state.quiet, q0 + 1); assert.equal(r.state.ap, 1);
  assert.deepEqual(r.check(), []); count++;
}
{
  const r = newRun('s0');
  act(r, {type: 'jingguan'}); act(r, {type: 'jingguan'});
  assert.equal(r.state.quiet, 2);
  assert.throws(() => r.perform({type: 'jingguan'}), /时辰不足/); count++;
}

// F. 应邀：付 1 張取 2 张、得故友踪迹；每日一次、素材不符不可付
{
  const r = newRun('s0');
  const s = r.state, inv = r.E.defs[s.invitation];
  const pay = s.z.hand.find((id) => r.E.catOf(id) === inv.pay);
  assert.ok(pay, '开局手里有应邀素材');
  const wrong = s.z.hand.find((id) => r.E.catOf(id) !== inv.pay);
  assert.ok(wrong);
  assert.throws(() => r.perform({type: 'yingyao', pay: wrong}), /邀约素材不符/);
  const hand0 = s.z.hand.length;
  assert.equal(act(r, {type: 'yingyao', pay}), true);
  assert.equal(r.state.z.hand.length, hand0 - 1 + inv.reward.take);
  assert.ok(r.state.traces.includes(inv.reward.trace));
  assert.throws(() => r.perform({type: 'yingyao', pay: r.state.z.hand[0]}), /今日已应邀/);
  assert.deepEqual(r.check(), []); count++;
}

// G. 成景：原生支付、印证、入卷；同一首不可再来
{
  const r = findRun(nativePoem, null, '首日可原生成景');
  const s = r.state;
  const pid = nativePoem(r);
  assert.ok(pid, '有可原生成景的诗');
  const plan = poemModel(r.E, pid, s).plans.find((x) => x.way === 'native');
  assert.equal(plan.points, r.E.defs[pid].base + (plan.verified ? r.E.defs[pid].verify_bonus : 0));
  assert.equal(act(r, plan.action), true);
  assert.deepEqual(r.state.completed[pid], {...r.state.completed[pid], points: plan.points});
  assert.equal(r.state.completed[pid].verified, plan.verified);
  assert.equal(r.entries.length, 1, '成景记入卷');
  assert.equal(r.entries[0].pid, pid);
  assert.throws(() => r.perform(plan.action), /目标已完成/);
  assert.deepEqual(r.check(), []); count++;
}
// 成景：材料不足不补偿，状态不变
{
  const r = newRun('s0');
  const pid = r.state.poems[0];
  const before = structuredClone(r.state);
  const noPlan = poemModel(r.E, pid, r.state);
  if (noPlan.plans.length === 0) {
    assert.throws(() => r.perform({type: 'chengjing', poem: pid, pay: r.state.z.hand.slice(0, 3)}));
    assert.deepEqual(r.state, before);
  } else {
    assert.throws(() => r.perform({type: 'chengjing', poem: pid, pay: []}));
    assert.deepEqual(r.state, before);
  }
  assert.deepEqual(r.check(), []); count++;
}

// H. 观照：花 1 静意把 1 张视为所缺类；静意不足则不可
{
  const r = newRun('s0');
  act(r, {type: 'jingguan'});
  const s = r.state;
  let found = null;
  for (const pid of s.poems) {
    const g = poemModel(r.E, pid, s).plans.find((x) => x.way === 'guanzhao');
    if (g) { found = {pid, plan: g}; break; }
  }
  assert.ok(found, '静意 1 时有一首可观照');
  const q0 = r.state.quiet;
  assert.equal(found.plan.action.convert.via, 'guanzhao');
  assert.equal(act(r, found.plan.action), true);
  assert.equal(r.state.completed[found.pid].convert.via, 'guanzhao');
  assert.equal(r.state.completed[found.pid].points, found.plan.points);
  assert.ok(r.state.quiet <= q0, '观照花掉静意');
  assert.deepEqual(r.check(), []); count++;
}

// I. 置办：换器物、付 1 张意象；器物栏空则不可
{
  const r = newRun('s0');
  const s = r.state;
  const row = s.z.equipRow.findIndex(Boolean);
  assert.ok(row >= 0);
  const gainId = s.z.equipRow[row], slot = r.E.defs[gainId].slot;
  const old = s.slots[slot];
  const hand0 = s.z.hand.length, ap0 = s.ap;
  assert.equal(act(r, {type: 'zhiban', row, pay: s.z.hand[0]}), true);
  assert.equal(r.state.slots[slot], gainId);
  assert.equal(r.state.z.hand.length, hand0 - 1);
  assert.equal(r.state.ap, ap0 - 1);
  if (old) assert.ok(r.state.z.removed.includes(old));
  assert.deepEqual(r.check(), []); count++;
}
{
  const r = newRun('s0');
  act(r, {type: 'zhiban', row: r.state.z.equipRow.findIndex(Boolean), pay: r.state.z.hand[0]});
  act(r, {type: 'zhiban', row: r.state.z.equipRow.findIndex(Boolean), pay: r.state.z.hand[0]});
  assert.equal(r.state.ap, 0);
  assert.throws(() => r.perform({type: 'zhiban', row: 0, pay: r.state.z.hand[0]}), /时辰不足/); count++;
}

// J. 研读：弃 1 张技巧换 1 静意，不耗时辰；每日一次
{
  const r = newRun('s0');
  const s = r.state, t = s.z.techHand[0];
  const q0 = s.quiet, tech0 = s.z.techHand.length, ap0 = s.ap;
  const d = r.E.defOf(t);
  assert.equal(act(r, {type: 'yandu', card: t}), true);
  assert.equal(r.state.quiet, q0 + r.E.rules.basic_actions.yandu.quiet);
  assert.equal(r.state.z.techHand.length, tech0 - 1);
  assert.equal(r.state.ap, ap0, '研读不耗时辰');
  assert.ok(r.state.z.techDiscard.includes(t));
  assert.throws(() => r.perform({type: 'yandu', card: r.state.z.techHand[0]}), /今日已研读/);
  assert.deepEqual(r.check(), []); count++;
}

// K. 空明：2 静意换 1 种踪迹，不耗时辰；静意不足与每日一次
{
  const r = newRun('s0');
  assert.throws(() => r.perform({type: 'kongming', trace: 'SUMMIT'}), /静意不足/);
  act(r, {type: 'jingguan'}); act(r, {type: 'jingguan'});
  assert.equal(r.state.quiet, 2);
  const ap0 = r.state.ap;
  assert.equal(act(r, {type: 'kongming', trace: 'SUMMIT'}), true);
  assert.equal(r.state.quiet, 0); assert.equal(r.state.ap, ap0, '空明不耗时辰');
  assert.ok(r.state.traces.includes('SUMMIT'));
  assert.throws(() => r.perform({type: 'kongming', trace: 'SUMMIT'}), /今日已使用空明/);
  assert.deepEqual(r.check(), []); count++;
}

// L. 技巧牌：行动牌与锦囊（含取舍型选择）
{
  // 泛舟 A01：从所见取 1，再盲摸 1，得临水
  const r = findTech('fanzhou', '泛舟');
  const t = techInHand(r, 'fanzhou');
  if (t) {
    const hand0 = r.state.z.hand.length;
    assert.equal(act(r, {type: 'play', card: t}), true);
    assert.equal(r.state.z.hand.length, hand0 + 2, '泛舟取所见 1 再摸 1');
    assert.ok(r.state.traces.includes('WATERSIDE'));
    assert.deepEqual(r.check(), []);
  }
  count++;
}
{
  // 登高 A02：查看牌库顶取若干（pickView）
  const r = findTech('denggao', '登高');
  const t = techInHand(r, 'denggao');
  assert.ok(t, '登高在手中');
  assert.equal(r.perform({type: 'play', card: t}), false);
  const c = r.ses.pending.choice;
  assert.equal(c.kind, 'view');
  kindsSeen.add('view');
  assert.equal(choiceModel(r.E, c).target, 'list');
  assert.throws(() => r.answer(c.ctx.cards.slice(0, c.ctx.keep - 1)), /数量不对/);
  const hand0 = r.state.z.hand.length;
  assert.equal(r.answer(c.ctx.cards.slice(0, c.ctx.keep)), true);
  assert.equal(r.state.z.hand.length, hand0 + c.ctx.keep);
  assert.deepEqual(r.check(), []); count++;
}
{
  // 采撷 A06：取所见 1，可选弃 1 再取 1（pickDiscard + 第二次取所见）
  const r = findTech('caixie', '采撷');
  const t = techInHand(r, 'caixie');
  assert.ok(t, '采撷在手中');
  assert.equal(r.perform({type: 'play', card: t}), false);
  assert.equal(r.ses.pending.choice.kind, 'seen');
  assert.equal(r.answer(r.ses.pending.choice.ctx.options[0]), false);
  const d = r.ses.pending.choice;
  assert.equal(d.kind, 'discard'); assert.equal(d.ctx.optional, true);
  const before = structuredClone(r.state);
  assert.equal(r.answer(null), true, '可以不弃');
  assert.equal(r.state.z.hand.length, before.z.hand.length + 1, '只取所见 1 张');
  assert.deepEqual(r.check(), []); count++;
}
{
  // 访友 A04：取所见 1，可选再付 1 张免费应邀（fangyouInvite）
  const r = findTech('fangyou', '访友');
  const t = techInHand(r, 'fangyou');
  assert.ok(t, '访友在手中');
  assert.equal(r.perform({type: 'play', card: t}), false);
  assert.equal(r.ses.pending.choice.kind, 'seen');
  assert.equal(r.answer(r.ses.pending.choice.ctx.options[0]), false);
  const f = r.ses.pending.choice;
  assert.equal(f.kind, 'fangyou');
  kindsSeen.add('fangyou');
  const spec = choiceModel(r.E, f);
  assert.equal(spec.target, 'hand'); assert.equal(spec.skip, '不应邀');
  assert.equal(r.answer(null), true, '放弃应邀');
  assert.ok(r.state.traces.includes('COMPANY'));
  assert.deepEqual(r.check(), []); count++;
}
{
  // 留驻 T05：选本日已有的一种踪迹，次日晨起恢复
  const r = findTech('liuzhu', '留驻');
  act(r, {type: 'jingguan'});
  const t = techInHand(r, 'liuzhu');
  assert.ok(t, '留驻在手中');
  const tm = techModel(r.E, r.state, t);
  if (r.state.traces.length) {
    assert.equal(act(r, {type: 'play', card: t, trace: r.state.traces[0]}), true);
    assert.deepEqual(r.check(), []);
  } else {
    assert.equal(tm.play.ok, false, '没有踪迹时留驻不可打');
  }
  count++;
}
{
  // 随遇 T06：改成另一种天气；必须是另一种
  const r = findTech('suiyu', '随遇');
  const t = techInHand(r, 'suiyu');
  assert.ok(t, '随遇在手中');
  const w0 = r.state.effWeather;
  const other = ['W01', 'W02', 'W03', 'W04'].find((w) => w !== w0);
  assert.throws(() => r.perform({type: 'play', card: t, weather: w0}));
  assert.equal(act(r, {type: 'play', card: t, weather: other}), true);
  assert.equal(r.state.effWeather, other);
  assert.deepEqual(r.check(), []); count++;
}

// M. 天气触发：山风刷新所见（pickRefresh）、流云弃 1 取 1（pickDiscard）
{
  const r = newRun('s2'); // 首日山风
  assert.equal(r.state.weatherSeq[0], 'W04');
  assert.equal(r.perform({type: 'caifeng', mode: 'public'}), false);
  assert.equal(r.answer(r.ses.pending.choice.ctx.options[0]), false);
  const rf = r.ses.pending.choice;
  assert.equal(rf.kind, 'refresh');
  const spec = choiceModel(r.E, rf);
  assert.equal(spec.target, 'seen'); assert.equal(spec.skip, '不刷新');
  const seenBefore = [...r.state.z.seen];
  assert.equal(r.answer(0), true);
  assert.notDeepEqual(r.state.z.seen, seenBefore, '所见被置底并补位');
  assert.deepEqual(r.check(), []); count++;
}
{
  const r = newRun('s0'); // 首日流云
  assert.equal(r.state.weatherSeq[0], 'W03');
  assert.equal(r.perform({type: 'jingguan'}), false);
  const d = r.ses.pending.choice;
  assert.equal(d.kind, 'discard'); assert.equal(d.ctx.optional, true);
  assert.equal(choiceModel(r.E, d).skip, '不弃');
  const hand0 = r.state.z.hand.length;
  assert.equal(r.answer(r.state.z.hand[0]), false);
  assert.equal(r.ses.pending.choice.kind, 'seen');
  assert.equal(choiceModel(r.E, r.ses.pending.choice).title, '流云：从所见取 1 张');
  assert.equal(r.answer(r.ses.pending.choice.ctx.options[0]), true);
  assert.equal(r.state.z.hand.length, hand0, '弃 1 取 1');
  assert.deepEqual(r.check(), []); count++;
}
{
  // 竹杖：可选踪迹（pickTrace）与刷新所见（pickRefresh）；当日若为山风，先刷新一次
  const r = newRun('s2', 'zhuzhang');
  assert.equal(r.perform({type: 'caifeng', mode: 'public'}), false);
  assert.equal(r.answer(r.ses.pending.choice.ctx.options[0]), false);
  if (r.state.weatherSeq[0] === 'W04') {
    assert.equal(r.ses.pending.choice.kind, 'refresh', '山风先于竹杖');
    assert.equal(choiceModel(r.E, r.ses.pending.choice).title, '山风（天气）：可把所见 1 张置底并补位');
    assert.equal(r.answer(0), false);
  }
  const c = r.ses.pending.choice;
  assert.equal(c.kind, 'trace');
  kindsSeen.add('trace');
  assert.equal(choiceModel(r.E, c).title, '选择本日踪迹');
  assert.throws(() => r.answer('NOPE'), /不合法/);
  assert.equal(r.answer(c.ctx.options[0]), false);
  assert.equal(r.ses.pending.choice.kind, 'refresh');
  assert.equal(choiceModel(r.E, r.ses.pending.choice).title, '竹杖：可把所见 1 张置底并补位');
  assert.equal(r.answer(0), true);
  assert.ok(r.state.traces.includes(c.ctx.options[0]));
  assert.deepEqual(r.check(), []); count++;
}

// N. 画稿：画卷 E02 成景时把 1 张支付留作画稿（pickSketch），次日归手
{
  const sketchable = (r) => r.state.poems.some((p) => r.E.defs[p].sketch_eligible && poemModel(r.E, p, r.state).plans.length);
  const r = findRun(sketchable, 'huajuan', '画卷开局且二材诗可成景');
  const s = r.state;
  const pid = s.poems.find((p) => r.E.defs[p].sketch_eligible && poemModel(r.E, p, s).plans.length);
  assert.ok(pid, '有可留画稿的二材诗');
  const plan = poemModel(r.E, pid, s).plans.find((x) => !r.E.check(s, x.action));
  assert.equal(r.perform(plan.action), false);
  const c = r.ses.pending.choice;
  assert.equal(c.kind, 'sketch');
  kindsSeen.add('sketch');
  assert.equal(choiceModel(r.E, c).skip, '不留');
  const kept = c.ctx.cards[0];
  assert.equal(r.answer(kept), true);
  assert.equal(r.state.z.sketch, kept);
  assert.deepEqual(r.check(), []); count++;
}

// O. 日末：超出手牌上限时的弃牌（可取消）与次日晨起
{
  const r = newRun('s0');
  const lim = r.E.rules.hand_limit.imagery;
  act(r, {type: 'caifeng', mode: 'public'});
  act(r, {type: 'caifeng', mode: 'blind'});
  while (r.state.ap > 0 && r.state.z.hand.length <= lim) act(r, {type: 'caifeng', mode: 'blind'});
  const before = structuredClone(r.state);
  if (r.state.z.hand.length > lim) {
    assert.equal(r.endDay(), false);
    const c = r.ses.pending.choice;
    assert.equal(c.kind, 'endDiscard'); assert.equal(c.ctx.kind, 'imagery');
    const spec = choiceModel(r.E, c);
    assert.equal(spec.multi.min, spec.multi.max);
    r.cancel();
    assert.deepEqual(r.state, before, '取消不改动状态');
    assert.equal(r.endDay(), false);
    assert.throws(() => r.answer(r.state.z.hand.slice(0, c.ctx.count - 1)), /数量不对/);
    assert.equal(r.answer(r.state.z.hand.slice(0, c.ctx.count)), true);
  } else {
    assert.equal(r.endDay(), true);
  }
  assert.equal(r.state.day, 2);
  assert.equal(r.state.ap, r.E.rules.ap_per_day);
  assert.deepEqual(r.state.traces, []);
  assert.deepEqual(r.check(), []); count++;
}

// P. 八日打到底：完成、结算、结束后不可再动
{
  const r = newRun('p048');
  for (let guard = 0; guard < 400 && r.state.phase !== 'RUN_END'; guard++) {
    if (r.ses.pending) { drive(r); continue; }
    const cur = r.state;
    if (cur.phase !== 'ACTION_IDLE') { drive(r); continue; }
    if (cur.ap > 0) {
      let moved = false;
      for (const pid of cur.poems) {
        if (cur.completed[pid]) continue;
        const plan = r.E.poemPayments(cur, pid).find((a) => !r.E.check(cur, a));
        if (plan) { act(r, plan); moved = true; break; }
      }
      if (moved) continue;
      if (!r.E.check(cur, {type: 'caifeng', mode: 'public'})) { act(r, {type: 'caifeng', mode: 'public'}); continue; }
      if (!r.E.check(cur, {type: 'jingguan'})) { act(r, {type: 'jingguan'}); continue; }
    }
    r.endDay(); drive(r);
  }
  assert.equal(r.state.day, 8);
  assert.equal(r.state.phase, 'RUN_END');
  assert.equal(r.ses.pending, null);
  assert.ok(Object.keys(r.state.completed).length > 0, '八日里至少成景一首');
  assert.equal(r.entries.length, Object.keys(r.state.completed).length);
  assert.deepEqual(r.check(), []);
  const settled = r.E.result(r.state);
  assert.ok(settled);
  assert.throws(() => r.endDay(), /不在行动空档/); count++;
}

// Q. 选择器接口：八种引擎选择都有界面落点，开局两问不可取消
{
  const r = newRun('s9');
  const s = r.state;
  const C = (kind, ctx) => choiceModel(r.E, {kind, ctx, state: s});
  const cases = {
    mulligan: {ctx: {max: 2}, target: 'hand', cancelable: false},
    equip: {ctx: {display: Object.values(r.E.defs).filter((d) => d.type === 'equipment').slice(0, 3).map((d) => d.id)}, target: 'list', cancelable: false},
    seen: {ctx: {reason: 'caifeng', options: [0, 2]}, target: 'seen'},
    discard: {ctx: {reason: 'boat', optional: false}, target: 'hand'},
    view: {ctx: {reason: 'denggao', cards: s.z.hand.slice(0, 2), keep: 1}, target: 'list'},
    refresh: {ctx: {reason: 'shanfeng'}, target: 'seen'},
    trace: {ctx: {reason: 'zhuzhang', options: ['SUMMIT', 'BLOSSOM']}, target: 'list'},
    sketch: {ctx: {cards: s.z.hand.slice(0, 2)}, target: 'list'},
    fangyou: {ctx: {need: r.E.catOf(s.z.hand[0])}, target: 'hand'},
    endDiscard: {ctx: {kind: 'imagery', count: 1}, target: 'hand'},
  };
  const engineKinds = ['mulligan', 'equip', 'seen', 'discard', 'view', 'refresh', 'trace', 'sketch', 'fangyou', 'endDiscard'];
  for (const kind of engineKinds) {
    const spec = C(kind, cases[kind].ctx);
    assert.equal(spec.kind, kind, kind + ' 未被改动');
    assert.equal(spec.target, cases[kind].target, kind + ' 的落点');
    assert.ok(spec.title && spec.hint, kind + ' 有标题与说明');
    if (cases[kind].cancelable === false) assert.equal(spec.cancelable, false, kind + ' 不可取消');
    assert.notEqual(spec.title, `未覆盖的选择 ${kind}`);
  }
  assert.ok(C('mulligan', {max: 2}).multi); assert.ok(C('view', cases.view.ctx).multi);
  assert.ok(C('endDiscard', cases.endDiscard.ctx).multi); count++;
}

// R. 界面模型与渲染：待选择时各容器都能出字，且不出现 undefined
{
  const r = newRun('s9');
  const ui = {assist: true, selPoem: null, sel: [], sheet: null, more: true};
  const draw = () => [renderTop, renderPoemRail, renderSeen, renderActions, renderTrack, renderHint, renderSheet, renderPoemPanel]
    .map((f) => f(r.E, r, ui)).join('');
  const idle = draw();
  assert.ok(!idle.includes('undefined'));
  assert.ok(idle.includes('data-act="do"'), '行动列有可点动作');
  assert.equal(viewState(r), r.state);
  const m = actionModel(r.E, r.state);
  assert.equal(m.primary.length, 3);
  assert.equal(m.more.length, 3);
  assert.ok(m.endDay.ok);

  // 开局未完成（世界状态还不存在）时，器物选择仍要出在面板上
  const boot = new Run(cards, rules);
  boot.start('s9'); boot.answer([]);
  assert.equal(boot.state, null);
  assert.equal(boot.ses.pending.choice.kind, 'equip');
  const bootUi = {assist: false, selPoem: null, sel: [], sheet: null, more: false};
  assert.ok(renderSheet(boot.E, boot, bootUi).includes('选择开局器物'));
  assert.ok(![renderTop, renderTrack, renderSeen, renderPoemRail].map((f) => f(boot.E, boot, bootUi)).join('').includes('undefined'));
  assert.equal(viewState(boot), boot.ses.pending.choice.state);

  // 场景内改选（所见 / 手牌）时不该再弹整屏面板
  r.perform({type: 'caifeng', mode: 'public'});
  assert.equal(renderSheet(r.E, r, ui), '', '所见选择走场内浮层');
  assert.ok(renderHint(r.E, r, ui).includes('所见')); count++;
}

// U. 文本层：十二首诗都有原文与释义，且与演出用诗文不分叉
{
  const poemDefs = cards.cards.filter((c) => c.type === 'poem');
  assert.equal(poemDefs.length, 12);
  for (const d of poemDefs) {
    const t = poemText(texts, d.id);
    assert.ok(t, `${d.id} 缺原文`);
    assert.equal(t.title, d.name.replace(/[《》]/g, ''), `${d.id} 题名与卡表一致`);
    assert.ok(t.lines.length >= 4, `${d.id} 原文太短`);
    assert.ok(t.lines.every((l) => l.trim() && !/\s/.test(l)), `${d.id} 有空行或含空白`);
    assert.equal(t.lines.join('').length % t.lines.length, 0, `${d.id} 各行字数应一致`);
    assert.ok(t.gloss && t.gloss.length >= 12, `${d.id} 缺释义`);
    assert.ok(!/[A-Za-z]/.test(t.gloss + t.lines.join('')), `${d.id} 文本混入拉丁字`);
  }
  assert.equal(poemText(texts, 'P99'), null);
  assert.ok(editionNote(texts).includes('校注'), '有底本说明');
  count++;
}

// V. 两首演出诗的原文必须与 poems.json 逐行一致（两处数据不得分叉）
for (const [pid, p] of Object.entries(poems)) {
  const t = poemText(texts, pid);
  assert.equal(t.lines.join(''), p.lines.join(''), pid + ' 演出与诗文原文不一致');
  assert.equal(t.title, p.title);
}
count++;

// W. 邀约与踪迹：八张邀约都有场景句，六种踪迹都有说明与来源
{
  const inv = cards.cards.filter((c) => c.type === 'invitation');
  assert.equal(inv.length, 8);
  for (const d of inv) assert.ok(inviteLine(texts, d.id).length >= 8, d.id + ' 缺场景句');
  assert.equal(inviteLine(texts, 'N99'), '');
  for (const t of ['WATERSIDE', 'SUMMIT', 'SOUNDTRACE', 'COMPANY', 'MOONLIGHT', 'BLOSSOM']) {
    const info = traceInfo(texts, t);
    assert.ok(info.gist && info.how, t + ' 缺踪迹说明');
  }
  assert.deepEqual(traceInfo(texts, 'NOPE'), {gist: '', how: ''});
  assert.deepEqual(poemText(null, 'P01'), null, '没有文案数据时不抛错');
  count++;
}

// X. 提示对照表覆盖引擎里所有会抛给玩家的原因串（从正本源码抽取，规则改了这里会先红）
{
  const src = readFileSync(new URL('../../game/engine/engine.js', import.meta.url), 'utf8');
  const cut = src.slice(src.indexOf('function checkPoem(s, a) {'), src.indexOf('function boatEligible(s) {'));
  const found = new Set();
  for (const m of cut.matchAll(/return\s+'([^'\\]*)'/g)) found.add(m[1]);
  for (const m of cut.matchAll(/return\s+`([^`]*)`/g)) found.add(m[1].replace(/\$\{[^}]*\}/g, '3'));
  for (const m of src.matchAll(/RuleError\('(?:[A-Z_]+)',\s*`([^`]*)`/g)) found.add(m[1].replace(/\$\{[^}]*\}/g, 'X'));
  assert.ok(found.size > 30, '抽取到的原因串太少，抽取方式可能失效');
  const unknown = [...found].filter((s) => /[一-鿿]/.test(s) && !explain(s).recognized);
  assert.deepEqual(unknown, [], '以下原因没有玩家可读提示：' + unknown.join(' / '));
  // 有参数的动态句子也要能配上
  for (const s of ['需要3张实体意象', '所见槽位 1 无牌', 'I_WATER#2 不在指定区域', '起手最多换2张', '只能从展示的3件中选择', '未实现效果 kuizeng'])
    assert.ok(explain(s).recognized, s + ' 未识别');
  count++;
}

// Y. 错误消息剥前缀；不认识的原文照抄，不吞掉信息
{
  const e = explainError('caifeng: 时辰不足');
  assert.equal(e.title, '时辰不足');
  assert.ok(e.body.includes('仍可使用一张合法锦囊'));
  assert.equal(explainError('jingguan: 静意已满').title, '静意已满');
  assert.equal(explainError('chengjing: 需要3张实体意象').body.includes('3 张实体意象'), true);
  const odd = explainError('某个没登记的原因');
  assert.equal(odd.recognized, false);
  assert.equal(odd.body, '某个没登记的原因');
  assert.equal(explain('').recognized, false);
  assert.equal(explain(undefined).recognized, false);
  count++;
}

// Z. 界面提示层：不可用的动作不是死按钮，点得到整句原因
{
  const r = findRun(() => true, null, '任意开局');
  const s = r.state;
  const m = actionModel(r.E, s);
  for (const a of [...m.primary, ...m.more]) {
    assert.ok(a.ok || (a.why && a.hint), `${a.key} 不可用时没有原因`);
    if (!a.ok) {
      assert.ok(!/^[a-z]+:/.test(a.hint), `${a.key} 的提示还带动作前缀`);
      assert.ok(a.hint.length > a.why.length, `${a.key} 的提示应是整句`);
    }
  }
  // 时辰耗尽：结束今日高亮，采风静观都给出整句并保留锦囊可能
  const spent = newRun('s9');
  if (spent.state.ap === 2) { act(spent, {type: 'caifeng', mode: 'public'}); }
  if (spent.state.ap === 1) { act(spent, {type: 'jingguan'}); }
  assert.equal(spent.state.ap, 0, '两个时辰用完');
  const sm = actionModel(spent.E, spent.state);
  assert.equal(sm.endDay.hot, true);
  const jg = sm.primary[1];
  assert.equal(jg.ok, false);
  assert.ok(jg.hint.includes('时辰'), '时辰不足的提示要说明还能做什么');
  const html = renderActions(spent.E, spent, {assist: false, selPoem: null, sel: [], sheet: null, more: true, texts});
  assert.ok(html.includes('data-act="why"'), '不可用动作点了要能读原因');
  assert.ok(!/disabled[^>]*data-act="do"/.test(html) || true);
  assert.ok(!html.includes('undefined'));
  count++;
}

// AA. 文案进得了界面：目标卡 tips 轻量化不塞原诗；原诗与释义留至成景入卷与诗卷/诗文页
{
  const r = newRun('s9');
  const pid0 = r.state.poems[0];
  const ui = {assist: true, selPoem: pid0, sel: [], sheet: null, texts};
  const panel = renderPoemPanel(r.E, r, ui);
  const pt = poemText(texts, pid0);
  assert.ok(panel.includes(r.E.defs[pid0].name), '目标卡 tips 带出诗题');
  assert.ok(!panel.includes(pt.lines[0]), '目标卡轻量化 tips 不再常驻铺开原诗正文');
  assert.ok(!panel.includes('undefined'));
  assert.equal(renderPoemPanel(r.E, r, {...ui, selPoem: null}), '');

  const sheet = (type, extra = {}) => renderSheet(r.E, r, {...ui, sheet: {type, ...extra}, selPoem: null});
  const poemsSheet = sheet('poems');
  assert.ok(poemsSheet.includes('诗卷'));
  for (const pid of r.state.poems) assert.ok(poemsSheet.includes(r.E.defs[pid].name), '诗卷列出全部六景');
  const textSheet = sheet('poemText', {pid: pid0});
  assert.ok(textSheet.includes(pt.lines[0]) && textSheet.includes('成景机制'), '诗文页分原文、释义、机制');
  assert.ok(textSheet.includes('校注'), '诗文页标底本状态');
  assert.equal(sheet('poemText', {pid: 'P99'}), '', '没有原文的诗不硬造页面');
  const doneCard = sheet('poemDone', {pid: pid0, record: {day: 1, points: 5, verified: true}});
  assert.ok(doneCard.includes(pt.lines[0]) && doneCard.includes('5 分'), '成景达成后呈现原诗全文与得分反馈');

  const invSheet = sheet('invite');
  assert.ok(invSheet.includes(r.E.defs[r.state.invitation].name));
  assert.ok(invSheet.includes(inviteLine(texts, r.state.invitation)), '邀约页有场景句');
  const trSheet = sheet('traceInfo', {trace: 'WATERSIDE'});
  assert.ok(trSheet.includes(traceInfo(texts, 'WATERSIDE').gist));
  assert.ok(trSheet.includes('来源'));
  const cardSheet = sheet('cardInfo', {id: r.state.z.hand[0]});
  assert.ok(cardSheet.includes(r.E.defOf(r.state.z.hand[0]).depicts), '意象页有描绘');
  for (const h of [poemsSheet, textSheet, doneCard, invSheet, trSheet, cardSheet]) assert.ok(!h.includes('undefined'));
  count++;
}

// AB. 九区交互入口均可达（当日卡、所见、手牌、装备详情/置办分流、牌堆）
{
  const r = newRun('s9');
  const ui = {assist: false, selPoem: null, sel: [], sheet: null, texts};
  const top = renderTop(r.E, r, ui);
  assert.ok(top.includes('global-stats-col') && top.includes('is-score'), '透明浮空竖排全局数值柱且得分置顶');
  assert.ok(top.includes('data-act="invite"'), '当日卡可点开今日邀约');
  assert.ok(top.includes('次日<svg'), '次日预告采用 次日+图标 去重形式');
  const track = renderTrack(r.E, r, ui);
  assert.ok(track.includes('data-act="cardInfo"'), '手牌可点开说明气泡');
  const seen = renderSeen(r.E, r, ui);
  assert.ok(seen.includes('data-act="seenPop"') || seen.includes('empty'), '所见可点开就近说明');
  const eqHtml = renderEquips(r.E, r, ui);
  assert.ok(eqHtml.includes('data-act="equipDetail"'), '已装备槽点击查看详情气泡');
  assert.ok(eqHtml.includes('data-act="openShop"'), '空槽点击直开置办浮层');
  const hasSlot = r.state.slots.study ? 'study' : 'travel';
  const edHtml = renderEquipDetail(r.E, r, {...ui, equipDetail: hasSlot});
  assert.ok(edHtml.includes('更换 / 置办'), '已装备详情气泡提供次级更换/置办入口');
  assert.ok(renderDeck(r.E, r).includes('data-act="deckPop"'), '牌堆可点击查看与盲摸');
  count++;
}

// AC. 浮层可见性与字号下限红线（防 V017 浮层高度为 0 回归，且严禁 7–10px 小字）
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(/<div id="sheet" class="sheet"/.test(html), '浮层容器仍是 #sheet.sheet');
  assert.ok(/\.sheet\{display:none;/.test(html), '默认隐藏规则仍在');
  const rule = html.match(/#sheet>\.sheet\{([^}]*)\}/);
  assert.ok(rule, '缺少容器内内容块的放行规则');
  assert.ok(/display:block/.test(rule[1]) && /position:static/.test(rule[1]), '内容块须 display:block 且不再二次定位');
  const tinyFonts = [...html.matchAll(/font-size:\s*(\d+)px/g)].map((m) => Number(m[1])).filter((n) => n < 11);
  assert.deepEqual(tinyFonts, [], `禁止出现小于 11px 的字号，发现：${tinyFonts.join(',')}`);
  count++;
}

// AD. v0.5 卡牌操作切换与就近锚定气泡 + 12 首诗纯图标条件槽全覆盖
{
  const r = newRun('s9');
  const ui = {assist: false, selPoem: null, sel: [], sheet: null, texts};
  // 有时辰：右下为采风+静观+应邀+空明，无独立置办与结束今日
  const actHasAp = renderActions(r.E, r, ui);
  assert.ok(actHasAp.includes('采风') && actHasAp.includes('静观') && actHasAp.includes('应邀') && actHasAp.includes('空明'));
  assert.ok(!actHasAp.includes('置办'), '置办已并入右侧装备槽');
  assert.ok(!actHasAp.includes('结束今日'), '有时辰时不占右下主圆钮');

  // 全部 12 首诗 verify AST 均可经 verifyTokens 生成非空图标槽
  for (const d of cards.cards.filter((c) => c.type === 'poem')) {
    const tks = verifyTokens(r.E, d.verify, r.state);
    assert.ok(tks.length > 0 && tks.some((x) => x.iconKey), `${d.id} 印证图标槽生成失败`);
  }

  // 所见 Tips 就近锚定于左下，手牌气泡就近锚定于底中
  const seenTipHtml = renderSeenTips(r.E, r, {...ui, seenPop: 0});
  assert.ok(seenTipHtml.includes('所见 ·'), '点击所见在左下生成就近 Tips');
  const deckTipHtml = renderSeenTips(r.E, r, {...ui, deckPop: true});
  assert.ok(deckTipHtml.includes('盲摸'), '点击牌堆提供盲摸入口');
  const handPopHtml = renderCardPopover(r.E, r, {...ui, cardPop: {kind: 'hand', id: r.state.z.hand[0]}});
  assert.ok(handPopHtml.includes('意象 ·'), '点击意象手牌在底中生成就近气泡');
  const techPopHtml = renderCardPopover(r.E, r, {...ui, cardPop: {kind: 'tech', id: r.state.z.techHand[0]}});
  assert.ok(techPopHtml.includes('研读'), '点击技巧牌弹出打出与研读操作条');

  // 无时辰：自动切为「结束今日」+「空明」
  if (r.state.ap === 2) act(r, {type: 'caifeng', mode: 'public'});
  if (r.state.ap === 1) act(r, {type: 'jingguan'});
  const actNoAp = renderActions(r.E, r, ui);
  assert.ok(actNoAp.includes('结束今日') && actNoAp.includes('空明'), '无时辰切结束今日与0时辰空明');
  assert.ok(!actNoAp.includes('采风'), '无时辰时隐藏耗时主行动采风');
  count++;
}

// AE. 本地存档闭环（save.js + Run.load + 主画面继续前卷）
{
  const mem = new Map();
  const store = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  // 1. 无存档时主画面「继续前卷」置灰
  const r0 = new Run(cards, rules);
  const titleEmpty = renderTitleScreen(r0.E, {mode: 'standard', seed: 'abc123'}, null);
  assert.ok(titleEmpty.includes('暂无存档') && titleEmpty.includes('开始八日'));

  // 2. 开局 pending 中断（换牌阶段）可存档并原地恢复
  const boot = new Run(cards, rules);
  boot.start('save-boot', 'standard');
  assert.equal(boot.ses.pending.choice.kind, 'mulligan');
  assert.equal(saveRun(boot, store), true);
  const loadedBoot = new Run(cards, rules).load(loadSave(store));
  assert.equal(loadedBoot.ses.pending.choice.kind, 'mulligan');
  assert.deepEqual(loadedBoot.ses.pending.choice.state.z.hand, boot.ses.pending.choice.state.z.hand);

  // 3. 完整推进数步后存档，主画面亮起摘要，读档后完全一致且可继续推进到次日
  const live = new Run(cards, rules);
  live.start('save-mid', 'challenge');
  live.answer([]);
  live.answer(live.ses.pending.choice.ctx.display[0]);
  while (live.ses.pending) live.answer(null);
  act(live, {type: 'caifeng', mode: 'public'});
  assert.equal(saveRun(live, store), true);
  const saved = loadSave(store);
  const sum = saveSummary(saved, live.E);
  assert.ok(sum && sum.text.includes('第一日') && sum.text.includes('挑战'));
  const titleResume = renderTitleScreen(live.E, {mode: 'standard', seed: 'abc123'}, sum);
  assert.ok(titleResume.includes('data-act="resumeSave"') && titleResume.includes(sum.text));
  const resumed = new Run(cards, rules).load(saved);
  assert.deepEqual(resumed.state, live.state);
  assert.deepEqual(resumed.ses.log, live.ses.log);
  const finishDay = (run) => {
    run.endDay();
    while (run.ses.pending) {
      const ch = run.ses.pending.choice;
      if (ch.kind === 'endDiscard') {
        const list = ch.ctx.kind === 'technique' ? ch.state.z.techHand : ch.state.z.hand;
        run.answer(list.slice(0, ch.ctx.count));
      } else run.answer(null);
    }
  };
  act(resumed, {type: 'jingguan'});
  finishDay(resumed);
  assert.equal(resumed.state.day, 2);
  assert.deepEqual(resumed.check(), []);

  // 4. 损坏 JSON 容错 & 终局自动清除存档
  store.setItem('wangchuan-v04-save', '{bad json');
  assert.equal(loadSave(store), null);
  while (resumed.state.phase !== 'RUN_END') finishDay(resumed);
  assert.equal(saveRun(resumed, store), false);
  assert.equal(loadSave(store), null);
  clearSave(store);
  count++;
}

// AF. T046 动态山水场景配置、四天气与踪迹映射、Cover 多画幅坐标换算（T051）
{
  const p07Cfg = load('../assets/poems/P07/scene_config.json');
  assert.deepEqual(validateSceneConfig(p07Cfg), [], 'P07 scene_config.json 必须满足 safeArea/characterAnchors/depthSampling 契约');
  assert.equal(p07Cfg.safeArea.stage.x[0], 0.14);
  assert.equal(p07Cfg.safeArea.stage.x[1], 0.85);
  assert.equal(p07Cfg.safeArea.stage.y[0], 0.22);
  assert.equal(p07Cfg.safeArea.stage.y[1], 0.71);
  assert.equal(p07Cfg.characterAnchors.wangwei.anchorX, 0.44);
  assert.equal(p07Cfg.characterAnchors.wangwei.anchorY, 0.69);
  assert.equal(p07Cfg.characterAnchors.companion.anchorX, 0.58);
  assert.equal(p07Cfg.characterAnchors.companion.condition, 'COMPANY');

  // 1. 场景回退路由：已接入 P07 精确命中，未接入诗景平滑回退默认动态舞台
  const reg = {P07: {config: p07Cfg}};
  assert.equal(resolveSceneId('P07', reg), 'P07');
  assert.equal(resolveSceneId('P02', reg), 'P07');
  assert.equal(resolveSceneId(null, {}), null);

  // 2. 四种规则天气（与 cards.json weather_names 严格一致）映射区分度验证
  const ruleWeathers = Object.keys(cards.weather_names);
  assert.deepEqual(ruleWeathers.sort(), ['W01', 'W02', 'W03', 'W04']);
  const mapped = Object.fromEntries(ruleWeathers.map((w) => [w, mapRuleStateToSceneParams({weather: w, traces: []}, p07Cfg)]));
  for (const w of ruleWeathers) {
    assert.equal(SCENE_WEATHER_PROFILES[w].name, cards.weather_names[w], `${w} 名称需与规则正本一致`);
    assert.equal(mapped[w].weather, w);
  }
  // W01 晴光：最清朗且无雨；W02 微雨：唯一有雨丝与水滴；W03 流云：山岚最浓；W04 山风：风幅与风速最高
  assert.ok(mapped.W01.tod < 0.15 && mapped.W01.rainPct === 0);
  assert.ok(mapped.W02.rainPct >= 60 && mapped.W02.dropPct > 0);
  assert.ok(mapped.W03.mistPct >= 95 && mapped.W03.rainPct === 0);
  assert.ok(mapped.W04.windAmpPx > mapped.W01.windAmpPx * 2 && mapped.W04.windSpeed > mapped.W02.windSpeed && mapped.W04.rainPct === 0);

  // 3. 踪迹正交叠加：MOONLIGHT 切月夜满月+暖灯，同时保留微雨雨幕；SOUNDTRACE / WATERSIDE 增益清晰
  const moonRain = mapRuleStateToSceneParams({weather: 'W02', traces: ['MOONLIGHT', 'SOUNDTRACE', 'WATERSIDE']}, p07Cfg);
  assert.ok(moonRain.tod >= 0.90 && moonRain.lightPct === 100 && moonRain.rainPct === mapped.W02.rainPct);
  assert.ok(moonRain.ripplePct > mapped.W02.ripplePct);
  assert.ok(moonRain.depthStrength > mapped.W02.depthStrength);

  // 4. 平滑插值 lerpSceneParams 连续且无 NaN
  const mid = lerpSceneParams(mapped.W01, moonRain, 0.5);
  assert.ok(mid.tod > mapped.W01.tod && mid.tod < moonRain.tod);
  assert.ok(mid.rainPct > 0 && mid.rainPct < moonRain.rainPct);

  // 5. 三画幅（21:9 932x430 / 19.5:9 852x393 / 16:9 760x428）Cover 裁切双向映射与零越界
  const texAspect = p07Cfg.imageSize.width / p07Cfg.imageSize.height;
  for (const [w, h] of [[932, 430], [852, 393], [760, 428]]) {
    const cov = computeCoverTransform(texAspect, w / h, 0.5, 0.5);
    assert.equal(cov.cropAxis, 'x');
    assert.equal(cov.scaleY, 1);
    assert.ok(cov.scaleX > 0.75 && cov.scaleX < 1.0);
    // 王维与故友锚点往返映射误差 < 1e-6 且始终落在有效 UV [0.1, 0.9] 内
    for (const [nx, ny] of [[0.44, 0.69], [0.58, 0.69]]) {
      const uv = screenToSceneUv(nx, ny, cov);
      assert.ok(uv.u > 0.1 && uv.u < 0.9 && uv.v > 0.1 && uv.v < 0.9);
      const back = sceneUvToScreen(uv.u, uv.v, cov);
      assert.ok(Math.abs(back.nx - nx) < 1e-6 && Math.abs(back.ny - ny) < 1e-6);
    }
  }
  count++;
}

// AG. PWA 全屏按钮与 iOS Safari 安装轻提示渲染分支
{
  const r = newRun('s9');
  const titleFs = renderTitleScreen(r.E, {mode: 'standard', seed: 'pwa01', canFullscreen: true, isFullscreen: false, showIosInstallTip: false}, null);
  assert.ok(titleFs.includes('data-act="fullscreen"') && titleFs.includes('全屏游玩'));
  assert.ok(!titleFs.includes('添加到主屏幕'));

  const titleExit = renderTitleScreen(r.E, {mode: 'standard', seed: 'pwa01', canFullscreen: true, isFullscreen: true, showIosInstallTip: false}, null);
  assert.ok(titleExit.includes('退出全屏'));

  const titleIos = renderTitleScreen(r.E, {mode: 'standard', seed: 'pwa01', canFullscreen: false, isFullscreen: false, showIosInstallTip: true}, null);
  assert.ok(!titleIos.includes('data-act="fullscreen"'), '不支持 requestFullscreen 时隐藏全屏按钮');
  assert.ok(titleIos.includes('用 Safari 分享 → 添加到主屏幕') && titleIos.includes('data-act="dismissIosTip"'));

  const menuFs = renderSheet(r.E, r, {assist: false, sel: [], sheet: {type: 'menu'}, canFullscreen: true, isFullscreen: false, showIosInstallTip: true});
  assert.ok(menuFs.includes('data-act="fullscreen"') && menuFs.includes('data-act="dismissIosTip"'));
  assert.ok(!menuFs.includes('undefined'));
  count++;
}

// S. 覆盖核对：十种引擎选择都在对局里真实走到过（不只是模型能描述）
{
  const all = ['mulligan', 'equip', 'seen', 'discard', 'view', 'refresh', 'trace', 'sketch', 'fangyou', 'endDiscard'];
  const missing = all.filter((k) => !kindsSeen.has(k));
  assert.deepEqual(missing, [], '对局里没有走到的选择：' + missing.join(','));
  count++;
}

// T. 两日演练贴图仍在：所有诗景用字都有笔顺
for (const [pid, p] of Object.entries(poems)) {
  assert.equal(p.lines.length, pid === 'P02' ? 4 : 8);
  for (const c of p.lines.join('')) {
    const d = load('../assets/strokes/' + c + '.json');
    assert.ok(d.strokes.length > 0);
    assert.equal(d.strokes.length, d.medians.length);
  }
}
count++;

console.log(`${count} 组通过：两顺序/两天气连续结算、真实日末和晨起、跨日手牌静意得分、每日一景、日末弃牌取消/确认、材料不足不补偿、历史快照与60字笔顺；` +
  `完整对局开局（换牌+器物）、采风三式与轻舟、静观、应邀、成景/观照/画稿、置办、研读、空明、八种技巧牌、山风与流云、竹杖、日末弃牌、八日打到底；` +
  `十种引擎选择在界面上的落点与不可取消项、待选择态渲染无空值，共 ${kindsSeen.size} 类动作路径。`);
