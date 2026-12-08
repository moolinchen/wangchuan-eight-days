// 从规格书 v1.0 第 3–9 章、第 12 章机械整理卡表、规则常量与固定八日案例。
// v1.1 以补丁形式叠加在 v1.0 上：每处改动都写明 change_id，便于对照修订说明。
// 用法：node tools/build_data.js
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const clone = (o) => JSON.parse(JSON.stringify(o));

// ───────────────────────── v1.0 卡表（逐字取自规格书） ─────────────────────────
const CATS = {
  WATER: '山水', WOOD: '草木', LIGHT: '光影', SOUND: '声音', TRAVEL: '行旅', HUMAN: '人情',
};
const TRACES = {
  WATERSIDE: '临水', SUMMIT: '登高', SOUNDTRACE: '闻声', COMPANY: '会友', MOONLIGHT: '月色', BLOSSOM: '花木',
};
const WEATHER_NAMES = { W01: '晴光', W02: '微雨', W03: '流云', W04: '山风' };

const imagery = [
  ['I_WATER', 'WATER', '溪流、湖面、远山'],
  ['I_WOOD', 'WOOD', '竹影、花枝、柳色'],
  ['I_LIGHT', 'LIGHT', '斜照、月光、倒影'],
  ['I_SOUND', 'SOUND', '鸟鸣、琴声、人声'],
  ['I_TRAVEL', 'TRAVEL', '舟行、山径、送行'],
  ['I_HUMAN', 'HUMAN', '书信、邀约、旧友'],
].map(([id, cat, depicts]) => ({
  id, type: 'imagery', name: CATS[cat], copies: 4, category: cat, depicts,
}));

const actions = [
  {
    id: 'A01', name: '泛舟', effect_id: 'fanzhou', params: { trace: 'WATERSIDE' },
    text: '从所见取1张意象并补位，再从意象牌库顶摸1张；获得本日「临水」。',
    ruling: '与轻舟不同，第二张是盲摸而非公开选取；获得临水不代表又执行了一次基础采风。',
  },
  {
    id: 'A02', name: '登高', effect_id: 'denggao', params: { view: 3, take: 2, trace: 'SUMMIT' },
    text: '查看意象牌库顶3张，选2张加入手牌，其余按原顺序放牌库底；获得本日「登高」。不足3张时按重洗规则补足。',
    ruling: '这是完整一次耗时行动，查看选择不另耗时。获得两张牌可分别满足天气和古琴的条件，但各限次仍有效。',
  },
  {
    id: 'A03', name: '抚琴', effect_id: 'fuqin', params: { quiet: 1, trace: 'SOUNDTRACE' },
    text: '从所见取1张意象并补位，获得1静意及本日「闻声」。',
    ruling: '获得1静意是牌本身效果，不属于基础静观；不触发流云或风灯。',
  },
  {
    id: 'A04', name: '访友', effect_id: 'fangyou', params: { trace: 'COMPANY' },
    text: '从所见取1张意象并补位，获得本日「会友」；随后可支付今日邀约素材，免费执行一次基础应邀的完整效果。仍受每日应邀一次限制。',
    ruling: '先取得意象，后决定是否免费应邀；免费只免时辰，指定意象和每日限次都不免。整张访友只消耗1时辰。',
  },
  {
    id: 'A05', name: '夜游', effect_id: 'yeyou', params: { quiet: 1, trace: 'MOONLIGHT' },
    text: '从所见取1张意象并补位，获得1静意及本日「月色」。月色是观察踪迹，不改变天气，也不另开夜间回合。',
    ruling: '月色只是踪迹。晴光天气下也能进行夜游，表示本日曾有该观察时段，不制造天气矛盾的追加规则。',
  },
  {
    id: 'A06', name: '采撷', effect_id: 'caixie', params: { trace: 'BLOSSOM' },
    text: '从所见取1张意象并补位；随后可弃1张意象手牌，再从所见取1张并补位；获得本日「花木」。弃换部分可放弃。',
    ruling: '可弃刚取得的牌，也可弃旧牌；获得数量净值通常仍为+1。花木踪迹即使放弃弃换也照常获得。',
  },
].map((c) => ({ type: 'action', copies: 2, cost_ap: 1, timing: 'idle', ...c }));

const tips = [
  {
    id: 'T01', name: '灵光一现', effect_id: 'linguang', params: { quiet: 1 },
    text: '获得1静意。静意已满时不可使用。',
    ruling: '当前静意满值时按钮不可用；不允许为了弃技巧牌而打出无效灵光。日末可以正常弃它。',
  },
  {
    id: 'T02', name: '移步换景', effect_id: 'yibu', params: { min: 1, max: 3 },
    text: '选择所见中1至3张牌，按槽位从左到右放入意象牌库底，再按槽位从左到右补满。新牌可能仍是同类。',
    ruling: '只能换所见，不能换邀约、器物或目标。先全部置底、再补位，避免一张张刷新时提前把同次新牌再刷新。',
  },
  {
    id: 'T03', name: '借景成章', effect_id: 'jiejing', timing: 'poem_response', params: {},
    text: '仅在成景宣告后、支付前使用：把将支付的一张实体意象视为一种所需类别。本次成景不可同时使用观照；不减少实体牌数量。',
    ruling: '消耗本日唯一锦囊名额。不能再同时花1静意转换第二张；画卷回收后恢复原生类别。',
  },
  {
    id: 'T04', name: '故人馈赠', effect_id: 'kuizeng', params: {},
    text: '从所见取1张意象并补位，不增加会友踪迹或交游分。',
    ruling: '这是素材补给，不是一次应邀。可在时辰0但尚未结束今日时使用，把牌保留到次日。',
  },
  {
    id: 'T05', name: '留住片刻', effect_id: 'liuzhu', params: {},
    text: '第1至7天的行动空档，选择本日已有的一种踪迹记录；次日晨起重置踪迹后恢复这一种。不能保留应邀次数、天气、分数或器物触发次数。',
    ruling: '目标踪迹必须已经存在，不能提前保留未来将出现的踪迹。第8日没有次日，因此不可使用。',
  },
  {
    id: 'T06', name: '随遇而安', effect_id: 'suiyu', params: {},
    text: '把今日有效天气改为晴光、微雨、流云、山风中的另一种，持续到日末。不改变天气牌顺序，不重置每日天气收益已用标记，不追溯已完成诗景。',
    ruling: '只能选与当前有效天气不同的天气；不需要库中还有该天气牌。它改今日状态，不移动或复制实体天气牌。',
  },
].map((c) => ({ type: 'tip', copies: 2, cost_ap: 0, timing: 'idle', ...c }));

const equipment = [
  {
    id: 'E01', name: '古琴', slot: 'study', effect_id: 'guqin', params: { quiet: 1, trace: null },
    text: '每日第一次在装备后实际获得声音意象时，获得1静意。即使静意已满也消耗本日触发机会。初始发牌不触发。',
  },
  {
    id: 'E02', name: '画卷', slot: 'study', effect_id: 'huajuan', params: { max_sketch: 1, require_verified: false },
    text: '每天完成一个二材诗景后，可把本次支付的一张实体意象留为画稿（最多1张），不进入弃牌堆；次日晨起归手。替换画卷时，附属画稿弃置。三材诗景不触发。',
  },
  {
    id: 'E03', name: '书匣', slot: 'study', effect_id: 'shuxia', params: { hand_limit: 7, morning_swap: false },
    text: '意象日末手牌上限由5增加至7。技巧上限仍为3；没有抽牌效果。',
  },
  {
    id: 'E04', name: '轻舟', slot: 'travel', effect_id: 'qingzhou', params: { take: 2, discard: 1, trace: 'WATERSIDE' },
    text: '每日第一次选择公开取牌的基础采风时，可改为依次从所见取2张（每次补位），然后弃1张意象手牌，并获得本日「临水」。不能替代盲摸，不强化泛舟等行动牌。',
  },
  {
    id: 'E05', name: '竹杖', slot: 'travel', effect_id: 'zhuzhang', params: { traces: ['SUMMIT'], refresh: 1 },
    text: '每日第一次基础采风结束后，可获得本日「登高」，并可将所见1张置底后补位；可只获得踪迹不刷新。即使放弃本次触发也不延后至下一次。',
  },
  {
    id: 'E06', name: '风灯', slot: 'travel', effect_id: 'fengdeng', params: { trace: 'MOONLIGHT', quiet_if_weather: ['W02', 'W03'], quiet: 1 },
    text: '每日第一次基础静观结束后，获得本日「月色」；若此刻有效天气为微雨或流云，再获得1静意。抚琴、夜游、灵光一现不算基础静观。',
  },
].map((c) => ({ type: 'equipment', copies: 1, ...c }));

const anyOf = (...a) => ({ op: 'any', args: a });
const allOf = (...a) => ({ op: 'all', args: a });
const w = (...ids) => ({ op: 'weather_in', args: ids });
const t = (tr) => ({ op: 'trace', args: [tr] });
const q = (n) => ({ op: 'quiet_at_least', args: [n] });
const notW = (...ids) => ({ op: 'weather_in', args: ['W01', 'W02', 'W03', 'W04'].filter((x) => !ids.includes(x)) });

const poems = [
  ['P01', '鹿柴', ['WOOD', 'SOUND'], anyOf(w('W01'), t('SOUNDTRACE')), '晴光天气，或本日有闻声踪迹', '“不见人”与“但闻人语响”的感知差异，转译为声与光的观察。'],
  ['P02', '竹里馆', ['SOUND', 'LIGHT'], anyOf(t('SOUNDTRACE'), t('MOONLIGHT')), '本日有闻声或月色踪迹', '独处、琴声与月光共同构成诗境。'],
  ['P03', '相思', ['HUMAN', 'WOOD'], t('COMPANY'), '本日有会友踪迹', '植物意象与对他人的惦念相联系；不预设唯一情感对象。'],
  ['P04', '辛夷坞', ['WOOD', 'LIGHT'], anyOf(w('W02'), t('BLOSSOM')), '微雨天气，或本日有花木踪迹', '花开花落的观察被转译成顺应条件，而非采集真实花朵。'],
  ['P05', '白石滩', ['WATER', 'LIGHT'], anyOf(t('WATERSIDE'), t('MOONLIGHT')), '本日有临水或月色踪迹', '水、石与月色之间的观看关系。'],
  ['P06', '柳浪', ['WATER', 'WOOD'], anyOf(w('W04'), t('WATERSIDE')), '山风天气，或本日有临水踪迹', '柳影与水面的相互映照。'],
  ['P07', '山居秋暝', ['WATER', 'LIGHT', 'HUMAN'], allOf(w('W02', 'W03'), anyOf(t('WATERSIDE'), t('COMPANY'))), '天气为微雨或流云，且本日有临水或会友踪迹', '自然景物中保留人的活动，不把山居解释为彻底脱离人群。'],
  ['P08', '终南别业', ['WATER', 'TRAVEL', 'WOOD'], allOf(anyOf(t('WATERSIDE'), t('SUMMIT')), q(1)), '本日有临水或登高踪迹，且本次支付完成后仍至少有1静意', '行路与停留相互转化；静意应有实际保留成本。'],
  ['P09', '送元二使安西', ['TRAVEL', 'HUMAN', 'LIGHT'], t('COMPANY'), '本日有会友踪迹', '赠答、送别与前路之间的联系。'],
  ['P10', '鸟鸣涧', ['WOOD', 'SOUND', 'LIGHT'], allOf(notW('W04'), anyOf(t('SOUNDTRACE'), t('MOONLIGHT'))), '天气不是山风，且本日有闻声或月色踪迹', '微小声响与环境感知；该诗不标为辋川二十景之一。'],
  ['P11', '汉江临泛', ['WATER', 'TRAVEL', 'LIGHT'], allOf(w('W01', 'W03'), t('WATERSIDE')), '天气为晴光或流云，且本日有临水踪迹', '水天空间与游历观看；不是辋川地理实景复原。'],
  ['P12', '渭川田家', ['WOOD', 'HUMAN', 'SOUND'], allOf(w('W01', 'W04'), t('COMPANY')), '天气为晴光或山风，且本日有会友踪迹', '把田园中的人的生活保留下来。'],
].map(([id, name, recipe, verify, verify_text, design_note]) => ({
  id, type: 'poem', name: `《${name}》`, copies: 1,
  size: recipe.length, recipe, base: recipe.length === 2 ? 3 : 5,
  verify, verify_text, verify_bonus: 2,
  reward: recipe.length === 2 ? { quiet: 1 } : {},
  sketch_eligible: recipe.length === 2,
  design_note,
}));

const invitations = [
  ['N01', '故友来访', 'HUMAN'], ['N02', '远方来书', 'HUMAN'], ['N03', '山中访旧', 'TRAVEL'], ['N04', '临行相送', 'TRAVEL'],
  ['N05', '相约看花', 'WOOD'], ['N06', '共赏晚照', 'LIGHT'], ['N07', '邀听新曲', 'SOUND'], ['N08', '溪边同游', 'WATER'],
].map(([id, name, pay]) => ({ id, type: 'invitation', name, copies: 1, pay, reward: { take: 2, trace: 'COMPANY', response_count: 1 } }));

const weather = [
  { id: 'W01', name: '晴光', effect_id: 'gain_bonus', params: { category: 'LIGHT', quiet: 1 }, text: '每日第一次实际获得光影意象后，获得1静意；满值也消耗天气收益机会。' },
  { id: 'W02', name: '微雨', effect_id: 'gain_bonus', params: { category: 'WATER', quiet: 1 }, text: '每日第一次实际获得山水意象后，获得1静意；满值也消耗天气收益机会。' },
  { id: 'W03', name: '流云', effect_id: 'after_jingguan_swap', params: {}, text: '每日第一次基础静观结束后，可弃1张意象手牌，从所见取1张并补位；不执行也消耗天气收益机会。' },
  { id: 'W04', name: '山风', effect_id: 'after_caifeng_refresh', params: {}, text: '每日第一次基础采风结束后，可将所见1张置底并补位；不执行也消耗天气收益机会。' },
].map((c) => ({ type: 'weather', copies: 2, ...c }));

const role = [{
  id: 'R01', type: 'role', name: '王维', copies: 1,
  abilities: [{
    id: 'guanzhao', name: '观照', quiet_cost: 1,
    text: '仅在成景支付方案中使用。选择一张将支付的意象，再选择其临时对应的配方类别，消耗1静意；其他支付牌必须原生匹配。每次成景最多转换1张，不可同时使用借景成章，不可用于应邀或置办。',
  }],
}];

const cardsV10 = {
  schema_version: 1,
  ruleset_id: 'wangchuan-1.0',
  categories: CATS, traces: TRACES, weather_names: WEATHER_NAMES,
  condition_ops: ['any', 'all', 'weather_in', 'trace', 'quiet_at_least'],
  cards: [...imagery, ...actions, ...tips, ...equipment, ...poems, ...invitations, ...weather, ...role],
};

const rulesV10 = {
  schema_version: 1,
  ruleset_id: 'wangchuan-1.0',
  days: 8,
  ap_per_day: 2,
  quiet: { start: 0, max: 2 },
  hand_limit: { imagery: 5, technique: 3 },
  seen_slots: 3,
  opening: { imagery: 4, technique: 2, mulligan_max: 2, equip_display: 3, equip_row: 3, poems_small: 3, poems_large: 3 },
  morning_technique_draw: 1,
  daily_limits: { poem: 1, invite: 1, tip: 1, weather_bonus: 1 },
  jiejing_uses_tip_limit: true,
  basic_actions: {
    caifeng: { ap: 1 }, jingguan: { ap: 1, quiet: 1 }, yingyao: { ap: 1, take: 2 },
    chengjing: { ap: 1 }, zhiban: { ap: 1, pay_any_imagery: 1 }, yandu: { ap: 1, view: 2, take: 1 },
  },
  abilities: { guanzhao: { quiet_cost: 1 }, kongming: null },
  scoring: { verify_bonus: 2, company_cap: 3 },
  modes: { standard: { score: 22, poems: 4 }, challenge: { score: 26, poems: 5 }, serene: null },
  max_score: 39,
  rng: { algorithm: 'xorshift32', zero_seed_fix: 1831565813, seed_derivation: "sha256(utf8('ruleset_id|seed_text|stream'))[0:4] little-endian", streams: ['imagery', 'technique', 'weather', 'invitation', 'poem', 'equipment'] },
};

// ───────────────────────── v1.1 补丁 ─────────────────────────
const cardsV11 = clone(cardsV10);
cardsV11.ruleset_id = 'wangchuan-1.1';
const rulesV11 = clone(rulesV10);
rulesV11.ruleset_id = 'wangchuan-1.1';
const byId = (id) => cardsV11.cards.find((c) => c.id === id);
const changes = [];
const change = (id, target, summary, fn) => { fn(); changes.push({ change_id: id, target, summary }); };

change('C01', 'rules.quiet.max', '静意上限 2→3，减少溢出，给观照与空明留出储备空间', () => { rulesV11.quiet.max = 3; });
change('C02', 'R01 王维', '新增第二能力【空明】：0时辰，消耗2静意，获得本日一种踪迹（不含会友），每日一次，不是锦囊', () => {
  rulesV11.abilities.kongming = { quiet_cost: 2, per_day: 1, traces: ['WATERSIDE', 'SUMMIT', 'SOUNDTRACE', 'MOONLIGHT', 'BLOSSOM'] };
  byId('R01').abilities.push({
    id: 'kongming', name: '空明', quiet_cost: 2,
    text: '行动空档，不耗时辰：消耗2静意，获得本日一种踪迹（临水、登高、闻声、月色、花木之一；不能获得会友）。每日一次。不是锦囊，不占锦囊名额。',
  });
});
change('C03', 'E01 古琴', '触发时额外获得本日「闻声」', () => {
  const c = byId('E01'); c.params.trace = 'SOUNDTRACE';
  c.text = '每日第一次在装备后实际获得声音意象时，获得1静意及本日「闻声」。即使静意已满也消耗本日触发机会（闻声照常获得）。初始发牌不触发。';
});
change('C04', 'E03 书匣', '增加晨起换牌：每日一次弃1意象、从所见取1', () => {
  const c = byId('E03'); c.params.morning_swap = true;
  c.text = '意象日末手牌上限由5增加至7。晨起画稿归手之后、摸技巧之前：可弃1张意象手牌，再从所见取1张并补位（每日一次，可放弃）。技巧上限仍为3。';
});
change('C05', 'E05 竹杖', '踪迹改为「登高」或「花木」二选一', () => {
  const c = byId('E05'); c.params.traces = ['SUMMIT', 'BLOSSOM'];
  c.text = '每日第一次基础采风结束后，可获得本日「登高」或「花木」之一，并可将所见1张置底后补位；可只获得踪迹不刷新。即使放弃本次触发也不延后至下一次。';
});
change('C06', 'T03 借景成章 / rules.jiejing_uses_tip_limit', '借景成章不再占用每日锦囊名额', () => {
  rulesV11.jiejing_uses_tip_limit = false;
  const c = byId('T03');
  c.ruling = '不占每日锦囊名额（v1.1）。每次成景仍只能使用观照或借景之一，最多转换一张；画卷回收后恢复原生类别。';
});
change('C07', 'rules.basic_actions.yandu', '研读改为：不耗时辰，弃1张技巧牌获得1静意，每日一次（原：1时辰看2取1技巧）', () => {
  rulesV11.basic_actions.yandu = {
    mode: 'pitch', ap: 0, discard_technique: 1, quiet: 1, per_day: 1,
    text: '行动空档，不耗时辰：弃1张技巧手牌，获得1静意。每日一次。静意已满时不可使用。不是锦囊，不占锦囊名额。',
  };
});
change('C08', 'P11 汉江临泛', '印证踪迹改为「临水或登高」', () => {
  const c = byId('P11');
  c.verify = allOf(w('W01', 'W03'), anyOf(t('WATERSIDE'), t('SUMMIT')));
  c.verify_text = '天气为晴光或流云，且本日有临水或登高踪迹';
});
change('C09', 'P12 渭川田家', '印证踪迹改为「会友或花木」', () => {
  const c = byId('P12');
  c.verify = allOf(w('W01', 'W04'), anyOf(t('COMPANY'), t('BLOSSOM')));
  c.verify_text = '天气为晴光或山风，且本日有会友或花木踪迹';
});
change('C10', 'T02 移步换景', '补全所见不足3张时的裁定', () => {
  const c = byId('T02');
  c.ruling += ' 所见不足3张时，只能从现有牌中选择1张至全部；补位不足时按牌库耗尽规则处理。';
});
change('C11', 'rules.info', '明确手牌顺序没有规则意义', () => {
  rulesV11.notes = ['手牌顺序没有规则意义，界面可自由排序；只有“按原手牌从左至右置底”的开局换牌使用当时显示顺序。'];
});
change('C12', 'E02 画卷', '只有印证成功的二材景才能留画稿（得意之作才入画）', () => {
  const c = byId('E02'); c.params.require_verified = true;
  c.text = '每天完成一个二材诗景且印证成功后，可把本次支付的一张实体意象留为画稿（最多1张），不进入弃牌堆；次日晨起归手。替换画卷时，附属画稿弃置。三材诗景或未印证的诗景不触发。';
});
change('C13', 'rules.modes', '通关门槛：标准 22分+4景 → 30分+5景；挑战 26分+5景 → 34分+6景（暂定，待真人校准）', () => {
  rulesV11.modes.standard = { score: 30, poems: 5 };
  rulesV11.modes.challenge = { score: 34, poems: 6 };
});
cardsV11.changes_from = 'wangchuan-1.0';
cardsV11.changes = changes;

// ───────────────────────── 固定八日案例（第12章） ─────────────────────────
// 规格书未附带 playthrough_fixture.json；以下牌序由第12章逐日叙述反推，
// 满足所有可见事实（取牌、盲摸、登高查看、第8日重洗）且实体守恒。
const imgDeck = [
  'I_WATER', 'I_LIGHT', 'I_WOOD', 'I_WOOD', 'I_HUMAN', 'I_HUMAN', 'I_TRAVEL', 'I_LIGHT', 'I_WATER',
  'I_LIGHT', 'I_SOUND', 'I_TRAVEL', 'I_TRAVEL', 'I_SOUND', 'I_WATER', 'I_WOOD', 'I_SOUND',
];
const fixture = {
  fixture_id: 'FX-001 固定八日回归',
  ruleset_id: 'wangchuan-1.0',
  source: '规格书 v1.0 第12章；牌序为反推重建',
  mode: 'standard',
  reshuffle_seed: 'FX-001-reshuffle',
  poems: ['P01', 'P02', 'P03', 'P07', 'P08', 'P09'],
  opening_hand: ['I_WOOD', 'I_SOUND', 'I_HUMAN', 'I_TRAVEL'],
  opening_seen: ['I_LIGHT', 'I_WATER', 'I_HUMAN'],
  imagery_deck: imgDeck,
  opening_technique: ['A01', 'T04'],
  technique_deck: ['A03', 'T03', 'A05', 'T01', 'T05', 'A04', 'A02', 'T06', 'A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A06', 'T01', 'T02', 'T02', 'T03', 'T04', 'T05', 'T06'],
  equip_display: ['E02', 'E01', 'E06'],
  equip_pick: 'E02',
  equip_row: ['E04', 'E05', 'E03'],
  equip_deck: ['E01', 'E06'],
  weather: ['W01', 'W04', 'W03', 'W02', 'W01', 'W02', 'W03', 'W04'],
  invitations: ['N01', 'N05', 'N02', 'N03', 'N06', 'N04', 'N08', 'N07'],
  // 行动脚本：按类别指定，执行器把类别映射为具体实例
  script: [
    { day: 1, steps: [
      { do: 'tip', card: 'T04', take: 'LIGHT' },
      { do: 'action', card: 'A01', take: 'WATER' },
      { do: 'poem', poem: 'P08', pay: ['WATER', 'TRAVEL', 'WOOD'] },
    ] },
    { day: 2, steps: [
      { do: 'yingyao', pay: 'WOOD', take: ['WATER', 'HUMAN'] },
      { do: 'poem', poem: 'P07', pay: ['WATER', 'LIGHT', 'HUMAN'] },
    ] },
    { day: 3, steps: [
      { do: 'action', card: 'A05', take: 'LIGHT' },
      { do: 'poem', poem: 'P02', pay: ['SOUND', 'LIGHT'], sketch: 'SOUND' },
    ] },
    { day: 4, steps: [
      { do: 'zhiban', pay: 'HUMAN', equip: 'E04' },
      { do: 'caifeng', mode: 'public', boat: true, take: ['WOOD', 'HUMAN'], discard: 'HUMAN' },
    ] },
    { day: 5, steps: [
      { do: 'action', card: 'A03', take: 'HUMAN' },
      { do: 'poem', poem: 'P01', pay: ['WOOD', 'SOUND'], sketch: 'WOOD' },
      { do: 'tip', card: 'T05', trace: 'SOUNDTRACE' },
    ] },
    { day: 6, steps: [
      { do: 'action', card: 'A04', take: 'TRAVEL', invite: { pay: 'TRAVEL', take: ['LIGHT', 'WATER'] } },
      { do: 'poem', poem: 'P03', pay: ['HUMAN', 'WOOD'], sketch: 'WOOD' },
    ] },
    { day: 7, steps: [
      { do: 'action', card: 'A02', keep: ['TRAVEL', 'SOUND'] },
      { do: 'caifeng', mode: 'public', boat: true, take: ['LIGHT', 'SOUND'], discard: 'SOUND' },
    ], end_discard: ['WATER'] },
    { day: 8, steps: [
      { do: 'yingyao', pay: 'SOUND', take: ['WOOD', 'TRAVEL'] },
      { do: 'poem', poem: 'P09', pay: ['TRAVEL', 'LIGHT', 'WOOD'], convert: { card: 'WOOD', as: 'HUMAN', via: 'jiejing' } },
    ] },
  ],
  // 第12章逐日日末公开状态
  expected_daily: [
    { day: 1, poem_score: 7, responses: 0, total: 7, quiet: 1, hand: ['SOUND', 'HUMAN', 'LIGHT', 'WOOD'], sketch: null },
    { day: 2, poem_score: 12, responses: 1, total: 13, quiet: 1, hand: ['SOUND', 'HUMAN'], sketch: null },
    { day: 3, poem_score: 17, responses: 1, total: 18, quiet: 2, hand: ['HUMAN'], sketch: 'SOUND' },
    { day: 4, poem_score: 17, responses: 1, total: 18, quiet: 2, hand: ['SOUND', 'WOOD'], sketch: null },
    { day: 5, poem_score: 22, responses: 1, total: 23, quiet: 2, hand: ['HUMAN'], sketch: 'WOOD' },
    { day: 6, poem_score: 27, responses: 2, total: 29, quiet: 2, hand: ['LIGHT', 'WATER'], sketch: 'WOOD' },
    { day: 7, poem_score: 27, responses: 2, total: 29, quiet: 2, hand: ['LIGHT', 'WOOD', 'TRAVEL', 'LIGHT', 'SOUND'], sketch: null },
    { day: 8, poem_score: 34, responses: 3, total: 37, quiet: 2, hand: ['LIGHT', 'WOOD', 'TRAVEL'], sketch: null },
  ],
  expected_final: { timed_actions: 16, poems: 6, poem_score: 34, company: 3, total: 37, quiet: 2, imagery_reshuffles: 1, technique_hand: ['T01', 'T06'] },
};

// ───────────────────────── 写出 ─────────────────────────
function write(rel, obj) {
  const p = join(ROOT, rel);
  mkdirSync(dirname(p), { recursive: true });
  const text = JSON.stringify(obj, null, 2) + '\n';
  writeFileSync(p, text);
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}
const hashes = {
  'data/v1.0/cards.json': write('data/v1.0/cards.json', cardsV10),
  'data/v1.0/rules.json': write('data/v1.0/rules.json', rulesV10),
  'data/v1.1/cards.json': write('data/v1.1/cards.json', cardsV11),
  'data/v1.1/rules.json': write('data/v1.1/rules.json', rulesV11),
  'data/fixtures/playthrough_v1.0.json': write('data/fixtures/playthrough_v1.0.json', fixture),
};
console.log('已生成：');
for (const [k, v] of Object.entries(hashes)) console.log(`  ${k}  sha256:${v}`);
console.log(`v1.1 改动 ${changes.length} 项`);
