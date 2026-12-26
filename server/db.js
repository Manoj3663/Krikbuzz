import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import { hashPassword } from './auth.js';
import { EXTRA_TEAMS, buildCompletedSeedBalls, getCatalogMatches } from './seedMatches.js';

export const TEAMS = {
  IND: {
    code: 'IND',
    name: 'India',
    color: '#0b66c3',
    accent: '#ff9933',
    players: [
      'Rohit Sharma',
      'Yashasvi Jaiswal',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Hardik Pandya',
      'Rishabh Pant',
      'Ravindra Jadeja',
      'Axar Patel',
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Mohammed Siraj',
    ],
    bowlers: [
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Mohammed Siraj',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
    ],
  },
  AUS: {
    code: 'AUS',
    name: 'Australia',
    color: '#eab308',
    accent: '#15803d',
    players: [
      'Travis Head',
      'Mitchell Marsh',
      'Steve Smith',
      'Glenn Maxwell',
      'Josh Inglis',
      'Marcus Stoinis',
      'Tim David',
      'Pat Cummins',
      'Mitchell Starc',
      'Josh Hazlewood',
      'Adam Zampa',
    ],
    bowlers: [
      'Mitchell Starc',
      'Pat Cummins',
      'Josh Hazlewood',
      'Adam Zampa',
      'Glenn Maxwell',
      'Marcus Stoinis',
    ],
  },
  ...EXTRA_TEAMS,
};

function plain(row) {
  return row ? { ...row } : null;
}

function plainAll(rows) {
  return rows.map((r) => ({ ...r }));
}

export function initDatabase(dbPath = config.dbPath) {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('fan', 'admin')) DEFAULT 'fan',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      short_title TEXT NOT NULL,
      series TEXT NOT NULL,
      venue TEXT NOT NULL,
      team1_code TEXT NOT NULL,
      team1_name TEXT NOT NULL,
      team2_code TEXT NOT NULL,
      team2_name TEXT NOT NULL,
      max_overs INTEGER NOT NULL DEFAULT 5,
      status TEXT NOT NULL DEFAULT 'live',
      current_round INTEGER NOT NULL DEFAULT 1,
      last_seq INTEGER NOT NULL DEFAULT 0,
      simulator_paused INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS balls (
      match_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      round INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL CHECK(innings IN (1, 2)),
      over_num INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      is_legal INTEGER NOT NULL DEFAULT 1,
      batting_team TEXT NOT NULL,
      bowling_team TEXT NOT NULL,
      batsman TEXT NOT NULL,
      non_striker TEXT NOT NULL,
      bowler TEXT NOT NULL,
      runs_bat INTEGER NOT NULL DEFAULT 0,
      extras INTEGER NOT NULL DEFAULT 0,
      extra_type TEXT,
      total_runs INTEGER NOT NULL DEFAULT 0,
      is_wicket INTEGER NOT NULL DEFAULT 0,
      wicket_type TEXT,
      dismissed_batsman TEXT,
      label TEXT NOT NULL,
      commentary TEXT,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (match_id, seq),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_balls_match_round_innings
      ON balls(match_id, round, innings, seq);

    CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      round INTEGER NOT NULL DEFAULT 1,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      innings INTEGER NOT NULL CHECK(innings IN (1, 2)),
      over_num INTEGER NOT NULL,
      bucket TEXT NOT NULL CHECK(bucket IN ('0-5', '6-10', '11+')),
      status TEXT NOT NULL CHECK(status IN ('pending', 'scored')) DEFAULT 'pending',
      actual_runs INTEGER,
      actual_bucket TEXT,
      points INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      scored_at INTEGER,
      UNIQUE(match_id, round, user_id, innings, over_num),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_predictions_match_lookup
      ON predictions(match_id, round, innings, over_num);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL DEFAULT 'fan',
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chat_match_time
      ON chat_messages(match_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS innings_summaries (
      match_id TEXT NOT NULL,
      round INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      batting_team TEXT NOT NULL,
      runs INTEGER NOT NULL,
      wickets INTEGER NOT NULL,
      overs TEXT NOT NULL,
      summary TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (match_id, round, innings),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );
  `);

  const now = Date.now();

  // Seed admin user
  const existingAdmin = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(config.adminEmail);
  if (!existingAdmin) {
    db.prepare(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      'usr-admin',
      config.adminEmail,
      hashPassword(config.adminPassword),
      config.adminName,
      'admin',
      now
    );
  }

  // Seed demo fan user so reviewers can also log in quickly
  const existingFan = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get('fan@krikbuzz.live');
  if (!existingFan) {
    db.prepare(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      'usr-demo-fan',
      'fan@krikbuzz.live',
      hashPassword('Fan@123'),
      'Aarav Sharma',
      'fan',
      now
    );
  }

  // Safe schema migration for existing SQLite databases
  const matchCols = db.prepare('PRAGMA table_info(matches)').all().map((c) => c.name);
  if (!matchCols.includes('day_group')) {
    db.exec("ALTER TABLE matches ADD COLUMN day_group TEXT NOT NULL DEFAULT 'live'");
  }
  if (!matchCols.includes('scheduled_at')) {
    db.exec('ALTER TABLE matches ADD COLUMN scheduled_at INTEGER NOT NULL DEFAULT 0');
  }

  // Seed multi-match catalog (live, completed today, completed yesterday, upcoming)
  const catalog = getCatalogMatches(now, config.demoMaxOvers);
  const insertMatchStmt = db.prepare(
    `INSERT INTO matches (
      id, title, short_title, series, venue,
      team1_code, team1_name, team2_code, team2_name,
      max_overs, status, day_group, scheduled_at,
      current_round, last_seq, simulator_paused, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertSeedBallStmt = db.prepare(
    `INSERT INTO balls (
      match_id, seq, round, innings, over_num, ball_in_over, is_legal,
      batting_team, bowling_team, batsman, non_striker, bowler,
      runs_bat, extras, extra_type, total_runs,
      is_wicket, wicket_type, dismissed_batsman, label, commentary, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const m of catalog) {
    const existing = db.prepare('SELECT id, day_group, scheduled_at FROM matches WHERE id = ?').get(m.id);
    if (!existing) {
      insertMatchStmt.run(
        m.id,
        m.title,
        m.shortTitle,
        m.series,
        m.venue,
        m.team1Code,
        m.team1Name,
        m.team2Code,
        m.team2Name,
        m.maxOvers,
        m.status,
        m.dayGroup,
        m.scheduledAt,
        1,
        0,
        0,
        now,
        now
      );

      // Seed full realistic ball-by-ball history for completed matches
      if (m.status === 'completed') {
        const seedRows = buildCompletedSeedBalls(m, TEAMS, m.scheduledAt);
        db.exec('BEGIN IMMEDIATE');
        try {
          for (const b of seedRows) {
            insertSeedBallStmt.run(
              b.matchId,
              b.seq,
              b.round,
              b.innings,
              b.overNum,
              b.ballInOver,
              b.isLegal,
              b.battingTeam,
              b.bowlingTeam,
              b.batsman,
              b.nonStriker,
              b.bowler,
              b.runsBat,
              b.extras,
              b.extraType,
              b.totalRuns,
              b.isWicket,
              b.wicketType,
              b.dismissedBatsman,
              b.label,
              b.commentary,
              b.createdAt
            );
          }
          db.prepare('UPDATE matches SET last_seq = ?, updated_at = ? WHERE id = ?').run(
            seedRows.length,
            m.scheduledAt,
            m.id
          );
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      }
    } else if (!existing.scheduled_at) {
      db.prepare('UPDATE matches SET day_group = ?, scheduled_at = ? WHERE id = ?').run(
        m.dayGroup,
        m.scheduledAt,
        m.id
      );
    }
  }

  // Prepared repository methods
  const stmts = {
    getUserById: db.prepare('SELECT * FROM users WHERE id = ?'),
    getUserByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    insertUser: db.prepare(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ),
    listMatches: db.prepare('SELECT * FROM matches ORDER BY created_at ASC'),
    getMatch: db.prepare('SELECT * FROM matches WHERE id = ?'),
    updateMatchSeq: db.prepare(
      'UPDATE matches SET last_seq = ?, updated_at = ? WHERE id = ?'
    ),
    updateMatchRound: db.prepare(
      'UPDATE matches SET current_round = ?, status = ?, updated_at = ? WHERE id = ?'
    ),
    updateMatchPaused: db.prepare(
      'UPDATE matches SET simulator_paused = ?, updated_at = ? WHERE id = ?'
    ),
    insertBall: db.prepare(
      `INSERT INTO balls (
        match_id, seq, round, innings, over_num, ball_in_over, is_legal,
        batting_team, bowling_team, batsman, non_striker, bowler,
        runs_bat, extras, extra_type, total_runs,
        is_wicket, wicket_type, dismissed_batsman, label, commentary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ),
    updateBallCommentary: db.prepare(
      'UPDATE balls SET commentary = ? WHERE match_id = ? AND seq = ?'
    ),
    getBallsSince: db.prepare(
      'SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC'
    ),
    getRoundBalls: db.prepare(
      'SELECT * FROM balls WHERE match_id = ? AND round = ? ORDER BY seq ASC'
    ),
    getOverBalls: db.prepare(
      'SELECT * FROM balls WHERE match_id = ? AND round = ? AND innings = ? AND over_num = ? ORDER BY seq ASC'
    ),
    getBallBySeq: db.prepare('SELECT * FROM balls WHERE match_id = ? AND seq = ?'),
    insertPrediction: db.prepare(
      `INSERT INTO predictions (
        id, match_id, round, user_id, user_name, innings, over_num, bucket,
        status, points, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)`
    ),
    getPendingPredictionsForOver: db.prepare(
      `SELECT * FROM predictions
       WHERE match_id = ? AND round = ? AND innings = ? AND over_num = ? AND status = 'pending'`
    ),
    scorePrediction: db.prepare(
      `UPDATE predictions
       SET status = 'scored', actual_runs = ?, actual_bucket = ?, points = ?, scored_at = ?
       WHERE id = ?`
    ),
    getUserPredictions: db.prepare(
      `SELECT * FROM predictions
       WHERE match_id = ? AND round = ? AND user_id = ?
       ORDER BY innings DESC, over_num DESC`
    ),
    getUserAllPredictions: db.prepare(
      `SELECT * FROM predictions
       WHERE match_id = ? AND user_id = ?
       ORDER BY created_at DESC LIMIT 30`
    ),
    getLeaderboard: db.prepare(
      `SELECT
         user_id AS userId,
         user_name AS name,
         SUM(points) AS points,
         SUM(CASE WHEN points = 10 THEN 1 ELSE 0 END) AS exactHits,
         SUM(CASE WHEN points = 3 THEN 1 ELSE 0 END) AS closeHits,
         COUNT(*) AS totalPredictions,
         SUM(CASE WHEN status = 'scored' THEN 1 ELSE 0 END) AS scoredPredictions
       FROM predictions
       WHERE match_id = ?
       GROUP BY user_id, user_name
       ORDER BY points DESC, exactHits DESC, closeHits DESC, totalPredictions ASC, user_name ASC
       LIMIT 50`
    ),
    insertChat: db.prepare(
      `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ),
    getRecentChat: db.prepare(
      `SELECT * FROM (
         SELECT * FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC LIMIT ?
       ) ORDER BY created_at ASC`
    ),
    upsertInningsSummary: db.prepare(
      `INSERT OR REPLACE INTO innings_summaries (
        match_id, round, innings, batting_team, runs, wickets, overs, summary, highlights_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ),
    getInningsSummaries: db.prepare(
      'SELECT * FROM innings_summaries WHERE match_id = ? AND round = ? ORDER BY innings ASC'
    ),
  };

  return {
    db,
    getUserById: (id) => plain(stmts.getUserById.get(id)),
    getUserByEmail: (email) => plain(stmts.getUserByEmail.get(String(email).toLowerCase())),
    createUser({ email, passwordHash, name, role = 'fan' }) {
      const id = `usr-${crypto.randomUUID()}`;
      const normalizedEmail = String(email).trim().toLowerCase();
      stmts.insertUser.run(id, normalizedEmail, passwordHash, name.trim(), role, Date.now());
      return plain(stmts.getUserById.get(id));
    },
    listMatches: () => plainAll(stmts.listMatches.all()),
    getMatch: (id) => plain(stmts.getMatch.get(id)),
    setMatchPaused(matchId, paused) {
      stmts.updateMatchPaused.run(paused ? 1 : 0, Date.now(), matchId);
      return plain(stmts.getMatch.get(matchId));
    },
    advanceMatchRound(matchId, status = 'live') {
      const m = stmts.getMatch.get(matchId);
      if (!m) return null;
      const nextRound = Number(m.current_round) + 1;
      stmts.updateMatchRound.run(nextRound, status, Date.now(), matchId);
      return plain(stmts.getMatch.get(matchId));
    },
    insertBallAtomic(matchId, ball) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const match = stmts.getMatch.get(matchId);
        if (!match) {
          throw new Error(`Match ${matchId} not found`);
        }
        const seq = Number(match.last_seq) + 1;
        const createdAt = ball.createdAt || Date.now();
        stmts.insertBall.run(
          matchId,
          seq,
          ball.round,
          ball.innings,
          ball.overNum,
          ball.ballInOver,
          ball.isLegal ? 1 : 0,
          ball.battingTeam,
          ball.bowlingTeam,
          ball.batsman,
          ball.nonStriker,
          ball.bowler,
          ball.runsBat,
          ball.extras,
          ball.extraType || null,
          ball.totalRuns,
          ball.isWicket ? 1 : 0,
          ball.wicketType || null,
          ball.dismissedBatsman || null,
          ball.label,
          ball.commentary || null,
          createdAt
        );
        stmts.updateMatchSeq.run(seq, createdAt, matchId);
        db.exec('COMMIT');
        return plain(stmts.getBallBySeq.get(matchId, seq));
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    updateBallCommentary(matchId, seq, commentary) {
      stmts.updateBallCommentary.run(commentary, matchId, seq);
    },
    getBallsSince: (matchId, since = 0) => plainAll(stmts.getBallsSince.all(matchId, since)),
    getRoundBalls: (matchId, round) => plainAll(stmts.getRoundBalls.all(matchId, round)),
    getOverBalls: (matchId, round, innings, overNum) =>
      plainAll(stmts.getOverBalls.all(matchId, round, innings, overNum)),
    createPrediction({ matchId, round, userId, userName, innings, overNum, bucket }) {
      const id = `pred-${crypto.randomUUID()}`;
      const createdAt = Date.now();
      stmts.insertPrediction.run(
        id,
        matchId,
        round,
        userId,
        userName,
        innings,
        overNum,
        bucket,
        createdAt
      );
      return {
        id,
        matchId,
        round,
        userId,
        userName,
        innings,
        over: overNum,
        bucket,
        status: 'pending',
        points: 0,
        createdAt,
      };
    },
    getPendingPredictionsForOver: (matchId, round, innings, overNum) =>
      plainAll(stmts.getPendingPredictionsForOver.all(matchId, round, innings, overNum)),
    scorePrediction(id, actualRuns, actualBucket, points) {
      stmts.scorePrediction.run(actualRuns, actualBucket, points, Date.now(), id);
    },
    getUserPredictions: (matchId, round, userId) =>
      plainAll(stmts.getUserPredictions.all(matchId, round, userId)),
    getUserAllPredictions: (matchId, userId) =>
      plainAll(stmts.getUserAllPredictions.all(matchId, userId)),
    getLeaderboard(matchId) {
      return stmts.getLeaderboard.all(matchId).map((row, idx) => ({
        rank: idx + 1,
        userId: row.userId,
        name: row.name,
        points: Number(row.points || 0),
        exactHits: Number(row.exactHits || 0),
        closeHits: Number(row.closeHits || 0),
        totalPredictions: Number(row.totalPredictions || 0),
        scoredPredictions: Number(row.scoredPredictions || 0),
      }));
    },
    insertChatMessage({ matchId, userId, userName, userRole, text }) {
      const id = `msg-${crypto.randomUUID()}`;
      const createdAt = Date.now();
      stmts.insertChat.run(id, matchId, userId, userName, userRole, text, createdAt);
      return { id, matchId, userId, userName, userRole, text, createdAt };
    },
    getRecentChat: (matchId, limit = 50) =>
      plainAll(stmts.getRecentChat.all(matchId, Math.min(200, Math.max(1, limit)))),
    saveInningsSummary({ matchId, round, innings, battingTeam, runs, wickets, overs, summary, highlights }) {
      const createdAt = Date.now();
      stmts.upsertInningsSummary.run(
        matchId,
        round,
        innings,
        battingTeam,
        runs,
        wickets,
        overs,
        summary,
        JSON.stringify(highlights),
        createdAt
      );
      return { matchId, round, innings, battingTeam, runs, wickets, overs, summary, highlights, createdAt };
    },
    getInningsSummaries(matchId, round) {
      return stmts.getInningsSummaries.all(matchId, round).map((r) => ({
        matchId: r.match_id,
        round: r.round,
        innings: r.innings,
        battingTeam: r.batting_team,
        runs: r.runs,
        wickets: r.wickets,
        overs: r.overs,
        summary: r.summary,
        highlights: JSON.parse(r.highlights_json || '[]'),
        createdAt: r.created_at,
      }));
    },
    close() {
      db.close();
    },
  };
}
