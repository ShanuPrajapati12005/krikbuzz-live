import {useState} from 'react';
import {RunGraph} from './MatchPulse.jsx';
import {ArrowRight,ChartNoAxesColumn,ChevronDown,Clock3,ListFilter,Radio,RotateCcw,Sparkles,Zap} from 'lucide-react';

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
const badgeType=x=>({W:'red',4:'green',6:'purple',Wd:'orange',Nb:'orange'}[x]||'');
function Ball({x,small}) {
  return <span className={'ball '+badgeType(x)+(small?' small':'')} aria-label={x===0?'Dot ball':String(x)}>{x===0?'•':x}</span>;
}
export function Hero({s,status}) {
  const chase=s.first && s.first.runs+1-s.runs;
  const last=s.overTotals.at(-1);
  const showPrev=last && !s.thisOver.length;
  const strip=showPrev?last.balls:s.thisOver;
  const remaining=s.oversLimit*6-s.legalBalls;
  const needed=chase+' from '+remaining+' balls';
  return <section className="hero" style={{"--stadium":"url(/stadium.svg)"}} aria-label="Live scoreboard">
    <div className="hero-main">
      <div className="meta"><span className={'live '+(status==='Live'?'':'muted')}><i/>{status}</span><b>T10</b><span>•</span><span>{s.innings===1?'1st':'2nd'} innings</span><span>•</span><span>Demo #{s.round}</span></div>
      <div className="score" aria-live="polite"><Flag code={s.team}/><strong>{s.team}</strong><strong>{s.runs}/{s.wickets}</strong><span>({s.overs} ov)</span></div>
      <div className="opposition"><Flag code={s.opponent}/><b>{s.opponent}</b><span>{s.first?s.first.runs+'/'+s.first.wickets+' ('+s.first.overs+' ov)':'Yet to bat'}</span></div>
      <div className="equation">{s.finished?(s.first?(chase<=0?'Australia win':chase===1?'Match tied':'India win'):'Innings complete · Target '+(s.runs+1)):s.first?'Australia need '+needed:s.round>1 && s.legalBalls<6?'Last match · '+s.lastResult.result:'India batting first'}</div>
    </div>
    <div className="scorebar"><span>CRR <b>{s.runRate.toFixed(2)}</b></span>
      {s.first&&!s.finished&&<span className="rrr">RRR <b>{(chase*6/remaining).toFixed(2)}</b></span>}
      <div className="overstrip"><span>{showPrev?'Last over':'This over'}</span><div>{strip.map((x,i)=><Ball key={i} x={x} small/>)}{Array.from({length:Math.max(0,6-strip.filter(x=>typeof x==='number'||x==='W').length)},(_,i)=><i className="emptyball" key={'e'+i}/>)}</div><b>{showPrev?last.runs:s.overRuns} runs</b></div>
    </div>
  </section>;
}

function Commentary({s,balls}) {
  const [filter,setFilter]=useState('All balls'),[limit,setLimit]=useState(12);
  const shown=balls.filter(b=>b.round===s.round && (filter==='All balls'||(filter==='Wickets'?b.wicket:[4,6].includes(b.outcome)))).reverse();
  return <>
    <div className="row feed-title"><h2><Radio size={21}/>Ball by ball</h2>
      <label className="filter"><ListFilter size={15}/>{filter}<ChevronDown size={14}/><select aria-label="Filter commentary" value={filter} onChange={e=>setFilter(e.target.value)}>{['All balls','Boundaries','Wickets'].map(x=><option key={x}>{x}</option>)}</select></label>
    </div>
    {!shown.length&&<p className="empty">No {filter.toLowerCase()} in the recent feed yet.</p>}
    <div className="deliveries">{shown.slice(0,limit).map((b,i)=><article key={b.seq} className={'delivery '+(!i?'new':'')}>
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
    <div className="table"><table><thead><tr>{['Batting','R','B','4s','6s','SR'].map(x=><th key={x}>{x}</th>)}</tr></thead>
    <tbody>{d.batters.map((b,i)=>(b.balls||(!old&&[s.striker,s.other].includes(i)))?<tr key={b.name}><td>{b.name}{!old && !s.finished && s.striker===i?' *':''}<small>{b.out?'Out':'Not out'}</small></td><td><b>{b.runs}</b></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls?(100*b.runs/b.balls).toFixed(1):'–'}</td></tr>:null)}</tbody></table></div>
    <div className="row sub"><span>Extras</span><b>{d.extras}</b></div>
    <div className="table"><table><thead><tr>{['Bowling','O','R','W','Econ'].map(x=><th key={x}>{x}</th>)}</tr></thead>
      <tbody>{d.bowlers.filter(b=>b.balls||b.runs).map(b=><tr key={b.name}><td>{b.name}</td><td>{Math.floor(b.balls/6)}.{b.balls%6}</td><td>{b.runs}</td><td><b>{b.wickets}</b></td><td>{b.balls?(b.runs*6/b.balls).toFixed(2):'–'}</td></tr>)}</tbody></table></div>
    <p className="note">* On strike · Wides and no-balls count as extras. Six legal balls complete an over.</p>
  </div>;
}
function Insights({s,recap}) {
  const overs=s.finished?s.overTotals:[...s.overTotals,{runs:s.overRuns,wickets:s.thisOver.filter(x=>x==='W').length}];
  const max=Math.max(12,...overs.map(x=>x.runs));
  return <div className="inner">
    <RunGraph s={s}/>
    <h2><ChartNoAxesColumn/>Runs per over · {s.team}</h2>
    <div className="chart">{Array.from({length:10},(_,i)=><div key={i}><div className={i===overs.length-1?'column current':'column'} style={{height:(overs[i]?.runs||0)*75/max+'%'}}><span>{overs[i]?.runs}{overs[i]?.wickets>0?<em> •</em>:''}</span></div><small>{i+1}</small></div>)}</div>
    <p className="note">Over number · Red dot marks an over with a wicket.</p>
    <h2><Zap/>Innings highlights</h2>
    {recap?<><p>Match {recap.round} · Innings {recap.innings} · {recap.source==='gemini'?'AI recap':'Scorecard recap'}</p><p>{recap.title}</p>{recap.highlights.map(h=><p className="highlight" key={h.seq}><b>{h.label}</b> {h.text}</p>)}</>:<p className="note">Three highlights will appear after the first innings.</p>}
  </div>;
}
export function Feed({data,open}) {
  const [tab,change]=useState('Commentary');
  return <section className="card feed">
    <div className="tabs">{['Commentary','Scorecard','Insights'].map(name=><button key={name} aria-pressed={tab===name} className={tab===name?'active':''} onClick={()=>change(name)}>{name}</button>)}
    <button title="Catch up" aria-label="Catch up on recent deliveries" className="catch" onClick={()=>open('catch')}><RotateCcw size={15}/><span>Catch up</span></button></div>
    {tab==='Commentary'?<Commentary s={data.match} balls={data.balls}/>:tab==='Scorecard'?<Scorecard s={data.match}/>:<Insights s={data.match} recap={data.recap}/>}
  </section>;
}
export function Catchup({balls}) {
  const last=balls.filter(b=>b.innings===balls.at(-1)?.innings).slice(-12);
  const boundaries=last.filter(b=>b.outcome===4||b.outcome===6);
  return <><h2><Clock3/>Last {last.length} deliveries</h2><div className="summary">{last.reduce((n,b)=>n+b.runs,0)} runs · {last.filter(b=>b.wicket).length} wickets · {boundaries.length} boundaries</div>
    <div className="catchstrip">{last.map(b=><Ball key={b.seq} x={b.outcome} small/>)}</div>
    {last.filter(b=>b.wicket||b.runs>=4).reverse().map(b=><p className="highlight" key={b.seq}><b>{b.team} {b.label}</b>{b.commentary}</p>)}
    <p className="note">Oldest to newest · Through delivery #{last.at(-1)?.seq}</p></>;
}
