import {useLayoutEffect,useState,useRef} from 'react';
import {ArrowLeft,Bell,ChevronRight,Eye,EyeOff,Flag,KeyRound,LogOut,MonitorSmartphone,Settings2,ShieldCheck,Target,Trophy,UserRound,UserRoundPlus} from 'lucide-react';
import {api,matchId} from './live.js';
import {teams,teamName,resultText} from '../server/fixtures.js';
import {Profile} from './League.jsx';

const avatars={initials:'Initials',bat:'Bat',ball:'Ball',cup:'Trophy',flag:'Flag'};
const initials=name=>name.split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase();
export function Avatar({name,avatar}){
  const Icon={cup:Trophy,flag:Flag}[avatar];
  const symbol=avatar==='ball'?'🔴':avatar==='bat'?'🏏':initials(name);
  return <b className="fan-avatar" aria-hidden="true" data-symbol={Icon?undefined:symbol}>{Icon&&<Icon size={18}/>}</b>;
}
export function Password({label='Password',name='password',fresh=false}){
  const [show,toggle]=useState(false);
  return <div className="secret"><label>{label}<input required name={name} type={show?'text':'password'} minLength={8} maxLength={128} placeholder="At least 8 characters" autoComplete={fresh?'new-password':'current-password'}/></label>
    <button type="button" aria-label={(show?'Hide ':'Show ')+label.toLowerCase()} onClick={()=>toggle(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button>
  </div>;
}

const types={wicket:'Wickets',boundary:'Fours and sixes',result:'Match results',pick:'Prediction scores'};
export function useInbox(data,history,user,events=[]){
  const key='read-'+matchId+'-'+user?.id;
  const [seen,mark]=useState({});
  const cursor=seen[key]??Number(localStorage.getItem(key)||0);
  const items=[];
  if(user&&data){
    for(const b of data.balls){
      const label=b.team+' · '+b.label+' · ';
      if(b.wicket)items.push({type:'wicket',ts:b.ts,line:label+b.bowler+' dismissed '+b.batter});
      if([4,6].includes(b.outcome))items.push({type:'boundary',ts:b.ts,line:label+b.batter+' hit a '+(b.runs===4?'four':'six')});
    }
    const m=data.match;
    if(m.innings===2&&m.finished)items.push({type:'result',ts:data.balls.at(-1)?.ts,line:'Match '+m.round+' · '+resultText(m)});
    else if(m.lastResult?.ts)items.push({type:'result',ts:m.lastResult.ts,line:'Match '+m.lastResult.round+' · '+m.lastResult.result});
    for(const p of history)if(p.settledAt)items.push({type:'pick',ts:p.settledAt,line:'Match '+p.round+' · Over '+p.over+' scored '+p.actual+' · +'+p.points+' pts'});
  }
  const list=items.filter(x=>events.includes(x.type)).sort((a,b)=>b.ts-a.ts).slice(0,24);
  return {list,cursor,unread:list.filter(x=>x.ts>cursor).length,read(){
    const time=list[0]?.ts||0;
    localStorage.setItem(key,String(time));mark({[key]:time});
  }};
}

export function Account({session,data,inbox}){
  const {account:{user,demo,sessions},settings,save,accept,signOut,refresh}=session;
  const [page,set]=useState('home'),[error,fail]=useState(''),[note,tell]=useState(''),[busy,wait]=useState(false);
  const [avatar,choose]=useState(settings.avatar||'initials'),[code,reveal]=useState('');
  const root=useRef();
  useLayoutEffect(()=>{
    root.current.closest('dialog').scrollTop=0;
    root.current.querySelector('h2')?.focus({preventScroll:true});
  },[page]);
  const security=['password','recovery','sessions'].includes(page);
  function go(next,msg=''){
    set(next);fail('');tell(msg);reveal('');choose(settings.avatar||'initials');
  }
  const row=(key,Icon,label,detail)=> <button type="button" className="setting-row" onClick={()=>go(key)} disabled={busy}>
    <Icon size={19}/>{label}{detail&&<small>{detail}</small>}<ChevronRight size={16}/></button>;
  async function submit(e){
    e.preventDefault();
    if(busy)return;
    wait(true);fail('');tell('');
    const form=new FormData(e.currentTarget),body=Object.fromEntries(form);
    try{
      if(page==='edit'||page==='prefs'){
        await save(page==='edit'?{...body,avatar}:{...body,events:form.getAll('events')});
        go('home','Changes saved.');
      }else if(page==='sessions'){
        const scope=e.nativeEvent.submitter.value;
        await api('/api/account/sessions',{scope});
        if(scope==='all')signOut(true);
        else{await refresh();go('security','Other sessions ended.');}
      }else if(page==='recovery'){
        reveal((await api('/api/account/recovery',body)).code);
        refresh();
      }else{
        accept(await api('/api/account/'+page,body));
        go('home',page==='upgrade'?'Account saved. Your picks are still here.':'Password updated. Other sessions ended.');
      }
    }catch(e){fail(e.message);}finally{wait(false);}
  }
  const titles={edit:'Edit profile',prefs:'Preferences',security:'Security',password:'Change password',upgrade:'Save demo account',sessions:'Active sessions',recovery:'Recovery code',inbox:'Match updates',stats:'My predictions'};
  return <section ref={root} className="account">
    {page==='home'?<>
      <div className="fan-head"><Avatar name={user.name} avatar={settings.avatar}/><div><h2 tabIndex={-1}>{user.name}</h2><p>{demo?'Demo fan · Save before signing out':user.email}</p></div></div>
      {demo&&<button className="primary" onClick={()=>go('upgrade')}><UserRoundPlus size={17}/>Save demo account</button>}
      {row('edit',UserRound,'Edit profile')}
      {row('stats',Target,'My predictions')}
      {row('inbox',Bell,'Match updates',inbox.unread?inbox.unread+' new':'')}
      {row('prefs',Settings2,'Preferences')}
      {row('security',ShieldCheck,'Security')}
      <button className="setting-row signout" onClick={()=>signOut()}><LogOut size={18}/>Sign out</button>
    </>:<>
      <button className="textbtn back" disabled={busy} onClick={()=>go(security?'security':'home')}><ArrowLeft size={16}/>{security?'Security':'Account'}</button>
      <h2 tabIndex={-1}>{titles[page]}</h2>
    </>}
    {note&&<p role="status">{note}</p>}
    {page==='stats'&&<Profile seq={data?.match.overTotals.length}/>}
    {page==='inbox'&&<>
      <div className="row"><small>Recent updates on this device</small><button className="textbtn" disabled={!inbox.unread} onClick={inbox.read}>Mark all read</button></div>
      {!inbox.list.length&&<p>No updates yet. Choose events in Preferences.</p>}
      {inbox.list.map((x,i)=><div key={i} className={'update '+(x.ts>inbox.cursor?'unread':'')}><small>{x.ts>inbox.cursor?'New · ':''}{new Date(x.ts).toLocaleTimeString()}</small><p>{x.line}</p></div>)}
    </>}
    {page==='security'&&<>
      {demo?<p>Save your demo account to set a password and generate a recovery code.</p>:<>
        {row('password',KeyRound,'Change password')}
        {row('recovery',ShieldCheck,'Recovery code',settings.hasRecovery?'Active':'Set up')}
      </>}
      {row('sessions',MonitorSmartphone,'Active sessions',String(sessions?.length??'…'))}
    </>}
    <form className="auth" key={page} onSubmit={submit}>
      {page==='edit'&&<>
        <fieldset><legend>Avatar</legend><div className="avatars">{Object.entries(avatars).map(([id,label])=>
          <button type="button" key={id} aria-label={id==='initials'?initials(user.name)+' initials':label} aria-pressed={avatar===id} onClick={()=>choose(id)}><Avatar name={user.name} avatar={id}/></button>)}</div></fieldset>
        <label>Display name<input required name="name" defaultValue={user.name} maxLength={40} autoComplete="nickname"/></label>
        <small>Visible in chat and on the leaderboard.</small>
        <label>Favourite team<select name="team" defaultValue={settings.team}><option value="">No preference</option>{Object.entries(teamName).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
        <label>Favourite player<select name="player" defaultValue={settings.player}><option value="">No preference</option>{Object.entries(teams).map(([k,names])=><optgroup key={k} label={teamName[k]}>{names.map(n=><option key={n}>{n}</option>)}</optgroup>)}</select></label>
      </>}
      {page==='prefs'&&<>
        <label>Theme<select name="theme" defaultValue={settings.theme}><option value="system">Use device setting</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <label>Commentary language<select name="language" defaultValue={settings.language}><option value="en">English</option><option value="hi">हिन्दी</option><option value="mix">Hinglish</option></select></label>
        <fieldset><legend>Match updates</legend><small>In-app only. Wicket alerts on your device are separate.</small>
          {Object.entries(types).map(([id,label])=><label key={id} className="event-option">{label}<input type="checkbox" name="events" value={id} defaultChecked={settings.events?.includes(id)}/></label>)}
        </fieldset>
      </>}
      {page==='sessions'&&<>
        {sessions?.map((s,i)=><div className="update" key={i}><b>{s.current?'This session':'Other session'}</b><p>Expires {new Date(s.expires).toLocaleString()}</p></div>)}
        {sessions?.length>1&&<button className="primary" value="others" disabled={busy}>Sign out other sessions</button>}
        <button className="more signout" value="all" disabled={busy}>Sign out everywhere</button>
      </>}
      {page==='upgrade'&&<><p>Keep your predictions and points when you switch devices.</p><label>Email<input type="email" autoComplete="email" name="email" required maxLength={254}/></label></>}
      {page==='password'&&<p>Changing your password ends other sessions and clears your recovery code.</p>}
      {page==='recovery'&&<p>Save this single-use code somewhere private. It is shown once. A new code replaces your previous one.</p>}
      {code?<code role="status">{code}</code>:<>
        {['password','recovery'].includes(page)&&<Password name="currentPassword" label="Current password"/>}
        {['password','upgrade'].includes(page)&&<Password label="New password" fresh/>}
        {error&&<p className="error" role="alert">{error}</p>}
        {['edit','prefs','recovery','upgrade','password'].includes(page)&&<button className="primary" disabled={busy}>{busy?'Saving…':page==='recovery'?'Generate code':page==='upgrade'?'Save account':'Save changes'}</button>}
      </>}
    </form>
  </section>;
}
