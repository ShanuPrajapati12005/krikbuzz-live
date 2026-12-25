// End-to-end contract verifier against a running local or deployed server.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';

const base = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '');

async function request(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch {}
  return { status: res.status, data, text };
}

async function run() {
  const health = await request('/api/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.data, { status: 'ok' });
  console.log('1. Health OK');

  const matches = await request('/api/matches');
  assert.equal(matches.status, 200);
  const demo = matches.data.matches.find(m => m.id === 'demo');
  assert(demo, 'demo match missing');
  console.log('2. Matches OK (demo seq=' + demo.seq + ')');

  const id = randomUUID().slice(0, 8);
  const creds = { email: `verify-${id}@example.test`, password: `VerifyPass-${id}!`, name: `Judge ${id}` };
  const signup = await request('/api/auth/signup', { method: 'POST', body: { ...creds, role: 'admin' } });
  assert.equal(signup.status, 201);
  assert(signup.data.token);
  assert.equal(signup.data.user.role, 'fan');
  const login = await request('/api/auth/login', { method: 'POST', body: { email: creds.email, password: creds.password } });
  assert.equal(login.status, 200);
  assert(login.data.token);
  const token = login.data.token;
  console.log('3. Auth & role enforcement OK');

  assert.equal((await request('/api/matches/demo/simulate', { method: 'POST', body: {} })).status, 401);
  assert.equal((await request('/api/matches/demo/simulate', { method: 'POST', token, body: {} })).status, 403);
  console.log('4. Admin simulate guard OK (401 guest, 403 fan)');

  const since = Math.max(0, demo.seq - 3);
  const balls = await request('/api/matches/demo/balls?since=' + since);
  assert.equal(balls.status, 200);
  assert(Array.isArray(balls.data.balls) && balls.data.balls.length >= 1);
  for (let i = 0; i < balls.data.balls.length; i++) {
    assert(balls.data.balls[i].seq > since);
    if (i > 0) assert(balls.data.balls[i].seq > balls.data.balls[i - 1].seq);
  }
  console.log('5. Balls replay endpoint OK (' + balls.data.balls.length + ' balls after seq ' + since + ')');

  await new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since);
    let cursor = since, replayed = 0, live = 0;
    const timer = setTimeout(() => { ws.terminate(); reject(Error('WebSocket timeout waiting for replay + live ball')); }, 15000);
    ws.on('error', err => { clearTimeout(timer); ws.terminate(); reject(err); });
    ws.on('message', raw => {
      const msg = JSON.parse(raw);
      if (msg.type !== 'ball') return;
      if (msg.seq !== cursor + 1) {
        clearTimeout(timer);
        ws.terminate();
        reject(Error(`Sequence error: expected ${cursor + 1}, got ${msg.seq}`));
        return;
      }
      cursor = msg.seq;
      if (cursor <= demo.seq) replayed++;
      else live++;
      if (replayed >= 1 && live >= 1) {
        clearTimeout(timer);
        ws.terminate();
        resolve();
      }
    });
  });
  console.log('6. WebSocket ordered replay + live delivery OK');

  const latest = (await request('/api/matches')).data.matches.find(m => m.id === 'demo');
  if (latest.nextOver) {
    const pickBody = { innings: latest.nextOver.innings, over: latest.nextOver.over, bucket: '6-10' };
    const p1 = await request('/api/matches/demo/predictions', { method: 'POST', token, body: pickBody });
    assert([201, 409].includes(p1.status), 'Unexpected prediction status ' + p1.status);
    if (p1.status === 201) {
      const p2 = await request('/api/matches/demo/predictions', { method: 'POST', token, body: { ...pickBody, bucket: '0-5' } });
      assert.equal(p2.status, 409);
    }
  }
  const lb = await request('/api/matches/demo/leaderboard');
  assert.equal(lb.status, 200);
  assert(Array.isArray(lb.data.leaderboard));
  console.log('7. Predictions & leaderboard OK');

  const abuse = await request('/api/matches/demo/chat', { method: 'POST', token, body: { text: 'you idiot!' } });
  assert.equal(abuse.status, 422);
  const clean = await request('/api/matches/demo/chat', { method: 'POST', token, body: { text: 'Great match!' } });
  assert.equal(clean.status, 201, 'Clean chat returned ' + clean.status + ': ' + JSON.stringify(clean.data));
  const burst = await Promise.all(Array.from({ length: 6 }, (_, i) =>
    request('/api/matches/demo/chat', { method: 'POST', token, body: { text: 'you idiot ' + i } })));
  assert(burst.some(r => r.status === 429), 'Expected 429 rate limit in burst');
  console.log('8. Fan chat moderation (422, 201) & rate limit (429) OK');

  const a1 = await request('/api/matches/demo/ask', { method: 'POST', body: { question: 'Who is the top scorer?' } });
  const a2 = await request('/api/matches/demo/ask', { method: 'POST', body: { question: 'Who has the most wickets?' } });
  const a3 = await request('/api/matches/demo/ask', { method: 'POST', body: { question: 'How many sixes did Virat Kohli hit?' } });
  assert.equal(a1.status, 200); assert.equal(a1.data.supported, true);
  assert.equal(a2.status, 200); assert.equal(a2.data.supported, true);
  assert.equal(a3.status, 200); assert.equal(a3.data.supported, false);
  console.log(`9. Ask the match OK (topScorer=${a1.data.source}, topBowler=${a2.data.source}, refusal=ok)`);
}

run().catch(err => {
  console.error('Contract verification failed:', err.message);
  process.exitCode = 1;
});
