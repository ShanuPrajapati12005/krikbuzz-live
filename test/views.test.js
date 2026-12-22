import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../server/store.js';

registerHooks({
  load(url,context,nextLoad) {
    if(!url.endsWith('.jsx'))return nextLoad(url,context);
    const {code}=transformSync(readFileSync(new URL(url),'utf8'),{loader:'jsx',jsx:'automatic',format:'esm'});
    return {format:'module',source:code,shortCircuit:true};
  }
});
const {OnField,RunGraph,History,series}=await import('../client/MatchPulse.jsx');
const {Hero,Feed,Catchup}=await import('../client/Match.jsx');
const render=(component,props)=>renderToStaticMarkup(createElement(component,props));

test('the scorecard, field and commentary show the same batter and score',t=>{
  const db=openStore(':memory:');
  t.after(()=>db.close());
  for(const x of ['Wd',4,1,6])db.deliver(x);
  const s=db.state(), balls=db.balls();
  assert.match(render(Hero,{s,status:'Live'}),/12\/0/);
  const field=render(OnField,{s});
  assert.match(field,/Kabir Rao/);
  assert.match(field,/Aarav Mehta/);
  assert.match(field,/Finn Jones/);
  assert.match(render(Feed,{data:{match:s,balls}}),/Finn Jones to Kabir Rao/);
  assert.match(render(Catchup,{balls}),/2 boundaries/);
  assert.match(render(History,{picks:[{over:2,points:null}]}),/Awaiting over 2/);
});

test('extras advance runs without advancing the graph, wickets retain their markers',()=>{
  const path=series([{balls:['Nb','Wd',1,4,'W',0,2,0]}]);
  assert.deepEqual(path[2],{legal:0,runs:2,wicket:false});
  assert.deepEqual(path[5],{legal:3,runs:7,wicket:true});
  assert.deepEqual(path.at(-1),{legal:6,runs:9,wicket:false});
});

test('chase compares both innings at the same legal ball and renders a final result',t=>{
  const db=openStore(':memory:');
  t.after(()=>db.close());
  for(const x of [...Array(60).fill(1),4,'Wd',2])db.deliver(x);
  const graph=render(RunGraph,{s:db.state()});
  assert.match(graph,/5 runs ahead/);
  assert.equal(graph.match(/<polyline/g).length,2);
  for(let n=0;n<9;n++)db.deliver(6);
  assert.match(render(OnField,{s:db.state()}),/Australia won by 10 wickets/);
});

test('over review handles a maiden, a wicket and a chase won on a wide',t=>{
  const db=openStore(':memory:');
  t.after(()=>db.close());
  for(const x of [...Array(6).fill(0),'W',...Array(53).fill(0)])db.deliver(x);
  const first=render(Hero,{s:db.state(),status:'Live'});
  assert.match(first,/Over 1, 0 runs, 0 wickets/);
  assert.match(first,/Over 2, 0 runs, 1 wicket"/);
  assert.doesNotMatch(first,/NaN|Infinity/);
  db.deliver('Wd');
  const final=render(Hero,{s:db.state(),status:'Live'});
  assert.match(final,/Over 1, 1 run, 0 wickets/);
  assert.match(final,/aria-label="Wide"/);
  assert.doesNotMatch(final,/emptyball/);
});
