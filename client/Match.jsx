import {useEffect,useRef,useState} from 'react';
import {Tabs} from '@base-ui/react/tabs';
import {RunGraph} from './MatchPulse.jsx';
import {ArrowRight,ArrowUp,ChevronDown,Clock3,RotateCcw,Bookmark,ChartNoAxesCombined,NotepadText,TableProperties,UsersRound} from 'lucide-react';

import {matchViews} from '../server/pages.js';
import {Flag} from './Flag.jsx';
import {teamName} from '../server/fixtures.js';
import {Analysis,Players} from './Analysis.jsx';
import {api,base} from './live.js';

const badgeType=x=>({W:'out',4:'four',6:'six',Wd:'extra',Nb:'extra'}[x]||'');
function Ball({x,small=false}) {
  const name=({0:'Dot ball',W:'Wicket',Wd:'Wide',Nb:'No ball'})[x] || x+(x===1?' run':' runs');
  return <span role="img" title={name} className={'ball '+badgeType(x)+(small?' small':'')} aria-label={name}>{x===0?'•':x}</span>;
}

function situation(s) {
  const left=s.oversLimit*6-s.legalBalls;
  const balls=left+(left===1?' ball':' balls');
  if(!s.first) return s.finished?teamName[s.opponent]+' need '+(s.runs+1)+' to win':teamName[s.team]+' batting first · '+balls+' left';
  const need=s.first.runs+1-s.runs;
  if(s.finished) return need<=0?teamName[s.team]+' win':need===1?'Match tied':teamName[s.opponent]+' win';
  return teamName[s.team]+' need '+need+(need===1?' run':' runs')+' from '+balls;
}



function OverExplorer({s}) {
  const [review,setReview]=useState(null);
  const overs=s.thisOver.length?[...s.overTotals,{
    runs:s.overRuns,wickets:s.thisOver.filter(x=>x==='W').length,balls:s.thisOver,
  }]:s.overTotals;
  const last=overs.length-1;
  const focus=review??last;
  const selected=overs[focus]??{runs:0,wickets:0,balls:[]};
  const legal=selected.balls.filter(x=>x!=='Wd'&&x!=='Nb').length;
  const scale=Math.max(12,...overs.map(o=>o.runs));
  function select(i) {
    setReview(i===last||i===review?null:i);
  }
  return <section className="explorer" aria-label={'Runs by over for '+teamName[s.team]}>
    <div className="graph-title">
      <h2>Runs by over</h2><span><i/>Wicket</span>
    </div>
    <div className="overs" role="group" aria-label="Select an over to review its deliveries">
      {Array.from({length:s.oversLimit},(_,i)=>{
        const over=overs[i];
        const label='Over '+(i+1);
        const description=over
          ?label+', '+over.runs+(over.runs===1?' run, ':' runs, ')+over.wickets+(over.wickets===1?' wicket':' wickets')
          :label+', not played';
        return <div className="over-column" key={i}>
          <span className="track" aria-hidden="true">
            {over&&<span className="bar" style={{height:Math.max(3,over.runs/scale*75)+'%'}}>
              <b>{over.runs}{over.wickets>0&&<i/>}</b>
            </span>}
          </span>
          <button disabled={!over} aria-label={description} title={description}
            aria-pressed={i===focus} onClick={()=>select(i)}>{i+1}</button>
        </div>;
      })}
    </div>
    <div className="overstrip">
      <span>{review!==null?'Over '+(review+1):s.thisOver.length||last<0?'This over':'Last over'}</span>
      <div>{selected.balls.map((x,i)=><Ball key={focus+'-'+i} x={x} small/>)}
        {!s.finished&&Array.from({length:6-legal},(_,i)=><i className="emptyball" key={'e'+i}/>)}
      </div>
      {review!==null?<button className="latest-over" onClick={()=>setReview(null)}>Latest <ArrowRight size={14}/></button>:
        <b>{selected.runs} {selected.runs===1?'run':'runs'}</b>}
    </div>
  </section>;
}

export function Hero({s,status}) {
  const needed=s.first && !s.finished && (s.first.runs+1-s.runs)*6/(s.oversLimit*6-s.legalBalls);
  return <section className="hero" aria-label="Live scoreboard">
    <div className="hero-main">
      <div className="meta"><span className={'live '+(status==='Live'?'':'muted')}><i/>{status}</span>
        <span>T10</span><span>{s.innings===1?'1st':'2nd'} innings</span><span>Simulated · #{s.round}</span>
      </div>
      <div className="score" aria-live="polite" aria-atomic="true">
        <Flag code={s.team}/><b>{teamName[s.team]}</b><strong>{s.runs}/{s.wickets}</strong><span>({s.overs} ov)</span>
      </div>
      <div className="opposition"><Flag code={s.opponent}/><b>{teamName[s.opponent]}</b>
        {s.first?<><strong>{s.first.runs}/{s.first.wickets}</strong><span>({s.first.overs} ov)</span></>:<span>Yet to bat</span>}
      </div>
      <p className="equation">{s.lastResult&&!s.first&&s.legalBalls<6&&!s.finished?'Last match · '+s.lastResult.result:situation(s)}</p>
      <div className="rates">
        <span>Run rate <b>{s.runRate.toFixed(2)}</b></span>
        {needed>0&&<span>Required <b>{needed.toFixed(2)}</b></span>}
        {s.first&&!s.finished&&<span>Target <b>{s.first.runs+1}</b></span>}
      </div>
    </div>
    <OverExplorer key={s.round+'-'+s.innings} s={s}/>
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

function hindi(b){
  const score=b.team+' '+b.score.runs+'/'+b.score.wickets;
  if(b.wicket)return 'विकेट! '+b.bowler+' ने '+b.batter+' को आउट किया। '+score;
  if(!b.legal)return (b.outcome==='Wd'?'वाइड':'नो बॉल')+'। एक अतिरिक्त रन। '+score;
  if(!b.runs)return 'डॉट बॉल। इस गेंद पर कोई रन नहीं। '+score;
  if(b.runs===4)return 'चौका! '+b.batter+' ने गेंद सीमा रेखा के पार भेजी। '+score;
  if(b.runs===6)return 'छक्का! '+b.batter+' का शानदार शॉट। '+score;
  return b.batter+' ने '+b.runs+' रन लिए। '+score;
}
function hinglish(b){
  const line=b.wicket?b.bowler+' ne '+b.batter+' ko out kiya!':!b.legal?(b.outcome==='Wd'?'Wide':'No ball')+', ek extra run.':
    !b.runs?'Dot ball, koi run nahi.':b.runs===4?b.batter+' ka chauka!':b.runs===6?b.batter+' ka chhakka!':b.batter+' ne '+b.runs+' run liye.';
  return line+' '+b.team+' '+b.score.runs+'/'+b.score.wickets;
}
function Commentary({s,balls,lang,setLang}) {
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
      <h2>Ball by ball</h2>
      {['All balls','Boundaries','Wickets'].map(name=><button key={name} aria-pressed={filter===name}
        onClick={()=>{setFilter(name);setLimit(12);hold(null);}}>{name}</button>)}
      <button className="language" lang={lang==='en'?'hi':'en'} title="Switch commentary language" onClick={()=>{
        const next=lang==='en'?'hi':'en';setLang(next);
      }}>{lang==='en'?'हिंदी':'English'}</button>
    </div>
    {unseen>0&&<div className="new-balls"><button onClick={resume}><ArrowUp size={15}/>{unseen} new {unseen===1?'delivery':'deliveries'}</button></div>}
    {!shown.length&&<p className="empty">{filter==='All balls'?'Waiting for the first ball…':'No '+filter.toLowerCase()+' yet in this match.'}</p>}
    <div className="deliveries">{shown.slice(0,limit).map((b,i)=><div key={b.seq}>
      {filter==='All balls'&&b.overEnd&&<div className="over-end">
        <b>{b.inningsEnd?'End of innings':'End of over '+b.over}</b>
        <span>{b.overRuns} {b.overRuns===1?'run':'runs'}</span>
        <strong>{b.team} {b.score.runs}/{b.score.wickets}</strong>
      </div>}
      <article className={'delivery '+(!i&&through===null?'new':'')}>
      <div className="stamp"><b>{b.label}</b><small>{b.team}</small></div>
      <Ball x={b.outcome}/>
      <div className="play"><b>{b.bowler} to {b.batter}</b><p lang={lang==='mix'?'hi-Latn':lang}>{lang==='hi'?hindi(b):lang==='mix'?hinglish(b):b.commentary}{lang==='en'&&b.source==='gemini'&&<small className="credit">AI</small>}</p></div>
      <div className="tally"><b>{b.score.runs}/{b.score.wickets}</b><small>{new Date(b.ts).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</small></div>
    </article></div>)}</div>
    {limit<shown.length&&<button className="more" onClick={()=>setLimit(l=>l+15)}>Earlier deliveries <ChevronDown size={16}/></button>}
  </>;
}
function Scorecard({s}) {
  const [first,setFirst]=useState(false);
  const old=!!s.first&&first;
  const d=old?s.first:s;
  return <div className="inner">
    <div className="row"><h2><Flag code={old?s.opponent:s.team}/>{old?s.opponent:s.team} {d.runs}/{d.wickets} <small>({d.overs} ov)</small></h2>
    {s.first&&<button className="textbtn" onClick={()=>setFirst(!old)}>{teamName[old?s.team:s.opponent]} card <ArrowRight size={15}/></button>}</div>
    <div className="table"><table aria-label="Batting figures"><thead><tr>{['Batting','R','B','4s','6s','SR'].map(x=><th key={x}>{x}</th>)}</tr></thead>
    <tbody>{d.batters.map((b,i)=>(b.balls||b.out||(!old&&[s.striker,s.other].includes(i)))?<tr key={b.name}><td>{b.name}{!old && !s.finished && s.striker===i?' *':''}<small>{b.out?'Out':'Not out'}</small></td><td><b>{b.runs}</b></td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls?(100*b.runs/b.balls).toFixed(1):'–'}</td></tr>:null)}</tbody></table></div>
    <div className="row sub"><span>Extras</span><b>{d.extras}</b></div>
    <div className="table"><table aria-label="Bowling figures"><thead><tr>{['Bowling','O','R','W','Econ'].map(x=><th key={x}>{x}</th>)}</tr></thead>
      <tbody>{d.bowlers.filter(b=>b.balls||b.runs).map(b=><tr key={b.name}><td>{b.name}</td><td>{Math.floor(b.balls/6)}.{b.balls%6}</td><td>{b.runs}</td><td><b>{b.wickets}</b></td><td>{b.balls?(b.runs*6/b.balls).toFixed(2):'–'}</td></tr>)}</tbody></table></div>
    <p className="note">* On strike · Wides and no-balls count as extras. Six legal balls complete an over.</p>
  </div>;
}
function Insights({s,recap,balls}) {
  return <div className="inner">
    <Analysis key={s.round} s={s} balls={balls}/>
    <RunGraph s={s}/>
    <h2><Bookmark/>Innings highlights</h2>
    {recap?<><p>Match {recap.round} · Innings {recap.innings} · {recap.source==='gemini'?'AI recap':'Scorecard recap'}</p><p>{recap.title}</p>{recap.highlights.map(h=><p className="highlight" key={h.seq}><b>{h.label}</b> {h.text}</p>)}</>:<p className="note">Three highlights will appear after the first innings.</p>}
  </div>;
}

const sectionIcons={Commentary:NotepadText,Scorecard:TableProperties,Insights:ChartNoAxesCombined,Players:UsersRound};

export function Feed({data,open,view='Commentary',onView,lang,setLang,favourite}) {
  const {match:s,balls,recap}=data;
  return <section id="match-details" className="card feed" aria-label="Match details">
    <Tabs.Root value={view} onValueChange={onView}>
      <div className="feed-head">
        <h2 className="mobile">{view==='Commentary'?'Ball by ball':view}</h2>
        <Tabs.List className="tabs" aria-label="Match views" activateOnFocus>
          {matchViews.map(name=>{
            const Icon=sectionIcons[name];
            return <Tabs.Tab key={name} value={name} onClick={()=>{if(name===view)onView(name);}}><Icon aria-hidden="true" size={17}/>{name}</Tabs.Tab>;
          })}
        </Tabs.List>
        <button title="Catch up" aria-label="Catch up on recent deliveries" className="catch" onClick={()=>open('catch')}><RotateCcw size={16}/><span>Catch up</span></button>
      </div>
      <Tabs.Panel value="Commentary"><Commentary lang={lang} setLang={setLang} key={s.round} s={s} balls={balls}/></Tabs.Panel>
      <Tabs.Panel value="Scorecard"><Scorecard key={s.round} s={s}/></Tabs.Panel>
      <Tabs.Panel value="Insights"><Insights s={s} recap={recap} balls={balls}/></Tabs.Panel>
      <Tabs.Panel value="Players"><Players favourite={favourite} key={s.round} s={s} balls={balls}/></Tabs.Panel>
    </Tabs.Root>
  </section>;
}

export function Catchup({balls,lastResult,recovered}) {
  const [report,setReport]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [previous]=useState(lastResult);
  const [last]=useState(()=>{
    const end=recovered?balls.find(b=>b.seq===recovered.to):balls.at(-1);
    return balls.filter(b=>b.innings===end?.innings&&b.round===end?.round&&b.seq<=end.seq&&(!recovered||b.seq>=recovered.from)).slice(-12);
  });
  async function analyse(){
    setBusy(true);setError('');
    try{setReport(await api(base+'/catchup',{through:last.at(-1).seq,after:last[0].seq-1}));}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  if(!last.length)return <><h2>Catch up</h2><p>Waiting for the first delivery…</p></>;
  const boundaries=last.filter(b=>b.outcome===4||b.outcome===6);
  return <><h2><Clock3/>{last.at(-1).team} · Last {last.length} {last.length===1?'delivery':'deliveries'}</h2><div className="summary">{last.reduce((n,b)=>n+b.runs,0)} runs · {last.filter(b=>b.wicket).length} wickets · {boundaries.length} boundaries</div>
    <div className="catchstrip">{last.map(b=><Ball key={b.seq} x={b.outcome} small/>)}</div>
    {!report&&last.filter(b=>b.wicket||b.runs>=4).reverse().map(b=><p className="highlight" key={b.seq}><b>{b.team} {b.label}</b>{b.commentary}</p>)}
    <p className="note">Through {last.at(-1).label} · Match #{last.at(-1).round}</p>
    {!report?<button disabled={busy} className="primary" onClick={analyse}>{busy?'Checking the key moments…':'Find key moments with AI'}</button>:<section aria-live="polite">
      <h3>{report.source==='gemini'?'AI highlights':'Scorecard highlights'}</h3>
      {report.highlights.length?report.highlights.map(h=><p className="highlight" key={h.seq}><b>{h.label}</b>{h.text}</p>):<p>No boundaries or wickets in this window.</p>}
    </section>}
    {error&&<p className="error" role="alert">{error}</p>}
    {previous&&<p>Previous match #{previous.round} · {previous.result}</p>}
  </>;
}
