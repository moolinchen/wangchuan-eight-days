// 界面模型与渲染（v0.5 定稿卡牌范式）。
// 模型与渲染全部为纯函数（不碰 document），自测可直接调用；由 app.js 填入对应容器。
import {namer, upperBound, poemToday, weatherMemo, traceSources} from './session.js';
import {poemText, inviteLine, traceInfo, explain, editionNote} from './text.js';
import {
  CAT_STYLE, TECH_SHORT,
  catIconSvg, weatherIconSvg, traceIconSvg, statIconSvg, equipIconSvg, actionIconSvg, cardArtSvg, verifyTokens,
} from './icons.js';

export const DEFAULT_PREFS = {assist: false, mode: 'standard'};
export const CAT_ORDER = ['WATER', 'WOOD', 'LIGHT', 'SOUND', 'TRAVEL', 'HUMAN'];
export const TRACE_ORDER = ['WATERSIDE', 'SUMMIT', 'SOUNDTRACE', 'COMPANY', 'MOONLIGHT', 'BLOSSOM'];
export const WEATHERS = ['W01', 'W02', 'W03', 'W04'];
export const SLOT_NAME = {study: '文房', travel: '行具'};
export const CAT_GLYPH = {WATER: '川', WOOD: '竹', SOUND: '弦', LIGHT: '日', TRAVEL: '行', HUMAN: '人'};
const CN_DAYS = ['开局', '第一日', '第二日', '第三日', '第四日', '第五日', '第六日', '第七日', '第八日'];

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const stripTitle = (name) => String(name || '').replace(/[《》]/g, '');

// ───────── 模型：纯函数（与 30-work/game 规则严格解耦） ─────────

export function viewState(story) { return story.ses.pending ? story.ses.pending.choice.state : story.state; }
export function isIdle(story) { return !story.ses.pending && !!story.state && story.state.phase === 'ACTION_IDLE'; }

export function handLimit(E, s) {
  const study = s.slots.study && E.defs[s.slots.study];
  return study && study.effect_id === 'shuxia' ? study.params.hand_limit : E.rules.hand_limit.imagery;
}

const SEEN_TITLES = {
  caifeng: '采风：从所见取 1 张', boat1: '轻舟：从所见取第 1 张', boat2: '轻舟：从所见取第 2 张',
  invite1: '应邀：从所见取第 1 张', invite2: '应邀：从所见取第 2 张', fanzhou: '泛舟：从所见取 1 张（随后盲摸 1 张）',
  fuqin: '抚琴：从所见取 1 张', yeyou: '夜游：从所见取 1 张', fangyou: '访友：从所见取 1 张', caixie: '采撷：从所见取 1 张',
  caixie2: '采撷：再从所见取 1 张', kuizeng: '故人馈赠：从所见取 1 张', liuyun: '流云：从所见取 1 张', shuxia: '书匣：从所见取 1 张',
};
const DISCARD_TITLES = {
  liuyun: '流云（天气）：可弃 1 张意象，再从所见取 1 张', shuxia: '书匣（晨起）：可弃 1 张意象，再从所见取 1 张',
  boat: '轻舟：弃 1 张意象手牌（必须）', caixie: '采撷：可弃 1 张意象，再从所见取 1 张',
};
const REFRESH_TITLES = {shanfeng: '山风（天气）：可把所见 1 张置底并补位', zhuzhang: '竹杖：可把所见 1 张置底并补位'};

export function choiceModel(E, choice) {
  const {kind, ctx, state: s} = choice;
  const N = namer(E);
  const base = {kind, target: 'list', multi: null, skip: null, confirm: null, options: null, title: '', hint: ''};
  switch (kind) {
    case 'mulligan':
      return {...base, cancelable: false, target: 'hand', title: '起手换牌', hint: `点选下方手牌，至多换 ${ctx.max} 张。`, multi: {min: 0, max: ctx.max}, confirm: (n) => (n ? `换 ${n} 张` : '不换')};
    case 'equip':
      return {...base, cancelable: false, target: 'list', title: '选择开局器物', hint: '从 3 件中免费装备 1 件。', options: ctx.display.map((id) => ({value: id, label: E.defs[id].name, sub: `${SLOT_NAME[E.defs[id].slot]}槽 · ${E.defs[id].text}`}))};
    case 'seen':
      return {...base, target: 'seen', title: SEEN_TITLES[ctx.reason] || '从所见取 1 张', hint: '点选下方所见中的 1 张。', options: ctx.options.map((i) => ({value: i}))};
    case 'refresh':
      return {...base, target: 'seen', title: REFRESH_TITLES[ctx.reason] || '刷新所见 1 张', hint: '点下方所见 1 张置底补位，或跳过。', skip: '不刷新', options: s.z.seen.map((c, i) => (c ? {value: i} : null)).filter(Boolean)};
    case 'discard':
      return {...base, target: 'hand', title: DISCARD_TITLES[ctx.reason] || '弃 1 张意象手牌', hint: '点选下方 1 张意象手牌。', skip: ctx.optional ? '不弃' : null};
    case 'view': {
      const keep = ctx.keep;
      return {...base, target: 'list', title: ctx.reason === 'denggao' ? `登高：查看牌库顶 ${ctx.cards.length} 张，选 ${keep} 张入手` : `选择 ${keep} 张保留`, hint: `必须选满 ${keep} 张。`, multi: {min: keep, max: keep}, confirm: (n) => `确认（${n} / ${keep}）`, options: ctx.cards.map((id) => ({value: id, label: N.cat(E.catOf(id)), sub: (E.defOf(id).depicts || id.split('#')[0])}))};
    }
    case 'trace':
      return {...base, target: 'list', title: '选择本日踪迹', hint: '二选一获得本日踪迹。', options: ctx.options.map((t) => ({value: t, label: N.tr(t)}))};
    case 'sketch':
      return {...base, target: 'list', title: '画卷：留 1 张支付意象为画稿', hint: '画稿次日晨起归手；也可不留。', skip: '不留', options: ctx.cards.map((id) => ({value: id, label: N.cat(E.catOf(id)), sub: (E.defOf(id).depicts || id.split('#')[0])}))};
    case 'fangyou':
      return {...base, target: 'hand', title: `访友：可再付 1 张${N.cat(ctx.need)}免费应邀`, hint: '点下方符合的意象，或放弃应邀。', skip: '不应邀', options: s.z.hand.filter((id) => E.catOf(id) === ctx.need).map((id) => ({value: id}))};
    case 'endDiscard': {
      const tech = ctx.kind === 'technique';
      return {
        ...base,
        target: tech ? 'tech' : 'hand',
        title: tech ? `日末：技巧超限（上限 ${E.rules.hand_limit.technique}），需弃 ${ctx.count} 张` : `日末：意象超限（上限 ${handLimit(E, s)}），需弃 ${ctx.count} 张`,
        hint: `点选 ${ctx.count} 张后确认进入次日。`,
        multi: {min: ctx.count, max: ctx.count},
        confirm: (n) => `弃 ${n} / ${ctx.count} 张`,
      };
    }
    default:
      return {...base, title: `未覆盖的选择 ${kind}`, hint: '这一种选择还没有界面。'};
  }
}

export function poemModel(E, pid, s) {
  const p = E.defs[pid];
  const N = namer(E);
  const done = s.completed[pid] || null;
  const out = {
    pid, name: p.name, size: p.size, recipe: [...p.recipe], base: p.base, verifyBonus: p.verify_bonus,
    verifyText: p.verify_text, done, plans: [], blocked: null,
    verifyNow: E.evalCond(p.verify, {weather: s.effWeather, traces: s.traces, quiet: s.quiet}),
  };
  if (done) return out;
  const raw = E.poemPayments(s, pid).filter((a) => !E.check(s, a));
  for (const a of raw) {
    const g = a.convert && a.convert.via === 'guanzhao' ? E.rules.abilities.guanzhao.quiet_cost : 0;
    const quietAfterPay = s.quiet - g;
    const verified = E.evalCond(p.verify, {weather: s.effWeather, traces: s.traces, quiet: quietAfterPay});
    const pay = a.pay.map((id) => ({id, cat: E.catOf(id), catAs: a.convert && a.convert.id === id ? a.convert.as : null}));
    out.plans.push({
      action: a,
      way: !a.convert ? 'native' : a.convert.via,
      pay,
      points: p.base + (verified ? p.verify_bonus : 0),
      verified,
      quietAfter: Math.min(E.rules.quiet.max, quietAfterPay + (p.reward && p.reward.quiet ? p.reward.quiet : 0)),
      label: !a.convert ? '立即成景' : a.convert.via === 'guanzhao' ? `观照成景(−${g}静意)` : '借景成章成景',
      catText: pay.map((x) => (x.catAs ? `${N.cat(x.cat)}→${N.cat(x.catAs)}` : N.cat(x.cat))).join('＋'),
    });
  }
  if (!raw.length) {
    const err = E.check(s, {type: 'chengjing', poem: pid, pay: []});
    const why = explain(err);
    out.blocked = why.recognized ? why.body : (err || '当前无法成景');
    const have = {};
    for (const id of s.z.hand) have[E.catOf(id)] = (have[E.catOf(id)] || 0) + 1;
    const miss = [];
    for (const c of p.recipe) { if (have[c] > 0) have[c]--; else miss.push(c); }
    out.missing = miss;
  }
  return out;
}

export function actionModel(E, s) {
  const N = namer(E);
  const inv = s.invitation ? E.defs[s.invitation] : null;
  const invPay = inv ? s.z.hand.find((id) => E.catOf(id) === inv.pay) || null : null;
  const boat = E.boatEligible(s);
  const probe = (a) => { const reason = E.check(s, a); const e = explain(reason); return {ok: !reason, reason, why: e.recognized ? e.title : reason, hint: e.recognized ? e.body : reason}; };
  const km = E.rules.abilities.kongming;

  const pub = probe({type: 'caifeng', mode: 'public'});
  const caifeng = {
    key: 'caifeng', label: '采风', action: {type: 'caifeng', mode: 'public'},
    sub: boat ? '先择：轻舟 / 普通' : '取所见 1 张',
    ...pub,
  };
  if (boat && pub.ok) caifeng.boat = {action: {type: 'caifeng', mode: 'public', boat: true}, label: '轻舟采风', sub: '取 2 弃 1，得临水'};

  const jg = probe({type: 'jingguan'});
  const ying = {key: 'yingyao', label: '应邀', fullLabel: inv ? `应邀「${inv.name}」` : '应邀', action: invPay ? {type: 'yingyao', pay: invPay} : null};
  if (!invPay) {
    ying.ok = false;
    ying.why = inv ? `手中没有${N.cat(inv.pay)}` : '今日没有邀约';
    ying.hint = inv ? `今日邀约「${inv.name}」需付 1 张${N.cat(inv.pay)}意象；先采风换一张，或今日不应。未回应没有扣分。` : '今日没有邀约。';
    ying.reason = ying.why;
  } else Object.assign(ying, probe({type: 'yingyao', pay: invPay}));
  ying.sub = inv ? `付 1 张${N.cat(inv.pay)}，取 2 张` : '';

  const blind = {key: 'blind', label: '采风·盲摸', action: {type: 'caifeng', mode: 'blind'}, sub: '摸牌库顶 1 张', ...probe({type: 'caifeng', mode: 'blind'})};
  const kongmingOk = km ? !s.flags.kongming && s.quiet >= km.quiet_cost && km.traces.some((t) => !s.traces.includes(t)) : false;
  const kongming = {
    key: 'kongming', label: '空明', ok: kongmingOk, sub: '2 静意 → 1 踪迹',
    why: !km ? '本版无空明' : s.flags.kongming ? '今日已用' : s.quiet < km.quiet_cost ? '静意不足' : '今日踪迹已齐',
    hint: !km ? '本版规则没有空明。' : s.flags.kongming ? '空明每日一次，不耗时辰；明天再来。' : s.quiet < km.quiet_cost ? `空明要花 ${km.quiet_cost} 静意，当前静意 ${s.quiet}。` : '本日可得踪迹都已有了。',
  };
  const rows = s.z.equipRow.filter(Boolean).length;
  const zhiban = {
    key: 'zhiban', label: '置办', ok: rows > 0 && s.ap > 0 && s.z.hand.length > 0, sub: '1 时辰 + 1 意象',
    why: rows === 0 ? '器物栏为空' : s.ap < 1 ? '时辰不足' : s.z.hand.length ? '' : '手牌为空',
    hint: rows === 0 ? '器物栏已空，本局没有可置办的器物了。' : s.ap < 1 ? '今天的时辰已用完；仍可使用一张合法锦囊，或结束今日。' : s.z.hand.length ? '自器物栏取 1 件装入槽中，付 1 张意象与 1 个时辰。' : '手上无意象可付，先采风。',
  };
  const canEnd = s.phase === 'ACTION_IDLE';
  return {
    primary: [{key: 'caifeng', ...caifeng}, {key: 'jingguan', label: '静观', sub: '静意 +1', action: {type: 'jingguan'}, ...jg}, ying],
    more: [blind, kongming, zhiban],
    kongming,
    blind,
    zhiban,
    endDay: {key: 'endDay', ok: canEnd, sub: s.ap ? `还剩 ${s.ap} 时辰` : '时辰已用完', hot: s.ap === 0},
  };
}

export function techModel(E, s, id) {
  const d = E.defOf(id);
  const why = (reason) => { const e = explain(reason); return {reason: e.recognized ? e.title : reason, hint: e.recognized ? e.body : reason}; };
  const out = {id, name: d.name, text: d.text, effect: d.effect_id, type: d.type, timing: d.timing, play: null, yandu: null, needs: null};
  if (d.effect_id === 'jiejing') {
    out.play = {ok: false, ...why('该锦囊只能在成景响应中使用')};
  } else if (d.effect_id === 'yibu') {
    out.needs = 'slots';
    out.play = {ok: !E.check(s, {type: 'play', card: id, slots: [s.z.seen.findIndex(Boolean)].filter((i) => i >= 0)}), reason: null, hint: ''};
  } else if (d.effect_id === 'liuzhu') {
    out.needs = 'trace';
    out.play = s.traces.length ? {ok: true, reason: null, hint: ''} : {ok: false, ...why('该踪迹本日不存在')};
  } else if (d.effect_id === 'suiyu') {
    out.needs = 'weather';
    out.play = {ok: true, reason: null, hint: ''};
  } else {
    const err = E.check(s, {type: 'play', card: id});
    out.play = err ? {ok: false, ...why(err)} : {ok: true, reason: null, hint: ''};
  }
  const yd = E.check(s, {type: 'yandu', card: id});
  out.yandu = yd ? {ok: false, ...why(yd)} : {ok: true, reason: null, hint: ''};
  out.sub = d.type === 'action' ? '行动牌 · 1 时辰' : d.timing === 'poem_response' ? '锦囊 · 成景时' : '锦囊 · 0 时辰';
  return out;
}

// ───────── 渲染：v0.5 定稿九区卡牌范式 ─────────

const catChips = (E, cats) => cats.map((c) => `<span class="chip cat-${c}">${CAT_STYLE[c] ? CAT_STYLE[c].name : CAT_GLYPH[c]}</span>`).join('');

// 主画面（层级 1：开始八日 / 继续前卷 / 诗卷图鉴 / 设置与演练）
export function renderTitleScreen(E, ui, saveInfo) {
  const modeBtns = ['standard', 'challenge', 'serene'].map((m) =>
    `<button class="mode-pill ${ui.mode === m ? 'on' : ''}" data-act="mode" data-v="${m}">${modeShort(E, m)}</button>`
  ).join('');
  const contBtn = saveInfo
    ? `<button class="tbtn secondary" data-act="resumeSave">继续前卷<small>${esc(saveInfo.text)}</small></button>`
    : `<button class="tbtn secondary" disabled>继续前卷<small>暂无存档</small></button>`;
  const fsBtn = ui.canFullscreen
    ? `<button class="tbtn secondary" data-act="fullscreen">${ui.isFullscreen ? '退出全屏' : '全屏游玩'}</button>`
    : '';
  const iosTip = ui.showIosInstallTip
    ? `<div class="ios-install-tip" role="note"><span>用 Safari 分享 → 添加到主屏幕，即可无地址栏全屏游玩</span><button class="ios-tip-close" data-act="dismissIosTip" aria-label="关闭提示">×</button></div>`
    : '';
  return `
    <div class="title-emblem">
      <span class="title-seal-tag">王维诗境 · 单人山水卡牌</span>
      <h1 class="title-main">辋川八日</h1>
      <span class="title-sub">观山听雨 · 采风成卷</span>
    </div>
    <div class="title-modes" aria-label="对局模式">${modeBtns}<button class="mode-pill" data-act="reseed" title="更换随机种子">种子 ${esc(ui.seed)} ↻</button></div>
    <div class="title-actions">
      <button class="tbtn primary" data-act="start" data-v="${esc(ui.mode)}">开始八日</button>
      ${contBtn}
      <button class="tbtn secondary" data-act="sheet" data-v="poemsAll">诗卷图鉴</button>
      <button class="tbtn secondary" data-act="sheet" data-v="settings">设置</button>
      ${fsBtn}
    </div>
    ${iosTip}`;
}

// ① 左上角：当日信息卡（第X日+今日天气+次日图标+当日踪迹与邀约）+ 透明浮空竖排全局数值柱（得分→时辰→静意）
export function renderTop(E, story, ui) {
  const s = viewState(story);
  const sc = E.score(s);
  const N = namer(E);
  const wNow = s.effWeather || (s.weatherSeq && s.weatherSeq[0]) || 'W01';
  const ti = s.day === 0 ? 0 : s.day - 1;
  const wNext = s.weatherSeq && s.weatherSeq[ti + 1];
  const inv = s.invitation ? E.defs[s.invitation] : null;
  const hasInvPay = inv && s.z.hand.some((id) => E.catOf(id) === inv.pay);
  const apVal = s.phase === 'ACTION_IDLE' ? s.ap : 0;

  const tomorrowHtml = wNext
    ? `<button class="tomorrow-pill" data-act="sheet" data-v="preview" title="次日天气预告：${esc(N.wn(wNext))}">次日${weatherIconSvg(wNext)}</button>`
    : `<span class="tomorrow-pill" title="今日是最后一日">终日</span>`;

  const activeTraces = (s.traces || []).map((t) =>
    `<button class="trace-chip" data-act="traceInfo" data-v="${t}" title="本日已得踪迹「${esc(N.tr(t))}」">${traceIconSvg(t)}${esc(N.tr(t))}</button>`
  ).join('');
  const traceHtml = activeTraces || `<button class="trace-chip dim" data-act="sheet" data-v="tracesAll" title="查看六种踪迹来源">无踪迹</button>`;

  const invHtml = inv
    ? `<button class="invite-chip ${s.flags.invite ? 'done' : hasInvPay ? 'ready' : ''}" data-act="invite" title="今日邀约「${esc(inv.name)}」需 ${esc(N.cat(inv.pay))}">${catIconSvg('HUMAN', s.flags.invite ? '#aaa' : hasInvPay ? '#93e5b8' : '#ff9d8f')}${s.flags.invite ? '已邀' : '邀'}</button>`
    : '';

  return `
    <div class="day-card">
      <button class="weather-medallion" data-act="sheet" data-v="preview" title="今日天气：${esc(N.wn(wNow))}（点看今明天气与邀约）">
        ${weatherIconSvg(wNow)}
        <span class="day-num">${esc(CN_DAYS[s.day] || `第${s.day}日`)}</span>
      </button>
      <div class="day-meta">
        <div class="day-row-top">
          <button class="weather-now" data-act="sheet" data-v="preview">${esc(N.wn(wNow))}</button>
          ${tomorrowHtml}
        </div>
        <div class="day-traces-inline">${traceHtml}${invHtml}</div>
      </div>
    </div>
    <div class="global-stats-col" aria-label="全局资源数值">
      <button class="stat-row is-score" data-act="tipMsg" data-v="${esc(`诗卷得分 ${sc.total} / ${E.rules.max_score}（已成 ${sc.poems}/6 景 · 交游 ${sc.company} 分）`)}" title="诗卷总得分">
        <i class="stat-ico">${statIconSvg('score')}</i>
        <span class="stat-val"><span class="num">${sc.total}</span><span class="den">/${E.rules.max_score}</span></span>
      </button>
      <button class="stat-row" data-act="tipMsg" data-v="${esc(`今日剩余时辰 ${apVal} / ${E.rules.ap_per_day}（每回合 2 时辰，不跨日）`)}" title="今日剩余时辰">
        <i class="stat-ico">${statIconSvg('ap', apVal > 0)}</i>
        <span class="stat-val"><span class="num ${apVal === 0 ? 'zero' : ''}">${apVal}</span><span class="den">/${E.rules.ap_per_day}</span></span>
      </button>
      <button class="stat-row" data-act="tipMsg" data-v="${esc(`当前静意 ${s.quiet} / ${E.rules.quiet.max}（观照 −${E.rules.abilities.guanzhao.quiet_cost} 静意 · 空明 −${E.rules.abilities.kongming.quiet_cost} 静意）`)}" title="当前静意">
        <i class="stat-ico">${statIconSvg('quiet')}</i>
        <span class="stat-val"><span class="num">${s.quiet}</span><span class="den">/${E.rules.quiet.max}</span></span>
      </button>
    </div>`;
}

// ② 中上方：6 张应景目标卡（全图标直显所需意象与印证条件）
export function renderPoemRail(E, story, ui) {
  const s = viewState(story);
  const idle = isIdle(story);
  const small = s.poems.filter((p) => E.defs[p].size === 2);
  const large = s.poems.filter((p) => E.defs[p].size === 3);

  const card = (pid) => {
    const p = E.defs[pid];
    const done = s.completed[pid];
    const m = idle && !done ? poemModel(E, pid, s) : null;
    const ready = !!(m && m.plans.length > 0);
    const have = {};
    for (const id of s.z.hand) have[E.catOf(id)] = (have[E.catOf(id)] || 0) + 1;
    const recipeHtml = p.recipe.map((c) => {
      const ok = done ? true : (have[c] > 0);
      if (!done && ok) have[c]--;
      return `<span class="cond-icon cat-${c} ${ok ? 'met' : ''}" title="${esc(CAT_STYLE[c].name)}">${catIconSvg(c, ok ? '#fff' : '#ddd')}</span>`;
    }).join('');
    const verifyMet = done ? !!done.verified : E.evalCond(p.verify, {weather: s.effWeather, traces: s.traces, quiet: s.quiet});
    const tokens = verifyTokens(E, p.verify, s);
    const verifyInner = tokens.map((tk) => {
      if (tk.op) return `<span class="v-op">${tk.op}</span>`;
      const svg = tk.kind === 'weather' ? weatherIconSvg(tk.iconKey) : traceIconSvg(tk.iconKey);
      return `<span class="v-icon ${tk.met || done ? 'met' : ''}" title="${esc(tk.title)}">${svg}</span>`;
    }).join('');
    const ptsText = done ? `${done.points}分` : `${p.base}+${p.verify_bonus}`;
    return `<button class="poem-card ${done ? 'done' : ''} ${ready ? 'ready' : ''} ${ui.selPoem === pid ? 'selected' : ''}" data-act="poem" data-v="${pid}" aria-label="${esc(p.name)}${done ? ' 已入卷' : ''}">
      <span class="poem-pts-tag">${ptsText}</span>
      <div class="poem-head"><span class="poem-name">${esc(stripTitle(p.name))}</span></div>
      <div class="poem-slots">
        <div class="slot-row">${recipeHtml}</div>
        <div class="slot-row"><span class="verify-slot-group ${verifyMet ? 'met' : ''}">${verifyInner}</span></div>
      </div>
      ${done ? '<div class="poem-done-stamp"><span>已入卷</span></div>' : ''}
    </button>`;
  };

  return `${small.map(card).join('')}<div class="poem-group-sep" aria-hidden="true"></div>${large.map(card).join('')}`;
}

// ③ 右上角：诗卷图鉴 + 菜单
export function renderMenuBtns() {
  return `
    <button class="icon-btn" data-act="sheet" data-v="poems" title="诗卷图鉴" aria-label="诗卷图鉴">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 0-3 3V4z"/><path d="M8 8h7M8 12h6"/></svg>
    </button>
    <button class="icon-btn" data-act="sheet" data-v="menu" title="系统与规则菜单" aria-label="菜单">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
    </button>`;
}

// ④ 右侧装备槽（文房 / 行具）：已装备点开详情气泡，空槽直接开置办浮层
export function renderEquips(E, story, ui) {
  const s = viewState(story);
  return ['study', 'travel'].map((k) => {
    const id = s.slots[k];
    const active = ui.equipDetail === k ? 'active' : '';
    if (!id) {
      return `<button class="equip-slot empty" data-act="openShop" data-v="${k}" title="点击置办${SLOT_NAME[k]}">
        <span class="eq-tag">${SLOT_NAME[k]}</span>
        ${equipIconSvg('empty')}
        <span class="eq-name">+置办</span>
      </button>`;
    }
    const d = E.defs[id];
    const used = !!s.flags.eq[id];
    return `<button class="equip-slot ${active}" data-act="equipDetail" data-v="${k}" title="点击查看${SLOT_NAME[k]}「${esc(d.name)}」详情">
      <span class="eq-tag">${SLOT_NAME[k]}</span>
      ${equipIconSvg(d.effect_id)}
      <span class="eq-name">${esc(d.name)}</span>
      <i class="eq-dot ${used ? 'used' : ''}" title="${used ? '今日已触发' : '今日未触发'}"></i>
    </button>`;
  }).join('');
}

// 已装备槽专属详情气泡（锚定在右侧槽位正左侧，附次级「更换/置办」入口）
export function renderEquipDetail(E, story, ui) {
  if (!ui.equipDetail) return '';
  const s = viewState(story);
  const k = ui.equipDetail;
  const id = s.slots[k];
  if (!id) return '';
  const d = E.defs[id];
  const used = !!s.flags.eq[id];
  const sketch = id === 'E02' && s.z.sketch ? `<div class="ed-hint">当前画稿：${esc(CAT_STYLE[E.catOf(s.z.sketch)].name)}（次日晨起归手）</div>` : '';
  return `
    <div class="ed-hd">
      <div class="ed-title-wrap">
        <span class="ed-name">${SLOT_NAME[k]} · ${esc(d.name)}</span>
        <span class="ed-status ${used ? 'used' : ''}">${used ? '今日已触发' : '今日未触发'}</span>
      </div>
      <button class="tips-close" data-act="closePop" aria-label="关闭">×</button>
    </div>
    <div class="ed-desc">${esc(d.text)}</div>
    ${sketch}
    <div class="ed-foot">
      <span class="ed-hint">如需替换${SLOT_NAME[k]}，可重新置办</span>
      <button class="mini" data-act="openShop" data-v="${k}">更换 / 置办</button>
    </div>`;
}

// ⑤ 左侧牌堆
export function renderDeck(E, story) {
  const s = viewState(story);
  return `<button class="deck-pile" data-act="deckPop" title="意象牌堆剩余 ${s.z.imgDeck.length} 张（点看详情或盲摸）">
    <span class="deck-num">${s.z.imgDeck.length}</span>
    <span class="deck-lbl">牌堆</span>
  </button>`;
}

// ⑥ 左下角：所见 3 张
export function renderSeen(E, story, ui) {
  const s = viewState(story);
  const spec = story.ses.pending ? choiceModel(E, story.ses.pending.choice) : null;
  const cfgYibu = ui.cfg && ui.cfg.kind === 'yibu';
  const picking = !!(cfgYibu || (spec && spec.target === 'seen'));
  const N = namer(E);
  const cards = s.z.seen.map((id, i) => {
    if (!id) return '<div class="seen-card empty">空</div>';
    const c = E.catOf(id);
    const st = CAT_STYLE[c];
    const can = cfgYibu ? true : (picking && (!spec.options || spec.options.some((o) => o.value === i)));
    const sel = (picking && ui.sel.includes(i)) || ui.seenPop === i;
    const d = E.defOf(id);
    const act = cfgYibu ? `data-act="yibuSlot" data-v="${i}"` : picking ? (can ? `data-act="seen" data-v="${i}"` : 'disabled') : `data-act="seenPop" data-v="${i}"`;
    return `<button class="seen-card cat-${c} ${can ? 'can' : ''} ${sel ? 'chosen active' : ''}" style="--c-accent:${st.color};--c-tint:${st.tint}" ${act} title="${esc(d.depicts || N.cat(c))}" aria-label="${esc(N.cat(c))}">
      <div class="mini-art">${cardArtSvg(c)}</div>
      <span class="mini-name">${esc(N.cat(c))}</span>
    </button>`;
  }).join('');
  return `<div class="seen-emblem" title="所见 · 取后补位"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 10s3.2-5 8-5 8 5 8 5-3.2 5-8 5-8-5-8-5z"/><circle cx="10" cy="10" r="2.2" fill="currentColor"/></svg><span>所见</span></div><div class="seen-cards">${cards}</div>`;
}

// ⑦ 底部正中：卡牌化手牌区（左意象扇排 + 右松烟行动/绛紫锦囊扇排）
export function renderTrack(E, story, ui) {
  const s = viewState(story);
  const spec = story.ses.pending ? choiceModel(E, story.ses.pending.choice) : null;
  const cfgZhiban = ui.cfg && ui.cfg.kind === 'zhiban';
  const N = namer(E);

  const handPicking = !!(cfgZhiban || (spec && spec.target === 'hand'));
  const imgCards = s.z.hand.map((id) => {
    const c = E.catOf(id);
    const st = CAT_STYLE[c];
    const can = cfgZhiban ? true : (handPicking && (!spec.options || spec.options.some((o) => o.value === id)));
    const sel = (handPicking && ui.sel.includes(id)) || (ui.cardPop && ui.cardPop.kind === 'hand' && ui.cardPop.id === id);
    const act = handPicking ? (can ? `data-act="hand" data-v="${esc(id)}"` : 'disabled') : `data-act="cardInfo" data-v="${esc(id)}"`;
    return `<button class="gcard type-imagery cat-${c} ${can ? 'can' : ''} ${sel ? 'chosen active' : ''}" style="--c-accent:${st.color};--c-tint:${st.tint}" ${act} aria-label="${esc(N.cat(c))}">
      <span class="card-badge">${catIconSvg(c, '#fff')}</span>
      <div class="card-art">${cardArtSvg(c)}</div>
      <div class="card-footer"><div class="card-name">${esc(N.cat(c))}</div><div class="card-sub">${esc(sel && handPicking ? '已选中' : st.sub)}</div></div>
    </button>`;
  }).join('');

  const techPicking = !!(spec && spec.target === 'tech');
  const techCards = s.z.techHand.map((id) => {
    const d = E.defOf(id);
    const isAction = d.type === 'action';
    const tm = isIdle(story) ? techModel(E, s, id) : null;
    const dim = tm && !tm.play.ok && !tm.yandu.ok ? 'dim-card' : (isAction && s.ap === 0 && !techPicking ? 'dim-card' : '');
    const sel = (techPicking && ui.sel.includes(id)) || (ui.cardPop && ui.cardPop.kind === 'tech' && ui.cardPop.id === id);
    const act = techPicking ? `data-act="tech" data-v="${esc(id)}"` : `data-act="techInfo" data-v="${esc(id)}"`;
    const shortSub = TECH_SHORT[d.effect_id] || (isAction ? '1时辰行动' : '0时辰锦囊');
    return `<button class="gcard ${isAction ? 'type-action' : 'type-tip'} ${techPicking ? 'can' : ''} ${sel ? 'chosen active' : ''} ${dim}" ${act} aria-label="${esc(d.name)}">
      <span class="card-badge">${d.cost_ap}</span>
      <div class="card-art">${cardArtSvg(d.effect_id)}</div>
      <div class="card-footer"><div class="card-name">${esc(d.name)}</div><div class="card-sub">${esc(shortSub)}</div></div>
    </button>`;
  }).join('');

  const totalCards = s.z.hand.length + s.z.techHand.length;
  const packCls = totalCards >= 9 ? 'packed' : totalCards >= 7 ? 'tight' : '';
  return `<div class="hand-fan imagery ${packCls}">${imgCards || '<span class="hand-empty">无意象</span>'}</div>` +
    (techCards ? `<div class="hand-fan special ${packCls}">${techCards}</div>` : '');
}

// ⑧ 右下角：双环圆形操作区（有时辰：采风大主钮+静观/应邀/空明弧；无时辰：朱金结束今日+空明）
export function renderActions(E, story, ui) {
  const s = viewState(story);
  if (story.ses.pending || !isIdle(story) || ui.cfg) return '';
  const m = actionModel(E, s);
  const km = m.kongming;

  const circleBtn = (a, cls, dotColor, iconKey, overrideAct, overrideV) => {
    const tip = esc(a.ok ? (a.sub || a.label) : (a.hint || a.why || '此刻不可'));
    const actAttr = a.ok
      ? `data-act="${overrideAct || 'do'}" data-v="${esc(overrideV !== undefined ? overrideV : JSON.stringify(a.action))}"`
      : `aria-disabled="true" data-act="why" data-v="${esc(a.hint || a.why || '')}"`;
    return `<button class="act-circle ${cls} ${a.ok ? '' : 'off'}" ${actAttr} title="${tip}" aria-label="${esc(a.label)}">
      ${actionIconSvg(iconKey)}
      <span class="act-pill"><i class="act-pill-dot" style="background:${a.ok ? dotColor : '#9a9a9a'}"></i><span class="act-pill-txt">${esc(a.label)}</span></span>
    </button>`;
  };

  if (s.ap === 0) {
    const endBtn = `<button class="act-circle end-day" data-act="endDay" title="今日时辰已尽，结束今日进入次日" aria-label="结束今日">
      ${actionIconSvg('endDay')}
      <span class="act-pill"><i class="act-pill-dot" style="background:#ff8c73"></i><span class="act-pill-txt">结束今日</span></span>
    </button>`;
    const kmBtn = circleBtn(km, 'sub pos-arc-3', '#b191e6', 'kongming', 'sheet', 'kongming');
    return endBtn + kmBtn;
  }

  const cf = m.primary[0];
  const jg = m.primary[1];
  const yy = m.primary[2];
  const cfBtn = cf.boat && cf.ok
    ? circleBtn(cf, 'primary', '#f0bc52', 'caifeng', 'caifengMode', '')
    : circleBtn(cf, 'primary', '#f0bc52', 'caifeng');
  const jgBtn = circleBtn(jg, 'sub pos-arc-1', '#5ac28a', 'jingguan');
  const yyBtn = circleBtn(yy, 'sub pos-arc-2', '#e57060', 'yingyao');
  const kmBtn = circleBtn(km, 'sub pos-arc-3', '#b191e6', 'kongming', 'sheet', 'kongming');
  return cfBtn + jgBtn + yyBtn + kmBtn;
}

// 轻量化成景 Tips（替代旧版常驻大面板；绝不塞诗篇正文，诗文后移至成景演出与诗卷图鉴）
export function renderPoemPanel(E, story, ui) {
  if (!ui.selPoem || !isIdle(story)) return '';
  const s = viewState(story);
  const m = poemModel(E, ui.selPoem, s);
  const N = namer(E);
  const title = `<span class="tips-title">${esc(m.name)}</span>`;
  if (m.done) {
    return `${title}<span class="tips-seg ok">第 ${m.done.day} 日已入卷 · ${m.done.points} 分${m.done.verified ? '（已印证）' : ''}</span><button class="mini ghost" data-act="poemText" data-v="${ui.selPoem}">赏诗文</button><button class="tips-close" data-act="closePoem" aria-label="关闭">×</button>`;
  }
  if (!m.plans.length) {
    const missText = (m.missing || []).length
      ? `还缺 ${m.missing.map((c) => `[${N.cat(c)}]`).join(' ')}`
      : esc(m.blocked);
    const vfText = m.verifyNow ? `印证已满(+${m.verifyBonus}分)` : `印证未满：${m.verifyText}`;
    return `${title}<span class="tips-seg miss">${esc(missText)}</span><span class="tips-seg">${esc(vfText)}</span><button class="tips-close" data-act="closePoem" aria-label="关闭">×</button>`;
  }
  const best = m.plans[0];
  const vfText = best.verified ? `印证已满(+${m.verifyBonus}分)` : '印证未满';
  const btns = m.plans.map((p, i) =>
    `<button class="mini ${i === 0 ? 'primary' : ''}" data-act="poemPay" data-v="${i}" title="${esc(p.catText)}">${esc(p.label)} · ${p.points}分</button>`
  ).join('');
  return `${title}<span class="tips-seg ok">材料齐备 · ${esc(vfText)}</span>${btns}<button class="tips-close" data-act="closePoem" aria-label="关闭">×</button>`;
}

// 上方 Tips 容器：优先显示目标卡轻量化 Tips，其次显示主动点击的短提示（如全局数值/不可用原因）
export function renderTopTips(E, story, ui) {
  if (ui.selPoem && isIdle(story)) return renderPoemPanel(E, story, ui);
  if (ui.topTip) {
    const hd = ui.topTip.title ? `<span class="tips-title">${esc(ui.topTip.title)}</span>` : '';
    return `${hd}<span class="tips-seg">${esc(ui.topTip.body)}</span><button class="tips-close" data-act="closePop" aria-label="关闭">×</button>`;
  }
  return '';
}

// 通用 pending/cfg 提示文案（纯函数，保留 renderHint 导出兼顾测试与就近分发）
export function renderHint(E, story, ui) {
  const pending = story.ses.pending;
  if (pending) {
    const spec = choiceModel(E, pending.choice);
    const n = ui.sel.length;
    const btns = [];
    if (spec.multi) {
      const ok = n >= spec.multi.min && n <= spec.multi.max;
      btns.push(`<button class="mini primary" data-act="confirm" ${ok ? '' : 'disabled'}>${esc(spec.confirm ? spec.confirm(n) : `确认 ${n}`)}</button>`);
    }
    if (spec.skip) btns.push(`<button class="mini" data-act="skip">${esc(spec.skip)}</button>`);
    if (spec.cancelable !== false) btns.push('<button class="mini ghost" data-act="cancelChoice">取消</button>');
    return `<span class="tips-title">${esc(spec.title)}</span><span class="tips-seg">${esc(spec.hint)}</span>${btns.join('')}`;
  }
  if (ui.cfg && ui.cfg.kind === 'zhiban') {
    const e = E.defs[story.state.z.equipRow[ui.cfg.row]];
    const old = story.state.slots[e.slot];
    const warn = old ? `将替换${SLOT_NAME[e.slot]}「${E.defs[old].name}」` : `装入空${SLOT_NAME[e.slot]}槽`;
    return `<span class="tips-title">置办「${esc(e.name)}」</span><span class="tips-seg">${esc(warn)}；点下方 1 张意象支付。</span><button class="mini ghost" data-act="cancelCfg">取消</button>`;
  }
  if (ui.cfg && ui.cfg.kind === 'yibu') {
    const n = ui.sel.length;
    return `<span class="tips-title">移步换景</span><span class="tips-seg">点下方所见 1–3 张置底并补位。</span><button class="mini primary" data-act="confirmCfg" ${n >= 1 && n <= 3 ? '' : 'disabled'}>置底 ${n} 张</button><button class="mini ghost" data-act="cancelCfg">取消</button>`;
  }
  return '';
}

// 左下「所见」专属就近 Tips（与底部手牌气泡严格同水平）
export function renderSeenTips(E, story, ui) {
  const pending = story.ses.pending;
  if (pending && choiceModel(E, pending.choice).target === 'seen') return renderHint(E, story, ui);
  if (ui.cfg && ui.cfg.kind === 'yibu') return renderHint(E, story, ui);
  const s = viewState(story);
  if (ui.deckPop && isIdle(story)) {
    const m = actionModel(E, s);
    const blindBtn = m.blind.ok
      ? `<button class="mini primary" data-act="do" data-v="${esc(JSON.stringify({type: 'caifeng', mode: 'blind'}))}">采风·盲摸(1时辰)</button>`
      : `<button class="mini ghost" data-act="why" data-v="${esc(m.blind.hint)}">不可盲摸</button>`;
    return `<span class="tips-title">意象牌堆</span><span class="tips-seg">余 ${s.z.imgDeck.length} 张 · 弃牌 ${s.z.imgDiscard.length} 张</span>${blindBtn}<button class="tips-close" data-act="closePop" aria-label="关闭">×</button>`;
  }
  if (ui.seenPop !== null && ui.seenPop !== undefined && s.z.seen[ui.seenPop]) {
    const id = s.z.seen[ui.seenPop];
    const c = E.catOf(id);
    const d = E.defOf(id);
    const N = namer(E);
    const canPick = isIdle(story) && s.ap > 0;
    return `<span class="tips-title">所见 · ${esc(N.cat(c))}</span><span class="tips-seg">${esc(d.depicts || '')}</span><span class="tips-seg ok">${canPick ? '点右下「采风」可收入' : '今日时辰已尽'}</span><button class="tips-close" data-act="closePop" aria-label="关闭">×</button>`;
  }
  return '';
}

// 底部正中「手牌」专属就近气泡（处理 hand/tech 选择态 + 点击意象/行动/锦囊卡详情与打出/研读）
export function renderCardPopover(E, story, ui) {
  const pending = story.ses.pending;
  if (pending) {
    const target = choiceModel(E, pending.choice).target;
    if (target === 'hand' || target === 'tech') return renderHint(E, story, ui);
  }
  if (ui.cfg && ui.cfg.kind === 'zhiban') return renderHint(E, story, ui);
  if (!ui.cardPop || !isIdle(story)) return '';
  const s = viewState(story);
  const N = namer(E);
  if (ui.cardPop.kind === 'hand') {
    const id = ui.cardPop.id;
    if (!s.z.hand.includes(id)) return '';
    const c = E.catOf(id);
    const d = E.defOf(id);
    const need = s.poems.filter((pid) => !s.completed[pid] && E.defs[pid].recipe.includes(c)).map((pid) => stripTitle(E.defs[pid].name));
    return `<span class="tips-title">意象 · ${esc(N.cat(c))}</span><span class="tips-seg">${esc(d.depicts || '')}${need.length ? ` · 供《${esc(need.join('》《'))}》` : ''}</span><button class="tips-close" data-act="closePop" aria-label="关闭">×</button>`;
  }
  if (ui.cardPop.kind === 'tech') {
    const id = ui.cardPop.id;
    if (!s.z.techHand.includes(id)) return '';
    const t = techModel(E, s, id);
    const playBtn = t.play.ok
      ? `<button class="mini primary" data-act="playTech" data-v="${esc(id)}">打出</button>`
      : `<button class="mini ghost" data-act="why" data-v="${esc(t.play.hint || t.play.reason)}">${esc(t.play.reason || '暂不可出')}</button>`;
    const ydBtn = t.yandu.ok
      ? `<button class="mini" data-act="yandu" data-v="${esc(id)}">研读(+1静意)</button>`
      : `<button class="mini ghost" data-act="why" data-v="${esc(t.yandu.hint || t.yandu.reason)}">不可研读</button>`;
    return `<span class="tips-title">${esc(t.name)}</span><span class="tips-seg">${esc(t.text)}</span>${playBtn}${ydBtn}<button class="tips-close" data-act="closePop" aria-label="关闭">×</button>`;
  }
  return '';
}

// 浮层抽屉（开局器物/置办浮层/诗卷/诗文/成景落卷贺卡/菜单/规则/日志/结算）
export function renderSheet(E, story, ui) {
  const N = namer(E);
  const pending = story && story.ses && story.ses.pending;
  if (pending) {
    const spec = choiceModel(E, pending.choice);
    if (spec.target !== 'list') return '';
    const opts = spec.options.map((o) => {
      const sel = ui.sel.some((x) => x === o.value);
      return `<button class="opt ${sel ? 'chosen' : ''}" data-act="opt" data-v="${esc(JSON.stringify(o.value))}"><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`;
    }).join('');
    const n = ui.sel.length;
    const footer = [];
    if (spec.multi) {
      const ok = n >= spec.multi.min && n <= spec.multi.max;
      footer.push(`<button class="mini primary" data-act="confirm" ${ok ? '' : 'disabled'}>${esc(spec.confirm ? spec.confirm(n) : `确认 ${n}`)}</button>`);
    }
    if (spec.skip) footer.push(`<button class="mini" data-act="skip">${esc(spec.skip)}</button>`);
    if (spec.cancelable !== false) footer.push('<button class="mini ghost" data-act="cancelChoice">取消</button>');
    return `<section class="sheet"><header><h3>${esc(spec.title)}</h3></header><p class="note">${esc(spec.hint)}</p><div class="opts">${opts}</div>${footer.length ? `<div class="rows">${footer.join('')}</div>` : ''}</section>`;
  }

  const sh = ui.sheet;
  if (!sh) return '';
  const wrap = (title, body) => `<section class="sheet"><header><h3>${esc(title)}</h3><button class="mini ghost" data-act="closeSheet">关闭</button></header>${body}</section>`;

  // 主画面允许打开的抽屉（无需已有对局）
  if (sh.type === 'poemsAll') {
    const allPoems = Object.values(E.defs).filter((d) => d.type === 'poem');
    const items = allPoems.map((p) => {
      const pt = poemText(ui.texts, p.id);
      return `<button class="opt" data-act="poemText" data-v="${p.id}"><b>${esc(p.name)}</b><small>${esc(pt ? pt.lines[0] : '')}…… · 配方 ${p.recipe.map((x) => CAT_STYLE[x].name).join('/')}</small></button>`;
    }).join('');
    return wrap('诗卷图鉴 · 十二首唐诗', `<div class="opts">${items}</div><p class="note">${esc(editionNote(ui.texts))}</p>`);
  }
  if (sh.type === 'settings') {
    const fsBtn = ui.canFullscreen ? `<button class="mini ${ui.isFullscreen ? 'on' : ''}" data-act="fullscreen">${ui.isFullscreen ? '退出全屏' : '全屏游玩'}</button>` : '';
    const iosTip = ui.showIosInstallTip
      ? `<div class="ios-install-tip in-menu" role="note"><span>用 Safari 分享 → 添加到主屏幕，即可无地址栏全屏游玩</span><button class="ios-tip-close" data-act="dismissIosTip" aria-label="关闭提示">×</button></div>`
      : '';
    return wrap('设置与选项', `
      <div class="rows"><button class="mini" data-act="assist">目标辅助：${ui.assist ? '开' : '关'}</button><button class="mini" id="sound">声音切换</button>${fsBtn}<button class="mini" data-act="fixtureRun">两日演练（逐笔题诗回归）</button></div>
      <div class="rows"><button class="mini" data-act="sheet" data-v="rules">规则速查</button><button class="mini" data-act="ratio" data-v="21">21:9 预览</button><button class="mini" data-act="ratio" data-v="16">16:9 预览</button><button class="mini" data-act="ratio" data-v="auto">自动适配</button></div>
      <p class="note">目标辅助默认关闭（含今日卷首、可达上限与天气记牌）。</p>${iosTip}`);
  }
  if (sh.type === 'rules') return wrap('规则速查（v1.1）', rulesBody(E));
  if (sh.type === 'poemText') {
    const pt = poemText(ui.texts, sh.pid);
    if (!pt) return '';
    const p = E.defs[sh.pid];
    const c = story && story.state && story.state.completed ? story.state.completed[sh.pid] : null;
    return wrap(`${esc(p.name)} · 诗文`, `<p class="verse">${pt.lines.map((l) => `<span>${esc(l)}</span>`).join('')}</p>
      <p class="gloss">${esc(pt.gloss)}</p>
      <h4 class="sub">成景机制</h4>
      <p class="note">配方 ${catChips(E, p.recipe)} · 基础 ${p.base} 分 · 印证「${esc(p.verify_text)}」+${p.verify_bonus} 分${c ? ` · 已在第 ${c.day} 日成景（${c.points} 分）` : ''}</p>
      <p class="note">${esc(p.design_note || '')} ${esc(editionNote(ui.texts))}</p>`);
  }

  const s = story && story.state;
  if (!s) return '';

  switch (sh.type) {
    case 'menu': {
      const fsBtn = ui.canFullscreen ? `<button class="mini ${ui.isFullscreen ? 'on' : ''}" data-act="fullscreen">${ui.isFullscreen ? '退出全屏' : '全屏游玩'}</button>` : '';
      const iosTip = ui.showIosInstallTip
        ? `<div class="ios-install-tip in-menu" role="note"><span>用 Safari 分享 → 添加到主屏幕，即可无地址栏全屏游玩</span><button class="ios-tip-close" data-act="dismissIosTip" aria-label="关闭提示">×</button></div>`
        : '';
      return wrap('辋川八日 · 菜单', `
        <div class="rows"><button class="mini primary" data-act="sheet" data-v="newrun">开始新局</button><button class="mini" data-act="goTitle">回到主画面</button><button class="mini" data-act="fixtureRun">两日演练</button><button class="mini" id="sound">声音</button>${fsBtn}</div>
        <div class="rows"><button class="mini" data-act="assist">目标辅助：${ui.assist ? '开' : '关'}</button>${ui.assist ? '<button class="mini" data-act="sheet" data-v="brief">今日卷首</button>' : ''}<button class="mini" data-act="sheet" data-v="rules">规则速查</button><button class="mini" data-act="sheet" data-v="log">本局日志</button>${s.ap > 0 && s.phase === 'ACTION_IDLE' ? '<button class="mini" data-act="endDay">提前结束今日</button>' : ''}</div>
        <div class="rows"><button class="mini" data-act="ratio" data-v="21">21:9 预览</button><button class="mini" data-act="ratio" data-v="16">16:9 预览</button><button class="mini" data-act="ratio" data-v="auto">自动适配</button><button class="mini ${ui.guide ? 'on' : ''}" data-act="guide">安全区与锚点辅助</button></div>
        <p class="note">对局每步自动保存至本机浏览器；回到主画面可随时「继续前卷」。</p>${iosTip}`);
    }
    case 'poems': {
      const one = (pid) => {
        const p = E.defs[pid], c = s.completed[pid];
        const pt = poemText(ui.texts, pid);
        return `<button class="opt ${c ? 'done' : ''}" data-act="poemText" data-v="${pid}"><b>${esc(p.name)}${c ? ' · 已入卷' : ''}</b><small>${esc(pt ? pt.lines[0] : '')}…… · ${c ? `${c.points} 分` : `配方 ${p.recipe.map((x) => CAT_STYLE[x].name).join('/')}`}</small></button>`;
      };
      return wrap('诗卷 · 本局六景', `<div class="opts">${s.poems.map(one).join('')}</div><p class="note">点一首赏析原文、释义与印证机制。${esc(editionNote(ui.texts))}</p>`);
    }
    case 'poemDone': {
      const p = E.defs[sh.pid];
      const pt = poemText(ui.texts, sh.pid);
      const c = sh.record || s.completed[sh.pid];
      if (!p || !c) return '';
      return wrap(`成景入卷 · ${esc(p.name)}`, `
        <p class="sum">${c.points} 分 ${c.verified ? '· 印证达成' : '· 基础成景'}</p>
        ${pt ? `<p class="verse">${pt.lines.map((l) => `<span>${esc(l)}</span>`).join('')}</p><p class="gloss">${esc(pt.gloss)}</p>` : ''}
        <div class="rows"><button class="mini primary" data-act="closeSheet">收入诗卷，继续今日</button></div>`);
    }
    case 'caifengMode':
      return wrap('采风方式', `<p class="note">今日首次公开采风无论选哪种，都会用掉轻舟机会。</p><div class="opts">
        <button class="opt" data-act="do" data-v="${esc(JSON.stringify({type: 'caifeng', mode: 'public', boat: true}))}"><b>轻舟采风</b><small>所见依次取 2 张，再弃 1 张，得「临水」踪迹</small></button>
        <button class="opt" data-act="do" data-v="${esc(JSON.stringify({type: 'caifeng', mode: 'public'}))}"><b>普通采风</b><small>从所见取 1 张</small></button></div>`);
    case 'newrun':
      return wrap('开始新局？', `<p>当前八日进度将被新局覆盖。</p><div class="rows"><button class="mini primary" data-act="start" data-v="${esc(ui.mode)}">确认开新局</button><button class="mini ghost" data-act="closeSheet">留在本局</button></div>`);
    case 'equips': {
      const rows = s.z.equipRow.map((id, i) => {
        if (!id) return '<div class="opt muted"><b>空位</b><small>已置办取走</small></div>';
        const d = E.defs[id];
        const ok = s.ap > 0 && s.z.hand.length > 0;
        return `<button class="opt" data-act="zhiban" data-v="${i}" ${ok ? '' : 'disabled'}><b>${esc(d.name)} · ${SLOT_NAME[d.slot]}</b><small>${esc(d.text)}</small></button>`;
      }).join('');
      const hint = s.ap < 1 ? '当前时辰已尽，明日可置办。' : s.z.hand.length < 1 ? '手牌暂无意象可支付，请先采风。' : '消耗 1 时辰 + 1 张手牌意象，同槽位新件替换旧件。';
      return wrap('置办器物（文房 / 行具）', `<p class="note">${esc(hint)}</p><div class="opts">${rows}</div>`);
    }
    case 'kongming': {
      const km = E.rules.abilities.kongming;
      const opts = km.traces.filter((t) => !s.traces.includes(t)).map((t) => `<button class="opt" data-act="kongming" data-v="${t}"><b>${esc(N.tr(t))}</b><small>${esc(traceInfo(ui.texts, t).gist)}</small></button>`).join('');
      return wrap('空明 · 凝神得踪迹', `<p class="note">消耗 ${km.quiet_cost} 静意，获得本日一种踪迹，不耗时辰，每日一次。当前静意 ${s.quiet}。</p><div class="opts">${opts || '<p class="muted">已无可得踪迹。</p>'}</div>`);
    }
    case 'trace2': {
      const opts = s.traces.map((t) => `<button class="opt" data-act="liuzhu" data-v="${t}"><b>${esc(N.tr(t))}</b></button>`).join('');
      return wrap('留住片刻', `<p class="note">选本日已有的一种踪迹，次日晨起恢复。最后一日不可用。</p><div class="opts">${opts || '<p class="muted">本日还没有踪迹。</p>'}</div>`);
    }
    case 'weather2': {
      const opts = WEATHERS.filter((w) => w !== s.effWeather).map((w) => `<button class="opt" data-act="suiyu" data-v="${w}"><b>${esc(N.wn(w))}</b><small>${esc(E.defs[w].text)}</small></button>`).join('');
      return wrap('随遇而安', `<p class="note">把今日有效天气改为另一种，持续到日末。当前 ${esc(N.wn(s.effWeather))}。</p><div class="opts">${opts}</div>`);
    }
    case 'brief':
      return wrap(`第 ${s.day} 日 · 今日卷首`, briefBody(E, s, ui));
    case 'tracesAll': {
      const opts = TRACE_ORDER.map((t) => {
        const info = traceInfo(ui.texts, t);
        const on = s.traces.includes(t);
        return `<button class="opt ${on ? 'done' : ''}" data-act="traceInfo" data-v="${t}"><b>${esc(N.tr(t))}${on ? ' · 今日已有' : ''}</b><small>${esc(info.how)}</small></button>`;
      }).join('');
      return wrap('六种踪迹来源', `<div class="opts">${opts}</div>`);
    }
    case 'traceInfo': {
      const t = sh.trace;
      const info = traceInfo(ui.texts, t);
      const src = traceSources(E, s)[t] || [];
      const on = s.traces.includes(t);
      const poems = s.poems.filter((pid) => !s.completed[pid] && needsTrace(E, pid, t)).map((pid) => E.defs[pid].name);
      return wrap(`踪迹 · ${N.tr(t)}`, `<p>${esc(info.gist)}${on ? '；今日已有。' : '；今日还没有。'}</p>
        <p class="note">来源：${esc(info.how)}</p>
        ${on ? '' : `<p>${src.length ? `今日还可从 ${esc(src.join('、'))} 得到。` : '今日已无现成来源。'}</p>`}
        ${poems.length ? `<p class="note">未完成诗景中需要它：${esc(poems.join('、'))}</p>` : ''}`);
    }
    case 'cardInfo': {
      const id = sh.id;
      const c = E.catOf(id);
      const d = E.defOf(id);
      const n = s.z.hand.filter((x) => E.catOf(x) === c).length;
      const need = s.poems.filter((pid) => !s.completed[pid] && E.defs[pid].recipe.includes(c)).map((pid) => E.defs[pid].name);
      return wrap(`意象 · ${N.cat(c)}`, `<p>${esc(d.depicts || '')}</p>
        <p>手中 ${n} 张；所见 ${s.z.seen.filter((x) => x && E.catOf(x) === c).length} 张。</p>
        ${need.length ? `<p class="note">未完成诗景中需要它：${esc(need.join('、'))}</p>` : ''}`);
    }
    case 'invite': {
      const inv = s.invitation ? E.defs[s.invitation] : null;
      if (!inv) return wrap('今日邀约', '<p class="muted">今日没有邀约。</p>');
      const line = inviteLine(ui.texts, inv.id);
      const have = s.z.hand.filter((id) => E.catOf(id) === inv.pay).length;
      return wrap(`邀约 · ${esc(inv.name)}`, `${line ? `<p>${esc(line)}</p>` : ''}
        <p>需付 1 张 ${catChips(E, [inv.pay])}，从所见取 2 张并补位，得 1 交游与「会友」踪迹。</p>
        <p class="note">手中 ${have} 张。${s.flags.invite ? '今日已应邀。' : '每天一次；未回应不扣分，邀约不会留到明天。'}</p>`);
    }
    case 'preview': {
      const ti = s.day === 0 ? 0 : s.day - 1;
      const nw = s.weatherSeq[ti + 1];
      const nx = s.invSeq[ti + 1];
      const memo = ui.assist ? weatherBody(E, s) : '';
      const now = s.invitation ? E.defs[s.invitation] : null;
      const nowLine = now ? inviteLine(ui.texts, now.id) : '';
      return wrap('今日与次日预告', `<p><b>今日 · ${esc(N.wn(s.effWeather))}</b>：${esc(E.defs[s.effWeather].text)}</p>
        ${now ? `<p><b>今日邀约</b>「${esc(now.name)}」需 ${catChips(E, [now.pay])}（手中 ${s.z.hand.filter((id) => E.catOf(id) === now.pay).length} 张）${nowLine ? `<br><span class="note">${esc(nowLine)}</span>` : ''}</p>` : ''}
        ${nw ? `<p><b>次日 · ${esc(N.wn(nw))}</b>：${esc(E.defs[nw].text)}<br>次日邀约「${esc(E.defs[nx].name)}」需 ${catChips(E, [E.defs[nx].pay])}</p>` : '<p class="muted">今日是最后一日。</p>'}
        ${memo}`);
    }
    case 'log': {
      const items = [...story.ses.log].reverse().slice(0, 80).map((l) => `<li>${esc(l)}</li>`).join('');
      return wrap('本局日志（新 → 旧）', `<ul class="loglist">${items || '<li class="muted">暂无</li>'}</ul>`);
    }
    case 'end':
      return wrap('本卷结算', endBody(E, story));
    case 'confirmEnd':
      return wrap('提前结束今日？', `<p>还剩 ${s.ap} 个时辰，结束后不保留；今日未完成的诗景仍可明日尝试。</p><div class="rows"><button class="mini primary" data-act="acceptEnd">结束并进入次日</button><button class="mini ghost" data-act="closeSheet">继续今日</button></div>`);
    default:
      return '';
  }
}

function modeShort(E, m) {
  const R = E.rules.modes;
  if (m === 'standard') return `标准 · ≥${R.standard.score}分`;
  if (m === 'challenge') return `挑战 · ≥${R.challenge.score}分全成`;
  return '静赏 · 自由游赏';
}

function modeText(E, m) {
  const R = E.rules.modes;
  if (m === 'standard') return `标准：≥${R.standard.score}分 且 ≥${R.standard.poems}景`;
  if (m === 'challenge') return `挑战：≥${R.challenge.score}分 且 ${R.challenge.poems}景全成`;
  return '静赏：不设门槛';
}

function needsTrace(E, pid, t) {
  const p = E.defs[pid];
  const tryTraces = (node) => {
    if (!node) return false;
    if (node.op === 'trace') return node.args.includes(t);
    return (node.args || []).some((x) => typeof x === 'object' && x.op !== 'weather_in' && x.op !== 'quiet_at_least' ? tryTraces(x) : false);
  };
  return tryTraces(p.verify);
}

function briefBody(E, s, ui) {
  const ub = upperBound(E, s);
  const N = namer(E);
  const rows = s.poems.filter((p) => !s.completed[p]).map((pid) => {
    const t = poemToday(E, s, pid);
    return `<tr><td><button class="link" data-act="poemText" data-v="${pid}">${esc(E.defs[pid].name)}</button></td><td class="lv-${t.material.level}">${esc(t.material.text)}</td><td class="lv-${t.verify.level}">${esc(t.verify.text)}</td></tr>`;
  }).join('');
  const slack = ub.poemSlots - ub.open;
  const inv = s.invitation ? E.defs[s.invitation] : null;
  const invLine_ = inv ? inviteLine(ui && ui.texts, inv.id) : '';
  return `<p>还剩 ${ub.daysLeft} 天，最多还能成景 ${ub.poemSlots} 次，未完成 ${ub.open} 首 → ${slack >= 0 ? `可以有 ${slack} 天不成景` : `至少要放弃 ${-slack} 首`}</p>
    ${inv ? `<p>今日邀约「${esc(inv.name)}」需 1 张${esc(N.cat(inv.pay))}。${invLine_ ? `<span class="note">${esc(invLine_)}</span>` : ''}</p>` : ''}
    <p>当前 ${ub.total} 分，可达上限 ${ub.upper} 分：${ub.tiers.map((t) => `<span class="tier ${t.achieved ? 'got' : t.reachable ? 'open' : 'lost'}">${t.name} ${t.score}</span>`).join(' ')}</p>
    <table class="btable"><tr><th>未完成</th><th>材料</th><th>今日印证</th></tr>${rows || '<tr><td colspan="3">全部完成</td></tr>'}</table>`;
}

function weatherBody(E, s) {
  const m = weatherMemo(E, s);
  const N = namer(E);
  return `<div class="memo"><b>记牌（未揭示 ${m.unknownDays} 天）</b>
    <div class="rows">${WEATHERS.map((w) => `<span class="tier ${m.weatherLeft[w] ? 'open' : 'lost'}">${esc(N.wn(w))} ×${m.weatherLeft[w]}</span>`).join('')}</div>
    <div class="rows">${m.invLeft.map((id) => catChips(E, [E.defs[id].pay])).join(' ') || '无'}</div>
    <p class="note">天气各 2 张、邀约 8 张各 1，顺序未知。</p></div>`;
}

function rulesBody(E) {
  const R = E.rules;
  return `<ul class="rules">
    <li><b>节奏</b>：八日，每日 2 时辰（不跨日）。每日最多成景 1 次、应邀 1 次、锦囊 1 张。</li>
    <li><b>得分</b>：二材 3 分、三材 5 分；每首印证 +${R.scoring.verify_bonus}；交游最多 ${R.scoring.company_cap} 分。上限 ${R.max_score}。</li>
    <li><b>门槛</b>：${modeText(E, 'standard')}；${modeText(E, 'challenge')}；${modeText(E, 'serene')}。</li>
    <li><b>耗 1 时辰</b>：采风（左下所见取 1 或点牌堆盲摸 1）、静观（静意 +1）、应邀、成景、置办（点右侧文房/行具）、行动牌。</li>
    <li><b>不耗时辰</b>：研读（弃 1 技巧换 1 静意，每日 1 次）、空明（2 静意 → 1 踪迹，每日 1 次）、锦囊（每日 1 张）。</li>
    <li><b>观照</b>：成景时花 1 静意，把 1 张支付的意象视为所缺的 1 类；不能少付牌，不能用于应邀。</li>
    <li><b>印证</b>：支付后立即判断（《终南别业》看支付后的静意）。踪迹只在当日有效。</li>
    <li><b>天气</b>：晴光（首次得光影 +1 静意）、微雨（首次得山水 +1 静意）、流云（首次静观后可弃 1 取 1）、山风（首次采风后可刷新所见 1 张）。</li>
    <li><b>其他</b>：二材景成后静意 +1；静意上限 ${R.quiet.max}；日末意象上限 ${R.hand_limit.imagery}（书匣 7），技巧 ${R.hand_limit.technique}；每晨摸 1 张技巧。</li></ul>`;
}

function endBody(E, story) {
  const s = story.state;
  const res = E.result(s);
  const rows = s.poems.map((pid) => {
    const p = E.defs[pid], c = s.completed[pid];
    if (!c) return `<tr class="muted"><td>${esc(p.name)}</td><td colspan="3">未完成</td></tr>`;
    return `<tr><td>${esc(p.name)}</td><td>第 ${c.day} 日</td><td>${c.verified ? `+${p.verify_bonus}` : '—'}</td><td><b>${c.points}</b></td></tr>`;
  }).join('');
  const head = story.ses.mode === 'serene' ? '本卷完成' : res.win ? '通关成卷' : '未竟全卷';
  return `<p class="sum">${head} · ${res.total} 分 · ${res.poems} 景</p>
    <table class="btable"><tr><th>诗景</th><th>完成</th><th>印证</th><th>得分</th></tr>${rows}
    <tr><td>交游</td><td colspan="2">应邀 ${s.responses} 次（计 ${res.company}）</td><td><b>${res.company}</b></td></tr>
    <tr><td><b>合计</b></td><td colspan="3"><b>${res.total}</b> / ${E.rules.max_score}</td></tr></table>
    <p class="note">未用时辰 ${s.stats.apWasted} · 未应邀 ${s.stats.invitesDeclined} 天 · 静意溢出 ${s.stats.quietOverflow || 0} · 观照 ${s.stats.guanzhao} / 空明 ${s.stats.kongming} / 借景 ${s.stats.jiejing} 次</p>
    <div class="rows"><button class="mini primary" data-act="start" data-v="${esc(story.ses.mode)}">同种子重开</button><button class="mini" data-act="goTitle">回到主画面</button></div>`;
}
