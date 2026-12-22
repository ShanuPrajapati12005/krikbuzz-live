import {accounts} from './account.js';
import {fixtures} from './fixtures.js';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { newMatch, play, market, buckets, pointsFor } from './game.js';
import { basicLine, summaryFor } from './intelligence.js';

const derive = promisify(scrypt);
const tokenHash = token => createHash('sha256').update(token).digest('hex');
export function check(ok, status, message) {
  if (!ok) throw Object.assign(new Error(message), {status});
}
async function passwordHash(password,salt) {
  return derive(password, salt, 64, {N:32768, r:8, p:3, maxmem:64*1024*1024});
}

export function openStore(path,readOnly=false) {
  if(!readOnly)mkdirSync(dirname(path), {recursive:true});
  const db = new DatabaseSync(path,{readOnly});
  if(!readOnly)db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=3000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL,
      hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('fan','admin')));
    CREATE TABLE IF NOT EXISTS sessions(
      digest TEXT PRIMARY KEY, uid INTEGER REFERENCES users, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS fan_settings(
      uid INTEGER PRIMARY KEY REFERENCES users, prefs TEXT NOT NULL DEFAULT '{}', recovery TEXT);
    CREATE INDEX IF NOT EXISTS user_sessions ON sessions(uid,expires);
    CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS deliveries(
      match_id TEXT, seq INTEGER, round INTEGER NOT NULL, innings INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(match_id,seq));
    CREATE INDEX IF NOT EXISTS fixture_innings ON deliveries(match_id,round,innings,seq);
    CREATE TABLE IF NOT EXISTS picks(
      match_id TEXT,uid INTEGER REFERENCES users, round INTEGER, innings INTEGER, over INTEGER, bucket TEXT NOT NULL,
      points INTEGER, actual INTEGER, settled_at INTEGER, PRIMARY KEY(match_id,uid,round,innings,over));
    CREATE INDEX IF NOT EXISTS fixture_settle ON picks(match_id,round,innings,over);
    CREATE TABLE IF NOT EXISTS messages(
      id INTEGER PRIMARY KEY, match_id TEXT, uid INTEGER REFERENCES users, text TEXT NOT NULL, ts INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS fixture_messages ON messages(match_id,id);
    CREATE TABLE IF NOT EXISTS reports(
      message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE, reporter INTEGER REFERENCES users(id),
      PRIMARY KEY(message_id,reporter));
    CREATE TABLE IF NOT EXISTS chat_blocks(
      match_id TEXT, uid INTEGER REFERENCES users(id), PRIMARY KEY(match_id,uid));
    CREATE TABLE IF NOT EXISTS fan_votes(
      match_id TEXT, round INTEGER, uid INTEGER REFERENCES users, choice TEXT NOT NULL, PRIMARY KEY(match_id,round,uid));
    CREATE TABLE IF NOT EXISTS cheers(
      match_id TEXT, seq INTEGER, uid INTEGER REFERENCES users, kind TEXT NOT NULL, PRIMARY KEY(match_id,seq,uid));
    CREATE TABLE IF NOT EXISTS push_subscriptions(
      endpoint TEXT PRIMARY KEY, auth TEXT NOT NULL, p256dh TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS summaries(match_id TEXT,round INTEGER,innings INTEGER,summary TEXT,PRIMARY KEY(match_id,round,innings));
  `);
  const statements = new Map();
  function sql(source) {
    if (!statements.has(source)) statements.set(source,db.prepare(source));
    return statements.get(source);
  }
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  if(!readOnly&&db.prepare('PRAGMA user_version').get().user_version===0)tx(()=>{
    // Preserve the original demo tables as a read-only migration source.
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='balls'").get())db.exec(`
      INSERT INTO deliveries SELECT 'demo',seq,round,innings,payload FROM balls;
      INSERT INTO picks SELECT 'demo',uid,round,innings,over,bucket,points,actual,NULL FROM predictions;
      INSERT INTO messages SELECT id,'demo',uid,text,ts FROM chat;
      INSERT INTO summaries SELECT 'demo',round,innings,summary FROM recaps;
    `);
    db.exec('PRAGMA user_version=1');
  });
  const account=accounts({sql,tx,check,passwordHash});
  const scopes=new Map();
  function scope(id) {
    // Pin the replay tail and its browser snapshot to one WAL read transaction.
    function replayPage(after,snapshot) {
      db.exec('BEGIN');
      try {
        const rows=balls(after,100);
        return {rows,sync:!rows.length&&snapshot?snapshot():null};
      } finally {db.exec('ROLLBACK');}
    }
    if(!readOnly)sql("INSERT OR IGNORE INTO matches VALUES (?,?)").run(id,JSON.stringify(newMatch(1,0,null,null,id)));
    function state() { return JSON.parse(sql("SELECT state FROM matches WHERE id=?").get(id).state); }
    function save(s) { sql("UPDATE matches SET state=? WHERE id=?").run(JSON.stringify(s),id); }
    const read = row => JSON.parse(row.payload);
    function balls(since=0,limit=100) {
      return sql('SELECT payload FROM deliveries WHERE match_id=? AND seq>? ORDER BY seq LIMIT ?').all(id,since,limit).map(read);
    }
    function inningsBalls(round, innings) {
      return sql('SELECT payload FROM deliveries WHERE match_id=? AND round=? AND innings=? ORDER BY seq').all(id,round,innings).map(read);
    }
    function deliver(outcome, now) {
      return tx(()=>{
        const {state:s,ball:b} = play(state(),outcome,now);
        b.commentary = basicLine(b);
        b.source = 'scorecard';
        sql('INSERT INTO deliveries VALUES (?,?,?,?,?)').run(id,b.seq,b.round,b.innings,JSON.stringify(b));
        if (b.overEnd) {
          for (const bucket of buckets) {
            sql('UPDATE picks SET points=?, actual=?, settled_at=? WHERE match_id=? AND round=? AND innings=? AND over=? AND bucket=? AND points IS NULL')
              .run(pointsFor(bucket,b.overRuns),b.overRuns,b.ts,id,b.round,b.innings,b.over,bucket);
          }
        }
        if (b.inningsEnd) {
          s.summary=summaryFor(s,inningsBalls(b.round,b.innings));
          sql('INSERT INTO summaries VALUES (?,?,?,?)').run(id,b.round,b.innings,JSON.stringify(s.summary));
          // A completed chase or all-out innings can cancel a future over.
          sql('DELETE FROM picks WHERE match_id=? AND round=? AND innings=? AND points IS NULL').run(id,b.round,b.innings);
        }
        save(s);
        return {state:s,ball:b};
      });
    }
    function updateComment(b,commentary) {
      const updated = {...b,commentary,source:'gemini'};
      sql('UPDATE deliveries SET payload=? WHERE match_id=? AND seq=?').run(JSON.stringify(updated),id,b.seq);
      return updated;
    }
    function recap() {
      const row = sql('SELECT * FROM summaries WHERE match_id=? ORDER BY round DESC,innings DESC LIMIT 1').get(id);
      return row && {...JSON.parse(row.summary),round:row.round,innings:row.innings};
    }
    function updateRecap(round, innings, summary) {
      sql('UPDATE summaries SET summary=? WHERE match_id=? AND round=? AND innings=?').run(JSON.stringify(summary),id,round,innings);
    }
    function predict(uid, {round,innings,over,bucket}) {
      check(buckets.includes(bucket) && Number.isInteger(over) && [1,2].includes(innings),400,'Use a valid innings, over and runs bucket.');
      return tx(()=>{
        const open=market(state());
        check(open && open.innings===innings && open.over===over && (round===undefined || open.round===round),409,'That over is locked. Pick the next open over.');
        const result=sql('INSERT OR IGNORE INTO picks(match_id,uid,round,innings,over,bucket) VALUES (?,?,?,?,?,?)').run(id,uid,open.round,innings,over,bucket);
        check(result.changes,409,'You already picked this over.');
        return {...open,bucket};
      });
    }
    function picks(uid) {
      return sql('SELECT round, innings, over, bucket, points, actual, settled_at AS settledAt FROM picks WHERE match_id=? AND uid=? ORDER BY round DESC,innings DESC,over DESC LIMIT 10').all(id,uid);
    }
    function subscribe({endpoint,keys}){
      const row=sql('INSERT OR IGNORE INTO push_subscriptions VALUES (?,?,?)').run(endpoint,keys.auth,keys.p256dh);
      check(row.changes||sql('SELECT 1 FROM push_subscriptions WHERE endpoint=? AND auth=? AND p256dh=?').get(endpoint,keys.auth,keys.p256dh),409,'Refresh the browser subscription.');
    }
    function forget({endpoint,keys}){
      if(db.isOpen)sql('DELETE FROM push_subscriptions WHERE endpoint=? AND auth=?').run(endpoint,keys.auth);
    }
    function subscriptions(){
      return sql('SELECT * FROM push_subscriptions').all().map(({endpoint,auth,p256dh})=>({endpoint,keys:{auth,p256dh}}));
    }
    function participation() {
      const next=market(state());
      const picks=next?sql('SELECT bucket,COUNT(*) AS votes FROM picks WHERE match_id=? AND round=? AND innings=? AND over=? GROUP BY bucket')
        .all(id,next.round,next.innings,next.over):[];
      return {next, votes:Object.fromEntries(buckets.map(bucket=>[bucket,picks.find(x=>x.bucket===bucket)?.votes??0]))};
    }
    const standings=`SELECT users.id AS userId, name, sum(points) AS points, count(*) AS played, sum(points=10) AS correct
        FROM picks JOIN users ON users.id=uid WHERE match_id=? AND points IS NOT NULL AND (?=0 OR settled_at>=?) GROUP BY uid`;
    const order='points DESC, correct DESC, userId ASC';
    function leaders(weekly=false) {
      return sql(standings+' ORDER BY '+order+' LIMIT 100').all(id,Number(weekly),Date.now()-7*86400000).map((r,i)=>({...r,rank:i+1}));
    }
    function standing(uid,weekly=false){
      return sql(`SELECT * FROM (SELECT *,row_number() OVER (ORDER BY ${order}) AS rank FROM (${standings})) WHERE userId=?`)
        .get(id,Number(weekly),Date.now()-7*86400000,uid)??null;
    }
    function canPost(uid){
      check(!sql('SELECT 1 FROM chat_blocks WHERE match_id=? AND uid=?').get(id,uid),403,'The match admin has paused your chat access.');
    }
    function report(uid,message){
      const row=sql('SELECT uid FROM messages WHERE match_id=? AND id=?').get(id,message);
      check(row,404,'Message not found.');
      check(row.uid!==uid,400,'You can remove your own messages.');
      sql('INSERT OR IGNORE INTO reports VALUES (?,?)').run(message,uid);
    }
    function moderation(){
      const reports=sql(`SELECT m.id,m.uid AS userId,u.name,u.role,m.text,count(*) AS total FROM reports r
        JOIN messages m ON r.message_id=m.id JOIN users u ON m.uid=u.id WHERE m.match_id=?
        GROUP BY m.id ORDER BY total DESC,m.id DESC LIMIT 50`).all(id);
      const blocked=sql('SELECT uid AS userId,name FROM chat_blocks JOIN users ON uid=users.id WHERE match_id=?').all(id);
      return {reports,blocked};
    }
    function moderate(action,key){
      if(action==='dismiss'){
        sql('DELETE FROM reports WHERE message_id IN (SELECT id FROM messages WHERE match_id=? AND id=?)').run(id,key);
      }else if(action==='unblock'){
        sql('DELETE FROM chat_blocks WHERE match_id=? AND uid=?').run(id,key);
      }else{
        check(action==='block',400,'Invalid moderation action.');
        const row=sql("SELECT uid FROM messages m JOIN users u ON m.uid=u.id WHERE m.match_id=? AND m.id=? AND u.role='fan'").get(id,key);
        check(row,404,'Fan message not found.');
        tx(()=>{
          sql('INSERT OR IGNORE INTO chat_blocks VALUES (?,?)').run(id,row.uid);
          hide(key);
        });
      }
    }
    function chat(uid,text,ts) {
      canPost(uid);
      sql('INSERT INTO messages(match_id,uid,text,ts) VALUES (?,?,?,?)').run(id,uid,text,ts);
      return messages(1)[0];
    }
    function messages(count=50) {
      return sql('SELECT messages.id,uid AS userId,name,text,ts FROM messages JOIN users ON users.id=uid WHERE match_id=? ORDER BY messages.id DESC LIMIT ?').all(id,count).reverse();
    }
    function profile(uid){
      const rows=sql('SELECT points FROM picks WHERE uid=? AND match_id=? AND points IS NOT NULL ORDER BY round DESC,innings DESC,over DESC').all(uid,id);
      let streak=0,best=0;
      for(const row of rows){streak=row.points===10?streak+1:0;best=Math.max(streak,best);}
      const miss=rows.findIndex(p=>p.points!==10);
      return {rank:standing(uid)?.rank??null,week:standing(uid,true),recent:picks(uid),played:rows.length,exact:rows.filter(p=>p.points===10).length,points:rows.reduce((n,p)=>n+p.points,0),
        streak:miss===-1?rows.length:miss,best};
    }
    function support(s=state()){
      const votes=sql('SELECT choice,count(*) n FROM fan_votes WHERE match_id=? AND round=? GROUP BY choice').all(id,s.round);
      const reactions=sql('SELECT kind,count(*) n FROM cheers WHERE match_id=? AND seq=? GROUP BY kind').all(id,s.seq);
      return {seq:s.seq,round:s.round,votes:Object.fromEntries(votes.map(v=>[v.choice,v.n])),reactions:Object.fromEntries(reactions.map(v=>[v.kind,v.n]))};
    }
    function respond(uid,{round,choice,seq,kind}){
      const s=state();
      check(round===s.round,409,'This match has ended.');
      if(choice!==undefined){
        check(fixtures[id].includes(choice),400,'Select a team.');
        sql('INSERT INTO fan_votes VALUES(?,?,?,?) ON CONFLICT(match_id,round,uid) DO UPDATE SET choice=excluded.choice').run(id,round,uid,choice);
      }else{
        check(s.seq>0&&seq===s.seq,409,'The next ball arrived. React to that one.');
        check(['clap','fire','heart'].includes(kind),400,'Unknown reaction.');
        sql('INSERT INTO cheers VALUES(?,?,?,?) ON CONFLICT(match_id,seq,uid) DO UPDATE SET kind=excluded.kind').run(id,seq,uid,kind);
      }
      return support(s);
    }
    function hide(messageId,owner){
      if(owner)check(sql('SELECT 1 FROM messages WHERE match_id=? AND id=? AND uid=?').get(id,messageId,owner),403,'Only your own messages can be deleted.');
      check(sql('DELETE FROM messages WHERE match_id=? AND id=?').run(id,messageId).changes,404,'Message not found.');
    }
    function completed(limit=6){
      return sql('SELECT round FROM summaries WHERE match_id=? AND innings=2 ORDER BY round DESC LIMIT ?').all(id,limit).map(({round})=>{
        const final=n=>JSON.parse(sql('SELECT payload FROM deliveries WHERE match_id=? AND round=? AND innings=? ORDER BY seq DESC LIMIT 1').get(id,round,n).payload);
        const a=final(1),b=final(2);
        return {id,round,ts:b.ts,first:a.score,second:b.score};
      });
    }
    function archive(round){
      const row=sql('SELECT summary FROM summaries WHERE match_id=? AND round=? AND innings=2').get(id,round);
      check(row,404,'Result unavailable.');
      return {balls:[...inningsBalls(round,1),...inningsBalls(round,2)],summary:JSON.parse(row.summary)};
    }
    async function register({name,email,password},role='fan') {
      const salt=randomBytes(16).toString('hex');
      const hash=(await passwordHash(password,salt)).toString('hex');
      const row=sql('INSERT OR IGNORE INTO users(name,email,salt,hash,role) VALUES (?,?,?,?,?)').run(name,email,salt,hash,role);
      check(row.changes,409,'Email already registered. Try signing in.');
      return {id:row.lastInsertRowid,name,email,role};
    }
    function userByEmail(email) { return sql('SELECT * FROM users WHERE email=?').get(email); }
    async function login(email,password) {
      const record = userByEmail(email);
      const hash = await passwordHash(password,record?.salt ?? 'missing-account');
      check(record && record.hash===userByEmail(email)?.hash && timingSafeEqual(hash,Buffer.from(record.hash,'hex')),401,'Incorrect email or password.');
      const {id,name,role}=record;
      return {id,name,email,role};
    }
    function issue(user) {
      const token = randomBytes(32).toString('base64url');
      sql('DELETE FROM sessions WHERE expires<=?').run(Date.now());
      sql('INSERT INTO sessions VALUES(?,?,?)').run(tokenHash(token),user.id,Date.now()+7*86400000);
      return {token,user};
    }
    function session(token) {
      return sql('SELECT id,email,name,role FROM sessions JOIN users ON users.id=uid WHERE digest=? AND expires>?').get(tokenHash(token),Date.now());
    }
    function logout(token) { sql('DELETE FROM sessions WHERE digest=?').run(tokenHash(token)); }
    function ownPoints(uid){return sql('SELECT COALESCE(SUM(points),0) AS total FROM picks WHERE match_id=? AND uid=?').get(id,uid).total;}
    return {id,account,canPost,report,moderation,moderate,ownPoints,forMatch:key=>scopes.get(key),completed,archive,profile,respond,support,hide,state,replayPage,subscribe,forget,subscriptions,participation,balls,inningsBalls,deliver,updateComment,recap,updateRecap,predict,picks,leaders,chat,messages,
      register,login,issue,session,logout,userByEmail,close:()=>db.close()};
  }
  for(const id of Object.keys(fixtures))scopes.set(id,scope(id));
  return scopes.get('demo');
}
