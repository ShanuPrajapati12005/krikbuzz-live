import {randomBytes,createHash} from 'node:crypto';
import {teams} from './fixtures.js';

const digest=value=>createHash('sha256').update(value).digest('hex');
const demo=email=>/^[a-f0-9]{32}@demo\.test$/.test(email);
const defaults={avatar:'initials',team:'',player:'',theme:'system',language:'en',events:['wicket','result','pick']};

// Only the account owner receives settings and recovery status.
export function accounts({sql,tx,check,passwordHash}){
  function settings(id){
    const row=sql('SELECT prefs,recovery IS NOT NULL AS recovery FROM fan_settings WHERE uid=?').get(id);
    return {...defaults,...JSON.parse(row?.prefs||'{}'),hasRecovery:!!row?.recovery};
  }
  function save(user,body,name){
    const prefs=settings(user.id);
    delete prefs.hasRecovery;
    const options={avatar:['initials','bat','ball','cup','flag'],team:['',...Object.keys(teams)],
      player:['',...Object.values(teams).flat()],theme:['system','light','dark'],language:['en','hi','mix']};
    for(const [key,values] of Object.entries(options)){
      if(!Object.hasOwn(body,key))continue;
      check(values.includes(body[key]),400,'Invalid '+key+'.');
      prefs[key]=body[key];
    }
    if(body.events!==undefined){
      check(Array.isArray(body.events)&&body.events.every(k=>['wicket','boundary','result','pick'].includes(k)),400,'Unknown alert.');
      prefs.events=[...new Set(body.events)];
    }
    tx(()=>{
      if(name)sql('UPDATE users SET name=? WHERE id=?').run(name,user.id);
      sql('INSERT INTO fan_settings(uid,prefs) VALUES (?,?) ON CONFLICT(uid) DO UPDATE SET prefs=excluded.prefs').run(user.id,JSON.stringify(prefs));
    });
  }
  function info(user,token){
    const {id,email}=user;
    return {user,settings:settings(id),configured:!!sql("SELECT 1 FROM fan_settings WHERE uid=? AND prefs!='{}'").get(id),demo:demo(email),sessions:sql('SELECT expires,digest=? AS current FROM sessions WHERE uid=? AND expires>? ORDER BY current DESC,expires DESC').all(digest(token),id,Date.now())};
  }
  function invalidate(uid,except=''){
    sql('DELETE FROM sessions WHERE uid=? AND digest<>?').run(uid,digest(except));
  }
  function validate(user,token){
    check(sql('SELECT 1 FROM sessions WHERE uid=? AND digest=? AND expires>?').get(user.id,digest(token),Date.now()),401,'Sign in again.');
  }
  function issueCode(user,token){
    validate(user,token);
    check(!demo(user.email)&&user.role==='fan',403,'A permanent fan account is required.');
    const code=randomBytes(20).toString('hex').match(/.{8}/g).join('-');
    sql("INSERT INTO fan_settings(uid,recovery) VALUES (?,?) ON CONFLICT(uid) DO UPDATE SET recovery=excluded.recovery").run(user.id,digest(code));
    return code;
  }
  async function replace(user,token,{email,password},mode,code){
    check(user?.role==='fan',400,'Account unavailable.');
    if(mode==='upgrade')check(demo(user.email)&&!demo(email),400,'Use a permanent account email.');
    else check(!demo(user.email)&&email===user.email,400,'Save your demo account first.');
    const salt=randomBytes(16).toString('hex');
    const hash=(await passwordHash(password,salt)).toString('hex');
    tx(()=>{
      if(mode==='recover'){
        check(sql('UPDATE fan_settings SET recovery=NULL WHERE uid=? AND recovery=?').run(user.id,digest(code)).changes,400,'Invalid or used recovery code.');
      }else validate(user,token);
      const updated=sql('UPDATE OR IGNORE users SET email=?,salt=?,hash=? WHERE id=? AND email=?').run(email,salt,hash,user.id,user.email);
      check(updated.changes,409,'Email unavailable. Choose another address.');
      invalidate(user.id);
      sql('UPDATE fan_settings SET recovery=NULL WHERE uid=?').run(user.id);
    });
  }
  function recoveryOwner(email,code){
    const user=sql('SELECT id,email,role FROM users JOIN fan_settings ON uid=id WHERE email=? AND recovery=?').get(email,digest(code));
    check(user?.role==='fan',400,'Invalid or used recovery code.');
    return user;
  }
  return {info,save,invalidate,validate,issueCode,replace,recoveryOwner};
}
