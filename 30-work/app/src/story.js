import {buildEngine,createSession,runOp,answer} from './session.js';

// One session, two days, two visible targets. No compensations or direct resource writes.
export class TwoDayStory {
  constructor(cards,rules,fixture){this.E=buildEngine(cards,rules);this.fixture=fixture;this.book=[];this.round=0;this.reset();}
  reset(weather='W01'){
    this.round++;this.ses=createSession({seed:'双诗景-v1.1',mode:'standard'});
    const fx=structuredClone(this.fixture);fx.weather[0]=weather;
    this.ses.state=this.E.createRun({fixture:fx,seed:this.ses.seed,mode:'standard'});
    this.E.startDay(this.ses.state,this.quiet());this.check();
  }
  quiet(){return {pickDiscard:()=>null,pickRefresh:()=>null,pickSketch:()=>null,pickSeen:(s,c)=>c.options[0],pickTrace:(s,c)=>c.options[0],pickView:(s,c)=>c.cards.slice(0,c.keep),fangyouInvite:()=>null,endDiscard:(s,c)=>(c.kind==='imagery'?s.z.hand:s.z.techHand).slice(0,c.count)};}
  get state(){return this.ses.state;}
  get entries(){return this.book.filter(r=>r.round===this.round);}
  check(){const errors=this.E.checkInvariants(this.state);if(errors.length)throw Error(errors.join('；'));return errors;}
  after(before){this.check();for(const [pid,value]of Object.entries(this.state.completed))if(!before.completed[pid])this.book.push({round:this.round,pid,...structuredClone(value),remainingAp:this.state.ap,quiet:this.state.quiet,total:this.E.score(this.state).total});}
  op(op){const before=structuredClone(this.state),done=runOp(this.E,this.ses,op);if(done)this.after(before);return done;}
  answer(value){const before=structuredClone(this.state),done=answer(this.E,this.ses,value);if(done)this.after(before);return done;}
  cancel(){this.ses.pending=null;}
  perform(action){return this.op({kind:'perform',action});}
  endDay(){if(this.state.day>=2)throw Error('本轮只覆盖前两日');return this.op({kind:'endDay'});}
  native(pid){return this.E.poemPayments(this.state,pid).find(a=>!a.convert)||null;}
  preview(action){if(!action||this.E.check(this.state,action))return null;const copy=structuredClone(this.state);this.E.perform(copy,action,this.quiet());return structuredClone(copy.completed[action.poem]);}
}
