// 规则状态 -> T046 渲染参数纯函数适配层（无 DOM 依赖，可直接纳入 selftest.mjs 单测）
// 职责：
// 1. 将 rules.json / cards.json 中的四种规则天气（W01 晴光 / W02 微雨 / W03 流云 / W04 山风）
//    及当日踪迹（MOONLIGHT / SOUNDTRACE / WATERSIDE / SUMMIT / COMPANY / BLOSSOM）映射为着色器参数；
// 2. 提供多画幅 Cover 等比裁切坐标换算（screen <-> scene UV），供渲染器与第 6 步人物层深度采样共享；
// 3. 校验 scene_config.json 的 safeArea 与 characterAnchors 契约。

export const SCENE_WEATHER_PROFILES = {
  W01: {
    id: 'W01',
    name: '晴光',
    todEnabled: true,
    tod: 0.08,
    waterSpeed: 0.66,
    flowAmpPx: 20,
    ripplePct: 68,
    shimmerAmp: 0.64,
    windSpeed: 0.85,
    windAmpPx: 2.2,
    mistPct: 44,
    mistSpeed: 0.78,
    mistDepthThresh: 0.46,
    lightPct: 42,
    lightSpeed: 0.82,
    rainPct: 0,
    dropPct: 0,
    windDir: 0.22,
  },
  W02: {
    id: 'W02',
    name: '微雨',
    todEnabled: true,
    tod: 0.30,
    waterSpeed: 0.82,
    flowAmpPx: 24,
    ripplePct: 86,
    shimmerAmp: 0.34,
    windSpeed: 1.25,
    windAmpPx: 3.4,
    mistPct: 82,
    mistSpeed: 1.05,
    mistDepthThresh: 0.52,
    lightPct: 80,
    lightSpeed: 0.96,
    rainPct: 74,
    dropPct: 26,
    windDir: 0.36,
  },
  W03: {
    id: 'W03',
    name: '流云',
    todEnabled: true,
    tod: 0.44,
    waterSpeed: 0.64,
    flowAmpPx: 19,
    ripplePct: 64,
    shimmerAmp: 0.46,
    windSpeed: 1.08,
    windAmpPx: 3.1,
    mistPct: 100,
    mistSpeed: 1.42,
    mistDepthThresh: 0.58,
    lightPct: 78,
    lightSpeed: 0.88,
    rainPct: 0,
    dropPct: 0,
    windDir: 0.56,
  },
  W04: {
    id: 'W04',
    name: '山风',
    todEnabled: true,
    tod: 0.20,
    waterSpeed: 0.76,
    flowAmpPx: 22,
    ripplePct: 96,
    shimmerAmp: 0.56,
    windSpeed: 2.05,
    windAmpPx: 6.4,
    mistPct: 62,
    mistSpeed: 1.88,
    mistDepthThresh: 0.48,
    lightPct: 64,
    lightSpeed: 1.28,
    rainPct: 0,
    dropPct: 0,
    windDir: 0.84,
  },
};

const SCENE_NUM_KEYS = [
  'depthStrength', 'orbitDeg', 'waterSpeed', 'flowAmpPx', 'ripplePct', 'shimmerAmp',
  'windSpeed', 'windAmpPx', 'mistPct', 'mistSpeed', 'mistDepthThresh',
  'lightPct', 'lightSpeed', 'rainPct', 'dropPct', 'windDir', 'tod', 'moonX', 'moonY', 'moonSize',
];

function sceneClamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function resolveSceneId(poemId, scenesRegistry) {
  if (!scenesRegistry || typeof scenesRegistry !== 'object') return null;
  if (poemId && scenesRegistry[poemId]) return poemId;
  for (const [k, entry] of Object.entries(scenesRegistry)) {
    if (entry && entry.config && entry.config.isDefaultStage) return k;
  }
  const keys = Object.keys(scenesRegistry);
  return keys.length ? keys[0] : null;
}

/**
 * 将规则状态映射为 T046 渲染参数。
 * @param {object} env - { weather: 'W01'|'W02'|'W03'|'W04', traces: string[], quiet?: number, day?: number, titleScreen?: boolean }
 * @param {object} sceneConfig - scene_config.json
 */
export function mapRuleStateToSceneParams(env, sceneConfig) {
  const base = (sceneConfig && sceneConfig.params) || {};
  const wKey = env && SCENE_WEATHER_PROFILES[env.weather] ? env.weather : 'W01';
  const profile = SCENE_WEATHER_PROFILES[wKey];
  const traces = Array.isArray(env && env.traces) ? env.traces : [];
  const hasMoon = traces.includes('MOONLIGHT');
  const hasSound = traces.includes('SOUNDTRACE');
  const hasWaterOrSummit = traces.includes('WATERSIDE') || traces.includes('SUMMIT');
  const hasBlossom = traces.includes('BLOSSOM');
  const quiet = Number(env && env.quiet) || 0;

  const out = {
    weather: wKey,
    weatherName: profile.name,
    depthStrength: base.depthStrength ?? 0.64,
    orbitDeg: base.orbitDeg ?? 3.8,
    breathing: base.breathing !== false,
    waterSpeed: profile.waterSpeed,
    flowAmpPx: profile.flowAmpPx,
    ripplePct: profile.ripplePct,
    shimmerAmp: profile.shimmerAmp,
    windSpeed: profile.windSpeed,
    windAmpPx: profile.windAmpPx,
    mistPct: profile.mistPct,
    mistSpeed: profile.mistSpeed,
    mistDepthThresh: profile.mistDepthThresh,
    lightPct: profile.lightPct,
    lightSpeed: profile.lightSpeed,
    rainPct: profile.rainPct,
    dropPct: profile.dropPct,
    windDir: profile.windDir,
    todEnabled: profile.todEnabled,
    tod: profile.tod,
    moonX: base.moonX ?? 0.755,
    moonY: base.moonY ?? 0.16,
    moonSize: base.moonSize ?? 1.0,
    mistColor: Array.isArray(sceneConfig && sceneConfig.mistColor) ? [...sceneConfig.mistColor] : [0.97, 0.88, 0.72],
    mood: hasMoon ? 'night' : wKey === 'W03' ? 'dusk' : 'day',
  };

  // 主画面展示略偏金昏温暖层次，让入口氛围柔和且文字对比清晰
  if (env && env.titleScreen) {
    out.tod = 0.46;
    out.mistPct = 82;
    out.lightPct = 88;
    out.rainPct = 0;
    out.dropPct = 0;
    out.mood = 'title-dusk';
    return out;
  }

  // 踪迹正交叠加（不覆盖天气特征，例如「微雨 + 月色」= 月夜微雨）
  if (hasMoon) {
    out.todEnabled = true;
    out.tod = 0.96;
    out.lightPct = Math.max(out.lightPct, 100);
    out.shimmerAmp = Math.max(out.shimmerAmp, 0.54);
  }
  if (hasSound) {
    out.ripplePct = sceneClamp(out.ripplePct + 14, 0, 100);
    out.lightSpeed = sceneClamp(out.lightSpeed * 1.12, 0.4, 2.2);
  }
  if (hasWaterOrSummit) {
    out.depthStrength = sceneClamp(out.depthStrength + 0.12, 0.2, 1.0);
    out.orbitDeg = sceneClamp(out.orbitDeg + 1.0, 1.0, 7.5);
  }
  if (hasBlossom && !hasMoon) {
    out.shimmerAmp = sceneClamp(out.shimmerAmp + 0.08, 0, 1.0);
  }
  if (quiet >= 2) {
    out.mistSpeed = sceneClamp(out.mistSpeed * 0.90, 0.4, 2.4);
  }

  return out;
}

export function lerpSceneParams(current, target, alpha) {
  if (!current) return { ...target, mistColor: [...target.mistColor] };
  const t = sceneClamp(alpha, 0, 1);
  const next = { ...target };
  for (const k of SCENE_NUM_KEYS) {
    const a = Number(current[k]);
    const b = Number(target[k]);
    next[k] = Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * t : b;
  }
  next.mistColor = [0, 1, 2].map((i) => {
    const a = current.mistColor ? current.mistColor[i] : target.mistColor[i];
    return a + (target.mistColor[i] - a) * t;
  });
  return next;
}

/**
 * 计算 Cover 等比裁切参数（与 SCENE_VS 顶点投影公式 100% 一致）。
 */
export function computeCoverTransform(texAspect, viewAspect, focusX = 0.5, focusY = 0.5) {
  const ta = Math.max(0.25, Number(texAspect) || (1600 / 686));
  const va = Math.max(0.25, Number(viewAspect) || (16 / 9));
  const fx = sceneClamp(Number(focusX), 0, 1);
  const fy = sceneClamp(Number(focusY), 0, 1);

  let scaleX = 1.0;
  let scaleY = 1.0;
  let offsetX = 0.0;
  let offsetY = 0.0;
  let cropAxis = 'none';

  if (ta > va + 1e-4) {
    scaleX = va / ta;
    offsetX = (1.0 - scaleX) * fx;
    cropAxis = 'x';
  } else if (va > ta + 1e-4) {
    scaleY = ta / va;
    offsetY = (1.0 - scaleY) * fy;
    cropAxis = 'y';
  }

  const centerU = offsetX + scaleX * 0.5;
  const centerV = offsetY + scaleY * 0.5;
  const focusWorldX = (centerU * 2.0 - 1.0) * ta;
  const focusWorldY = 1.0 - centerV * 2.0;

  return {
    texAspect: ta,
    viewAspect: va,
    scaleX,
    scaleY,
    offsetX,
    offsetY,
    cropAxis,
    focusWorldX,
    focusWorldY,
  };
}

/**
 * 视口归一化坐标 (nx, ny) -> 源贴图 UV (u, v)，自动对齐 Cover 裁切。
 */
export function screenToSceneUv(nx, ny, cover) {
  const sx = sceneClamp(Number(nx), 0, 1);
  const sy = sceneClamp(Number(ny), 0, 1);
  return {
    u: sceneClamp(cover.offsetX + sx * cover.scaleX, 0, 1),
    v: sceneClamp(cover.offsetY + sy * cover.scaleY, 0, 1),
  };
}

/**
 * 源贴图 UV (u, v) -> 视口归一化坐标 (nx, ny)。
 */
export function sceneUvToScreen(u, v, cover) {
  return {
    nx: (Number(u) - cover.offsetX) / Math.max(1e-5, cover.scaleX),
    ny: (Number(v) - cover.offsetY) / Math.max(1e-5, cover.scaleY),
  };
}

/**
 * 校验 scene_config.json 是否满足第 5/6 步接口契约（safeArea 与 characterAnchors）。
 */
export function validateSceneConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object') return ['scene_config 为空'];
  if (cfg.schema !== 'wangchuan-landscape-scene/v1') errors.push(`schema 不符：${cfg.schema}`);
  const sa = cfg.safeArea;
  if (!sa || !sa.stage || !sa.topUi || !sa.bottomUi || !sa.leftUi || !sa.rightUi) {
    errors.push('缺少 safeArea 必需区域');
  } else {
    if (sa.stage.x[0] !== 0.14 || sa.stage.x[1] !== 0.85 || sa.stage.y[0] !== 0.22 || sa.stage.y[1] !== 0.71) {
      errors.push('safeArea.stage 与定稿安全区 x[0.14,0.85] y[0.22,0.71] 不一致');
    }
  }
  const ca = cfg.characterAnchors;
  if (!ca || !ca.wangwei || !ca.companion) {
    errors.push('缺少 characterAnchors.wangwei 或 companion');
  } else {
    const ww = ca.wangwei;
    const cp = ca.companion;
    if (ww.anchorX < 0.38 || ww.anchorX > 0.48 || ww.anchorY !== 0.69) {
      errors.push('wangwei 锚点超出规格范围');
    }
    if (cp.anchorX < 0.54 || cp.anchorX > 0.63 || cp.anchorY !== 0.69 || cp.condition !== 'COMPANY') {
      errors.push('companion 锚点或 COMPANY 条件不符');
    }
  }
  if (!cfg.depthSampling || !cfg.depthSampling.api) {
    errors.push('缺少 depthSampling 接口元数据');
  }
  return errors;
}
