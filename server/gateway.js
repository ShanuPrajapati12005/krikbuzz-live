import {fixtures} from './fixtures.js';
// Second WebSocket hub on the same machine. HTTP writes and simulation stay on the primary.
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {openStore} from './store.js';
import {createHub,publicMatch} from './hub.js';
import {subscribe} from './bus.js';

export async function createGateway({path,url,channel='krikbuzz:demo'}){
  if(!url||!path||path===':memory:')throw Error('A shared DB_PATH and REDIS_URL are required.');
  const store=openStore(path,true);
  const server=createServer((req,res)=>{
    res.setHeader('content-type','application/json');
    if(req.url!=='/api/health'){res.writeHead(404).end('{}');return;}
    res.writeHead(bus.ready()?200:503).end(JSON.stringify({status:bus.ready()?'ok':'reconnecting'}));
  });
  const state=m=>({match:publicMatch(m.state()),chat:m.messages(),support:m.support(),
    leaderboard:m.leaders(),recap:m.recap(),watching:hub.count(m.id)});
  const hub=createHub(server,store,state,{available:()=>bus.ready()});
  const bus=subscribe(url,channel,hub.broadcast,()=>hub.resync());
  await bus.start();
  // Catch a lost final publish even if no later ball arrives to expose the gap.
  const previous=new Map(Object.keys(fixtures).map(id=>[id,store.forMatch(id).state().seq]));
  const watch=setInterval(()=>{
    for(const [id,seq] of previous){
      if(hub.count(id))hub.resync(seq,id);
      previous.set(id,store.forMatch(id).state().seq);
    }
  },400);
  watch.unref();
  return {server,close:async()=>{
    clearInterval(watch);bus.close();hub.close();
    await new Promise(resolve=>server.close(resolve));
    store.close();
  }};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const gateway=await createGateway({path:process.env.DB_PATH||'data/krikbuzz.sqlite',url:process.env.REDIS_URL,channel:process.env.REDIS_CHANNEL});
  gateway.server.listen(Number(process.env.GATEWAY_PORT||3001),process.env.HOST||'127.0.0.1');
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await gateway.close();process.exit(0);});
}
