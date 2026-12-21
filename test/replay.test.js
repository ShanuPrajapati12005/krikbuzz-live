import test from 'node:test';
import assert from 'node:assert/strict';
import { createReplay, reduceLive } from '../client/replay.js';

const seed={match:{seq:40},balls:[{round:1,seq:40}],chat:[],leaderboard:[]};
const ball=(seq,round=1)=>({type:'ball',seq,round,team:'IND',runs:4,wicket:false,outcome:4});

test('replay counts each ball once and rejects sequence holes and premature sync',()=>{
  const replay=createReplay(seed);
  assert.equal(replay.receive(ball(41)),'next');
  assert.equal(replay.receive(ball(41)),'duplicate');
  assert.equal(replay.receive(ball(43)),'gap');
  assert.equal(replay.cursor,41);
  assert.throws(()=>replay.finish({type:'sync',match:{seq:43}}),/mismatch/);
  assert.equal(replay.receive(ball(42)),'next');
  const {data,recovered}=replay.finish({type:'sync',match:{seq:42},chat:[]});
  assert.deepEqual(data.balls.map(b=>b.seq),[40,41,42]);
  assert.deepEqual([recovered.count,recovered.runs,recovered.boundaries],[2,8,2]);
  assert.equal(seed.balls.length,1);
});

test('new rounds trim the visible feed but retain the exact recovery summary',()=>{
  const replay=createReplay(seed);
  replay.receive(ball(41));
  replay.receive({...ball(42,2),runs:0,wicket:true,outcome:'W'});
  const {data,recovered}=replay.finish({type:'sync',match:{seq:42}});
  assert.equal(data.balls.length,1);
  assert.equal(recovered.count,2);
  assert.equal(recovered.wickets,1);
  const live=reduceLive(data,{...ball(43,2),match:{seq:43},leaderboard:[{points:10}]});
  assert.deepEqual(live.balls.map(b=>b.seq),[42,43]);
  assert.equal(live.leaderboard[0].points,10);
  assert.equal(reduceLive(live,ball(43)),live);
});

test('late commentary updates its own ball, an older recap cannot rewind the latest one',()=>{
  const current=reduceLive(seed,{type:'commentary',seq:40,commentary:'Four!',source:'gemini'});
  assert.equal(current.balls[0].commentary,'Four!');
  const newest=reduceLive(current,{type:'summary',recap:{round:3,innings:1}});
  assert.equal(reduceLive(newest,{type:'summary',recap:{round:2,innings:2}}),newest);
});
