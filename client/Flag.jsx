export function Flag({code}){
  if(code==='ENG')return <svg className="flag" viewBox="0 0 36 24" aria-hidden="true"><path fill="white" d="M0 0H36V24H0Z"/><path stroke="#d91533" strokeWidth="4.8" d="M18 0V24M0 12H36"/></svg>;
  if(code==='SA')return <svg className="flag" viewBox="0 0 36 24" aria-hidden="true">
    <path fill="#df3941" d="M0 0H36V12H0Z"/><path fill="#172e8c" d="M0 12H36V24H0Z"/>
    <path d="M0 0L18 12L0 24M18 12H36" stroke="white" strokeWidth="10"/>
    <path d="M0 0L18 12L0 24M18 12H36" stroke="#00734d" strokeWidth="6"/>
    <path d="M-1 3L12 12L-1 21" stroke="#ffbb30" strokeWidth="1.7"/>
  </svg>;
  return <svg className="flag" viewBox="0 0 36 24" aria-hidden="true">{code==='IND'?<>
    <path fill="#ff933d" d="M0 0H36V8H0Z"/><path fill="white" d="M0 8H36V16H0Z"/><path fill="#19934b" d="M0 16H36V24H0Z"/>
    <circle cx="18" cy="12" r="3.6" fill="none" stroke="#172687" strokeWidth=".7"/>{Array.from({length:12},(_,i)=><path d="M18 8.5V15.5" stroke="#172687" strokeWidth=".23" transform={'rotate('+i*15+' 18 12)'} key={i}/>)}
  </>:<>
    <path fill="#092781" d="M0 0H36V24H0Z"/><path d="M0 0L17 11M17 0L0 11" stroke="white" strokeWidth="2.7"/><path d="M0 0L17 11M17 0L0 11" stroke="#e53647" strokeWidth="1"/>
    <path stroke="white" strokeWidth="3.6" d="M8.5 0V11M0 5.5H17"/><path stroke="#e12a3f" strokeWidth="2" d="M8.5 0V11M0 5.5H17"/>
    {[[8,17,3.3],[26,5,1.8],[21,11,1.8],[32,9,1.7],[27,19,1.8],[29,13,1]].map(([x,y,r])=><polygon key={x} fill="#fff" points={Array.from({length:14},(_,i)=>[x+Math.sin(i*Math.PI/7)*r*(i%2?.45:1),y-Math.cos(i*Math.PI/7)*r*(i%2?.45:1)].join(',')).join(' ')}/>)}
  </>}</svg>;
}
