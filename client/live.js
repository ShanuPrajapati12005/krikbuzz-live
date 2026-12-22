import { useEffect, useState } from 'react';
import { classifyDelivery, createReplay, reduceLive } from './replay.js';

export const matchId=new URLSearchParams(globalThis.location?.search).get('match')==='rivals'?'rivals':'demo';
export const base='/api/matches/'+matchId;
const cacheKey=matchId==='demo'?'score':'score-'+matchId;
export async function api(path, body) {
  const token=localStorage.getItem('token');
  const res=await fetch(path,{
    method:body?'POST':'GET',
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(/\/(ask|chat|catchup)$/.test(path)&&body?17000:9000),
  });
  const data=await res.json();
  if(token!==localStorage.getItem('token') && /\/(auth|account|profile|predictions|admin|chat)\b/.test(path))throw new Error('Account changed.');
  if(res.status===401&&token&&!/^\/api\/auth\/(login|signup|recover)$/.test(path)){
    localStorage.removeItem('token');
    window.dispatchEvent(new Event('session-expired'));
  }
  if(!res.ok) {
    const error=new Error(data.error||'Something went wrong. Please retry.');
    error.status=res.status;
    throw error;
  }
  return data;
}

function cached() {
  try{
    const saved=JSON.parse(localStorage.getItem(cacheKey));
    if(saved?.match?.id===matchId && Number.isSafeInteger(saved.match.seq)
      && Array.isArray(saved.balls) && saved.balls.at(-1)?.seq===saved.match.seq) return saved;
  }catch{}
  return null;
}
function notifyWicket(ball) {
  if (localStorage.getItem('alerts')!=='on'||window.Notification?.permission!=='granted')return;
  const options={body:ball.commentary,icon:'/icon.svg',tag:'wicket-'+ball.seq};
  navigator.serviceWorker?.ready.then(r=>r.showNotification('Wicket · '+ball.team+' '+ball.score.runs+'/'+ball.score.wickets,options)).catch(()=>{});
}

export function useLive() {
  const [data,setData]=useState(cached);
  const [status,setStatus]=useState('Connecting');
  const [caught,setCaught]=useState(null);
  useEffect(()=>{
    let done=false, socket, retry, watchdog, retryDelay=500, generation=0;
    let current=cached();
    function publish(state) {
      current=state;
      setData(state);
    }
    function disconnect() {
      generation++;
      clearTimeout(retry);
      clearTimeout(watchdog);
      socket?.close();
      socket=null;
    }
    function retryLater() {
      disconnect();
      if(done) return;
      setStatus(navigator.onLine?'Reconnecting':'Offline');
      if(navigator.onLine) {
        retry=setTimeout(connect,retryDelay+Math.random()*150);
        retryDelay=Math.min(8000,retryDelay*2);
      }
    }
    async function connect() {
      disconnect();
      if(done) return;
      if(!navigator.onLine){setStatus('Offline');return;}
      const id=generation;
      const valid=()=>!done&&id===generation;
      const arm=()=>{
        clearTimeout(watchdog);
        watchdog=setTimeout(()=>{if(valid())retryLater();},10000);
      };
      try {
        if (!current) {
          const fresh=await api(base);
          if(!valid())return;
          publish(fresh);
        }
        // Commit the replay to the screen only when every sequence has arrived.
        // A second disconnect halfway through starts again at the last displayed ball.
        const replay=createReplay(current);
        let syncing=true;
        const scheme=location.protocol==='https:'?'wss://':'ws://';
        const ws=new WebSocket(scheme+location.host+'/ws?matchId='+matchId+'&view=scorecard&since='+replay.cursor);
        socket=ws;
        arm();
        ws.onopen=()=>{if(valid())setStatus('Syncing');};
        ws.onmessage=event=>{
          if(!valid())return;
          try {
            const frame=JSON.parse(event.data);
            if(syncing) {
              if(frame.type==='ball'){
                if(replay.receive(frame)==='gap')return retryLater();
                arm();
                return;
              }
              const result=replay.finish(frame);
              publish(result.data);
              setCaught(result.recovered);
              syncing=false;
              retryDelay=500;
              setStatus('Live');
              arm();
              return;
            }
            if(frame.type==='ball') {
              const kind=classifyDelivery(current.match.seq,frame.seq);
              if(kind==='duplicate')return;
              if(kind==='gap'||frame.match?.seq!==frame.seq)return retryLater();
              arm();
              if(frame.wicket&&matchId==='demo')notifyWicket(frame);
            }
            publish(reduceLive(current,frame));
          } catch {retryLater();}
        };
        ws.onclose=async()=>{
          if(!valid())return;
          // A reset database can invalidate a persisted cursor.
          if(syncing && navigator.onLine) {
            try {
              const fresh=await api(base);
              if(!valid())return;
              if(fresh.match.seq<current.match.seq)publish(fresh);
            }catch{}
          }
          if(valid())retryLater();
        };
      }catch {if(valid())retryLater();}
    }
    window.addEventListener('online',connect);
    window.addEventListener('offline',retryLater);
    connect();
    return ()=>{
      done=true;
      disconnect();
      window.removeEventListener('online',connect);
      window.removeEventListener('offline',retryLater);
    };
  },[]);
  useEffect(()=>{
    if(data)try{
      localStorage.setItem(cacheKey,JSON.stringify({...data,chat:[],leaderboard:[]}));
    }catch{}
  },[data]);
  useEffect(()=>{
    if(caught){
      const timer=setTimeout(()=>setCaught(null),9000);
      return ()=>clearTimeout(timer);
    }
  },[caught]);
  return {data,status,caught};
}
