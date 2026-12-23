import {makePush} from './push.js';
import {publisher} from './bus.js';
import { createApp } from './app.js';
import { makeAI } from './intelligence.js';

const {PORT=3000, HOST='127.0.0.1', DB_PATH='data/krikbuzz.sqlite', GEMINI_API_KEY, GEMINI_MODEL, ADMIN_EMAIL, ADMIN_PASSWORD, TRUST_PROXY}=process.env;
const app=await createApp({
  publicUrl:process.env.PUBLIC_URL,
  notifications:makePush({subject:process.env.VAPID_SUBJECT,publicKey:process.env.VAPID_PUBLIC_KEY,privateKey:process.env.VAPID_PRIVATE_KEY}),
  publisher:publisher(process.env.REDIS_URL,process.env.REDIS_CHANNEL||'krikbuzz:demo'),
  aiWhileWatching:process.env.AI_WHILE_WATCHING==='1',
  path:DB_PATH, ai:makeAI({key:GEMINI_API_KEY,model:GEMINI_MODEL||undefined}),
  admin:ADMIN_EMAIL && ADMIN_PASSWORD ? {email:ADMIN_EMAIL,password:ADMIN_PASSWORD} : undefined,
  proxy:TRUST_PROXY==='1',
});
app.server.listen(Number(PORT),HOST,()=>console.log('Krikbuzz Live at http://'+HOST+':'+PORT));
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{await app.close();process.exit(0);});
