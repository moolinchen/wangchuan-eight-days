// 界面控制（v0.5 定稿卡牌范式 + 本地存档）：
// 串接 30-work/game 正本引擎会话、本地自动存读档、就近锚定气泡与逐笔题诗演出。

const $ = (q) => document.querySelector(q);
const root = $('#screen');
for (const el of document.querySelectorAll('[data-img]')) el.src = IMG[el.dataset.img];
document.documentElement.style.setProperty('--silk', `url('${IMG.silk}')`);
const PREF_KEY = 'wangchuan-v04-prefs';
const randSeed = () => Math.random().toString(36).slice(2, 8);
const escText = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; } };
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify({assist: ui.assist, mode: ui.mode, iosTipDismissed: ui.iosTipDismissed})); } catch { /* 忽略 */ } };

const prefs = loadPrefs();
let game = null;          // Run（八日）或 TwoDayStory（两日演练）
let E = null;             // 与 game 同步的引擎
const solo = buildEngine(CARDS_JSON, RULES_JSON); // 主画面/图鉴静态引擎（只取文案与规则说明）

const ui = {
  screen: 'title',        // 'title' | 'play'
  mode: prefs.mode || DEFAULT_PREFS.mode,
  assist: prefs.assist ?? DEFAULT_PREFS.assist,
  iosTipDismissed: !!prefs.iosTipDismissed,
  canFullscreen: false,
  isFullscreen: false,
  showIosInstallTip: false,
  seed: randSeed(),
  selPoem: null,
  sel: [],
  sheet: null,
  cfg: null,
  tipCard: null,
  topTip: null,           // 上方轻 Tips {title, body}
  seenPop: null,          // 左下所见选中槽位 index
  deckPop: false,         // 左侧牌堆就近气泡
  cardPop: null,          // 底部手牌选中 {kind:'hand'|'tech', id}
  equipDetail: null,      // 右侧已装备详情气泡 'study'|'travel'|null
  toast: '',
  toastTitle: '',
  lastDay: 0,
  fixture: false,
  ratio: 'auto',
  guide: false,
  ended: false,
  texts: TEXTS_JSON,
};
let performing = false;
let activeRecord = null;
let timer = 0;

const writer = new PoemWriter($('#writing'), STROKES_JSON, () => {
  $('#pause').disabled = true;
  $('#skip').disabled = true;
  $('#inkSeal').classList.add('done');
});
const sound = new SceneSound();

// ───────── T046 动态山水渲染层（不支持 WebGL 时静默降级至原静帧空景） ─────────
const sceneCanvas = $('#sceneCanvas');
let sceneRenderer = null;
let loadedSceneId = null;
let loadingSceneId = null;
let sceneDebugOverride = null;
const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion:reduce)') : null;

try {
  if (sceneCanvas && typeof createSceneRenderer === 'function' && typeof SCENES_JSON === 'object') {
    sceneRenderer = createSceneRenderer(sceneCanvas);
    if (sceneRenderer) {
      sceneRenderer.setReducedMotion(!!(motionQuery && motionQuery.matches));
      sceneCanvas.addEventListener('webglcontextlost', (ev) => {
        ev.preventDefault();
        root.classList.remove('gl-ready');
        sceneRenderer.pause();
      });
      sceneCanvas.addEventListener('webglcontextrestored', () => {
        loadedSceneId = null;
        updateScene();
      });
    }
  }
} catch {
  sceneRenderer = null;
}

function ensureSceneLoaded(poemId) {
  if (!sceneRenderer || typeof SCENES_JSON !== 'object') return null;
  const targetId = resolveSceneId(poemId, SCENES_JSON);
  if (!targetId || !SCENES_JSON[targetId]) {
    root.classList.remove('gl-ready');
    return null;
  }
  const bundle = SCENES_JSON[targetId];
  if (loadedSceneId !== targetId && loadingSceneId !== targetId) {
    loadingSceneId = targetId;
    sceneRenderer.loadScene(targetId, bundle).then((ok) => {
      if (loadingSceneId === targetId) loadingSceneId = null;
      if (!ok) return;
      loadedSceneId = targetId;
      const rect = root.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) sceneRenderer.resize(rect.width, rect.height);
      root.classList.add('gl-ready');
      sceneRenderer.start();
    }).catch(() => {
      if (loadingSceneId === targetId) loadingSceneId = null;
      root.classList.remove('gl-ready');
    });
  }
  return bundle.config || null;
}

function toast(t, title = '') {
  ui.toast = t; ui.toastTitle = title; render();
  clearTimeout(timer);
  timer = setTimeout(() => { ui.toast = ''; ui.toastTitle = ''; render(); }, title ? 4800 : 3000);
}

function clearLocalPopups() {
  ui.selPoem = null;
  ui.topTip = null;
  ui.seenPop = null;
  ui.deckPop = false;
  ui.cardPop = null;
  ui.equipDetail = null;
}

function isIosDevice() {
  const ua = navigator.userAgent || '';
  return /iP(hone|od|ad)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function isStandaloneMode() {
  return !!(
    navigator.standalone === true ||
    (typeof matchMedia === 'function' &&
      (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches))
  );
}
function canUseFullscreen() {
  const el = document.documentElement;
  const req = el && (el.requestFullscreen || el.webkitRequestFullscreen);
  const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
  return !!req && enabled !== false;
}
function isFullscreenNow() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function syncPwaUiState() {
  ui.canFullscreen = canUseFullscreen();
  ui.isFullscreen = isFullscreenNow();
  ui.showIosInstallTip = isIosDevice() && !isStandaloneMode() && !ui.iosTipDismissed;
}
async function toggleFullscreen() {
  if (!canUseFullscreen()) return;
  try {
    if (isFullscreenNow()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) await exit.call(document);
      try { screen.orientation?.unlock?.(); } catch { /* 忽略 */ }
    } else {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) {
        try { await req.call(el, {navigationUI: 'hide'}); }
        catch { await req.call(el); }
      }
      try { await screen.orientation?.lock?.('landscape'); } catch { /* 忽略 */ }
    }
  } catch {
    toast('当前环境暂不支持切换全屏');
  }
  fit();
  render();
}
function measureTrackContentWidth(track) {
  const fans = [...track.querySelectorAll('.hand-fan')];
  if (!fans.length) return track.scrollWidth;
  const st = getComputedStyle(track);
  const gap = parseFloat(st.columnGap || st.gap) || 0;
  let total = gap * Math.max(0, fans.length - 1);
  for (const fan of fans) {
    const cards = [...fan.querySelectorAll('.gcard')];
    if (!cards.length) {
      total += fan.getBoundingClientRect().width;
      continue;
    }
    const firstRect = cards[0].getBoundingClientRect();
    const lastRect = cards[cards.length - 1].getBoundingClientRect();
    total += Math.max(0, lastRect.right - firstRect.left);
  }
  return total;
}
function adjustHandFit() {
  const track = $('#track');
  if (!track) return;
  track.style.removeProperty('--fan-fit-img');
  track.style.removeProperty('--fan-fit-spec');
  track.style.removeProperty('--hand-gap');
  const avail = track.clientWidth;
  if (!avail) return;
  let contentWidth = measureTrackContentWidth(track);
  if (contentWidth <= avail) return;
  const imgCards = track.querySelectorAll('.hand-fan.imagery .gcard').length;
  const specCards = track.querySelectorAll('.hand-fan.special .gcard').length;
  const gaps = Math.max(0, imgCards - 1) + Math.max(0, specCards - 1);
  if (gaps > 0) {
    const excess = contentWidth - avail + 4;
    const delta = Math.ceil(excess / gaps);
    const imgFan = track.querySelector('.hand-fan.imagery');
    const specFan = track.querySelector('.hand-fan.special');
    const baseImg = imgFan ? (parseFloat(getComputedStyle(imgFan).getPropertyValue('--fan-base-img')) || -8) : -8;
    const baseSpec = specFan ? (parseFloat(getComputedStyle(specFan).getPropertyValue('--fan-base-spec')) || -6) : -6;
    track.style.setProperty('--fan-fit-img', Math.max(-48, baseImg - delta) + 'px');
    track.style.setProperty('--fan-fit-spec', Math.max(-48, baseSpec - delta) + 'px');
  }
  contentWidth = measureTrackContentWidth(track);
  if (contentWidth > avail) {
    track.style.setProperty('--hand-gap', '4px');
  }
}

// ───────── 渲染 ─────────
function render() {
  syncPwaUiState();
  const live = ui.screen === 'play' && !!game && (!!game.state || !!game.ses.pending);
  root.classList.toggle('noplay', !live);

  if (!live) {
    const saved = loadSave();
    const info = saved ? saveSummary(saved, solo) : null;
    $('#titleScreen').innerHTML = renderTitleScreen(solo, ui, info);
    const shHtml = renderSheet(solo, game, ui);
    $('#sheet').innerHTML = shHtml;
    $('#sheet').classList.toggle('open', !!shHtml);
    $('#sheet').classList.add('tall');
  } else {
    $('#topHud').innerHTML = renderTop(E, game, ui);
    $('#poemRail').innerHTML = renderPoemRail(E, game, ui);
    $('#menuBtns').innerHTML = renderMenuBtns();
    $('#equipCol').innerHTML = renderEquips(E, game, ui);

    const edHtml = renderEquipDetail(E, game, ui);
    const edEl = $('#equipDetail');
    edEl.innerHTML = edHtml;
    edEl.classList.toggle('open', !!edHtml);
    edEl.classList.toggle('slot-travel', ui.equipDetail === 'travel');

    $('#deckPile').innerHTML = renderDeck(E, game);

    const seenEl = $('#seenFloat');
    seenEl.innerHTML = renderSeen(E, game, ui);
    const spec = game.ses.pending ? choiceModel(E, game.ses.pending.choice) : null;
    const pickingSeen = !!((spec && spec.target === 'seen') || (ui.cfg && ui.cfg.kind === 'yibu'));
    seenEl.classList.toggle('picking', pickingSeen);

    $('#track').innerHTML = renderTrack(E, game, ui);
    $('#actionCol').innerHTML = renderActions(E, game, ui);

    const ttHtml = renderTopTips(E, game, ui);
    const ttEl = $('#topTips');
    ttEl.innerHTML = ttHtml;
    ttEl.classList.toggle('open', !!ttHtml);

    const stHtml = renderSeenTips(E, game, ui);
    const stEl = $('#seenTips');
    stEl.innerHTML = stHtml;
    stEl.classList.toggle('open', !!stHtml);

    const cpHtml = renderCardPopover(E, game, ui);
    const cpEl = $('#cardPopover');
    cpEl.innerHTML = cpHtml;
    cpEl.classList.toggle('open', !!cpHtml);

    const shHtml = renderSheet(E, game, ui);
    const shEl = $('#sheet');
    shEl.innerHTML = shHtml;
    shEl.classList.toggle('open', !!shHtml);
    const tallSheet = ui.sheet && ['menu', 'poems', 'poemText', 'rules', 'log', 'end', 'brief', 'poemDone'].includes(ui.sheet.type);
    shEl.classList.toggle('tall', !!tallSheet);
  }

  root.classList.toggle('complete', performing);
  $('#returnPlay').hidden = !performing;
  root.classList.toggle('guides', ui.guide);
  root.classList.toggle('preview', ui.ratio !== 'auto');
  $('#toast').innerHTML = ui.toast ? (ui.toastTitle ? `<b>${escText(ui.toastTitle)}</b>${escText(ui.toast)}` : escText(ui.toast)) : '';
  $('#toast').classList.toggle('show', !!ui.toast);
  $('#previewLabel').textContent = ui.ratio === 'auto' ? '' : `${ui.ratio === '21' ? '21:9' : '16:9'} · 同一界面预览`;
  updateScene();

  const sb = $('#sound');
  if (sb) {
    sb.textContent = sound.on ? '声音：开' : '声音：关';
    sb.setAttribute('aria-pressed', String(sound.on));
  }
  if (live) adjustHandFit();
  window.__ready = true;
}

function updateScene(immediate = false) {
  const s = game && game.state;
  const live = ui.screen === 'play' && !!s;
  const theme = performing && activeRecord ? activeRecord.pid : ui.selPoem || (s && s.poems && s.poems[0]);
  root.classList.toggle('river', theme === 'P11');
  const baseEnv = performing && activeRecord
    ? {weather: activeRecord.env.weather, traces: activeRecord.env.traces || [], quiet: s ? s.quiet : 0, day: s ? s.day : 1}
    : live
      ? {weather: s.effWeather, traces: s.traces || [], quiet: s.quiet || 0, day: s.day || 1}
      : {weather: 'W01', traces: [], quiet: 0, day: 0, titleScreen: true};
  const env = sceneDebugOverride ? {...baseEnv, ...sceneDebugOverride, titleScreen: false} : baseEnv;
  root.classList.toggle('rainy', env.weather === 'W02');
  root.classList.toggle('heard', !!env.traces && env.traces.includes('SOUNDTRACE'));
  root.classList.toggle('watched', !!env.traces && env.traces.some((t) => t === 'WATERSIDE' || t === 'SUMMIT'));

  if (sceneRenderer) {
    const cfg = ensureSceneLoaded(theme);
    const params = mapRuleStateToSceneParams(env, cfg);
    sceneRenderer.setTargetParams(params, !!(immediate || (sceneDebugOverride && sceneDebugOverride.immediate)));
    if (sceneDebugOverride && sceneDebugOverride.viewMode !== undefined) {
      sceneRenderer.setViewMode(sceneDebugOverride.viewMode);
    } else {
      sceneRenderer.setViewMode(0);
    }
  }
}

// ───────── 提交与自动存读档 ─────────
function persistCurrentRun() {
  if (ui.fixture || !game || !game.ses) return;
  if (game.state && game.state.phase === 'RUN_END') clearSave();
  else saveRun(game);
}

function afterChange() {
  if (game && game.state) {
    if (!game.ses.pending) {
      if (game.state.phase === 'RUN_END' && !ui.ended) {
        ui.ended = true;
        ui.sheet = {type: 'end'};
      }
    } else {
      ui.ended = false;
    }
    if (game.state.day !== ui.lastDay) {
      ui.lastDay = game.state.day;
      clearLocalPopups();
      ui.cfg = null;
      ui.sel = [];
      if (ui.assist && game.state.phase === 'ACTION_IDLE') ui.sheet = {type: 'brief'};
    }
  }
  persistCurrentRun();
  render();
}

function settle(op) {
  if (!op || op.kind !== 'perform' || op.action.type !== 'chengjing') return;
  showPerformance(op.action.poem);
}

function commit(op) {
  ui.sel = [];
  let done = false;
  try {
    done = game.op(op);
  } catch (e) {
    const m = explainError(e.message);
    toast(m.recognized ? m.body : `未执行：${e.message}`, m.recognized ? m.title : '');
    afterChange();
    return;
  }
  if (done) {
    ui.sheet = null;
    ui.cfg = null;
    clearLocalPopups();
    settle(op);
  }
  afterChange();
}

function answerChoices(v) {
  const p = game.ses.pending;
  ui.sel = [];
  let done = false;
  try {
    done = game.answer(v);
  } catch (e) {
    const m = explainError(e.message);
    toast(m.recognized ? m.body : `选择无效：${e.message}`, m.recognized ? m.title : '');
    afterChange();
    return;
  }
  if (done && p) {
    ui.cfg = null;
    clearLocalPopups();
    settle(p.op);
  }
  afterChange();
}

function cancelPending() {
  const p = game && game.ses.pending;
  if (!p) return;
  const spec = choiceModel(E, p.choice);
  if (spec.cancelable === false) { toast('开局选择必须完成'); return; }
  game.cancel();
  ui.sel = [];
  afterChange();
}

function doAction(a) { if (a) commit({kind: 'perform', action: a}); }

// ───────── 开局、继续前卷与演练 ─────────
function startNewRun(mode) {
  if (mode) ui.mode = mode;
  game = new Run(CARDS_JSON, RULES_JSON);
  E = game.E;
  ui.screen = 'play';
  ui.fixture = false;
  ui.sel = [];
  ui.cfg = null;
  ui.sheet = null;
  clearLocalPopups();
  ui.lastDay = 0;
  ui.ended = false;
  performing = false;
  ui.seed = ui.seed || randSeed();
  game.start(ui.seed, ui.mode);
  savePrefs();
  afterChange();
}

function resumeSavedRun() {
  const saved = loadSave();
  if (!saved) { toast('暂无可继续的本地存档'); return; }
  try {
    const loaded = new Run(CARDS_JSON, RULES_JSON).load(saved);
    game = loaded;
    E = game.E;
    ui.screen = 'play';
    ui.fixture = false;
    ui.mode = saved.mode || ui.mode;
    ui.seed = saved.seed || ui.seed;
    ui.sel = [];
    ui.cfg = null;
    ui.sheet = null;
    clearLocalPopups();
    ui.lastDay = game.state ? game.state.day : 0;
    ui.ended = !!(game.state && game.state.phase === 'RUN_END');
    performing = false;
    render();
  } catch {
    clearSave();
    toast('本地存档已损坏，已清理，请开始新局');
    render();
  }
}

function startFixture() {
  game = new TwoDayStory(CARDS_JSON, RULES_JSON, FIXTURE_JSON);
  E = game.E;
  ui.screen = 'play';
  ui.fixture = true;
  ui.sel = [];
  ui.cfg = null;
  ui.sheet = null;
  clearLocalPopups();
  ui.lastDay = 0;
  ui.ended = false;
  performing = false;
  game.reset('W01');
  afterChange();
}

// ───────── 成景演出（P02/P11 逐笔题诗；其余十首弹出成景落卷原诗贺卡） ─────────
function showPerformance(pid) {
  const c = game.state.completed[pid];
  if (!c) return;
  activeRecord = {pid, ...structuredClone(c), total: E.score(game.state).total};
  if (!POEMS_JSON[pid]) {
    ui.sheet = {type: 'poemDone', pid, record: structuredClone(c)};
    return;
  }
  performing = true;
  $('#result').textContent = `${E.defs[pid].name} · ${c.points} 分 · ${c.verified ? '印证达成' : '基础成景'} · 累计 ${activeRecord.total} 分`;
  write();
}

function write() {
  clearTimeout(timer);
  $('#toast').classList.remove('show');
  $('#inkSeal').classList.remove('done');
  $('#poemLabel').textContent = POEMS_JSON[activeRecord.pid].title;
  $('.poetry').classList.toggle('long', POEMS_JSON[activeRecord.pid].lines.length > 4);
  $('.poetry').setAttribute('aria-label', POEMS_JSON[activeRecord.pid].title + '：' + POEMS_JSON[activeRecord.pid].lines.join('，'));
  writer.start(POEMS_JSON[activeRecord.pid].lines);
  $('#pause').disabled = false;
  $('#skip').disabled = false;
  $('#pause').textContent = '暂停';
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) writer.finish();
  else sound.phrase(0, activeRecord.pid);
}

function pausePerformance() {
  if (performing && !writer.paused && writer.elapsed < writer.duration) {
    writer.toggle();
    $('#pause').textContent = '继续';
    sound.pause();
  }
}

function returnPlay() {
  writer.stop();
  sound.stop();
  sound.resume();
  performing = false;
  activeRecord = null;
  ui.selPoem = null;
  render();
}

// ───────── 事件分发 ─────────
const handlers = {
  start(v) { startNewRun(v); },
  resumeSave() { resumeSavedRun(); },
  fixtureRun() { startFixture(); },
  goTitle() {
    persistCurrentRun();
    ui.sheet = null;
    clearLocalPopups();
    ui.screen = 'title';
    render();
  },
  reseed() { ui.seed = randSeed(); render(); },
  mode(v) { ui.mode = v; savePrefs(); render(); },
  assist() { ui.assist = !ui.assist; savePrefs(); render(); },
  sheet(v) {
    clearLocalPopups();
    ui.sheet = {type: v};
    render();
  },
  closeSheet() { ui.sheet = null; render(); },
  closePop() { clearLocalPopups(); render(); },
  tipMsg(text) {
    clearLocalPopups();
    ui.topTip = {title: '', body: text};
    render();
  },
  poem(v) {
    const same = ui.selPoem === v;
    clearLocalPopups();
    ui.cfg = null;
    ui.sel = [];
    ui.sheet = null;
    if (!same) ui.selPoem = v;
    render();
  },
  closePoem() { ui.selPoem = null; render(); },
  equipDetail(slot) {
    const same = ui.equipDetail === slot;
    clearLocalPopups();
    ui.sheet = null;
    if (!same) ui.equipDetail = slot;
    render();
  },
  openShop() {
    clearLocalPopups();
    ui.sheet = {type: 'equips'};
    render();
  },
  deckPop() {
    const same = ui.deckPop;
    clearLocalPopups();
    ui.sheet = null;
    ui.deckPop = !same;
    render();
  },
  seenPop(idx) {
    const i = Number(idx);
    const same = ui.seenPop === i;
    clearLocalPopups();
    ui.sheet = null;
    if (!same) ui.seenPop = i;
    render();
  },
  yibuSlot(idx) {
    toggleSel(Number(idx));
  },
  seen(v) {
    const p = game.ses.pending;
    if (!p) return;
    const spec = choiceModel(E, p.choice);
    if (spec.target !== 'seen') return;
    if (spec.multi) toggleSel(v);
    else answerChoices(v);
  },
  hand(v) {
    const p = game.ses.pending;
    if (p) {
      const spec = choiceModel(E, p.choice);
      if (spec.target !== 'hand') return;
      if (spec.multi) { toggleSel(v); return; }
      answerChoices(v);
      return;
    }
    if (ui.cfg && ui.cfg.kind === 'zhiban') {
      const row = ui.cfg.row;
      ui.cfg = null;
      doAction({type: 'zhiban', row, pay: v});
    }
  },
  tech(v) {
    const p = game.ses.pending;
    if (!p) { handlers.techInfo(v); return; }
    const spec = choiceModel(E, p.choice);
    if (spec.target !== 'tech') { handlers.techInfo(v); return; }
    if (spec.multi) toggleSel(v);
    else answerChoices(v);
  },
  cardInfo(id) {
    const same = ui.cardPop && ui.cardPop.kind === 'hand' && ui.cardPop.id === id;
    clearLocalPopups();
    ui.sheet = null;
    if (!same) ui.cardPop = {kind: 'hand', id};
    render();
  },
  techInfo(id) {
    const same = ui.cardPop && ui.cardPop.kind === 'tech' && ui.cardPop.id === id;
    clearLocalPopups();
    ui.sheet = null;
    if (!same) ui.cardPop = {kind: 'tech', id};
    render();
  },
  why(text) {
    clearLocalPopups();
    if (text) ui.topTip = {title: '此刻不可', body: text};
    render();
  },
  traceInfo(t) { clearLocalPopups(); ui.sheet = {type: 'traceInfo', trace: t}; render(); },
  poemText(pid) { clearLocalPopups(); ui.sheet = {type: 'poemText', pid}; render(); },
  invite() { clearLocalPopups(); ui.sheet = {type: 'invite'}; render(); },
  do(v) { clearLocalPopups(); doAction(v); },
  caifengMode() { clearLocalPopups(); ui.sheet = {type: 'caifengMode'}; render(); },
  zhiban(row) { clearLocalPopups(); ui.sheet = null; ui.cfg = {kind: 'zhiban', row: Number(row)}; render(); },
  kongming(trace) { ui.sheet = null; doAction({type: 'kongming', trace}); },
  liuzhu(trace) { ui.sheet = null; doAction({type: 'play', card: ui.tipCard, trace}); },
  suiyu(w) { ui.sheet = null; doAction({type: 'play', card: ui.tipCard, weather: w}); },
  playTech(id) {
    const d = E.defOf(id);
    clearLocalPopups();
    ui.sheet = null;
    if (d.effect_id === 'yibu') { ui.cfg = {kind: 'yibu', card: id}; ui.sel = []; render(); return; }
    if (d.effect_id === 'liuzhu') { ui.tipCard = id; ui.sheet = {type: 'trace2'}; render(); return; }
    if (d.effect_id === 'suiyu') { ui.tipCard = id; ui.sheet = {type: 'weather2'}; render(); return; }
    doAction({type: 'play', card: id});
  },
  yandu(id) { clearLocalPopups(); ui.sheet = null; doAction({type: 'yandu', card: id}); },
  poemPay(i) {
    const s = game.state;
    const m = poemModel(E, ui.selPoem, s);
    const plan = m.plans[Number(i)];
    if (!plan) return;
    ui.selPoem = null;
    doAction(plan.action);
  },
  opt(v) {
    const p = game.ses.pending;
    if (!p) return;
    const spec = choiceModel(E, p.choice);
    if (!spec.multi) { answerChoices(v); return; }
    toggleSel(v);
  },
  confirm() {
    const p = game.ses.pending;
    if (!p) return;
    const spec = choiceModel(E, p.choice);
    const n = ui.sel.length;
    if (spec.multi && (n < spec.multi.min || n > spec.multi.max)) return;
    answerChoices(spec.target === 'seen' ? [...ui.sel].sort((a, b) => a - b) : [...ui.sel]);
  },
  skip() { answerChoices(null); },
  cancelChoice() { cancelPending(); },
  confirmCfg() {
    const n = ui.sel.length;
    if (n < 1 || n > 3) return;
    const card = ui.cfg.card;
    const slots = [...ui.sel].sort((a, b) => a - b);
    ui.cfg = null;
    ui.sel = [];
    doAction({type: 'play', card, slots});
  },
  cancelCfg() { ui.cfg = null; ui.sel = []; render(); },
  endDay() {
    if (!game || !game.state || game.state.phase !== 'ACTION_IDLE') return;
    clearLocalPopups();
    if (game.state.day >= E.rules.days) { commit({kind: 'endDay'}); return; }
    if (game.state.ap > 0) { ui.sheet = {type: 'confirmEnd'}; render(); return; }
    commit({kind: 'endDay'});
  },
  acceptEnd() { ui.sheet = null; commit({kind: 'endDay'}); },
  guide() { ui.guide = !ui.guide; ui.sheet = null; render(); },
  ratio(v) { ui.ratio = v; ui.sheet = null; fit(); render(); },
  fullscreen() { toggleFullscreen(); },
  dismissIosTip() { ui.iosTipDismissed = true; savePrefs(); render(); },
};

function toggleSel(v) {
  const i = ui.sel.indexOf(v);
  if (i >= 0) ui.sel.splice(i, 1);
  else ui.sel.push(v);
  render();
}

const tryDecode = (v) => { try { return JSON.parse(v); } catch { return v; } };

root.addEventListener('click', (e) => {
  if (e.target.id === 'sound' || e.target.closest('#sound')) {
    (async () => {
      try {
        if (sound.on) sound.mute();
        else {
          await sound.enable();
          if (performing && writer.elapsed < writer.duration) {
            if (writer.paused) await sound.pause();
            else sound.phrase(writer.elapsed, activeRecord.pid);
          } else sound.pluck(146.83);
        }
      } catch {
        sound.mute();
        toast('声音未启用，请再点一次');
      }
      render();
    })();
    return;
  }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = handlers[el.dataset.act];
  if (fn) fn(el.dataset.v !== undefined ? tryDecode(el.dataset.v) : undefined);
});

// ───────── 演出控制 ─────────
$('#pause').onclick = () => {
  const paused = writer.toggle();
  $('#pause').textContent = paused ? '继续' : '暂停';
  if (paused) sound.pause();
  else {
    sound.resume();
    if (sound.on && !sound.sources.length && activeRecord) sound.phrase(writer.elapsed, activeRecord.pid);
  }
};
$('#skip').onclick = () => { writer.finish(); sound.stop(); };
$('#replay').onclick = () => { if (activeRecord) { sound.resume(); write(); } };
$('#returnPlay').onclick = returnPlay;
$('#archive').onclick = () => { ui.sheet = {type: 'end'}; render(); };

// ───────── 尺寸与快捷键 ─────────
function fit() {
  const w = document.documentElement.clientWidth || innerWidth;
  const h = document.documentElement.clientHeight || innerHeight;
  let sw = w, sh = h;
  if (ui.ratio !== 'auto') {
    const r = ui.ratio === '21' ? 21 / 9 : 16 / 9;
    sw = Math.min(w, h * r);
    sh = sw / r;
  }
  root.style.width = sw + 'px';
  root.style.height = sh + 'px';
  root.dataset.density = sw / sh < 1.85 ? 'compact' : sw / sh >= 2.1 ? 'wide' : 'normal';
  if (sceneRenderer) sceneRenderer.resize(sw, sh);
  if (ui.screen === 'play' && game) adjustHandFit();
  if (w < h) pausePerformance();
}
addEventListener('resize', fit);
addEventListener('orientationchange', () => setTimeout(fit, 80));
window.visualViewport?.addEventListener('resize', fit);
document.addEventListener('fullscreenchange', () => { fit(); render(); });
document.addEventListener('webkitfullscreenchange', () => { fit(); render(); });
if ('serviceWorker' in navigator && /^https?:$/i.test(location.protocol)) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', {scope: './', updateViaCache: 'none'})
      .then((reg) => { reg.update?.().catch(() => {}); })
      .catch(() => {});
  }, {once: true});
}
root.addEventListener('pointermove', (e) => {
  if (!sceneRenderer || !root.classList.contains('gl-ready')) return;
  const r = root.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return;
  sceneRenderer.setPointer(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
}, {passive: true});
$('#reviewMenu').onclick = () => { ui.sheet = {type: ui.screen === 'play' ? 'menu' : 'settings'}; render(); };
for (const [id, r] of [['portrait21', '21'], ['portrait16', '16']]) {
  $('#' + id).onclick = () => { ui.ratio = r; fit(); render(); };
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pausePerformance();
    sound.pause();
    if (sceneRenderer) sceneRenderer.pause();
  } else if (sceneRenderer && root.classList.contains('gl-ready')) {
    sceneRenderer.start();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (game && game.ses.pending) cancelPending();
  else if (ui.cfg) handlers.cancelCfg();
  else if (ui.sheet) handlers.closeSheet();
  else if (ui.selPoem || ui.topTip || ui.seenPop !== null || ui.deckPop || ui.cardPop || ui.equipDetail) handlers.closePop();
});

// ───────── 验收与冒烟钩子 ─────────
window.__slice = {
  get screen() { return ui.screen; },
  get state() { return game && game.state ? structuredClone(game.state) : null; },
  get pending() { return game && game.ses.pending ? {kind: game.ses.pending.choice.kind} : null; },
  get entries() { return game ? structuredClone(game.entries) : []; },
  get ui() { return {screen: ui.screen, sheet: ui.sheet, selPoem: ui.selPoem, sel: [...ui.sel], equipDetail: ui.equipDetail, seenPop: ui.seenPop, cardPop: ui.cardPop, assist: ui.assist, mode: ui.mode}; },
  get performing() { return performing; },
  get ratio() { return ui.ratio; },
  get scene() { return sceneRenderer ? sceneRenderer.getInfo() : {ready: false, webgl: false, sceneId: null}; },
  sampleDepth: (nx, ny) => (sceneRenderer ? sceneRenderer.sampleDepthAtScreen(nx, ny) : null),
  setScenePreview: (override) => {
    sceneDebugOverride = override ? {...override} : null;
    updateScene(true);
    if (sceneRenderer) sceneRenderer.stepNow(0.25);
    return sceneRenderer ? sceneRenderer.getInfo() : null;
  },
  hasSave: () => !!loadSave(),
  check: () => (game ? game.check() : []),
};

fit();
render();
