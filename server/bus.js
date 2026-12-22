import {createClient} from 'redis';

function connection(url) {
  const redis=createClient({url,disableOfflineQueue:true,socket:{connectTimeout:3500}});
  redis.on('error',()=>console.warn('Redis unavailable. The primary match continues.'));
  return redis;
}
export function publisher(url,channel){
  if(!url)return undefined;
  const redis=connection(url);
  void redis.connect().catch(()=>{});
  return {
    publish(data){
      if(redis.isReady)void redis.publish(channel,data).catch(()=>{});
    },
    ready:()=>redis.isReady,
    close:()=>{if(redis.isOpen)redis.destroy();},
  };
}
export function subscribe(url,channel,onMessage,offline){
  const redis=connection(url);
  let subscribed=false;
  redis.on('reconnecting',offline);
  redis.on('error',offline);
  const start=async()=>{
    await redis.connect();
    await redis.subscribe(channel,data=>{
      try{
        const frame=JSON.parse(data);
        if(['ball','chat','support','removed','commentary','summary'].includes(frame.type))onMessage(frame);
      }catch{offline();}
    });
    subscribed=true;
  };
  return {start,ready:()=>subscribed&&redis.isReady,close:()=>{if(redis.isOpen)redis.destroy();}};
}
