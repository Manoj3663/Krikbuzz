import crypto from 'node:crypto';
import { config } from './config.js';
import { hashPassword } from './auth.js';
import { TEAMS } from './teams.js';
import { buildCompletedSeedBalls, getCatalogMatches } from './seedMatches.js';

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function camelBallToSnake(ball) {
  return {
    match_id: ball.matchId,
    seq: ball.seq,
    round: ball.round,
    innings: ball.innings,
    over_num: ball.overNum,
    ball_in_over: ball.ballInOver,
    is_legal: ball.isLegal ? 1 : 0,
    batting_team: ball.battingTeam,
    bowling_team: ball.bowlingTeam,
    batsman: ball.batsman,
    non_striker: ball.nonStriker,
    bowler: ball.bowler,
    runs_bat: ball.runsBat,
    extras: ball.extras,
    extra_type: ball.extraType || null,
    total_runs: ball.totalRuns,
    is_wicket: ball.isWicket ? 1 : 0,
    wicket_type: ball.wicketType || null,
    dismissed_batsman: ball.dismissedBatsman || null,
    label: ball.label,
    commentary: ball.commentary || null,
    created_at: ball.createdAt,
  };
}

export function initMemoryStore() {
  const now = Date.now();
  const users = new Map();
  const matches = new Map();
  const balls = new Map();
  const predictions = new Map();
  const chat = new Map();
  const summaries = new Map();

  users.set('usr-admin', {
    id: 'usr-admin',
    email: config.adminEmail,
    password_hash: hashPassword(config.adminPassword),
    name: config.adminName,
    role: 'admin',
    created_at: now,
  });
  users.set('usr-demo-fan', {
    id: 'usr-demo-fan',
    email: 'fan@krikbuzz.live',
    password_hash: hashPassword('Fan@123'),
    name: 'Aarav Sharma',
    role: 'fan',
    created_at: now,
  });

  for (const match of getCatalogMatches(now, config.demoMaxOvers)) {
    const row = {
      id: match.id,
      title: match.title,
      short_title: match.shortTitle,
      series: match.series,
      venue: match.venue,
      team1_code: match.team1Code,
      team1_name: match.team1Name,
      team2_code: match.team2Code,
      team2_name: match.team2Name,
      max_overs: match.maxOvers,
      status: match.status,
      day_group: match.dayGroup,
      scheduled_at: match.scheduledAt,
      current_round: 1,
      last_seq: 0,
      simulator_paused: 0,
      created_at: now,
      updated_at: now,
    };
    matches.set(match.id, row);
    balls.set(match.id, []);

    if (match.status === 'completed') {
      const seedBalls = buildCompletedSeedBalls(match, TEAMS, match.scheduledAt)
        .map(camelBallToSnake);
      balls.set(match.id, seedBalls);
      row.last_seq = seedBalls.length;
      row.updated_at = match.scheduledAt;
    }
  }

  return {
    db: null,
    getUserById(id) {
      return clone(users.get(id) || null);
    },
    getUserByEmail(email) {
      return clone([...users.values()].find((user) => user.email === String(email).toLowerCase()) || null);
    },
    createUser({ email, passwordHash, name, role = 'fan' }) {
      const id = `usr-${crypto.randomUUID()}`;
      const user = {
        id,
        email: String(email).trim().toLowerCase(),
        password_hash: passwordHash,
        name: String(name).trim(),
        role,
        created_at: Date.now(),
      };
      users.set(id, user);
      return clone(user);
    },
    listMatches() {
      return clone([...matches.values()].sort((a, b) => a.created_at - b.created_at));
    },
    getMatch(id) {
      return clone(matches.get(id) || null);
    },
    setMatchPaused(matchId, paused) {
      const match = matches.get(matchId);
      if (!match) return null;
      match.simulator_paused = paused ? 1 : 0;
      match.updated_at = Date.now();
      return clone(match);
    },
    setMatchMaxOvers(matchId, maxOvers) {
      const match = matches.get(matchId);
      if (!match) return null;
      match.max_overs = maxOvers;
      match.updated_at = Date.now();
      return clone(match);
    },
    advanceMatchRound(matchId, status = 'live') {
      const match = matches.get(matchId);
      if (!match) return null;
      match.current_round = Number(match.current_round) + 1;
      match.status = status;
      match.updated_at = Date.now();
      return clone(match);
    },
    insertBallAtomic(matchId, ball) {
      const match = matches.get(matchId);
      if (!match) throw new Error(`Match ${matchId} not found`);
      const seq = Number(match.last_seq) + 1;
      const createdAt = ball.createdAt || Date.now();
      const row = {
        match_id: matchId,
        seq,
        round: ball.round,
        innings: ball.innings,
        over_num: ball.overNum,
        ball_in_over: ball.ballInOver,
        is_legal: ball.isLegal ? 1 : 0,
        batting_team: ball.battingTeam,
        bowling_team: ball.bowlingTeam,
        batsman: ball.batsman,
        non_striker: ball.nonStriker,
        bowler: ball.bowler,
        runs_bat: ball.runsBat,
        extras: ball.extras,
        extra_type: ball.extraType || null,
        total_runs: ball.totalRuns,
        is_wicket: ball.isWicket ? 1 : 0,
        wicket_type: ball.wicketType || null,
        dismissed_batsman: ball.dismissedBatsman || null,
        label: ball.label,
        commentary: ball.commentary || null,
        created_at: createdAt,
      };
      balls.get(matchId).push(row);
      match.last_seq = seq;
      match.updated_at = createdAt;
      return clone(row);
    },
    updateBallCommentary(matchId, seq, commentary) {
      const ball = balls.get(matchId)?.find((item) => item.seq === seq);
      if (ball) ball.commentary = commentary;
    },
    getBallsSince(matchId, since = 0) {
      return clone((balls.get(matchId) || []).filter((ball) => ball.seq > since).sort((a, b) => a.seq - b.seq));
    },
    getRoundBalls(matchId, round) {
      return clone((balls.get(matchId) || []).filter((ball) => ball.round === round).sort((a, b) => a.seq - b.seq));
    },
    getOverBalls(matchId, round, innings, overNum) {
      return clone((balls.get(matchId) || []).filter((ball) =>
        ball.round === round && ball.innings === innings && ball.over_num === overNum
      ).sort((a, b) => a.seq - b.seq));
    },
    createPrediction({ matchId, round, userId, userName, innings, overNum, bucket }) {
      const duplicate = [...predictions.values()].find((prediction) =>
        prediction.match_id === matchId && prediction.round === round &&
        prediction.user_id === userId && prediction.innings === innings &&
        prediction.over_num === overNum
      );
      if (duplicate) {
        const error = new Error('UNIQUE constraint failed: predictions match, round, user, innings, over');
        error.code = 'ER_DUP_ENTRY';
        throw error;
      }
      const id = `pred-${crypto.randomUUID()}`;
      const createdAt = Date.now();
      const row = {
        id,
        match_id: matchId,
        round,
        user_id: userId,
        user_name: userName,
        innings,
        over_num: overNum,
        bucket,
        status: 'pending',
        actual_runs: null,
        actual_bucket: null,
        points: 0,
        created_at: createdAt,
        scored_at: null,
      };
      predictions.set(id, row);
      return clone({
        id, matchId, round, userId, userName, innings, over: overNum,
        bucket, status: 'pending', points: 0, createdAt,
      });
    },
    getPendingPredictionsForOver(matchId, round, innings, overNum) {
      return clone([...predictions.values()].filter((prediction) =>
        prediction.match_id === matchId && prediction.round === round &&
        prediction.innings === innings && prediction.over_num === overNum &&
        prediction.status === 'pending'
      ));
    },
    scorePrediction(id, actualRuns, actualBucket, points) {
      const prediction = predictions.get(id);
      if (!prediction) return;
      prediction.status = 'scored';
      prediction.actual_runs = actualRuns;
      prediction.actual_bucket = actualBucket;
      prediction.points = points;
      prediction.scored_at = Date.now();
    },
    getUserPredictions(matchId, round, userId) {
      return clone([...predictions.values()].filter((prediction) =>
        prediction.match_id === matchId && prediction.round === round && prediction.user_id === userId
      ).sort((a, b) => b.innings - a.innings || b.over_num - a.over_num));
    },
    getUserAllPredictions(matchId, userId) {
      return clone([...predictions.values()].filter((prediction) =>
        prediction.match_id === matchId && prediction.user_id === userId
      ).sort((a, b) => b.created_at - a.created_at).slice(0, 30));
    },
    getLeaderboard(matchId) {
      const grouped = new Map();
      for (const prediction of predictions.values()) {
        if (prediction.match_id !== matchId) continue;
        if (!grouped.has(prediction.user_id)) {
          grouped.set(prediction.user_id, {
            userId: prediction.user_id,
            name: prediction.user_name,
            points: 0,
            exactHits: 0,
            closeHits: 0,
            totalPredictions: 0,
            scoredPredictions: 0,
          });
        }
        const row = grouped.get(prediction.user_id);
        row.points += Number(prediction.points || 0);
        if (prediction.points === 10) row.exactHits += 1;
        if (prediction.points === 3) row.closeHits += 1;
        row.totalPredictions += 1;
        if (prediction.status === 'scored') row.scoredPredictions += 1;
      }
      return [...grouped.values()]
        .sort((a, b) => b.points - a.points || b.exactHits - a.exactHits ||
          b.closeHits - a.closeHits || a.totalPredictions - b.totalPredictions ||
          a.name.localeCompare(b.name))
        .slice(0, 50)
        .map((row, index) => ({ rank: index + 1, ...row }));
    },
    insertChatMessage({ matchId, userId, userName, userRole, text }) {
      const message = {
        id: `msg-${crypto.randomUUID()}`,
        match_id: matchId,
        user_id: userId,
        user_name: userName,
        user_role: userRole,
        text,
        created_at: Date.now(),
      };
      if (!chat.has(matchId)) chat.set(matchId, []);
      chat.get(matchId).push(message);
      return clone({
        id: message.id,
        matchId,
        userId,
        userName,
        userRole,
        text,
        createdAt: message.created_at,
      });
    },
    getRecentChat(matchId, limit = 50) {
      const safeLimit = Math.min(200, Math.max(1, limit));
      return clone((chat.get(matchId) || [])
        .sort((a, b) => b.created_at - a.created_at)
        .slice(0, safeLimit)
        .reverse());
    },
    saveInningsSummary({ matchId, round, innings, battingTeam, runs, wickets, overs, summary, highlights }) {
      const row = {
        match_id: matchId,
        round,
        innings,
        batting_team: battingTeam,
        runs,
        wickets,
        overs,
        summary,
        highlights_json: JSON.stringify(highlights),
        created_at: Date.now(),
      };
      summaries.set(`${matchId}:${round}:${innings}`, row);
      return clone({ matchId, round, innings, battingTeam, runs, wickets, overs, summary, highlights, createdAt: row.created_at });
    },
    getInningsSummaries(matchId, round) {
      return clone([...summaries.values()]
        .filter((row) => row.match_id === matchId && row.round === round)
        .sort((a, b) => a.innings - b.innings)
        .map((row) => ({
          matchId: row.match_id,
          round: row.round,
          innings: row.innings,
          battingTeam: row.batting_team,
          runs: row.runs,
          wickets: row.wickets,
          overs: row.overs,
          summary: row.summary,
          highlights: JSON.parse(row.highlights_json || '[]'),
          createdAt: row.created_at,
        })));
    },
    close() {},
  };
}
