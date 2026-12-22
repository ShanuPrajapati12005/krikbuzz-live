import {useEffect,useState,useRef} from 'react';
import {api} from './live.js';

const readDevice=()=>({theme:localStorage.getItem('theme')||'system',language:localStorage.getItem('language')||'en'});
const system=matchMedia('(prefers-color-scheme: dark)');

export function useAccount(status,close,tell){
  const [account,update]=useState(null),[device,change]=useState(readDevice);
  const [night,setNight]=useState(system.matches),request=useRef(0);
  const settings=account?.settings;
  const {theme,language}=account?.configured?settings:device;
  const dark=theme==='system'?night:theme==='dark';
  useEffect(()=>{
    const sync=()=>setNight(system.matches);
    system.addEventListener('change',sync);
    return ()=>system.removeEventListener('change',sync);
  },[]);
  useEffect(()=>{
    document.documentElement.dataset.theme=dark?'dark':'light';
    document.querySelector('meta[name=theme-color]').content=dark?'#0c1322':'#f3f5f9';
  },[dark]);
  async function refresh(){
    if(!localStorage.getItem('token'))return;
    const id=++request.current;
    try{
      const info=await api('/api/auth/me');
      if(id===request.current)update(info);
    }catch(e){if(id===request.current&&e.status!==401)tell('Could not refresh account. Retrying automatically.');}
  }
  function clear(){
    request.current++;
    update(null);close();
  }
  function signOut(revoked=false){
    if(revoked!==true&&localStorage.getItem('token'))api('/api/auth/logout',{}).catch(e=>{
      if(e.message!=='Account changed.')tell('Signed out here. Could not reach the server to end the session.');
    });
    localStorage.removeItem('token');
    clear();
  }
  function accept({token,user}){
    localStorage.setItem('token',token);
    update({user,demo:/^[a-f0-9]{32}@demo\.test$/.test(user.email)});
    refresh();
  }
  useEffect(()=>{
    function sync(e){
      if(e.key===null||e.key==='token'){clear();refresh();}
      if(e.key==='theme'||e.key==='language')change(readDevice());
      if(e.key==='account-updated')refresh();
    }
    function expired(){clear();tell('Session ended. Sign in again to predict or chat.');}
    window.addEventListener('storage',sync);
    window.addEventListener('session-expired',expired);
    return ()=>{
      window.removeEventListener('storage',sync);
      window.removeEventListener('session-expired',expired);
    };
  },[]);
  useEffect(()=>{
    if(status!=='Live')return;
    refresh();
    const timer=setInterval(refresh,60000);
    window.addEventListener('focus',refresh);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[status]);
  async function save(values){
    if(!account){
      for(const key of ['theme','language'])if(values[key])localStorage.setItem(key,values[key]);
      change(readDevice());return;
    }
    const info=await api('/api/account/preferences',{...(!account.configured?device:{}),...values});
    request.current++;
    update(info);
    localStorage.setItem('account-updated',String(Date.now()));
  }
  return {account,user:account?.user,settings:{...settings,theme,language},dark,save,refresh,accept,signOut};
}
