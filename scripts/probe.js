import { WebSocket } from 'ws';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

export async function probe(base, {count=50, rounds=5, advance, timeout=30000, getSeq, open=address=>new WebSocket(address)}={}) {
  const current=getSeq ?? (async()=> (await (await fetch(base+'/api/matches')).json()).matches[0].seq);
  const since=await current();
  const address=base.replace(/^http/,'ws')+'/ws?matchId=demo&since=';
  const sockets=[];
  let failure;
  const awaitFor = async predicate=>{
    const deadline=Date.now()+timeout;
    while (!predicate()) {
      if (failure) throw failure;
      assert(Date.now()<deadline,'Timeout waiting for WebSocket deliveries');
      await sleep(10);
    }
  };
  function connect(from) {
    const ws=open(address+from);
    const client={ws,seq:from,received:[]};
    sockets.push(client);
    ws.on('error',err=>failure=err);
    ws.on('message',raw=>{
      const b=JSON.parse(raw);
      if(b.type!=='ball') return;
      if(b.seq!==client.seq+1) failure=Error('Gap or duplicate after '+client.seq+', got '+b.seq);
      client.seq=b.seq;
      client.received.push({seq:b.seq,latency:Date.now()-b.ts});
    });
    return client;
  }
  try {
    const clients=[];
    for(let i=0;i<count;i++) {
      const c=connect(since);
      clients.push(c);
      // Named pipes on Windows have a small pending connection backlog.
      if(getSeq) await awaitFor(()=>c.ws.readyState===1);
    }
    await awaitFor(()=>clients.every(c=>c.ws.readyState===1));
    const start=await current();
    for(let i=1;i<=rounds;i++){
      if(advance) advance();
      await awaitFor(()=>clients.every(c=>c.seq>=start+i));
    }
    const samples=clients.flatMap(c=>c.received.filter(x=>x.seq>start&&x.seq<=start+rounds).map(x=>x.latency)).sort((a,b)=>a-b);
    assert.equal(samples.length,count*rounds);
    const first=clients[0];
    first.ws.terminate();
    const missedFrom=first.seq;
    if(advance){advance();advance();advance();}
    await awaitFor(()=>clients[1].seq>=missedFrom+3);
    const replay=connect(missedFrom);
    await awaitFor(()=>replay.seq>=missedFrom+3);
    if(advance) advance();
    await awaitFor(()=>replay.seq>=missedFrom+4);
    if(failure) throw failure;
    return {clients:count,deliveries:samples.length,p95Ms:samples[Math.ceil(samples.length*.95)-1],maxMs:samples.at(-1),minMs:samples[0],replayedAtLeast:3,continuedLive:true};
  } finally {for (const {ws} of sockets) ws.terminate();}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=await probe(process.argv[2]||'http://127.0.0.1:3000');
  console.log(report);
  assert(report.minMs>=0 && report.maxMs<1000,'Check latency and clock skew between probe and server');
}
