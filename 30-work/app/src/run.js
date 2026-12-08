// 完整对局：按种子开局，一路打到第 8 日。规则全部交给 30-work/game 正本引擎。
// 与 TwoDayStory 同形（state / ses / book / perform / answer / endDay），界面只依赖这一套接口。
import {buildEngine, createSession, runOp, answer, restore} from './session.js';

export class Run {
  constructor(cards, rules) {
    this.E = buildEngine(cards, rules);
    this.book = [];
    this.round = 0;
    this.ses = null;
  }

  // 开局会停在起手换牌（mulligan），之后的器物选择由同一套待选择流程接着问。
  start(seed, mode = 'standard') {
    this.round++;
    this.book = [];
    this.ses = createSession({seed, mode});
    return this.op({kind: 'setup'});
  }

  // 从本地存档无损恢复八日对局（含 pending 未完成选择与本卷记录）。
  load(saved) {
    if (!saved || !saved.session) throw new Error('无效存档数据');
    this.round = saved.round || 1;
    this.book = structuredClone(saved.book || []);
    this.ses = restore(this.E, saved.session);
    if (this.ses.state) this.check();
    return this;
  }

  get state() { return this.ses.state; }
  get entries() { return this.book; }
  get over() { return !!this.state && this.state.phase === 'RUN_END'; }

  check() {
    const errors = this.E.checkInvariants(this.state);
    if (errors.length) throw Error(errors.join('；'));
    return errors;
  }

  record(before) {
    this.check();
    const seen = (before && before.completed) || {};
    for (const [pid, value] of Object.entries(this.state.completed)) {
      if (seen[pid]) continue;
      this.book.push({round: this.round, pid, ...structuredClone(value)});
    }
  }

  op(op) {
    const before = this.ses && this.state ? structuredClone(this.state) : null;
    const done = runOp(this.E, this.ses, op);
    if (done) this.record(before);
    return done;
  }

  answer(value) {
    const before = this.ses && this.state ? structuredClone(this.state) : null;
    const done = answer(this.E, this.ses, value);
    if (done) this.record(before);
    return done;
  }

  cancel() { this.ses.pending = null; }
  perform(action) { return this.op({kind: 'perform', action}); }
  endDay() { return this.op({kind: 'endDay'}); }

  native(pid) { return this.E.poemPayments(this.state, pid).find((a) => !a.convert) || null; }

  preview(action) {
    if (!action || this.E.check(this.state, action)) return null;
    const copy = structuredClone(this.state);
    this.E.perform(copy, action, {
      pickSeen: (s, c) => c.options[0],
      pickDiscard: () => null,
      pickRefresh: () => null,
      pickSketch: () => null,
      pickTrace: (s, c) => c.options[0],
      pickView: (s, c) => c.cards.slice(0, c.keep),
      fangyouInvite: () => null,
      endDiscard: (s, c) => (c.kind === 'imagery' ? s.z.hand : s.z.techHand).slice(0, c.count),
    });
    return structuredClone(copy.completed[action.poem]);
  }
}
