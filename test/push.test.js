import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import webpush from 'web-push';
import {openStore} from '../server/store.js';
import {makePush,validateSubscription} from '../server/push.js';

const subscription=()=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+randomBytes(12).toString('hex'),
  keys:{auth:randomBytes(16).toString('base64url'),p256dh:webpush.generateVAPIDKeys().publicKey}});

test('push storage is idempotent and unsubscribe requires the matching auth value',t=>{
  const db=openStore(':memory:');
  t.after(()=>db.close());
  const sub=validateSubscription(subscription());
  db.subscribe(sub);db.subscribe(sub);
  assert.equal(db.subscriptions().length,1);
  db.forget({...sub,keys:subscription().keys});
  assert.equal(db.subscriptions().length,1);
  db.forget(sub);
  assert.equal(db.subscriptions().length,0);
  for(const endpoint of ['http://127.0.0.1/test','https://fcm.googleapis.com.example.org/test','http://fcm.googleapis.com/test','https://fcm.googleapis.com:8080/test']){
    assert.throws(()=>validateSubscription({...sub,endpoint}),{status:400});
  }
  assert.throws(()=>validateSubscription({...sub,keys:{}}),{status:400});
});

test('only wickets produce encrypted push requests and stale endpoints are retired',async t=>{
  const db=openStore(':memory:');
  t.after(()=>db.close());
  let calls=0;
  const push=makePush({...webpush.generateVAPIDKeys(),subject:'mailto:desk@example.test',
    send:async(sub,payload,options)=>{
      const details=webpush.generateRequestDetails(sub,payload,options);
      if(details.body.byteLength>0&&details.headers.Authorization&&JSON.parse(payload).tag==='wicket-2')calls++;
      throw Object.assign(Error(),{statusCode:410});
    }});
  db.subscribe(subscription());
  await push.wicket(db,db.deliver(6).ball);
  assert.equal(calls,0);
  await push.wicket(db,db.deliver('W').ball);
  assert.equal(calls,1);
  assert.equal(db.subscriptions().length,0);
});

test('a background push displays a notification without an open page',async()=>{
  const handlers={},notifications=[];
  const self={addEventListener:(type,fn)=>handlers[type]=fn,registration:{showNotification:(...args)=>notifications.push(args)}};
  runInNewContext(readFileSync('public/sw.js','utf8'),{self,SHELL_FILES:[]});
  const data={title:'Wicket · IND 24/2',body:'Bowled',tag:'wicket-20'};
  handlers.push({data:{json:()=>data},waitUntil:()=>{}});
  assert.equal(notifications[0][0],data.title);
  assert.equal(notifications[0][1].tag,data.tag);
});
