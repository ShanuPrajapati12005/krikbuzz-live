import {setWicketAlerts} from './alerts.js';
import {createRoot} from 'react-dom/client';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {CalendarDays,ChevronDown,Menu,RotateCcw,ArrowRight,ArrowUp,AudioLines,Bell,BellRing,Check,ChevronRight,CircleHelp,LockKeyhole,MessagesSquare,Mic,Moon,Sun,Radio,ShieldCheck,MessageCircleQuestion,Target,Trophy,UserRound,X} from 'lucide-react';
import {pages,matchViews,pageInfo} from '../server/pages.js';
import {Hero,Feed,Catchup,CompactScore,RecentOvers} from './Match.jsx';
import {Messages} from './Chat.jsx';
import {Admin} from './Admin.jsx';
import {History,OnField} from './MatchPulse.jsx';
import {api,base,useLive,matchId} from './live.js';
import '@fontsource/anton/latin-400.css';
import {fixtures,teamName} from '../server/fixtures.js';
import {MatchStrip,Matches,Crowd,useSchedule} from './League.jsx';
import './styles.css';
import './league.css';
import {Account,Avatar,Password,useInbox} from './Account.jsx';
import {useAccount} from './session.js';
import './account.css';
import './desktop.css';

const picks=['0-5','6-10','11+'];
const overKey=m=>m&&[m.round,m.innings,m.over].join('-');
function Predict({s,user,open,live,history,setHistory}){
  const m=s.nextOver, key=overKey(m);
  const [pick,choose]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[points,setPoints]=useState(0);
  const selected=pick?.key===key?pick.bucket:null;
  const mine=history.find(p=>overKey(p)===key);
  const last=history.find(p=>p.points!==null);

  const revision=useRef(0);
  useEffect(()=>{
    const request=++revision.current;
    setError('');
    if (!user){setPoints(0);return;}
    api(base+'/predictions').then(r=>{
      if(request===revision.current){setHistory(r.predictions);setPoints(r.points);}
    }).catch(e=>{if(request===revision.current)setError(e.message);});
    return ()=>{revision.current++;};
  },[key,user?.id,s.overTotals.length,live]);
  async function lock(){
    if(!user){open('signin');return;}
    if(!selected||!m){setError('Choose a run range first.');return;}
    setBusy(true);setError('');
    try{
      const {prediction}=await api(base+'/predictions',{...m,bucket:selected});
      revision.current++;
      setHistory(prev=>[{...prediction,points:null},...prev.filter(p=>overKey(p)!==key)].slice(0,10));
      choose(null);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="card predict" id="predict" aria-label="Over prediction">
    <div className="row"><h2><Target className="desktop-target" size={19}/>Predict the next over</h2>
      <button className="points" title="Leaderboard" onClick={()=>open('leaders')}><Trophy size={15}/>{points} pts<span className="sr-only"> on the leaderboard</span></button>
    </div>
    {m?<><p className="question" id="prediction-question">How many runs will <b>{teamName[fixtures[s.id][m.innings-1]]}</b> score in <b>over {m.over}</b>?</p>
      <div className="choices" role="group" aria-labelledby="prediction-question">{picks.map(bucket=>{
        const chosen=(mine?.bucket||selected)===bucket;
        return <button key={bucket} aria-pressed={chosen} disabled={!!mine||busy||!live}
          onClick={()=>{choose({key,bucket});setError('');}}>
          {chosen&&<Check size={13}/>}{bucket.replace('-','–')}<span className="sr-only"> runs</span></button>;
      })}</div>
      <button className="primary" disabled={busy||!!mine||!live} onClick={lock}>
        {mine?<><Check size={18}/>Locked · {mine.bucket} runs</>:busy?'Saving…':!live?'Waiting for live score…':
          !user?<><UserRound size={17}/>Sign in to predict</>:<><LockKeyhole size={16}/>Lock prediction</>}
      </button>
      {pick&&!selected&&!busy&&!mine&&<p className="missed" role="status">That over has closed. Choose again for over {m.over}.</p>}
      {!mine&&live&&<p className="deadline">Picks close on the first ball of over {m.over}.</p>}
    </>:<p className="empty">Predictions reopen in the next match.</p>}
    <div className="row rules"><button className="textbtn" onClick={()=>open('rules')}><CircleHelp size={15}/>How to play</button>
      <span>{last?'Over '+last.over+' · +'+last.points+' pts':'Exact +10 · Next range +3'}</span></div>
    {user&&<History picks={history} id={s.id}/>}
    {error&&<p className="error" role="alert">{error}</p>}
  </section>;
}
function Talk({data,user,open,mode,live,visible}){
  const ask=mode==='ask';
  const [question,write]=useState(''),[text,type]=useState(''),[answers,save]=useState([]),[error,fail]=useState(''),[busy,setBusy]=useState(false),[listening,listen]=useState(false);
  const scroll=useRef(), speech=useRef(null);
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  const following=useRef(true);
  const latestMessage=ask?null:data.chat.at(-1)?.id;
  useLayoutEffect(()=>{
    following.current=true;
    const node=scroll.current;
    node.scrollTop=ask&&!answers.length?0:node.scrollHeight;
  },[mode,visible,answers,busy]);
  useLayoutEffect(()=>{
    if(latestMessage&&following.current)scroll.current.scrollTop=scroll.current.scrollHeight;
  },[latestMessage]);
  useEffect(()=>{
    fail('');
    return ()=>{
      if(speech.current){
        speech.current.onerror=null;
        speech.current.abort();
      }
    };
  },[mode,visible,live]);
  async function send(q){
    if(!ask&&!user){open('signin');return;}
    const input=(q||(ask?question:text)).trim();
    if(!input||busy)return;
    setBusy(true);fail('');
    try{
      if(ask){
        const result=await api(base+'/ask',{question:input});
        save(prev=>[...prev.slice(-9),{q:input,...result}]);if(!q)write('');
      }else{await api(base+'/chat',{text:input});type('');}
    }catch(e){fail(e.message);}finally{setBusy(false);}
  }
  function reply(name){
    const mention='@'+name+' ';
    if(mention.length+text.length>280){fail('Shorten your draft before adding a mention.');return;}
    type(mention+text);
    document.querySelector('#talk input[name=message]')?.focus();
  }
  function speak(){
    if(listening){speech.current.stop();return;}
    if(!Speech){fail('Voice input is unavailable in this browser. Type your question below.');return;}
    const r=new Speech();speech.current=r;r.lang='en-IN';
    r.onresult=e=>write(e.results[0][0].transcript);
    r.onerror=()=>fail('Voice input unavailable. Check microphone permissions or type instead.');
    r.onend=()=>{listen(false);speech.current=null;};
    try{r.start();listen(true);}catch{fail('Could not start the microphone. Type your question instead.');}
  }
  return <section className="card talk" id="talk" aria-label="Ask and chat">
    <h2 className="mobile talk-title">{ask?<><MessageCircleQuestion size={19}/>Ask the match</>:<><MessagesSquare size={19}/>Fan chat</>}</h2>
    {!ask&&<Crowd key={data.match.round} data={data} user={user} open={open} live={live}/>}
    <div ref={scroll} className="stream" onScroll={e=>{
      const node=e.currentTarget;
      following.current=node.scrollHeight-node.scrollTop-node.clientHeight<28;
    }} tabIndex={0} role="log" aria-label={ask?"Your questions":"Fan messages"} aria-live="polite">
      {ask?<>{!answers.length&&<div className="assistant">
        <p>Answers from the live scorecard</p>
        {['Who’s the top scorer?','What’s the partnership?',data.match.first?'What’s the required run rate?':'What happened last over?','What did I miss?',...(data.match.first?['Compare both teams']:[]),'Explain the match in Hindi','Who changed the match?'].map(q=><button className="suggestion" key={q} onClick={()=>send(q)} disabled={!live||busy}>{q}<ArrowRight size={15}/></button>)}</div>}
        {answers.map((a,i)=><div key={i} className="exchange"><div>{a.q}</div><p>{a.answer}</p><small>{a.supported?(a.source==='gemini'?'AI + scorecard':'Scorecard'):'Outside match data'} · Match {a.round} · Ball #{a.seq}</small></div>)}
      </>:data.chat.length?<Messages chat={data.chat} user={user} reply={reply} fail={fail}/>:<div className="assistant"><div className="spark"><MessagesSquare/></div><h3>Start the conversation</h3><p>Cheer for a team or call the next shot.</p></div>}
      {busy&&<p className="note">{ask?'Checking the scorecard…':'Checking your message…'}</p>}
    </div>
    {error&&<p className="error" role="alert">{error}</p>}
    {!ask&&!user?<button className="primary join" disabled={!live} onClick={()=>open('signin')}><UserRound size={17}/>Sign in to chat</button>:<form className="composer" onSubmit={e=>{e.preventDefault();send();}}>
      <input name={ask?'question':'message'} autoComplete="off" aria-label={ask?'Ask about the match':'Chat message'} placeholder={ask?'Ask a question…':'Send a message…'} value={ask?question:text} onChange={e=>(ask?write:type)(e.target.value)} maxLength={ask?300:280} readOnly={busy} disabled={!live}/>
      {ask&&Speech&&<button disabled={busy||!live} type="button" aria-label={listening?'Stop listening':'Voice question'} onClick={speak} className={listening?'listening':''}>{listening?<AudioLines/>:<Mic size={18}/>}</button>}
      <button type="submit" aria-label="Send" className="send" disabled={busy||!live||((ask||user)&&!(ask?question:text).trim())}><ArrowUp size={19}/></button>
    </form>}
    {!ask&&<p className="note safety"><ShieldCheck size={14}/>Moderated chat · 5 messages per 10 seconds</p>}
  </section>;
}
// Use the regular signup route. Each visitor gets independent picks and chat limits.
function demoFan(){
  const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  const id=randomId();
  return {name:'Fan '+id.slice(0,5).toUpperCase(),email:id+'@demo.test',password:randomId()};
}
function Auth({onUser,close}){
  const [signup,setMode]=useState(false),[recover,reset]=useState(false),[notice,tell]=useState(''),[busy,setBusy]=useState(''),[error,fail]=useState('');
  const active=useRef(true);
  useEffect(()=>{active.current=true;return ()=>{active.current=false;};},[]);
  async function authenticate(action,body){
    if(busy)return;
    setBusy(action);fail('');
    try{
      if(action==='demo')body=demoFan();
      if(action==='recover'){
        await api('/api/auth/recover',body);
        reset(false);tell('Password reset. Sign in with your new password.');return;
      }
      const result=await api('/api/auth/'+(action==='login'?'login':'signup'),body);
      if(!active.current)return;
      onUser(result);close();
    }catch(e){fail(e.message);}finally{setBusy('');}
  }
  function submit(e){
    e.preventDefault();
    authenticate(recover?'recover':signup?'signup':'login',Object.fromEntries(new FormData(e.currentTarget)));
  }
  return <><h2><UserRound/>{recover?'Reset password':signup?'Create fan account':'Sign in to Krikbuzz'}</h2><p role="status">{recover?'Use the single-use recovery code saved from Account → Security.':notice||'Lock predictions, earn points and chat with fans.'}</p>
    <form className="auth" key={recover?"reset":signup?"signup":"login"} onSubmit={submit}>
      {signup&&<label>Display name<input required name="name" autoComplete="nickname" maxLength={40}/></label>}
      <label>Email<input required type="email" name="email" spellCheck={false} autoComplete="email" maxLength={254}/></label>
      {recover&&<label>Recovery code<input required name="code" autoComplete="off" maxLength={64}/></label>}
      <Password label={recover?'New password':'Password'} fresh={signup||recover}/>
      {!signup&&!recover&&<button type="button" className="textbtn forgot" onClick={()=>{reset(true);fail('');}}>Forgot password?</button>}
      {error&&<p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={!!busy}>{busy&&busy!=='demo'?'Please wait…':recover?'Reset password':signup?'Create account':'Sign in'}<ArrowRight size={17}/></button>
    </form>
    <button className="more" disabled={!!busy} onClick={()=>{if(recover)reset(false);else setMode(!signup);fail('');tell('');}}>{recover?'Back to sign in':signup?'Already a fan? Sign in':'New here? Create an account'}</button>
    {!signup&&!recover&&<div className="demo-fan">
      <button disabled={!!busy} onClick={()=>authenticate('demo')} aria-describedby="demo-note">{busy==='demo'?'Joining…':'Try as a demo fan'}</button>
      <small id="demo-note">No email needed. Access ends when you sign out.</small>
    </div>}</>;
}
function Modal({close,children,title,sheet}){
  const dialog=useRef();
  useLayoutEffect(()=>{
    const d=dialog.current,trigger=document.activeElement;
    d.showModal();
    return ()=>{
      d.close();
      if(trigger?.isConnected)trigger.focus({preventScroll:true});
    };
  },[]);
  return <dialog className={sheet?'menu-sheet':undefined} aria-label={title} ref={dialog} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===dialog.current)close();}}>
    <div className="modal"><button className="close" onClick={close} aria-label="Close"><X size={20}/></button>{children}</div>
  </dialog>;
}
function Board({rows:all,user}){
  const [week,change]=useState(false),[recent,save]=useState(null);
  useEffect(()=>{
    if(!week)return;
    let active=true;
    api(base+'/leaderboard?period=week').then(r=>{if(active)save(r.leaderboard);}).catch(()=>{if(active)save(false);});
    return ()=>{active=false;};
  },[week,all]);
  const rows=week?recent:all;
  return <><h2><Trophy/>Leaderboard</h2><p>{fixtures[matchId].join(' vs ')} · Points update after each over.</p>
    <div className="switch"><button aria-pressed={!week} onClick={()=>change(false)}>All time</button><button aria-pressed={week} onClick={()=>change(true)}>Last 7 days</button></div>
    {!rows?<p>{rows===false?'Standings unavailable.':'Loading standings…'}</p>:!rows.length?<p className="empty">No settled predictions yet. Make a pick to get on the board.</p>:rows.map(r=><div className="rank" key={r.userId}><strong>#{r.rank}</strong><div><b>{r.name}{r.userId===user?.id?' (you)':''}</b><small>{r.correct} exact · {r.played} played</small></div><b>{r.points} pts</b></div>)}</>;
}
function StandingsPreview({rows,visit,user}){
  return <section className="card standings-preview" aria-label="Leading fans">
    <div className="row"><h2><Trophy size={18}/>Leaderboard</h2>
      <button className="textbtn" onClick={()=>visit('leaderboard')}>View all<ChevronRight size={15}/></button>
    </div>
    {rows.length?rows.slice(0,3).map(r=><div className="leader-line" key={r.userId}>
      <strong>#{r.rank}</strong><span>{r.name}{user?.id===r.userId?' (you)':''}</span><b>{r.points} pts</b>
    </div>):<p>Make a prediction to get on the board after the over ends.</p>}
  </section>;
}

function readPage(){
  const url=location.pathname.replace(/\/$/,'').toLowerCase()||'/';
  return Object.hasOwn(pages,url)?url:'/';
}
const pageURL=path=>path+location.search;
function App(){
  const {data,status,caught}=useLive();
  const schedule=useSchedule(status==='Live');
  const [recovery,hold]=useState(null);
  const [modal,open]=useState(''),[alerts,setAlerts]=useState(['on','push'].includes(localStorage.getItem('alerts'))),[notice,tell]=useState('');
  const close=()=>open('');
  const [path,setPath]=useState(readPage),[away,setAway]=useState(false);
  const info=pageInfo(path,matchId);
  const details=matchViews.includes(pages[path]);
  const page=details?'details':path.slice(1)||'match';
  const view=details?pages[path]:'Commentary';
  const matchPage=page==='match'||details;
  useEffect(()=>{
    const prior=window.history.scrollRestoration;
    window.history.scrollRestoration='manual';
    const restore=()=>{close();setPath(readPage());};
    window.addEventListener('popstate',restore);
    return ()=>{window.removeEventListener('popstate',restore);window.history.scrollRestoration=prior;};
  },[]);
  useLayoutEffect(()=>{
    document.title=info.title;
    document.querySelector('meta[name="description"]').content=info.description;
    document.querySelector('meta[property="og:title"]').content=info.title;
    document.querySelector('meta[property="og:description"]').content=info.description;
    const canonical=document.querySelector('link[rel="canonical"]');
    if(canonical){
      canonical.href=new URL(info.url,canonical.href).href;
      document.querySelector('meta[property="og:url"]').content=canonical.href;
    }
    // Scroll after the old scoreboard has left the layout. A focused tab can
    // otherwise pull the browser back to its previous position during a switch.
    window.scrollTo(0,0);
    const frame=requestAnimationFrame(()=>window.scrollTo(0,0));
    return ()=>cancelAnimationFrame(frame);
  },[path]);
  const session=useAccount(status,close,tell);
  const {user,settings,dark,signOut}=session;
  const [history,setHistory]=useState([]);
  // Keep a guest's selection through sign-up. Destroy all private state on exit or user switch.
  const [lastUser,remember]=useState(null),[epoch,reset]=useState(0);
  if(lastUser!==(user?.id??null)){
    if(lastUser){reset(epoch+1);setHistory([]);}
    remember(user?.id??null);
  }
  const inbox=useInbox(data,history,user,settings.events);
  const prefer=values=>session.save(values).catch(e=>tell(e.message));
  const toggleTheme=()=>prefer({theme:dark?'light':'dark'});
  const ready=!!data;
  useEffect(()=>{
    if(!ready)return;
    const observer=new IntersectionObserver(([entry])=>{
      setAway(entry.boundingClientRect.height>0 && entry.boundingClientRect.bottom<=0);
    });
    observer.observe(document.querySelector('.hero'));
    return ()=>observer.disconnect();
  },[ready]);
  useEffect(()=>{const t=setTimeout(()=>tell(''),5000);return ()=>clearTimeout(t);},[notice]);
  const [alertsBusy,pendingAlerts]=useState(false);
  async function toggleAlerts(){
    pendingAlerts(true);
    try{tell(await setWicketAlerts(!alerts));}catch(e){tell(e.message);}
    finally{
      setAlerts(['on','push'].includes(localStorage.getItem('alerts')));
      pendingAlerts(false);
    }
  }
  // Keep the live socket and private drafts mounted while changing the URL.
  function navigate(next,focus=true){
    close();
    if(next!==path){
      window.history.pushState(null,'',pageURL(next));
      setPath(next);
    }else window.scrollTo(0,0);
    if(!focus)return;
    requestAnimationFrame(()=>{
      let target;
      if(matchMedia('(min-width:851px)').matches){
        if(next==='/predict')target=document.querySelector('.choices button:enabled, .predict .primary:enabled');
        if(next==='/chat'||next==='/ask')target=document.querySelector('.composer input:enabled, .join:enabled');
      }
      (target||document.getElementById('match-content'))?.focus({preventScroll:true});
    });
  }
  function visit(where,nextView){
    navigate(where==='match'?'/':'/'+(nextView||where).toLowerCase());
  }
  function follow(event,next){
    if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    navigate(next);
  }
  function showLeaders(){
    if(matchMedia('(max-width:850px)').matches)open('leaders');
    else visit('leaderboard');
  }
  const live=status==='Live';
  const themeName=dark?'Light mode':'Dark mode';
  const themeButton=<button className="icon" title={themeName} aria-label={themeName} onClick={toggleTheme}>{dark?<Sun/>:<Moon/>}</button>;
  const alertsButton=matchId==='demo'&&<button className={'icon alerts-toggle '+(alerts?'on':'')} aria-pressed={alerts} disabled={alertsBusy} title="Wicket alerts" aria-label="Wicket alerts" onClick={toggleAlerts}>{alerts?<BellRing/>:<Bell/>}</button>;
  const matchNav=[['match','Match',Radio],['predict','Predict',Target],['ask','Ask',MessageCircleQuestion],['chat','Chat',MessagesSquare]];
  return <>
    <a href="#match-content" className="skip">Skip to match</a>
    <header><div className="wrap header">
      <button className="brand" onClick={()=>visit('match')} translate="no"><img src="/icon.svg" width="43" height="38" alt=""/>Krikbuzz</button>
      <nav aria-label="Match navigation">
        {[...matchNav,['leaderboard','Leaderboard',Trophy]].map(([value,,Icon])=>{
          const selected=page===value||(value==='match'&&details);
          const url=value==='match'?'/':'/'+value;
          return <a key={value} aria-current={selected?'page':undefined} className={selected?'active':''}
            href={pageURL(url)} onClick={e=>follow(e,url)}><Icon aria-hidden="true" size={17}/>{pages[url]}</a>;
        })}
      </nav>
      <div className="actions">
        <button className="mobile matches-link" aria-haspopup="dialog" onClick={()=>open('matches')} disabled={!data}>Matches<ChevronDown size={16}/></button>
        <button className="icon mobile standings" aria-label="Leaderboard" onClick={()=>open('leaders')}><Trophy/></button>
        <div className="preferences">{themeButton}{alertsButton}</div>
        <button title={user?.role==='admin'?'Admin panel':undefined} className="login" aria-haspopup="dialog" onClick={()=>open(user?'account':'signin')}><UserRound size={17}/><span>{user?.role==='admin'?'Admin panel':user?.name||'Sign in'}</span>
          {user&&<Avatar name={user.name} avatar={settings.avatar}/>}
          {user?.role==='fan'&&<em className="sr-only">Account settings{inbox.unread?', unread match updates':''}</em>}
          {!!inbox.unread&&user?.role==='fan'&&<i className="unread-dot" aria-hidden="true"/>}</button>
      </div>
    </div></header>
    {!data?<main className="wrap opening" id="match-content" tabIndex={-1}>
      <strong>{info.section} · Simulated T10</strong>
      <h1>{info.teams}</h1>
      <p role="status">{status==='Connecting'?'Connecting to the match…':status==='Offline'?'You’re offline. The score will load when you reconnect.':'Trying to reconnect to the match…'}</p>
    </main>:
    <div data-page={page}>
      <MatchStrip schedule={schedule} s={data.match} open={open}/>
      <nav className="mobile match-views" aria-label="Match sections">
        <div className="wrap">{matchViews.map(name=>
          <button key={name} aria-current={page==='details'&&name===view?'page':undefined}
            onClick={()=>visit('details',name)}>{name}</button>
        )}</div>
      </nav>
      <div className={'dock '+(away&&page==='match'?'away':'')}>
        <CompactScore s={data.match} status={status} onMatch={()=>visit('match')}/>
      </div>
      <main className="wrap layout" id="match-content" tabIndex={-1}>
        <h1 className="sr-only">{pages[path]} · Krikbuzz Live · {fixtures[matchId].map(t=>teamName[t]).join(' vs ')} T10</h1>
        <div className="scoreboard" id="live">
          {!live&&<div className="offline" role="status">Showing saved score · {status} · Updates paused</div>}
          <Hero s={data.match} status={status}/>
          <OnField s={data.match}/>
        </div>
        <div className="left">
          <Feed lang={settings.language} setLang={language=>prefer({language})} favourite={settings.player} data={data} open={open} view={view} onView={name=>navigate('/'+name.toLowerCase(),false)}/>
        </div>
        <aside aria-label="Participate">
          <div className="action-page">
            <Predict key={epoch} s={data.match} user={user} history={history} setHistory={setHistory}
              open={name=>name==='leaders'?showLeaders():open(name)} live={live}/>
            <Talk key={user?.id??'guest'} data={data} user={user} open={open} mode={page==='chat'?'chat':'ask'}
              visible={page==='ask'||page==='chat'} live={live}/>
            {page==='leaderboard'&&<section className="card leader-page"><Board rows={data.leaderboard} user={user}/></section>}
          </div>
          {!matchPage&&<div className="match-context">
            <div className="context-lineup card">
              <button className="context-link" onClick={()=>visit('match')}><Radio size={18}/>Live match<ChevronRight size={16}/></button>
              <OnField s={data.match}/>
            </div>
            {(page!=='predict'||data.match.nextOver?.innings===data.match.innings)&&<RecentOvers s={data.match}/>}
            {page==='predict'&&<StandingsPreview rows={data.leaderboard} visit={visit} user={user}/>}
          </div>}
        </aside>
      </main>
      <nav className="bottom" aria-label="Match navigation">{matchNav.map(([value,label,Icon])=>
        <button key={value} aria-current={page===value||(value==='match'&&details)?'page':undefined} onClick={()=>visit(value)}><Icon/>{label}</button>)}
        <button onClick={()=>open('menu')} aria-haspopup="dialog" aria-expanded={modal==='menu'}><Menu/>Menu</button>
      </nav>
    </div>}
    {(notice||caught)&&<div className="toast" role="status">{notice||<>
      <b>Back in sync · {caught.count} {caught.count===1?'delivery':'deliveries'} recovered</b>
      <button className="review-missed" onClick={()=>{hold(caught);open('missed');}}>Review</button>
      <div>{caught.teams.join(' & ')} · {caught.runs} runs · {caught.wickets} wickets · {caught.boundaries} boundaries</div>
    </>}</div>}
    {modal&&<Modal key={modal} close={close} sheet={modal==='menu'} title={({menu:'Menu',matches:'Matches',missed:'Missed deliveries',signin:'Fan sign in',account:user?.role==='admin'?'Admin panel':'Account',leaders:'Leaderboard',catch:'Catch up',rules:'How to play'})[modal]}>
      {modal==='menu'&&<div className="menu-list">
        <h2>Menu</h2>
        <button onClick={()=>open('matches')}><CalendarDays/>All matches<ChevronRight/></button>
        <button onClick={()=>open('leaders')}><Trophy/>Leaderboard<ChevronRight/></button>
        <button onClick={()=>open('catch')}><RotateCcw/>Catch up<ChevronRight/></button>
        <button onClick={()=>open('rules')}><Target/>Prediction rules<ChevronRight/></button>
        <button onClick={()=>open(user?'account':'signin')}><UserRound/>{user?.role==='admin'?'Admin panel':user?'My profile':'Sign in'}<ChevronRight/></button>
        <button className="menu-theme" onClick={toggleTheme}>{dark?<Sun/>:<Moon/>}{themeName}</button>
        {matchId==='demo'&&<button aria-pressed={alerts} disabled={alertsBusy} onClick={()=>{close();toggleAlerts();}}>
          {alerts?<BellRing/>:<Bell/>}Wicket alerts<small>{alerts?'On':'Off'}</small>
        </button>}
      </div>}
      {modal==='matches'&&data&&<Matches favourite={settings.team} schedule={schedule} s={data.match} close={close}/>}
      {modal==='missed'&&data&&<Catchup balls={recovery.review} lastResult={data.match.lastResult} recovered={recovery}/>}
      {modal==='signin'&&<Auth onUser={session.accept} close={close}/>}
      {modal==='account'&&user?.role==='admin'&&<Admin data={data} live={live} signOut={signOut}/>}
      {modal==='account'&&user?.role==='fan'&&<Account key={user.id} session={session} data={data} inbox={inbox}/>}
      {modal==='leaders'&&<Board rows={data?.leaderboard||[]} user={user}/>}
      {modal==='catch'&&<Catchup balls={data.balls} lastResult={data.match.lastResult}/>}
      {modal==='rules'&&<><h2><Target/>How to play</h2><p>Choose how many runs the batting team will score in the next over. Extras count. Sign in and lock your pick before the first delivery, even if it’s a wide.</p><p>Earn 10 points for the right range, 3 for the neighbouring range, or 0 otherwise. A pick for an unplayed over is cancelled.</p><button className="primary" onClick={close}>Got it</button></>}
    </Modal>}
  </>;
}
createRoot(document.getElementById('root')).render(<App/>);
if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{});
