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

test('shared AI leads cannot leak previous scores or names into another ball',async()=>{
  let calls=0;
  const ai=makeAI({key:'test',request:async()=>{calls++;return provider('Six!');}});
  const a=play(newMatch(),6).ball;
  const b={...a,batter:'Jack Hill',team:'AUS',score:{runs:25,wickets:3}};
  const lines=await Promise.all([ai.comment(a),ai.comment(b),ai.comment(a)]);
  assert.match(lines[0],/Mehta.*IND 6\/0/);
  assert.match(lines[1],/Jack Hill.*AUS 25\/3/);
  assert.doesNotMatch(lines[1],/Mehta/);
  await ai.comment(b);
  assert.equal(calls,1);
});

test('English and Hinglish abuse with punctuation is blocked, sports criticism is allowed',()=>{
  assert(abusive('you idiot!'));
  assert(abusive('chutiya!'));
  assert(!abusive('That was a bad over. Come on India!'));
});
