import {validateSubscription} from './push.js';
import express from 'express';
import { createServer } from 'node:http';
import { openStore, check } from './store.js';
import { createHub, publicMatch, cursor } from './hub.js';
import { makeAI } from './intelligence.js';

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

export async function createApp({path=':memory:', interval=2700, seed=true, ai=makeAI(), admin, proxy=false,publisher,notifications}={}) {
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
  const app=express();
  const server=createServer(app);
  const hub=createHub(server,store,screenState,{publish:publisher?.publish});
  function screenState() {
    const match=publicMatch(store.state());
    return {
      match, chat:store.messages(), leaderboard:store.leaders(), recap:store.recap(),
      ai:ai.status(), watching:hub.count(),
    };
  }
  let stopped=false;
  async function enrich({state:s,ball:b}) {
    const text=await ai.comment(b,s);
    if (stopped) return;
    if (text) {
      store.updateComment(b,text);
      hub.broadcast({type:'commentary',seq:b.seq,commentary:text,source:'gemini'});
    }
    if (!b.inningsEnd) return;
    const lines=s.summary.highlights;
    const selected=await ai.choose('summary',lines,lines.map(x=>String(x.seq)));
    if (!selected || stopped) return;
    const top=lines.find(x=>String(x.seq)===selected);
    const summary={...s.summary,source:'gemini',title:s.summary.title+' Key moment at '+top.label+' — '+top.text};
    store.updateRecap(b.round,b.innings,summary);
    hub.broadcast({type:'summary',recap:{...summary,round:b.round,innings:b.innings}});
  }
  function tick(outcome) {
    const event=store.deliver(outcome);
    const {state:s,ball:b}=event;
    const update = { ...b, match:publicMatch(s) };
    if (b.overEnd) update.leaderboard = store.leaders();
    if (b.inningsEnd) update.recap = store.recap();
    hub.broadcast(update);
    if(b.wicket&&notifications)setImmediate(()=>{
      if(!stopped)void notifications.wicket(store,b).catch(()=>console.warn('Wicket notification failed.'));
    });
    if (ai.enabled) void enrich(event).catch(()=>console.warn('Optional commentary update failed.'));
    return b;
  }
  const timer = interval ? setInterval(()=>tick(),interval) : null;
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
    const user=await store.register({...credentials(body),name:input(body.name,40)});
    res.status(201).json(store.issue(user));
  });
  app.post('/api/auth/login',authLimit,async(req,res)=>{
    const {email,password}=credentials(req.body ?? {});
    res.json(store.issue(await store.login(email,password)));
  });
  app.post('/api/auth/logout',auth,(req,res)=>{store.logout(req.token);res.json({ok:true});});
  app.get('/api/auth/me',auth,(req,res)=>res.json({user:req.user}));
  app.get('/api/matches',(req,res)=>res.json({matches:[publicMatch(store.state())]}));
  const router=express.Router({mergeParams:true});
  app.use('/api/matches/:id',router);
  router.use((req,res,next)=>{check(req.params.id==='demo',404,'Match not found.');next();});
  router.get('/',(req,res)=>{
    const state=screenState();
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
  router.get('/predictions',auth,(req,res)=>res.json({predictions:store.picks(req.user.id)}));
  router.get('/leaderboard',(req,res)=>res.json({leaderboard:store.leaders()}));
  router.get('/chat',(req,res)=>res.json({messages:store.messages()}));
  router.post('/chat',auth,throttle(5,10000),async(req,res)=>{
    const text=input(req.body?.text,280);
    const decision=await ai.moderate(text);
    check(decision!=='block',422,'Please keep the chat respectful.');
    check(decision==='allow',503,'Moderation is unavailable. Please try again shortly.');
    const message=store.chat(req.user.id,text,Date.now());
    hub.broadcast({type:'chat',matchId:'demo',...message});
    res.status(201).json({message});
  });
  router.post('/ask',throttle(24,60000),async(req,res)=>{
    const s=store.state();
    res.json(await ai.ask(input(req.body?.question,300),s,store.inningsBalls(s.round,s.innings)));
  });
  function requireAdmin(req,res,next) {
    check(req.user.role==='admin',403,'Only the match admin has access.');
    next();
  }
  router.get('/admin',auth,requireAdmin,(req,res)=>{
    res.json({watching:hub.count(),interval,ai:ai.status(),...store.participation()});
  });
  router.post('/simulate',auth,requireAdmin,throttle(8,10000),(req,res)=>{
    res.json({ball:tick()});
  });
  app.use(express.static('dist',{maxAge:0}));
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
