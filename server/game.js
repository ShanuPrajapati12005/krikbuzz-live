import { randomInt } from 'node:crypto';

export const teams = {
  IND: ['Aarav Mehta','Kabir Rao','Rohan Das','Dev Malik','Arjun Shah','Yash Patel','Neel Kumar','Samar Gill','Ishaan Joshi','Nikhil Roy','Ravi Khan'],
  AUS: ['Jack Hill','Alex Stone','Tom Davis','Liam Hart','Oscar Finch','Noah Hall','Finn Jones','Max Reid','Ethan Scott','Ben Lane','Sam Ellis'],
};
export const oversLimit = 10;
export const buckets = ['0-5', '6-10', '11+'];
const results = [0,0,0,0,0,0,1,1,1,1,1,1,1,1,2,2,2,3,4,4,4,4,6,6,'W','W','Wd','Nb'];
export const randomDelivery = () => results[randomInt(results.length)];
export const overs = legal => Math.floor(legal / 6) + '.' + legal % 6;
export const bucketOf = runs => runs < 6 ? 0 : runs < 11 ? 1 : 2;
export function pointsFor(bucket, runs) {
  return [10, 3, 0][Math.abs(buckets.indexOf(bucket) - bucketOf(runs))];
}
export function newMatch(round = 1, seq = 0, first = null, lastResult = null) {
  const [team, opponent] = first ? ['AUS','IND'] : ['IND','AUS'];
  return {
    id:'demo', round, seq, team, opponent, innings:first ? 2 : 1, first, lastResult,
    oversLimit, runs:0, wickets:0, legalBalls:0, overs:'0.0', runRate:0, extras:0,
    striker:0, other:1, overRuns:0, thisOver:[], overTotals:[], finished:false,
    batters: teams[team].map(name => ({name, runs:0, balls:0, fours:0, sixes:0, out:false})),
    bowlers: teams[opponent].slice(-5).map(name => ({name, runs:0, balls:0, wickets:0})),
  };
}
// A new over starts on its first delivery, including a wide or a no-ball.
export function market(s) {
  const next = Math.floor(s.legalBalls/6) + 1 + (s.thisOver.length ? 1 : 0);
  if (!s.finished && next <= oversLimit) return { round:s.round, innings:s.innings, over:next };
  if (s.innings === 1) return { round:s.round, innings:2, over:1 };
  return null;
}
export function nextState(s) {
  if (!s.finished) return structuredClone(s);
  if (s.innings === 1) {
    const {runs,wickets,overs,batters,bowlers,extras,overTotals,summary} = s;
    return newMatch(s.round,s.seq,{runs,wickets,overs,batters,bowlers,extras,overTotals,summary},s.lastResult);
  }
  const diff = s.first.runs - s.runs;
  const result = !diff ? 'Match tied' : diff>0 ? 'India won by '+diff+' runs' : 'Australia won by '+(10-s.wickets)+' wickets';
  return newMatch(s.round+1,s.seq,null,{round:s.round,result});
}

export function play(before, outcome = randomDelivery(), now = Date.now()) {
  const s = nextState(before);
  const over = Math.floor(s.legalBalls/6) + 1;
  const ballNo = s.legalBalls % 6 + 1;
  const batter = s.batters[s.striker], bowler = s.bowlers[(over-1)%5];
  const wicket = outcome === 'W', legal = outcome !== 'Wd' && outcome !== 'Nb';
  const runs = !legal ? 1 : wicket ? 0 : outcome;
  const swap = () => { [s.striker,s.other]=[s.other,s.striker]; };
  s.seq++;
  s.runs += runs;
  s.overRuns += runs;
  bowler.runs += runs;
  if (!legal) s.extras++;
  else {
    s.legalBalls++;
    bowler.balls++;
    batter.balls++;
    batter.runs += runs;
    if (runs === 4) batter.fours++;
    if (runs === 6) batter.sixes++;
    if (runs % 2) swap();
    if (wicket) {
      batter.out = true;
      bowler.wickets++;
      s.wickets++;
      if (s.wickets < 10) s.striker = s.wickets + 1;
    }
  }
  s.thisOver.push(outcome);
  s.overs = overs(s.legalBalls);
  s.runRate = s.legalBalls ? +(6*s.runs/s.legalBalls).toFixed(2) : 0;
  s.finished = s.legalBalls === oversLimit*6 || s.wickets === 10 || !!(s.first && s.runs > s.first.runs);
  const overEnd = (legal && ballNo===6) || s.finished;
  const ball = {
    type:'ball', matchId:s.id, seq:s.seq, ts:now, round:s.round, innings:s.innings, over,
    ball:ballNo, label:(over-1)+'.'+ballNo, team:s.team, batter:batter.name, bowler:bowler.name,
    outcome, runs, wicket, legal, overRuns:s.overRuns, overEnd, inningsEnd:s.finished,
    score:{runs:s.runs,wickets:s.wickets,legalBalls:s.legalBalls,overs:s.overs,runRate:s.runRate},
  };
  if (overEnd) {
    s.overTotals.push({runs:s.overRuns, wickets:s.thisOver.filter(x=>x==='W').length, balls:s.thisOver});
    s.thisOver=[];
    s.overRuns=0;
    if (!s.finished) swap();
  }
  return {state:s, ball};
}
