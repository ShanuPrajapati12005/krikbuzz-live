import { WebSocketServer, WebSocket } from 'ws';
import { check } from './store.js';
import { market } from './game.js';

export function cursor(value) {
  check(value === undefined || value === null || (typeof value==='string' && /^\d+$/.test(value) && Number.isSafeInteger(+value)),400,'Invalid sequence number.');
  return Number(value || 0);
}
export function publicMatch(s) { return {...s, nextOver:market(s)}; }

export function createHub(server,store,screenState,{publish,available=()=>true}={}) {
  const hub = new WebSocketServer({noServer:true, maxPayload:2048, perMessageDeflate:false});
  const ready = ws=>ws.readyState===WebSocket.OPEN;
  server.on('upgrade',(request,socket,head)=>{
    if(!available()){socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');return;}
    let since,wantsSync,match;
    try {
      const url = new URL(request.url,'http://localhost');
      match=store.forMatch(url.searchParams.get('matchId'));
      check(url.pathname==='/ws' && match,404,'Unknown match');
      since = cursor(url.searchParams.get('since'));
      wantsSync = url.searchParams.get('view') === 'scorecard';
      check(since<=match.state().seq,400,'Invalid cursor');
    } catch {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }
    hub.handleUpgrade(request,socket,head,ws=>{
      ws.matchId=match.id;
      ws.alive = true;
      ws.on('error',()=>ws.terminate());
      ws.on('pong',()=>{ws.alive=true;});
      ws.cursor = since;
      ws.replaying = true;
      const pump = ()=>{
        if (!ready(ws)) return;
        if (ws.bufferedAmount > 512*1024) { setTimeout(pump,30).unref(); return; }
        const {rows:pending,sync}=match.replayPage(ws.cursor,wantsSync?()=>screenState(match):null);
        if (!pending.length) {
          // This transition has no await. A live tick cannot slip between reading the log and switching modes.
          // The optional browser-only marker contains the authoritative state at this exact cursor.
          // Standard /ws consumers keep receiving just the original messages.
          if (sync) ws.send(JSON.stringify({type:'sync', ...sync}));
          ws.replaying=false;
          return;
        }
        for (const b of pending) {
          ws.send(JSON.stringify(b));
          ws.cursor = b.seq;
        }
        setImmediate(pump);
      };
      pump();
    });
  });
  function broadcast(message) {
    const data = JSON.stringify(message);
    publish?.(data);
    for (const ws of hub.clients) {
      if (ws.matchId!==message.matchId || !ready(ws) || ws.replaying) continue;
      if (ws.bufferedAmount > 1024*1024) {ws.terminate(); continue;}
      if (message.type==='ball') {
        if (ws.cursor>=message.seq) continue;
        if (ws.cursor+1!==message.seq) { ws.close(1013,'Reconnect for replay'); continue; }
        ws.cursor=message.seq;
      }
      ws.send(data);
    }
  }
  const ping = setInterval(()=>{
    for (const ws of hub.clients) {
      if (!ws.alive) {ws.terminate();continue;}
      ws.alive=false; ws.ping();
    }
  },20000);
  ping.unref();
  // A disconnected subscriber cannot serve live sockets. Reconnect through the log.
  function resync(through=Infinity,id) {
    for(const ws of hub.clients) if(ready(ws)&&(!id||id===ws.matchId)&&(through===Infinity||(!ws.replaying&&ws.cursor<through)))ws.close(1013,'Reconnect for replay');
  }
  return {broadcast,resync,count:id=>id?[...hub.clients].filter(ws=>ws.matchId===id).length:hub.clients.size, close(){
    clearInterval(ping);
    for (const ws of hub.clients) ws.terminate();
    hub.close();
  }};
}
