import {createRoot} from 'react-dom/client';
import {useEffect,useRef,useState} from 'react';
import {ArrowRight,ArrowUp,AudioLines,Bell,BellRing,Check,ChevronRight,CircleHelp,LockKeyhole,LogOut,MessagesSquare,Mic,Radio,ShieldCheck,Sparkles,Target,Trophy,UserRound,X} from 'lucide-react';
import {Hero,Feed,Catchup} from './Match.jsx';
import {History,OnField} from './MatchPulse.jsx';
import {api,base,useLive} from './live.js';
import '@fontsource/anton/latin-400.css';
import './styles.css';

const picks=['0-5','6-10','11+'];
function Predict({s,user,open,live,board}){
  const m=s.nextOver;
  const key=m&&[m.round,m.innings,m.over].join('-');
  const [pick,choose]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[history,setHistory]=useState([]);
  const selected=pick?.key===key?pick.bucket:null;
  const mine=history.find(p=>[p.round,p.innings,p.over].join('-')===key);
  const last=history.find(p=>p.points!==null);
  const points=board.find(row=>row.userId===user?.id)?.points||0;
  useEffect(()=>{
    let active=true;
    if (user) api(base+'/predictions').then(r=>{if(active)setHistory(r.predictions);}).catch(e=>setError(e.message));
    else setHistory([]);
    setError('');
    return ()=>{active=false;};
  },[key,user,s.overTotals.length]);
  async function lock(){
    if(!user){open('signin');return;}
    if(!selected||!m){setError('Choose a runs range first.');return;}
    setBusy(true);setError('');
    try{
      const {prediction}=await api(base+'/predictions',{...m,bucket:selected});
      setHistory(prev=>[{...prediction,points:null},...prev]);choose(null);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="card predict" id="predict">
    <div className="row"><h2><Target/>Predict the over</h2><button className="points" onClick={()=>open('leaders')}><Trophy size={15}/>{points} pts</button></div>
    {m?<><p className="question">How many runs in <b>{m.innings===1?'IND':'AUS'} over {m.over}</b>?</p>
      <div className="choices">{picks.map(bucket=><button key={bucket} aria-pressed={(mine?.bucket||selected)===bucket} disabled={!!mine||busy||!live} onClick={()=>{choose({key,bucket});setError('');}}>{bucket.replace('-','–')}<small>runs</small></button>)}</div>
      <button className="primary" disabled={busy||!!mine||!live} onClick={lock}>{mine?<><Check size={18}/>Locked · {mine.bucket} runs</>:busy?'Saving…':<><LockKeyhole size={16}/>Lock prediction</>}</button>
    </>:<p className="empty">Final over. Predictions reopen in the next match.</p>}
    <div className="row rules"><button className="textbtn" onClick={()=>open('rules')}><CircleHelp size={14}/>How to play</button>
      <span>{last?'Over '+last.over+' · +'+last.points+' pts':'Exact +10 · Adjacent +3'}</span></div>
    {user&&<History picks={history}/>}
    {error&&<p className="error" role="alert">{error}</p>}
  </section>;
}
function Talk({data,user,open,mode,setMode,live}){
  const ask=mode==='ask';
  const [question,write]=useState(''),[text,type]=useState(''),[answers,save]=useState([]),[error,fail]=useState(''),[busy,setBusy]=useState(false),[listening,listen]=useState(false);
  const scroll=useRef(), speech=useRef(null);
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  useEffect(()=>{if(scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;},[answers,mode,data.chat.length,busy]);
  useEffect(()=>{fail('');return ()=>speech.current?.abort();},[mode]);
  async function send(q){
    if(!ask&&!user){open('signin');return;}
    const input=(q||(ask?question:text)).trim();
    if(!input||busy)return;
    setBusy(true);fail('');
    try{
      if(ask){
        const result=await api(base+'/ask',{question:input});
        save(prev=>[...prev.slice(-9),{q:input,...result}]);write('');
      }else{await api(base+'/chat',{text:input});type('');}
    }catch(e){fail(e.message);}finally{setBusy(false);}
  }
  function speak(){
    if(listening){speech.current.stop();return;}
    if(!Speech){fail('Voice input is unavailable in this browser. Type your question below.');return;}
    const r=new Speech();speech.current=r;r.lang='en-IN';
    r.onresult=e=>write(e.results[0][0].transcript);
    r.onerror=()=>fail('Voice input unavailable. Check microphone permissions or type instead.');
    r.onend=()=>listen(false);r.start();listen(true);
  }
  return <section className="card talk" id="talk">
    <div className="tabs"><button className={ask?'active':''} aria-pressed={ask} onClick={()=>setMode('ask')}><Sparkles size={17}/>Ask the match</button><button className={!ask?'active':''} aria-pressed={!ask} onClick={()=>setMode('chat')}><MessagesSquare size={17}/>Fan chat</button></div>
    <div ref={scroll} className="stream" aria-live="polite">
      {ask?<>{!answers.length&&<div className="assistant">
        <div className="spark"><Sparkles size={22}/></div><h3>What do you want to know?</h3>
        <p>Answers from this match’s scorecard.</p>
        {['Who’s the top scorer?','What’s the current partnership?',data.match.first?'What is India’s score?':'What happened last over?'].map(q=><button className="suggestion" key={q} onClick={()=>send(q)} disabled={!live||busy}>{q}<ArrowRight size={15}/></button>)}</div>}
        {answers.map((a,i)=><div key={i} className="exchange"><div>{a.q}</div><p>{a.answer}</p><small>{a.supported?(a.source==='gemini'?'AI + scorecard':'Scorecard'):'Outside match data'} · Match {a.round} · Ball #{a.seq}</small></div>)}
      </>:data.chat.length?data.chat.map(c=><div key={c.id} className="message"><b>{c.name}</b><small>{new Date(c.ts).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</small><p>{c.text}</p></div>):<div className="assistant"><div className="spark"><MessagesSquare/></div><h3>Start the conversation</h3><p>Cheer for a team or call the next shot.</p></div>}
      {busy&&<p className="note">{ask?'Checking the scorecard…':'Checking your message…'}</p>}
    </div>
    {error&&<p className="error" role="alert">{error}</p>}
    <form className="composer" onSubmit={e=>{e.preventDefault();send();}}>
      <input aria-label={ask?'Ask about the match':'Chat message'} placeholder={ask?'Ask a question…':'Send a message…'} value={ask?question:text} onChange={e=>(ask?write:type)(e.target.value)} maxLength={ask?300:280} disabled={!live}/>
      {ask&&<button type="button" aria-label={listening?'Stop listening':'Voice question'} onClick={speak} className={listening?'listening':''}>{listening?<AudioLines/>:<Mic size={18}/>}</button>}
      <button type="submit" aria-label="Send" className="send" disabled={busy||!live||((ask||user)&&!(ask?question:text).trim())}><ArrowUp size={19}/></button>
    </form>
    {!ask&&<p className="note safety"><ShieldCheck size={14}/>Moderated chat · 5 messages per 10 seconds</p>}
  </section>;
}
function Auth({onUser,close}){
  const [signup,setMode]=useState(false),[busy,set]=useState(false),[error,fail]=useState('');
  async function submit(e){
    e.preventDefault(); const body=Object.fromEntries(new FormData(e.currentTarget));
    set(true);fail('');
    try{
      const {token,user}=await api('/api/auth/'+(signup?'signup':'login'),body);
      localStorage.setItem('token',token);onUser(user);close();
    }catch(e){fail(e.message);}finally{set(false);}
  }
  return <><h2><UserRound/>{signup?'Create fan account':'Sign in to Krikbuzz'}</h2><p>Lock predictions, earn points and chat with fans.</p>
    <form className="auth" onSubmit={submit}>
      {signup&&<label>Display name<input required name="name" autoComplete="nickname" maxLength={40}/></label>}
      <label>Email<input required type="email" name="email" autoComplete="email" maxLength={254}/></label>
      <label>Password<input required type="password" name="password" minLength={8} placeholder="At least 8 characters" autoComplete={signup?'new-password':'current-password'}/></label>
      {error&&<p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy?'Please wait…':signup?'Create account':'Sign in'}<ArrowRight size={17}/></button>
    </form>
    <button className="more" onClick={()=>{setMode(!signup);fail('');}}>{signup?'Already a fan? Sign in':'New here? Create an account'}</button></>;
}
function Modal({close,children}){
  const dialog=useRef();
  useEffect(()=>{const d=dialog.current;d.showModal();return ()=>d.close();},[]);
  return <dialog aria-label="Match centre" ref={dialog} onCancel={close} onClick={e=>{if(e.target===dialog.current)close();}}>
    <div className="modal"><button className="close" onClick={close} aria-label="Close"><X size={20}/></button>{children}</div>
  </dialog>;
}
function Board({rows,user}){
  return <><h2><Trophy/>Leaderboard</h2><p>All demo matches · Points update after each over.</p>
    {!rows.length?<p className="empty">No settled predictions yet. Make a pick to get on the board.</p>:rows.map(r=><div className="rank" key={r.userId}><strong>#{r.rank}</strong><div><b>{r.name}{r.userId===user?.id?' (you)':''}</b><small>{r.correct} exact · {r.played} played</small></div><b>{r.points} pts</b></div>)}</>;
}
function App(){
  const {data,status,caught}=useLive();
  const [modal,open]=useState(''),[user,setUser]=useState(null),[mode,setMode]=useState('ask'),[alerts,setAlerts]=useState(localStorage.getItem('alerts')==='on'),[notice,tell]=useState('');
  const close=()=>open('');
  useEffect(()=>{
    const token=localStorage.getItem('token');
    if(!token||status!=='Live')return;
    let active=true;
    api('/api/auth/me').then(r=>{
      if(active&&localStorage.getItem('token')===token)setUser(r.user);
    }).catch(error=>{
      if(active&&error.status===401&&localStorage.getItem('token')===token){
        localStorage.removeItem('token');
        setUser(null);
        tell('Session expired. Sign in again to predict or chat.');
      }
    });
    return ()=>{active=false;};
  },[status]);
  useEffect(()=>{const t=setTimeout(()=>tell(''),5000);return ()=>clearTimeout(t);},[notice]);
  async function signOut(){
    try{await api('/api/auth/logout',{});}catch{}localStorage.removeItem('token');setUser(null);close();
  }
  async function toggleAlerts(){
    if(!alerts&&(!('Notification'in window)||!navigator.serviceWorker||await Notification.requestPermission()!=='granted')){
      tell('Wicket alerts require notification permission and a secure browser.');return;
    }
    localStorage.setItem('alerts',alerts?'off':'on');setAlerts(!alerts);
    tell(alerts?'Wicket alerts off':'Wicket alerts on while this tab is connected.');
  }
  function goto(id,tab){
    if(tab)setMode(tab);
    document.getElementById(id)?.scrollIntoView({block:'start'});
  }
  const live=status==='Live';
  return <>
    <header><div className="wrap header">
      <button className="brand" onClick={()=>scrollTo(0,0)}><img src="/icon.svg" alt=""/>Krikbuzz</button>
      <nav><button className="active" onClick={()=>scrollTo(0,0)}><Radio/>Match centre</button><button onClick={()=>open('leaders')}><Trophy/>Leaderboard</button><button onClick={()=>goto('talk','chat')}><MessagesSquare/>Fan chat</button></nav>
      <div className="actions"><button className="icon mobile" aria-label="Leaderboard" onClick={()=>open('leaders')}><Trophy/></button>
        <button className={'icon '+(alerts?'on':'')} aria-pressed={alerts} title="Wicket alerts" aria-label="Wicket alerts" onClick={toggleAlerts}>{alerts?<BellRing/>:<Bell/>}</button>
        <button className="login" onClick={()=>open(user?'account':'signin')}><UserRound size={17}/><span>{user?.name||'Sign in'}</span></button></div>
    </div></header>
    {!data?<main className="wrap loading"><Radio/>{status==='Connecting'?'Connecting to the match…':'Looking for the match server. Retrying automatically…'}</main>:
    <main className="wrap layout">
      <div className="left" id="live">
        <h1 className="sr-only">Krikbuzz Live · India vs Australia T10</h1>
        {!live&&<div className="offline" role="status">Showing saved score · {status} · Updates paused</div>}
        <Hero s={data.match} status={status}/>
        <OnField s={data.match}/>
        <Feed data={data} open={open}/>
      </div>
      <aside><Predict s={data.match} user={user} board={data.leaderboard} open={open} live={live}/>
        <Talk data={data} user={user} open={open} mode={mode} setMode={setMode} live={live}/>
        <button className="boardlink card" onClick={()=>open('leaders')}><Trophy size={20}/>View leaderboard<ChevronRight size={18}/></button>
      </aside>
      <div className="bottom"><button onClick={()=>goto('live')}><Radio/>Match</button><button onClick={()=>goto('predict')}><Target/>Predict</button><button onClick={()=>goto('talk','ask')}><Sparkles/>Ask</button><button onClick={()=>goto('talk','chat')}><MessagesSquare/>Chat</button></div>
    </main>}
    {(notice||caught)&&<div className="toast" role="status">{notice||<>
      <b>Back in sync · {caught.count} {caught.count===1?'delivery':'deliveries'} recovered</b>
      <div>{caught.teams.join(' & ')} · {caught.runs} runs · {caught.wickets} wickets · {caught.boundaries} boundaries</div>
    </>}</div>}
    {modal&&<Modal close={close}>
      {modal==='signin'&&<Auth onUser={setUser} close={close}/>}
      {modal==='account'&&user&&<><h2><UserRound/>{user.name}</h2><p>{user.email} · {user.role}</p>{user.role==='admin'&&<button className="more" onClick={()=>api(base+'/simulate',{}).then(()=>tell('Delivery added')).catch(e=>tell(e.message))}>Simulate one ball</button>}<button className="primary" onClick={signOut}><LogOut size={17}/>Sign out</button></>}
      {modal==='leaders'&&<Board rows={data?.leaderboard||[]} user={user}/>}
      {modal==='catch'&&<Catchup balls={data.balls}/>}
      {modal==='rules'&&<><h2><Target/>How to play</h2><p>Choose how many runs the batting team will score in the next over. Extras count. Sign in and lock your pick before the first delivery, even if it’s a wide.</p><p>Earn 10 points for the right range, 3 for the neighbouring range, or 0 otherwise. A pick for an unplayed over is cancelled.</p><button className="primary" onClick={close}>Got it</button></>}
    </Modal>}
  </>;
}
createRoot(document.getElementById('root')).render(<App/>);
if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
