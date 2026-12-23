import {useState,useEffect} from 'react';
import {ArrowLeft,ArrowRight,CalendarDays,ChevronRight,Heart,Flame,HandMetal,Award} from 'lucide-react';
import {api,base,matchId} from './live.js';
import {teamName,fixtures,resultText} from '../server/fixtures.js';
import {Flag} from './Flag.jsx';

export function useSchedule(online){
  const [schedule,save]=useState(null);
  useEffect(()=>{
    let active=true,timer;
    async function refresh(){
      try{
        const data=await api('/api/schedule');
        if(active)save(data);
      }catch{if(active)save(false);}
      if(active)timer=setTimeout(refresh,5500);
    }
    if(online)refresh();
    return ()=>{active=false;clearTimeout(timer);};
  },[online]);
  return online?schedule:false;
}
const link=id=>window.location.pathname+(id==='demo'?'':'?match='+id);
const label=id=>fixtures[id].map(t=>teamName[t]).join(' vs ');
export function MatchStrip({schedule,s,open}){
  return <div className="strip">
    <div className="wrap strip-row">
      {Object.entries(fixtures).map(([id,[a,b]])=>{
        const m=id===s.id?s:schedule?.live?.find(x=>x.id===id);
        return <a key={id} href={link(id)} aria-current={s.id===id?'page':undefined}
          title={label(id)} onClick={e=>{if(s.id===id){e.preventDefault();open('matches');}}}>
          <Flag code={a}/><b>{a}</b><span>vs</span><Flag code={b}/><b>{b}</b>
          {m&&<small>{m.team} {m.runs}/{m.wickets} <span>({m.overs})</span></small>}
        </a>;
      })}
      <button onClick={()=>open('matches')} aria-label="All matches"><CalendarDays size={16}/><span>All </span>matches<ChevronRight size={14}/></button>
    </div>
  </div>;
}
function result(r){
  return resultText({...r.second,team:fixtures[r.id][1],opponent:fixtures[r.id][0],first:r.first});
}
export function Matches({schedule,s,close,favourite}){
  const [page,select]=useState('Live'),[picked,choose]=useState(null),[archive,save]=useState(null);
  useEffect(()=>{
    if(!picked)return;
    let active=true;
    api('/api/matches/'+picked.id+'/rounds/'+picked.round).then(r=>{if(active)save(r);}).catch(()=>{if(active)save(false);});
    return ()=>{active=false;};
  },[picked]);
  if(picked)return <section className="match-list">
    <button className="textbtn back" onClick={()=>{choose(null);save(null);}}><ArrowLeft size={16}/>All results</button>
    <h2>{label(picked.id)}</h2><b>Match {picked.round} · {result(picked)}</b>
    {archive?<><p>{archive.summary.title}</p>
      <h3>Match highlights</h3>
      {archive.summary.highlights.map(h=><p className="highlight" key={h.seq}><b>{h.label}</b>{h.text}</p>)}
      <details><summary>All {archive.balls.length} deliveries</summary>
        {archive.balls.map(b=><p className="highlight" key={b.seq}><b>{b.team} {b.label}</b>{b.commentary}</p>)}
      </details></>:<p>{archive===false?'Result unavailable. Please retry.':'Loading scorecard…'}</p>}
  </section>;
  return <section className="match-list">
    <h2><CalendarDays size={20}/>Matches</h2><small>Simulated T10 series · Six legal balls per over</small>
    <div className="switch">{['Live','Upcoming','Results'].map(t=><button key={t} aria-pressed={page===t} onClick={()=>select(t)}>{t}</button>)}</div>
    {!schedule?<p role="status">{schedule===false?'Connect to see the match list.':'Loading matches…'}</p>:page==='Results'?<>
      {!schedule.results.length&&<p>No results yet. The first completed chase will appear here.</p>}
      {schedule.results.map(r=><button key={r.id+r.round} className="fixture" onClick={()=>choose(r)}>
        <small>Match {r.round} · {new Date(r.ts).toLocaleString('en-IN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}</small>
        {fixtures[r.id].map((code,i)=>{const team=i?r.second:r.first;return <span key={code}><Flag code={code}/>{teamName[code]}<b>{team.runs}/{team.wickets} ({team.overs})</b></span>;})}
        <strong>{result(r)}<ChevronRight size={16}/></strong>
      </button>)}
    </>:[...schedule.live].sort((a,b)=>Number(fixtures[b.id].includes(favourite))-Number(fixtures[a.id].includes(favourite))).map(other=>{
      const m=other.id===s.id?s:other;
      const live=page==='Live';
      return <a key={m.id} className="fixture" href={link(m.id)} onClick={e=>{if(s.id===m.id){e.preventDefault();close();}}}>
        <small>{fixtures[m.id].includes(favourite)&&'★ '}{live?'Live':'Up next'} · Match {m.round+(live?0:1)}</small>
        {fixtures[m.id].map(code=><span key={code}><Flag code={code}/>{teamName[code]}
          {live&&<b>{code===m.team?m.runs+'/'+m.wickets+' ('+m.overs+')':m.first?m.first.runs+'/'+m.first.wickets:m.target?(m.target-1)+' runs':'Yet to bat'}</b>}
        </span>)}
        <strong>{live?m.id===s.id?'Back to match':'Watch match':'Follows match '+m.round+' · Open series'}<ArrowRight size={16}/></strong>
      </a>;
    })}
  </section>;
}
export function Crowd({data,user,open,live}){
  const s=data.match;
  const [error,fail]=useState(''),[busy,set]=useState(false);
  const votes=data.support?.votes??{}, reactions=data.support?.reactions??{};
  async function respond(body){
    if(!user){open('signin');return;}
    set(true);fail('');
    try{await api(base+'/support',{round:s.round,...body});}
    catch(e){fail(e.message);}finally{set(false);}
  }
  return <div className="crowd">
    <div className="row"><b>Who are you backing?</b><small>Fan poll</small></div>
    <div className="fan-poll">{fixtures[s.id].map(code=><button key={code} disabled={busy||!live} onClick={()=>respond({choice:code})}>
      <Flag code={code}/>{code}<b>{votes[code]||0}</b></button>)}</div>
    <div className="emotes"><small>Ball {data.balls.at(-1)?.label}</small>
      {[[HandMetal,'clap','Cheer'],[Flame,'fire','Fire'],[Heart,'heart','Love']].map(([Icon,kind,name])=>
        <button key={kind} title={name} aria-label={name+' '+(reactions[kind]||0)} disabled={busy||!live} onClick={()=>respond({seq:s.seq,kind})}><Icon size={16}/>{reactions[kind]||0}</button>)}
    </div>
    {error&&<small role="alert">{error}</small>}
  </div>;
}
export function Profile({seq}){
  const [stats,save]=useState(null);
  useEffect(()=>{
    let active=true;
    api(base+'/profile').then(x=>{if(active)save(x);}).catch(()=>{if(active)save(false);});
    return ()=>{active=false;};
  },[seq]);
  if(!stats)return <p>{stats===false?'Profile unavailable.':'Loading picks…'}</p>;
  const awards=[stats.exact>=1&&'First exact pick',stats.best>=3&&'Three in a row',stats.played>=10&&'Ten overs played',stats.points>=100&&'Century club'].filter(Boolean);
  return <section><h3>{fixtures[matchId].join(' vs ')} · My predictions</h3>
    <p className="standing">Rank {stats.rank?'#'+stats.rank:'–'} · {stats.played?Math.round(stats.exact*100/stats.played)+'% exact':'No picks scored'}<br/>Last 7 days · {stats.week?'#'+stats.week.rank+' · '+stats.week.points+' pts':'No picks scored'}</p>
    <div className="numbers">{[['Points',stats.points],['Exact',stats.exact+'/'+stats.played],['Streak',stats.streak],['Best',stats.best]].map(([label,v])=><div key={label}><small>{label}</small><b>{v}</b></div>)}</div>
    {!!stats.recent.length&&<details className="record"><summary>Recent picks</summary>{stats.recent.map(p=><div key={[p.round,p.innings,p.over].join('-')}><span>#{p.round} · {fixtures[matchId][p.innings-1]} {p.over}</span><span>{p.bucket} → {p.actual??'…'}</span><b>{p.points===null?'Locked':'+'+p.points+' pts'}</b></div>)}</details>}
    {awards.length?awards.map(title=><div className="award" key={title}><Award size={17}/>{title}</div>):<p>Get an exact pick to unlock your first badge.</p>}
  </section>;
}
