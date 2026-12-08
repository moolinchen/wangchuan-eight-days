// 本地存档模块：负责八日完整对局的自动持久化、摘要提取与安全恢复。
// 依赖 session.js 的 serialize / restore，不改写规则引擎状态语义。
import {serialize} from './session.js';

export const SAVE_KEY = 'wangchuan-v04-save';
export const SAVE_VERSION = 1;

const defaultStore = () => (typeof localStorage !== 'undefined' ? localStorage : null);

export function packSave(run) {
  if (!run || !run.ses) return null;
  if (run.state && run.state.phase === 'RUN_END') return null;
  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    seed: run.ses.seed,
    mode: run.ses.mode,
    round: run.round || 1,
    book: structuredClone(run.book || []),
    session: serialize(run.ses),
  };
}

export function saveRun(run, storage = defaultStore()) {
  if (!storage) return false;
  const payload = packSave(run);
  if (!payload) {
    clearSave(storage);
    return false;
  }
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadSave(storage = defaultStore()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== SAVE_VERSION || !data.session || !data.session.seed) return null;
    if (data.session.state && data.session.state.phase === 'RUN_END') return null;
    return data;
  } catch {
    return null;
  }
}

export function clearSave(storage = defaultStore()) {
  if (!storage) return;
  try { storage.removeItem(SAVE_KEY); } catch { /* 忽略 */ }
}

export function saveSummary(saved, E) {
  if (!saved || !saved.session) return null;
  const s = saved.session.state;
  const modeLabel = saved.mode === 'challenge' ? '挑战' : saved.mode === 'serene' ? '静赏' : '标准';
  if (!s) {
    return {
      day: 0,
      score: 0,
      poems: 0,
      mode: saved.mode,
      seed: saved.seed,
      text: `${modeLabel} · 开局选择中`,
    };
  }
  const sc = E ? E.score(s) : {total: 0, poems: Object.keys(s.completed || {}).length};
  const cnDay = ['零', '一', '二', '三', '四', '五', '六', '七', '八'][s.day] || String(s.day);
  return {
    day: s.day,
    score: sc.total,
    poems: sc.poems,
    mode: saved.mode,
    seed: saved.seed,
    text: `第${cnDay}日 · ${sc.total}分 · ${modeLabel}`,
  };
}
