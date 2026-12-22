import {fixtures} from '../server/fixtures.js';
import {useEffect,useState} from 'react';
import {Activity,Play,ShieldCheck,LogOut} from 'lucide-react';
import {api,base} from './live.js';

export function Admin({data,live,signOut}) {
  const [stats,setStats]=useState(null),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[receipt,setReceipt]=useState('');
  const s=data?.match;
  useEffect(()=>{
    if(!live)return;
    let active=true,timer;
    async function refresh(){
      try{
        const next=await api(base+'/admin');
        if(active){setStats(next);setError('');}
      }catch(e){if(active)setError(e.message);}
      if(active)timer=setTimeout(refresh,3000);
    }
    refresh();
    return ()=>{active=false;clearTimeout(timer);};
  },[live,s?.nextOver?.over,s?.innings,s?.round]);
  async function simulate(){
    setBusy(true);setReceipt('');
    try{
      const {ball}=await api(base+'/simulate',{});
      setReceipt('Sent ball #'+ball.seq+' · '+ball.team+' '+ball.score.runs+'/'+ball.score.wickets);
    }catch(e){setReceipt(e.message);}finally{setBusy(false);}
  }
  async function review(action,id){
    setBusy(true);
    try{
      if(action==='remove')await api(base+'/admin/remove',{id});
      else await api(base+'/admin/moderate',{action,id});
      setStats(await api(base+'/admin'));
      setReceipt('Moderation updated.');
    }catch(e){setReceipt(e.message);}finally{setBusy(false);}
  }
  const ai=stats?.ai;
  const total=stats&&Object.values(stats.votes).reduce((a,b)=>a+b,0);
  return <section className="desk">
    <h2><ShieldCheck/>Admin panel</h2>
    {s&&<div className="desk-score">
      <div className="row"><span>{live?'Live':'Updates paused'} · Match {s.round}</span><span>Ball #{s.seq}</span></div>
      <strong>{s.team} {s.runs}/{s.wickets}</strong> ({s.overs} ov)
      <p>{data.balls.at(-1)?.commentary||'Waiting for the first ball.'}</p>
    </div>}
    {error?<p role="alert" className="error">{error}</p>:!live?<p role="status">Waiting for live updates…</p>:!stats?<p role="status">Loading match data…</p>:<>
      <div className="row"><span>Connected on this server</span><b>{stats.watching}</b></div>
      <div className="row"><span>Simulator</span><b>{stats.interval?'Every '+stats.interval/1000+'s':'Manual'}</b></div>
      <div className="row"><span>AI provider</span><b>{!ai.configured?'Local rules':ai.lastError?'Fallback active':ai.successes?'Gemini':'Awaiting response'}</b></div>
      {ai.configured&&<small>{ai.model} · {ai.successes} successful · {ai.errors} failed · {ai.skipped} skipped</small>}
      {ai.failedTasks.map(task=><small key={task}>{task} · {ai.reasons[task]}</small>)}
      {stats.next?<div className="votes">
        <div className="row"><b>{fixtures[s.id][stats.next.innings-1]} · Over {stats.next.over}</b><span>{total} {total===1?'pick':'picks'}</span></div>
        {Object.entries(stats.votes).map(([bucket,n])=><div key={bucket}><span>{bucket}</span>
          <meter aria-label={bucket+' runs'} value={n} max={total||1}/><b>{n}</b></div>)}
      </div>:<p>No open over.</p>}
    </>}
    <button className="primary" onClick={simulate} disabled={!stats||!live||busy||!!error}>
      {busy?<><Activity size={16}/>Sending…</>:<><Play size={16}/>Simulate one ball</>}
    </button>
    <small role="status">{receipt||'Adds a random delivery to the live match for everyone.'}</small>
    {stats&&<details className="review-chat">
      <summary>Chat reports ({stats.reports.length}) · Blocked ({stats.blocked.length})</summary>
      {!stats.reports.length&&!stats.blocked.length&&<p>No open reports or chat blocks.</p>}
      {stats.reports.map(r=><div className="update" key={r.id}>
        <b>{r.name} · {r.total} reports</b><p>{r.text}</p>
        <div className="msg-tools">
          <button disabled={busy} onClick={()=>review('dismiss',r.id)}>Dismiss</button>
          <button disabled={busy} onClick={()=>review('remove',r.id)}>Remove</button>
          {r.role==='fan'&&<button disabled={busy} onClick={()=>review('block',r.id)}>Remove &amp; block chat</button>}
        </div>
      </div>)}
      {stats.blocked.map(r=><div className="row update" key={r.userId}><b>{r.name}</b>
        <button className="textbtn" disabled={busy} onClick={()=>review('unblock',r.userId)}>Unblock chat</button></div>)}
    </details>}
    <button className="more" onClick={signOut}><LogOut size={16}/>Sign out</button>
  </section>;
}
