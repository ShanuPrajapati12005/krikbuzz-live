import {useEffect,useRef,useState} from 'react';
import {ChevronRight,ArrowLeft,Activity,Target} from 'lucide-react';
import {fixtures,teams,teamName} from '../server/fixtures.js';
import {api,base} from './live.js';
import {Flag} from './Flag.jsx';

const colors={0:'#d6e1f2',4:'#75d5ff',6:'#c8baff',W:'#ff697b',Wd:'#b7c8e5',Nb:'#b7c8e5'};
const ink=x=>colors[x]||'#fff';
const count=(n,unit)=>n+' '+unit+(n===1?'':'s');
function Chance({s,balls,review}){
  const [a,b]=fixtures[s.id];
  const series=balls.filter(x=>Number.isFinite(x.firstChance));
  if(!series.length)return <p className="note">Waiting for a tracked delivery.</p>;
  const last=series.at(-1).firstChance;
  let swing,change=0;
  for(let i=1;i<series.length;i++){
    const ball=series[i],prev=series[i-1];
    const delta=ball.firstChance-prev.firstChance;
    if(ball.tracking&&ball.seq===prev.seq+1&&Math.abs(delta)>Math.abs(change)){
      swing=ball;change=delta;
    }
  }
  const coords=series.map((x,i)=>[4+492*i/Math.max(1,series.length-1),98-.94*x.firstChance]);
  const lastSix=balls.filter(x=>x.innings===s.innings).slice(-6);
  const summary=count(lastSix.reduce((r,x)=>r+x.runs,0),'run')+' · '+count(lastSix.filter(x=>x.wicket).length,'wicket');
  return <section className="chance">
    <div className="row"><h2><Activity size={18}/>Win estimate</h2><small>Simulated T10</small></div>
    <div className="chance-values"><b><Flag code={a}/>{a} {last}%</b><b>{100-last}% {b}<Flag code={b}/></b></div>
    <div className="odds"><div style={{width:last+'%'}}/></div>
    {coords.length>1&&<svg role="img" aria-label={'Estimated win chance for '+teamName[a]+' from '+series[0].firstChance+'% to '+last+'%'} viewBox="0 0 500 104">
      <path d="M4 51H496" stroke="var(--border)" strokeDasharray="4 4"/>
      <polygon points={'4,102 '+coords.join(' ')+' 496,102'} fill="var(--brand)" opacity=".08"/>
      <polyline points={coords.join(' ')} stroke="var(--brand)" strokeWidth="2.8" strokeLinejoin="round" fill="none"/>
      {coords.map(([x,y],i)=>series[i].wicket||i===coords.length-1?<circle key={i} cx={x} cy={y} r="4" fill={series[i].wicket?'#e03255':'var(--brand)'}/>:null)}
    </svg>}
    <div className="row"><small>{a} chance · Dots in red mark wickets</small><small>Now</small></div>
    <div className="momentum"><b>Last {lastSix.length} {lastSix.length===1?'delivery':'deliveries'}</b><span>{summary}</span></div>
    {swing&&<div className="swing">
      <b>Biggest swing · {swing.team} {swing.label}</b>
      <p>{swing.commentary} {change>0?a:b} gained {count(Math.abs(change),'percentage point')}.</p>
      <button className="textbtn" onClick={()=>review(swing)}>View ball on pitch map <ChevronRight size={15}/></button>
    </div>}
    <details><summary>How is this estimated?</summary><p>We play out 600 possible finishes from the score, wickets and legal balls using the simulator’s scoring rules. A tie gives each team half a win. Both teams use the same odds for each ball. Estimates can change sharply in a short chase.</p></details>
  </section>;
}
function Wheel({rows,focus}){
  return <svg viewBox="0 0 320 320" role="img" aria-label={'Wagon wheel showing '+rows.length+' simulated scoring shots'}>
    <circle cx="160" cy="160" r="154" fill="#102953"/>
    {[141,116,91,66,41].map((r,i)=><circle key={r} cx="160" cy="160" r={r} fill={i%2?'#173765':'#1d4075'}/>)}
    <circle cx="160" cy="160" r="126" fill="none" stroke="#a6c1ee" strokeWidth="1.6"/>
    <ellipse cx="160" cy="160" rx="48" ry="64" stroke="#98c6fc" strokeDasharray="4 4" fill="none"/>
    {[0,45,90,135].map(a=><path key={a} d="M160 34V286" transform={'rotate('+a+' 160 160)'} stroke="#d4e8ff" opacity=".18"/>)}
    <rect x="152" y="138" width="16" height="44" rx="1" fill="#d2b988"/>
    <path d="M150 144h20m-20 32h20" stroke="#fff"/>
    {rows.map(b=>{
      const {angle,metres}=b.tracking.shot;
      const x=160+Math.sin(angle*Math.PI/180)*metres*1.68,y=160-Math.cos(angle*Math.PI/180)*metres*1.68;
      const active=b.seq===focus;
      return <g key={b.seq} opacity={active?1:.78}>
        <path d={'M160 160L'+x+' '+y} stroke={ink(b.outcome)} strokeWidth={active?3:1.7}/>
        <circle cx={x} cy={y} r={active?5:3} fill={ink(b.outcome)} stroke="#051b39"/>
      </g>;
    })}
    <circle cx="160" cy="160" r="4" fill="#fff"/>
  </svg>;
}
function Pitch({rows,focus}){
  return <svg viewBox="0 0 320 320" role="img" aria-label={'Pitch map of '+rows.length+' simulated deliveries, measured from the batting stumps'}>
    <rect x="12" y="5" width="296" height="310" rx="12" fill="#112e54"/>
    <rect x="86" y="20" width="148" height="280" rx="2" fill="#937552"/>
    {['Yorker','Full','Good','Short'].map((label,i)=>{
      const limits=[0,2,4,7,11],y=limits[i]*24,h=(limits[i+1]-limits[i])*24;
      return <g key={label}><rect x="86" y={284-y-h} width="148" height={h} fill={i%2?'#ceb88f':'#b19a71'}/>
        <text x="78" y={288-y-h/2} fill="white" fontSize="12" textAnchor="end">{label}</text>
        <text x="243" y={288-y-h/2} fill="white" fontSize="11">{limits[i]}–{limits[i+1]}m</text>
      </g>;
    })}
    <path d="M134 20V283M186 20V283" stroke="#fff" strokeDasharray="3 4" opacity=".7"/>
    <path d="M76 255H244 M86 284H234 M102 255V298 M218 255V298" stroke="white" strokeWidth="2"/>
    {[154,160,166].map(x=><circle key={x} cx={x} cy="284" r="2.6" fill="#30241c"/>)}
    {rows.map(b=><circle key={b.seq} cx={160+b.tracking.line*48} cy={284-b.tracking.length*24} r={b.seq===focus?6:4} fill={ink(b.outcome)} stroke="#102342" strokeWidth={b.seq===focus?2:1}/>)}
  </svg>;
}
export function Analysis({s,balls}){
  const [pitch,showPitch]=useState(false),[player,select]=useState(''),[chosen,pick]=useState(null);
  const [first,viewFirst]=useState(false);
  const map=useRef(null);
  function review(ball){
    select('');pick(ball.seq);showPitch(true);viewFirst(ball.innings===1);
    requestAnimationFrame(()=>{map.current?.focus({preventScroll:true});map.current?.scrollIntoView({block:'center'});});
  }
  const innings=first&&s.first?1:s.innings;
  const tracked=balls.filter(x=>x.innings===innings&&x.tracking&&(pitch||x.tracking.shot));
  const key=pitch?'bowler':'batter';
  const names=[...new Set(tracked.map(x=>x[key]))];
  const filter=names.includes(player)?player:'';
  const rows=tracked.filter(x=>!filter||x[key]===filter);
  const selected=rows.find(x=>x.seq===chosen)??rows.at(-1);
  const reset=()=>{pick(null);select('');};
  return <>
    <Chance s={s} balls={balls} review={review}/>
    <section className="tracking" ref={map} tabIndex={-1} aria-label="Ball tracking">
      <div className="row"><h2><Target size={18}/>Ball tracking</h2>
        {s.first&&<button className="textbtn" onClick={()=>{viewFirst(!first);reset();}}>View {first?s.team:s.opponent} innings</button>}</div>
      <div className="switch">{['Wagon wheel','Pitch map'].map((name,i)=><button key={name} aria-pressed={pitch===!!i} onClick={()=>{showPitch(!!i);reset();}}>{name}</button>)}</div>
      <div className="map-content">
        {pitch?<Pitch rows={rows} focus={selected?.seq}/>:<Wheel rows={rows} focus={selected?.seq}/>}
        <div>
          <b>{fixtures[s.id][innings-1]} · {rows.length} {pitch?'deliveries':'scoring shots'}</b>
          <select aria-label={pitch?'Filter by bowler':'Filter by batter'} value={filter} onChange={e=>{select(e.target.value);pick(null);}}>
            <option value="">All {pitch?'bowlers':'batters'}</option>{names.map(n=><option key={n}>{n}</option>)}
          </select>
          {selected?<><label>Highlight a delivery<select value={rows.some(x=>x.seq===chosen)?chosen:''} onChange={e=>pick(Number(e.target.value))}>
            <option value="">Latest</option>{[...rows].reverse().map(b=><option key={b.seq} value={b.seq}>{b.label} · {b.outcome} · {b.batter}</option>)}
          </select></label>
          <b>{selected.label} · {selected.bowler} to {selected.batter}</b>
          <p>{pitch?selected.tracking.length.toFixed(1)+' m from the stumps · '+Math.abs(selected.tracking.line).toFixed(2)+' m '+(selected.tracking.line<0?'left':'right')+' of centre':count(selected.runs,'run')+' · '+selected.tracking.shot.metres+' m · '+selected.tracking.shot.angle+'°'}</p></>:<p>Waiting for {pitch?'tracked deliveries':'scoring shots'}.</p>}
          <div className="key"><span>4</span>Four <span>6</span>Six {pitch&&<><span>W</span>Wicket</>}</div>
        </div>
      </div>
      <small>Simulated positions · White marks singles, doubles and triples. Only deliveries with tracking data are shown.</small>
    </section>
  </>;
}
function figures(balls,name){
  const bat=balls.filter(b=>b.batter===name&&b.legal),bowl=balls.filter(b=>b.bowler===name);
  const runs=bat.reduce((sum,b)=>sum+b.runs,0);
  return {runs,balls:bat.length,fours:bat.filter(b=>b.runs===4).length,sixes:bat.filter(b=>b.runs===6).length,
    wickets:bowl.filter(b=>b.wicket).length,conceded:bowl.reduce((sum,b)=>sum+b.runs,0),bowled:bowl.filter(b=>b.legal).length};
}
export function Players({s,balls,favourite}){
  const [code,setCode]=useState(s.team),[name,select]=useState(null),[record,save]=useState(null);
  useEffect(()=>{
    let active=true;
    api(base+'/form').then(r=>{if(active)save(r.rounds);}).catch(()=>{if(active)save(false);});
    return ()=>{active=false;};
  },[]);
  const f=name&&figures(balls,name);
  return <div className="inner roster">
    <h2>Playing XI</h2>
    <div className="switch">{fixtures[s.id].map(t=><button key={t} aria-pressed={code===t} onClick={()=>{setCode(t);select(null);}}><Flag code={t}/>{teamName[t]}</button>)}</div>
    {name?<div>
      <button className="textbtn back" onClick={()=>select(null)}><ArrowLeft size={16}/>Full lineup</button>
      <h2>{name}</h2><p>Current match · {teamName[code]}</p>
      <div className="numbers">{[['Runs',f.runs],['Balls',f.balls],['Fours',f.fours],['Sixes',f.sixes],['Strike rate',f.balls?(100*f.runs/f.balls).toFixed(1):'–'],['Wickets',f.wickets],['Conceded',f.conceded],['Bowled',Math.floor(f.bowled/6)+'.'+f.bowled%6+' ov']].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
      <h3>Recent results</h3>
      {record?.length?record.map(r=><div className="form-row" key={r.round}><span>Match {r.round}</span><b>{r.batting[name]?r.batting[name].runs+' ('+r.batting[name].balls+')':'Did not bat'}</b><span>{r.bowling[name]?r.bowling[name].wickets+'/'+r.bowling[name].runs:'Did not bowl'}</span></div>):
      <p className="note">{record===false?'Player history is unavailable.':record?'No completed matches yet.':'Loading history…'}</p>}
    </div>:teams[code].map((n,i)=>{
      const stats=figures(balls,n);
      return <button key={n} className="team-member" onClick={()=>select(n)}><small>{i+1}</small><b>{n}{n===favourite&&<span aria-label="Favourite player"> ★</span>}</b><span>{stats.balls?stats.runs+' ('+stats.balls+')':stats.bowled?stats.wickets+'/'+stats.conceded:i>=6?'Bowler':'Batter'}</span><ChevronRight size={16}/></button>;
    })}
  </div>;
}
