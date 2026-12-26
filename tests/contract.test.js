import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { initDatabase } from '../server/db.js';
import { createPubSub } from '../server/pubsub.js';
import { createWsHub } from '../server/wsHub.js';
import { createMatchSimulator } from '../server/simulator.js';
import { createApp } from '../server/app.js';

async function startTestServer({ maxOvers = 2 } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'krikbuzz-test-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const store = initDatabase(dbPath);
  // Set short match for fast innings summary verification
  store.db.prepare('UPDATE matches SET max_overs = ? WHERE id = ?').run(maxOvers, 'demo');

  const pubsub = await createPubSub();
  const simulator = createMatchSimulator({
    store,
    pubsub,
    matchId: 'demo',
    enabled: false,
    intervalMs: 1000,
  });

  const wsHubRef = { current: null };
  const { app, close: closeApp } = createApp({ store, pubsub, simulator, wsHubRef });
  const server = http.createServer(app);
  const wsHub = createWsHub({ server, store, pubsub });
  wsHubRef.current = wsHub;

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBase = `ws://127.0.0.1:${port}`;

  return {
    baseUrl,
    wsBase,
    store,
    simulator,
    async stop() {
      simulator.stop();
      await wsHub.close();
      closeApp();
      await pubsub.close();
      store.close();
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function req(baseUrl, method, urlPath, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      messages.push({ msg, ts: Date.now() });
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].pred(msg)) {
          const w = waiters.splice(i, 1)[0];
          w.resolve({ msg, ts: Date.now() });
        }
      }
    });

    ws.on('open', () => {
      resolve({
        ws,
        messages,
        waitFor(pred, timeoutMs = 2000) {
          const existing = messages.find((m) => pred(m.msg));
          if (existing) return Promise.resolve(existing);
          return new Promise((res, rej) => {
            const t = setTimeout(() => rej(new Error('WS waitFor timeout')), timeoutMs);
            waiters.push({
              pred,
              resolve: (val) => {
                clearTimeout(t);
                res(val);
              },
            });
          });
        },
        close() {
          return new Promise((res) => {
            if (ws.readyState === WebSocket.CLOSED) return res();
            ws.once('close', res);
            ws.close();
          });
        },
      });
    });
    ws.on('error', reject);
  });
}

test('full contract, auth/roles, 50-client realtime fan-out, replay, predictions, chat & AI', async () => {
  const srv = await startTestServer({ maxOvers: 2 });
  try {
    // 1. Health contract
    const health = await req(srv.baseUrl, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    // 2. Auth signup enforces role=fan even if client attempts role=admin
    const signup = await req(srv.baseUrl, 'POST', '/api/auth/signup', {
      body: { email: 'testfan@example.com', password: 'Password123', name: 'Test Fan', role: 'admin' },
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.data.token);
    assert.equal(signup.data.user.role, 'fan');
    const fanToken = signup.data.token;

    // 3. Admin login
    const adminLogin = await req(srv.baseUrl, 'POST', '/api/auth/login', {
      body: { email: 'admin@krikbuzz.live', password: process.env.ADMIN_PASSWORD || 'Admin@123' },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    const adminToken = adminLogin.data.token;

    // 4. Simulate endpoint is strictly admin-only
    const simUnauth = await req(srv.baseUrl, 'POST', '/api/matches/demo/simulate', { body: {} });
    assert.equal(simUnauth.status, 401);
    const simFan = await req(srv.baseUrl, 'POST', '/api/matches/demo/simulate', { token: fanToken, body: {} });
    assert.equal(simFan.status, 403);

    // 5. Predictions before over 1 starts
    const pred1 = await req(srv.baseUrl, 'POST', '/api/matches/demo/predictions', {
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '6-10' },
    });
    assert.equal(pred1.status, 201);

    // Duplicate prediction for same over blocked
    const dupPred = await req(srv.baseUrl, 'POST', '/api/matches/demo/predictions', {
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '11+' },
    });
    assert.equal(dupPred.status, 409);

    // Second fan places adjacent prediction for scoring check (10 vs 3 pts)
    const signup2 = await req(srv.baseUrl, 'POST', '/api/auth/signup', {
      body: { email: 'fan2@example.com', password: 'Password123', name: 'Fan Two' },
    });
    const fan2Token = signup2.data.token;
    const pred2 = await req(srv.baseUrl, 'POST', '/api/matches/demo/predictions', {
      token: fan2Token,
      body: { innings: 1, over: 1, bucket: '11+' },
    });
    assert.equal(pred2.status, 201);

    // 6. REALTIME LOAD TEST: 50 concurrent WebSocket clients receive ball in < 1 second
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => connectWs(`${srv.wsBase}/ws?matchId=demo&since=0`))
    );
    await Promise.all(clients.map((c) => c.waitFor((m) => m.type === 'synced')));

    const t0 = Date.now();
    const firstBallRes = await req(srv.baseUrl, 'POST', '/api/matches/demo/simulate', {
      token: adminToken,
      body: { action: 'ball', outcome: { runsBat: 4 } },
    });
    assert.equal(firstBallRes.status, 201);
    const firstSeq = firstBallRes.data.ball.seq;
    assert.equal(firstSeq, 1);

    const arrivals = await Promise.all(
      clients.map((c) => c.waitFor((m) => m.type === 'ball' && m.seq === firstSeq, 1000))
    );
    const latencies = arrivals.map((a) => a.ts - t0).sort((a, b) => a - b);
    const maxLatency = latencies[latencies.length - 1];
    assert.ok(maxLatency < 1000, `Expected max fan-out < 1000ms, got ${maxLatency}ms`);
    console.log(
      `[load-test] 50 WS clients received seq #${firstSeq} | p50=${latencies[24]}ms p95=${latencies[47]}ms max=${maxLatency}ms`
    );

    // Late prediction for over 1 must now be LOCKED (over started!)
    const latePred = await req(srv.baseUrl, 'POST', '/api/matches/demo/predictions', {
      token: fanToken,
      body: { innings: 1, over: 1, bucket: '0-5' },
    });
    assert.equal(latePred.status, 409);

    // Close all 50 load clients cleanly
    await Promise.all(clients.map((c) => c.close()));

    // 7. RECONNECT CATCH-UP REPLAY TEST: disconnect at seq=1, miss balls 2..6, reconnect with since=1
    // Over 1 ends at exactly 6 legal balls with 4 + 1 + 1 + 1 + 1 + 0 = 8 runs (bucket "6-10")!
    const missedOutcomes = [
      { runsBat: 1 },
      { runsBat: 1 },
      { runsBat: 1 },
      { runsBat: 1 },
      { runsBat: 0 },
    ];
    for (const outcome of missedOutcomes) {
      const r = await req(srv.baseUrl, 'POST', '/api/matches/demo/simulate', {
        token: adminToken,
        body: { action: 'ball', outcome },
      });
      assert.equal(r.status, 201);
    }

    // REST catch-up contract check
    const ballsRes = await req(srv.baseUrl, 'GET', '/api/matches/demo/balls?since=1');
    assert.equal(ballsRes.status, 200);
    assert.deepEqual(
      ballsRes.data.balls.map((b) => b.seq),
      [2, 3, 4, 5, 6]
    );

    // WS catch-up replay-before-live check
    const reconnecting = await connectWs(`${srv.wsBase}/ws?matchId=demo&since=1`);
    await reconnecting.waitFor((m) => m.type === 'synced');
    const replayedSeqs = reconnecting.messages
      .filter((x) => x.msg.type === 'ball')
      .map((x) => x.msg.seq);
    assert.deepEqual(replayedSeqs, [2, 3, 4, 5, 6]);

    // Now bowl ball #7 live and verify ordering strictly follows replay
    await req(srv.baseUrl, 'POST', '/api/matches/demo/simulate', {
      token: adminToken,
      body: { action: 'ball', outcome: { runsBat: 6 } },
    });
    await reconnecting.waitFor((m) => m.type === 'ball' && m.seq === 7);
    const allSeqs = reconnecting.messages
      .filter((x) => x.msg.type === 'ball')
      .map((x) => x.msg.seq);
    assert.deepEqual(allSeqs, [2, 3, 4, 5, 6, 7]);
    await reconnecting.close();

    // 8. Check prediction scoring & leaderboard (Over 1 had 8 runs => bucket "6-10")
    const lb = await req(srv.baseUrl, 'GET', '/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    assert.equal(lb.data.leaderboard[0].name, 'Test Fan');
    assert.equal(lb.data.leaderboard[0].points, 10); // Exact hit
    assert.equal(lb.data.leaderboard[1].name, 'Fan Two');
    assert.equal(lb.data.leaderboard[1].points, 3); // Adjacent hit

    // 9. Complete innings 1 (5 more balls in over 2) -> verify G2 AI innings summary
    for (let i = 0; i < 5; i++) {
      await req(srv.baseUrl, 'POST', '/api/matches/demo/simulate', {
        token: adminToken,
        body: { action: 'ball', outcome: { runsBat: 2 } },
      });
    }
    await new Promise((r) => setTimeout(r, 150));
    const matchesRes = await req(srv.baseUrl, 'GET', '/api/matches');
    assert.equal(matchesRes.status, 200);
    const demo = matchesRes.data.matches.find((m) => m.id === 'demo');
    assert.ok(demo);
    assert.equal(demo.summaries.length, 1);
    assert.equal(demo.summaries[0].highlights.length, 3);

    // 10. Fan chat: clean allowed, abusive blocked (HTTP 422), rate limit (HTTP 429)
    const badChat = await req(srv.baseUrl, 'POST', '/api/matches/demo/chat', {
      token: fanToken,
      body: { text: 'you are such an idiot asshole' },
    });
    assert.equal(badChat.status, 422);

    // Note: 422 was after rate-limit check so use a fresh fan to verify exact 5/10s boundary
    const chatFan = await req(srv.baseUrl, 'POST', '/api/auth/signup', {
      body: { email: 'chatter@example.com', password: 'Password123', name: 'Chatter' },
    });
    for (let i = 1; i <= 5; i++) {
      const okMsg = await req(srv.baseUrl, 'POST', '/api/matches/demo/chat', {
        token: chatFan.data.token,
        body: { text: `Great shot #${i}!` },
      });
      assert.equal(okMsg.status, 201);
    }
    const rateLimited = await req(srv.baseUrl, 'POST', '/api/matches/demo/chat', {
      token: chatFan.data.token,
      body: { text: 'Message #6 should be limited' },
    });
    assert.equal(rateLimited.status, 429);

    // 11. Ask the match: grounded answer + refusal for out-of-scope question
    const askGood = await req(srv.baseUrl, 'POST', '/api/matches/demo/ask', {
      token: fanToken,
      body: { question: 'who is the top scorer?' },
    });
    assert.equal(askGood.status, 200);
    assert.equal(askGood.data.grounded, true);
    assert.equal(askGood.data.refused, false);
    assert.ok(askGood.data.answer.toLowerCase().includes('top scorer'));

    const askBad = await req(srv.baseUrl, 'POST', '/api/matches/demo/ask', {
      token: fanToken,
      body: { question: 'what is the weather forecast today?' },
    });
    assert.equal(askBad.status, 200);
    assert.equal(askBad.data.refused, true);
  } finally {
    await srv.stop();
  }
});
