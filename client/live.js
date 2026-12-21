import {useEffect,useState} from 'react';
export const base='/api/matches/demo';
export async function api(path,body) {
  const token=localStorage.getItem('token');
  const res=await fetch(path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(9000)});
  const data=await res.json();
  if(!res.ok) throw new Error(data.error||'Something went wrong. Please retry.');
  return data;
}
function cached() {
  try{return JSON.parse(localStorage.getItem('score'));}catch{return null;}
}
function notifyWicket(ball) {
  if (localStorage.getItem('alerts')!=='on'||window.Notification?.permission!=='granted')return;
  const options={body:ball.commentary,icon:'/icon.svg',tag:'wicket-'+ball.seq};
  navigator.serviceWorker?.ready.then(r=>r.showNotification('Wicket · '+ball.team+' '+ball.score.runs+'/'+ball.score.wickets,options)).catch(()=>{});
}
export function useLive() {
  const [data,setData]=useState(cached), [status,setStatus]=useState('Connecting'), [caught,setCaught]=useState(0);
  useEffect(()=>{
    let done=false,ws,retry,refresh,backoff=600,last=0,missed=0,lastSeen=Date.now(),connecting=false;
    const initial=cached();
    async function snapshot(first=false) {
      const fresh=await api(base);
      if(done)return;
      if(first) last=fresh.match.seq;
      setData(prev=>!prev||first||fresh.match.seq>=prev.match.seq?fresh:prev);
    }
    async function connect(){
      if(done||connecting)return;
      connecting=true;
      clearTimeout(retry);
      if(!last) {
        try {await snapshot(true);}
        catch {if(!done) reconnect();return;}
        if (initial?.match.seq>0 && last>initial.match.seq) setCaught(last-initial.match.seq);
      }
      if(done)return;
      ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws?matchId=demo&since='+last);
      ws.onopen=()=>{
        lastSeen=Date.now();backoff=600;setStatus('Live');
        // Refresh chat, picks and scorecard even on a short disconnect between two deliveries.
        snapshot().catch(()=>{});
      };
      ws.onmessage=event=>{
        const b=JSON.parse(event.data);
        if(b.type==='ball') {
          lastSeen=Date.now();
          if (b.seq<=last) return;
          if (b.seq!==last+1) {ws.close();return;}
          last=b.seq;
          if (!b.match) {
            missed++;
            clearTimeout(refresh);
            refresh=setTimeout(()=>{setCaught(missed);missed=0;snapshot().catch(()=>{});},100);
          } else {
            if (b.wicket) notifyWicket(b);
            const {match,...ball}=b;
            setData(prev=>prev.match.seq>=b.seq?prev:{...prev,match,balls:[...prev.balls,ball].slice(-80)});
            if (b.overEnd) snapshot().catch(()=>{});
          }
        } else if(b.type==='chat') {
          setData(p=>p.chat.some(x=>x.id===b.id)?p:{...p,chat:[...p.chat,b].slice(-50)});
        } else if(b.type==='commentary'){
          setData(p=>({...p,balls:p.balls.map(x=>x.seq===b.seq?{...x,commentary:b.commentary,source:b.source}:x)}));
        } else if(b.type==='summary') setData(p=>({...p,recap:b.recap}));
      };
      ws.onclose=()=>{if(!done) reconnect();};
    }
    function reconnect(){
      connecting=false;
      setStatus(navigator.onLine?'Reconnecting':'Offline');
      clearTimeout(retry);
      retry=setTimeout(connect,backoff);
      backoff=Math.min(8000,backoff*2);
    }
    function online(){
      if(!ws||ws.readyState===WebSocket.CLOSED)connect();
    }
    function offline(){setStatus('Offline');ws?.close();}
    const monitor=setInterval(()=>{if(ws?.readyState===1 && Date.now()-lastSeen>10000)ws.close();},4000);
    window.addEventListener('online',online);window.addEventListener('offline',offline);
    connect();
    return ()=>{done=true;clearInterval(monitor);clearTimeout(retry);clearTimeout(refresh);ws?.close();window.removeEventListener('online',online);window.removeEventListener('offline',offline);};
  },[]);
  useEffect(()=>{
    if(data)try{localStorage.setItem('score',JSON.stringify({...data,chat:[],leaderboard:[]}));}catch{}
  },[data]);
  useEffect(()=>{if(caught){const timer=setTimeout(()=>setCaught(0),6500);return ()=>clearTimeout(timer);}},[caught]);
  return {data,status,caught};
}
