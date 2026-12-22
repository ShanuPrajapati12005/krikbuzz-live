import {useState} from 'react';
import {ChartNoAxesCombined, MoveRight, Target, Triangle, Trophy} from 'lucide-react';

function Kit({team,bowling}) {
  if(bowling)return <svg viewBox="0 0 36 36" className="kit" fill="none" aria-hidden="true">
    <circle cx="18" cy="18" r="15" fill="#eb4056"/><path d="M5 25Q20 33 32 13Q35 25 24 32Q12 36 5 25" fill="#b9183d"/>
    <path d="M6 26Q21 23 23 4M9 30Q24 25 27 6" stroke="white" strokeWidth="1.7" strokeDasharray="3 1.7"/>
    <ellipse cx="11" cy="11" rx="5" ry="2.3" fill="#ff8a91" transform="rotate(-37 11 11)"/>
  </svg>;
  const india=team==='IND';
  return <svg className="kit" viewBox="0 0 36 36" aria-hidden="true">
    <path fill={india?'#1b6feb':'#ffc52b'} d="M12 3Q18 7 24 3L31 7L36 16L29 20L27 17V33H9V17L7 20L0 16L5 7Z"/>
    <path fill={india?'#073899':'#dc8e00'} d="M9 17L11 11L12 29H27V33H9ZM27 17L25 11V29L27 29ZM12 3L18 11L24 3Q18 5 12 3"/>
    <path fill="none" stroke={india?'#ff9631':'#087450'} strokeWidth="2.3" d="M5 8L12 4L18 10L24 4L31 8"/>
    <path fill="none" stroke="white" strokeWidth="2" d="M14 18H22"/>
  </svg>;
}

export function OnField({s}) {
  if(s.finished) {
    const result=!s.first?'Australia need '+(s.runs+1)+' to win':s.runs>s.first.runs?'Australia won by '+(10-s.wickets)+' wickets':s.runs===s.first.runs?'Match tied':'India won by '+(s.first.runs-s.runs)+' runs';
    return <div className="finish"><Trophy size={18}/>{result}</div>;
  }
  const bowler=s.bowlers[Math.floor(s.legalBalls/6)%s.bowlers.length];
  return <section className="field" aria-label="On the field">
    {[s.batters[s.striker],s.batters[s.other],bowler].map((p,i)=><div key={p.name}>
      <Kit team={s.team} bowling={i===2}/>
      <div><small>{['On strike','Non-striker','Bowling'][i]}</small>
      <div className="player"><span>{p.name}{i===0&&<i aria-hidden="true">*</i>}</span>
        {i===2?<strong>{p.wickets}/{p.runs} <em>({Math.floor(p.balls/6)}.{p.balls%6})</em></strong>:
          <strong>{p.runs} <em>({p.balls})</em></strong>}
      </div></div>
    </div>)}
  </section>;
}

// Derive the path from the actual deliveries. Extras advance runs at the same x position.
export function series(overs) {
  let legal=0,runs=0;
  const points=[{legal,runs,wicket:false}];
  for(const over of overs) for(const x of over.balls) {
    const extra=x==='Wd'||x==='Nb';
    if(!extra)legal++;
    runs+=extra?1:x==='W'?0:x;
    points.push({legal,runs,wicket:x==='W'});
  }
  return points;
}
export function RunGraph({s}) {
  const current=series([...s.overTotals,{balls:s.thisOver}]);
  const paths=s.first?[series(s.first.overTotals),current]:[current];
  const max=Math.max(20,...paths.map(line=>Math.ceil(line.at(-1).runs/20)*20));
  const x=b=>38+b*494/(s.oversLimit*6);
  const y=r=>166-r*144/max;
  const colors=['var(--brand)','var(--gold)'];
  const atPar=paths.length===2&&paths[0].findLast(b=>b.legal===s.legalBalls);
  const diff=atPar?s.runs-atPar.runs:0;
  return <section className="graph">
    <div className="row"><h2><ChartNoAxesCombined size={20}/>Run progression</h2>
      <div className="legend">{paths.map((line,i)=><b key={i}><i style={{background:colors[i]}}/>{i?'AUS':'IND'} {line.at(-1).runs}</b>)}</div>
    </div>
    <svg viewBox="0 0 560 196" role="img" aria-label={'Runs by legal balls. '+paths.map((points,i)=>(i?'Australia':'India')+' scored '+points.at(-1).runs+' in '+points.at(-1).legal+' legal balls').join('. ')}>
      {[0,1,2,3,4].map(i=><g key={i}>
        <text x="26" y={y(max*i/4)+4} textAnchor="end">{max*i/4}</text>
        <path d={'M38 '+y(max*i/4)+' H532'} stroke="var(--line)" strokeDasharray={i?'4 4':'0'}/>
      </g>)}
      {Array.from({length:s.oversLimit+1},(_,i)=><text key={i} x={x(i*6)} y="188" textAnchor="middle">{i}</text>)}
      {paths.map((points,i)=><g key={i}>
        <polyline fill="none" strokeLinejoin="round" strokeLinecap="round" strokeWidth="3.2" stroke={colors[i]}
          points={points.map(p=>x(p.legal)+','+y(p.runs)).join(' ')}/>
        {points.map((p,j)=>p.wicket?<circle key={j} cx={x(p.legal)} cy={y(p.runs)} r="4.6" stroke="white" strokeWidth="1.7" fill="#e72f54"><title>Wicket at {p.runs} after {p.legal} balls</title></circle>:null)}
        <circle cx={x(points.at(-1).legal)} cy={y(points.at(-1).runs)} r="4.4" fill={points.at(-1).wicket?'#e72f54':colors[i]}/>
      </g>)}
    </svg>
    <p className="caption">Overs · Red dots mark wickets</p>
    {atPar&&<div className="comparison">After {s.overs} overs, Australia {diff===0?'are level with India':('are '+Math.abs(diff)+' run'+(Math.abs(diff)===1?'':'s')+(diff>0?' ahead of':' behind')+' India')} at the same stage.</div>}
  </section>;
}

export function History({picks}) {
  const [expanded,toggle]=useState(false);
  if(!picks.length) return null;
  const recent=picks[0];
  return <div className="picks">
    <button aria-expanded={expanded} onClick={()=>toggle(v=>!v)}>
      <Target size={15}/> My picks <span>{recent.points===null?'Awaiting over '+recent.over:'Last pick +'+recent.points+' pts'}</span>
      <Triangle size={10} className={expanded?'up':'down'}/>
    </button>
    {expanded&&picks.map(p=><div key={[p.round,p.innings,p.over].join('-')} className="pick-row">
      <div><b>{p.innings===1?'IND':'AUS'} · Over {p.over}</b><small>Match {p.round}</small></div>
      <div>{p.bucket} <MoveRight size={13}/> {p.points===null?'…':p.actual}</div>
      <b>{p.points===null?'Locked':'+'+p.points+' pts'}</b>
    </div>)}
  </div>;
}
