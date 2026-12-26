import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT_DIR, getActiveAiProvider } from './config.js';
import { hashPassword, verifyPassword, signToken, createAuthMiddleware } from './auth.js';
import {
  VALID_BUCKETS,
  buildFactSheet,
  buildMatchScorecard,
  isOverLocked,
  serializeBall,
} from './cricket.js';
import { answerMatchQuestion, moderateChatMessage } from './ai.js';
import { createSlidingWindowLimiter } from './rateLimit.js';

function sanitizeUser(u) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
  };
}

export function createApp({ store, pubsub, simulator, simulators = null, wsHubRef }) {
  const app = express();
  const simMap = simulators || (simulator ? { demo: simulator } : {});
  const auth = createAuthMiddleware((id) => store.getUserById(id));
  const chatLimiter = createSlidingWindowLimiter({
    maxRequests: config.chatRateLimitMax,
    windowMs: config.chatRateLimitWindowMs,
  });

  app.use(cors());
  app.use(express.json({ limit: '100kb' }));

  // Helper to compute live scorecard for a match
  async function getScorecard(matchId) {
    const match = await store.getMatch(matchId);
    if (!match) return null;
    const [roundBalls, summaries] = await Promise.all([
      store.getRoundBalls(matchId, match.current_round),
      store.getInningsSummaries(matchId, match.current_round),
    ]);
    return { match, scorecard: buildMatchScorecard(match, roundBalls, summaries) };
  }

  // -------------------------------------------------------------------------
  // Health & diagnostics
  // -------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    const wsStats = wsHubRef.current ? wsHubRef.current.getStats() : { totalClients: 0, pubsubMode: pubsub.mode };
    res.json({
      status: 'ok',
      instanceId: config.instanceId,
      pubsubMode: pubsub.mode,
      aiProvider: getActiveAiProvider(),
      wsClients: wsStats.totalClients,
    });
  });

  // -------------------------------------------------------------------------
  // Auth (M1: signup always creates role='fan'; roles enforced server-side)
  // -------------------------------------------------------------------------
  app.post('/api/auth/signup', async (req, res) => {
    const { email, password, name } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || '').trim();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (!cleanName || cleanName.length < 2 || cleanName.length > 60) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
    }
    if (cleanPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    if (await store.getUserByEmail(cleanEmail)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const user = await store.createUser({
      email: cleanEmail,
      passwordHash: hashPassword(cleanPassword),
      name: cleanName,
      role: 'fan', // Strictly enforce fan role on public signup
    });

    const token = signToken(user);
    return res.status(201).json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !cleanPassword) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await store.getUserByEmail(cleanEmail);
    if (!user || !verifyPassword(cleanPassword, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    return res.json({ token, user: sanitizeUser(user) });
  });

  app.get('/api/auth/me', auth.requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  // -------------------------------------------------------------------------
  // Matches & ball-by-ball feed (M2)
  // -------------------------------------------------------------------------
  app.get('/api/matches', async (_req, res) => {
    const rows = await store.listMatches();
    const scorecards = await Promise.all(rows.map((match) => getScorecard(match.id)));
    res.json({ matches: scorecards.filter(Boolean).map(({ scorecard }) => scorecard) });
  });

  app.get('/api/matches/:id', async (req, res) => {
    const data = await getScorecard(req.params.id);
    if (!data) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const sim = simMap[req.params.id];
    const nextTiming = sim && sim.getNextTiming ? sim.getNextTiming() : null;
    res.json({ match: { ...data.scorecard, nextBall: nextTiming } });
  });

  app.get('/api/matches/:id/balls', async (req, res) => {
    const match = await store.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const rawSince = req.query.since;
    const since = rawSince !== undefined && rawSince !== '' ? Math.max(0, parseInt(String(rawSince), 10) || 0) : 0;
    const rows = await store.getBallsSince(match.id, since);
    res.json({
      matchId: match.id,
      since,
      lastSeq: Number(match.last_seq),
      balls: rows.map(serializeBall),
    });
  });

  // -------------------------------------------------------------------------
  // Predictions & Leaderboard (M4)
  // -------------------------------------------------------------------------
  app.post('/api/matches/:id/predictions', auth.requireAuth, async (req, res) => {
    const data = await getScorecard(req.params.id);
    if (!data) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const { match, scorecard } = data;
    const { innings, over, bucket } = req.body || {};

    const innNum = Number(innings);
    const overNum = Number(over);
    const cleanBucket = String(bucket || '').trim();

    if (!VALID_BUCKETS.includes(cleanBucket)) {
      return res.status(400).json({
        error: `Invalid bucket. Choose one of: ${VALID_BUCKETS.join(', ')}.`,
      });
    }
    if (!Number.isInteger(innNum) || !Number.isInteger(overNum)) {
      return res.status(400).json({ error: 'innings and over must be integers.' });
    }

    const lock = isOverLocked(scorecard, innNum, overNum);
    if (lock.locked) {
      return res.status(409).json({ error: lock.reason });
    }

    try {
      const prediction = await store.createPrediction({
        matchId: match.id,
        round: match.current_round,
        userId: req.user.id,
        userName: req.user.name,
        innings: innNum,
        overNum,
        bucket: cleanBucket,
      });

      pubsub.publish(match.id, {
        type: 'prediction_placed',
        matchId: match.id,
        innings: innNum,
        over: overNum,
        userName: req.user.name,
      });

      return res.status(201).json({ prediction });
    } catch (err) {
      if (
        String(err.message).includes('UNIQUE constraint')
        || err.code === 'ER_DUP_ENTRY'
        || err.code === '23505'
        || err.errno === 1062
      ) {
        return res.status(409).json({
          error: `You have already submitted a prediction for Innings ${innNum}, Over ${overNum}.`,
        });
      }
      console.error('[predictions] error:', err);
      return res.status(500).json({ error: 'Could not save prediction.' });
    }
  });

  app.get('/api/matches/:id/predictions/me', auth.requireAuth, async (req, res) => {
    const match = await store.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const predictionRows = await store.getUserAllPredictions(match.id, req.user.id);
    const rows = predictionRows.map((r) => ({
      id: r.id,
      matchId: r.match_id,
      round: r.round,
      innings: r.innings,
      over: r.over_num,
      bucket: r.bucket,
      status: r.status,
      actualRuns: r.actual_runs,
      actualBucket: r.actual_bucket,
      points: r.points,
      createdAt: r.created_at,
      scoredAt: r.scored_at,
    }));
    res.json({ predictions: rows, currentRound: match.current_round });
  });

  app.get('/api/matches/:id/leaderboard', async (req, res) => {
    const match = await store.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const leaderboard = await store.getLeaderboard(match.id);
    res.json({ matchId: match.id, leaderboard });
  });

  // -------------------------------------------------------------------------
  // Fan Chat (M5: realtime, 5 msgs / 10s rate limit, AI moderation HTTP 422)
  // -------------------------------------------------------------------------
  app.get('/api/matches/:id/chat', async (req, res) => {
    const match = await store.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || 50), 10) || 50));
    const chatRows = await store.getRecentChat(match.id, limit);
    const messages = chatRows.map((m) => ({
      id: m.id,
      matchId: m.match_id,
      userId: m.user_id,
      userName: m.user_name,
      userRole: m.user_role,
      text: m.text,
      createdAt: m.created_at,
    }));
    res.json({ matchId: match.id, messages });
  });

  app.post('/api/matches/:id/chat', auth.requireAuth, async (req, res) => {
    const match = await store.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }

    const text = String(req.body?.text || '').trim();
    if (!text) {
      return res.status(400).json({ error: 'Message text cannot be empty.' });
    }
    if (text.length > 300) {
      return res.status(400).json({ error: 'Message must be 300 characters or fewer.' });
    }

    // 1. Rate limit: 5 messages per 10 seconds per user
    const rate = chatLimiter.check(`${match.id}:${req.user.id}`);
    if (!rate.allowed) {
      res.set('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        error: `Slow down! Limit is ${config.chatRateLimitMax} messages per 10 seconds. Try again in ${rate.retryAfterSeconds}s.`,
        retryAfterSeconds: rate.retryAfterSeconds,
      });
    }

    // 2. AI + deterministic moderation (HTTP 422 if blocked)
    const mod = await moderateChatMessage(text);
    if (!mod.allowed) {
      return res.status(422).json({
        error: 'Message blocked by moderation.',
        reason: mod.reason,
        category: mod.category,
      });
    }

    // 3. Persist & broadcast
    const msg = await store.insertChatMessage({
      matchId: match.id,
      userId: req.user.id,
      userName: req.user.name,
      userRole: req.user.role,
      text,
    });

    pubsub.publish(match.id, {
      type: 'chat',
      matchId: match.id,
      message: msg,
    });

    return res.status(201).json({ message: msg, remainingInWindow: rate.remaining });
  });

  // -------------------------------------------------------------------------
  // Ask the Match AI (M6b: grounded strictly in stored match data)
  // -------------------------------------------------------------------------
  app.post('/api/matches/:id/ask', auth.optionalAuth, async (req, res) => {
    const data = await getScorecard(req.params.id);
    if (!data) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const question = String(req.body?.question || '').trim();
    if (!question) {
      return res.status(400).json({ error: 'Please provide a question.' });
    }
    if (question.length > 300) {
      return res.status(400).json({ error: 'Question must be 300 characters or fewer.' });
    }

    const leaderboard = await store.getLeaderboard(data.match.id);
    const factSheet = buildFactSheet(data.scorecard, leaderboard);
    const result = await answerMatchQuestion(question, factSheet);

    return res.json({
      question,
      answer: result.answer,
      grounded: result.grounded,
      refused: result.refused,
      provider: result.provider || getActiveAiProvider(),
      asOfSeq: data.scorecard.lastSeq,
    });
  });

  // -------------------------------------------------------------------------
  // Admin Simulator Control (M1: strictly admin-only)
  // -------------------------------------------------------------------------
  app.post('/api/matches/:id/simulate', auth.requireAdmin, async (req, res) => {
    const match = await store.getMatch(req.params.id);
    if (!match) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    const sim = simMap[match.id];
    if (!sim) {
      return res.status(400).json({ error: 'Simulator only drives live matches.' });
    }

    const { action = 'ball', outcome = null } = req.body || {};

    if (action === 'pause') {
      const updated = await sim.pause();
      pubsub.publish(match.id, { type: 'simulator_state', matchId: match.id, paused: true });
      return res.json({ ok: true, action: 'pause', paused: Boolean(updated.simulator_paused) });
    }
    if (action === 'resume') {
      const updated = await sim.resume();
      pubsub.publish(match.id, { type: 'simulator_state', matchId: match.id, paused: false });
      return res.json({ ok: true, action: 'resume', paused: Boolean(updated.simulator_paused) });
    }
    if (action === 'reset') {
      const result = await sim.resetRound();
      return res.json({ ok: true, action: 'reset', ball: result.ball, scorecard: result.scorecard });
    }
    if (action === 'over') {
      const balls = [];
      for (let i = 0; i < 6; i++) {
        const r = await sim.bowlNextBall();
        if (r.ball) balls.push(r.ball);
      }
      const data = await getScorecard(match.id);
      return res.json({ ok: true, action: 'over', balls, scorecard: data?.scorecard });
    }

    // Default: bowl one delivery (supports optional outcome override for testing)
    const result = await sim.bowlNextBall({ outcomeOverride: outcome });
    return res.status(201).json({
      ok: true,
      action: 'ball',
      ball: result.ball,
      scorecard: result.scorecard,
    });
  });

  // -------------------------------------------------------------------------
  // Serve built React PWA client in production
  // -------------------------------------------------------------------------
  const clientDist = path.join(ROOT_DIR, 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api(?:\/|$)|\/ws(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Error handler
  app.use((err, _req, res, _next) => {
    console.error('[server] unhandled error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return {
    app,
    close() {
      chatLimiter.close();
    },
  };
}
