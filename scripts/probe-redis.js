import {once} from 'node:events';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createApp} from '../server/app.js';
import {createGateway} from '../server/gateway.js';
import {publisher} from '../server/bus.js';
import {probe} from './probe.js';

const url=process.env.REDIS_URL;
if(!url)throw Error('Set REDIS_URL to a dedicated test server.');
const channel='krikbuzz:test:'+randomUUID();
const root=await mkdtemp(join(tmpdir(),'krikbuzz-redis-')),path=join(root,'test.sqlite');
const bus=publisher(url,channel);
let primary,secondary;
async function listen(app){
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  return 'http://127.0.0.1:'+app.server.address().port;
}
try{
  primary=await createApp({path,interval:0,publisher:bus});
  const base=await listen(primary);
  for(let i=0;i<100&&!bus.ready();i++)await wait(100);
  assert(bus.ready(),'Redis not connected');
  secondary=await createGateway({path,url,channel});
  const gateway=await listen(secondary);
  let count=0;
  const report=await probe(base,{
    open:address=>new WebSocket(count++%2?address.replace(base.slice(4),gateway.slice(4)):address),
    advance:()=>primary.tick(1),timeout:5000,
  });
  assert(report.maxMs<1000);
  const seq=primary.store.state().seq;
  const ws=new WebSocket(gateway.replace('http','ws')+'/ws?matchId=demo&view=scorecard&since='+(seq-3));
  const frames=[];
  ws.on('message',data=>frames.push(JSON.parse(data)));
  for(let n=0;n<100&&frames.length<4;n++)await wait(20);
  assert.deepEqual(frames.map(x=>x.seq??x.match.seq),[seq-2,seq-1,seq,seq]);
  assert.equal(frames.at(-1).type,'sync');
  const post=(route,body,token)=>fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  const {token}=await (await post('auth/signup',{email:'redis@example.test',name:'Tester',password:randomUUID()})).json();
  const result=await post('matches/demo/chat',{text:'What a shot!'},token);
  assert.equal(result.status,201);
  for(let n=0;n<100&&frames.length<5;n++)await wait(20);
  assert.equal(frames.at(-1).type,'chat');
  ws.terminate();
  console.log('25 clients per hub, ordered replay, browser sync and fan chat passed.',report);
}finally{
  await secondary?.close();
  if(primary)await primary.close();else bus.close();
  await rm(root,{recursive:true,force:true});
}
