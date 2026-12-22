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
    CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS balls(
      seq INTEGER PRIMARY KEY, round INTEGER NOT NULL, innings INTEGER NOT NULL, payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS innings_balls ON balls(round,innings,seq);
    CREATE TABLE IF NOT EXISTS predictions(
      uid INTEGER REFERENCES users, round INTEGER, innings INTEGER, over INTEGER, bucket TEXT NOT NULL,
      points INTEGER, actual INTEGER, PRIMARY KEY(uid,round,innings,over));
    CREATE INDEX IF NOT EXISTS settle ON predictions(round,innings,over);
    CREATE TABLE IF NOT EXISTS chat(
      id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users, text TEXT NOT NULL, ts INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS push_subscriptions(
      endpoint TEXT PRIMARY KEY, auth TEXT NOT NULL, p256dh TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS recaps(round INTEGER,innings INTEGER, summary TEXT, PRIMARY KEY(round, innings));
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
  // Pin the replay tail and its browser snapshot to one WAL read transaction.
  function replayPage(after,snapshot) {
    db.exec('BEGIN');
    try {
      const rows=balls(after,100);
      return {rows,sync:!rows.length&&snapshot?snapshot():null};
    } finally {db.exec('ROLLBACK');}
  }
  if(!readOnly)sql("INSERT OR IGNORE INTO matches VALUES ('demo',?)").run(JSON.stringify(newMatch()));
  function state() { return JSON.parse(sql("SELECT state FROM matches WHERE id='demo'").get().state); }
  function save(s) { sql("UPDATE matches SET state=? WHERE id='demo'").run(JSON.stringify(s)); }
  const read = row => JSON.parse(row.payload);
  function balls(since=0,limit=100) {
    return sql('SELECT payload FROM balls WHERE seq>? ORDER BY seq LIMIT ?').all(since,limit).map(read);
  }
  function inningsBalls(round, innings) {
    return sql('SELECT payload FROM balls WHERE round=? AND innings=? ORDER BY seq').all(round,innings).map(read);
  }
  function deliver(outcome, now) {
    return tx(()=>{
      const {state:s,ball:b} = play(state(),outcome,now);
      b.commentary = basicLine(b);
      b.source = 'scorecard';
      sql('INSERT INTO balls VALUES (?,?,?,?)').run(b.seq,b.round,b.innings,JSON.stringify(b));
      if (b.overEnd) {
        for (const bucket of buckets) {
          sql('UPDATE predictions SET points=?, actual=? WHERE round=? AND innings=? AND over=? AND bucket=? AND points IS NULL')
            .run(pointsFor(bucket,b.overRuns),b.overRuns,b.round,b.innings,b.over,bucket);
        }
      }
      if (b.inningsEnd) {
        s.summary=summaryFor(s,inningsBalls(b.round,b.innings));
        sql('INSERT INTO recaps VALUES (?,?,?)').run(b.round,b.innings,JSON.stringify(s.summary));
        // A completed chase or all-out innings can cancel a future over.
        sql('DELETE FROM predictions WHERE round=? AND innings=? AND points IS NULL').run(b.round,b.innings);
      }
      save(s);
      return {state:s,ball:b};
    });
  }
  function updateComment(b,commentary) {
    const updated = {...b,commentary,source:'gemini'};
    sql('UPDATE balls SET payload=? WHERE seq=?').run(JSON.stringify(updated),b.seq);
    return updated;
  }
  function recap() {
    const row = sql('SELECT * FROM recaps ORDER BY round DESC,innings DESC LIMIT 1').get();
    return row && {...JSON.parse(row.summary),round:row.round,innings:row.innings};
  }
  function updateRecap(round, innings, summary) {
    sql('UPDATE recaps SET summary=? WHERE round=? AND innings=?').run(JSON.stringify(summary),round,innings);
  }
  function predict(uid, {round,innings,over,bucket}) {
    check(buckets.includes(bucket) && Number.isInteger(over) && [1,2].includes(innings),400,'Use a valid innings, over and runs bucket.');
    return tx(()=>{
      const open=market(state());
      check(open && open.innings===innings && open.over===over && (round===undefined || open.round===round),409,'That over is locked. Pick the next open over.');
      const result=sql('INSERT OR IGNORE INTO predictions(uid,round,innings,over,bucket) VALUES (?,?,?,?,?)').run(uid,open.round,innings,over,bucket);
      check(result.changes,409,'You already picked this over.');
      return {...open,bucket};
    });
  }
  function picks(uid) {
    return sql('SELECT round, innings, over, bucket, points, actual FROM predictions WHERE uid=? ORDER BY round DESC,innings DESC,over DESC LIMIT 10').all(uid);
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
    const picks=next?sql('SELECT bucket,COUNT(*) AS votes FROM predictions WHERE round=? AND innings=? AND over=? GROUP BY bucket')
      .all(next.round,next.innings,next.over):[];
    return {next, votes:Object.fromEntries(buckets.map(bucket=>[bucket,picks.find(x=>x.bucket===bucket)?.votes??0]))};
  }
  function leaders() {
    return sql(`SELECT users.id AS userId, name, sum(points) AS points, count(*) AS played, sum(points=10) AS correct
      FROM predictions JOIN users ON users.id=uid WHERE points IS NOT NULL GROUP BY uid
      ORDER BY points DESC, correct DESC, uid ASC LIMIT 100`).all().map((r,i)=>({...r,rank:i+1}));
  }
  function chat(uid,text,ts) {
    const {lastInsertRowid} = sql('INSERT INTO chat(uid,text,ts) VALUES (?,?,?)').run(uid,text,ts);
    return messages(1)[0];
  }
  function messages(count=50) {
    return sql('SELECT chat.id,uid AS userId,name,text,ts FROM chat JOIN users ON users.id=uid ORDER BY chat.id DESC LIMIT ?').all(count).reverse();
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
    check(record && timingSafeEqual(hash,Buffer.from(record.hash,'hex')),401,'Incorrect email or password.');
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
  return {state,replayPage,subscribe,forget,subscriptions,participation,balls,inningsBalls,deliver,updateComment,recap,updateRecap,predict,picks,leaders,chat,messages,
    register,login,issue,session,logout,userByEmail,close:()=>db.close()};
}
