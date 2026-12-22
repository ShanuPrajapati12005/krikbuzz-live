import {useEffect,useRef,useState} from 'react';
import {Tabs} from '@base-ui/react/tabs';
import {RunGraph} from './MatchPulse.jsx';
import {ArrowRight,ArrowUp,ChartNoAxesColumn,ChevronDown,Clock3,RotateCcw,Sparkles,Zap} from 'lucide-react';

function Flag({code}){
  return <svg className="flag" viewBox="0 0 36 24" aria-hidden="true">{code==='IND'?<>
    <path fill="#ff933d" d="M0 0H36V8H0Z"/><path fill="white" d="M0 8H36V16H0Z"/><path fill="#19934b" d="M0 16H36V24H0Z"/>
    <circle cx="18" cy="12" r="3.6" fill="none" stroke="#172687" strokeWidth=".7"/>{Array.from({length:12},(_,i)=><path d="M18 8.5V15.5" stroke="#172687" strokeWidth=".23" transform={'rotate('+i*15+' 18 12)'} key={i}/>)}
  </>:<>
    <path fill="#092781" d="M0 0H36V24H0Z"/><path d="M0 0L17 11M17 0L0 11" stroke="white" strokeWidth="2.7"/><path d="M0 0L17 11M17 0L0 11" stroke="#e53647" strokeWidth="1"/>
    <path stroke="white" strokeWidth="3.6" d="M8.5 0V11M0 5.5H17"/><path stroke="#e12a3f" strokeWidth="2" d="M8.5 0V11M0 5.5H17"/>
    {[[8,17,3.3],[26,5,1.8],[21,11,1.8],[32,9,1.7],[27,19,1.8],[29,13,1]].map(([x,y,r])=><polygon key={x} fill="#fff" points={Array.from({length:14},(_,i)=>[x+Math.sin(i*Math.PI/7)*r*(i%2?.45:1),y-Math.cos(i*Math.PI/7)*r*(i%2?.45:1)].join(',')).join(' ')}/>)}
  </>}</svg>;
}

const badgeType=x=>({W:'out',4:'four',6:'six',Wd:'extra',Nb:'extra'}[x]||'');
function Ball({x,small=false}) {
  const name=({0:'Dot ball',W:'Wicket',Wd:'Wide',Nb:'No ball'})[x] || x+(x===1?' run':' runs');
  return <span role="img" title={name} className={'ball '+badgeType(x)+(small?' small':'')} aria-label={name}>{x===0?'•':x}</span>;
}

function situation(s) {
  const left=s.oversLimit*6-s.legalBalls;
  const balls=left+(left===1?' ball':' balls');
  if(!s.first) return s.finished?'Australia need '+(s.runs+1)+' to win':'India batting first · '+balls+' left';
  const need=s.first.runs+1-s.runs;
  if(s.finished) return need<=0?'Australia win':need===1?'Match tied':'India win';
  return 'Australia need '+need+(need===1?' run':' runs')+' from '+balls;
}

export function Hero({s,status}) {
  const last=s.overTotals.at(-1);
  const showPrev=last && !s.thisOver.length;
  const strip=showPrev?last.balls:s.thisOver;
  const runs=showPrev?last.runs:s.overRuns;
  const vacancies=s.finished?0:6-strip.filter(x=>x!=='Wd'&&x!=='Nb').length;
  const needed=s.first && !s.finished && (s.first.runs+1-s.runs)*6/(s.oversLimit*6-s.legalBalls);
  return <section className="hero" aria-label="Live scoreboard">
    <div className="hero-main">
      <div className="meta"><span className={'live '+(status==='Live'?'':'muted')}><i/>{status}</span>
        <span>T10</span><span>{s.innings===1?'1st':'2nd'} innings</span><span>Demo #{s.round}</span>
      </div>
      <div className="score" aria-live="polite" aria-atomic="true">
        <Flag code={s.team}/><b>{s.team}</b><strong>{s.runs}/{s.wickets}</strong><span>({s.overs} ov)</span>
      </div>
      <div className="opposition"><Flag code={s.opponent}/><b>{s.opponent}</b>
        {s.first?<><strong>{s.first.runs}/{s.first.wickets}</strong><span>({s.first.overs} ov)</span></>:<span>Yet to bat</span>}
      </div>
      <p className="equation">{s.lastResult&&!s.first&&s.legalBalls<6&&!s.finished?'Last match · '+s.lastResult.result:situation(s)}</p>
      <div className="rates">
        <span>Run rate <b>{s.runRate.toFixed(2)}</b></span>
        {needed>0&&<span>Required <b>{needed.toFixed(2)}</b></span>}
        {s.first&&!s.finished&&<span>Target <b>{s.first.runs+1}</b></span>}
      </div>
    </div>
    <div className="overstrip">
      <span>{showPrev?'Last over':'This over'}</span>
      <div>{strip.map((x,i)=><Ball key={s.seq-strip.length+i} x={x} small/>)}
        {Array.from({length:vacancies},(_,i)=><i className="emptyball" key={'e'+i}/>)}
      </div>
      <b>{runs} {runs===1?'run':'runs'}</b>
    </div>
  </section>;
}

// The compact score stays available when the full scoreboard scrolls out of view.
export function CompactScore({s,status,onMatch}) {
  const last=s.thisOver.at(-1)??s.overTotals.at(-1)?.balls.at(-1);
  return <button className="compact" onClick={onMatch} title="Return to live match">
    <span className="sr-only">Return to live match</span>
    <span><Flag code={s.team}/><strong>{s.team} {s.runs}/{s.wickets}</strong> ({s.overs} ov)</span>
    <span className="brief">{status==='Live'?situation(s):status+' · Saved score'}</span>
    {last!==undefined&&<span className="latest">Last ball <Ball x={last} small/></span>}
  </button>;
}

export function RecentOvers({s}) {
  const overs=s.overTotals;
  if(!overs.length) return null;
  return <section className="card recent" aria-label="Recent scoring">
    <h2>{s.team} · Last {Math.min(3,overs.length)} {overs.length===1?'over':'overs'}</h2>
    {overs.slice(-3).reverse().map((over,i)=><div className="recent-row" key={overs.length-i}>
      <span>Over {overs.length-i}</span>
      <div className="catchstrip">{over.balls.map((x,n)=><Ball key={n} x={x} small/>)}</div>
      <b>{over.runs} {over.runs===1?'run':'runs'}</b>
    </div>)}
  </section>;
}

function Commentary({s,balls}) {
  const [filter,setFilter]=useState('All balls'),[limit,setLimit]=useState(12);
  const heading=useRef(null);
  const [through,hold]=useState(null);
  // Keep older rows still while the reader is below the start of the feed.
  useEffect(()=>{
    const node=heading.current;
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.boundingClientRect.height) return;
      const past=entry.boundingClientRect.bottom<=0;
      hold(past?Number(node.dataset.seq):null);
    });
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  const matches=b=>b.round===s.round && (filter==='All balls'||(filter==='Wickets'?b.wicket:[4,6].includes(b.outcome)));
  const relevant=balls.filter(matches).reverse();
  const shown=through===null?relevant:relevant.filter(b=>b.seq<=through);
  const unseen=relevant.length-shown.length;
  function resume(){
    hold(null);
    heading.current.scrollIntoView({block:'start'});
    heading.current.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  }
  return <>
    <div ref={heading} data-seq={s.seq} className="feed-title" role="group" aria-label="Filter commentary">
      {['All balls','Boundaries','Wickets'].map(name=><button key={name} aria-pressed={filter===name}
        onClick={()=>{setFilter(name);setLimit(12);hold(null);}}>{name}</button>)}
    </div>
    {unseen>0&&<div className="new-balls"><button onClick={resume}><ArrowUp size={15}/>{unseen} new {unseen===1?'delivery':'deliveries'}</button></div>}
    {!shown.length&&<p className="empty">{filter==='All balls'?'Waiting for the first ball…':'No '+filter.toLowerCase()+' yet in this match.'}</p>}
    <div className="deliveries">{shown.slice(0,limit).map((b,i)=><article key={b.seq} className={'delivery '+(!i&&through===null?'new':'')}>
      <div className="stamp"><b>{b.label}</b><small>{b.team}</small></div>
      <Ball x={b.outcome}/>
      <div className="play"><b>{b.bowler} to {b.batter}</b><p>{b.source==='gemini'&&<Sparkles size={13} aria-label="AI commentary"/>}{b.commentary}</p></div>
      <div className="tally"><b>{b.score.runs}/{b.score.wickets}</b><small>{b.overEnd?'End of over':new Date(b.ts).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</small></div>
    </article>)}</div>
    {limit<shown.length&&<button className="more" onClick={()=>setLimit(l=>l+15)}>Earlier deliveries <ChevronDown size={16}/></button>}
  </>;
}
function Scorecard({s}) {
  const [first,setFirst]=useState(false);
  const old=!!s.first&&first;
  const d=old?s.first:s;
  return <div className="inner">
    <div className="row"><h2><Flag code={old?'IND':s.team}/>{old?'IND':s.team} {d.runs}/{d.wickets} <small>({d.overs} ov)</small></h2>
    {s.first&&<button className="textbtn" onClick={()=>setFirst(!old)}>{old?'Australia':'India'} card <ArrowRight size={15}/></button>}</div>
    <div className="table"><table aria-label="Batting figures"><thead><tr>{['Batting','R','B','4s','6s','SR'].map(x=><th key={x}>{x}</th>)}</tr></thead>
    <tbody>{d.batters.map((b,i)=>(b.balls||b.out||(!old&&[s.striker,s.other].includes(i)))?<tr key={b.name}><td>{b.name}{!old && !s.finished && s.striker===i?' *':''}<small>{b.out?'Out':'Not out'}</small></td><td><b>{b.runs}</b></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls?(100*b.runs/b.balls).toFixed(1):'–'}</td></tr>:null)}</tbody></table></div>
    <div className="row sub"><span>Extras</span><b>{d.extras}</b></div>
    <div className="table"><table aria-label="Bowling figures"><thead><tr>{['Bowling','O','R','W','Econ'].map(x=><th key={x}>{x}</th>)}</tr></thead>
      <tbody>{d.bowlers.filter(b=>b.balls||b.runs).map(b=><tr key={b.name}><td>{b.name}</td><td>{Math.floor(b.balls/6)}.{b.balls%6}</td><td>{b.runs}</td><td><b>{b.wickets}</b></td><td>{b.balls?(b.runs*6/b.balls).toFixed(2):'–'}</td></tr>)}</tbody></table></div>
    <p className="note">* On strike · Wides and no-balls count as extras. Six legal balls complete an over.</p>
  </div>;
}
function Insights({s,recap}) {
  const overs=s.finished||!s.thisOver.length?s.overTotals:[...s.overTotals,{runs:s.overRuns,wickets:s.thisOver.filter(x=>x==='W').length}];
  const max=Math.max(12,...overs.map(x=>x.runs));
  return <div className="inner">
    <RunGraph s={s}/>
    <h2><ChartNoAxesColumn/>Runs per over · {s.team}</h2>
    <div className="chart">{Array.from({length:s.oversLimit},(_,i)=><div key={i}><div className={i===overs.length-1?'column current':'column'} style={{height:(overs[i]?.runs||0)*75/max+'%'}}><span>{overs[i]?.runs}{overs[i]?.wickets>0?<em> •</em>:''}</span></div><small>{i+1}</small></div>)}</div>
    <p className="note">Over number · Red dot marks an over with a wicket.</p>
    <h2><Zap/>Innings highlights</h2>
    {recap?<><p>Match {recap.round} · Innings {recap.innings} · {recap.source==='gemini'?'AI recap':'Scorecard recap'}</p><p>{recap.title}</p>{recap.highlights.map(h=><p className="highlight" key={h.seq}><b>{h.label}</b> {h.text}</p>)}</>:<p className="note">Three highlights will appear after the first innings.</p>}
  </div>;
}

export function Feed({data,open}) {
  const {match:s,balls,recap}=data;
  return <section className="card feed" aria-label="Match details">
    <Tabs.Root defaultValue="Commentary">
      <div className="feed-head">
        <Tabs.List className="tabs" aria-label="Match views" activateOnFocus>
          {['Commentary','Scorecard','Insights'].map(name=><Tabs.Tab key={name} value={name}>{name}</Tabs.Tab>)}
        </Tabs.List>
        <button title="Catch up" aria-label="Catch up on recent deliveries" className="catch" onClick={()=>open('catch')}><RotateCcw size={16}/><span>Catch up</span></button>
      </div>
      <Tabs.Panel value="Commentary"><Commentary key={s.round} s={s} balls={balls}/></Tabs.Panel>
      <Tabs.Panel value="Scorecard"><Scorecard key={s.round} s={s}/></Tabs.Panel>
      <Tabs.Panel value="Insights"><Insights s={s} recap={recap}/></Tabs.Panel>
    </Tabs.Root>
  </section>;
}

export function Catchup({balls,lastResult}) {
  const [previous]=useState(lastResult);
  const [last]=useState(()=>balls.filter(b=>b.innings===balls.at(-1)?.innings&&b.round===balls.at(-1)?.round).slice(-12));
  if(!last.length)return <><h2>Catch up</h2><p>Waiting for the first delivery…</p></>;
  const boundaries=last.filter(b=>b.outcome===4||b.outcome===6);
  return <><h2><Clock3/>{last.at(-1).team} · Last {last.length} {last.length===1?'delivery':'deliveries'}</h2><div className="summary">{last.reduce((n,b)=>n+b.runs,0)} runs · {last.filter(b=>b.wicket).length} wickets · {boundaries.length} boundaries</div>
    <div className="catchstrip">{last.map(b=><Ball key={b.seq} x={b.outcome} small/>)}</div>
    {last.filter(b=>b.wicket||b.runs>=4).reverse().map(b=><p className="highlight" key={b.seq}><b>{b.team} {b.label}</b>{b.commentary}</p>)}
    <p className="note">Through {last.at(-1).label} · Match #{last.at(-1).round}</p>
    {previous&&<p>Previous match #{previous.round} · {previous.result}</p>}
  </>;
}
