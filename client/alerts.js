import {api,base} from './live.js';

export async function setWicketAlerts(enabled) {
  if(!enabled){
    localStorage.setItem('alerts','off');
    const registration=await navigator.serviceWorker?.getRegistration();
    const sub=await registration?.pushManager?.getSubscription();
    if(sub){
      const subscription=sub.toJSON();
      await sub.unsubscribe();
      await api(base+'/push',{subscription,enabled:false}).catch(()=>{});
    }
    return 'Wicket alerts off';
  }
  if(!('Notification' in window)||!navigator.serviceWorker||await Notification.requestPermission()!=='granted'){
    throw Error('Allow notifications in your browser to get wicket alerts.');
  }
  const registration=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>
    setTimeout(()=>reject(Error('Notifications unavailable. Reload the match and retry.')),5000))]);
  localStorage.setItem('alerts','on');
  if(registration.pushManager){
    try{
      const {publicKey}=await api(base+'/push');
      if(publicKey){
        const sub=await registration.pushManager.getSubscription()||await registration.pushManager.subscribe({
          userVisibleOnly:true,applicationServerKey:publicKey,
        });
        await api(base+'/push',{subscription:sub.toJSON(),enabled:true});
        localStorage.setItem('alerts','push');
        return 'Wicket alerts on, even with this tab closed.';
      }
    }catch{/* Foreground alerts still work if the push service is unreachable. */}
  }
  return 'Wicket alerts on while this tab is connected.';
}
