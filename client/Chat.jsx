import {useState} from 'react';
import {Ellipsis} from 'lucide-react';
import {api,base,matchId} from './live.js';

export function Messages({chat,user,reply,fail}){
  const key='muted-'+matchId+'-'+user?.id;
  const [muted,setMuted]=useState(()=>{
    try{const list=JSON.parse(localStorage.getItem(key));return Array.isArray(list)?list.filter(Number.isSafeInteger):[];}catch{return [];}
  });
  const [active,show]=useState(null),[notice,note]=useState('');
  const admin=user?.role==='admin';
  function save(list){
    setMuted(list);localStorage.setItem(key,JSON.stringify(list));show(null);
  }
  async function handle(path,id){
    show(null);fail('');note('');
    try{
      await api(base+path,{id});
      if(path==='/chat/report')note('Report sent to the match admin.');
    }catch(e){fail(e.message);}
  }
  return <>
    {!!muted.length&&<button className="textbtn unmute" onClick={()=>save([])}>Unmute all ({muted.length})</button>}
    {chat.filter(c=>!muted.includes(c.userId)).map(c=>{
      const mine=user?.id===c.userId;
      return <div key={c.id} className={'message '+(mine?'own':'')}>
        <b>{c.name}</b><small>{new Date(c.ts).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</small>
        {admin?<button className="textbtn" onClick={()=>handle('/admin/remove',c.id)}>Remove</button>:user&&
          <button className="message-options" aria-label={'Actions for '+c.name} aria-expanded={active===c.id}
            onClick={()=>{note('');show(active===c.id?null:c.id);}}><Ellipsis size={18}/></button>}
        <p>{c.text}</p>
        {active===c.id&&<div className="msg-tools">
          {mine?<button onClick={()=>handle('/chat/delete',c.id)}>Delete message</button>:<>
            <button onClick={()=>{reply(c.name);show(null);}}>Reply</button>
            <button onClick={()=>save([...muted,c.userId])}>Mute</button>
            <button onClick={()=>handle('/chat/report',c.id)}>Report</button>
          </>}
        </div>}
      </div>;
    })}
    {notice&&<p className="note" role="status">{notice}</p>}
  </>;
}
