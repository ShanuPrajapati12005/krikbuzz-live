import webpush from 'web-push';
import {check} from './store.js';

// Only browser push services may receive an outbound request.
export function validateSubscription(sub) {
  let url;
  try{if(typeof sub?.endpoint==='string'&&sub.endpoint.length<=2048)url=new URL(sub.endpoint);}catch{}
  const host=url?.hostname||'';
  const provider=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','wns.windows.com'].includes(host)
    ||/^[a-z0-9-]+\.(notify\.windows\.com|push\.apple\.com|push\.services\.mozilla\.com)$/.test(host);
  check(provider&&url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&!url.hash&&url.pathname.length>1,400,'Unknown push service.');
  const {auth,p256dh}=sub.keys||{};
  check(typeof auth==='string'&&/^[\w-]{22}$/.test(auth)&&typeof p256dh==='string'&&/^[\w-]{87}$/.test(p256dh)
    &&Buffer.from(p256dh,'base64url')[0]===4,400,'Invalid subscription keys.');
  return {endpoint:url.href,keys:{auth,p256dh}};
}
export function makePush({publicKey,privateKey,subject,send=webpush.sendNotification.bind(webpush)}={}){
  if(!publicKey||!privateKey||!subject)return null;
  const vapidDetails={publicKey,privateKey,subject};
  webpush.setVapidDetails(subject,publicKey,privateKey);
  return {
    publicKey,
    async wicket(store,ball) {
      if(!ball.wicket)return;
      const queue=store.subscriptions();
      const payload=JSON.stringify({title:'Wicket · '+ball.team+' '+ball.score.runs+'/'+ball.score.wickets,
        body:ball.commentary,tag:'wicket-'+ball.seq});
      // A slow push service cannot hold up the simulator or flood it with sockets.
      const worker=async()=>{
        while(queue.length){
          const sub=queue.pop();
          try{
            await send(sub,payload,{vapidDetails,TTL:60,timeout:5000,urgency:'high'});
          }catch(e){
            if([404,410].includes(e.statusCode))store.forget(sub);
          }
        }
      };
      await Promise.all(Array.from({length:Math.min(queue.length,8)},worker));
    },
  };
}
