// Local development only. Refuse to overwrite existing credentials.
import {randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import webpush from 'web-push';

const keys=webpush.generateVAPIDKeys();
const values=[
  'HOST=127.0.0.1','PORT=3000','DB_PATH=data/krikbuzz.sqlite',
  'ADMIN_EMAIL=admin@krikbuzz.test','ADMIN_PASSWORD='+randomBytes(24).toString('base64url'),
  'VAPID_SUBJECT=mailto:admin@krikbuzz.test','VAPID_PUBLIC_KEY='+keys.publicKey,'VAPID_PRIVATE_KEY='+keys.privateKey,
  'AI_WHILE_WATCHING=1','GEMINI_MODEL=gemini-3.5-flash-lite','GEMINI_API_KEY=',
];
try {
  writeFileSync('.env',values.join('\n')+'\n',{flag:'wx',mode:0o600});
  console.log('Local admin and notification keys created in .env. Keep this file private.');
}catch(e){
  if(e.code!=='EEXIST')throw e;
  console.log('Existing .env was left unchanged.');
}
