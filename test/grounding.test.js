import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.js';
import { makeAI,abusive } from '../server/intelligence.js';
import { newMatch,play } from '../server/game.js';

const provider=value=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(value)}]}}]});
function fixture(t,balls) {
  const store=openStore(':memory:');
  t.after(()=>store.close());
  for(const b of balls)store.deliver(b);
  const s=store.state(),feed=store.inningsBalls(s.round,s.innings);
  return (q,ai=makeAI())=>ai.ask(q,s,feed);
}

test('last wicket and partnership use the full innings and count only legal balls',async t=>{
  const ask=fixture(t,[4,'W','Wd',...Array(13).fill(1)]);
  assert.match((await ask('Who was the last wicket?')).answer,/Aarav Mehta/);
  assert.match((await ask('Current partnership?')).answer,/14 off 13 legal/);
  assert.match((await ask('Last six balls?')).answer,/6 runs/);
  assert.match((await ask('abhi ka score kya hai?')).answer,/18\/1/);
  assert.equal((await ask('How many sixes did Virat Kohli hit?')).supported,false);
});

test('first innings remains addressable during a chase, all-match and innings leaders differ',async t=>{
  const ask=fixture(t,[...Array(60).fill(2),4,1]);
  assert.match((await ask('India score?')).answer,/120\/0/);
  assert.match((await ask('Australia score?')).answer,/5\/0/);
  assert.match((await ask('Top scorer of the match?')).answer,/Mehta/);
  assert.match((await ask('Who is the top scorer?')).answer,/Jack Hill/);
  assert.match((await ask('How many runs are needed?')).answer,/116 off 58/);
  assert.equal((await ask('What is the age of Jack Hill?')).supported,false);
});

test('a conflicting model choice cannot replace a known stat or override unsupported intent',async t=>{
  const ask=fixture(t,[6,1]);
  let count=0;
  const ai=makeAI({key:'test',request:async()=>{count++;return provider('wickets');}});
  const answer=await ask('What is the score?',ai);
  assert.match(answer.answer,/7\/0/);
  assert.equal(answer.source,'scorecard');
  assert.equal((await ask('Predict the next ball',ai)).supported,false);
  assert.equal(count,1);
});

test('each ball has its own model request, with no cross-delivery score reuse',async()=>{
  const inputs=[];
  const ai=makeAI({key:'test',request:async(_,params)=>{
    const body=JSON.parse(params.body);
    inputs.push(JSON.parse(body.contents[0].parts[0].text));
    return provider(body.generationConfig.responseJsonSchema.enum[0]);
  }});
  const a=play(newMatch(),6), b=play(a.state,6);
  const lines=await Promise.all([ai.comment(a.ball,a.state),ai.comment(b.ball,b.state)]);
  assert.match(lines[0],/Mehta.*IND 6\/0/);
  assert.match(lines[1],/Mehta.*IND 12\/0/);
  assert.deepEqual(inputs.map(x=>[x.seq,x.score.runs,x.ballsLeft]),[[1,6,59],[2,12,58]]);
});

test('a rate-limited commentary call does not silence chat moderation',async()=>{
  let requests=0;
  const ai=makeAI({key:'test',request:async()=>++requests===1?new Response(null,{status:429}):provider('allow')});
  const a=play(newMatch(),1);
  assert.equal(await ai.comment(a.ball,a.state),null);
  assert.equal(await ai.comment(a.ball,a.state),null);
  assert.equal(await ai.moderate('Good shot'),'allow');
  assert.equal(requests,2);
  assert.equal(ai.status().skipped,1);
  assert.equal(ai.status().reasons.commentary,'Rate limit');
});

test('the model cannot substitute a valid but unrelated fact for an unknown question',async t=>{
  const ask=fixture(t,[4,6]);
  const ai=makeAI({key:'test',request:async()=>provider('score')});
  const result=await ask('Which restaurant is nearby?',ai);
  assert.equal(result.supported,false);
  assert.equal(result.round,1);
  assert.equal(result.innings,1);
});

test('English and Hinglish abuse with punctuation is blocked, sports criticism is allowed',()=>{
  assert(abusive('you idiot!'));
  assert(abusive('chutiya!'));
  assert(!abusive('That was a bad over. Come on India!'));
});

test('summary ranks three actual moments and refuses duplicates or foreign IDs',async t=>{
  const db=openStore(':memory:');
  t.after(()=>db.close());
  for(let i=0;i<10;i++)db.deliver('W');
  const s=db.state(),feed=db.inningsBalls(s.round,s.innings);
  const pick=ids=>makeAI({key:'fixture',request:async()=>provider(ids)}).recap(s,feed);
  const recap=await pick(['10','2','5']);
  assert.deepEqual(recap.highlights.map(h=>h.seq),[2,5,10]);
  assert.match(recap.title,/Key moment at 1.4/);
  assert.equal(await pick(['10','10','5']),null);
  assert.equal(await pick(['10','2','999']),null);
});

test('unknown players and Hinglish questions stay grounded',async t=>{
  const ask=fixture(t,[6,1,4]);
  assert.equal((await ask('Sixes by Kohli?')).supported,false);
  assert.equal((await ask('sabse zyada paise kiske hain?')).supported,false);
  assert.match((await ask('sabse zyada runs kisne banaye?')).answer,/Mehta 7/);
});

test('quick questions stay scoped to deliveries, innings and recorded estimates',async t=>{
  const ask=fixture(t,[4,6,6,'W','Wd',0,1]);
  assert.match((await ask('What did I miss?')).answer,/6 deliveries — 14 runs and 1 wicket/);
  assert.equal((await ask('Compare both teams')).supported,false);
  assert.match((await ask('Explain the match in Hindi')).answer,/18\/1/);
  assert.match((await ask('Who changed the match?')).answer,/estimated swing this innings/);
  const chase=fixture(t,[4,...Array(10).fill('W'),2]);
  assert.match((await chase('Compare both teams')).answer,/IND finished on 4\/10.*AUS 2\/0/);
  assert.equal((await chase('Who changed the match?')).supported,false);
});

test('team boundary questions work for both fixtures without leaking unknown players or unplayed innings',async t=>{
  const first=openStore(':memory:').forMatch('rivals');
  t.after(()=>first.close());
  first.deliver(4);first.deliver(6);
  const ask1=q=>makeAI().ask(q,first.state(),first.inningsBalls(1,1));
  assert.match((await ask1('How many boundaries did England hit?')).answer,/1 fours and 1 sixes/);
  assert.match((await ask1('How many runs did England score?')).answer,/ENG 10\/0/);
  assert.equal((await ask1('How many boundaries did South Africa hit?')).supported,false);
  assert.equal((await ask1('How many runs did South Africa score?')).supported,false);
  assert.equal((await ask1('How many boundaries did Virat hit?')).supported,false);
  assert.equal((await ask1('How many runs did Virat score?')).supported,false);
  for(let i=0;i<10;i++)first.deliver('W');
  first.deliver(4);
  const ask2=q=>makeAI().ask(q,first.state(),first.inningsBalls(1,2));
  assert.match((await ask2('How many boundaries did South Africa hit?')).answer,/1 fours and 0 sixes/);
  assert.match((await ask2('How many runs did South Africa score?')).answer,/SA 4\/0/);
  assert.match((await ask2('How many runs did England score?')).answer,/England finished on 10\/10/);
  assert.equal((await ask2('How many boundaries did England hit?')).supported,false);
  assert.equal((await ask2('How many sixes did Joe Root hit?')).supported,false);
});

test('top bowler questions stay grounded across innings and handle zero or tied wickets',async t=>{
  const db=openStore(':memory:');
  t.after(()=>db.close());
  db.deliver(4);
  const ask=q=>makeAI().ask(q,db.state(),db.inningsBalls(db.state().round,db.state().innings));
  assert.match((await ask('Who has the most wickets?')).answer,/No wicket has fallen/);
  db.deliver('W');
  assert.match((await ask('Best bowler?')).answer,/Finn Jones 1\/4 \(0\.2 ov\)/);
  assert.equal((await ask('Best bowler for Australia?')).supported,false);
  for(let i=0;i<9;i++)db.deliver('W');
  db.deliver('W');
  const chase=await ask('Who took the most wickets in the first innings?');
  assert.match(chase.answer,/Top wicket-takers for AUS in the first innings — Max Reid 5\/0 \(0\.5 ov\), Finn Jones 5\/4 \(1\.0 ov\)/);
  const liveChase=await ask('Who has the most wickets?');
  assert.match(liveChase.answer,/Top wicket-taker for IND this innings — Neel Kumar 1\/0 \(0\.1 ov\)/);
});
