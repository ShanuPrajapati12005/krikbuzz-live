import {publicOrigin,registerSite} from './site.js';
import {fixtures} from './fixtures.js';
import {validateSubscription} from './push.js';
import express from 'express';
import { createServer } from 'node:http';
import { openStore, check } from './store.js';
import { createHub, publicMatch, cursor } from './hub.js';
import { abusive,makeAI } from './intelligence.js';

function throttle(limit, period) {
  const seen=new Map();
  return (req,res,next)=>{
    const now=Date.now(), key=req.user?.id ?? req.ip;
    if (seen.size>500) for (const [k,entries] of seen) if (entries.at(-1)<=now-period) seen.delete(k);
    const list=(seen.get(key) || []).filter(ts=>ts>now-period);
    if (list.length>=limit) {
      res.set('Retry-After',String(Math.ceil((list[0]+period-now)/1000)));
      return res.status(429).json({error:'Too many requests. Wait a few seconds, then try again.'});
    }
    list.push(now); seen.set(key,list);
    next();
  };
}
function input(s,max,min=1) {
  check(typeof s==='string' && s.trim().length>=min && s.length<=max,400,'Please check your input.');
  return s.trim();
}
function credentials(body) {
  const email = input(body.email,254).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),400,'Use a valid email address.');
  check(typeof body.password==='string' && body.password.length>=8 && body.password.length<=128,400,'Password must be 8–128 characters.');
  return {email,password:body.password};
}

export async function createApp({path=':memory:', interval=2700, seed=true, ai=makeAI(), admin, proxy=false,publisher,notifications,aiWhileWatching=false,publicUrl}={}) {
  const origin=publicOrigin(publicUrl);
  const store = openStore(path);
  if (admin) {
    const creds=credentials(admin);
    check(creds.password.length>=14,400,'Admin password must have at least 14 characters.');
    if (!store.userByEmail(creds.email)) await store.register({...creds,name:'Match desk'},'admin');
    check(store.userByEmail(creds.email).role==='admin',409,'This email already belongs to a fan.');
  }
  if (seed && !store.state().seq) {
    const start=[1,0,4,2,1,6,0,1,'Wd',1,'W',0,4,2,1,4,1];
    start.forEach((v,i)=>store.deliver(v,Date.now()-(start.length-i)*2700));
  }
  const ids=Object.keys(fixtures);
  const other=store.forMatch('rivals');
  if(seed&&!other.state().seq){
    Array.from({length:38},(_,i)=>other.deliver(undefined,Date.now()-(38-i)*interval));
  }
  const app=express();
  const server=createServer(app);
  const hub=createHub(server,store,screenState,{publish:publisher?.publish});
  function screenState(store) {
    const match=publicMatch(store.state());
    return {
      match, support:store.support(match),chat:store.messages(), leaderboard:store.leaders(), recap:store.recap(),
      ai:ai.status(), watching:hub.count(store.id),
    };
  }
  let stopped=false;
  async function enrich(store,{state:s,ball:b}) {
    const text=await ai.comment(b,s);
    if (stopped) return;
    if (text) {
      store.updateComment(b,text);
      hub.broadcast({matchId:s.id,type:'commentary',seq:b.seq,commentary:text,source:'gemini'});
    }
    if (!b.inningsEnd) return;
    const summary=await ai.recap(s,store.inningsBalls(b.round,b.innings));
    if(!summary||stopped)return;
    store.updateRecap(b.round,b.innings,summary);
    hub.broadcast({matchId:s.id,type:'summary',recap:{...summary,round:b.round,innings:b.innings}});
  }
  function tick(outcome,id='demo') {
    return deliver(store.forMatch(id),outcome);
  }
  let scheduleJSON,results;
  function deliver(store,outcome){
    const event=store.deliver(outcome);
    const {state:s,ball:b}=event;
    scheduleJSON=undefined;
    if(b.inningsEnd&&b.innings===2)results=undefined;
    const update = { ...b, match:publicMatch(s) };
    if (b.overEnd) update.leaderboard = store.leaders();
    if (b.inningsEnd) update.recap = store.recap();
    hub.broadcast(update);
    if(b.wicket&&notifications&&s.id==='demo')setImmediate(()=>{
      if(!stopped)void notifications.wicket(store,b).catch(()=>console.warn('Wicket notification failed.'));
    });
    // Optional local cost control. A second hub can have viewers the primary cannot see.
    if (ai.enabled&&(publisher||hub.count(store.id)>0||(!aiWhileWatching&&store.id==='demo'))) void enrich(store,event).catch(()=>console.warn('Optional commentary update failed.'));
    return b;
  }
  const timer = interval ? setInterval(()=>{for(const id of ids)tick(undefined,id);},interval) : null;
  app.disable('x-powered-by');
  if (proxy) app.set('trust proxy',1);
  app.use((req,res,next)=>{
    res.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"});
    if(req.path.startsWith('/api/')) res.set('Cache-Control','no-store');
    next();
  });
  app.use(express.json({limit:'8kb'}));
  app.get('/api/health',(req,res)=>res.json({status:'ok'}));
  const authLimit=throttle(15,60000);
  function auth(req,res,next) {
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    req.user=token && store.session(token);
    check(req.user,401,'Please sign in to continue.');
    req.token=token;
    next();
  }
  app.post('/api/auth/signup',authLimit,async(req,res)=>{
    const body=req.body ?? {};
    const name=input(body.name,40);
    check(!abusive(name),422,'Please choose a respectful display name.');
    const user=await store.register({...credentials(body),name});
    res.status(201).json(store.issue(user));
  });
  app.post('/api/auth/login',authLimit,async(req,res)=>{
    const {email,password}=credentials(req.body ?? {});
    res.json(store.issue(await store.login(email,password)));
  });
  app.post('/api/auth/logout',auth,(req,res)=>{store.logout(req.token);res.json({ok:true});});
  const account=store.account;
  const accountLimit=throttle(10,60000);
  const profileInfo=(req,res)=>res.json(account.info(req.user,req.token));
  app.get('/api/auth/me',auth,profileInfo);
  app.post('/api/account/preferences',auth,throttle(40,60000),(req,res)=>{
    const body=req.body??{};
    const name=body.name===undefined?undefined:input(body.name,40);
    if(name)check(!abusive(name),422,'Please choose a respectful display name.');
    account.save(req.user,body,name);
    req.user=store.session(req.token);
    if(name)for(const id of ids){
      hub.broadcast({type:'identity',matchId:id,userId:req.user.id,name});
    }
    profileInfo(req,res);
  });
  app.post('/api/account/sessions',auth,(req,res)=>{
    check(['others','all'].includes(req.body?.scope),400,'Choose which sessions to end.');
    account.invalidate(req.user.id,req.body.scope==='others'?req.token:undefined);
    res.json({ok:true});
  });
  async function confirm(req){
    const login=credentials({email:req.user.email,password:req.body?.currentPassword});
    try{await store.login(login.email,login.password);}
    catch(e){if(e.status===401)check(false,400,'Current password is incorrect.');throw e;}
    account.validate(req.user,req.token);
  }
  app.post('/api/account/recovery',auth,accountLimit,async(req,res)=>{
    await confirm(req);
    res.json({code:account.issueCode(req.user,req.token)});
  });
  app.post('/api/auth/recover',authLimit,async(req,res)=>{
    const creds=credentials(req.body??{}),code=input(req.body?.code,64);
    const owner=account.recoveryOwner(creds.email,code);
    await account.replace(owner,null,creds,'recover',code);
    res.json({ok:true});
  });
  for(const mode of ['upgrade','password']){
    app.post('/api/account/'+mode,auth,accountLimit,async(req,res)=>{
      const body=req.body??{};
      const creds=credentials({email:mode==='upgrade'?body.email:req.user.email,password:body.password});
      if(mode==='password')await confirm(req);
      await account.replace(req.user,req.token,creds,mode);
      res.json(store.issue({...req.user,email:creds.email}));
    });
  }
  app.get('/api/matches',(req,res)=>res.json({matches:ids.map(id=>publicMatch(store.forMatch(id).state()))}));
  // Readers share one serialized score strip until the next ball. Results only change at the end of a chase.
  app.get('/api/schedule',(req,res)=>{
    results??=ids.flatMap(id=>store.forMatch(id).completed()).sort((a,b)=>b.ts-a.ts);
    scheduleJSON??=JSON.stringify({results,live:ids.map(id=>{
      const {round,team,opponent,overs,runs,wickets,first,finished}=store.forMatch(id).state();
      return {id,round,team,opponent,overs,runs,wickets,first:first&&{runs:first.runs,wickets:first.wickets},target:first?first.runs+1:null,finished};
    })});
    res.type('json').send(scheduleJSON);
  });
  const chatLimit=throttle(5,10000),questionLimit=throttle(24,60000),crowdLimit=throttle(12,10000);
  function registerRoutes(store){
    const router=express.Router();
    app.use('/api/matches/'+store.id,router);
    router.get('/',(req,res)=>{
      const state=screenState(store);
      const {round,innings}=state.match;
      const balls=innings===2 ? store.inningsBalls(round,1) : [];
      balls.push(...store.inningsBalls(round,innings));
      res.json({...state, balls});
    });
    router.get('/push',(req,res)=>res.json({publicKey:notifications?.publicKey??null}));
    router.post('/push',throttle(10,60000),(req,res)=>{
      const sub=validateSubscription(req.body?.subscription);
      if(req.body.enabled===false)store.forget(sub);
      else {
        check(notifications,503,'Background alerts are not configured.');
        store.subscribe(sub);
      }
      res.json({ok:true});
    });
    router.get('/balls',(req,res)=>{
      let since=cursor(req.query.since);
      const last=store.state().seq;
      res.type('json');
      let sep='';
      res.write('{"balls":[');
      function stream() {
        if (res.destroyed) return;
        if (since>=last) return res.end(']}');
        const rows=store.balls(since,Math.min(250,last-since));
        since=rows.at(-1).seq;
        const ok=res.write(sep+rows.map(b=>JSON.stringify(b)).join(','));
        sep=',';
        if(ok) setImmediate(stream);
        else res.once('drain',stream);
      }
      stream();
    });
    router.post('/predictions',auth,(req,res)=>res.status(201).json({prediction:store.predict(req.user.id,req.body ?? {})}));
    router.get('/predictions',auth,(req,res)=>res.json({predictions:store.picks(req.user.id),points:store.ownPoints(req.user.id)}));
    router.get('/leaderboard',(req,res)=>res.json({leaderboard:store.leaders(req.query.period==='week')}));
    router.get('/chat',(req,res)=>res.json({messages:store.messages()}));
    router.post('/chat',auth,chatLimit,async(req,res)=>{
      store.canPost(req.user.id);
      const text=input(req.body?.text,280);
      const decision=await ai.moderate(text);
      check(decision!=='block',422,'Please keep the chat respectful.');
      check(decision==='allow',503,'Moderation is unavailable. Please try again shortly.');
      store.account.validate(req.user,req.token);
      const message=store.chat(req.user.id,text,Date.now());
      hub.broadcast({type:'chat',matchId:store.id,...message});
      res.status(201).json({message});
    });
    router.post('/chat/report',auth,throttle(10,60000),(req,res)=>{
      const id=req.body?.id;
      check(Number.isSafeInteger(id),400,'Invalid message.');
      store.report(req.user.id,id);
      res.json({ok:true});
    });
    router.post('/chat/delete',auth,(req,res)=>{
      const id=req.body?.id;
      check(Number.isSafeInteger(id),400,'Invalid message.');
      store.hide(id,req.user.id);
      hub.broadcast({type:'removed',id,matchId:store.id});
      res.json({ok:true});
    });
    router.post('/ask',questionLimit,async(req,res)=>{
      const s=store.state();
      res.json(await ai.ask(input(req.body?.question,300),s,store.inningsBalls(s.round,s.innings)));
    });
    function requireAdmin(req,res,next) {
      check(req.user.role==='admin',403,'Only the match admin has access.');
      next();
    }
    router.get('/admin',auth,requireAdmin,(req,res)=>{
      res.json({watching:hub.count(store.id),interval,ai:ai.status(),...store.participation(),...store.moderation()});
    });
    router.post('/admin/moderate',auth,requireAdmin,(req,res)=>{
      const {action,id}=req.body??{};
      check(Number.isSafeInteger(id),400,'Invalid selection.');
      store.moderate(action,id);
      if(action==='block')hub.broadcast({type:'removed',id,matchId:store.id});
      res.json(store.moderation());
    });
    router.post('/simulate',auth,requireAdmin,throttle(8,10000),(req,res)=>{
      res.json({ball:tick(undefined,store.id)});
    });
    router.get('/rounds/:round',(req,res)=>res.json(store.archive(cursor(req.params.round))));
    router.post('/catchup',questionLimit,async(req,res)=>{
      const {through,after}=req.body??{};
      check(Number.isSafeInteger(through)&&Number.isSafeInteger(after)&&after>=0&&through>after&&through<=store.state().seq,400,'Invalid delivery window.');
      const start=Math.max(after,through-12);
      const rows=store.balls(start,through-start);
      const end=rows.at(-1);
      const feed=rows.filter(b=>b.round===end.round&&b.innings===end.innings);
      const title=end.team+' scored '+feed.reduce((sum,b)=>sum+b.runs,0)+' runs and lost '+feed.filter(b=>b.wicket).length+' wickets in '+feed.length+' deliveries.';
      const context={...end,...end.score,summary:{title}};
      const recap=ai.enabled?await ai.recap(context,feed):null;
      res.json({source:recap?.source??'scorecard',through,title,highlights:recap?.highlights??feed.filter(b=>b.wicket||b.runs>=4).slice(-3).map(b=>({seq:b.seq,label:b.label,text:b.commentary}))});
    });
    router.get('/form',(req,res)=>{
      const recent=store.completed(5);
      res.json({rounds:recent.map(({round})=>{
        const batting={},bowling={};
        for(const ball of store.archive(round).balls){
          const bat=batting[ball.batter]??={runs:0,balls:0};
          const bowl=bowling[ball.bowler]??={runs:0,wickets:0};
          if(ball.legal){bat.runs+=ball.runs;bat.balls++;}
          bowl.runs+=ball.runs;
          if(ball.wicket)bowl.wickets++;
        }
        return {round,batting,bowling};
      })});
    });
    router.get('/profile',auth,(req,res)=>res.json(store.profile(req.user.id)));
    router.post('/support',auth,crowdLimit,(req,res)=>{
      const support=store.respond(req.user.id,req.body??{});
      hub.broadcast({type:'support',matchId:store.id,support});
      res.json({support});
    });
    router.post('/admin/remove',auth,requireAdmin,(req,res)=>{
      const id=req.body?.id;
      check(Number.isSafeInteger(id),400,'Invalid message.');
      store.hide(id);
      hub.broadcast({type:'removed',id,matchId:store.id});
      res.json({ok:true});
    });
  }
  for(const id of ids)registerRoutes(store.forMatch(id));
  registerSite(app,origin);
  app.use(express.static('dist',{maxAge:0,index:false}));
  app.use((req,res)=>res.status(404).json({error:'Not found.'}));
  app.use((err,req,res,next)=>{
    if(res.headersSent) return next(err);
    const status=err.status||500;
    if(status>=500 && !err.status) console.error('Server error',err.code||err.name);
    res.status(status).json({error:err.type?'Invalid request body.':err.status?err.message:'Server error.'});
  });
  return {server,store,tick,hub,async close(){
    stopped=true;clearInterval(timer);hub.close();publisher?.close();
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    store.close();
  }};
}
